// Writes the music of the manual's video, made here from scratch so that nobody else's licence applies.
// Usage: node bgm.mjs [file.wav]   A calm harp over soft chords, 48 seconds, ending where it starts (it can be looped).
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
const RATE=48000, BEAT=0.75, BARS=16, LENGTH=RATE*BEAT*4*BARS;
const hz=note=>440*2**((note-69)/12);

export function bgm(file){
  const left=new Float64Array(LENGTH), right=new Float64Array(LENGTH);
  // Every sound that runs past the end goes on at the beginning: the loop has no seam.
  const add=(at,seconds,pan,wave)=>{
    const from=Math.round(at*RATE), n=Math.round(seconds*RATE), l=Math.cos(pan*Math.PI/2), r=Math.sin(pan*Math.PI/2);
    for(let i=0;i<n;i++){ const v=wave(i/RATE), k=(from+i)%LENGTH; left[k]+=v*l; right[k]+=v*r; }
  };
  const harp=(at,note,level,pan)=>{
    const f=hz(note), w=2*Math.PI*f;
    add(at,2.6,pan,t=>level*Math.min(1,t/0.004)*Math.min(1,(2.6-t)/0.3)
      *(Math.sin(w*t)*Math.exp(-2.2*t)+0.35*Math.sin(2*w*t)*Math.exp(-4*t)+0.12*Math.sin(3*w*t)*Math.exp(-7*t)));
  };
  const pad=(at,note,level)=>{
    const w=2*Math.PI*hz(note), long=BEAT*4+1.6;
    for(const [detune,pan] of [[0.9985,0.25],[1.0015,0.75]])
      add(at,long,pan,t=>level*Math.min(1,t/1.4)*Math.min(1,(long-t)/1.6)*(Math.sin(w*detune*t)+0.2*Math.sin(2*w*detune*t)));
  };
  // D minor and F major: bass, then the three notes of the chord.
  const chords={Dm:[38,62,65,69],F:[41,60,65,69],C:[36,60,64,67],Bb:[34,58,62,65],Gm:[43,58,62,67],Am:[45,60,64,69]};
  const bars=['Dm','F','C','Gm','Bb','F','Gm','Am','Dm','F','C','Gm','Bb','C','Dm','Dm'];
  const tune={0:[[0,77],[2,76]],1:[[0,72]],2:[[0,76],[2,74]],3:[[0,70]],4:[[0,74],[2,72]],5:[[0,69]],6:[[0,70],[2,74]],7:[[0,72]],
    8:[[0,81],[2,79]],9:[[0,77]],10:[[0,79],[2,76]],11:[[0,74]],12:[[0,74],[2,77]],13:[[0,76],[2,72]],14:[[0,74]]};
  bars.forEach((name,bar)=>{
    const [bass,a,b,c]=chords[name], at=bar*4*BEAT;
    pad(at,bass+12,0.05); for(const n of [a,b,c]) pad(at,n,0.028);
    [bass+12,a,b,c,a+12,c,b,a].forEach((n,i)=>harp(at+i*BEAT/2,n,i?0.075:0.11,0.35+0.3*(i%4)/3));
    for(const [beat,n] of tune[bar] ?? []) harp(at+beat*BEAT,n,0.12,0.5);
  });
  // A small room: four echoes a side, going round the loop as well.
  const room=(x,times)=>x.map((v,i)=>v+times.reduce((sum,[s,g])=>sum+g*x[(i-Math.round(s*RATE)+LENGTH)%LENGTH],0));
  const L=room(left,[[0.031,0.22],[0.083,0.18],[0.167,0.13],[0.291,0.08]]), R=room(right,[[0.037,0.22],[0.097,0.18],[0.181,0.13],[0.313,0.08]]);
  let peak=0; for(let i=0;i<LENGTH;i++) peak=Math.max(peak,Math.abs(L[i]),Math.abs(R[i]));
  const data=Buffer.alloc(44+LENGTH*4);
  data.write('RIFF',0); data.writeUInt32LE(36+LENGTH*4,4); data.write('WAVEfmt ',8);
  data.writeUInt32LE(16,16); data.writeUInt16LE(1,20); data.writeUInt16LE(2,22); data.writeUInt32LE(RATE,24);
  data.writeUInt32LE(RATE*4,28); data.writeUInt16LE(4,32); data.writeUInt16LE(16,34); data.write('data',36); data.writeUInt32LE(LENGTH*4,40);
  for(let i=0;i<LENGTH;i++){ data.writeInt16LE(Math.round(L[i]/peak*23000),44+i*4); data.writeInt16LE(Math.round(R[i]/peak*23000),46+i*4); }
  fs.writeFileSync(file,data);
}
if(import.meta.url===pathToFileURL(process.argv[1]).href){ const file=process.argv[2] ?? 'bgm.wav'; bgm(file); console.log(file+' を作りました'); }
