# 開発の手引き

導入方法と更新履歴は [README.md](README.md) にあります。

## 訳の作り方

最初に `python3 upstream.py` を実行します。DASの6リポジトリが upstream/ に取得され、sources.json に記録されたコミットに揃います。Python 3 で python3 build.py を実行するとキー、変数、タグ、原文のまま残した項目を検査します。原文にないHTMLやスクリプトが訳文に混ざっていても失敗します。review.json が検査用に生成されます。

cache.jsonl は下訳、terms.json は優先訳です。❶などは原文に現れる変数等の順番を表します。優先訳を編集後、python3 build.py --sync で lang/ja.json と sources.json を再生成します。生成物への直接編集は上書きされます。原文維持の変更は review.json と allowed.json の差分を確認してください。

新規文の下訳には英日翻訳データ導入済みの macOS 26 で `mkdir -p .build && swiftc translate.swift -o .build/das-translate` を実行後、python3 build.py --translate --sync を使います。

文脈別の訳は overrides.json に完全なキー名で記入します。優先順は overrides.json、terms.json、cache.jsonl です。校正済みの訳はほとんどが overrides.json にあります。説明文で設定名やボタン名を引用するときは、画面上の訳に揃えてください。

再生成後は次の3つを実行します。

- `python3 build.py` で原文との整合性と生成結果を検証します。
- `node foundry-test.mjs` でローカルの Foundry の言語処理を切り出し、変数展開と補正の有効条件を検査します。必要なら FOUNDRY_APP に Resources/app の絶対パスを指定します。ワールドの起動や画面表示は検査しません。
- `python3 audit.py` は隣接する dnd5e と dnd5eja を参照し、訳語の差異と直接記述された文言の候補を audit-report.json に出力します。静的検索は通知、表示属性、テンプレートなど一部の記法が対象です。表記差や同音異義語も含むため、候補は個別に確認してください。

### 見えない改行防止文字

「強制する」、設定画面の「コンテキストメニュー」タブ、不具合報告の「GitHubで開く」、アニメーションの提供元の分類名3件には、不自然な位置での改行を防ぐため、見えない文字（U+2060）を入れています。編集するときは残してください。

## 用語の管理

dnd5eja の言語ファイルと2024年版の呪文、クラス、特技、出自を参照しています。terms.json は原文単位の共通訳、terminology.json は文章内の表記統一、overrides.json は最優先の個別訳です。個別訳には自動置換を適用しません。

英語原文全体が一致する項目のうち、同じ語でも操作や対象によって訳が異なる場合は context.json に原文、現行訳、参照訳、理由を記録します。例えば Save は設定画面で「保存」、戦闘中の判定で「セーヴ」です。Fire は矢弾の操作で「射撃」、延焼設定で「火」です。

更新時は `python3 build.py --sync` の後に `python3 audit.py` と `node foundry-test.mjs` を実行します。参照候補や訳文が変わると監査が失敗するので、audit-report.json の pending と stale を確認します。原文全体が一致しない長文や同じ文に複数の用語を含む説明は別途校正が必要です。

glossary.json は `[原文の正規表現, 訳文の正規表現, 置換後]` の一覧です。原文が一致した項目だけに、上から順に適用します。変数、タグ、URLは置換しません。cache.jsonl と terms.json の訳に適用し、overrides.json には適用しません。

呪文、特徴、アイテムの名称は dnd5eja の訳を優先します。dnd5eja にない名称は、音訳、英語の併記、英語のままのいずれかです。

## 上流の更新への追従

`python3 update.py` は、各上流リポジトリの最新コミットを取得し、sources.json に記録したコミットと英語原文を比べます。変わった原文、増えた原文、キー名だけ変わった原文、消えた原文を、現在の訳とあわせて update-report.md に書き出します。upstream/ の作業ツリーと訳文は変更しません。

最新コミットには、版番号が同じままの未リリースの変更も含まれます。追従するのは、利用者が導入できる版が出てからにしてください。

1. update-report.md を見ながら、overrides.json を直します。overrides.json の訳はキー名だけで適用されるため、原文が変わっても古い訳が警告なしに残ります。消えたキーが残っていると、再生成は失敗します。
2. 追従するリポジトリごとに `git -C upstream/キー名 checkout コミット` を実行します。sources.json の基準は手順3で変わるので、ここでは upstream.py を使いません。コミットは update-report.md に書かれています。
3. `python3 build.py --sync`、`python3 audit.py`、`node foundry-test.mjs` を実行します。--sync で sources.json の基準が新しいコミットに変わるので、update-report.md はそれより前に作ってください。

### 上流更新の自動検知

GitHub Actions の「DASの原文の更新確認」は毎日日本時間9時17分に実行予定です。既定ブランチから手動でも実行できます。公開版（GitHub の最新正式リリースのタグ）と開発版（既定ブランチの先端）をそれぞれ sources.json と比較します。版番号が同じでも差分を検出します。両者には重複があるため、件数は合算しません。

差分があれば GitHub Actions のボットが専用の Issue を1件作成し、比較先や件数が変われば本文を更新します。全件の差分がなくなると自動で閉じます。手動で閉じても差分が残っていれば次回作り直します。メモはコメントに書いてください。詳細と集計は各実行の成果物 upstream-report から取得できます。取得エラー時は検査が失敗し、Issue は変更しません。

手元で再現するには GitHub CLI にログインしてから次を実行します。通常の python3 update.py は開発版だけを比較します。どちらでも update-report.md と update-report.json が生成されます。

```sh
python3 upstream.py
python3 update.py --releases
python3 upstream_notice.py
```

通知の書き込みはワークフロー内で NOTIFY=true を指定したときに有効になります。python3 -m unittest test_upstream では GitHub に書き込まずに検査できます。

## 画面表示の検査

Foundryで確認用ワールド das-ja-check を起動し、GMの画面を閉じてから `node screen-check.mjs` を実行します。見えないChromeでDASの設定と主な画面を開き、文字のはみ出し、短い文言の不自然な折り返し、英語や未翻訳キーの残りを一覧にします。2つのタブで同時に調べ、約25秒かかります。`node screen-check.mjs XP` のように名前の一部を付けると、その画面だけを調べます。問題のある画面の画像は screen-report/ に保存されます。

- das-ja のファイルだけは、導入済みのものではなく手元のものを読み込みます。Foundryに入れる前の訳を確かめられます。
- ワールド名が違うときは実行しません。検査中は文書とワールド設定の書き込み、一時停止を止めます。
- 店や罠などの画面には、シーンにキャラクター、商人、死体、罠が必要です。足りないときは「確認できません」と表示します。
- 店の商品の絵に重なる価格は、訳ではなく金額なので調べません。
- わざと英字のままにする文言は screen-allowed.json に加えます。開く画面の一覧は screen-page.js にあります。
- 卓全体を一時停止する「戦闘開始」は調べません。GMとプレイヤーのやり取り、右クリックメニューは、次の操作の検査で調べます。

## 操作の検査

`node play-check.mjs` は、見えないChromeでGMと「確認プレイヤー」の2人分の画面を開き、罠、解錠、取引、スリ、捜索、死亡セーヴ、応急手当、治療用具、召喚に加え、戦闘中の確認画面（機会攻撃、《シールド》、《カウンタースペル》、スマイトと押し出し、精神集中、伝説的抵抗、待機アクション）、休憩、右クリックメニュー（地図、ホットバーなどの画面の部品、サイドバー、シートのアイテム）を実際に操作します。出るはずの文言が両方の画面に出るか、英語や未翻訳キー、はみ出しがないかを調べます。`node play-check.mjs 取引` のように名前の一部を付けると、その場面だけを調べます（`取引,スリ` のようにコンマで並べられます。`戦闘：`、`休憩：`、`右クリック：` なら、その種類の場面をまとめて調べます）。問題のある場面の画像と、文言やコンソールの記録は play-report/ に保存されます。

- 起動の条件は画面表示の検査と同じです。das-ja は手元のファイルを読み込みます。同時に2つの検査は実行できません。
- 画面表示の検査と違い、ワールドを実際に書き換えます。専用のシーンとキャラクターを作り、終わると消して、設定とゲーム内の時刻を戻します。最後に検査前と比べ、違いが残れば一覧にします。
- 休憩の画面とキャラクターシートはdnd5eのものです。シートは、右クリックメニューだけを調べます。
- ほかの人がログイン中、戦闘中、一時停止中のときは実行しません。検査中はワールドを操作しないでください。
- Ctrl+Cで中断すると、いまの場面を終えてから元に戻します。強制終了したときは play-restore.json が残り、次に実行したときに先に元へ戻します。
- 出るはずの文言は、訳文ではなく言語ファイルのキーで指定しています。訳を直しても検査を書き換える必要はありません。場面は play-check.mjs にあります。

### シールドと取引の回帰検査

`node play-check.mjs シールド` で呪文を使う場合と辞退する場合を検査します。辞退するとダメージを受け、1レベル呪文スロットが減らないことを確認します。

`node play-check.mjs 取引` で次の3場面を実行します。各場面の直前に双方の所持金を記録します。

- 5gp を提示し、双方の承認後に5gp が移ること。
- GM が承認を取り消し、プレイヤーが取引を中止すると、両画面に中止通知が出て所持金が変わらないこと。
- 承認後に提示額を5gp から8gp に変更すると承認が解除され、再承認後に8gp が移ること。

## 使い方の画像と動画

`node manual.mjs` は、MANUAL.md の画像（docs/images/）と、使い方の動画 das-ja-manual.mp4 を作り直します。起動の条件は画面表示の検査と同じです。動画には ffmpeg も必要です。`node manual.mjs pictures` は設定などの画面の画像だけ、`node manual.mjs video` は動画と操作場面の画像だけを作ります。

- 動画の場面は play-check.mjs のものを、押すボタンに枠を付けてゆっくり動かして撮ります。場面の選択と字幕は manual.mjs にあります。
- モジュール管理の画像には、das-ja とDASだけを写します。
- 動画はリポジトリに入れません。公開するときはリリースに添付します。
- 撮った映像は .build/manual/ に残ります。`node manual.mjs mix` は撮り直さずに、声とBGMだけを重ね直します。
- 動画を作るには、先に声を .build/voice/ に用意します。`node manual.mjs narration` で読み上げる文を narration.jsonl に書き出し、1行ごとに `名前.wav` を作ります。場面の長さは声に合わせて延びます。英語の語は、読みどおりに読ませるためカナで書いています。
- 公開した動画の声は [Irodori-TTS](https://github.com/Aratako/Irodori-TTS) の VoiceDesign（MITライセンス）で作りました。作ったあとは必ず聞いて、読み間違いがないか確かめてください。
- BGMは bgm.mjs が計算で作るオリジナルの曲です。ほかの人の曲は使っていません。

## GitHubでの検査

push と pull request のたびに、GitHub Actions（.github/workflows/check.yml）が build.py、版番号の照合、JavaScriptの構文検査を実行します。Foundryや dnd5eja が必要な audit.py、foundry-test.mjs、画面と操作の検査は、手元で実行してください。

Dependabot（.github/dependabot.yml）は、この検査で使うGitHub Actionsの更新を月に1回、1つの pull request にまとめて出します。das-ja 自体には、ほかの依存パッケージはありません。

## compat.mjs の補正

どれも日本語表示のときだけ働きます。

### 罠の文言3件

Foundry 14.365 は、キー名の末尾が prototype の文言を展開時に除外します。Loot & Trade が有効なときだけ、該当する3件を完全なキー名で登録します。

### XP画面の見出しの応急処置

Loot & Trade 0.29.1 は、暗いテーマでXP画面の見出しの文字色が背景に近く、ほとんど読めません。訳文では直せないため、日本語表示で Loot & Trade が有効なときだけ、compat.mjs で見出しとアイコンの文字色を白にします。

上流の darsh-loot.css で `.dlo-rewards .dlo-rw-section h3` の文字色が直ったら、compat.mjs の該当部分、foundry-test.mjs の対応する検査、README.mdの記述、この項を削除してください。

### Homebrewの紹介文

DASの設定のHomebrewタブに出る紹介文は、言語ファイルではなく上流の module.json にあります。日本語表示のときだけ compat.mjs で訳に差し替えます。上流が原文を変えると差し替えは止まり、新しい英文がそのまま表示されます。

## 配布

1. module.json の version と download の版番号、README.md の版番号と更新履歴を書き換えます。
2. 上の検査をすべて実行し、コミットします。
3. `python3 package.py` で das-ja-版番号.zip を作ります。版番号が揃っていないと失敗します。
4. タグ v版番号 でリリースを作り、ZIPと module.json の2つを添付します。module.json を添付しないと、Foundryから導入も更新もできません。
