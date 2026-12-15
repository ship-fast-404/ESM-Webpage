"""Generate the recorded narration from the `say` text: slideshow clips (lib/presentation.ts -> public/audio/slides)
and the Methodology tour (lib/tour.ts -> public/audio/methodology).

Runs fully offline with the open-source Kokoro text-to-speech model (Apache 2.0); no text leaves the machine.
Setup:  pip install kokoro-onnx soundfile
        download kokoro-v1.0.onnx and voices-v1.0.bin from the kokoro-onnx "model-files-v1.0" release
Run:    python scripts/narration.py <folder holding the two model files> [slides|methodology|all]      (from frontend/, on macOS: uses afconvert)
"""
import pathlib, re, subprocess, sys, tempfile

import soundfile
from kokoro_onnx import Kokoro

VOICE, SPEED = "af_heart", 0.95
# Spellings that make the voice pronounce terms the way a person would read them.
SPOKEN = [("ESM", "E S M"), ("SNOMED CT", "Snow-med C T"), ("ResourceTypes", "resource types"), ("ResourceType", "resource type"),
          ("0.458", "zero point four five eight"), ("0.46", "zero point four six"), ("0.25", "zero point two five")]

root = pathlib.Path(__file__).resolve().parent.parent
models = pathlib.Path(sys.argv[1])
kokoro = Kokoro(str(models / "kokoro-v1.0.onnx"), str(models / "voices-v1.0.bin"))


def speak(text: str, target: pathlib.Path) -> None:
    for written, said in SPOKEN:
        text = text.replace(written, said)
    samples, rate = kokoro.create(text, voice=VOICE, speed=SPEED, lang="en-us")
    target.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(suffix=".wav") as wav:
        soundfile.write(wav.name, samples, rate)
        subprocess.run(["afconvert", "-f", "m4af", "-d", "aac", "-b", "64000", wav.name, str(target)], check=True)
    print(f"{target.parent.name}/{target.name}  {len(samples) / rate:.1f}s")


which = sys.argv[2] if len(sys.argv) > 2 else "all"          # slides | methodology | all
if which in ("slides", "all"):
    source = (root / "lib" / "presentation.ts").read_text()
    for number, text in re.findall(r'\{ n: (\d+), chapter: \d, title: "[^"]+", caption: "[^"]+", say: "([^"]+)" \}', source):
        speak(text, root / "public" / "audio" / "slides" / f"slide-{int(number):02d}.m4a")
if which in ("methodology", "all"):
    source = (root / "lib" / "tour.ts").read_text()
    for stop, text in re.findall(r'\{ id: "([a-z-]+)", label: "[^"]+", target: "[^"]+", block: "[a-z]+", say: "([^"]+)"', source):
        speak(text, root / "public" / "audio" / "methodology" / f"{stop}.m4a")
