// V14 drops "prototype" during expansion. Register only literal full IDs.
Hooks.on("i18nInit", () => {
  if (game.i18n.lang !== "ja") return;
  // The DAS settings show this text from Homebrew's module.json. Left in English if upstream rewrites it.
  const homebrew = game.modules.get("darsh-homebrew");
  if (homebrew?.description === "<strong>Beta.</strong> Step-by-step creator of automated items for Darshyne's Automation Suite (DAS): spells, features, magic items, monster features and custom conditions, built from DAS · Core's building blocks, without code. It also reads a pasted text into a first draft to check.") {
    homebrew.description = "<strong>ベータ版。</strong>Darshyne's Automation Suite（DAS）用の自動化アイテムを、コードを書かずに手順に沿って作成します。呪文、特徴、魔法のアイテム、モンスターの特徴、独自の状態を、DAS · Coreの部品を組み合わせて作れます。貼り付けたテキストを読み取り、確認用の下書きにすることもできます。";
  }
  if (!game.modules.get("darsh-loot")?.active) return;
  Object.assign(game.i18n.translations, {
    "DLO.TrapExport.Kind.prototype": "罠アクター",
    "DLO.TrapEditor.Carrier.prototype": "罠アクター（プロトタイプ・トークン）",
    "DLO.TrapEditor.Note.prototype": "このアクターから新しく作成するすべてのトークンに、この罠の設定が適用されます。"
  });
  // Temporary: Loot & Trade 0.29.1 draws the XP window headings dark on dark red in the dark theme.
  // Remove once upstream fixes .dlo-rw-section h3 (see DEVELOPMENT.md).
  if (document.getElementById("das-ja-xp-headings")) return;
  const style = document.createElement("style");
  style.id = "das-ja-xp-headings";
  style.textContent = ".dlo-rewards .dlo-rw-section h3, .dlo-rewards .dlo-rw-section h3 i { color: #fff; }";
  document.head.append(style);
});
