; KiniBuka for Windows - per-user installer (no admin rights). build.py compiles it with:
;   iscc /DAppVersion=1.0.0 /DSourceDir=<dist\KiniBuka> /DOutputDir=<dist> /DIconFile=<build\kinibuka.ico> kinibuka.iss
; Installs to %LOCALAPPDATA%\Programs\KiniBuka, adds KiniBuka to the Start menu (and optionally the desktop) and lists it
; in Settings > Apps. The window keeps its data (what you saved in it) in %LOCALAPPDATA%\KiniBuka, which
; uninstalling leaves in place so a reinstall finds it again.

#ifndef AppVersion
  #define AppVersion "1.0.0"
#endif
#ifndef SourceDir
  #define SourceDir "dist\KiniBuka"
#endif
#ifndef OutputDir
  #define OutputDir "dist"
#endif
#ifndef IconFile
  #define IconFile "build\kinibuka.ico"
#endif

[Setup]
AppId={{9FA44521-801C-514F-9AB7-20CFFF34A1D7}
AppName=KiniBuka
AppVersion={#AppVersion}
AppVerName=KiniBuka {#AppVersion}
AppPublisher=Juwen Lie
AppPublisherURL=https://juw12.github.io/projects/kinibuka/
AppSupportURL=https://github.com/juw12/projects
DefaultDirName={autopf}\KiniBuka
DisableDirPage=yes
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
OutputDir={#OutputDir}
OutputBaseFilename=KiniBuka-Windows-Setup
SetupIconFile={#IconFile}
UninstallDisplayIcon={app}\KiniBuka.exe
UninstallDisplayName=KiniBuka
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
Name: "{userprograms}\KiniBuka"; Filename: "{app}\KiniBuka.exe"; Comment: "Find small stalls that are open right now"
Name: "{userdesktop}\KiniBuka"; Filename: "{app}\KiniBuka.exe"; Comment: "Find small stalls that are open right now"; Tasks: desktopicon

[Run]
Filename: "{app}\KiniBuka.exe"; Description: "{cm:LaunchProgram,KiniBuka}"; Flags: nowait postinstall skipifsilent

[UninstallRun]
Filename: "{app}\KiniBuka.exe"; Parameters: "--stop"; Flags: runhidden waituntilterminated; RunOnceId: "StopKiniBuka"

[Code]
function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  ResultCode: Integer;
begin
  Result := '';
  { Updating: close an open KiniBuka window first so its files can be replaced. }
  if FileExists(ExpandConstant('{app}\KiniBuka.exe')) then
    Exec(ExpandConstant('{app}\KiniBuka.exe'), '--stop', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  Attempt: Integer;
  Folder: String;
begin
  { KiniBuka.exe ran from this folder a moment ago (--stop above, or a window that was just closed). Windows can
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
