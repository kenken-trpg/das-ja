// Makes the pictures of MANUAL.md (docs/images/) and the video of the manual (das-ja-manual.mp4).
// Usage: node manual.mjs [pictures|video]   (Foundry must be running the das-ja-check world; the video needs ffmpeg)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {launch} from './chrome.mjs';
const images='docs/images', movie='das-ja-manual.mp4', only=process.argv[2] ?? '';
const manifest=JSON.parse(fs.readFileSync('module.json')).manifest;
const W=1500, H=726, STRIP=84;

/** Windows to photograph: code that opens one and returns its element, or the part of it to show. */
const windows={
  modules:`const a=new foundry.applications.sidebar.apps.ModuleManagement();await a.render({force:true});
    // Only this pack and DAS: what else is installed here is nobody's business.
    for(const li of a.element.querySelectorAll('[data-module-id]')) if(!/^(das-ja|darsh-.*|dnd5e-(combat|lumiere))$/.test(li.dataset.moduleId)) li.remove();
    a.element.querySelector('search').remove();a.setPosition({width:640,height:'auto'});return a.element`,
  language:`const a=game.settings.sheet;await a.render({force:true});a.changeTab('core',Object.keys(a.tabGroups)[0]);await wait(300);
    const s=a.element.querySelector('[name="core.language"]');s.scrollIntoView({block:'center'});
    for(const o of [...s.options]) if(o.value!=='ja') o.remove();
    return s.closest('.form-group')`,
  settings:`return await opened(()=>dasCheck.settings('dnd5e-combat',[]))`,
  shop:`return await opened(()=>dasCheck.run('店',[]))`,
  trap:`return await opened(()=>dasCheck.run('罠の設定',[]))`,
  homebrew:`return await opened(()=>dasCheck.run('Homebrew作成',[]))`
};
/** Scenes of play-check.mjs, with what the strip under the picture says, and the moment (0 to 1) of the still for MANUAL.md. */
const scenes=[
  ['機会攻撃','機会攻撃：敵が間合いから出ると、リアクションを使うか尋ねられます','reaction',.25],
  ['シールド','《シールド》：攻撃が命中したときに、使うかどうかを選べます'],
  ['小休憩','小休憩：回復する呪文スロットを選びます','rest',.78],
  ['取引','取引：渡すものを決め、2人が合意すると成立します','trade',.5]];

const temp=fs.mkdtempSync(path.join(os.tmpdir(),'das-manual-'));
const ffmpeg=args=>{
  const r=spawnSync('ffmpeg',['-v','error','-y',...args],{encoding:'utf8'});
  if(r.status!==0) throw new Error('ffmpegに失敗しました: '+(r.error?.message ?? r.stderr));
};

async function pictures(page){
  fs.mkdirSync(images,{recursive:true});
  await page.run('dasCheck.readOnly();ui.notifications.clear();0');
  for(const [name,code] of Object.entries(windows)){
    const clip=await page.run(`(async()=>{
      const wait=ms=>new Promise(r=>setTimeout(r,ms));
      const opened=async open=>{ await open(); await wait(300);
        const a=[...foundry.applications.instances.values()].filter(a=>a.hasFrame&&a.rendered).at(-1);
        a.element.querySelector('nav [data-tab], button[data-tab]')?.click(); await wait(600); return a.element; };
      await dasCheck.closeAll();
      const e=await (async()=>{${code}})(); await wait(700); ui.notifications.clear(); document.activeElement?.blur(); await wait(400);
      const r=e.getBoundingClientRect(); return {x:Math.max(0,r.x),y:Math.max(0,r.y),width:Math.min(r.width,innerWidth-r.x),height:Math.min(r.height,innerHeight-r.y)};
    })()`);
    await page.shot(path.join(images,name+'.png'),clip);
  }
  await page.run('dasCheck.closeAll()');
}

/** A card or a strip of the video, drawn by the page itself. */
async function draw(page,file,html,height){
  await page.run(`(async()=>{document.querySelector('#das-card')?.remove();const d=document.createElement('div');d.id='das-card';
    d.style.cssText='position:fixed;left:0;top:0;width:${W}px;height:${height}px;z-index:2147483647;background:#14161c;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:22px;font:30px/1.5 "Hiragino Sans",sans-serif;text-align:center';
    d.innerHTML=${JSON.stringify(html)};document.body.append(d);await Promise.all([...d.querySelectorAll('img')].map(i=>i.decode()));await new Promise(r=>setTimeout(r,150));})()`);
  await page.shot(file,{x:0,y:0,width:W,height});
  await page.run(`document.querySelector('#das-card').remove()`);
}
const picture=name=>`<img style="max-width:1400px;max-height:560px;border:1px solid #555" src="data:image/png;base64,${fs.readFileSync(path.join(images,name+'.png')).toString('base64')}">`;
const title=t=>`<div style="font-size:46px;font-weight:700">${t}</div>`;
const cards=()=>[
  [4,title('DAS 日本語化の使い方')+'<div>Darshyne’s Automation Suiteを日本語で表示する、非公式の言語パックです</div>'],
  [8,title('1. 導入する')+`<div>Foundryの起動画面でモジュールの一覧を開き、「モジュールを入手」（Install Module）を押します<br>下の「URLを指定」（Manifest URL）に次を貼り付けて導入します</div>
    <div style="font:26px monospace;background:#2a2e38;padding:14px 22px;border-radius:8px">${manifest}</div><div style="font-size:24px;color:#bbb">DAS本体は別に導入してください</div>`],
  [6,title('2. 表示言語を日本語にする')+picture('language')],
  [6,title('3. ワールドで有効にする')+picture('modules')],
  [6,title('DASの設定が日本語になります')+picture('settings')]];
const last=[6,title('困ったときは')+'<div>使い方と注意点は README と MANUAL にあります<br>誤訳や表示の崩れは GitHub の Issues へお願いします</div><div style="font:26px monospace">github.com/kenken-trpg/das-ja</div>'];

async function video(page){
  for(const [i,[,html]] of [...cards(),last].entries()) await draw(page,path.join(temp,`card${i}.png`),html,H+STRIP);
  for(const [i,[,text]] of scenes.entries()) await draw(page,path.join(temp,`strip${i}.png`),`<div style="font-size:32px">${text}</div>`,STRIP);
}

function film(){
  const dir=path.join(temp,'film');
  const r=spawnSync(process.execPath,['play-check.mjs',scenes.map(s=>s[0]).join(',')],{stdio:'inherit',env:{...process.env,DAS_FILM:dir}});
  if(r.status!==0) throw new Error('場面の撮影に失敗しました');
  const cuts=JSON.parse(fs.readFileSync(path.join(dir,'cuts.json')));
  const frames=fs.readdirSync(path.join(dir,'player')).map(f=>parseInt(f)).sort((a,b)=>a-b);
  const parts=[], code=['-r','30','-c:v','libx264','-crf','23','-preset','medium','-pix_fmt','yuv420p','-color_range','tv'];
  const same='scale=out_range=tv:out_color_matrix=bt709,format=yuv420p,setsar=1';   // the parts are joined as they are: they must be alike
  const card=([seconds],i)=>{ const f=path.join(temp,`card${i}.mp4`); ffmpeg(['-loop','1','-t',String(seconds),'-i',path.join(temp,`card${i}.png`),'-vf',same,...code,f]); parts.push(f); };
  cards().forEach(card);
  scenes.forEach(([name,,still,at],i)=>{
    const {from,to}=cuts.find(c=>c.name.includes(name));
    const mine=frames.filter(t=>t>=from && t<=to), list=path.join(temp,`list${i}.txt`), f=path.join(temp,`scene${i}.mp4`);
    if(!mine.length) throw new Error(`「${name}」の映像がありません`);
    if(still) ffmpeg(['-i',path.join(dir,'player',mine.findLast(t=>t<=from+(to-from)*at)+'.jpg'),'-vf','scale=1200:-2','-q:v','3',path.join(images,still+'.jpg')]);
    const line=(t,s)=>`file '${path.join(dir,'player',t+'.jpg')}'\nduration ${s}\n`;
    fs.writeFileSync(list,mine.map((t,j)=>line(t,((mine[j+1] ?? to+1500)-t)/1000)).join('')+line(mine.at(-1),0.04));
    ffmpeg(['-f','concat','-safe','0','-i',list,'-loop','1','-i',path.join(temp,`strip${i}.png`),
      '-filter_complex',`[0]fps=30,scale=${W}:${H},setsar=1[a];[1]setsar=1[b];[a][b]vstack=shortest=1,${same}`,...code,f]);
    parts.push(f);
  });
  card(last,cards().length);
  fs.writeFileSync(path.join(temp,'all.txt'),parts.map(p=>`file '${p}'`).join('\n'));
  ffmpeg(['-f','concat','-safe','0','-i',path.join(temp,'all.txt'),'-c','copy','-movflags','+faststart',movie]);
}

let code=1, chrome;
try{
  chrome=await launch();
  const page=await chrome.join('Gamemaster');
  if(only!=='video') await pictures(page);
  if(only!=='pictures'){
    await video(page);
    await chrome.close(); chrome=null;   // play-check.mjs needs the same user
    film();
    console.log(movie+' を作りました');
  }
  code=0;
}catch(e){ console.error(e.message); }
await chrome?.close();
fs.rmSync(temp,{recursive:true,force:true});
process.exit(code);
