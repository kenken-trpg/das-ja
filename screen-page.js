// Injected into the Foundry page by screen-check.mjs. Opens nothing by itself.
globalThis.dasCheck = (() => {
  const wait = ms => new Promise(r => setTimeout(r, ms));
  /** Waits until the window has stopped changing for 160 ms. */
  async function settle(root) {
    let last = "", same = 0;
    for (let i = 0; i < 60 && same < 2; i++) {
      await wait(80);
      const now = root().innerHTML;
      same = now === last ? same + 1 : 0;
      last = now;
    }
  }
  const japanese = /[ぁ-んァ-ヶ一-龠]/;
  const own = e => [...e.childNodes].filter(n => n.nodeType === 3 && n.textContent.trim());
  const short = t => t.trim().replace(/\s+/g, " ").slice(0, 60);

  function scan(root, allowed) {
    const found = [];
    const add = (kind, text, detail="") => found.push({ kind, text: short(text), detail });
    for (const e of root.querySelectorAll("*")) {
      // Lists of the system's own effects, and text the user can scroll.
      if (e.closest("textarea, .das-effect-applier__list, .dlo-shop-price")) continue;
      if (!e.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
      const style = getComputedStyle(e);
      if (e.matches("button:not(:disabled),input[type=submit]")) {
        const r = e.getBoundingClientRect();
        const x = r.right <= 0 || r.left >= innerWidth;
        const y = r.bottom <= 0 || r.top >= innerHeight;
        let scroll = false;
        for (let p = e.parentElement; (x || y) && p; p = p.parentElement) {
          const css = getComputedStyle(p);
          if ((y && /auto|scroll/.test(css.overflowY) && p.scrollHeight > p.clientHeight) ||
              (x && /auto|scroll/.test(css.overflowX) && p.scrollWidth > p.clientWidth)) scroll = true;
        }
        if ((x || y) && !scroll && r.width && r.height)
          add("画面外", e.innerText || e.title || e.value || e.outerHTML, "操作ボタン");
      }
      if (e.tagName === "SELECT") {
        const ctx = document.createElement("canvas").getContext("2d");
        ctx.font = style.font;
        const room = e.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        for (const o of e.options) {
          const over = Math.round(ctx.measureText(o.text).width - room);
          if (over > 2) add("はみ出し", o.text, `選択肢が${over}px`);
        }
        continue;
      }
      const nodes = own(e);
      const texts = nodes.map(n => n.textContent.trim());
      if (e.placeholder) texts.push(e.placeholder);
      for (const t of texts) {
        if (/\b(DND5ECOMBAT|DND5E_LUMIERE|DARSHANIM|DDU|DHB|DLO)\.[\w.]+/.test(t)) add("未翻訳キー", t);
        else if (/[A-Za-z]{3,}/.test(t) && !japanese.test(t) && !allowed.has(t)
          && !e.closest("code, pre, option")) add("英語", t);
      }
      if (!nodes.length) continue;
      if (!/auto|scroll/.test(style.overflowX) && style.display !== "inline" && e.clientWidth && e.scrollWidth > e.clientWidth + 2)
        add("はみ出し", e.textContent, `横${e.scrollWidth - e.clientWidth}px`);
      else if (/hidden|clip/.test(style.overflowY) && e.clientHeight && e.scrollHeight > e.clientHeight + 3)
        add("はみ出し", e.textContent, `縦${e.scrollHeight - e.clientHeight}px`);
      for (const n of nodes) {
        const t = n.textContent.trim();
        // U+2060 marks a break chosen on purpose (see DEVELOPMENT.md).
        if (t.length < 2 || t.includes("\u2060") || !japanese.test(t) || style.writingMode !== "horizontal-tb") continue;
        const range = document.createRange();
        const start = n.textContent.indexOf(t);
        const lines = [];
        for (let i = 0; i < t.length; i++) {
          range.setStart(n, start + i); range.setEnd(n, start + i + 1);
          const box = range.getBoundingClientRect();
          if (!box.width) continue;
          if (!lines.length || box.top > lines.at(-1).top + box.height / 2) lines.push({ top: box.top, n: 0 });
          lines.at(-1).n++;
        }
        // A short label over two lines, or a control whose last line holds one or two characters.
        const label = e.closest("button, label, th, legend, h1, h2, h3, h4, nav, [data-action]");
        if (lines.length > 1 && (t.length <= 16 || (label && lines.at(-1).n <= 2)))
          add("折り返し", t, `${lines.length}行、最終行${lines.at(-1).n}文字`);
      }
    }
    return found;
  }

  /** Known defects must be found, and clean text must not be: otherwise an empty report means nothing. */
  function selfTest() {
    const box = document.createElement("div");
    box.style.cssText = "position:fixed;left:0;top:0;font:16px sans-serif;z-index:99999";
    box.innerHTML = `<div style="width:40px;white-space:nowrap">はみ出す長い文言です</div>
      <button style="width:64px;padding:0;white-space:normal;font:16px sans-serif">動かさない</button>
      <select style="width:60px"><option>とても長い選択肢の文言</option></select>
      <button style="position:fixed;top:110vh">画面外</button><p>Untranslated text</p><p>DLO.Missing.Key</p><p>Known Name</p><p>問題のない文</p>`;
    document.body.append(box);
    const got = scan(box, new Set(["Known Name"])).map(f => `${f.kind}:${f.text}`).sort();
    box.remove();
    const want = ["画面外:画面外", "はみ出し:はみ出す長い文言です", "はみ出し:とても長い選択肢の文言", "折り返し:動かさない",
      "英語:Untranslated text", "未翻訳キー:DLO.Missing.Key"].sort();
    if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error("検査の自己確認に失敗: " + JSON.stringify(got));
  }

  /** Documents, world settings and the pause are left alone while the windows are open. */
  const blocked = [];
  function readOnly() {
    const backend = CONFIG.DatabaseBackend;
    for (const op of ["_createDocuments", "_updateDocuments", "_deleteDocuments"])
      backend[op] = async cls => { blocked.push(`${op.slice(1)} ${cls.documentName}`); return []; };
    game.togglePause = () => { blocked.push("togglePause"); return game.paused; };
    backend.modifyDocumentBatch = async () => { blocked.push("modifyDocumentBatch"); return []; };
  }

  const windows = () => [...foundry.applications.instances.values()].filter(a => a.hasFrame && a.rendered);
  async function closeAll() {
    for (const a of windows()) await Promise.race([a.close({ force: true, discard: true, animate: false }), wait(500)]);
    ui.notifications.clear();
  }

  const api = id => game.modules.get(id)?.api;
  const from = path => import(`/modules/${path}`);
  const need = (v, what) => { if (!v) throw new Error(`シーンに${what}がありません`); return v; };
  const tokens = () => canvas.scene.tokens.contents;
  const loot = () => api("darsh-loot");
  const hero = () => need(tokens().find(t => t.actor?.type === "character"), "キャラクター");
  const merchant = () => need(tokens().find(t => loot().isMerchant(t)), "商人");
  const app = (path, name) => async () => new (await from(path))[name]().render({ force: true });
  const lazy = (path, name) => async () => new ((await from(path))[name]())().render({ force: true });
  const call = (path, name, ...args) => async () => (await from(path))[name](...args.map(a => a()));
  const core = "dnd5e-combat/scripts/ui/", dlo = "darsh-loot/scripts/", dhb = "darsh-homebrew/scripts/apps/", ddu = "darsh-dnd-ui/scripts/apps/";

  // Left out: the combat launch window, which pauses the game for everyone.
  const openers = {
    "ようこそ": call(core + "welcome.mjs", "openWelcome"),
    "更新情報": call(core + "release-notes.mjs", "openReleaseNotes"),
    "ワールドの診断": call(core + "diagnostic.mjs", "openDiagnostic"),
    "接続テスト": call(core + "connection-test.mjs", "openConnectionTest", () => game.user.id),
    "不具合報告": call(core + "debug-report.mjs", "openDebugReport"),
    "ロールを要求": call(core + "group-roll.mjs", "openGroupRoll", () => ({ actors: [hero().actor] })),
    "処理中のロール": call(core + "group-roll-tracker.mjs", "openTracker"),
    "プレイヤー待ち": call(core + "player-waits.mjs", "openPlayerWaits"),
    "武器習熟": call(core + "mastery.mjs", "openMasteries", () => hero().actor),
    "召喚の権限の警告": call(core + "summon-permissions.mjs", "openSummonAlert",
      () => ({ gaps: ["allowSummoning", "tokenCreate", "actorCreate"].map(key => ({ key, players: ["プレイヤー"] })) })),
    "勢力": call(core + "factions.mjs", "openFactions"),
    "効果の適用": call(core + "effect-applier.mjs", "openEffectApplier", () => [hero().object]),
    "フロートテキストのテーマ": call(core + "float-theme.mjs", "openFloatTheme"),
    "アニメーションの提供元": call("darsh-animations/scripts/ui/sources-window.mjs", "openSources"),
    "発動前の演出": call("darsh-animations/scripts/ui/precast-window.mjs", "openPrecast"),
    "シーン切り替え": lazy("dnd5e-lumiere/scripts/ui/transitions-app.mjs", "TransitionsApp"),
    "UIテーマ": app(ddu + "theme-editor.mjs", "ThemeEditor"),
    "アイコンのパック": app(ddu + "icon-pack-editor.mjs", "IconPackEditor"),
    "Homebrew作成": () => api("darsh-homebrew").open(),
    "Homebrewライブラリ": () => api("darsh-homebrew").library(),
    "Homebrew貼り付け": () => api("darsh-homebrew").paste(),
    "Homebrewパック": () => api("darsh-homebrew").packs(),
    "DASなしのプレイ": async () => (await from(dhb + "without-das.mjs")).WithoutDasWindow.open(),
    "オブジェクトの色": app(dlo + "apps/object-colors.mjs", "ObjectColorsWindow"),
    "戦利品のルール": app(dlo + "apps/loot-rules-window.mjs", "LootRulesWindow"),
    "店": () => loot().shop(merchant(), hero()),
    "商人の設定": () => loot().configureMerchant(merchant()),
    "スリ": () => loot().openPockets(merchant(), hero()),
    "死体の戦利品": () => loot().open(need(tokens().find(t => loot().isCorpse(t)), "死体"), hero()),
    "XP": () => loot().rewards.open(),
    "罠の設定": async () => (await from(dlo + "runtime/trap-editor.mjs")).openTrapEditor(
      need(canvas.scene.regions.contents.flatMap(r => r.behaviors.contents).find(b => b.type === "darsh-loot.trap"), "罠"))
  };

  /** Opens one window and returns its findings, tab by tab. */
  async function run(name, allowed) {
    await closeAll();
    const before = new Set(windows());
    let failure;
    const opened = Promise.resolve().then(openers[name]).catch(e => { failure = e; });   // may resolve only on close
    let win;
    for (let i = 0; i < 50 && !win && !failure; i++) { await wait(100); win = windows().find(a => !before.has(a)); }
    if (failure) throw failure;
    if (!win) throw new Error("画面が開きません");
    await settle(() => win.element);
    const set = new Set([...allowed, ...worldNames()]);
    const out = scan(win.element, set);
    const tabs = [...win.element.querySelectorAll("nav [data-tab], [data-action=tab][data-tab]")].map(t => t.dataset.tab);
    for (const tab of [...new Set(tabs)]) {
      win.element.querySelector(`nav [data-tab="${CSS.escape(tab)}"], [data-action=tab][data-tab="${CSS.escape(tab)}"]`)?.click();
      await settle(() => win.element);
      out.push(...scan(win.element, set));
    }
    return unique(out);
  }

  /** Names that belong to the world and the installed modules, not to the translation. */
  const worldNames = () => [...game.users, ...game.actors, ...game.items, ...game.packs.contents.flatMap(p => [...p.index])].map(d => d.name)
    .concat([...game.modules.keys()]);

  const unique = list => [...new Map(list.map(f => [f.kind + f.text, f])).values()];

  /** One module of the DAS settings window, every tab, advanced settings and house rules shown. */
  async function settings(id, allowed) {
    await closeAll();
    for (const key of ["viewAdvanced", "viewHouseRules"]) await game.settings.set("dnd5e-combat", key, true);
    const win = (await from(core + "settings.mjs")).openSettings(id);
    const app = (await win) ?? win;
    await settle(() => app.element);
    const set = new Set([...allowed, ...worldNames()]), out = [];
    const tabs = [...app.element.querySelectorAll("button[data-tab]")].map(b => b.dataset.tab);
    if (!tabs.length) return unique(scan(app.element, set));   // a module with a single page
    for (const tab of tabs) {
      app.element.querySelector(`button[data-tab="${CSS.escape(tab)}"]`).click();
      await settle(() => app.element);
      out.push(...scan(app.element, set));
    }
    return unique(out);
  }

  return { scan, worldNames, selfTest, readOnly, closeAll, run, settings, blocked, names: () => Object.keys(openers) };
})();
