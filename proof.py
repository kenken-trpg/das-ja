from build import *
def flatten(d,p=''):
    for k,v in d.items():
        if isinstance(v,dict): yield from flatten(v,p+k+'.')
        else: yield p+k,v
def description(k,s):
    return (len(s)>=30 or len(s.split())>=5 or re.search(r'[.?!…:;]$',s) or
            re.search(r'hint|help|aide|desc|texte|tip|expli|note|warning|message|detail|intro|resume|question|info',k,re.I))
def rows(ja):
    return {k:[s,ja[k]] for d in sources.values() for k,s in flatten(d) if description(k,s)}
import urllib.request
MODEL='qwen3.5:4b'
RULES="""Foundry VTTのD&D第5版日本語ローカライズの校正者です。キー、英語原文、日本語仮訳を照合し、原文の情報を全て保った自然な日本語UI文に校正。誤訳、主語や否定、条件、機能の取り違えを修正。解説や引用符は付けず訳文のみ出力。変更不要なら = のみ。{変数}は中身を英語のまま、数値・単位・HTML・改行・URL・数式は維持。ボタン名は短く、説明は丁寧体。DAS · Core、BLFX、JB2A等の製品名と英語の外部設定名は維持。専門用語：actor アクター、token トークン、world ワールド、compendium コンペンディウム、scene シーン、item アイテム、activity 用途、sheet シート、region リージョン、creature クリーチャー、condition 状態、effect 効果、feat 特技、feature 特徴、attack roll 攻撃ロール、check 判定、roll ロール、advantage 有利、disadvantage 不利、reaction リアクション、action アクション、bonus action ボーナスアクション、save セーヴ（設定なら保存）、saving throw セーヴィング･スロー、concentration 精神集中、spell slot 呪文スロット、cantrip 初級呪文、cast 発動、ability 能力値、skill 技能、proficiency 習熟、target 目標、DC 難易度、cover 遮蔽、trap 罠、loot 戦利品、merchant 商人、container 容器、tile タイル。原文以外のルール知識や推測は追加しない。"""
def ask(k,s,t):
    body=dict(model=MODEL,stream=False,think=False,options=dict(temperature=0,num_ctx=3072,num_predict=950),messages=[
        dict(role='system',content=RULES),dict(role='user',content=json.dumps(dict(key=k,original=s,translation=t),ensure_ascii=False))])
    req=urllib.request.Request('http://127.0.0.1:11434/api/chat',json.dumps(body).encode(),{'Content-Type':'application/json'})
    with urllib.request.urlopen(req,timeout=300) as response:
        data=json.load(response)
    if data['done_reason']!='stop': raise ValueError('truncated')
    return data['message']['content'].strip()
def protect(s):
    return sorted(re.findall(r'\d+(?:\.\d+)?|@[\w.]+',s))
def valid(s,v):
    return (tokens(s)==tokens(v) and protect(s)==protect(v) and not re.search(r'校正後|訳文：|原文：|<think>',v)
            and re.search('[ぁ-んァ-ヶ一-龠]',v) and .19*len(s)<len(v)<2*len(s)+10)
if __name__=='__main__':
    path=Path('proof.jsonl')
    items=rows(dict(flatten(read('lang/ja.json'))))
    done={k:(s,t) for k,s,t,r in map(json.loads,path.read_text().splitlines()) if r} if path.exists() else {}
    print(len(items),len(done),flush=True)
    with path.open('a') as log:
        for k,(s,t) in items.items():
            if done.get(k)==(s,t):continue
            for attempt in range(3):
                try:
                    v=ask(k,s,t)
                    break
                except Exception as e:
                    print(k,str(e)[:120],flush=True)
            else: v=None
            print(json.dumps([k,s,t,v],ensure_ascii=False),file=log,flush=True)
