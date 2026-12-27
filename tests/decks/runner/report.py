"""Render only a complete, matching set of live speech results."""

from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re

from spoken import CASES, CONTRASTS

START = "<!-- live-speech:start -->"
END = "<!-- live-speech:end -->"
TARGETS = {
    "firefox": "Firefox · Linux",
    "firefox-windows": "Firefox · Windows",
    "chrome": "Chrome · Windows",
    "edge": "Edge · Windows",
    "safari-intel": "Safari · Intel Mac, macOS 15",
    "safari-arm": "Safari · Apple silicon, macOS 15",
    "safari-26": "Safari · Apple silicon, macOS 26",
}


def render(folder, revision, wrapper, date, run_url):
    if not re.fullmatch(r"[0-9a-f]{40}", revision) or not re.fullmatch(r"[0-9a-f]{64}", wrapper):
        raise ValueError("Invalid release identity")
    rows = []
    engines = set()
    for target, label in TARGETS.items():
        data = json.loads((folder / f"{target}.json").read_text())
        if (data["target"], data["revision"], data["wrapper"]) != (target, revision, wrapper):
            raise ValueError(f"Wrong build or target for {label}")
        if data.get("spoken") != [phrase for phrase, *_ in CASES]:
            raise ValueError(f"Incomplete spoken commands on {label}")
        if data.get("contrasts") != [list(pair) for pair in CONTRASTS]:
            raise ValueError(f"Incomplete voice contrast checks on {label}")
        commands = data.get("command_final_ms")
        if (not isinstance(commands, dict) or set(commands) != {phrase for phrase, *_ in CASES}
                or any(type(ms) is not int or ms < 0 for ms in commands.values())):
            raise ValueError(f"Invalid command timings on {label}")
        engines.add(data["engine"])
        values = []
        for mode in ("paused", "continuous"):
            pairs = data[mode]
            if len(pairs) != 6:
                raise ValueError(f"Expected six {mode} advances on {label}")
            for presenter, audience in pairs:
                if (type(presenter) not in (int, float) or type(audience) not in (int, float)
                        or not 0 <= presenter <= audience < 2000):
                    raise ValueError(f"Invalid {mode} timing on {label}")
            values.append(max(pair[1] for pair in pairs))
        rows.append(f"| {label} | {values[0]:,.1f} | {values[1]:,.1f} | {max(commands.values()):,} |")
    if len(engines) != 1:
        raise ValueError("Mixed engines")
    engine = engines.pop()
    if not re.fullmatch(r"v[0-9]+\.[0-9]+\.[0-9]+|legacy", engine):
        raise ValueError("Unexpected engine version")
    voices = {"lessac"} | {name for name, phrase in CONTRASTS if phrase == "Next slide"}
    negatives = sum(phrase != "Next slide" for _, phrase in CONTRASTS)
    return "\n".join([
        START,
        "## Live browser tests",
        "",
        f"**All {len(rows) * 12} automatic advances passed** on {date}. No slide advanced early, "
        "and every audience image matched the presenter’s slide. Speaker notes stayed private.",
        "",
        f"All {len(CASES)} [voice commands](docs/VOICE_COMMANDS.md) passed on each of the {len(rows)} targets "
        "using synthesized English speech through the live microphone input and sherpa-onnx. "
        f"On each target, “next slide” worked with {len(voices)} voices and {negatives} similar phrases caused no advances. "
        "Five consecutive commands also moved the presenter and audience together without restarting the microphone. "
        "Six personal phrases moved the slides as assigned across all four directions only after opt-in.",
        "",
        "Times are in milliseconds. The two speech columns show the slowest audience update across six advances. "
        "Both screens must advance in under 2,000 ms after the last word. "
        "The command column shows the longest wait from the end of a recording to the final recognition result "
        "across all 16 commands.",
        "",
        "| Browser | Paused speech | Continuous speech | Slowest command |",
        "| --- | ---: | ---: | ---: |",
        *rows,
        "",
        "The test plays synthetic speech through a virtual microphone on a seven-slide deck. "
        "It pauses and resumes the microphone between slides, then repeats with one continuous recording.",
        "",
        f"[Last passing run]({run_url}) · [Release `{revision[:8]}`](https://github.com/skanga/VoiceDeck/commit/{revision}) · "
        f"sherpa-onnx {engine}",
        END,
    ])


def replace(text, section):
    if text.count(START) != 1 or text.count(END) != 1 or text.index(END) < text.index(START):
        raise ValueError("Expected one marked README section")
    return text[:text.index(START)] + section + text[text.index(END) + len(END):]


if __name__ == "__main__":
    run = f"{os.environ['GITHUB_SERVER_URL']}/{os.environ['GITHUB_REPOSITORY']}/actions/runs/{os.environ['GITHUB_RUN_ID']}"
    section = render(Path("reports"), os.environ["RELEASE"], os.environ["WRAPPER_SHA"],
                     datetime.now(timezone.utc).date().isoformat(), run)
    readme = Path("README.md")
    readme.write_text(replace(readme.read_text(), section))
    with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as output:
        print(section, file=output)
