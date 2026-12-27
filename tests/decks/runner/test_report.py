"""Check that only complete, synchronized live runs can replace the table."""

import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from spoken import CASES, CONTRASTS
from report import START, END, TARGETS, render, replace


class ReportTest(unittest.TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.folder = Path(directory.name)
        for target in TARGETS:
            self.save(target=target)

    def save(self, target="edge", **updates):
        data = dict(target=target, revision="a" * 40, wrapper="b" * 64, engine="v1.2.3",
                    spoken=[phrase for phrase, *_ in CASES], contrasts=CONTRASTS,
                    command_final_ms={phrase: 500 + i for i, (phrase, *_) in enumerate(CASES)},
                    paused=[[20, 30]] * 5 + [[50, 1200]], continuous=[[10, 21]] * 6)
        (self.folder / f"{target}.json").write_text(json.dumps({**data, **updates}))

    def report(self):
        return render(self.folder, "a" * 40, "b" * 64, "2026-12-25", "https://example.com")

    def test_maxima_and_scope(self):
        block = self.report()
        self.assertIn("All 16", block)
        self.assertIn("4 voices", block)
        self.assertIn("18 similar phrases", block)
        self.assertIn("84 automatic advances", block)
        self.assertIn("| 1,200.0 | 21.0 | 515 |", block)
        text = "intro" + START + "previous" + END + "credits"
        self.assertEqual(replace(text, block), "intro" + block + "credits")
        self.assertEqual(replace(replace(text, block), block), replace(text, block))
        for bad in ["", END + START, text + text]:
            with self.assertRaises(ValueError):
                replace(bad, block)

    def test_reject_incomplete_or_mixed_builds(self):
        for change in [dict(contrasts=[]), dict(spoken=[]), dict(spoken=["Next slide"]*16), dict(wrapper="c"*64), dict(revision="d"*40), dict(engine="legacy"),
                       dict(paused=[[0, 1]] * 5), dict(continuous=[[0, 1]] * 7)]:
            self.save(**change)
            with self.assertRaises(ValueError):
                self.report()
        (self.folder / "edge.json").unlink()
        with self.assertRaises(FileNotFoundError):
            self.report()

    def test_command_timings(self):
        good = {phrase: 320 for phrase, *_ in CASES}
        for broken in [None, {}, {"Next slide": 100}, {**good, "Next slide": -1},
                       {**good, "Last slide": True}, {**good, "Extra": 30}]:
            self.save(command_final_ms=broken)
            with self.assertRaises(ValueError):
                self.report()

    def test_strict_timing(self):
        for pair in [[-1, 1], [5, 4], [0, 2000], [0, float("nan")], [False, 1]]:
            self.save(continuous=[pair] * 6)
            with self.assertRaises(ValueError):
                self.report()


if __name__ == "__main__":
    unittest.main()
