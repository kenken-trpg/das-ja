# DAS 日本語化 0.5.1

[Darshyne’s Automation Suite](https://darshyne.github.io/) 向けの非公式日本語パック。Foundry VTT 14 用です。説明文は英語原文と照らし合わせて校正しました。短い項目名も見直しました。Foundry 14.371とD&D 5e 6.1.2で、主な画面の表示を確認した試験版です。

## 導入

1. Foundryを停止して、ユーザーデータ内の Data/modules/das-ja フォルダーにZIPの中身を展開します。直下に module.json があることを確認してください。
2. 利用するDAS本体とその依存モジュールを別途導入し、Foundryを起動します。
3. 表示言語を日本語に設定し、ワールドのモジュール管理で「Darshyne’s Automation Suite 日本語化」と利用するDASを有効にして再読み込みします。
4. 設定画面と戦闘中のダイアログを確認します。解除するには日本語化モジュールを無効にします。

## 範囲

[上流](https://github.com/Darshyne) の Core 0.310.0、Combat UI 0.46.0、Animations 0.21.0、Homebrew 0.7.0、Loot & Trade 0.29.1、Shadows & Ambience 0.17.0 の module/lang/en.json を統合。公開サイト、ソースに直接書かれた文言、他モジュールやシステムのデータは対象外です。固有名詞や略号は英字が残ります。上流の著作権表示は LICENSE に収録しています。

## 開発

sources.json の各キーに対応する https://github.com/Darshyne/ 以下のリポジトリを upstream/キー名 に取得し、記録されたコミットに合わせます。Python 3 で python3 build.py を実行するとキー、変数、タグ、原文のまま残した項目を検査します。review.json が検査用に生成されます。

cache.jsonl は下訳、terms.json は優先訳です。❶などは原文に現れる変数等の順番を表します。優先訳を編集後、python3 build.py --sync で lang/ja.json と sources.json を再生成します。生成物への直接編集は上書きされます。原文維持の変更は review.json と allowed.json の差分を確認してください。

新規文の下訳には英日翻訳データ導入済みの macOS 26 で swiftc translate.swift -o /private/tmp/das-translate を実行後、python3 build.py --translate --sync を使います。

## 上流の更新への追従

`python3 update.py` は、各上流リポジトリの最新コミットを取得し、sources.json に記録したコミットと英語原文を比べます。変わった原文、増えた原文、キー名だけ変わった原文、消えた原文を、現在の訳とあわせて update-report.md に書き出します。upstream/ の作業ツリーと訳文は変更しません。

最新コミットには、版番号が同じままの未リリースの変更も含まれます。追従するのは、利用者が導入できる版が出てからにしてください。

1. update-report.md を見ながら、overrides.json を直します。overrides.json の訳はキー名だけで適用されるため、原文が変わっても古い訳が警告なしに残ります。消えたキーが残っていると、再生成は失敗します。
2. 追従するリポジトリごとに `git -C upstream/キー名 checkout コミット` を実行します。コミットは update-report.md に書かれています。
3. `python3 build.py --sync`、`python3 audit.py`、`node foundry-test.mjs` を実行します。--sync で sources.json の基準が新しいコミットに変わるので、update-report.md はそれより前に作ってください。

## 画面表示の検査

Foundryで確認用ワールド das-ja-check を起動し、GMの画面を閉じてから `node screen-check.mjs` を実行します。見えないChromeでDASの設定と主な画面を開き、文字のはみ出し、短い文言の不自然な折り返し、英語や未翻訳キーの残りを一覧にします。`node screen-check.mjs XP` のように名前の一部を付けると、その画面だけを調べます。問題のある画面の画像は screen-report/ に保存されます。

- das-ja のファイルだけは、導入済みのものではなく手元のものを読み込みます。Foundryに入れる前の訳を確かめられます。
- ワールド名が違うときは実行しません。検査中は文書とワールド設定の書き込み、一時停止を止めます。
- 店や罠などの画面には、シーンにキャラクター、商人、死体、罠が必要です。足りないときは「確認できません」と表示します。
- 店の商品の絵に重なる価格は、訳ではなく金額なので調べません。
- わざと英字のままにする文言は screen-allowed.json に加えます。開く画面の一覧は screen-page.js にあります。
- 戦闘中の確認、右クリックメニュー、フロートテキスト、プレイヤー側の画面、卓全体を一時停止する「戦闘開始」は調べません。

## 0.2.0 の検証と更新

ZIPには compat.mjs も含まれます。更新時は module.json とともに展開してください。Foundry 14.365 が展開時に除外する末尾 prototype の罠関連3件を、日本語で Loot & Trade が有効なときだけ完全なキー名で登録します。

文脈別の訳は overrides.json に完全なキー名で記入します。優先順は overrides.json、terms.json、cache.jsonl です。再生成後は以下を実行します。

- `python3 build.py` で原文との整合性と生成結果を検証します。
- `node foundry-test.mjs` でローカルの Foundry の言語処理を切り出し、変数展開と補正の有効条件を検査します。必要なら FOUNDRY_APP に Resources/app の絶対パスを指定します。ワールドの起動や画面表示は検査しません。
- `python3 audit.py` は隣接する dnd5e と dnd5eja を参照し、訳語の差異と直接記述された文言の候補を audit-report.json に出力します。静的検索は通知、表示属性、テンプレートなど一部の記法が対象です。表記差や同音異義語も含むため、候補は個別に確認してください。

## 0.3.0 の用語管理

dnd5eja の言語ファイルと2024年版の呪文、クラス、特技、出自を参照しています。terms.json は原文単位の共通訳、terminology.json は文章内の表記統一、overrides.json は最優先の個別訳です。個別訳には自動置換を適用しません。

英語原文全体が一致する項目のうち、同じ語でも操作や対象によって訳が異なる場合は context.json に原文、現行訳、参照訳、理由を記録します。例えば Save は設定画面で「保存」、戦闘中の判定で「セーヴ」です。Fire は矢弾の操作で「射撃」、延焼設定で「火」です。

更新時は `python3 build.py --sync` の後に `python3 audit.py` と `node foundry-test.mjs` を実行します。参照候補や訳文が変わると監査が失敗するので、audit-report.json の pending と stale を確認します。原文全体が一致しない長文や同じ文に複数の用語を含む説明は別途校正が必要です。

## 0.4.0 の校正と用語規則

Combat UI、Animations、Shadows & Ambience は表示文言をほぼすべて見直しました。Core、Loot & Trade、Homebrew は46文字以下の短い文言を中心に見直しています。長い設定説明と更新履歴（Nouveautes）は0.5.0で校正しました。

glossary.json は `[原文の正規表現, 訳文の正規表現, 置換後]` の一覧です。原文が一致した項目だけに、上から順に適用します。変数、タグ、URLは置換しません。cache.jsonl と terms.json の訳に適用し、overrides.json には適用しません。

Core は、バージョン番号が 0.310.0 のまま更新された上流のコミットに追随しています。正確なコミットは sources.json を参照してください。

## 0.5.0 の校正

Core、Loot & Trade、Homebrew などに残っていた説明文を、更新履歴も含めてすべて英語原文から訳し直しました。説明文で引用する設定名やボタン名は、画面上の訳に揃えています。訳は overrides.json に記録しています。

呪文、特徴、アイテムの名称は dnd5eja の訳を優先しました。dnd5eja にない名称は、音訳、英語の併記、英語のままのいずれかで、公式訳とは異なる場合があります。

Loot & Trade が作成するフォルダーの名前を「戦利品 — 容器」「戦利品 — テーブル」に変更しました。作成済みのフォルダー名は変わりません。

## 0.5.1 の修正

短い項目名のうち、機械翻訳のまま残っていた797件を原文と照らして見直し、必要なものを直しました。文脈が紛らわしい項目は、上流のコードで使用箇所を確認しています。

「強制する」、設定画面の「コンテキストメニュー」タブ、不具合報告の「GitHubで開く」、アニメーションの提供元の分類名3件には、不自然な位置での改行を防ぐため、見えない文字（U+2060）を入れています。編集するときは残してください。

Foundryの画面で実際に操作し、文字のはみ出し、不自然な折り返し、文脈に合わない訳を直しました。召喚の権限に関する案内は、日本語版Foundryの表示に合わせています。

### XP画面の見出しの応急処置

Loot & Trade 0.29.1 は、暗いテーマでXP画面の見出しの文字色が背景に近く、ほとんど読めません。訳文では直せないため、日本語表示で Loot & Trade が有効なときだけ、compat.mjs で見出しとアイコンの文字色を白にします。

上流の darsh-loot.css で `.dlo-rewards .dlo-rw-section h3` の文字色が直ったら、compat.mjs の該当部分、foundry-test.mjs の対応する検査、この項を削除してください。

### Homebrewの紹介文

DASの設定のHomebrewタブに出る紹介文は、言語ファイルではなく上流の module.json にあります。日本語表示のときだけ compat.mjs で訳に差し替えます。上流が原文を変えると差し替えは止まり、新しい英文がそのまま表示されます。
