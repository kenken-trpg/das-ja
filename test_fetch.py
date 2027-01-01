import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch
import upstream


class FetchTest(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.addCleanup(os.chdir,os.getcwd())
        os.chdir(temp.name)
        self.root=Path('upstream/das-core')
        self.root.mkdir(parents=True)
        self.git('init','--quiet')
        (self.root/'en.json').write_text('{}')
        self.git('add','.')
        self.git('-c','user.name=test','-c','user.email=test@example.invalid','-c','commit.gpgsign=false','commit','--quiet','-m','test')
        self.head=self.git('rev-parse','HEAD')

    def git(self,*args):
        return subprocess.run(['git','-C',str(self.root),*args],check=True,capture_output=True,text=True).stdout.strip()

    def test_already_fetched(self):
        self.assertIn('取得済み',upstream.fetch(('das-core',{'commit':self.head})))

    def test_local_changes_are_kept(self):
        (self.root/'en.json').write_text('{"mine":1}')
        with self.assertRaisesRegex(SystemExit,'そのままにします'):
            upstream.fetch(('das-core',{'commit':'0'*40}))
        self.assertEqual((self.root/'en.json').read_text(),'{"mine":1}')
        self.assertEqual(self.git('rev-parse','HEAD'),self.head)

    def test_invalid_source(self):
        with patch.object(upstream,'git') as git:
            for name,commit in (('../outside','0'*40),('das-core','main'),('das-core','--upload-pack=x'),('das-core','0'*39)):
                with self.subTest(name=name,commit=commit),self.assertRaisesRegex(SystemExit,'正しくありません'):
                    upstream.fetch((name,{'commit':commit}))
            git.assert_not_called()


if __name__=='__main__':
    unittest.main()
