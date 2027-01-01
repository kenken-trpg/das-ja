"""Fetch the six DAS repositories into upstream/, at the commits recorded in sources.json.

A repository that is already at its commit is left alone, and one with local changes is never touched.
"""
import json,re,subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

def git(root,*args):
    result=subprocess.run(['git','-C',str(root),*args],capture_output=True,text=True)
    if result.returncode: raise SystemExit(f'{root}: git {args[0]} に失敗しました\n{result.stderr}')
    return result.stdout.strip()

def fetch(item):
    name,commit=item[0],item[1]['commit']
    if not re.fullmatch(r'[\w-]+',name) or not re.fullmatch(r'[0-9a-f]{40}',commit): raise SystemExit(f'sources.json の {name} が正しくありません')
    root=Path('upstream')/name
    if root.parent.is_symlink() or root.is_symlink() or (root/'.git').is_symlink():
        raise SystemExit(f'{root}: 取得先にシンボリックリンクがあります')
    if not (root/'.git').exists():
        if root.exists() and (not root.is_dir() or any(root.iterdir())):
            raise SystemExit(f'{root}: 取得先が空ではありません')
        root.mkdir(parents=True,exist_ok=True)
        git(root,'init','--quiet')
        git(root,'remote','add','origin',f'https://github.com/Darshyne/{name}.git')
    elif git(root,'rev-parse','HEAD')==commit: return f'{name}: 取得済み'
    elif git(root,'status','--porcelain'): raise SystemExit(f'{name}: 変更されたファイルがあるため、そのままにします')
    git(root,'fetch','--quiet','--depth=1','origin',commit)
    git(root,'checkout','--quiet','--detach',commit)
    return f'{name}: {commit[:8]} を取得しました'

if __name__=='__main__':
    with ThreadPoolExecutor() as pool:
        for line in pool.map(fetch,json.loads(Path('sources.json').read_text()).items()): print(line)
