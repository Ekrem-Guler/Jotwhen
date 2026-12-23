import io
import sys
import tempfile
import unittest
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


if __name__ == "__main__":
    unittest.main()
