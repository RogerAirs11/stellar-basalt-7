import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from tools import asset_inventory as media


class AssetInventoryTest(unittest.TestCase):
    def test_streamed_media_identity_and_missing_originals(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root/'docs').mkdir()
            (root/'docs/TURN32_IMAGE_CREDITS.json').write_text('{}')
            (root/'docs/TURN33_IMAGE_CREDITS.json').write_text('{"sources":{}}')
            image = root/'example horse.webp'
            image.write_bytes(b'fixture' * 10000)
            subprocess.run(['git','init','-q'], cwd=root, check=True)
            subprocess.run(['git','add','--',image.name], cwd=root, check=True)
            with patch.object(media,'ROOT',root):
                def state():
                    return list(media.inventory())[0][3]
                self.assertEqual(state(), 'original')
                image.write_bytes(b'preview' * 10000)
                self.assertEqual(state(), 'modified')
                image.unlink()
                self.assertEqual(state(), 'missing')
