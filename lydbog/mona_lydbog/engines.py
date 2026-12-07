"""Tekst-til-tale-motorer. Alle har samme form: synthesize(tekst, sti) -> lydfil.

  edge   Microsofts neurale stemmer via Edge (gratis, kræver internet, uofficiel adgang: kun til privat brug)
  azure  De samme stemmer via Microsofts officielle Azure Speech API (betalt, må bruges kommercielt).
         Kræver miljøvariablerne AZURE_SPEECH_KEY og AZURE_SPEECH_REGION (fx westeurope).
  piper  Kører helt offline på pc'en (dansk kvalitet er OK, ikke fantastisk)
  tone   Kun til test: laver bip i stedet for tale
"""
from __future__ import annotations
import asyncio
import subprocess
import sys
import time
import wave
from pathlib import Path

# Stemmepresets: (motor, sprog, køn) -> stemme-id
VOICES = {
    "edge": {
        ("da", "kvinde"): "da-DK-ChristelNeural",
        ("da", "mand"): "da-DK-JeppeNeural",
        ("en", "kvinde"): "en-US-AvaMultilingualNeural",
        ("en", "mand"): "en-US-AndrewMultilingualNeural",
    },
    "azure": {
        ("da", "kvinde"): "da-DK-ChristelNeural",
        ("da", "mand"): "da-DK-JeppeNeural",
        ("en", "kvinde"): "en-US-AvaMultilingualNeural",
        ("en", "mand"): "en-US-AndrewMultilingualNeural",
    },
    "piper": {
        # Piper har kun én dansk stemme (mand). Kvinde falder tilbage til den.
        ("da", "kvinde"): "da_DK-talesyntese-medium",
        ("da", "mand"): "da_DK-talesyntese-medium",
        ("en", "kvinde"): "en_US-amy-medium",
        ("en", "mand"): "en_US-ryan-high",
    },
    "tone": {},
}


class Engine:
    name = "base"
    out_ext = "mp3"

    def __init__(self, voice: str, speed: float = 1.0):
        self.voice = voice
        self.speed = speed

    def synthesize(self, text: str, out_path: Path) -> Path:
        raise NotImplementedError


class EdgeEngine(Engine):
    name = "edge"
    out_ext = "mp3"

    def synthesize(self, text: str, out_path: Path) -> Path:
        import edge_tts  # pip install edge-tts
        rate = f"{round((self.speed - 1) * 100):+d}%"
        last_err = None
        for attempt in range(4):
            try:
                asyncio.run(edge_tts.Communicate(text, self.voice, rate=rate).save(str(out_path)))
                if out_path.exists() and out_path.stat().st_size > 0:
                    return out_path
            except Exception as e:  # netværksfejl o.l. -> prøv igen
                last_err = e
            time.sleep(2 * (attempt + 1))
        raise RuntimeError(f"Edge-TTS fejlede efter flere forsøg: {last_err}")


class AzureEngine(Engine):
    """Officiel Azure Speech REST API (https://learn.microsoft.com/azure/ai-services/speech-service/rest-text-to-speech)."""
    name = "azure"
    out_ext = "mp3"

    def __init__(self, voice: str, speed: float = 1.0, key: str | None = None, region: str | None = None):
        super().__init__(voice, speed)
        import os
        self.key = key or os.environ.get("AZURE_SPEECH_KEY", "")
        self.region = region or os.environ.get("AZURE_SPEECH_REGION", "")
        if not self.key or not self.region:
            raise RuntimeError("Azure-stemmen kræver AZURE_SPEECH_KEY og AZURE_SPEECH_REGION (se README).")

    def ssml(self, text: str) -> str:
        from xml.sax.saxutils import escape
        import re
        lang = "-".join(self.voice.split("-")[:2])
        text = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", " ", text)
        rate = f"{round((self.speed - 1) * 100):+d}%"
        return (f'<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="{lang}">'
                f'<voice name="{self.voice}"><prosody rate="{rate}">{escape(text)}</prosody></voice></speak>')

    def synthesize(self, text: str, out_path: Path) -> Path:
        import urllib.request
        import urllib.error
        req = urllib.request.Request(
            f"https://{self.region}.tts.speech.microsoft.com/cognitiveservices/v1",
            data=self.ssml(text).encode("utf-8"), method="POST",
            headers={"Ocp-Apim-Subscription-Key": self.key, "Content-Type": "application/ssml+xml",
                     "X-Microsoft-OutputFormat": "audio-24khz-48kbitrate-mono-mp3", "User-Agent": "mona-lydbog"})
        last_err = None
        for attempt in range(4):
            try:
                with urllib.request.urlopen(req, timeout=120) as r:
                    out_path.write_bytes(r.read())
                if out_path.stat().st_size > 0:
                    return out_path
            except urllib.error.HTTPError as e:
                if e.code in (400, 401, 403):  # forkert nøgle/region eller tekst: nyt forsøg hjælper ikke
                    raise RuntimeError(f"Azure afviste kaldet ({e.code}). Tjek nøgle og region.") from e
                last_err = e
            except Exception as e:
                last_err = e
            time.sleep(2 * (attempt + 1))
        raise RuntimeError(f"Azure-TTS fejlede efter flere forsøg: {last_err}")


class PiperEngine(Engine):
    name = "piper"
    out_ext = "wav"
    _cache: dict = {}

    def __init__(self, voice: str, speed: float = 1.0, model_dir: Path | None = None):
        super().__init__(voice, speed)
        self.model_dir = Path(model_dir or Path.home() / ".mona_tool" / "piper")

    def _load(self):
        key = (self.voice, str(self.model_dir))
        if key in self._cache:
            return self._cache[key]
        try:
            from piper_tts import PiperVoice  # pip install piper-tts
        except ImportError:
            from piper import PiperVoice
        model = self.model_dir / f"{self.voice}.onnx"
        if not model.exists():
            self.model_dir.mkdir(parents=True, exist_ok=True)
            print(f"Henter Piper-stemmen {self.voice} (sker kun første gang)...")
            for mod in ("piper_tts.download_voices", "piper.download_voices"):
                r = subprocess.run([sys.executable, "-m", mod, self.voice,
                                    "--download-dir", str(self.model_dir)])
                if r.returncode == 0 and model.exists():
                    break
            if not model.exists():
                raise RuntimeError(f"Kunne ikke hente Piper-stemmen {self.voice}")
        v = PiperVoice.load(model)
        self._cache[key] = v
        return v

    def synthesize(self, text: str, out_path: Path) -> Path:
        try:
            from piper_tts.config import SynthesisConfig
        except ImportError:
            from piper.config import SynthesisConfig
        voice = self._load()
        cfg = SynthesisConfig(length_scale=1.0 / self.speed, sentence_silence=0.25)
        with wave.open(str(out_path), "wb") as wf:
            voice.synthesize_wav(text, wf, syn_config=cfg)
        return out_path


class ToneEngine(Engine):
    """Testmotor: et bip hvis længde passer til teksten (ca. 15 tegn pr. sekund)."""
    name = "tone"
    out_ext = "wav"

    def synthesize(self, text: str, out_path: Path) -> Path:
        dur = max(0.5, len(text) / 15 / self.speed)
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi",
                        "-i", f"sine=frequency=440:duration={dur:.2f}", "-ar", "24000",
                        "-ac", "1", str(out_path)], check=True)
        return out_path


ENGINES = {"edge": EdgeEngine, "azure": AzureEngine, "piper": PiperEngine, "tone": ToneEngine}


def make_engine(engine: str, language: str, voice: str | None = None,
                gender: str = "kvinde", speed: float = 1.0) -> Engine:
    if engine not in ENGINES:
        raise ValueError(f"Ukendt motor {engine!r}. Vælg mellem {', '.join(ENGINES)}")
    gender = {"female": "kvinde", "male": "mand", "f": "kvinde", "m": "mand"}.get(gender, gender)
    if not voice:
        voice = VOICES[engine].get((language, gender)) or VOICES[engine].get(("en", gender), "tone")
    return ENGINES[engine](voice, speed)
