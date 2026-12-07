@echo off
rem Dobbeltklik: starter Mona Tool (scanner + lydbog) i browseren.
rem Træk en .epub eller .txt over på filen: laver lydbogen med det samme.
chcp 65001 >nul
cd /d "%~dp0"
where ffmpeg >nul 2>nul || (echo Mangler ffmpeg. Installer med:  winget install Gyan.FFmpeg & pause & exit /b 1)
python -c "import edge_tts" 2>nul || python -m pip install -r requirements.txt
if "%~1"=="" (
  title Mona Tool lydbog
  python -m mona_lydbog --server --aabn
  pause
  exit /b 0
)
python -m mona_lydbog "%~1" %2 %3 %4 %5 %6 %7 %8 %9
pause
