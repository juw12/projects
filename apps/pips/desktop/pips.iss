; Pips for Windows - per-user installer (no admin rights). build.py compiles it with:
;   iscc /DAppVersion=1.0.0 /DSourceDir=<dist\Pips> /DOutputDir=<dist> /DIconFile=<build\pips.ico> pips.iss
; Installs to %LOCALAPPDATA%\Programs\Pips, adds Pips to the Start menu (and optionally the desktop) and lists it
; in Settings > Apps. Its shortcuts are called "Pips Desktop" where another program already has a Pips shortcut.
; The window keeps its data (what you saved in it) in %LOCALAPPDATA%\Pips, which
; uninstalling leaves in place so a reinstall finds it again.

#ifndef AppVersion
  #define AppVersion "1.0.0"
#endif
#ifndef SourceDir
  #define SourceDir "dist\Pips"
#endif
#ifndef OutputDir
  #define OutputDir "dist"
#endif
#ifndef IconFile
  #define IconFile "build\pips.ico"
#endif

[Setup]
AppId={{770DA1EF-1504-528B-8B35-5E2FA67CE299}
AppName=Pips
AppVersion={#AppVersion}
AppVerName=Pips {#AppVersion}
AppPublisher=Juwen Lie
AppPublisherURL=https://juw12.github.io/projects/pips/web.html
AppSupportURL=https://github.com/juw12/projects
DefaultDirName={autopf}\Pips
DisableDirPage=yes
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
OutputDir={#OutputDir}
OutputBaseFilename=Pips-Windows-Setup
SetupIconFile={#IconFile}
UninstallDisplayIcon={app}\Pips.exe
UninstallDisplayName=Pips
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
CloseApplications=no
SetupLogging=yes

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[Files]
Source: "{#SourceDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{userprograms}\{code:LinkName}"; Filename: "{app}\Pips.exe"; Comment: "Pomodoro widget with animated animals, skill battles and minigames"
Name: "{userdesktop}\{code:LinkName}"; Filename: "{app}\Pips.exe"; Comment: "Pomodoro widget with animated animals, skill battles and minigames"; Tasks: desktopicon

[Run]
Filename: "{app}\Pips.exe"; Description: "{cm:LaunchProgram,Pips}"; Flags: nowait postinstall skipifsilent

[UninstallRun]
Filename: "{app}\Pips.exe"; Parameters: "--stop"; Flags: runhidden waituntilterminated; RunOnceId: "StopPips"

[Code]
var
  ChosenLinkName: String;

function LinkTarget(const Path: String): String;
var
  Shell, Link: Variant;
begin
  Result := '';
  try
    Shell := CreateOleObject('WScript.Shell');
    Link := Shell.CreateShortcut(Path);
    Result := Link.TargetPath;
  except
  end;
end;

function TakenByAnotherProgram(const Path: String): Boolean;
begin
  { A Pips shortcut that does not start this app belongs to something else on this PC. }
  Result := FileExists(Path) and (CompareText(LinkTarget(Path), ExpandConstant('{app}\Pips.exe')) <> 0);
end;

function LinkName(Param: String): String;
begin
  { The shortcuts are called Pips. Where another program already has a Pips shortcut in the Start menu or on
    the desktop (juw12/projects#176), this app's shortcuts are called Pips Desktop and that one is left alone. }
  if ChosenLinkName = '' then
  begin
    if TakenByAnotherProgram(ExpandConstant('{userprograms}\Pips.lnk')) or
       TakenByAnotherProgram(ExpandConstant('{userdesktop}\Pips.lnk')) then
      ChosenLinkName := 'Pips Desktop'
    else
      ChosenLinkName := 'Pips';
  end;
  Result := ChosenLinkName;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  ResultCode: Integer;
begin
  Result := '';
  { Updating: close an open Pips window first so its files can be replaced. }
  if FileExists(ExpandConstant('{app}\Pips.exe')) then
    Exec(ExpandConstant('{app}\Pips.exe'), '--stop', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  Attempt: Integer;
  Folder: String;
begin
  { Pips.exe ran from this folder a moment ago (--stop above, or a window that was just closed). Windows can
    hold its runtime files for a second or two after it ends, and they would stay behind. Try again for up to
    ten seconds. Only the app's own _internal folder is removed this way, never anything else in the folder;
    what a person saved is kept outside this folder and stays. }
  if CurUninstallStep <> usPostUninstall then
    Exit;
  Folder := ExpandConstant('{app}');
  for Attempt := 1 to 20 do
  begin
    if not DirExists(Folder) then
      Break;
    Sleep(500);
    DelTree(Folder + '\_internal', True, True, True);
    RemoveDir(Folder);
  end;
end;
