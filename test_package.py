import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
import zipfile

HERE=Path(__file__).parent.resolve()
FILES=['module.json','compat.mjs','lang/ja.json','LICENSE','README.md']

class PackageTests(unittest.TestCase):
    def setUp(self):
        folder=tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root=Path(folder.name)
        (self.root/'lang').mkdir()
        for f in FILES: shutil.copy(HERE/f,self.root/f)
        self.version=json.loads((self.root/'module.json').read_text())['version']
        self.zip=self.root/f'das-ja-{self.version}.zip'

    def package(self,*args):
        return subprocess.run([sys.executable,HERE/'package.py',*args],cwd=self.root,capture_output=True,text=True)

    def test_build(self):
        self.assertEqual(self.package('--tag','v'+self.version,'--notes','notes.md').returncode,0)
        self.assertTrue((self.root/'notes.md').read_text().strip())
        with zipfile.ZipFile(self.zip) as z: self.assertEqual(z.namelist(),FILES)
        first=self.zip.read_bytes()
        self.assertNotEqual(self.package().returncode,0)   # never replaced by accident
        self.assertEqual(self.package('--force').returncode,0)
        self.assertEqual(self.zip.read_bytes(),first)
        self.assertEqual(self.package('--verify',self.zip.name).returncode,0)

    def test_tampered(self):
        self.package()
        with zipfile.ZipFile(self.zip) as z: content={f:z.read(f) for f in FILES}
        for changed in [{**content,'compat.mjs':b'alert(1)'},{**content,'extra.mjs':b''},
                        {f:content[f] for f in FILES[:-1]}]:
            with zipfile.ZipFile(self.root/'bad.zip','w') as z:
                for f,data in changed.items(): z.writestr(f,data)
            self.assertNotEqual(self.package('--verify','bad.zip').returncode,0)

    def test_versions(self):
        self.assertNotEqual(self.package('--check','--tag','v0.0.0').returncode,0)
        original=(self.root/'module.json').read_text()
        for old,new in [(f'"version": "{self.version}"','"version": "99.0.0"'),
                        ('github.com/kenken-trpg/das-ja','github.com/someone/else')]:
            self.assertIn(old,original)
            (self.root/'module.json').write_text(original.replace(old,new))
            self.assertNotEqual(self.package('--check').returncode,0,new)
        (self.root/'module.json').write_text(original)
        self.assertEqual(self.package('--check').returncode,0)
        readme=self.root/'README.md'
        readme.write_text(readme.read_text().replace(f'- **{self.version}**：','- '))
        self.assertNotEqual(self.package('--check').returncode,0)

if __name__=='__main__': unittest.main()
