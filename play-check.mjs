// Plays short scenes as GM and player in two headless sessions and checks what both screens say.
// Usage: node play-check.mjs [parts of scenario names, comma-separated]   (Foundry must be running the das-ja-check world)
// With DAS_FILM=folder, both screens are also filmed there, at a pace one can follow (for the manual).
import fs from 'node:fs';
import path from 'node:path';
import {launch,allowedNames,sleep} from './chrome.mjs';
const out='play-report', keep='play-restore.json';
const filter=process.argv.slice(2).find(a=>a!=='--resume') ?? '', film=process.env.DAS_FILM;
let stop=false;
process.on('SIGINT',()=>{ if(!stop) console.error('中断します。ワールドを元に戻しています…'); stop=true; });

async function iconSets({gm,pl}){
  const setup=`const {IconPackEditor}=await import('/modules/darsh-dnd-ui/scripts/apps/icon-pack-editor.mjs');
    const editor=new IconPackEditor();
    await editor.render(true);
    const field=name=>editor.element.querySelector('select[name="'+name+'"]');
    const choose=async(name,value)=>{
      const old=field(name);old.value=value;old.dispatchEvent(new Event('change',{bubbles:true}));
      await P.until(()=>field(name)!==old && field(name)?.value===value,'選択が更新されません');
    };
    const save=async()=>{
      editor.element.querySelector('button[data-action=save]').click();
      await P.until(()=>!document.querySelector('#ddu-pack-editor'),'設定画面が閉じません');
    };`;
  const before=await pl("return game.settings.get('darsh-dnd-ui','iconSetMine')");
  const images=expected=>`await P.until(()=>{
    const loaded=[...document.querySelectorAll('.ddu-cell img')].filter(i=>i.complete && i.naturalWidth>0);
    return loaded.length>0 && loaded.some(i=>i.src.includes('/assets/actions/pen/'))===${expected};
  },'バーのアイコンが選択したセットと一致しません')`;
  try{
    await gm(setup+`await choose('setIconTable','core');await save()`);
    await gm(setup+`await P.saw('DDU.Pack.Title');await P.saw('DDU.Pack.IconSets');await choose('setIconTable','pen');await save()`);
    await pl(setup+`if(!field('setIconTable').disabled || field('setIconTable').value!=='pen')
      throw new Error('卓全体の選択がプレイヤー側に届きません');
      await choose('setIconMine','');await save();`+images(true));
    await pl(setup+`await choose('setIconMine','core');await save();`+images(false));
    await pl(setup+`await choose('setIconMine','');await save();`+images(true));
  }finally{
    await pl(`await game.settings.set('darsh-dnd-ui','iconSetMine',${JSON.stringify(before)})`);
  }
}

async function legendary({gm,pl},use){
  const next="game.combat.nextTurn().catch(console.error);";
  await gm(`await game.settings.set('dnd5e-combat','legendaryActions','ask');
    await P.enemy.actor.update({'system.resources.legact.max':3,'system.resources.legact.spent':0});
    await P.equip(P.enemy,{name:'検査の伝説的アクション',type:'feat',system:{activities:{
      dasLegendaryTest:{_id:'dasLegendaryTest',type:'utility',activation:{type:'legendary',value:1},
        target:{affects:{type:'self'}}}}}});
    await P.fight(P.hero,P.enemy);${next}`);
  await gm("await P.saw('DND5ECOMBAT.ActionLegendaire.Question')");
  if(use){
    await gm(`await P.press('検査の伝説的アクション');
      await P.saw('DND5ECOMBAT.ActionLegendaire.Faite',20);
      if(game.combat.combatant.tokenId!==P.hero.id || P.enemy.actor.system.resources.legact.value!==2)
        throw new Error('アクション後にターンが維持されないか消費が違います');
      ${next}`);
  }else{
    await gm(`await P.press('DND5ECOMBAT.ActionLegendaire.Aucune')`);
  }
  for(const page of [gm,pl]) await page(`await P.until(()=>game.combat.combatant.tokenId===P.enemy.id,'次のターンに進みません');
    if(P.enemy.actor.system.resources.legact.value!==${use?2:3})throw new Error('伝説的アクションの残り回数が違います')`);
}

async function damageApplication({gm,pl,strike},applyDamage){
  const old=await gm("return game.settings.get('dnd5e-combat','damageFlow')");
  try{
    await gm(`await game.settings.set('dnd5e-combat','damageFlow','validate');
      await P.enemy.update({x:400,y:500},{teleport:true});await P.fight(P.enemy,P.hero);P.dice(13)`);
    await strike();
    await gm("await P.saw('DND5ECOMBAT.Degats.ValiderTitre')");
    await pl("if(P.hero.actor.system.attributes.hp.value!==40)throw new Error('GMの確認前にプレイヤーのHPが減りました')");
    const key=applyDamage?'DND5ECOMBAT.Degats.Appliquer':'DND5ECOMBAT.Degats.NePasAppliquer';
    await gm(`if(P.hero.actor.system.attributes.hp.value!==40)throw new Error('確認前にダメージが入りました');
      const apply=[...document.querySelectorAll('.dnd5e-combat-damage-validate button')]
        .find(b=>b.innerText.trim()===game.i18n.localize(${JSON.stringify(key)}));
      if(!apply)throw new Error('GMの適用ボタンがありません');
      apply.click();
      await P.until(()=>!document.querySelector('.dnd5e-combat-damage-validate'),'GMの確認画面が閉じません')`);
    if(!applyDamage){
      await gm(`await P.until(()=>P.trace.some(line=>line.includes('application refused by the GM')),'DASが拒否を処理していません')`);
      for(const page of [gm,pl]) await page("if(P.hero.actor.system.attributes.hp.value!==40)throw new Error('適用を拒否したのにHPが減りました')");
      return;
    }
    await gm("await P.until(()=>P.hero.actor.system.attributes.hp.value<40,'ダメージが入りません')");
    await pl("await P.until(()=>P.hero.actor.system.attributes.hp.value<40,'プレイヤーにHPが反映されません')");
  }finally{
    await gm(`await game.settings.set('dnd5e-combat','damageFlow',${JSON.stringify(old)})`);
  }
}

async function shield({gm,pl,strike},cast){
  await gm(`await P.equip(P.hero,'shield');await P.enemy.update({x:400,y:500},{teleport:true});await P.fight(P.enemy,P.hero);P.dice(13)`);
  const slots=await gm('return P.hero.actor.system.spells.spell1.value');
  await strike();
  await pl(`await P.saw('DND5ECOMBAT.ReactionTouche');await P.saw('DND5ECOMBAT.ReactionCoupArrete')`);
  if(cast){
    await pl(`await P.press(P.hero.actor.items.find(i=>i.system.identifier==='shield').name)`);
    await gm(`await P.until(()=>P.hero.actor.system.spells.spell1.value===${slots-1},'シールドのスロットが消費されません');if(P.hero.actor.system.attributes.hp.value<40)throw new Error('《シールド》を使っても攻撃が命中しました')`);
  }else{
    await pl("await P.press('DND5ECOMBAT.NePasReagir')");
    await gm(`await P.until(()=>P.hero.actor.system.attributes.hp.value<40,'辞退した攻撃のダメージが入りません');
      if(P.hero.actor.system.spells.spell1.value!==${slots})throw new Error('辞退したのにスロットが消費されました')`);
  }
}

async function trade({gm,pl},mode){
  const balances='[P.hero.actor.system.currency.gp,P.ally.actor.system.currency.gp]';
  const [buyer,seller]=await gm('return '+balances);
  const offer=async amount=>{
    await pl(`const field=()=>document.querySelector('.dlo-trade-mine [data-coin=gp]');
      await P.until(field,'取引の画面が開きません');
      const i=field();i.value=${amount};i.dispatchEvent(new Event('change',{bubbles:true}))`);
    await gm(`await P.until(()=>document.querySelector('.dlo-trade-theirs')?.innerText.includes('${amount}'),'提示額が届きません')`);
  };
  const approve=async()=>{
    await gm("await P.press('DLO.Trade.Accept')");
    await pl(`await P.until(()=>document.querySelector('.dlo-trade-theirs .dlo-trade-ok'),'承認されません');
      await P.saw('DLO.Trade.Accepted')`);
  };
  const waiting=()=>pl(`await P.until(()=>document.querySelector('.dlo-trade-theirs .dlo-trade-wait'),'承認が解除されません');
    await P.saw('DLO.Trade.Waiting')`);
  await pl('P.loot.trade(P.hero,P.ally)');
  await offer(5);
  await approve();
  let paid=5;
  if(mode==='cancel'){
    await gm("await P.press('DLO.Trade.Unaccept')");
    await waiting();
    await pl("await P.press('DLO.Trade.Cancel')");
    for(const page of [gm,pl]) await page(`await P.saw('DLO.Trade.Cancelled');
      await P.until(()=>!document.querySelector('.dlo-trade-mine'),'取引画面が閉じません')`);
    paid=0;
  }else{
    if(mode==='revise'){
      paid=8;
      await offer(paid);
      await waiting();
      await approve();
    }
    await pl(`await P.press('DLO.Trade.Accept');await P.saw('DLO.Trade.Done');await P.saw('DLO.Trade.Chat')`);
    await gm("await P.saw('DLO.Trade.Done')");
  }
  await gm(`await P.until(()=>{const [a,b]=${balances};return a===${buyer-paid} && b===${seller+paid}},'取引後の所持金が一致しません')`);
}

/* A scenario gets both pages. gm(code) and pl(code) run code there; `P` is dasPlay (play-page.js). */
const scenarios={
  '罠の発動':async({gm,pl,trap})=>{
    await trap({armed:true});
    await pl('P.dice(5);await P.hero.move({x:900,y:500})');
    await pl(`await P.saw('DND5ECOMBAT.DemandeSauvegardeJoueur');await P.press('DND5E.Normal')`);
    await gm(`await P.until(()=>P.hero.actor.system.attributes.hp.value<40,'罠のダメージが入りません')`);
  },
  '罠の解除':async({gm,pl,trap})=>{
    await trap({armed:true,disarmDc:30,'hidden.found':true});
    await gm('await P.hero.update({x:800,y:500},{teleport:true})');
    const disarm=`const {requestDisarm}=await import('/modules/darsh-loot/scripts/runtime/traps.mjs');requestDisarm(P.trap,P.hero);
      await P.press('DLO.TrapZone.ConfirmYes');`;
    await pl(`P.dice(3);${disarm}await P.saw('DLO.TrapZone.DisarmFired')`);
    await gm(`await P.saw('DLO.TrapByHand.Nobody');await P.wait(300)`);
    await trap({armed:true,disarmDc:5,'hidden.found':true});
    await pl(`P.dice(15);await P.wait(300);${disarm}await P.saw('DLO.TrapZone.Disarmed')`);
  },
  '解錠と戦利品':async({gm,pl})=>{
    await gm(`await P.chest.update({'system.locked':true,'system.dc':30})`);
    await pl(`P.dice(10);P.loot.openContainer(P.chest,P.hero);await P.saw('DLO.Lock.Locked');P.loot.unlock(P.chest,P.hero,'pick');
      await P.saw('DLO.Lock.PickFailCard');await P.saw('DLO.Lock.Failed')`);
    await gm(`await P.chest.update({'system.dc':5})`);
    await pl(`P.loot.unlock(P.chest,P.hero,'pick');await P.saw('DLO.Lock.PickedCard');await P.until(()=>!P.chest.system.locked,'錠が開きません');
      P.loot.openContainer(P.chest,P.hero);await P.wait(500);await P.press('DLO.Window.TakeAll')`);
    await gm(`await P.saw('DLO.Chat.Took')`);
  },
  '取引':help=>trade(help,'accept'),
  '取引：承認を取り消して中止':help=>trade(help,'cancel'),
  '取引：金額変更後の再承認':help=>trade(help,'revise'),
  'スリ':async({gm,pl})=>{
    await pl(`P.dice(20);P.loot.steal(P.victim,P.hero,'coins');await P.saw('DLO.Steal.SuccessWhat')`);
    await pl(`P.dice(1);P.loot.steal(P.victim,P.hero,P.victim.actor.items.contents[0].id);await P.saw('DLO.Steal.Caught')`);
    await gm(`await P.saw('DLO.Steal.CaughtCard');await P.saw('DLO.Chat.Caught')`);
  },
  '周囲の捜索':async({gm,pl})=>{
    await pl(`P.dice(10);P.loot.search(P.hero);await P.saw('DLO.Hidden.Searching');await P.saw('DLO.Hidden.Nothing',15)`);
    await gm(`await P.saw('DLO.Hidden.Report.None');await game.time.advance(7200);
      await P.chest.update({'system.hidden.enabled':true,'system.hidden.found':false,'system.hidden.dc':12})`);
    await pl(`P.dice(20);P.loot.search(P.hero);await P.saw('DLO.Hidden.Found.Cache',15)`);
    await gm(`await P.saw('DLO.Hidden.FoundCard');await P.saw('DLO.Hidden.Report.Thing')`);
  },
  '死亡セーヴ':async({gm,pl,hp})=>{
    await hp('hero',0);
    await gm(`await P.hero.actor.update({'system.attributes.death.success':2});
      await P.fight(P.ally,P.hero);await game.combat.nextTurn()`);
    await pl(`P.dice(15);await P.saw('DND5ECOMBAT.Mort.DemandeJoueur');await P.press('DND5E.Normal')`);
    await gm(`await P.saw('DND5ECOMBAT.Mort.Stabilise')`);
  },
  'HP0でのダメージ':async({gm,hp})=>{
    await hp('hero',0);
    await gm(`await P.hero.actor.applyDamage([{value:3,type:'fire'}]);await P.saw('DND5ECOMBAT.Mort.Echec');
      await P.hero.actor.update({'system.attributes.death.failure':2});
      await P.hero.actor.applyDamage([{value:3,type:'fire'}]);await P.saw('DND5ECOMBAT.Mort.TroisEchecs')`);
    await hp('hero',0);
    await gm(`await P.hero.actor.applyDamage([{value:200,type:'fire'}]);await P.saw('DND5ECOMBAT.Mort.SurLeCoup')`);
  },
  '気絶と応急手当':async({gm,pl,hp})=>{
    await hp('ally',1);
    await pl(`P.dice(15);await game.modules.get('dnd5e-combat').api.nonLethal.set(P.hero.actor,true);canvas.tokens.setTargets([P.ally.id]);
      P.hero.actor.items.find(i=>i.type==='weapon').use({},{configure:false})`);
    await gm(`await P.saw('DND5ECOMBAT.Mort.Assomme',15)`);
    await pl(`await P.wait(500);const {firstAid}=await import('/modules/dnd5e-combat/scripts/runtime/health/knockout.mjs');
      firstAid(P.hero,P.ally);await P.press('DND5E.Normal')`);
    await gm(`await P.saw('DND5ECOMBAT.Assomme.SoinsReveil')`);
  },
  '治療用具':async({gm,pl,hp})=>{
    await hp('ally',0);
    await pl(`canvas.tokens.setTargets([P.ally.id]);P.hero.actor.items.find(i=>i.system.identifier==='healers-kit').use({},{configure:false});
      await P.saw('DND5ECOMBAT.Mort.StabiliseSoins')`);
    await pl(`await P.wait(300)`);
    await gm(`await P.until(()=>P.ally.actor.statuses.has('stable'),'容態安定になりません')`);
  },
  '召喚':async({gm,pl,summoning})=>{
    await summoning(false);
    await pl(`P.hero.actor.items.getName('検査の召喚').use({},{configure:false});await P.saw('DND5ECOMBAT.Invocation.Droits.Joueur.tokenCreate')`);
    await gm(`await P.saw('DND5ECOMBAT.Invocation.Droits.MJ.tokenCreate')`);
    await summoning(true);
    await pl(`P.hero.actor.items.getName('検査の召喚').use({},{configure:false});await P.saw('DND5ECOMBAT.Invocation.ChoisirClic');
      await P.wait(300);const n=canvas.scene.tokens.size;document.querySelector('.dnd5e-combat-form[data-profile]').click();await P.wait(1200);
      await P.click(500,800);await P.until(()=>canvas.scene.tokens.size>n,'召喚したクリーチャーが配置されません')`);
  },

  /* In a fight: the enemy stands next to the hero. */
  '戦闘：機会攻撃':async({gm,pl})=>{
    await gm('await P.enemy.update({x:400,y:500},{teleport:true});await P.fight(P.enemy,P.hero);P.dice(15);P.enemy.move({x:100,y:500})');
    await pl(`P.dice(15);await P.saw('DND5ECOMBAT.ReactionOpportunite');await P.press(P.hero.actor.items.find(i=>i.type==='weapon').name);
      await P.saw('DND5ECOMBAT.DistanceQuestion',12);await P.press('DND5ECOMBAT.DistanceAucune')`);
    await gm(`await P.until(()=>P.enemy.actor.system.attributes.hp.value<40,'機会攻撃のダメージが入りません')`);
  },
  '戦闘：シールドの呪文':help=>shield(help,true),
  '戦闘：シールドを辞退':help=>shield(help,false),
  '戦闘：GMのダメージ適用確認':help=>damageApplication(help,true),
  '戦闘：GMのダメージ適用拒否':help=>damageApplication(help,false),
  '戦闘：カウンタースペル':async({gm,pl})=>{
    await gm(`await P.equip(P.hero,'counterspell');await P.equip(P.enemy,'magic-missile');await P.enemy.update({x:200,y:500},{teleport:true});
      await P.fight(P.enemy,P.hero);P.dice(2);
      P.enemy.actor.items.find(i=>i.system.identifier==='magic-missile').use({},{configure:false});
      await P.saw('DND5ECOMBAT.Projectiles.Choisir');for(let i=0;i<3;i++) await P.click(500,500)`);
    await pl(`await P.saw('DND5ECOMBAT.ReactionSort');await P.press(P.hero.actor.items.find(i=>i.system.identifier==='counterspell').name)`);
    await gm('await P.wait(1500)');
  },
  '戦闘：スマイトと押し出し':async({gm,pl})=>{
    await gm(`await P.equip(P.hero,'divine-smite');await P.enemy.update({x:400,y:500},{teleport:true});await P.fight(P.hero,P.enemy);P.dice(5)`);
    await pl(`P.dice(15);canvas.tokens.setTargets([P.enemy.id]);P.hero.actor.items.find(i=>i.type==='weapon').use({},{configure:false});
      await P.saw('DND5ECOMBAT.Chatiment.Question');const smite=P.hero.actor.items.find(i=>i.system.identifier==='divine-smite').name;
      await P.press(smite);await P.saw('DND5ECOMBAT.Chatiment.QuestionNiveau');await P.press('1');
      await P.saw('DND5ECOMBAT.DistanceQuestion',12);await P.press('DND5ECOMBAT.DistanceAucune')`);
  },
  '戦闘：精神集中':async({gm,pl})=>{
    await gm(`await P.equip(P.hero,'bless');await P.enemy.update({x:400,y:500},{teleport:true});await P.fight(P.hero,P.enemy)`);
    await pl(`P.dice(2);canvas.tokens.setTargets([P.hero.id]);P.hero.actor.items.find(i=>i.system.identifier==='bless').use({},{configure:false});
      await P.until(()=>P.hero.actor.concentration.effects.size,'精神集中が始まりません')`);
    await gm(`await P.wait(500);await P.hero.actor.applyDamage([{value:8,type:'fire'}])`);
    await pl(`await P.saw('DND5ECOMBAT.DemandeConcentrationJoueur');await P.press('DND5E.Normal');
      await P.until(()=>!P.hero.actor.concentration.effects.size,'精神集中が終わりません')`);
  },
  '戦闘：伝説的抵抗':async({gm,pl})=>{
    await gm(`P.dice(2);await P.enemy.update({x:400,y:500},{teleport:true});
      await P.equip(P.hero,P.enemy.actor.items.getName('検査の叫び').toObject());await P.fight(P.hero,P.enemy)`);
    await pl(`canvas.tokens.setTargets([P.enemy.id]);P.hero.actor.items.getName('検査の叫び').use({},{configure:false})`);
    await gm(`await P.saw('DND5ECOMBAT.Legendaire.Question');await P.press('DND5ECOMBAT.Legendaire.Oui');await P.wait(800)`);
  },
  // The enemy comes from one square away: from further, DAS (Core 0.310.0) asks once per square crossed.
  '戦闘：待機アクション':async({gm,pl})=>{
    await gm('await P.enemy.update({x:300,y:500},{teleport:true});await P.fight(P.hero,P.enemy);P.dice(5)');
    await pl(`P.dice(15);const {basicActionOf}=await import('/modules/dnd5e-combat/scripts/adapter/turn/basics.mjs');
      const ready=P.hero.actor.items.find(i=>basicActionOf(i)==='ready');if(!ready)throw new Error('「待機」がシートにありません');
      ready.use({},{configure:false});await P.saw('DND5ECOMBAT.Pret.Intro');await P.press('DND5ECOMBAT.Pret.Valider');await P.saw('DND5ECOMBAT.Pret.Carte')`);
    await gm('await game.combat.nextTurn();await P.wait(400);P.enemy.move({x:400,y:500})');
    await pl(`await P.saw('DND5ECOMBAT.PretDeclenche.enters',12);
      await P.until(()=>P.enemy.object.x===400,'敵のコマが着きません');await P.press(P.hero.actor.items.find(i=>i.type==='weapon').name);
      await P.saw('DND5ECOMBAT.DistanceQuestion',12);await P.press('DND5ECOMBAT.DistanceAucune')`);
  },

  /* The rest button of the hotbar, then dnd5e's own window. */
  '休憩：小休憩とスロットの回復':async({gm,pl})=>{
    await gm(`const wizard=await P.find('wizard');wizard.system.levels=3;await P.equip(P.hero,wizard,'arcane-recovery');
      await P.hero.actor.update({'system.spells.spell1.value':1})`);
    await pl(`await P.wait(1000);document.querySelector('.ddu-end--rest').click();await P.press('DDU.Bar.ShortRest');await P.wait(500);
      await P.press('DND5E.REST.Label');
      const level=game.i18n.format('DND5ECOMBAT.Restauration.Niveau',{level:1});
      await P.saw('DND5ECOMBAT.Restauration.Question');await P.press(level);await P.wait(500);await P.press('DND5ECOMBAT.Restauration.Fini');
      await P.until(()=>P.hero.actor.system.spells.spell1.value===2,'呪文スロットが回復しません')`);
  },
  '休憩：大休憩とマスタリー':async({gm,pl})=>{
    await gm(`const fighter=await P.find('fighter');fighter.system.levels=1;await P.equip(P.hero,fighter,'weapon-mastery');await P.hero.actor.update({'system.attributes.hp.value':10})`);
    await pl(`await P.wait(1000);document.querySelector('.ddu-end--rest').click();await P.press('DDU.Bar.LongRest');await P.wait(500);await P.press('DND5E.REST.Label');
      await P.saw('DND5ECOMBAT.Bottes.Repos');await P.until(()=>P.hero.actor.system.attributes.hp.value===40,'HPが回復しません')`);
  },

  /* On the map, from the hero: 400 is the enemy, 600 the ally, then the villager, the chest, the ground. */
  '右クリック：地図（プレイヤー）':async({gm,pl})=>{
    await gm(`await P.enemy.update({x:400,y:500},{teleport:true})`);
    await pl(`await P.menu([400,500],'DND5ECOMBAT.Menu.Attaquer','DND5ECOMBAT.Menu.Observer');await P.menu([600,500],'DLO.Trade.Menu');
      await P.menu([500,600]);await P.menu([500,400]);await P.menu([700,300],'DND5ECOMBAT.Menu.SeDeplacer','DND5ECOMBAT.Menu.Sauter')`);
  },
  '右クリック：地図（GM）':async({gm})=>{
    await gm(`await P.enemy.update({x:400,y:500},{teleport:true});await P.wait(300);canvas.tokens.releaseAll();
      await P.menu([400,500],'DND5ECOMBAT.JetGroupe.Menu','DND5ECOMBAT.Applicateur.Menu','DND5ECOMBAT.Debogueur.Menu');
      await P.menu([500,500],'DND5ECOMBAT.Heroique.MenuDonner');
      await P.menu([500,400],'DLO.ContainerMenu.Hide','DLO.ContainerMenu.Unlock','DLO.ContainerMenu.Configure','DLO.PlaceMenu.TrapChest');
      await P.menu([900,500],'DLO.TrapMenu.Fire','DLO.TrapMenu.Configure','DLO.TrapToToken.Menu','DLO.TrapDelete.Menu');
      P.enemy.object.control();await P.menu([500,500],'DND5ECOMBAT.Menu.Attaquer','DLO.Steal.MenuNpc');await P.menu([700,300],'DND5ECOMBAT.Menu.SeDeplacer')`);
  },
  '右クリック：画面の部品':async({gm,pl})=>{
    await gm('await P.fight(P.hero,P.enemy)');
    for(const page of [gm,pl]) await page(`P.hero.object.control();await P.wait(800);
      await P.menu('.ddu-cell[data-ref]','DDU.Bar.Menu.WithoutDas','DDU.Bar.Menu.Sheet');await P.menu('.ddu-party__member','DDU.Party.Menu.RaiseHand');
      await P.menu('.ddu-frieze__slot','DDU.Frieze.Menu.Ping')`);
  },
  '右クリック：一覧とシート':async({gm,pl})=>{
    await gm(`await game.settings.set('dnd5e-combat','connectionTest',true);ui.sidebar.changeTab('actors','primary');await P.wait(500);
      await P.menu(ui.actors.element.querySelector('[data-entry-id="'+P.enemy.actorId+'"]'),'DLO.TrapActor.Mark');
      await P.menu(ui.actors.element.querySelector('.folder .folder-header, .folder header'),'DLO.Shop.NewMerchantMenu');
      await P.menu('#players [data-user-id="'+game.users.getName('確認プレイヤー').id+'"]','DND5ECOMBAT.Connexion.Menu')`);
    for(const page of [gm,pl]) await page(`const s=P.hero.actor.sheet;await s.render(true);await P.wait(1200);s.changeTab('inventory','primary');await P.wait(400);
      await P.menu(s.element.querySelector('[data-item-id="'+P.hero.actor.items.find(i=>i.type==='weapon').id+'"]'),'DND5ECOMBAT.SansDAS.Menu')`);
    await gm(`await P.saw('DND5ECOMBAT.Correction.Menu');await P.saw('DND5ECOMBAT.SansDAS.Liste.MenuAjouter');ui.sidebar.changeTab('chat','primary')`);
  }
};

async function main(chrome){
  const available=process.env.DAS_TRANSLATION_PREVIEW ? {...scenarios,
    '戦闘：伝説的アクションを実行':help=>legendary(help,true),
    '戦闘：伝説的アクションを見送る':help=>legendary(help,false),
    '設定：卓とブラウザーのアイコンセット':iconSets,
  } : scenarios;
  const names=Object.keys(available).filter(n=>filter.split(',').some(f=>n.includes(f)));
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
      console.log(error?`× ${name}: ${error}`:list.length?`△ ${name}`:`○ ${name}`);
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
