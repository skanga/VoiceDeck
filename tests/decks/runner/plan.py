"""Select trusted runner labels and pin the deployed revision for every leg."""

import json
import os
from verify import deployed

TARGETS = {
    "firefox": ("ubuntu-24.04", "firefox"),
    "chrome": ("windows-2025", "chrome"),
    "edge": ("windows-2025", "msedge"),
    "safari-intel": ("macos-15-intel", "safari"),
    "safari-arm": ("macos-26", "safari"),
}


def matrix(target):
    names = list(TARGETS) if target == "all" else [target]
    return {
        "include": [
            {"target": name, "os": TARGETS[name][0], "browser": TARGETS[name][1]}
            for name in names
        ]
    }


if __name__ == "__main__":
    revision, bundle = deployed(os.environ.get("EXPECTED", ""))
    print("Testing", revision, bundle)
    with open(os.environ["GITHUB_OUTPUT"], "a") as f:
        print("revision=" + revision, file=f)
        print("matrix=" + json.dumps(matrix(os.environ["TARGET"])), file=f)
