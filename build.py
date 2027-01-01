import json,re,subprocess,collections,sys
from pathlib import Path
def read(p): return json.loads(Path(p).read_text())
def save(p,d): Path(p).write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
def flatten(d,prefix=''):
    """Yield (full key, string) for every string in a language file."""
    for k,v in d.items():
        if isinstance(v,dict): yield from flatten(v,prefix+k+'.')
        elif isinstance(v,str): yield prefix+k,v
def walk(d,fn):
    if isinstance(d,dict): return {k:walk(v,fn) for k,v in d.items()}
    if isinstance(d,list): return [walk(v,fn) for v in d]
    return fn(d) if isinstance(d,str) else d
sources={p.parents[2].name:read(p) for p in sorted(Path('upstream').glob('*/module/lang/en.json'))}
counts=collections.Counter()
walk(sources,lambda s: counts.update([s]))
latin=re.compile(r'[a-zA-Z]')
markup=re.compile(r'</?[a-zA-Z][^>]*>')
pattern=re.compile(r'\{[^{}]*\}|</?[a-zA-Z][^>]*>|&\w+;|https?://[^\s]+|\[\[.*?\]\]|\n')
def mask(s):
    tokens=[]
    def sub(m):
        tokens.append(m.group())
        return chr(0x2775+len(tokens))
    return pattern.sub(sub,s),tokens
cache=Path('cache.jsonl')
memory=dict(json.loads(line) for line in cache.read_text().splitlines()) if cache.exists() else {}
def draft():
    """Machine-translate the strings that have no draft yet, into cache.jsonl."""
    from concurrent.futures import ThreadPoolExecutor
    def translate(batch):
        result=subprocess.run(['.build/das-translate'],input=json.dumps(batch,ensure_ascii=False)+'\n',capture_output=True,text=True)
        if result.returncode:
            if len(batch)==1: return []
            mid=len(batch)//2
            return translate(batch[:mid])+translate(batch[mid:])
        return list(zip(batch,json.loads(result.stdout)))
    keys=(mask(s)[0] for s,_ in counts.most_common())
    todo=list(dict.fromkeys(key for key in keys if latin.search(key) and key not in memory))
    with cache.open('a') as out, ThreadPoolExecutor(2) as pool:
        for pairs in pool.map(translate,[todo[i:i+8] for i in range(0,len(todo),8)]):
            for s,t in pairs:
                print(json.dumps([s,t],ensure_ascii=False),file=out)
                memory[s]=t
            out.flush()
if __name__=='__main__' and '--translate' in sys.argv: draft()
terms=read('terms.json')
def tokens(s): return collections.Counter(pattern.findall(s))
# Markup outside the known tags, or a script: DAS puts some of these strings into the page as HTML.
unsafe=re.compile(r'<[a-zA-Z/!?]|javascript:|\bon\w+\s*=',re.I)
reference_pattern=re.compile(r'@[\w.]+')
placeholder_pattern=re.compile(r'[❶-❼]')
def references(s): return collections.Counter(reference_pattern.findall(s))
def placeholders(s): return collections.Counter(placeholder_pattern.findall(s))
def render(s):
    key,parts=mask(s)
    t=terms.get(key,memory.get(key,key))
    if placeholders(t)!=placeholders(key): return s
    for a,b in [('損傷','ダメージ'),('セービングスロー','セーヴィング・スロー'),('ヒットポイント','ヒット・ポイント'),('ボーナスアクション','ボーナス・アクション'),('不利な点','不利'),('オートメーション','自動化')]:
        t=t.replace(a,b)
    for i,p in enumerate(parts): t=t.replace(chr(0x2776+i),p)
    return t if tokens(t)==tokens(s) else s

def merge(dest,src):
    for k,v in src.items():
        if isinstance(v,dict): merge(dest.setdefault(k,{}),v)
        else:
            if k in dest: raise SystemExit(f'{k}: 複数のモジュールに同じキーがあります')
            dest[k]=v

overrides=read('overrides.json')
terminology=read('terminology.json')
# [source regex, translation regex, replacement]: applied in order, only when the English matches.
glossary=[(re.compile(s,re.S),re.compile(t),new) for s,t,new in read('glossary.json')]
def normalize(source,text):
    for old,new in terminology.items():
        text=text.replace(old,new)
    for when,wrong,new in glossary:
        if when.search(source):
            # Leave placeholders, tags and URLs alone.
            text=''.join(part if i%2 else wrong.sub(new,part)
                         for i,part in enumerate(re.split('('+pattern.pattern+')',text)))
    if 'difficult terrain' in source.lower():
        text=re.sub('(?<!移動)困難な地形','移動困難な地形',text)
    if re.search(r'\bReactions?\b',source):
        text=text.replace('反応','リアクション')
    return text

def localize(data):
    remaining=set(overrides)
    def visit(d,path):
        if isinstance(d,dict):
            return {k:visit(v,path+[k]) for k,v in d.items()}
        key='.'.join(path)
        if key in overrides:
            remaining.remove(key)
            return overrides[key]
        return normalize(d,render(d))
    result=visit(data,[])
    if remaining: raise SystemExit(f'overrides.json に原文にないキーがあります: {sorted(remaining)}')
    return result

def fault(s,t):
    """What makes this translation unusable, if anything. The page may show it as HTML: no markup of its own."""
    if s==t and (not s or s.strip()): return None
    if s and not t.strip(): return '訳が空です'
    if tokens(s)!=tokens(t): return '変数、タグ、URLが原文と違います'
    if markup.findall(s)!=markup.findall(t): return 'HTMLタグの順序が原文と違います'
    if placeholders(s)!=placeholders(t): return '❶などの記号が原文と違います'
    if references(s)!=references(t): return '@で始まる参照が原文と違います'
    if collections.Counter(unsafe.findall(pattern.sub('',s)))!=collections.Counter(unsafe.findall(pattern.sub('',t))): return '原文にないHTMLかスクリプトがあります'

def check(s,t,path=''):
    """Compare two language files; return the strings left in English."""
    unchanged={}

    def visit(s,t,path):
        if type(s)!=type(t): raise SystemExit(f'{path}: 原文と形が違います')
        if isinstance(s,dict):
            if s.keys()!=t.keys(): raise SystemExit(f'{path}: キーが原文と違います {sorted(s.keys()^t.keys())}')
            for key in s:
                visit(s[key],t[key],path+'.'+key)
        elif isinstance(s,str):
            if problem:=fault(s,t): raise SystemExit(f'{path}: {problem}')
            if s==t and latin.search(mask(s)[0]):
                unchanged[path]=s
        elif s!=t:
            raise SystemExit(f'{path}: 原文と値が違います')

    visit(s,t,path)
    return unchanged

def main():
    if len(sources)!=6: raise SystemExit('upstream/ に6モジュールがありません。python3 upstream.py を実行してください')
    data={}
    lock={}
    for name,d in sources.items():
        root=Path('upstream')/name
        lock[name]=dict(version=read(root/'module/module.json')['version'],commit=subprocess.check_output(['git','-C',str(root),'rev-parse','HEAD'],text=True).strip())
        merge(data,d)
    expected=localize(data)
    if '--sync' in sys.argv:
        save('sources.json',lock)
        save('lang/ja.json',expected)
    if read('sources.json')!=lock: raise SystemExit('upstream/ が sources.json のコミットと違います')
    output=read('lang/ja.json')
    untranslated=check(data,output)
    if output!=expected: raise SystemExit('lang/ja.json が古くなっています。--sync で再生成してください')
    save('review.json',untranslated)
    print(sum(counts.values()),'strings,',len(untranslated),'unchanged Latin strings')
    if untranslated!=read('allowed.json'): raise SystemExit('原文のままの項目が変わりました。review.json を確認してください')
    if '--sync' in sys.argv:
        subprocess.run([sys.executable,'glossary.py'],check=True)

if __name__=='__main__': main()
