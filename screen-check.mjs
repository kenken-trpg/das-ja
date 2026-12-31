// Opens the DAS windows in a headless Chrome and reports clipped text, awkward wraps and leftover English.
// Usage: node screen-check.mjs [part of a window name]   (Foundry must be running the das-ja-check world)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
const url=process.env.FOUNDRY_URL || 'http://localhost:30000';
const chrome=process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const world='das-ja-check', user='Gamemaster', out='screen-report';
const filter=process.argv[2] ?? '';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'das-screen-'));
const child=spawn(chrome,['--headless=new','--remote-debugging-port=0','--user-data-dir='+profile,
  '--no-first-run','--window-size=1500,900','--mute-audio','about:blank'],{stdio:'ignore'});

async function connect(){
  const file=path.join(profile,'DevToolsActivePort');
  for(let i=0;i<100 && !fs.existsSync(file);i++) await sleep(100);
  const port=fs.readFileSync(file,'utf8').split('\n')[0];
  const page=(await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t=>t.type==='page');
  const socket=new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((ok,no)=>{socket.onopen=ok;socket.onerror=no;});
  let id=0;
  const pending=new Map();
  socket.onmessage=({data})=>{
    const m=JSON.parse(data), p=pending.get(m.id);
    if(m.method==='Fetch.requestPaused') serveLocal(m.params);
    if(!p) return;
    pending.delete(m.id);
    m.error ? p.no(new Error(m.error.message)) : p.ok(m.result);
  };
  // The page gets das-ja from this folder, so changes can be checked before they are installed.
  const serveLocal=({requestId,request})=>{
    const file=new URL('.'+new URL(request.url).pathname.replace(/^.*\/modules\/das-ja/,''),import.meta.url);
    const type=file.pathname.endsWith('.json')?'application/json':'text/javascript';
    send('Fetch.fulfillRequest',{requestId,responseCode:200,responseHeaders:[{name:'Content-Type',value:type}],
      body:fs.readFileSync(file).toString('base64')}).catch(()=>{});
  };
  const send=(method,params={})=>new Promise((ok,no)=>{
    pending.set(++id,{ok,no});
    socket.send(JSON.stringify({id,method,params}));
    const n=id;
    setTimeout(()=>{ if(pending.delete(n)) no(new Error(method+' が60秒以内に終わりません')); },60000).unref();
  });
  return send;
}

async function main(){
  const send=await connect();
  const run=async expression=>{
    const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
    if(r.exceptionDetails) throw new Error((r.exceptionDetails.exception?.description ?? r.exceptionDetails.text).split('\n')[0]);
    return r.result.value;
  };
  const until=async(expression,what,seconds=60)=>{
    for(let i=0;i<seconds*4;i++){
      if(await run(expression).catch(()=>false)) return;
      await sleep(250);
    }
    throw new Error(what);
  };
  await send('Page.enable');
  await send('Fetch.enable',{patterns:[{urlPattern:'*/modules/das-ja/*'}]});
  await send('Page.addScriptToEvaluateOnNewDocument',{source:`localStorage.setItem('core.language','"ja"')`});
  const {errorText}=await send('Page.navigate',{url:url+'/join'});
  if(errorText) throw new Error(`${url} に接続できません（${errorText}）。Foundryとワールドを起動してください`);
  await until(`!!document.querySelector('select[name=userId]') && !!game.world`,'ログイン画面が開きません。Foundryとワールドを起動してください');
  const id=await run('game.world.id');
  if(id!==world) throw new Error(`起動中のワールドは ${id} です。${world} でだけ実行します`);
  const ready=await run(`(()=>{const s=document.querySelector('select[name=userId]');
    const o=[...s.options].find(o=>o.text===${JSON.stringify(user)});
    if(!o||o.disabled) return false;
    s.value=o.value; s.dispatchEvent(new Event('change',{bubbles:true}));
    document.querySelector('button[name=join]').click(); return true;})()`);
  if(!ready) throw new Error(`${user} で入れません。ほかの画面でログイン中なら閉じてください`);
  await until(`location.pathname.endsWith('/game') && game.ready && canvas.ready`,'ワールドの読み込みが終わりません',120);
  await sleep(3000);
  if(await run('game.i18n.lang')!=='ja') throw new Error('表示言語が日本語ではありません');
  await run(fs.readFileSync(new URL('screen-page.js',import.meta.url),'utf8')+';0');
  await run('dasCheck.readOnly();dasCheck.selfTest()');

  // Names kept in English on purpose: whole translations without Japanese, plus screen-allowed.json.
  const flat=o=>Object.values(o).flatMap(v=>typeof v==='object'?flat(v):[v]);
  const read=f=>JSON.parse(fs.readFileSync(new URL(f,import.meta.url)));
  const versions=await run(`game.modules.filter(m=>m.active).map(m=>m.title+' '+m.version).concat('DAS · Core '+game.modules.get('dnd5e-combat')?.version)`);
  const allowed=JSON.stringify([...flat(read('allowed.json')),...read('screen-allowed.json'),...versions]);
  const modules=await run(`['dnd5e-combat','darsh-dnd-ui','darsh-animations','darsh-loot','darsh-homebrew','dnd5e-lumiere'].filter(m=>game.modules.get(m)?.active)`);
  const jobs=[...modules.map(m=>['設定 '+m,`dasCheck.settings(${JSON.stringify(m)},${allowed})`]),
    ...(await run('dasCheck.names()')).map(n=>[n,`dasCheck.run(${JSON.stringify(n)},${allowed})`])].filter(([n])=>n.includes(filter));
  if(!jobs.length) throw new Error('名前に一致する画面がありません');
  fs.rmSync(out,{recursive:true,force:true});
  fs.mkdirSync(out);
  let bad=0;
  for(const [name,expression] of jobs){
    let found,error;
    try{ found=await run(expression); }catch(e){ error=e.message; }
    if(error || found.length){
      bad++;
      const shot=await send('Page.captureScreenshot',{format:'png'});
      fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(shot.data,'base64'));
    }
    console.log(error?`× ${name}: 確認できません（${error}）`:found.length?`△ ${name}`:`○ ${name}`);
    for(const f of found ?? []) console.log(`    ${f.kind}　${f.text}${f.detail?`（${f.detail}）`:''}`);
  }
  await run('dasCheck.closeAll()');
  const writes=await run('[...new Set(dasCheck.blocked)]');
  if(writes.length) console.log('止めた書き込み:',writes.join('、'));
  console.log(`${jobs.length}画面中 ${bad}画面を確認してください${bad?`。画像は ${out}/`:''}`);
  return bad?1:0;
}

let code=1;
try{ code=await main(); }
catch(e){ console.error(e.message); }
const closed=new Promise(r=>child.once('exit',r));
child.kill();
await closed;
fs.rmSync(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200});
process.exit(code);
