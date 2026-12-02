"""Dependency-free structural checks; NOT a browser layout/rendering test."""
import hashlib
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import unittest

ROOT = Path(__file__).resolve().parents[2]


class Markup(HTMLParser):
    def __init__(self, html):
        super().__init__();self.tags=[];self.feed(html)
    def handle_starttag(self, tag, attrs):self.tags.append((tag,dict(attrs)))


class AtlasLocalizationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.html=(ROOT/'src/research/atlas.html').read_text()
        cls.css=(ROOT/'src/research/atlas.css').read_text()
        cls.client=(ROOT/'src/research/atlas-client.js').read_text()
        cls.tags=Markup(cls.html).tags
        cls.copy=json.JSONDecoder().raw_decode(cls.client.split('const COPY = ',1)[1])[0]

    def test_default_language_and_dark_color_scheme(self):
        self.assertIn(('html',{'lang':'fa','dir':'rtl'}),self.tags)
        self.assertTrue(any(t=='meta' and a.get('name')=='color-scheme' and a.get('content')=='dark' for t,a in self.tags))

    def test_all_copy_keys_are_bilingual_and_referenced_keys_exist(self):
        self.assertGreater(len(self.copy),70)
        for key,pair in self.copy.items():
            self.assertEqual(len(pair),2,key);self.assertTrue(all(isinstance(s,str) and s.strip() for s in pair),key)
        for _,attrs in self.tags:
            for name in ['data-i18n','data-i18n-aria']:
                if name in attrs:self.assertIn(attrs[name],self.copy)

    def test_no_duplicate_ids_or_inline_active_code(self):
        ids=[a['id'] for _,a in self.tags if 'id' in a];self.assertEqual(len(ids),len(set(ids)))
        for tag,a in self.tags:
            self.assertNotEqual(tag,'style')
            self.assertFalse(any(k.startswith('on') for k in a))
            if tag=='script':self.assertEqual(a.get('src'),'/research/database-atlas/atlas.js')

    def test_fonts_are_local_and_identifiers_use_isolated_ltr_nodes(self):
        self.assertNotIn('@import',self.css);self.assertNotIn('https://',self.css)
        self.assertIn("url('/fonts/",self.css)
        self.assertIn("n.dir='ltr'",self.client);self.assertNotIn('.innerHTML',self.client)

    def test_mobile_picker_list_and_downloads_are_available(self):
        ids={a.get('id') for _,a in self.tags}
        self.assertTrue({'table-select','table-browser','clear-search','language','retry','csv'}<=ids)
        self.assertIn('max-height:190px',self.css)
        self.assertIn('font-size:16px',self.css)
        self.assertIn('export-actions',self.html)
        # CSV lives in main, not the sidebar hidden on phones.
        self.assertGreater(self.html.index('id="csv"'),self.html.index('<main'))

    def test_scientific_scope_and_schema_identity_unchanged(self):
        s=json.loads((ROOT/'src/research/schema-snapshot.json').read_text())
        self.assertEqual(s['sha256'],'3651dff5ce9e164d4def07ef44e1810b8c8e293f1f625be808df6a7600f380d3')
        self.assertEqual(hashlib.sha256(json.dumps(s['tables'],sort_keys=True,separators=(',',':')).encode()).hexdigest(),s['sha256'])
        self.assertIn('پیوندهای ستونی',self.copy['glossaryFK'][0]);self.assertIn('253 counts column links',self.copy['glossaryFK'][1])
        self.assertIn('not prove enforcement',self.copy['methodDText'][1])
        self.assertIn('not the total count',self.copy['findingsText'][1])

    def test_plain_text_contrast(self):
        def luminance(color):
            components=[int(color[i:i+2],16)/255 for i in (1,3,5)]
            components=[c/12.92 if c<=.04045 else ((c+.055)/1.055)**2.4 for c in components]
            return sum(a*b for a,b in zip(components,[.2126,.7152,.0722]))
        values=dict(re.findall(r'(--[\w-]+):(#[0-9a-f]{6})',self.css.split('*{',1)[0]))
        for foreground in ['--ink','--muted','--accent']:
            ratio=(luminance(values[foreground])+.05)/(luminance(values['--panel'])+.05)
            self.assertGreaterEqual(ratio,4.5,foreground)


if __name__=='__main__':unittest.main()
