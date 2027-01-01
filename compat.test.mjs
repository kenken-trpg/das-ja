// compat.mjs on its own, without Foundry: node --test compat.test.mjs
import fs from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';
const code=fs.readFileSync('compat.mjs','utf8');
const upstream=JSON.parse(fs.readFileSync('upstream/darsh-homebrew/module/module.json')).description;
const english=JSON.parse(fs.readFileSync('upstream/darsh-loot/module/lang/en.json'));

function start({lang='ja',modules={}}){
  const styles=[], hooks={}, translations={};
  const game={i18n:{lang,translations},modules:new Map(Object.entries(modules))};
  vm.runInNewContext(code,{game,Hooks:{on:(event,fn)=>{hooks[event]=fn;}},document:{getElementById:id=>styles.find(style=>style.id===id),createElement:()=>({}),head:{append:e=>styles.push(e)}}});
  assert.deepEqual(Object.keys(hooks),['i18nInit']);
  hooks.i18nInit();
  return {styles,translations,game,init:hooks.i18nInit};
}

test('日本語以外では何もしない',()=>{
  const homebrew={description:upstream};
  const {styles,translations}=start({lang:'en',modules:{'darsh-homebrew':homebrew,'darsh-loot':{active:true}}});
  assert.equal(homebrew.description,upstream);
  assert.equal(styles.length,0);
  assert.deepEqual(Object.keys(translations),[]);
});
test('DASがなくても失敗しない',()=>{
  const {styles,translations}=start({});
  assert.equal(styles.length,0);
  assert.deepEqual(Object.keys(translations),[]);
});
test('Loot & Tradeが無効なら補正しない',()=>{
  const {styles,translations}=start({modules:{'darsh-loot':{active:false}}});
  assert.equal(styles.length,0);
  assert.deepEqual(Object.keys(translations),[]);
});
test('Homebrewの紹介文は、原文が同じときだけ差し替え、タグを保つ',()=>{
  const same={description:upstream}, rewritten={description:'<b>New text</b>'};
  start({modules:{'darsh-homebrew':same}});
  start({modules:{'darsh-homebrew':rewritten}});
  assert.match(same.description,/ベータ版/);
  const tags=s=>s.match(/<[^>]*>/g);
  assert.deepEqual(tags(same.description),tags(upstream));
  assert.equal(rewritten.description,'<b>New text</b>');
});
test('罠の文言3件は、上流に残る prototype のキーと一致する',()=>{
  const {styles,translations}=start({modules:{'darsh-loot':{active:true}}});
  const keys=(o,p='')=>Object.entries(o).flatMap(([k,v])=>typeof v==='object'?keys(v,p+k+'.'):p+k);
  assert.deepEqual(Object.keys(translations).sort(),keys(english).filter(k=>/(^|\.)prototype(\.|$)/.test(k)).sort());
  assert.equal(styles.length,1);
  assert.match(styles[0].textContent,/^\.dlo-rewards \.dlo-rw-section h3/);
});

test('再初期化時は罠の訳を復元し、XPのスタイルを重複させない',()=>{
  const {styles,translations,init}=start({modules:{'darsh-loot':{active:true}}});
  delete translations['DLO.TrapExport.Kind.prototype'];
  init();
  assert.equal(translations['DLO.TrapExport.Kind.prototype'],'罠アクター');
  assert.equal(styles.length,1);
});
