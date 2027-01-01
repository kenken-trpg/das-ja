"""Build das-ja-VERSION.zip, the file attached to a release. With --check, only check the version numbers."""
import argparse,json,zipfile,re
from pathlib import Path
files=['module.json','compat.mjs','lang/ja.json','LICENSE','README.md']

parser=argparse.ArgumentParser()
parser.add_argument('--tag')
parser.add_argument('--notes',type=Path,help='README.mdの更新履歴からリリースの説明文を書き出す')
mode=parser.add_mutually_exclusive_group()
mode.add_argument('--check',action='store_true')
mode.add_argument('--force',action='store_true')
mode.add_argument('--verify',type=Path)
args=parser.parse_args()

module=json.loads(Path('module.json').read_text())
version=module['version']
if not re.fullmatch(r'[0-9]+(?:\.[0-9]+){2}',version): raise SystemExit('版番号が不正です')
if args.tag is not None and args.tag!='v'+version:
    raise SystemExit('タグと版番号が一致しません')
name=f'das-ja-{version}.zip'
readme=Path('README.md').read_text()
notes=re.search(rf'^- \*\*{re.escape(version)}\*\*：(.*\S)',readme,re.M)
for ok,what in [
    (module['url']=='https://github.com/kenken-trpg/das-ja','module.json の配布元URL'),
    (module['download']==f'{module["url"]}/releases/download/v{version}/{name}','module.json の download の版番号'),
    (module['manifest']==f'{module["url"]}/releases/latest/download/module.json','module.json の manifest'),
    (f'現在の版は{version}です' in readme,'README.md の現在の版'),
    (notes,'README.md の更新履歴')]:
    if not ok: raise SystemExit(f'{what}が {version} と合っていません')
if args.notes: args.notes.write_text(notes[1]+'\n')
if args.check: raise SystemExit(print(f'版番号 {version} は揃っています'))
if not args.verify:
    if Path(name).exists() and not args.force: raise SystemExit(f'{name} はすでにあります。作り直すときは --force を付けてください')
    # A fixed date: the same files always give the same ZIP.
    with zipfile.ZipFile(name,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
        for f in files:
            info=zipfile.ZipInfo(f,(2026,1,1,0,0,0))
            info.compress_type=zipfile.ZIP_DEFLATED
            info.external_attr=0o644<<16
            z.writestr(info,Path(f).read_bytes())
with zipfile.ZipFile(args.verify or name) as z:
    if z.namelist()!=files or z.testzip() or any(z.read(f)!=Path(f).read_bytes() for f in files):
        raise SystemExit('ZIPの内容が一致しません')
print(f'{args.verify or name} の全ファイルを照合しました')
