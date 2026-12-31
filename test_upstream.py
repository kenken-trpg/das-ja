import json
import unittest
from unittest.mock import patch
import upstream_notice as notice
from update import compare

class UpstreamTests(unittest.TestCase):
    def test_counts(self):
        diff=compare({'a':'A','b':'B','c':'C'},{'a':'D','x':'B','y':'E'}, {})
        self.assertEqual({k:len(v) for k,v in diff.items()},dict(changed=1,added=1,moved=1,removed=1))
        self.assertEqual(diff['moved'][0][:2],('b','x'))

    def test_same_version(self):
        row=dict(module='core',base=dict(version='1',commit='abc'),version='1',commit='def',
                 counts=dict(added=0,changed=0,moved=0,removed=0))
        self.assertFalse(notice.summary([dict(row,target='公開版')],'a/b'))
        row['counts']['added']=2
        table=notice.summary([dict(row,target=t) for t in ('公開版','開発版')],'a/b')
        self.assertIn('公開版',table)
        self.assertIn('開発版',table)
        self.assertIn('abc...def',table)

    @patch('upstream_notice.api')
    def test_issue_lifecycle(self,api):
        api.return_value='[[]]'
        notice.notify('a/b','report')
        self.assertIn('title='+notice.TITLE,api.call_args.args)
        api.return_value=json.dumps([[dict(number=1,body='other')],[dict(number=2,body=notice.MARKER+'\nreport')]])
        api.reset_mock()
        notice.notify('a/b','report')
        self.assertEqual(api.call_count,1)
        notice.notify('a/b','new')
        self.assertEqual(api.call_args.args[0],'repos/a/b/issues/2')
        self.assertIn('body='+notice.MARKER+'\nnew',api.call_args.args)
        notice.notify('a/b','')
        self.assertIn('state=closed',api.call_args.args)
