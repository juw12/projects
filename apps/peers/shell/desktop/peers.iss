; Peers for Windows - per-user installer (no admin rights). build.py compiles it with:
;   iscc /DAppVersion=1.0.0 /DSourceDir=<dist\Peers> /DOutputDir=<dist> /DIconFile=<build\peers.ico> peers.iss
; Installs to %LOCALAPPDATA%\Programs\Peers, adds Peers to the Start menu (and optionally the desktop) and lists it
; in Settings > Apps. The window keeps its data (what you saved in it) in %LOCALAPPDATA%\Peers, which
; uninstalling leaves in place so a reinstall finds it again.

#ifndef AppVersion
  #define AppVersion "1.0.0"
#endif
#ifndef SourceDir
  #define SourceDir "dist\Peers"
#endif
#ifndef OutputDir
  #define OutputDir "dist"
#endif
#ifndef IconFile
  #define IconFile "build\peers.ico"
#endif

[Setup]
AppId={{F703DFAF-3FC4-5DCD-A709-183A9997151C}
AppName=Peers
AppVersion={#AppVersion}
AppVerName=Peers {#AppVersion}
AppPublisher=Juwen Lie
AppPublisherURL=https://juw12.github.io/projects/peers/
AppSupportURL=https://github.com/juw12/projects
DefaultDirName={autopf}\Peers
DisableDirPage=yes
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
OutputDir={#OutputDir}
OutputBaseFilename=Peers-Windows-Setup
SetupIconFile={#IconFile}
UninstallDisplayIcon={app}\Peers.exe
UninstallDisplayName=Peers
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
Name: "{userprograms}\Peers"; Filename: "{app}\Peers.exe"; Comment: "Verified reviews from real people"
Name: "{userdesktop}\Peers"; Filename: "{app}\Peers.exe"; Comment: "Verified reviews from real people"; Tasks: desktopicon

[Run]
Filename: "{app}\Peers.exe"; Description: "{cm:LaunchProgram,Peers}"; Flags: nowait postinstall skipifsilent

[UninstallRun]
Filename: "{app}\Peers.exe"; Parameters: "--stop"; Flags: runhidden waituntilterminated; RunOnceId: "StopPeers"

[Code]
function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  ResultCode: Integer;
begin
  Result := '';
  { Updating: close an open Peers window first so its files can be replaced. }
  if FileExists(ExpandConstant('{app}\Peers.exe')) then
    Exec(ExpandConstant('{app}\Peers.exe'), '--stop', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  Attempt: Integer;
  Folder: String;
begin
  { Peers.exe ran from this folder a moment ago (--stop above, or a window that was just closed). Windows can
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
