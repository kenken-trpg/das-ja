// Makes the pictures of MANUAL.md (docs/images/) and the video of the manual (das-ja-manual.mp4).
// Usage: node manual.mjs [pictures|video|mix|narration] [--resume]   (--resume: lift the pause of the world while filming)
// Foundry must be running the das-ja-check world, and the video needs ffmpeg. The footage stays in .build/manual/:
// "mix" only puts it together again, with the voices of .build/voice/<name>.wav and the music of bgm.mjs.
// "narration" writes the spoken lines to .build/voice/narration.jsonl, for the text-to-speech (see DEVELOPMENT.md).
import fs from 'node:fs';
import path from 'node:path';
import {spawn,spawnSync} from 'node:child_process';
import {launch} from './chrome.mjs';
import {bgm} from './bgm.mjs';
const images='docs/images', movie='das-ja-manual.mp4', resume=process.argv.includes('--resume'), only=process.argv.slice(2).find(a=>a!=='--resume') ?? '';
const {manifest,version}=JSON.parse(fs.readFileSync('module.json'));
const W=1500, H=726, STRIP=84;

/** Windows to photograph: code that opens one and returns its element, or the part of it to show. */
const windows={
  modules:`const a=new foundry.applications.sidebar.apps.ModuleManagement();await a.render({force:true});
    // Only this pack and DAS: what else is installed here is nobody's business.
    for(const li of a.element.querySelectorAll('[data-module-id]')) if(!/^(das-ja|darsh-.*|dnd5e-(combat|lumiere))$/.test(li.dataset.moduleId)) li.remove();
    // The texts come from this folder (see chrome.mjs), whatever version is installed.
    const v=[...a.element.querySelectorAll('[data-module-id="das-ja"] *')].flatMap(e=>[...e.childNodes]).find(n=>n.nodeType===3&&n.data.includes(game.modules.get('das-ja').version));
    v.data=v.data.replace(game.modules.get('das-ja').version,'${version}');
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
/** Scenes of play-check.mjs, with what the strip under the picture says, the moment (0 to 1) of the still for MANUAL.md, the voice,
    and whose screen it is. */
const scenes=[
  ['戦闘：機会攻撃','機会攻撃：敵が間合いから出ると、リアクションを使うか尋ねられます','reaction',.25,'05-reaction','player'],
  ['戦闘：シールドの呪文','《シールド》：攻撃が命中したときに、使うかどうかを選べます','shield',.6,'06-shield','player'],
  ['戦闘：GMのダメージ適用確認','ダメージの確認：GMが確かめてから適用する設定にもできます','damage',.6,'06b-damage','gm'],
  ['休憩：小休憩とスロットの回復','小休憩：回復する呪文スロットを選びます','rest',.78,'07-rest','player'],
  ['取引','取引：渡すものを決め、2人が合意すると成立します','trade',.5,'08-trade','player']];
/** What the voice says. English words are in kana: the text-to-speech does not read them the way they are meant. */
const lines={
  '00-title':'ダス日本語化の使い方です。ファウンドリーで、ディーアンドディーの戦闘や取引を自動化するモジュール、ダスを、日本語で表示します。',
  '01-install':'まず、導入します。ファウンドリーの起動画面で、モジュールを入手、を押し、ユーアールエルを指定、の欄に、画面のアドレスを貼り付けます。ダス本体は、別に導入してください。',
  '02-language':'次に、ゲーム設定で、表示言語を日本語にします。プレイヤーも、それぞれ設定してください。',
  '03-modules':'ワールドのモジュール管理で、日本語化と、使いたいダスのモジュールを有効にします。',
  '04-settings':'これで、ダスの設定画面が日本語になります。',
  '05-reaction':'戦闘中の確認も日本語です。敵が間合いから出ると、機会攻撃をするか尋ねられます。',
  '06-shield':'攻撃が命中したときは、シールドの呪文で防ぐかどうかを選べます。',
  '06b-damage':'ダメージは、ゲームマスターが確認してから適用する設定にもできます。',
  '07-rest':'小休憩では、回復する呪文スロットを選びます。',
  '08-trade':'取引では、渡すものを決めて、二人が合意すると成立します。',
  '09-end':'誤訳や表示の崩れを見つけたら、ギットハブで教えてください。ご覧いただき、ありがとうございました。'};

const temp='.build/manual', voices='.build/voice';
const ffmpeg=args=>{
  const r=spawnSync('ffmpeg',['-v','error','-y',...args],{encoding:'utf8'});
  if(r.status!==0) throw new Error('ffmpegに失敗しました: '+(r.error?.message ?? r.stderr));
};
/** The same, `count` at a time: one encoder does not keep the processor busy. */
async function encode(jobs,count=3){
  const queue=[...jobs];
  await Promise.all(Array.from({length:count},async()=>{
    for(let args;args=queue.shift();) await new Promise((ok,no)=>{
      let said='';
      const child=spawn('ffmpeg',['-v','error','-y',...args],{stdio:['ignore','ignore','pipe']});
      child.stderr.on('data',d=>said+=d);
      child.once('error',no);
      child.once('close',code=>code===0?ok():no(new Error('ffmpegに失敗しました: '+said)));
    });
  }));
}

async function pictures(page){
  fs.mkdirSync(images,{recursive:true});
  await page.run('dasCheck.readOnly();ui.notifications.clear();document.querySelector("#pause")?.remove();0');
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
  ['00-title',4,title('DAS 日本語化の使い方')+'<div>Darshyne’s Automation Suiteを日本語で表示する、非公式の言語パックです</div>'],
  ['01-install',8,title('1. 導入する')+`<div>Foundryの起動画面でモジュールの一覧を開き、「モジュールを入手」（Install Module）を押します<br>下の「URLを指定」（Manifest URL）に次を貼り付けて導入します</div>
    <div style="font:26px monospace;background:#2a2e38;padding:14px 22px;border-radius:8px">${manifest}</div><div style="font-size:24px;color:#bbb">DAS本体は別に導入してください</div>`],
  ['02-language',6,title('2. 表示言語を日本語にする')+picture('language')],
  ['03-modules',6,title('3. ワールドで有効にする')+picture('modules')],
  ['04-settings',6,title('DASの設定が日本語になります')+picture('settings')]];
const chapterTitles={
  '00-title':'はじめに',
  '01-install':'導入する',
  '02-language':'表示言語を日本語にする',
  '03-modules':'ワールドで有効にする',
  '04-settings':'DASの設定',
  '05-reaction':'機会攻撃',
  '06-shield':'《シールド》',
  '06b-damage':'GMによるダメージの確認',
  '07-rest':'小休憩とスロットの回復',
  '08-trade':'取引',
  '09-end':'困ったときは'
};
const last=['09-end',6,title('困ったときは')+'<div>使い方と注意点は README と MANUAL にあります<br>誤訳や表示の崩れは GitHub の Issues へお願いします</div><div style="font:26px monospace">github.com/kenken-trpg/das-ja</div>'];

async function video(page){
  for(const [i,[,,html]] of [...cards(),last].entries()) await draw(page,path.join(temp,`card${i}.png`),html,H+STRIP);
  for(const [i,[,text]] of scenes.entries()) await draw(page,path.join(temp,`strip${i}.png`),`<div style="font-size:32px">${text}</div>`,STRIP);
}

function film(){
  const dir=path.join(temp,'film');
  fs.rmSync(dir,{recursive:true,force:true});
  const r=spawnSync(process.execPath,['play-check.mjs',scenes.map(s=>s[0]).join(','),...resume?['--resume']:[]],{stdio:'inherit',env:{...process.env,DAS_FILM:dir}});
  if(r.status!==0) throw new Error('場面の撮影に失敗しました');
}

const lengthOf=file=>{
  const r=spawnSync('ffprobe',['-v','error','-show_entries','format=duration','-of','csv=p=0',file],{encoding:'utf8'});
  if(r.status!==0) throw new Error(file+' の長さを調べられません');
  return parseFloat(r.stdout);
};

/** Puts cards, scenes, voices and music together. A part lasts as long as its picture needs, or its voice if that is longer. */
async function mix(){
  const missing=Object.keys(lines).filter(n=>!fs.existsSync(path.join(voices,n+'.wav')));
  if(missing.length) throw new Error(`${voices}/ に声がありません: ${missing.join('、')}`);
  const LEAD=0.4, REST=0.7;   // silence before and after each voice
  const dir=path.join(temp,'film'), cuts=JSON.parse(fs.readFileSync(path.join(dir,'cuts.json')));
  const same='scale=out_range=tv:out_color_matrix=bt709,format=yuv420p,setsar=1';   // the parts are joined as they are: they must be alike
  const code=['-an','-r','30','-c:v','libx264','-crf','23','-preset','medium','-pix_fmt','yuv420p','-color_range','tv'];
  const parts=[], jobs=[];
  const part=(voice,least,make)=>{
    const duration=lengthOf(path.join(voices,voice+'.wav'));
    const seconds=Math.ceil(Math.max(least,LEAD+duration+REST)*30)/30;
    const file=path.join(temp,voice+'.mp4');
    jobs.push(make(seconds,file));
    parts.push({voice,seconds,file,duration});
  };
  const card=([voice,least],i)=>part(voice,least,(seconds,file)=>
    ['-loop','1','-framerate','30','-t',String(seconds),'-i',path.join(temp,`card${i}.png`),'-vf',same,...code,file]);
  cards().forEach(card);
  const framesByUser=new Map([...new Set(scenes.map(scene=>scene[5]))].map(who=>[
    who,fs.readdirSync(path.join(dir,who)).map(f=>parseInt(f)).sort((a,b)=>a-b)
  ]));
  scenes.forEach(([name,,still,at,voice,who],i)=>{
    const {from,to}=cuts.find(c=>c.name===name) ?? (()=>{ throw new Error(`「${name}」が撮影されていません`); })();
    const mine=framesByUser.get(who).filter(t=>t>=from && t<=to);
    if(!mine.length) throw new Error(`「${name}」の映像がありません`);
    if(still) ffmpeg(['-i',path.join(dir,who,(mine.findLast(t=>t<=from+(to-from)*at) ?? mine[0])+'.jpg'),'-vf','scale=1200:-2','-q:v','3',path.join(images,still+'.jpg')]);
    part(voice,(to-mine[0])/1000+1,(seconds,file)=>{
      const line=(t,s)=>`file '${path.resolve(dir,who,t+'.jpg')}'\nduration ${s}\n`, end=mine[0]+seconds*1000;
      const list=path.join(temp,`list${i}.txt`);
      fs.writeFileSync(list,mine.map((t,j)=>line(t,((mine[j+1] ?? end)-t)/1000)).join('')+line(mine.at(-1),0.04));
      return ['-f','concat','-safe','0','-i',list,'-loop','1','-framerate','30','-i',path.join(temp,`strip${i}.png`),
        '-filter_complex',`[0]fps=30,scale=${W}:${H},setsar=1,tpad=stop_mode=clone:stop_duration=2[a];[1]setsar=1[b];[a][b]vstack,${same}`,'-t',String(seconds),...code,file];
    });
  });
  card(last,cards().length);
  await encode(jobs);
  fs.writeFileSync(path.join(temp,'all.txt'),parts.map(p=>`file '${path.resolve(p.file)}'`).join('\n'));
  const music=path.join(temp,'bgm.wav');
  bgm(music);
  // The voices one after the other; the music under them steps back while they speak.
  const total=parts.reduce((sum,p)=>sum+p.seconds,0), n=parts.length;
  const subtitles=path.join(temp,'narration.srt');
  const timestamp=seconds=>new Date(Math.round(seconds*1000)).toISOString().slice(11,23).replace('.',',');
  let start=0;
  const cues=parts.map(({voice,seconds,duration},index)=>{
    const from=start+LEAD;
    start+=seconds;
    const text=lines[voice].replace(/。(?=.)/g,'。\n');
    return [index+1,timestamp(from)+' --> '+timestamp(from+duration),text,''].join('\n');
  });
  fs.writeFileSync(subtitles,cues.join('\n'));
  start=0;
  const delays=parts.map((p,i)=>{ const ms=Math.round((start+LEAD)*1000); start+=p.seconds;
    return `[${i+2}:a]aresample=48000,aformat=channel_layouts=stereo,loudnorm=I=-18:TP=-2,aresample=48000,adelay=${ms}:all=1,apad[v${i}]`; });
  const chapters=path.join(temp,'chapters.ffmetadata');
  let chapterEnd=0;
  const chapterData=parts.map(({voice,seconds})=>{
    const chapterStart=Math.round(chapterEnd*1000);
    chapterEnd+=seconds;
    return ['[CHAPTER]','TIMEBASE=1/1000',`START=${chapterStart}`,`END=${Math.round(chapterEnd*1000)}`,`title=${chapterTitles[voice]}`].join('\n');
  });
  fs.writeFileSync(chapters,[';FFMETADATA1',...chapterData,''].join('\n'));
  const output=path.join(temp,movie);
  ffmpeg(['-f','concat','-safe','0','-i',path.join(temp,'all.txt'),'-stream_loop','-1','-i',music,
    ...parts.flatMap(p=>['-i',path.join(voices,p.voice+'.wav')]),'-f','ffmetadata','-i',chapters,'-i',subtitles,'-filter_complex',[...delays,
      `${parts.map((_,i)=>`[v${i}]`).join('')}amix=inputs=${n}:normalize=0,atrim=0:${total},asplit=2[voice][key]`,
      `[1:a]aresample=48000,volume=0.2,atrim=0:${total},afade=t=in:d=1.5,afade=t=out:st=${total-3}:d=3[bed]`,
      '[bed][key]sidechaincompress=threshold=0.02:ratio=20:attack=20:release=400[ducked]',
      '[voice][ducked]amix=inputs=2:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000[a]'].join(';'),
    '-map','0:v','-map','[a]','-map_chapters',String(n+2),
    '-map',String(n+3)+':s','-c:s','mov_text','-metadata:s:s:0','language=jpn','-disposition:s:0','0',
    '-c:v','copy','-c:a','aac','-b:a','160k','-t',String(total),'-movflags','+faststart',output]);
  fs.renameSync(output,movie);
  fs.writeFileSync(path.join(temp,'parts.json'),JSON.stringify(parts,null,1));
  console.log(`${movie} を作りました（${total.toFixed(1)}秒）`);
}

let code=1, chrome;
try{
  fs.mkdirSync(temp,{recursive:true});
  if(only==='narration'){
    fs.mkdirSync(voices,{recursive:true});
    fs.writeFileSync(path.join(voices,'narration.jsonl'),Object.entries(lines).map(([name,text])=>JSON.stringify({name,text})+'\n').join(''));
  } else if(only!=='mix'){
    chrome=await launch();
    const page=await chrome.join('Gamemaster');
    if(only!=='video') await pictures(page);
    if(only!=='pictures') await video(page);
    await chrome.close(); chrome=null;   // play-check.mjs needs the same user
    if(only!=='pictures') film();
  }
  if(!['pictures','narration'].includes(only)) await mix();
  code=0;
}catch(e){ console.error(e.message); }
await chrome?.close();
process.exit(code);
