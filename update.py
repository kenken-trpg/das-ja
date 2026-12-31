"""List the English strings that changed upstream since the commits in sources.json.

Fetches each upstream repository, compares en.json, writes update-report.md.
The upstream working trees and the translations are left alone.
"""
import argparse,json,subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from build import flatten,normalize,overrides,read,render

def git(name,*args):
    result=subprocess.run(['git','-C','upstream/'+name,*args],capture_output=True,text=True)
    if result.returncode: raise SystemExit(f'{name}: git {args[0]} に失敗しました\n{result.stderr}')
    return result.stdout

def fetch(name):
    git(name,'fetch','--quiet','--depth=1','origin','HEAD')
    return git(name,'rev-parse','FETCH_HEAD').strip()

def at(name,commit,path):
    return json.loads(git(name,'show',f'{commit}:module/{path}'))

def compare(old,new,ja):
    """Return moved, added, changed and removed strings as lists of rows."""
    added=[k for k in new if k not in old]
    removed=[k for k in old if k not in new]
    gone={}
    for k in removed: gone.setdefault(old[k],[]).append(k)
    moved=[]
    for k in added:
        if gone.get(new[k]): moved.append((gone[new[k]].pop(0),k))
    sources,targets={a for a,_ in moved},{b for _,b in moved}
    known={s:ja[k] for k,s in old.items() if k in ja}
    def draft(s):
        if s in known: return '同じ原文の訳',known[s]
        t=normalize(s,render(s))
        return ('下訳',t) if t!=s else ('訳なし','')
    return dict(
        moved=[(a,b,new[b],ja.get(a,''),a in overrides) for a,b in moved],
        added=[(k,new[k],*draft(new[k])) for k in added if k not in targets],
        changed=[(k,old[k],new[k],ja.get(k,''),k in overrides) for k in new if k in old and old[k]!=new[k]],
        removed=[(k,old[k],ja.get(k,''),k in overrides) for k in removed if k not in sources])

def block(label,text):
    # Indented code keeps HTML, line breaks and variables readable as they are.
    return f'- {label}\n\n'+'\n'.join('      '+line for line in str(text).split('\n'))+'\n'

def section(title,entries):
    return [f'### {title}（{len(entries)}件）\n',*entries] if entries else []

def report(name,lock,commit,version,d):
    out=[f'## {name} {lock["version"]} → {version}\n',f'`{lock["commit"][:8]}` → `{commit}`\n']
    out+=section('変わった原文',[f'#### `{k}`\n\n'+block('旧原文',a)+block('新原文',b)+block('現在の訳',t)
        +('- **overrides.json に訳があり、直さないと古い訳が残ります**\n' if fixed else '')
        for k,a,b,t,fixed in d['changed']])
    out+=section('増えた原文',[f'#### `{k}`\n\n'+block('原文',s)+(block(kind,t) if t else f'- {kind}\n')
        for k,s,kind,t in d['added']])
    out+=section('キー名だけ変わった原文',[f'#### `{a}` → `{b}`\n\n'+block('原文',s)+block('現在の訳',t)
        +('- overrides.json のキー名を変えてください\n' if fixed else '') for a,b,s,t,fixed in d['moved']])
    out+=section('消えた原文',[f'#### `{k}`\n\n'+block('原文',s)+block('現在の訳',t)
        +('- overrides.json から削除してください\n' if fixed else '') for k,s,t,fixed in d['removed']])
    return out

def release(name):
    tag=subprocess.check_output(['gh','api',f'repos/Darshyne/{name}/releases/latest','--jq','.tag_name'],text=True).strip()
    git(name,'fetch','--quiet','--depth=1','origin','refs/tags/'+tag)
    return git(name,'rev-parse','FETCH_HEAD^{commit}').strip()

def scan(locks,ja,ref,fetcher):
    with ThreadPoolExecutor() as pool: heads=dict(zip(locks,pool.map(fetcher,locks)))
    rows=[]
    out=[f'## {ref}\n']
    for name,lock in locks.items():
        commit=heads[name]
        version=at(name,commit,'module.json')['version']
        d=compare(*(dict(flatten(at(name,c,'lang/en.json'))) for c in (lock['commit'],commit)),ja)
        counts={k:len(v) for k,v in d.items()}
        rows.append(dict(module=name,target=ref,base=lock,commit=commit,version=version,counts=counts))
        print(f'{ref} {name} {lock["version"]} → {version}: 変更{counts["changed"]} 追加{counts["added"]} '
              f'キー名変更{counts["moved"]} 削除{counts["removed"]}')
        if any(counts.values()): out+=report(name,lock,commit,version,d)
    return rows,out

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--releases',action='store_true',help='GitHubの最新正式リリースも比較する')
    args=parser.parse_args()
    locks=read('sources.json')
    ja=dict(flatten(read('lang/ja.json')))
    rows,out=scan(locks,ja,'開発版',fetch)
    if args.releases:
        released,details=scan(locks,ja,'公開版',release)
        rows=released+rows
        out=details+out
    out.insert(0,'# DASの更新で変わった原文\n')
    Path('update-report.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2)+'\n')
    Path('update-report.md').write_text('\n'.join(out))
    print('詳細は update-report.md')
