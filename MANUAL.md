# 使い方

[DAS](https://darshyne.github.io/)を日本語で表示するまでの手順と、日本語になる主な画面の紹介です。対応する版と注意点は [README.md](README.md) にあります。

[動画で見る](https://www.youtube.com/watch?v=gu3JnxX-gJ0)（YouTube、約1分50秒、音声と字幕あり）

画像はFoundry VTT 14.371、D&D 5e 6.1.2で撮ったものです。導入しているほかのモジュールによって、Foundry本体の文言は少し違うことがあります。

## 1. 導入する

1. Foundryの起動画面でモジュールの一覧（Add-on Modules）を開き、「モジュールを入手」（Install Module）を押します。
2. 下にある「URLを指定」（Manifest URL）に次を貼り付け、右の導入ボタン（Install）を押します。

   ```
   https://github.com/kenken-trpg/das-ja/releases/latest/download/module.json
   ```

3. DAS本体がまだなら、[DASの案内](https://darshyne.github.io/)に従って導入します。この日本語化にDAS本体は含まれません。

## 2. 表示言語を日本語にする

ワールドに入り、サイドバーの「設定」タブから「ゲーム設定」（Game Settings）を開きます。「言語設定」（Language Preference）で「日本語」を選んで保存します。

![言語設定で日本語を選んだところ](docs/images/language.png)

この設定は、使う人やブラウザーごとに必要です。プレイヤーにも設定してもらってください。

「日本語」が選択肢にないときは、次の手順で日本語化を有効にしてから、もう一度開いてください。

## 3. ワールドで有効にする

GMが、サイドバーの「設定」タブから「モジュール管理」（Module Management）を開き、「Darshyne’s Automation Suite 日本語化」と、使うDASのモジュールにチェックを入れて保存します。

![モジュール管理で日本語化とDASのモジュールを有効にしたところ](docs/images/modules.png)

ワールドが読み込み直され、DASの画面が日本語になります。

## 日本語になる主な画面

### DASの設定

![DASの設定画面](docs/images/settings.png)

### リアクションの確認

敵が間合いから出たときや攻撃が命中したときに、使えるリアクションが表示されます。時間内に選ばないと自動で処理されます。

![機会攻撃を行うか尋ねる画面](docs/images/reaction.jpg)

攻撃が命中したときは、《シールド》などの呪文で防ぐかどうかを選べます。

![《シールド》を使うか尋ねる画面](docs/images/shield.jpg)

### GMによるダメージの確認

DAS · Coreの設定「ダメージと回復」で「自動でロールし、GMが承認」などを選ぶと、適用する前にGMが内容を確かめられます。適用しなければ、ヒット・ポイントは減りません。

![GMがダメージの適用を確認する画面](docs/images/damage.jpg)

### 休憩でのスロットの回復

![秘術回復で回復する呪文スロットを選ぶ画面](docs/images/rest.jpg)

### 取引

![2人のキャラクターの取引画面](docs/images/trade.jpg)

### 店

![商人の店の画面](docs/images/shop.png)

### 罠の設定

![罠の設定画面](docs/images/trap.png)

### Homebrewのアイテム作成

![Homebrewでアイテムを作り始める画面](docs/images/homebrew.png)

## 更新する

Foundryの起動画面のモジュールの一覧で、「Darshyne’s Automation Suite 日本語化」の更新を確認します。URLから導入していれば、新しい版に更新できます。

## 困ったときは

| 症状 | 確かめること |
|---|---|
| DASが英語のまま | 自分の「言語設定」が日本語か、ワールドで日本語化が有効か |
| 一部だけ英語 | DASが新しくなり、文言が増えた可能性があります。[対応する版](README.md#対応する版)を確かめてください |
| 呪文やアイテムの名前が英語 | この日本語化の対象外です。D&D 5eのコンペンディウムの日本語化が別に必要です |
| 動作がおかしい | 日本語化を無効にしても起きるなら、DAS本体の不具合です |

誤訳や表示の崩れは、画面の画像とDASの版を添えて [Issues](https://github.com/kenken-trpg/das-ja/issues) へお願いします。
