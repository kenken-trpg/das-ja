"""Report candidate terms and literal UI strings for human review."""
from build import Path, flatten, read, save, sources, re

hardcoded=re.compile(r"""(?:notifications\.(?:info|warn|error)\(|\.(?:textContent|innerText|title)\s*=\s*|(?:title|placeholder)=)["'`][A-Za-z]+[ ]+[a-zA-Z]|>[A-Za-z]+ [A-Za-z ]+<""")

def main():
    ref=Path('../dnd5eja')
    pairs={}
    en,ja=[dict(flatten(read(ref/f'lang/{lang}.json'))) for lang in ['en','ja']]
    for k,v in en.items():
        if k in ja and v!=ja[k]:
            pairs.setdefault(v,set()).add(ja[k])
    for pack in ('spells24','classes24','feats24','origins24'):
        entries=read(ref/f'compendium/dnd5e.{pack}.json')['entries']
        root=Path('../dnd5e/packs/_source')/pack
        assert root.is_dir()
        for path in root.rglob('*.yml'):
            fields=dict(re.findall(r'^(name|_id): (.+)$',path.read_text(),re.M))
            name=fields.get('name','').strip('"\'')
            translated=entries.get(fields.get('_id'),{}).get('name')
            if name and translated and name!=translated:
                pairs.setdefault(name,set()).add(translated)
    output=dict(flatten(read('lang/ja.json')))
    report={}
    literal=[]
    for module,data in sources.items():
        for k,s in flatten(data):
            if s in pairs and output[k] not in pairs[s]:
                report[k]=[s,output[k],sorted(pairs[s])]
        for p in (Path('upstream')/module/'module').rglob('*'):
            if p.suffix not in ('.mjs','.js','.hbs'): continue
            text=p.read_text()
            if not hardcoded.search(text): continue   # most files: no need to go line by line
            for n,line in enumerate(text.splitlines(),1):
                if hardcoded.search(line):
                    literal.append([str(p),n,line.strip()[:180]])
    # Reopen a decision if the English, translation or reference choices change.
    context=read('context.json')
    reviewed={k:context[k]['reason'] for k,v in report.items()
              if k in context and context[k]['match']==v}
    pending={k:v for k,v in report.items() if k not in reviewed}
    stale=sorted(set(context)-set(report))
    matched=sum(s in pairs for d in sources.values() for _,s in flatten(d))
    save('audit-report.json',dict(terms=report,reviewed=reviewed,pending=pending,
                                 stale=stale,literals=literal))
    print(matched,'reference matches,',len(reviewed),'context exceptions,',
          len(pending),'pending,',len(stale),'stale,',len(literal),'literal candidates')
    if pending or stale:
        raise SystemExit('Review audit-report.json and context.json')

if __name__=='__main__': main()
