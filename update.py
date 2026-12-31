"""List the English strings that changed upstream since the commits in sources.json.

Fetches each upstream repository, compares en.json, writes update-report.md.
The upstream working trees and the translations are left alone.
"""
import argparse,json,subprocess
from concurrent.futures import ThreadPoolExecutor
from collections import Counter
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
    # Repeated labels cannot establish which key moved.
    incoming=Counter(new[k] for k in added)
    moved=[(gone[new[k]][0],k) for k in added
           if incoming[new[k]]==1 and len(gone.get(new[k],()))==1]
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
        +('- 新キーにも訳を設定し、公開版で使う旧キーは維持してください\n' if fixed else '') for a,b,s,t,fixed in d['moved']])
    out+=section('消えた原文',[f'#### `{k}`\n\n'+block('原文',s)+block('現在の訳',t)
        +('- overrides.json に訳があります。両版で不要と確認できるまで維持してください\n' if fixed else '') for k,s,t,fixed in d['removed']])
    return out

def release(name):
    tag=subprocess.check_output(['gh','api',f'repos/Darshyne/{name}/releases/latest','--jq','.tag_name'],text=True).strip()
    git(name,'fetch','--quiet','--depth=1','origin','refs/tags/'+tag)
    return git(name,'rev-parse','FETCH_HEAD^{commit}').strip()

def classify(base,public,dev,ja):
    # A key still needed by either version must keep its translation.
    ahead={k for k in base if k not in public and k in dev}
    retiring={k for k in base if k in public and k not in dev}
    obsolete=base.keys()-public.keys()-dev.keys()
    def baseline(target):
        return {k:v for k,v in base.items() if k not in target or k in ja}
    return {
        '公開版':compare({k:v for k,v in baseline(public).items() if k in public},public,ja),
        '開発版':compare(baseline(dev),dev,ja),
        '先行対応':sorted(k for k in ahead if base[k]==dev[k] and k in ja),
        '公開版で維持':sorted(retiring),
        '両版にないキー':sorted(obsolete)}

def scan(locks,ja,releases):
    with ThreadPoolExecutor() as pool:
        heads=dict(zip(locks,pool.map(fetch,locks)))
        tags=dict(zip(locks,pool.map(release,locks))) if releases else {}
    rows=[]
    out=['# DASの更新で変わった原文\n']
    for name,lock in locks.items():
        def strings(c): return dict(flatten(at(name,c,'lang/en.json')))
        base,dev=strings(lock['commit']),strings(heads[name])
        refs={'開発版':heads[name]}
        if releases:
            refs={'公開版':tags[name],**refs}
            data=classify(base,strings(tags[name]),dev,ja)
            for label in ('先行対応','公開版で維持','両版にないキー'):
                if data[label]:
                    out.append(f'## {name} {label}（{len(data[label])}件）\n')
                    out.extend(f'- `{k}`' for k in data[label])
        else: data={'開発版':compare(base,dev,ja)}
        for ref,commit in refs.items():
            version=at(name,commit,'module.json')['version']
            d=data[ref]
            counts={k:len(v) for k,v in d.items()}
            info={k:v for k,v in data.items() if k not in refs} if ref=='開発版' else {}
            rows.append(dict(module=name,target=ref,base=lock,commit=commit,version=version,counts=counts,classification=info))
            print(ref,name,counts,{k:len(v) for k,v in info.items()})
            if any(counts.values()): out+=report(f'{ref} {name}',lock,commit,version,d)
    return rows,out

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--releases',action='store_true',help='GitHubの最新正式リリースも比較する')
    args=parser.parse_args()
    locks=read('sources.json')
    ja=dict(flatten(read('lang/ja.json')))
    rows,out=scan(locks,ja,args.releases)
    Path('update-report.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2)+'\n')
    Path('update-report.md').write_text('\n'.join(out))
    print('詳細は update-report.md')
