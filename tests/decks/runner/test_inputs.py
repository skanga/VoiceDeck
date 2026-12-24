"""Offline checks for manual diagnostic setup. No private fixtures required."""

import io
import os
import unittest
import zipfile
from unittest.mock import patch

from cryptography.fernet import Fernet, InvalidToken
from pptx import Presentation

from inputs import load, smoke, unpack, validate
from plan import matrix
from verify import deployed


class Diagnostics(unittest.TestCase):
    def test_target_isolation(self):
        rows = matrix("all")["include"]
        self.assertEqual(len(rows), 5)
        for row in rows:
            self.assertEqual(matrix(row["target"])["include"], [row])
        self.assertEqual(matrix("safari-arm")["include"][0]["os"], "macos-26")
        with self.assertRaises(KeyError):
            matrix("unknown")

    def test_public_deck(self):
        deck, clips = smoke()
        slides = Presentation(io.BytesIO(deck)).slides
        self.assertEqual(len(slides), 7)
        self.assertFalse(clips)
        self.assertEqual(len({s.shapes.title.text for s in slides}), 7)
        self.assertEqual(len({s.notes_slide.notes_text_frame.text for s in slides}), 7)

    @patch.dict(os.environ, {}, clear=True)
    def test_no_fallback_to_smoke(self):
        for mode in ("continuous", "restart"):
            with self.assertRaises(ValueError):
                load(mode, [])
        deck, _ = smoke()
        with self.assertRaisesRegex(ValueError, "checksum"):
            validate("continuous", deck, [b"wrong"])
        with self.assertRaisesRegex(ValueError, "number"):
            validate("restart", deck, [])

    def test_archive(self):
        key = Fernet.generate_key()
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as z:
            z.writestr("deck.pptx", smoke()[0])
            z.writestr("0.wav", b"wrong")
        data = Fernet(key).encrypt(buf.getvalue())
        with self.assertRaises(InvalidToken):
            unpack(data, Fernet.generate_key(), "continuous")
        with self.assertRaisesRegex(ValueError, "checksum"):
            unpack(data, key, "continuous")
        with self.assertRaisesRegex(ValueError, "archive"):
            unpack(data, key, "restart")

    @patch("verify.urlopen")
    def test_pin(self, urlopen):
        rev = "a" * 40
        urlopen.side_effect = [
            io.BytesIO(rev.encode()),
            io.BytesIO(b'<script src="./assets/index-ABC123.js">'),
            io.BytesIO(rev.encode()),
        ]
        self.assertEqual(deployed(rev), (rev, "/assets/index-ABC123.js"))
        with self.assertRaises(ValueError):
            deployed("b" * 40)


if __name__ == "__main__":
    unittest.main()
