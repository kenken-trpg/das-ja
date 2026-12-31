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
pattern=re.compile(r'\{[^{}]*\}|</?[a-zA-Z][^>]*>|&\w+;|https?://[^\s]+|\[\[.*?\]\]|\n')
def mask(s):
    tokens=[]
    def sub(m):
        tokens.append(m.group())
        return chr(0x2775+len(tokens))
    return pattern.sub(sub,s),tokens
cache=Path('cache.jsonl')
memory=dict(json.loads(line) for line in cache.read_text().splitlines()) if cache.exists() else {}
if '--translate' in sys.argv:
    from concurrent.futures import ThreadPoolExecutor
    def translate(batch):
        result=subprocess.run(['.build/das-translate'],input=json.dumps(batch,ensure_ascii=False)+'\n',capture_output=True,text=True)
        if result.returncode:
            if len(batch)==1: return []
            mid=len(batch)//2
            return translate(batch[:mid])+translate(batch[mid:])
        return list(zip(batch,json.loads(result.stdout)))
    todo=list(dict.fromkeys(mask(s)[0] for s,n in counts.most_common() if re.search('[a-zA-Z]',mask(s)[0]) and mask(s)[0] not in memory))
    with cache.open('a') as out, ThreadPoolExecutor(2) as pool:
        for pairs in pool.map(translate,[todo[i:i+8] for i in range(0,len(todo),8)]):
            for s,t in pairs:
                print(json.dumps([s,t],ensure_ascii=False),file=out)
                memory[s]=t
            out.flush()
terms=read('terms.json')
def tokens(s): return collections.Counter(pattern.findall(s))
# Markup outside the known tags, or a script: DAS puts some of these strings into the page as HTML.
unsafe=re.compile(r'<[a-zA-Z/!?]|javascript:|\bon\w+\s*=',re.I)
def placeholders(s): return collections.Counter(re.findall('[❶-❼]',s))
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
            assert k not in dest,k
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
    assert not remaining, remaining
    return result

if __name__=='__main__':
    assert len(sources)==6
    data={}
    lock={}
    for name,d in sources.items():
        root=Path('upstream')/name
        lock[name]=dict(version=read(root/'module/module.json')['version'],commit=subprocess.check_output(['git','-C',str(root),'rev-parse','HEAD'],text=True).strip())
        merge(data,d)
    if '--sync' in sys.argv:
        save('sources.json',lock)
        save('lang/ja.json',localize(data))
    assert read('sources.json')==lock
    untranslated={}
    def check(s,t,path):
        assert type(s)==type(t),path
        if isinstance(s,dict):
            assert s.keys()==t.keys(),path
            for k in s: check(s[k],t[k],path+'.'+k)
        elif isinstance(s,str):
            assert (not s or t.strip()) and tokens(s)==tokens(t) and placeholders(s)==placeholders(t),path
            assert collections.Counter(re.findall(r'@[\w.]+',s))==collections.Counter(re.findall(r'@[\w.]+',t)),path
            assert len(unsafe.findall(pattern.sub('',s)))==len(unsafe.findall(pattern.sub('',t))),'unexpected HTML in '+path
            if s==t and re.search('[a-zA-Z]',mask(s)[0]): untranslated[path]=s
        else: assert s==t
    output=read('lang/ja.json')
    check(data,output,'')
    assert output==localize(data), 'Rebuild with --sync'
    save('review.json',untranslated)
    print(sum(counts.values()),'strings,',len(untranslated),'unchanged Latin strings')
    assert untranslated==read('allowed.json'), 'Review changed strings in review.json'
    if '--sync' in sys.argv:
        subprocess.run([sys.executable,'glossary.py'],check=True)
