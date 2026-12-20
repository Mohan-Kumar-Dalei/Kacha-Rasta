# Picks the motion clips this game uses out of two earlier bakes.
import json, struct, sys
src, out = sys.argv[1], sys.argv[2]
want = {'moves': {'walk':'walk','run':'run','sprint':'sprint','idle':'idle','idle_fold':'fold','hang_loose':'air','ninja':'hover','land':'land','swingA_l':'swing'},
 'preview': {'u1_Driving_Loop':'drive','u1_Sitting_Idle_Loop':'sit','u1_Idle_Talking_Loop':'talk','u2_Idle_TalkingPhone_Loop':'phone','u1_Swim_Fwd_Loop':'swim','u1_Jump_Start':'jump','u1_Punch_Cross':'punch','u1_Walk_Loop':'stroll','u2_Walk_Carry_Loop':'carry'}}
loop = {'walk','run','sprint','idle','fold','air','hover','drive','sit','talk','phone','swim','stroll','carry'}
blob, clips, at, meta = b'', {}, 0, None
for f, m in want.items():
    d = json.load(open(f'{src}/{f}.json')); b = open(f'{src}/{f}.bin','rb').read(); st = d['stride']*2; meta = d
    for k, n in m.items():
        c = d['clips'][k]; blob += b[c['at']*st:(c['at']+c['n'])*st]; clips[n] = {'at': at, 'n': c['n'], 'loop': n in loop, **({'speed': c['speed']} if c.get('speed') else {})}; at += c['n']
json.dump({'fps': meta['fps'], 'bones': meta['bones'], 'stride': meta['stride'], 'clips': clips}, open(out+'.json','w')); open(out+'.bin','wb').write(blob); print(at, len(blob), list(clips))
