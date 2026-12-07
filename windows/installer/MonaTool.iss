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
ShowLanguageDialog=auto
LanguageDetectionMethod=uilanguage
CloseApplications=force
RestartApplications=no

[Languages]
; Engelsk er hovedsproget; dansk vælges automatisk, hvis Windows er på dansk.
Name: "english"; MessagesFile: "compiler:Default.isl"
Name: "danish"; MessagesFile: "compiler:Languages\Danish.isl"


[Messages]
english.WelcomeLabel2=This will install [name/ver] on your computer.%n%nMona scans books with the camera, turns them into e-books (EPUB) and reads them aloud as audiobooks (MP3 and M4B).%n%nEverything the program needs is included. You do not need to install Python or ffmpeg.
danish.WelcomeLabel2=Dette installerer [name/ver] på din computer.%n%nMona scanner bøger med kameraet, laver dem til e-bøger (EPUB) og indtaler dem som lydbøger (MP3 og M4B).%n%nAlt det, programmet skal bruge, følger med. Du behøver ikke installere Python eller ffmpeg.

[CustomMessages]
english.ScanComment=Scan books to e-book and audiobook
danish.ScanComment=Scan bøger til e-bog og lydbog
english.MyAudiobooks=My audiobooks
danish.MyAudiobooks=Mine lydbøger
english.ReadMe=Read me
danish.ReadMe=Læs mig
english.UninstallMona=Uninstall Mona
danish.UninstallMona=Afinstaller Mona

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[Files]
Source: "{#SourceDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\README.txt"; DestDir: "{app}"; Flags: ignoreversion isreadme; Languages: english
Source: "..\LAES-MIG.txt"; DestDir: "{app}"; Flags: ignoreversion isreadme; Languages: danish

[InstallDelete]
; Gamle genveje med det andet sprogs navn
Type: files; Name: "{group}\Mine lydbøger.lnk"
Type: files; Name: "{group}\My audiobooks.lnk"
Type: files; Name: "{group}\Læs mig.lnk"
Type: files; Name: "{group}\Read me.lnk"
Type: files; Name: "{group}\Afinstaller Mona.lnk"
Type: files; Name: "{group}\Uninstall Mona.lnk"
; Fjern genveje fra før omdøbningen fra "Mona Tool" til "Mona".
Type: filesandordirs; Name: "{autoprograms}\Mona Tool"
Type: files; Name: "{autodesktop}\Mona Tool.lnk"
; Ryd gamle programfiler ved opdatering (brugerens bøger ligger i Dokumenter og røres ikke)
Type: filesandordirs; Name: "{app}\_internal"

[Icons]
Name: "{group}\Mona"; Filename: "{app}\MonaTool.exe"; Comment: "{cm:ScanComment}"
Name: "{group}\{cm:MyAudiobooks}"; Filename: "{userdocs}\Mona\Lydbøger"
Name: "{group}\{cm:ReadMe}"; Filename: "{app}\README.txt"; Languages: english
Name: "{group}\{cm:ReadMe}"; Filename: "{app}\LAES-MIG.txt"; Languages: danish
Name: "{group}\{cm:UninstallMona}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\Mona"; Filename: "{app}\MonaTool.exe"; Tasks: desktopicon; Comment: "{cm:ScanComment}"

[Dirs]
Name: "{userdocs}\Mona\Lydbøger"; Flags: uninsneveruninstall

[Run]
Filename: "{app}\MonaTool.exe"; Description: "{cm:LaunchProgram,Mona}"; Flags: nowait postinstall skipifsilent

[UninstallRun]
Filename: "{sys}\taskkill.exe"; Parameters: "/F /T /IM MonaTool.exe"; Flags: runhidden; RunOnceId: "StopMonaTool"

[UninstallDelete]
Type: filesandordirs; Name: "{app}\_internal"
