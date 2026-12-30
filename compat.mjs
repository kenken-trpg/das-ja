// V14 drops "prototype" during expansion. Register only literal full IDs.
Hooks.on("i18nInit", () => {
  if (game.i18n.lang !== "ja" || !game.modules.get("darsh-loot")?.active) return;
  Object.assign(game.i18n.translations, {
    "DLO.TrapExport.Kind.prototype": "罠アクター",
    "DLO.TrapEditor.Carrier.prototype": "罠アクター（プロトタイプ・トークン）",
    "DLO.TrapEditor.Note.prototype": "このアクターから新しく作成するすべてのトークンに、この罠の設定が適用されます。"
  });
});
