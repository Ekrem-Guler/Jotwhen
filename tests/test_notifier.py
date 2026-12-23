import io
import runpy
import unittest
from pathlib import Path
from unittest.mock import patch

MODULE = Path(__file__).resolve().parents[1] / "desktop" / "zeronote-notifier.py"
DUE = b'{"reminders":[{"id":"a","remindAt":7,"title":"Test"}]}'


class DeliveryTest(unittest.TestCase):
    @patch.dict("os.environ", {"ZERONOTE_WAVE": "1"})
    @patch("subprocess.Popen")
    @patch("subprocess.run")
    @patch("urllib.request.urlopen")
    def test_failure_and_retry(self, urlopen, notify, wave):
        check = runpy.run_path(str(MODULE))["check_due_reminders"]
        urlopen.side_effect = [io.BytesIO(DUE), io.BytesIO(DUE), OSError(),
                               io.BytesIO(DUE), io.BytesIO(b"{}")]
        notify.side_effect = [OSError(), None]
        check()
        self.assertEqual(urlopen.call_count, 1)
        wave.assert_not_called()
        check()
        check()
        self.assertEqual(notify.call_count, 2)
        self.assertEqual(urlopen.call_args.args[0].method, "POST")
        wave.assert_called_once()


if __name__ == "__main__":
    unittest.main()
