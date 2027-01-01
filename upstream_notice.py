"""Summarize translation changes and maintain a single bot-owned GitHub issue."""
import json
import os
import re
from pathlib import Path
import subprocess

TITLE='DASの原文に変更があります'
MARKER='<!-- das-ja:upstream -->'

def summary(rows,repo):
    lines=['| 対象 | モジュール | 基準 → 比較先 | 追加 | 変更 | 移動 | 削除 |',
           '|---|---|---|---:|---:|---:|---:|']
    for row in rows:
        counts=row['counts']
        if not any(counts.values()): continue
        name=row['module']
        url=f"https://github.com/Darshyne/{name}/compare/{row['base']['commit']}...{row['commit']}"
        values=' | '.join(str(counts[k]) for k in ('added','changed','moved','removed'))
        lines.append(f"| {row['target']} | [{name}]({url}) | {safe(row['base']['version'])} → {safe(row['version'])} | {values} |")
    if len(lines)==2: return ''
    for row in rows:
        for label,keys in row.get('classification',{}).items():
            if keys: lines.append(f"\n- {row['module']} {label} {len(keys)}件")
    return '\n'.join(lines)+f'\n\n公開版と開発版をそれぞれ sources.json と比較しています。公開版にない旧キーは開発版側で分類します。「公開版で維持」には開発版で移動・削除された旧キーも含みます。詳細は[上流検査の実行履歴](https://github.com/{repo}/actions/workflows/upstream-check.yml)の成果物を確認してください。'

def safe(version):
    """It comes from another repository and goes into an issue: no mentions, links or table cells."""
    return version if re.fullmatch(r'[\w.+-]{1,40}',str(version)) else '不明'

def api(*args):
    return subprocess.check_output(['gh','api',*args],text=True)

def notify(repo,table):
    path=f'repos/{repo}/issues'
    pages=json.loads(api('--paginate','--slurp',path+'?state=open&creator=github-actions%5Bbot%5D&per_page=100'))
    issue=next((i for page in pages for i in page if 'pull_request' not in i
                and (i['body'] or '').startswith(MARKER)),None)
    if not table:
        if issue: api(path+'/'+str(issue['number']),'-X','PATCH','-f','state=closed')
        return
    body=MARKER+'\n'+table
    if not issue:
        api(path,'-f','title='+TITLE,'-f','body='+body)
    elif issue['body']!=body:
        api(path+'/'+str(issue['number']),'-X','PATCH','-f','body='+body)

if __name__=='__main__':
    repo=os.environ.get('GITHUB_REPOSITORY','kenken-trpg/das-ja')
    table=summary(json.loads(Path('update-report.json').read_text()),repo)
    print(table or '原文に差分はありません。')
    if os.environ.get('NOTIFY')=='true': notify(repo,table)
