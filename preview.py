"""Build the local preview without changing the packaged language file."""
from pathlib import Path
from build import flatten, read, save, sources, tokens
from update import at

def main():
    output = read('lang/ja.json')
    for module, preview in read('preview-translations.json').items():
        base = dict(flatten(sources[module]))
        upstream = dict(flatten(at(module, preview['commit'], 'lang/en.json')))
        expected = {key for key, value in upstream.items() if base.get(key) != value}
        entries = preview['strings']
        if entries.keys() != expected:
            raise SystemExit(f'{module}: 先行翻訳の対象キーが一致しません')
        for key, entry in entries.items():
            if entry['en'] != upstream[key] or tokens(entry['en']) != tokens(entry['ja']):
                raise SystemExit(f'{key}: 原文または変数が一致しません')
            output[key] = entry['ja']
    Path('.build').mkdir(exist_ok=True)
    save('.build/preview-ja.json', output)
    print(f'先行確認用の辞書を生成しました（{len(output)}項目）')

if __name__ == '__main__':
    main()
