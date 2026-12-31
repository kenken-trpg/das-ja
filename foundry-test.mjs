// Read the user's installed Foundry code locally, without packaging it.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const read = p => fs.readFileSync(p,'utf8');
const root = process.env.FOUNDRY_APP || '/Applications/Foundry Virtual Tabletop.app/Contents/Resources/app';
const code = read(root+'/public/scripts/foundry.mjs');
const context = vm.createContext({CONFIG:{debug:{i18n:false}}});
for (const declaration of ['function isPlainObject','function getProperty','function setProperty','function expandObject','class Localization']) {
  const start=code.indexOf('\n'+declaration+ (declaration.startsWith('class')?' {':'('));
  assert(start>=0,declaration);
  vm.runInContext(code.slice(start,code.indexOf('\n}',start)+2),context);
}
context.json=read(JSON.parse(read('module.json')).languages.find(l=>l.lang==='ja').path);
const i18n=vm.runInContext(`
  const plainObjectPrototype=Object.prototype;
  const SKIPPED_PROPERTIES=new Set(["__proto__","constructor","prototype"]);
  const foundry={utils:{getProperty}};
  const instance=new Localization('ja.das-ja');
  instance.translations=expandObject(JSON.parse(json));
  instance;`,context);
const game={i18n,modules:new Map()};
let init;
const styles=[];
context.document={createElement:()=>({}),head:{append:e=>styles.push(e)}};
context.game=game;
context.Hooks={on(event,fn){assert.equal(event,'i18nInit');init=fn;}};
vm.runInContext(read('compat.mjs'),context);
const trap='DLO.TrapExport.Kind.prototype';
init();
assert.equal(i18n.localize(trap),trap);
game.modules.set('darsh-loot',{active:true});
i18n.lang='en';
init();
assert.equal(i18n.localize(trap),trap);
assert.equal(styles.length,0);
i18n.lang='ja';
// Homebrew's description comes from its module.json; a rewritten one must stay untouched.
const homebrew={description:JSON.parse(read('upstream/darsh-homebrew/module/module.json')).description};
game.modules.delete('darsh-loot');
game.modules.set('darsh-homebrew',homebrew);
init();
assert.match(homebrew.description,/ベータ版/);
homebrew.description='rewritten';
init();
assert.equal(homebrew.description,'rewritten');
assert.equal(styles.length,0);
game.modules.set('darsh-loot',{active:true});
init();
// Temporary contrast fix for the XP window: drop it, and this check, once upstream no longer needs it.
assert.equal(styles.length,1);
assert.match(styles[0].textContent,/\.dlo-rw-section h3.*color: #fff/);
let n=0;
function test(obj,prefix=''){
  for(const [k,v] of Object.entries(obj)){
    const key=prefix+k;
    if(typeof v==='object'){ test(v,key+'.'); continue; }
    assert.equal(i18n.localize(key),v,key);
    const data={};
    const expected=v.replace(/{([^}]+)}/g,(_,name)=>data[name]='検証'+name);
    assert.equal(i18n.localize(key,data),expected,key);
    n++;
  }
}
test(JSON.parse(context.json));
console.log('Foundry',JSON.parse(read(root+'/package.json')).version,n,'lookups and substitutions passed');
// The same English word can be a UI operation or a rules term.
for (const [key, expected] of Object.entries({
  'DDU.Layout.Save':'保存',
  'DHB.Creature.Sauvegarde':'セーヴ',
  'DND5ECOMBAT.SauvegardeRatee':'セーヴ失敗（{n}）',
  'DND5ECOMBAT.Munitions.Tirer':'射撃',
  'DND5ECOMBAT.Reglages.Groupe.fire':'火',
  'DLO.Steal.Difficulty.medium':'普通',
  'DLO.TrapEditor.MinSize.med':'中型',
  'DDU.Frieze.CR':'脅威度{cr}',
  'DDU.Budget.Bonus':'ボーナスアクション',
  'DND5ECOMBAT.Retour.JetMort':'死亡セーヴ',
  'DLO.TrapDelete.Type.RegionBehavior':'動作',
  'DDU.Frieze.Menu.ClearInitiative':'イニシアチブを消去',
  'DDU.WeaponSets.Off':'逆の手',
  'DND5ECOMBAT.Mort.DejaLance':'{name}はこのターンの死亡セーヴをすでにロールしています。'
})) assert.equal(i18n.localize(key), expected, key);
// Mistranslations that glossary.json and terms.json must keep out of the output.
const all=Object.entries(i18nStrings(JSON.parse(context.json)));
function i18nStrings(obj,prefix='',out={}){
  for(const [k,v] of Object.entries(obj)) typeof v==='object' ? i18nStrings(v,prefix+k+'.',out) : out[prefix+k]=v;
  return out;
}
for(const bad of [/俳優/,/生き物/,/トラップ/,/ターゲット/,/スプライトスロット/,/コンピendium/,/自動化化/,/マスタリー度/])
  assert.deepEqual(all.filter(([,v])=>bad.test(v)).map(([k])=>k),[],String(bad));
console.log('Terminology regression checks passed');
