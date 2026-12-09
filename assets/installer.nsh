!macro customInstall
  CreateDirectory "$SMPROGRAMS\AI 电脑管家"
  CreateShortcut "$DESKTOP\AI 电脑管家.lnk" "$INSTDIR\AI 电脑管家.exe" "" "$INSTDIR\resources\app.asar.unpacked\assets\app-icon.ico" 0
  CreateShortcut "$SMPROGRAMS\AI 电脑管家\AI 电脑管家.lnk" "$INSTDIR\AI 电脑管家.exe" "" "$INSTDIR\resources\app.asar.unpacked\assets\app-icon.ico" 0
!macroend

!macro customUnInstall
  Delete "$DESKTOP\AI 电脑管家.lnk"
  Delete "$SMPROGRAMS\AI 电脑管家\AI 电脑管家.lnk"
  RMDir "$SMPROGRAMS\AI 电脑管家"
!macroend
