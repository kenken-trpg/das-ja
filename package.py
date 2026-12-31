"""Build das-ja-VERSION.zip, the file attached to a release. With --check, only check the version numbers."""
import json,sys,zipfile
from pathlib import Path
files=['module.json','compat.mjs','lang/ja.json','LICENSE','README.md']

module=json.loads(Path('module.json').read_text())
version=module['version']
name=f'das-ja-{version}.zip'
readme=Path('README.md').read_text()
for ok,what in [
    (module['download']==f'{module["url"]}/releases/download/v{version}/{name}','module.json の download の版番号'),
    (module['manifest']==f'{module["url"]}/releases/latest/download/module.json','module.json の manifest'),
    (f'現在の版は{version}です' in readme,'README.md の現在の版'),
    (f'- **{version}**：' in readme,'README.md の更新履歴')]:
    if not ok: raise SystemExit(f'{what}が {version} と合っていません')
if '--check' in sys.argv: raise SystemExit(print(f'版番号 {version} は揃っています'))
if Path(name).exists() and '--force' not in sys.argv: raise SystemExit(f'{name} はすでにあります。作り直すときは --force を付けてください')
# A fixed date: the same files always give the same ZIP.
with zipfile.ZipFile(name,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
    for f in files:
        info=zipfile.ZipInfo(f,(2026,1,1,0,0,0))
        info.compress_type=zipfile.ZIP_DEFLATED
        info.external_attr=0o644<<16
        z.writestr(info,Path(f).read_bytes())
print(f'{name} を作りました')
