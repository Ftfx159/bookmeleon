!include "WinVer.nsh"
; An open browser keeps the connector's small helper program running. It must stop before its file can be replaced or removed.
!macro StopBridge
  nsExec::Exec '"$SYSDIR\taskkill.exe" /F /IM bookmeleon-bridge.exe'
  Pop $0
!macroend
!macro customInit
  ${IfNot} ${AtLeastWin10}
    MessageBox MB_OK|MB_ICONINFORMATION "BookMeleon needs Windows 10 or Windows 11."
    SetErrorLevel 1
    Quit
  ${EndIf}
  !insertmacro StopBridge
!macroend
!macro customUnInit
  !insertmacro StopBridge
!macroend
; Everything the app wrote into Windows goes away with it, but not during an update.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "BookMeleon"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "BookMeleon"
    DeleteRegKey HKCU "Software\Classes\CLSID\{7B0F3E0B-5E0C-4C6B-9A53-1E7B5B0E6C41}"
    DeleteRegKey HKCU "Software\Classes\AppUserModelId\com.ftfxtechsolutions.bookmeleon"
    DeleteRegKey HKCU "Software\Google\Chrome\NativeMessagingHosts\com.ftfxtechsolutions.bookmeleon"
    DeleteRegKey HKCU "Software\Chromium\NativeMessagingHosts\com.ftfxtechsolutions.bookmeleon"
    DeleteRegKey HKCU "Software\Microsoft\Edge\NativeMessagingHosts\com.ftfxtechsolutions.bookmeleon"
    DeleteRegKey HKCU "Software\BraveSoftware\Brave-Browser\NativeMessagingHosts\com.ftfxtechsolutions.bookmeleon"
    DeleteRegKey HKCU "Software\Vivaldi\NativeMessagingHosts\com.ftfxtechsolutions.bookmeleon"
    Delete "$SMPROGRAMS\BookMeleon.lnk"
    ; The library stays unless the user says otherwise. A silent uninstall always keeps it.
    MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "Also delete your BookMeleon library and its backups from this PC?$\r$\n$\r$\nBookmarks in your browsers are not touched." /SD IDNO IDNO keepLibrary
    RMDir /r "$APPDATA\BookMeleon"
    keepLibrary:
  ${endIf}
!macroend
