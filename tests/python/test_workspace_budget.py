import importlib.util
import tempfile
import unittest
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]
spec=importlib.util.spec_from_file_location('budget',ROOT/'tools/workspace-budget.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class WorkspaceBudgetTests(unittest.TestCase):
 def test_counts_hidden_git_and_dependencies_not_just_snapshot_eligible_files(self):
  with tempfile.TemporaryDirectory() as temp:
   root=Path(temp)
   for directory in ['.git','node_modules','.cache','source']:
    (root/directory).mkdir();(root/directory/'fixture').write_bytes(b'x'*17)
   result=m.measure(root)
   self.assertEqual(result['apparent_bytes'],68);self.assertEqual(result['files'],4)
 def test_does_not_follow_external_symlinks(self):
  with tempfile.TemporaryDirectory() as temp, tempfile.TemporaryDirectory() as outside:
   (Path(outside)/'unrelated').write_bytes(b'x'*3000);(Path(temp)/'link').symlink_to(outside,target_is_directory=True)
   self.assertEqual(m.measure(temp)['apparent_bytes'],0)
if __name__=='__main__':unittest.main()
