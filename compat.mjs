// V14 drops "prototype" during expansion. Register only literal full IDs.
Hooks.on("i18nInit", () => {
  if (game.i18n.lang !== "ja" || !game.modules.get("darsh-loot")?.active) return;
  Object.assign(game.i18n.translations, {
    "DLO.TrapExport.Kind.prototype": "罠アクター",
    "DLO.TrapEditor.Carrier.prototype": "罠アクター（プロトタイプ・トークン）",
    "DLO.TrapEditor.Note.prototype": "このアクターから新しく作成するすべてのトークンに、この罠の設定が適用されます。"
  });
  // Temporary: Loot & Trade 0.29.1 draws the XP window headings dark on dark red in the dark theme.
  // Remove once upstream fixes .dlo-rw-section h3 (see README).
  const style = document.createElement("style");
  style.id = "das-ja-xp-headings";
  style.textContent = ".dlo-rewards .dlo-rw-section h3, .dlo-rewards .dlo-rw-section h3 i { color: #fff; }";
  document.head.append(style);
});
