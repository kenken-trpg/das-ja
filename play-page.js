// Injected into both Foundry pages (GM and player) by play-check.mjs, after screen-page.js.
globalThis.dasPlay = (() => {
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const clean = t => t.replace(/<[^>]*>/g, "").replace(/[\s\u2060]+/g, "");
  const log = [], problems = [], trace = [];   // trace: what the console said, for the report only
  const seen = new Set();
  let allowed = new Set(), pace = 0;

  /* What appears on this screen, noted every 100 ms: notices, floating texts and windows are gone within seconds. */

  const note = (kind, text) => {
    text = text?.trim();
    if (!text) return;
    log.push({ kind, text });
    const key = text.match(/\b(DND5ECOMBAT|DND5E_LUMIERE|DARSHANIM|DDU|DHB|DLO)\.[\w.]+/);
    if (key) problems.push({ kind: "未翻訳キー", text: key[0], detail: kind });
    else if (kind === "通知" && !/[ぁ-んァ-ヶ一-龠]/.test(text)) problems.push({ kind: "英語", text: text.slice(0, 80), detail: kind });
  };
  const windows = () => [...foundry.applications.instances.values()].filter(a => a.hasFrame && a.rendered && a.element?.isConnected);
  /** The name of a spell or weapon may take two lines on its tile: it is not a text of this pack. */
  const itemNames = () => new Set(canvas.scene.tokens.contents.flatMap(t => t.actor?.items.map(i => i.name) ?? []));
  let texts = new WeakSet();
  const last = new Map();
  const MENUS = ".dnd5e-combat-menu, #context-menu, .context-menu, .ddu-bar__restmenu";
  function sample() {
    for (const n of document.querySelectorAll("#notifications .notification")) {
      if (seen.has(n)) continue;
      seen.add(n);
      note("通知", n.innerText);
    }
    const walk = n => {
      if (typeof n.text === "string" && n.worldVisible && !texts.has(n)) { texts.add(n); note("フロートテキスト", n.text); }
      n.children?.forEach(walk);
    };
    if (canvas.ready) walk(canvas.stage);
    const banner = [...document.querySelectorAll(".dnd5e-combat-banner")].filter(e => e.checkVisibility())
      .map((element, i) => ({ element, id: `banner${i}`, title: "案内", kind: "案内" }));   // "click a creature", over the map
    const menus = [...document.querySelectorAll(MENUS)].filter(e => e.checkVisibility())
      .map((element, i) => ({ element, id: `menu${i}`, title: "メニュー", kind: "メニュー" }));
    for (const w of [...windows(), ...banner, ...menus]) {
      const html = w.element.innerHTML, was = last.get(w.id);
      if (was?.html !== html) { last.set(w.id, { html, done: false }); note(w.kind ?? "画面", w.element.innerText); }
      // Unchanged since the last sample: its layout can be judged, unless a font (dice, icons) is still to come.
      else if (!was.done && document.fonts.status === "loaded") {
        was.done = true;
        if (w.element.matches(".sheet.actor")) continue;   // the sheet itself is dnd5e's
        problems.push(...dasCheck.scan(w.element, allowed).filter(f => f.kind !== "折り返し" || !itemNames().has(f.text)).map(f => ({ ...f, detail: [f.detail, w.title].filter(Boolean).join("、") })));
      }
    }
  }

  function start(names) {
    allowed = new Set([...names, ...dasCheck.worldNames()]);
    Hooks.on("createChatMessage", m => m.visible && setTimeout(() => {
      const shown = document.querySelector(`[data-message-id="${m.id}"]`)?.innerText ?? "";
      note("チャット", [shown, m.content.replace(/<[^>]*>/g, " "), m.flavor].join("\n"));
    }, 300));
    setInterval(sample, 100);
    for (const level of ["debug", "log", "info", "warn", "error"]) {
      const real = console[level];
      console[level] = (...args) => {
        trace.push(args.map(a => a?.stack ?? String(a)).join(" ").slice(0, 400));
        real.apply(console, args);
      };
    }
  }

  /** Was the text of this key shown here since the scenario started? Its {variables} may hold anything. */
  function textOf(key) {
    const text = game.i18n.localize(key);
    if (text === key) throw new Error(`キー ${key} がありません`);
    return new RegExp(clean(text).split(/\{\w+\}/).map(RegExp.escape ?? (s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))).join(".*?"));
  }
  async function saw(key, seconds = 8) {
    const text = game.i18n.localize(key), pattern = textOf(key);
    for (let i = 0; i < seconds * 10; i++) {
      if (log.some(l => pattern.test(clean(l.text)))) return;
      await wait(100);
    }
    throw new Error(`「${text}」が表示されません`);
  }

  /** A short stop before a click; for the video of the manual a longer one, with a frame around the button. */
  async function point(b) {
    if (pace) { b.style.outline = "4px solid #ffb000"; b.style.outlineOffset = "2px"; }
    await wait(pace || 150);
    b.style.outline = b.style.outlineOffset = "";
  }

  /** Presses the visible button (or card) carrying this text, or this tooltip when it only shows an image, once it is there. */
  async function press(key, seconds = 8) {
    const text = clean(game.i18n.localize(key));
    for (let i = 0; i < seconds * 10; i++) {
      for (const w of [...[...document.querySelectorAll(MENUS)].map(element => ({ element })), ...windows().reverse()]) {
        const b = [...w.element.querySelectorAll("button, label, [data-action], li")].reverse()
          .find(b => b.checkVisibility() && !b.disabled && clean(b.innerText || b.dataset.tooltip || "").startsWith(text));
        if (!b) continue;
        await point(b);
        if (!b.isConnected) break;   // drawn again meanwhile: look for it once more
        b.click();
        return;
      }
      await wait(100);
    }
    throw new Error(`ボタン「${text}」がありません`);
  }

  /** A click on the map, left (0) or right (2). */
  async function click(x, y, main = 0) {
    const board = document.querySelector("#board"), p = canvas.stage.worldTransform.apply({ x: x + 50, y: y + 50 });
    for (const [type, button, buttons] of [["pointermove", -1, 0], ["pointermove", -1, 0], ["pointerdown", main, main ? 2 : 1], ["pointerup", main, 0]]) {
      board.dispatchEvent(new PointerEvent(type, { clientX: p.x, clientY: p.y, button, buttons, bubbles: true, pointerType: "mouse", pointerId: 1 }));
      await wait(120);
    }
  }

  /** The right-click menu of a place on the map, or of an element of the interface: each of these texts must be in it. */
  async function menu(where, ...keys) {
    document.querySelectorAll(MENUS).forEach(e => e.remove());
    const from = log.length;
    if (Array.isArray(where)) await click(...where, 2);
    else {
      where = typeof where === "string" ? document.querySelector(where) : where;
      if (!where) throw new Error("右クリックする場所がありません");
      const r = where.getBoundingClientRect();
      where.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 }));
    }
    await until(() => log.slice(from).some(l => l.kind === "メニュー"), "右クリックメニューが開きません");
    await wait(300);   // its layout is judged on the next sample
    const shown = log.slice(from).filter(l => l.kind === "メニュー").at(-1).text;
    for (const key of keys) if (!textOf(key).test(clean(shown))) throw new Error(`メニューに「${game.i18n.localize(key)}」がありません：${shown.replace(/\s+/g, " ")}`);
  }

  async function until(test, what, seconds = 8) {
    for (let i = 0; i < seconds * 10; i++) { if (await test()) return; await wait(100); }
    throw new Error(what);
  }

  /** The next d20s show this number (other dice, the same proportion). */
  const dice = n => { CONFIG.Dice.randomUniform = () => 1 - ((n - 0.5) / 20); };

  async function next() {
    document.querySelectorAll(MENUS).forEach(e => e.remove());
    await dasCheck.closeAll();
    for (const w of windows()) w.element.remove();
    game.user.targets.forEach(t => t.setTarget(false, { releaseOthers: false }));
    document.querySelectorAll("#notifications .notification").forEach(n => { seen.add(n); n.remove(); });
    log.length = problems.length = trace.length = 0;
    last.clear();
  }
  const result = () => { sample(); return [...new Map(problems.map(f => [f.kind + f.text, f])).values()]; };

  /** A raw key, an English notice and a missing text must be found: otherwise a clean report means nothing. */
  async function selfTest() {
    await next();
    ui.notifications.info("DLO.Missing.Key");
    ui.notifications.info("Untranslated notice");
    ui.notifications.info("問題のない通知");
    await wait(400);
    const got = result().map(f => f.kind).sort().join();
    const missing = await saw("DLO.Trade.Done", 0.2).then(() => false, () => true);
    await next();
    if (got !== "未翻訳キー,英語" || !missing) throw new Error(`検査の自己確認に失敗: ${got}`);
  }

  /* The world before and after. Only the GM page writes; each page restores its own user settings. */

  const plain = v => JSON.stringify(v?.toObject?.() ?? v) ?? null;
  const mine = () => [...game.settings.settings.values()].filter(s => s.key !== "core.time" || s.namespace !== "core")
    .filter(s => game.user.isGM ? ["world", "user"].includes(s.scope) : s.scope === "user");
  // The user's flags come along: dnd5e keeps the size of a sheet there.
  const FLAGS = "user.flags";
  const settings = () => ({ [FLAGS]: JSON.stringify(game.user.toObject().flags),
    ...Object.fromEntries(mine().map(s => [s.id ?? `${s.namespace}.${s.key}`, plain(game.settings.get(s.namespace, s.key))])) });
  async function restoreSettings(old) {
    const now = settings();
    for (const [id, value] of Object.entries(old)) {
      if (id === FLAGS) { if (now[id] !== value) await game.user.update({ flags: JSON.parse(value) }, { recursive: false, diff: false }); continue; }
      if (now[id] === undefined || now[id] === value) continue;
      const [, ns, key] = id.match(/^([^.]+)\.(.*)$/);
      await game.settings.set(ns, key, value === null ? undefined : JSON.parse(value));
    }
  }

  const primary = () => [...game.collections.values()].filter(c => c.documentClass?.metadata && c.documentName !== "Setting");
  const created = [];
  function track() {
    for (const c of primary()) Hooks.on(`create${c.documentName}`, d => { if (!d.parent && !d.pack) created.push([c.documentName, d.id]); });
  }
  /** Everything in the world but the time stamps, to see whether a run left traces. */
  const state = () => Object.fromEntries(primary().flatMap(c => c.contents.map(d => {
    const { _stats, ...o } = d.toObject();
    return [`${c.documentName} ${d.name ?? d.id}（${d.id}）`, JSON.stringify(o, (k, v) => k === "_stats" ? undefined : v)];
  })));

  async function remove(list) {
    const own = primary().flatMap(c => c.filter(d => d.getFlag?.("das-ja", "playCheck")).map(d => [c.documentName, d.id]));
    const byType = Map.groupBy([...list, ...own], ([type]) => type);
    for (const type of ["Combat", ...[...byType.keys()].filter(t => t !== "Combat")]) {
      const ids = [...new Set((byType.get(type) ?? []).map(([, id]) => id))].filter(id => game.collections.get(type)?.has(id));
      if (ids.length) await getDocumentClass(type).deleteDocuments(ids);
    }
  }

  /* The stage: a scene and actors of its own, so that no document of the world is touched. */

  const x = 500, y = 500;
  const tokens = () => canvas.scene.tokens;
  const token = name => tokens().find(t => t.name === name);

  /** An item of the system's 2024 compendiums, by identifier. */
  async function find(id) {
    for (const p of game.packs.filter(p => p.documentName === "Item" && p.metadata.packageName === "dnd5e" && p.collection.includes("24"))) {
      const hit = (await p.getIndex({ fields: ["system.identifier"] })).find(e => e.system?.identifier === id);
      if (hit) return (await p.getDocument(hit._id)).toObject();
    }
    throw new Error(`D&D 5eのコンペンディウムに ${id} がありません`);
  }

  /** Items for one scenario only: `reset` takes them back. A spell comes prepared. */
  async function equip(token, ...ids) {
    const items = await Promise.all(ids.map(async id => {
      const item = typeof id === "string" ? await find(id) : id;
      if (item.type === "spell") foundry.utils.mergeObject(item, { system: { method: "spell", prepared: 1 } });
      return foundry.utils.mergeObject(item, { flags: { "das-ja": { lent: true } } });
    }));
    return token.actor.createEmbeddedDocuments("Item", items);
  }

  /** Everyone back in place, in good health, with their own items only. */
  async function reset() {
    for (const c of [...game.combats]) await c.delete();
    await api.trap.update({ "system.armed": false });
    await api.chest.update({ "system.locked": true, "system.hidden.enabled": false, "system.hidden.found": false });
    for (const [t, x, y] of [[api.hero, 500, 500], [api.ally, 600, 500], [api.enemy, 1500, 1200]]) {
      const a = t.actor, lent = a.items.filter(i => i.getFlag("das-ja", "lent")).map(i => i.id);
      await t.update({ x, y }, { teleport: true });
      if (lent.length) await a.deleteEmbeddedDocuments("Item", lent);
      // One at a time: ending a concentration takes other effects with it.
      for (const id of a.effects.map(e => e.id)) if (a.effects.has(id)) await a.effects.get(id).delete().catch(() => {});
      await a.update({ "system.attributes.hp.value": 40, "system.attributes.death": { success: 0, failure: 0 },
        "system.spells": Object.fromEntries([1, 2, 3].map(n => [`spell${n}`, { value: 4 }])),
        "flags.dnd5e-combat.-=nonLethal": null, "flags.dnd5e-combat.-=masteryRest": null });
    }
    await wait(300);
  }

  /** Starts a fight between these tokens, in this order. */
  async function fight(...order) {
    const c = await Combat.create({ scene: canvas.scene.id, active: true, flags: { "das-ja": { playCheck: true } } });
    await c.createEmbeddedDocuments("Combatant", order.map((t, i) => ({ tokenId: t.id, actorId: t.actorId, sceneId: canvas.scene.id, initiative: 20 - i })));
    await c.startCombat();
    await wait(600);
  }

  async function build(player) {
    const F = { flags: { "das-ja": { playCheck: true } } };
    const beast = (await Promise.all(game.packs.filter(p => p.documentName === "Actor" && p.metadata.packageName === "dnd5e")
      .map(async p => (await p.getIndex()).contents.filter(e => e.type === "npc").slice(0, 2)))).find(l => l.length === 2);
    const items = await Promise.all(["warhammer", "healers-kit", "thieves-tools"].map(find));
    items[0].system.equipped = true;
    const club = await find("club");
    club.system.equipped = true;
    const summon = { name: "検査の召喚", type: "feat", system: { activities: { dasSummonActivit: { _id: "dasSummonActivit", type: "summon",
      activation: { type: "action" }, profiles: beast.map((b, i) => ({ _id: `dasSummonProfil${i}`, uuid: b.uuid, count: "1" })) } } } };
    const abilities = { str: { value: 10 }, dex: { value: 10 }, wis: { value: 10 } };
    const made = await Actor.createDocuments([
      { name: "検査の戦士", type: "character", ownership: { default: 0, [player]: 3 }, items: [...items, summon],
        system: { abilities, attributes: { hp: { value: 40, max: 40 }, ac: { calc: "natural", flat: 12 } }, currency: { gp: 50 },
          spells: Object.fromEntries([1, 2, 3].map(n => [`spell${n}`, { value: 4, override: 4 }])),
          traits: { weaponProf: { mastery: { value: ["warhammer"] } } } } },
      { name: "検査の仲間", type: "character", system: { abilities, attributes: { hp: { value: 40, max: 40 }, ac: { calc: "flat", flat: 1 } }, currency: { gp: 20 } } },
      { name: "検査の村人", type: "npc", system: { abilities, attributes: { hp: { value: 10, max: 10 } }, currency: { gp: 7 } },
        items: [{ name: "検査の短剣", type: "weapon" }] },
      { name: "検査の敵", type: "npc", items: [club, { name: "検査の叫び", type: "feat", system: { activities: { dasShoutActivity: { _id: "dasShoutActivity",
        type: "save", activation: { type: "action" }, save: { ability: ["con"], dc: { calculation: "", formula: "25" } },
        range: { value: 30, units: "ft" }, target: { affects: { type: "creature", count: "1" } } } } } }],
        system: { abilities, attributes: { hp: { value: 40, max: 40 }, ac: { calc: "flat", flat: 5 } }, resources: { legres: { max: 3, value: 3 } },
          spells: Object.fromEntries([1, 2, 3].map(n => [`spell${n}`, { value: 4, override: 4 }])) } },
      { name: "検査の罠", type: "npc", items: [{ name: "検査の炎", type: "feat", system: { activities: { dasTrapActivity0: { _id: "dasTrapActivity0",
        type: "save", activation: { type: "action" }, save: { ability: ["dex"], dc: { calculation: "", formula: "13" } },
        damage: { onSave: "half", parts: [{ number: 1, denomination: 6, types: ["fire"] }] }, range: { units: "self" },
        target: { template: { type: "cube", size: "5", units: "ft" } } } } } }] },
      { name: "検査の箱", type: "npc", system: { currency: { gp: 12 } }, items: [{ name: "検査の宝石", type: "loot" }] }
    ].map(a => ({ ...a, ...F })));
    // Foundry does not promise to give them back in the same order.
    const [hero, ally, victim, enemy, trap, chest] = ["検査の戦士", "検査の仲間", "検査の村人", "検査の敵", "検査の罠", "検査の箱"].map(n => made.find(a => a.name === n));
    const place = (a, x, y, disposition) => a.getTokenDocument({ x, y, disposition, actorLink: a.type === "character",
      sight: { enabled: a.type === "character" } }).then(t => t.toObject());
    const scene = await Scene.create({ name: "das-ja 操作検査", ...F, width: 2000, height: 1500, padding: 0, navigation: true,
      ownership: { default: 2 }, grid: { size: 100, distance: 5, units: "ft" }, tokenVision: true, fog: { mode: 0 },
      environment: { globalLight: { enabled: true } },
      tokens: [await place(hero, x, y, 1), await place(ally, x + 100, y, 1), await place(victim, x, y + 100, 0), await place(enemy, 1500, 1200, -1)],
      regions: [{ name: "検査の宝箱", visibility: 0, shapes: [{ type: "rectangle", x, y: y - 100, width: 100, height: 100 }],
        behaviors: [{ name: "検査の宝箱", type: "darsh-loot.container", system: { label: "検査の宝箱", actor: chest.uuid, rolled: true, locked: true, dc: 30 } }] }] });
    return { scene: scene.id, trap: trap.uuid };
  }

  async function view(id) {
    const scene = game.scenes.get(id);
    await scene.view();
    await until(() => canvas.ready && canvas.scene?.id === id, "検査用のシーンが開きません", 20);
    texts = new WeakSet();
  }

  const api = { start, pace: ms => { pace = ms; }, selfTest, trace, saw, point, press, click, menu, find, until, dice, next, result, settings, restoreSettings, track, created, state, remove, build, view, equip, reset, fight,
    wait, log, windows, x, y,
    get hero() { return token("検査の戦士"); }, get ally() { return token("検査の仲間"); }, get victim() { return token("検査の村人"); }, get enemy() { return token("検査の敵"); },
    get chest() { return canvas.scene.regions.getName("検査の宝箱").behaviors.contents[0]; },
    get trap() { return canvas.scene.regions.contents.flatMap(r => r.behaviors.contents).find(b => b.type === "darsh-loot.trap"); },
    get loot() { return game.modules.get("darsh-loot").api; } };
  return api;
})();
