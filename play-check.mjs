// Plays short scenes as GM and player in two headless sessions and checks what both screens say.
// Usage: node play-check.mjs [parts of scenario names, comma-separated]   (Foundry must be running the das-ja-check world)
// With DAS_FILM=folder, both screens are also filmed there, at a pace one can follow (for the manual).
import fs from 'node:fs';
import path from 'node:path';
import {scenarios,previewScenarios} from './play-scenes.mjs';
import {launch,allowedNames,sleep} from './chrome.mjs';
const out='play-report', keep='play-restore.json';
const filter=process.argv.slice(2).find(a=>a!=='--resume') ?? '', film=process.env.DAS_FILM;
let stop=false;
process.on('SIGINT',()=>{ if(!stop) console.error('中断します。ワールドを元に戻しています…'); stop=true; });

async function main(chrome){
  const available={...scenarios,...process.env.DAS_TRANSLATION_PREVIEW && previewScenarios};
  const names=Object.keys(available).filter(n=>filter.split(',').some(f=>film?n===f:n.includes(f)));   // the manual films whole names
  if(!names.length) throw new Error('名前に一致する場面がありません');
  const [gmPage,plPage]=await Promise.all(['Gamemaster','確認プレイヤー'].map(chrome.join));
  const others=await gmPage.run(`game.users.filter(u=>u.active&&!['Gamemaster','確認プレイヤー'].includes(u.name)).map(u=>u.name)`);
  if(others.length) throw new Error(`${others.join('、')} がログイン中です。ワールドを書き換えるので、全員が抜けてから実行してください`);
  if(await gmPage.run('!!game.combat')) throw new Error('戦闘中です');
  const paused=await gmPage.run('game.paused');
  if(paused && !process.argv.includes('--resume')) throw new Error('一時停止中です');
  const pause=async value=>{
    await gmPage.run(`game.togglePause(${value},{broadcast:true})`);
    for(const page of [gmPage,plPage]) await page.until(`game.paused===${value}`,'一時停止状態の同期に失敗しました',8);
  };
  try{
    if(paused) await pause(false);
    return await exercise(names,gmPage,plPage,available);
  }finally{
    if(paused){ await pause(true); console.log('一時停止に戻しました'); }
  }
}

async function exercise(names,gmPage,plPage,available){
  const code=fs.readFileSync(new URL('play-page.js',import.meta.url),'utf8');
  const on=page=>js=>page.run(`(async()=>{const P=dasPlay;${js}})()`);
  const gm=on(gmPage), pl=on(plPage);
  for(const page of [gmPage,plPage]){ await page.run(code+';0'); await page.run('dasCheck.selfTest()'); }

  // A run that was cut short left its notes: tidy up after it first.
  if(fs.existsSync(keep)){
    console.log('前回の検査が途中で終わっています。先にワールドを元に戻します');
    const old=JSON.parse(fs.readFileSync(keep));
    await gm(`await P.remove(${JSON.stringify(old.created)});await P.restoreSettings(${JSON.stringify(old.gm)});await game.time.advance(${old.time}-game.time.worldTime)`);
    await pl(`await P.restoreSettings(${JSON.stringify(old.pl)})`);
    fs.rmSync(keep);
  }
  const saved={created:[],gm:await gm('return P.settings()'),pl:await pl('return P.settings()'),time:await gm('return game.time.worldTime')};
  const save=async()=>{ saved.created=await gm('return P.created'); fs.writeFileSync(keep,JSON.stringify(saved)); };
  const before=await gm('P.track();return P.state()');
  const home=await gm('return canvas.scene?.id');
  fs.writeFileSync(keep,JSON.stringify(saved));
  fs.rmSync(out,{recursive:true,force:true});
  fs.mkdirSync(out);
  let bad=0, done=0;
  // What the run creates is noted as it goes, for the next run to tidy up should this one be killed.
  const noting=setInterval(()=>save().catch(()=>{}),500);
  try{
    const allowed=await allowedNames(gmPage.run);
    const stage=await gm(`return P.build(game.users.getName('確認プレイヤー').id)`);
    await save();
    for(const page of [gm,pl]) await page(`await P.view('${stage.scene}');P.start(${allowed})`);
    await gm(`for(const [k,v] of [['searchDuration',1],['disarmDuration',1],['searchCooldown',0],['pickpocket','on']])
      { const s=game.settings.settings.get('darsh-loot.'+k); if(s && !(s.choices && !(v in s.choices))) await game.settings.set('darsh-loot',k,v); }
      await P.loot.createTrap({point:{x:950,y:550},scene:canvas.scene,actor:'${stage.trap}',area:'cell',name:'検査の罠'});
      await P.until(()=>P.trap,'検査用の罠を置けません')`);
    const help={gm,pl,
      trap:values=>gm(`await P.trap.update(${JSON.stringify(Object.fromEntries(Object.entries({rearm:'gm',disarmed:false,...values}).map(([k,v])=>['system.'+k,v])))})`),
      hp:(who,n)=>gm(`const a=P.${who}.actor;for(const s of ['dead','stable'])if(a.statuses.has(s))await a.toggleStatusEffect(s,{active:false});
        await a.update({'system.attributes.hp.value':10,'system.attributes.death':{success:0,failure:0}});await a.update({'system.attributes.hp.value':${n}});await P.wait(400)`),
      strike:()=>gm(`canvas.tokens.setTargets([P.hero.id]);P.enemy.actor.items.find(i=>i.type==='weapon').use({},{configure:false})`),
      // The dnd5e setting and Foundry's permissions of the player's role, both restored at the end.
      summoning:on=>gm(`await game.settings.set('dnd5e','allowSummoning',${on});
        const p=foundry.utils.deepClone(game.settings.get('core','permissions')), role=game.users.getName('確認プレイヤー').role;
        for(const k of ['TOKEN_CREATE','ACTOR_CREATE']) p[k]=(p[k]??[]).filter(r=>r!==role).concat(${on}?[role]:[]);
        await game.settings.set('core','permissions',p);await P.wait(300)`)};
    for(const page of [gm,pl]) await page('await P.selfTest()');
    if(film){
      await gmPage.film(path.join(film,'gm'));
      await plPage.film(path.join(film,'player'));
      for(const page of [gm,pl]) await page('P.pace(2500)');
    }
    const cuts=[];
    for(const name of names){
      if(stop) break;
      const from=Date.now();
      let error;
      try{
        await gm('await P.reset();await P.next()');
        await pl('await P.next();P.hero.object.control()');
        await available[name](help);
      }catch(e){ error=e.message; }
      await sleep(400);
      const found=[['GM',gm],['プレイヤー',pl]];
      const list=[];
      for(const [who,page] of found) for(const f of await page('return P.result()')) list.push({...f,who});
      done++;
      if(film){ cuts.push({name,from,to:Date.now()}); fs.writeFileSync(path.join(film,'cuts.json'),JSON.stringify(cuts)); }
      if(error || list.length){
        bad++;
        await gmPage.shot(path.join(out,name+' GM.png'));
        await plPage.shot(path.join(out,name+' プレイヤー.png'));
        const logs=await Promise.all([gm,pl].map(p=>p('return P.log.map(l=>l.kind+"："+l.text.replace(/\\s+/g," ").slice(0,400)).concat("-- コンソール",P.trace).join("\\n")')));
        fs.writeFileSync(path.join(out,name+'.txt'),`# GM\n${logs[0]}\n\n# プレイヤー\n${logs[1]}\n`);
      }
      const took=`（${((Date.now()-from)/1000).toFixed(1)}秒）`;
      console.log((error?`× ${name}: ${error}`:list.length?`△ ${name}`:`○ ${name}`)+took);
      for(const f of list) console.log(`    ${f.kind}　${f.text}（${[f.who,f.detail].filter(Boolean).join('、')}）`);
      await save();
    }
  } finally {
    clearInterval(noting);
    await sleep(100);
    await save();
    await pl(`await P.next();if(${JSON.stringify(home)})await game.scenes.get(${JSON.stringify(home)})?.view();await P.restoreSettings(${JSON.stringify(saved.pl)})`).catch(e=>console.error(e.message));
    await gm(`await P.next();if(${JSON.stringify(home)})await P.view(${JSON.stringify(home)});await P.remove(P.created);
      await P.restoreSettings(${JSON.stringify(saved.gm)});await game.time.advance(${saved.time}-game.time.worldTime);await P.wait(500);await P.remove(P.created)`);
    const after=await gm('return P.state()'), now=await gm('return P.settings()');
    const diff=(a,b)=>[...new Set([...Object.keys(a),...Object.keys(b)])].filter(k=>a[k]!==b[k]);
    const left=[...diff(before,after),...diff(saved.gm,now).map(k=>'設定 '+k)];
    if(left.length){ bad++; console.log('× 元に戻っていないもの:\n    '+left.join('\n    ')); }
    else { fs.rmSync(keep); console.log('ワールドは検査前の状態に戻りました'); }
  }
  console.log(`${done}場面中 ${bad}件を確認してください${bad?`。画像と記録は ${out}/`:''}`);
  return bad||stop?1:0;
}

let code=1, chrome;
try{ chrome=await launch(); code=await main(chrome); }
catch(e){ console.error(e.message); }
await chrome?.close();
process.exit(code);
