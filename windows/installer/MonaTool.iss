; Inno Setup-script til Mona. Bygges af windows\build.ps1:
;   ISCC.exe /DAppVersion=1.0.0 /DSourceDir=..\..\build\dist\MonaTool /DOutDir=..\..\dist MonaTool.iss
#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif
#ifndef SourceDir
  #define SourceDir "..\..\build\dist\MonaTool"
#endif
#ifndef OutDir
  #define OutDir "..\..\dist"
#endif

[Setup]
AppId={{6E0B2C61-3F1D-4C8A-9E55-4D7A1B2F9C30}
AppName=Mona
AppVersion={#AppVersion}
AppVerName=Mona {#AppVersion}
AppPublisher=Mona
AppPublisherURL=https://github.com/spookenb-dotcom/Mona-Tool
AppSupportURL=https://github.com/spookenb-dotcom/Mona-Tool
VersionInfoVersion={#AppVersion}
VersionInfoDescription=Mona installation
; Installeres for den aktuelle bruger, så der ikke kræves administrator
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
DefaultDirName={autopf}\Mona
DefaultGroupName=Mona
; Programmet hed tidligere "Mona Tool": brug den nye mappe i Start-menuen ved opdatering.
UsePreviousGroup=no
DisableProgramGroupPage=yes
DisableWelcomePage=no
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
OutputDir={#OutDir}
OutputBaseFilename=Mona-Setup-{#AppVersion}
SetupIconFile=..\mona-tool.ico
UninstallDisplayIcon={app}\MonaTool.exe
UninstallDisplayName=Mona
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
CloseApplications=force
RestartApplications=no

[Languages]
Name: "danish"; MessagesFile: "compiler:Languages\Danish.isl"


[Messages]
danish.WelcomeLabel2=Dette installerer [name/ver] på din computer.%n%nMona scanner bøger med kameraet, laver dem til e-bøger (EPUB) og indtaler dem som lydbøger (MP3 og M4B).%n%nAlt det, programmet skal bruge, følger med. Du behøver ikke installere Python eller ffmpeg.

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[Files]
Source: "{#SourceDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\LAES-MIG.txt"; DestDir: "{app}"; Flags: ignoreversion isreadme

[InstallDelete]
; Fjern genveje fra før omdøbningen fra "Mona Tool" til "Mona".
Type: filesandordirs; Name: "{autoprograms}\Mona Tool"
Type: files; Name: "{autodesktop}\Mona Tool.lnk"
; Ryd gamle programfiler ved opdatering (brugerens bøger ligger i Dokumenter og røres ikke)
Type: filesandordirs; Name: "{app}\_internal"

[Icons]
Name: "{group}\Mona"; Filename: "{app}\MonaTool.exe"; Comment: "Scan bøger til e-bog og lydbog"
Name: "{group}\Mine lydbøger"; Filename: "{userdocs}\Mona\Lydbøger"
Name: "{group}\Læs mig"; Filename: "{app}\LAES-MIG.txt"
Name: "{group}\Afinstaller Mona"; Filename: "{uninstallexe}"
Name: "{autodesktop}\Mona"; Filename: "{app}\MonaTool.exe"; Tasks: desktopicon; Comment: "Scan bøger til e-bog og lydbog"

[Dirs]
Name: "{userdocs}\Mona\Lydbøger"; Flags: uninsneveruninstall

[Run]
Filename: "{app}\MonaTool.exe"; Description: "{cm:LaunchProgram,Mona}"; Flags: nowait postinstall skipifsilent

[UninstallRun]
Filename: "{sys}\taskkill.exe"; Parameters: "/F /T /IM MonaTool.exe"; Flags: runhidden; RunOnceId: "StopMonaTool"

[UninstallDelete]
Type: filesandordirs; Name: "{app}\_internal"
