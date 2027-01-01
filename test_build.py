import unittest
from build import check,fault,flatten,localize,mask,merge,normalize,read

class TranslationTests(unittest.TestCase):
    def test_sound(self):
        for s,t in [('Hit {name}','{name}に命中'),('<b>Save</b> now','今すぐ<b>保存</b>'),('',''),
                    ('A < B','A < B（比較）'),('Use @item.name','@item.name を使う')]:
            self.assertIsNone(fault(s,t),(s,t))

    def test_broken(self):
        for s,t in [('Text',' '),                                   # empty
                    ('Hit {name}','命中'),('Hit {name}','{nom}に命中'),   # variables
                    ('Hit {name}','{name}と{name}に命中'),
                    ('<b>Save</b>','<b>保存'),                        # tags
                    ('See https://a.example/','https://b.example/ を参照'),
                    ('Use @item.name','@actor.name を使う')]:
            self.assertIsNotNone(fault(s,t),(s,t))

    def test_injected_markup(self):
        for t in ['<script>alert(1)</script>','<img src=x onerror=alert(1)>','<img src=x','<!-- -->','</b>',
                  'javascript:alert(1)','JavaScript:alert(1)','訳 onclick = x','<svg/onload=x>']:
            self.assertIsNotNone(fault('Text',t),t)

    def test_markup_order_and_residual_syntax(self):
        for source,translation in [
            ('<b><i>Text</i></b>','<i><b>訳</b></i>'),
            ('<legacy Text','<different 訳'),
        ]:
            with self.subTest(source=source):
                self.assertIsNotNone(fault(source,translation))
        self.assertIsNone(fault('<b>{name}</b> hits {target}','{target}に<b>{name}</b>が命中'))

    def test_changed_attribute(self):
        self.assertIsNotNone(fault('<a href="https://a.example">x</a>','<a href="https://b.example">x</a>'))
        self.assertIsNotNone(fault('<b>x</b>','<b onclick="x()">x</b>'))

    def test_check_files(self):
        self.assertEqual(check({'a':{'b':'Core','c':'Save'}},{'a':{'b':'Core','c':'保存'}}),{'.a.b':'Core'})
        for t in [{},{'a':'訳','b':'余分'},{'a':{'b':'訳'}},{'a':'{x}'}]:
            with self.assertRaises(SystemExit): check({'a':'Text'},t)

    def test_merge(self):
        d={}
        merge(d,{'A':{'x':'1'}}); merge(d,{'A':{'y':'2'}})
        self.assertEqual(dict(flatten(d)),{'A.x':'1','A.y':'2'})
        with self.assertRaises(SystemExit): merge(d,{'A':{'x':'3'}})

    def test_mask(self):
        self.assertEqual(mask('<b>{n}</b> hits'),('❶❷❸ hits',['<b>','{n}','</b>']))

    def test_normalize_leaves_tokens(self):
        # Every glossary rule on one string: what stands in a variable or a URL must survive.
        for source in ('Reaction {反応}','difficult terrain'):
            self.assertIn('https://a.example/困難',normalize(source,'https://a.example/困難'))
        self.assertEqual(normalize('Reaction','反応'),'リアクション')

    def test_unknown_override(self):
        with self.assertRaises(SystemExit): localize({'NOT':{'A':'KEY'}})   # every override is left over

class ShippedTests(unittest.TestCase):
    def test_module(self):
        module=read('module.json')
        self.assertEqual(module['esmodules'],['compat.mjs'])
        self.assertEqual([l['path'] for l in module['languages']],['lang/ja.json'])
        self.assertNotIn('scripts',module)

if __name__=='__main__': unittest.main()
