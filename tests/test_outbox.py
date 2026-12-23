import io
import sys
import tempfile
import unittest
import urllib.error
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "desktop"))
import zeronote_outbox as queue


class OutboxTest(unittest.TestCase):
    @patch("urllib.request.urlopen")
    def test_replay(self, send):
        with tempfile.TemporaryDirectory() as folder, patch.object(Path, "home", return_value=Path(folder)):
            server = "http://localhost:3000"
            queue.enqueue(server, {"id": "one", "capturedAt": 123, "text": "hello"})
            queue.sync("http://elsewhere", "")
            send.assert_not_called()
            send.side_effect = [OSError(), io.BytesIO(b'{"note":{"id":"wrong"}}'),
                                io.BytesIO(b'{"note":{"id":"one"}}')]
            with self.assertRaises(OSError):
                queue.sync(server, "")
            queue.sync(server, "")
            queue.sync(server, "")
            queue.sync(server, "")
            self.assertEqual(send.call_count, 3)
            self.assertEqual(list(queue.directory(server).glob("*.json")), [])

    @patch("urllib.request.urlopen")
    def test_refused_capture_does_not_block_the_queue(self, send):
        with tempfile.TemporaryDirectory() as folder, patch.object(Path, "home", return_value=Path(folder)):
            server = "http://localhost:3000"
            queue.enqueue(server, {"id": "bad", "capturedAt": 1, "text": "keep me"})
            queue.enqueue(server, {"id": "good", "capturedAt": 2, "text": "hello"})
            failure = lambda code: urllib.error.HTTPError(server, code, "", {}, io.BytesIO(b"{}"))
            send.side_effect = [failure(500), failure(409), io.BytesIO(b'{"note":{"id":"good"}}')]
            with self.assertRaises(urllib.error.HTTPError):
                queue.sync(server, "")
            rejected = queue.sync(server, "")
            self.assertIn("keep me", rejected.read_text())
            self.assertIsNone(queue.sync(server, ""))
            self.assertEqual(list(queue.directory(server).iterdir()), [rejected])


if __name__ == "__main__":
    unittest.main()
