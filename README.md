# DAS 日本語化

Foundry VTT用モジュール [Darshyne’s Automation Suite](https://darshyne.github.io/)（DAS）の6モジュールを日本語で表示する、非公式の言語パックです。現在の版は0.5.4です。

設定、戦闘中の確認画面、チャット、通知、更新履歴などの文言を日本語にします。DAS本体は含みません。

画像つきの手順は[使い方](https://github.com/kenken-trpg/das-ja/blob/master/MANUAL.md)にあります。[動画で導入と操作を見る](https://www.youtube.com/watch?v=gu3JnxX-gJ0)（約1分50秒）。

[日英対照用語集](https://github.com/kenken-trpg/das-ja/blob/master/GLOSSARY.md)で、英語の設定名や操作ボタンに対応する日本語を調べられます。

## 対応する版

Foundry VTT 14（14.371で確認）とD&D 5e 6.1.2で、主な画面の表示を確かめています。訳は次の版に合わせています。

| DASのモジュール | 版 |
|---|---|
| Core（dnd5e-combat） | 0.310.0 |
| Combat UI（darsh-dnd-ui） | 0.46.0 |
| Animations（darsh-animations） | 0.21.0 |
| Homebrew（darsh-homebrew） | 0.7.0 |
| Loot & Trade（darsh-loot） | 0.29.1 |
| Shadows & Ambience（dnd5e-lumiere） | 0.17.0 |

6つすべてを導入する必要はありません。DASの版が違っても動きますが、新しく増えた文言は英語で表示され、内容が変わった文言は前の版の訳のままになります。

## 導入

1. Foundryの起動画面でモジュールの一覧を開き、「モジュールを入手」（Install Module）を押します。「URLを指定」（Manifest URL）の欄に次のURLを入れて導入します。

   ```
   https://github.com/kenken-trpg/das-ja/releases/latest/download/module.json
   ```

2. DAS本体は、[上流の案内](https://darshyne.github.io/)に従って別に導入します。
3. 表示言語を日本語に設定します。
4. ワールドのモジュール管理で「Darshyne’s Automation Suite 日本語化」と、使うDASのモジュールを有効にします。

元の英語表示に戻すには、このモジュールを無効にします。

### ZIPから導入する場合

[リリース](https://github.com/kenken-trpg/das-ja/releases)のZIPをダウンロードし、Foundryを停止してから、ユーザーデータの `Data/modules/das-ja` フォルダーに中身を展開します。フォルダーの直下に `module.json` があることを確かめてください。

## 知っておいてほしいこと

- DASの公開サイト、ほかのモジュール、D&D 5eシステムの文言は対象外です。固有名詞や略号には英字のまま残したものがあります。
- 呪文、特徴、アイテムの名称には、公式の日本語訳と異なるものがあります。
- Loot & Tradeが作るフォルダーの名前は「戦利品 — 容器」「戦利品 — テーブル」になります。作成済みのフォルダーの名前は変わりません。
- 日本語表示のときだけ、Loot & TradeのXP画面で読みにくい見出しの文字色を白に変え、設定画面のHomebrewの紹介文を日本語に差し替えます。

## 不具合の連絡

訳の誤り、文字のはみ出し、英語の残りは、このリポジトリの[Issues](https://github.com/kenken-trpg/das-ja/issues)へお願いします。画面の画像と、使っているDASの版があると助かります。

日本語化モジュールを無効にしても起きる問題は、DAS本体の不具合です。[DASの各リポジトリ](https://github.com/Darshyne)へ報告してください。

## 更新履歴

- **0.5.4**：戦闘中の追加リアクションとダメージ適用の確認文を明確にし、設定検索で「死亡セーブ」から自動化レベルを見つけられるようにしました。
- **0.5.3**：呪文スロットの回復を終えるボタンの訳を直しました。画像つきの使い方を加えました。
- **0.5.2**：FoundryにURLを入れて導入、更新できるようにしました。説明書を使う人向けと開発向けに分けました。訳は0.5.1と同じです。
- **0.5.1**：短い項目名797件を見直しました。Foundryの画面で操作し、はみ出し、不自然な折り返し、文脈に合わない訳を直しました。
- **0.5.0**：残っていた説明文を、DASの更新履歴も含めて英語原文から訳し直しました。

## ライセンス

MITライセンスです。DASの著作権表示は [LICENSE](LICENSE) にあります。訳の作り方と検査の手順は [DEVELOPMENT.md](https://github.com/kenken-trpg/das-ja/blob/master/DEVELOPMENT.md) にまとめています。
