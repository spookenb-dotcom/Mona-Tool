MONA FOR WINDOWS
================

Mona scans books, turns them into e-books (EPUB) and reads them aloud
as audiobooks (MP3 and M4B). Everything the program needs is included
in the installation. You do not need to install Python or ffmpeg.

HOW TO USE IT
1. Start "Mona" from the Start menu or the desktop.
   A window with the scanner opens.
2. Scan the pages with the webcam, or choose pictures from the PC.
3. Tap "Recognise text" and then "Make e-book (EPUB)".
4. Tap "Make audiobook". The audiobook is made on the PC and saved in
   Documents\Mona\Lydbøger (shortcut: Start menu > Mona >
   My audiobooks).
Close the window to stop the program. If an audiobook is in progress,
it finishes in the background first.

GOOD TO KNOW
- The app is in English. Switch to Danish with the "Dansk" button at
  the top of the window.
- The first time, the PC must be online: text recognition downloads
  language data, and the voices come from Microsoft over the internet.
- Windows may show "Windows protected your PC" because the program is
  not code-signed. Click "More info" and then "Run anyway".
- Your work in the scanner is saved automatically and is there next time.
- Error log: %LOCALAPPDATA%\Mona\mona-tool.log

UNINSTALLING
Settings > Apps > Mona > Uninstall. Your audiobooks in
Documents\Mona stay where they are.

The program includes ffmpeg (https://ffmpeg.org), which is free software
under the LGPL licence. The source code can be downloaded from
https://ffmpeg.org and https://github.com/BtbN/FFmpeg-Builds.
