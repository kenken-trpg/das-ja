// Headless Chrome on the das-ja-check world, shared by screen-check.mjs and play-check.mjs.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
const url=process.env.FOUNDRY_URL || 'http://localhost:30000';
const chrome=process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const world='das-ja-check';
const previewBytes=process.env.DAS_TRANSLATION_PREVIEW ? fs.readFileSync(process.env.DAS_TRANSLATION_PREVIEW) : null;
export const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const local=f=>new URL(f,import.meta.url);

/** Starts Chrome. `join(user)` logs a user in, each in a session of its own; `twin()` of that page opens the
    same user's world in one more tab; `close()` ends it all. */
export async function launch(){
  const profile=fs.mkdtempSync(path.join(os.tmpdir(),'das-check-'));
  const child=spawn(chrome,['--headless=new','--remote-debugging-port=0','--user-data-dir='+profile,'--no-first-run',
    '--window-size=1500,900','--mute-audio','--disable-renderer-backgrounding','--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows','about:blank'],{stdio:'ignore'});
  // A Mac left alone would go to sleep midway, and the run with it.
  if(process.platform==='darwin') spawn('caffeinate',['-i','-w',String(child.pid)],{stdio:'ignore'}).on('error',()=>{});
  const gone=new Promise(r=>{child.once('exit',r);child.once('error',r);});
  const close=async()=>{
    child.kill();
    await gone;
    fs.rmSync(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200});
  };
  try{
    const file=path.join(profile,'DevToolsActivePort');
    let port,id;
    for(let i=0;i<100 && !id;i++){
      await sleep(100);
      if(fs.existsSync(file)) [port,id]=fs.readFileSync(file,'utf8').split('\n');
    }
    if(!id) throw new Error('Chromeを起動できません。場所が違うときは環境変数 CHROME で指定してください');
    const socket=new WebSocket(`ws://127.0.0.1:${port}${id}`);
    await new Promise((ok,no)=>{socket.onopen=ok;socket.onerror=no;});
    return {join:joiner(socket),close};
  }catch(e){ await close(); throw e; }
}

function joiner(socket){
  let id=0;
  const pending=new Map(), films=new Map();
  const send=(method,params={},sessionId)=>new Promise((ok,no)=>{
    const n=++id;
    const timer=setTimeout(()=>{ if(pending.delete(n)) no(new Error(method+' が60秒以内に終わりません')); },60000);
    timer.unref();
    pending.set(n,{ok,no,timer});
    socket.send(JSON.stringify({id:n,method,params,sessionId}));
  });
  // The page gets das-ja from this folder, so changes can be checked before they are installed.
  const serveLocal=({requestId,request},session)=>{
    const file=local('.'+new URL(request.url).pathname.replace(/^.*\/modules\/das-ja/,''));
    const type=file.pathname.endsWith('.json')?'application/json':'text/javascript';
    send('Fetch.fulfillRequest',{requestId,responseCode:200,responseHeaders:[{name:'Content-Type',value:type}],
      body:(previewBytes && file.href===local('lang/ja.json').href ? previewBytes : fs.readFileSync(file)).toString('base64')},session).catch(()=>{});
  };
  socket.onmessage=({data})=>{
    const m=JSON.parse(data), p=pending.get(m.id);
    if(m.method==='Fetch.requestPaused') serveLocal(m.params,m.sessionId);
    if(m.method==='Page.screencastFrame') films.get(m.sessionId)?.(m.params);
    if(!p) return;
    pending.delete(m.id);
    clearTimeout(p.timer);
    m.error ? p.no(new Error(m.error.message)) : p.ok(m.result);
  };

  const open=async(browserContextId,at)=>{
    const {targetId}=await send('Target.createTarget',{url:'about:blank',browserContextId,newWindow:true,width:1500,height:813});
    const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});
    const page=(method,params)=>send(method,params,sessionId);
    const run=async expression=>{
      const r=await page('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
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
    await page('Page.enable');
    await page('Fetch.enable',{patterns:[{urlPattern:'*/modules/das-ja/*'}]});
    await page('Page.addScriptToEvaluateOnNewDocument',{source:`localStorage.setItem('core.language','"ja"')`});
    const {errorText}=await page('Page.navigate',{url:url+at});
    if(errorText) throw new Error(`${url} に接続できません（${errorText}）。Foundryとワールドを起動してください`);
    const ready=async()=>{
      await until(`location.pathname.endsWith('/game') && game.ready && canvas.ready`,'ワールドの読み込みが終わりません',120);
      await sleep(3000);
      if(await run('game.i18n.lang')!=='ja') throw new Error('表示言語が日本語ではありません');
      await run(fs.readFileSync(local('screen-page.js'),'utf8')+';0');
    };
    const shot=async(file,clip)=>fs.writeFileSync(file,Buffer.from((await page('Page.captureScreenshot',
      {format:'png',...clip&&{clip:{scale:1,...clip}}})).data,'base64'));
    // Every picture of the page as it changes, named after its time in milliseconds.
    const film=async dir=>{
      fs.mkdirSync(dir,{recursive:true});
      films.set(sessionId,({data,metadata,sessionId:frame})=>{
        fs.writeFileSync(path.join(dir,Math.round(metadata.timestamp*1000)+'.jpg'),Buffer.from(data,'base64'));
        page('Page.screencastFrameAck',{sessionId:frame}).catch(()=>{});
      });
      await page('Page.startScreencast',{format:'jpeg',quality:90});
    };
    const viewport=async(width,height,scale)=>{
      const w=Math.round(width/scale),h=Math.round(height/scale);
      await page('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:scale,mobile:false});
      await until(`innerWidth===${w} && innerHeight===${h}`,'画面サイズを変更できません');
      await sleep(300);
    };
    const twin=async()=>{ const other=await open(browserContextId,'/game'); await other.ready(); return other; };
    return {run,until,shot,film,viewport,twin,ready};
  };

  return async user=>{
    const {browserContextId}=await send('Target.createBrowserContext');
    const {run,until,shot,film,viewport,twin,ready}=await open(browserContextId,'/join');
    await until(`!!document.querySelector('select[name=userId]') && !!game.world`,'ログイン画面が開きません。Foundryとワールドを起動してください');
    const id=await run('game.world.id');
    if(id!==world) throw new Error(`起動中のワールドは ${id} です。${world} でだけ実行します`);
    const joined=await run(`(()=>{const s=document.querySelector('select[name=userId]');
      const o=[...s.options].find(o=>o.text===${JSON.stringify(user)});
      if(!o||o.disabled) return false;
      s.value=o.value; s.dispatchEvent(new Event('change',{bubbles:true}));
      document.querySelector('button[name=join]').click(); return true;})()`);
    if(!joined) throw new Error(`${user} で入れません。ほかの画面でログイン中なら閉じてください`);
    await ready();
    return {run,until,shot,film,viewport,twin};
  };
}

/** Names kept in English on purpose: whole translations without Japanese, screen-allowed.json, module names and versions. */
export async function allowedNames(run){
  const flat=o=>Object.values(o).flatMap(v=>typeof v==='object'?flat(v):[v]);
  const read=f=>JSON.parse(fs.readFileSync(local(f)));
  const versions=await run(`game.modules.filter(m=>m.active).map(m=>m.title+' '+m.version).concat('DAS · Core '+game.modules.get('dnd5e-combat')?.version)`);
  return JSON.stringify([...flat(read('allowed.json')),...read('screen-allowed.json'),...versions]);
}
