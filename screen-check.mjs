// Opens the DAS windows in a headless Chrome and reports clipped text, awkward wraps and leftover English.
// Usage: node screen-check.mjs [part of a window name]   (Foundry must be running the das-ja-check world)
import fs from 'node:fs';
import path from 'node:path';
import {launch,allowedNames} from './chrome.mjs';
const out='screen-report';
const filter=process.argv[2] ?? '';
const tabs=2;   // windows are checked in this many tabs at once

async function main(chrome){
  const first=await chrome.join('Gamemaster'), {run}=first;

  const allowed=await allowedNames(run);
  const modules=await run(`['dnd5e-combat','darsh-dnd-ui','darsh-animations','darsh-loot','darsh-homebrew','dnd5e-lumiere'].filter(m=>game.modules.get(m)?.active)`);
  const jobs=[...modules.map(m=>['設定 '+m,`dasCheck.settings(${JSON.stringify(m)},${allowed})`]),
    ...(await run('dasCheck.names()')).map(n=>[n,`dasCheck.run(${JSON.stringify(n)},${allowed})`])].filter(([n])=>n.includes(filter));
  if(!jobs.length) throw new Error('名前に一致する画面がありません');
  fs.rmSync(out,{recursive:true,force:true});
  fs.mkdirSync(out);
  let bad=0;
  const check=async({run,shot},[name,expression])=>{
    let found,error;
    try{ found=await run(expression); }catch(e){ error=e.message; }
    if(error || found.length){
      bad++;
      await shot(path.join(out,name+'.png'));
    }
    console.log(error?`× ${name}: 確認できません（${error}）`:found.length?`△ ${name}`:`○ ${name}`);
    for(const f of found ?? []) console.log(`    ${f.kind}　${f.text}${f.detail?`（${f.detail}）`:''}`);
  };
  const queue=[...jobs];
  const writes=new Set();
  const work=async page=>{
    await page.run('dasCheck.readOnly();dasCheck.selfTest()');
    while(queue.length) await check(page,queue.shift());
    await page.run('dasCheck.closeAll()');
    for(const w of await page.run('dasCheck.blocked')) writes.add(w);
  };
  // A tab takes about ten seconds to open: the first one starts without waiting for the others.
  const more=jobs.length>10?Array.from({length:tabs-1},()=>first.twin().then(work)):[];
  await Promise.all([work(first),...more]);
  if(writes.size) console.log('止めた書き込み:',[...writes].join('、'));
  console.log(`${jobs.length}画面中 ${bad}画面を確認してください${bad?`。画像は ${out}/`:''}`);
  return bad?1:0;
}

let code=1, chrome;
try{ chrome=await launch(); code=await main(chrome); }
catch(e){ console.error(e.message); }
await chrome?.close();
process.exit(code);
