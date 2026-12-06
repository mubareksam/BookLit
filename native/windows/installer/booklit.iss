; Booklit for Windows — Inno Setup script.
; Compiled by .github/workflows/native-apps.yml after `dotnet publish` produces
; out/windows. Per-user install (no UAC), Start-menu entry, optional desktop
; shortcut and a normal uninstaller. Pass /DMyAppVersion=1.2.3 from CI.

#define MyAppName "Booklit"
#define MyAppPublisher "Booklit"
#define MyAppExeName "Booklit.Windows.exe"
#ifndef MyAppVersion
  #define MyAppVersion "1.0.0"
#endif

[Setup]
AppId={{6E1B1F0C-6E4C-4E3E-9D2E-6F4C3A9B7B21}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppName} {#MyAppVersion}
AppPublisher={#MyAppPublisher}
VersionInfoVersion={#MyAppVersion}
DefaultDirName={localappdata}\Programs\Booklit
DefaultGroupName={#MyAppName}
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
OutputDir=..\..\..\out\installer
OutputBaseFilename=Booklit-Windows-Setup
SetupIconFile=..\Booklit.Windows\Assets\Booklit.ico
UninstallDisplayIcon={app}\{#MyAppExeName}
UninstallDisplayName={#MyAppName}
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.17763

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; GroupDescription: "Shortcuts:"; Flags: unchecked

[Files]
; The publish folder is self-contained: the runtime and the Windows App SDK
; travel with the exe, so the installer needs no prerequisites.
Source: "..\..\..\out\windows\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"
Name: "{group}\Uninstall {#MyAppName}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; Tasks: desktopicon

[Run]
Filename: "{app}\{#MyAppExeName}"; Description: "Open {#MyAppName}"; Flags: nowait postinstall skipifsilent
