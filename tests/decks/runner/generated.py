"""Generate public short notes and real PCM for candidate browser tests."""

from array import array
import io
import json
from pathlib import Path
from piper import PiperVoice, SynthesisConfig
import numpy as np
import wave
from spoken import CASES, CONTRASTS

from pptx import Presentation


def wav(samples):
    output = io.BytesIO()
    with wave.open(output, "wb") as stream:
        stream.setparams((1, 2, 16000, 0, "NONE", ""))
        stream.writeframes(samples.tobytes())
    return output.getvalue()


def generate(folder):
    folder.mkdir(exist_ok=True)
    notes = [
        "The sun is rising over the mountains.",
        "A small boat is crossing the river.",
        "The children are playing in the garden.",
        "The birds are singing.",
        "The train is leaving the station.",
        "A little dog is running on the beach.",
        "Thank you for joining us today.",
    ]
    voice = PiperVoice.load("voice.onnx")
    config = SynthesisConfig(noise_scale=0.0, noise_w_scale=0.0, length_scale=1.12)
    deck = Presentation()
    recording = array("h")
    ends = []
    def speak(note, speaker=voice, settings=config):
        audio = np.concatenate([chunk.audio_float_array for chunk in speaker.synthesize(note, syn_config=settings)])
        samples = np.interp(np.arange(0, len(audio), speaker.config.sample_rate / 16000), np.arange(len(audio)), audio)
        pcm = array("h", (samples * 30000).astype("<i2").tobytes())
        last = max(j for j, sample in enumerate(pcm) if abs(sample) > 160)
        return array("h", [0] * 3200) + pcm[:last + 1]

    for i, note in enumerate(notes):
        slide = deck.slides.add_slide(deck.slide_layouts[0])
        slide.shapes.title.text = f"Scene {i + 1}"
        slide.notes_slide.notes_text_frame.text = note
        clip = speak(note)
        (folder / f"{i}.wav").write_bytes(wav(clip))
        recording.extend(clip)
        ends.append(len(recording) / 16)
        recording.extend([0] * 3200)
    (folder / "command.wav").write_bytes(wav(speak("Let’s take some questions.")))
    (folder / "advance.wav").write_bytes(wav(speak("Advance one slide.")))
    for i, (phrase, *_) in enumerate(CASES):
        (folder / f"spoken-{i}.wav").write_bytes(wav(speak(phrase + ".")))
    normal = SynthesisConfig(noise_scale=0.0, noise_w_scale=0.0, length_scale=1.0)
    for name in sorted({name for name, _ in CONTRASTS}):
        speaker = PiperVoice.load(name + ".onnx")
        for i, (current, phrase) in enumerate(CONTRASTS):
            if current == name:
                (folder / f"contrast-{i}.wav").write_bytes(wav(speak(phrase + ".", speaker, normal)))
        del speaker
    deck.save(folder / "test.pptx")
    (folder / "continuous.wav").write_bytes(wav(recording))
    (folder / "ends.json").write_text(json.dumps(ends[:-1]))


if __name__ == "__main__":
    generate(Path("speech"))
