"""Saml det hele: bog -> tale pr. bid -> kapitler -> MP3-filer og/eller M4B."""
from __future__ import annotations
import hashlib
import re
import shutil
import subprocess
from pathlib import Path
from typing import Callable, Optional

from .engines import Engine
from .models import Book
from .textprep import split_chunks

SR = 24000  # samplerate for mellemfiler


def _ff(*args: str):
    subprocess.run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", *args], check=True)


def _duration(path: Path) -> float:
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration",
                          "-of", "default=nw=1:nk=1", str(path)],
                         capture_output=True, text=True, check=True).stdout
    return float(out.strip())


def _safe(name: str, maxlen: int = 60) -> str:
    name = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "", name).strip(" .")
    return (name or "uden titel")[:maxlen]


def _entry(path: Path) -> str:
    # Linje til ffmpegs concat-liste; ' i stien skal escapes
    return "file '" + path.resolve().as_posix().replace("'", "'\\''") + "'"


def _silence(path: Path, seconds: float):
    if not path.exists():
        _ff("-f", "lavfi", "-i", f"anullsrc=r={SR}:cl=mono", "-t", f"{seconds}",
            "-c:a", "pcm_s16le", str(path))


def build_audiobook(book: Book, engine: Engine, out_dir: str | Path,
                    formats: tuple[str, ...] = ("mp3", "m4b"),
                    announce_titles: bool = True, keep_work: bool = False,
                    mp3_bitrate: str = "64k", m4b_bitrate: str = "64k",
                    progress: Optional[Callable[[str], None]] = print,
                    tick: Optional[Callable[[int, int], None]] = None) -> dict:
    """Lav lydbogen. Kan genoptages: allerede lavede bidder springes over.

    tick(færdige, i_alt) kaldes efter hver bid tale (bruges til fremskridtsbjælke)."""
    log = progress or (lambda *_: None)
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    work = out_dir / ".arbejde"
    work.mkdir(exist_ok=True)
    gap_short, gap_long = work / "pause_kort.wav", work / "pause_lang.wav"
    _silence(gap_short, 0.4)
    _silence(gap_long, 1.5)

    chapter_wavs: list[tuple[str, Path]] = []
    n = len(book.chapters)
    all_pieces = [([ch.title] if announce_titles and ch.title else []) + split_chunks(ch.text)
                  for ch in book.chapters]
    total, done = sum(len(p) for p in all_pieces), 0
    for ci, ch in enumerate(book.chapters, 1):
        pieces = all_pieces[ci - 1]
        log(f"Kapitel {ci}/{n}: {ch.title} ({len(pieces)} bidder)")
        ch_dir = work / f"k{ci:03d}"
        ch_dir.mkdir(exist_ok=True)
        list_lines = []
        for pi, piece in enumerate(pieces):
            # Filnavn ud fra indhold+stemme, så ændret tekst bliver lavet om
            h = hashlib.sha1(f"{engine.name}|{engine.voice}|{engine.speed}|{piece}".encode()).hexdigest()[:10]
            raw = ch_dir / f"{pi:04d}_{h}.{engine.out_ext}"
            norm = ch_dir / f"{pi:04d}_{h}.norm.wav"
            if not norm.exists():
                engine.synthesize(piece, raw)
                _ff("-i", str(raw), "-ar", str(SR), "-ac", "1", "-c:a", "pcm_s16le", str(norm))
                raw.unlink(missing_ok=True)
            list_lines.append(_entry(norm))
            done += 1
            if tick:
                tick(done, total)
            gap = gap_long if (pi == 0 and announce_titles) else gap_short
            list_lines.append(_entry(gap))
        list_lines.append(_entry(gap_long))
        lst = ch_dir / "liste.txt"
        lst.write_text("\n".join(list_lines), encoding="utf-8")
        ch_wav = work / f"kapitel_{ci:03d}.wav"
        _ff("-f", "concat", "-safe", "0", "-i", str(lst), "-c:a", "pcm_s16le", str(ch_wav))
        chapter_wavs.append((ch.title, ch_wav))

    result: dict = {"mp3": [], "m4b": None}
    album = book.title
    cover = None
    if book.cover:
        cover = work / f"cover.{book.cover_ext}"
        cover.write_bytes(book.cover)

    if "mp3" in formats:
        mp3_dir = out_dir / "mp3"
        mp3_dir.mkdir(exist_ok=True)
        for ci, (title, wav) in enumerate(chapter_wavs, 1):
            mp3 = mp3_dir / f"{ci:02d} - {_safe(title)}.mp3"
            args = ["-i", str(wav)]
            if cover:
                args += ["-i", str(cover), "-map", "0:a", "-map", "1:v", "-c:v", "copy",
                         "-id3v2_version", "3", "-metadata:s:v", "title=Cover",
                         "-metadata:s:v", "comment=Cover (front)"]
            args += ["-c:a", "libmp3lame", "-b:a", mp3_bitrate,
                     "-metadata", f"title={title}", "-metadata", f"album={album}",
                     "-metadata", f"artist={book.author}", "-metadata", f"track={ci}/{len(chapter_wavs)}",
                     "-metadata", "genre=Audiobook", str(mp3)]
            _ff(*args)
            result["mp3"].append(mp3)
        log(f"MP3: {len(result['mp3'])} filer i {mp3_dir}")

    if "m4b" in formats:
        # Én fil med kapitelmærker
        lst = work / "alle.txt"
        lst.write_text("\n".join(_entry(w) for _, w in chapter_wavs), encoding="utf-8")
        meta = [";FFMETADATA1", f"title={_esc(book.title)}", f"album={_esc(book.title)}",
                f"artist={_esc(book.author)}", "genre=Audiobook"]
        t = 0.0
        for title, wav in chapter_wavs:
            d = _duration(wav)
            meta += ["[CHAPTER]", "TIMEBASE=1/1000", f"START={int(t * 1000)}",
                     f"END={int((t + d) * 1000)}", f"title={_esc(title)}"]
            t += d
        meta_file = work / "kapitler.txt"
        meta_file.write_text("\n".join(meta) + "\n", encoding="utf-8")
        m4b = out_dir / f"{_safe(book.title)}.m4b"
        args = ["-f", "concat", "-safe", "0", "-i", str(lst), "-i", str(meta_file)]
        if cover:
            args += ["-i", str(cover), "-map", "0:a", "-map", "2:v", "-c:v", "copy",
                     "-disposition:v:0", "attached_pic"]
        else:
            args += ["-map", "0:a"]
        args += ["-map_metadata", "1", "-map_chapters", "1", "-c:a", "aac", "-b:a", m4b_bitrate,
                 "-movflags", "+faststart", "-f", "mp4", str(m4b)]
        _ff(*args)
        result["m4b"] = m4b
        log(f"M4B: {m4b}  ({t / 60:.1f} min, {len(chapter_wavs)} kapitler)")

    if not keep_work:
        shutil.rmtree(work, ignore_errors=True)
    return result


def _esc(s: str) -> str:
    return re.sub(r"([=;#\\\n])", r"\\\1", s or "")
