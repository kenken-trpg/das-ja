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
i18n.lang='ja';
init();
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
  'DND5ECOMBAT.Retour.JetMort':'死亡セーヴ'
})) assert.equal(i18n.localize(key), expected, key);
console.log('Terminology regression checks passed');
