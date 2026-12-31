"""Generate the bilingual index from the pinned English and shipped Japanese strings."""
import html
import re
import sys
from collections import defaultdict
from pathlib import Path
from build import flatten,read,sources

ja=dict(flatten(read('lang/ja.json')))
terms=read('terms.json')
groups=defaultdict(set)
for module in read('sources.json'):
    for key,en in flatten(sources[module]):
        jp=ja[key]
        if en not in terms or not re.fullmatch(r"[A-Za-z][A-Za-z0-9 ’'&/()+-]{0,39}",en): continue
        if not re.search('[ぁ-んァ-ヶ一-龠]',jp) or re.search(r'[<>|{}\n]',jp) or len(jp)>32: continue
        groups[en,jp].add(module)
if not groups: raise SystemExit('用語を取得できません')
rows=[(en,jp,'、'.join(sorted(groups[en,jp]))) for en,jp in sorted(groups,key=lambda k:(k[0].casefold(),k))]
title='DAS 日英対照用語集'
intro='設定名や操作ボタンなど、優先訳に登録された短い英語と日本語版での表示を掲載しています。同じ英語でも場面によって訳が異なります。'
md=[f'# {title}','',intro,'','| English | 日本語 | 使用モジュール |','|---|---|---|']
md.extend('| '+' | '.join(row)+' |' for row in rows)
def output(file,content):
    path=Path(file)
    if '--check' in sys.argv:
        if not path.exists() or path.read_text()!=content: raise SystemExit(f'{file} を python3 glossary.py で更新してください')
    else: path.write_text(content)
output('GLOSSARY.md','\n'.join(md)+'\n')
if '--check' not in sys.argv:
    Path('.build').mkdir(exist_ok=True)
    table='\n'.join('<tr>'+''.join('<td>'+html.escape(s)+'</td>' for s in row)+'</tr>' for row in rows)
    output('.build/glossary.html',f'''<!doctype html><html lang="ja"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>{title}</title>
<style>body{{font:16px/1.6 system-ui;margin:4vw;color:#183653}}table{{border-collapse:collapse;width:100%}}
th,td{{text-align:left;padding:.6em;overflow-wrap:anywhere}}th{{background:#183653;color:white;position:sticky;top:0}}
tr:nth-child(even){{background:#eef5f8}}input{{font:inherit;padding:.5em}}</style>
<h1>{title}</h1><p>{intro}</p><label>検索 <input type="search" id="query"></label> <output id="count">{len(rows)}件</output>
<table><thead><tr><th>English<th>日本語<th>使用モジュール</thead><tbody>{table}</tbody></table>
<script>
const norm=s=>s.normalize('NFKC').toLowerCase();
document.querySelector('#query').oninput=e=>{{
  const words=norm(e.target.value).trim().split(/\\s+/);
  let n=0;
  for(const row of document.querySelectorAll('tbody tr')){{
    row.hidden=!words.every(w=>norm(row.textContent).includes(w));
    if(!row.hidden)n++;
  }}
  document.querySelector('#count').textContent=n+'件';
}};
</script></html>''')
print(f'日英対照用語集 {len(rows)}件')
