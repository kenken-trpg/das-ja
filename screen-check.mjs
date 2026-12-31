// Opens the DAS windows in a headless Chrome and reports clipped text, awkward wraps and leftover English.
// Usage: node screen-check.mjs [part of a window name]   (Foundry must be running the das-ja-check world)
import fs from 'node:fs';
import path from 'node:path';
import {launch,allowedNames} from './chrome.mjs';
const out='screen-report';
const filter=process.argv.slice(2).find(a=>a!=='--matrix') ?? '';
const sizes=process.argv.includes('--matrix')?[[1366,768,1],[1440,900,1],[1920,1080,1],[1920,1080,1.25],[2560,1440,1]]:[null];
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
  const results=[];
  let bad=0;
  const check=async({run,shot},[name,expression],size)=>{
    let found,error;
    try{ found=await run(expression); }catch(e){ error=e.message; }
    const row={size,name,error,found};
    results.push(row);
    if(error || found.length){
      bad++;
      row.image=size+'-'+results.length+'.png';
      await shot(path.join(out,row.image));
    }
    console.log(error?`× ${name}: 確認できません（${error}）`:found.length?`△ ${name}`:`○ ${name}`);
    for(const f of found ?? []) console.log(`    ${f.kind}　${f.text}${f.detail?`（${f.detail}）`:''}`);
  };
  const queue=sizes.flatMap(size=>jobs.map(job=>({size,job})));
  const writes=new Set();
  const work=async page=>{
    await page.run('dasCheck.readOnly();dasCheck.selfTest()');
    let current;
    while(queue.length){
      const {size,job}=queue.shift();
      if(size && current!==size){
        await page.run('dasCheck.closeAll()');
        await page.viewport(...size);
        current=size;
      }
      await check(page,job,size?size[0]+'x'+size[1]+'-'+size[2]*100+'%':'default');
    }
    await page.run('dasCheck.closeAll()');
    for(const w of await page.run('dasCheck.blocked')) writes.add(w);
  };
  // A tab takes about ten seconds to open: the first one starts without waiting for the others.
  const more=jobs.length>10?Array.from({length:tabs-1},()=>first.twin().then(work)):[];
  await Promise.all([work(first),...more]);
  if(writes.size) console.log('止めた書き込み:',[...writes].join('、'));
  results.sort((a,b)=>a.size.localeCompare(b.size)||a.name.localeCompare(b.name,'ja'));
  fs.writeFileSync(path.join(out,'summary.json'),JSON.stringify(results,null,2));
  const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  const rows=results.map(r=>`<tr><td>${r.size}<td>${esc(r.name)}<td>${r.image?
    '<a href="'+encodeURIComponent(r.image)+'">画像</a> '+esc(r.error||r.found.map(f=>[f.kind,f.text,f.detail].join(' ')).join(' / ')):'合格'}`).join('');
  fs.writeFileSync(path.join(out,'index.html'),`<!doctype html><html lang="ja"><meta charset="utf-8">
    <title>DAS 画面検査</title><style>body{font:16px/1.6 system-ui;margin:4vw;color:#183653}
    table{border-collapse:collapse}td,th{padding:8px 16px;text-align:left;border-bottom:1px solid #ccd}
    tr:has(a){background:#fff0da}th{background:#183653;color:white}</style>
    <h1>DAS 画面検査</h1><p>${results.length}件中 要確認 ${bad}件</p>
    <table><tr><th>画面サイズ<th>画面名<th>結果${rows}</table></html>`);
  console.log(`${results.length}画面中 ${bad}画面を確認してください${bad?`。画像は ${out}/`:''}`);
  return bad?1:0;
}

let code=1, chrome;
try{ chrome=await launch(); code=await main(chrome); }
catch(e){ console.error(e.message); }
await chrome?.close();
process.exit(code);
