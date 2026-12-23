"""여러 종을 한 번에 뽑는다(보통 python3, Blender 를 단계마다 새로 띄운다). 사용법은 README.md.

  python3 tools/blender/build.py kkongbeom sallang     지정한 종
  python3 tools/blender/build.py --all                 종 파일 전부
  python3 tools/blender/build.py --failed              지난번에 실패한 종만 다시
  python3 tools/blender/build.py --from detail <id>    shape 를 건너뛴다(bake 만 다시면 --from bake)
결과는 tools/blender/.build.json(종별 상태), 로그는 <임시폴더>/plush/<id>/build.log. 굽기는 plushlib 의 잠금으로 한 번에 하나만 돈다.
"""
import json, os, struct, subprocess, sys, tempfile, time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
BLENDER = os.environ.get('BLENDER', '/Applications/Blender.app/Contents/MacOS/Blender')
STATE = os.path.join(HERE, '.build.json')
STAGES = ['shape', 'detail', 'bake']
NOT_SPECIES = {'plushlib.py', 'build.py', 'species_template.py', 'machine.py'}

def species():
    return sorted(f[:-3] for f in os.listdir(HERE) if f.endswith('.py') and f not in NOT_SPECIES and 'L.run(SPEC)' in open(os.path.join(HERE, f)).read())

def check(id):
    """GLB 합격 기준 중 기계로 잴 수 있는 것: 메시·재질 하나(fur), 양자화, 크기(기계 안 400KB·확대 700KB 이하), 삼각형 수."""
    out = []
    for suffix, limit, kb in (('', 15500, 400), ('_near', 23000, 700)):
        path = os.path.join(ROOT, 'models', 'dolls', id + suffix + '.glb')
        b = open(path, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n])
        prims = j['meshes'][0]['primitives']; mats = sorted(j['materials'][p['material']]['name'] for p in prims)
        tris = sum(j['accessors'][p['indices']]['count'] // 3 for p in prims)
        quant = 'KHR_mesh_quantization' in j.get('extensionsRequired', [])
        bad = [m for m, ok in ((f'재질 {mats}', mats == ['fur']), ('양자화 없음', quant), (f'{len(b) // 1000}KB', len(b) <= kb * 1000), (f'{tris} 삼각형', tris <= limit)) if not ok]
        out.append(f"{id + suffix}: {tris} 삼각형, {len(b) // 1000}KB" + (f"  넘침: {', '.join(bad)}" if bad else ''))
        if bad: raise RuntimeError('; '.join(out))
    return '; '.join(out)

def main(args):
    state = json.load(open(STATE)) if os.path.exists(STATE) else {}
    start = 'shape'
    if '--from' in args: i = args.index('--from'); start = args[i + 1]; del args[i:i + 2]
    if args == ['--all']: ids = species()
    elif args == ['--failed']: ids = [k for k, v in state.items() if v.get('ok') is False]
    else: ids = args
    if not ids: print(__doc__); return 1
    unknown = [i for i in ids if i not in species()]
    if unknown: print('종 파일 없음:', unknown); return 1
    fails = 0
    for id in ids:
        logdir = os.path.join(tempfile.gettempdir(), 'plush', id); os.makedirs(logdir, exist_ok=True)
        log = os.path.join(logdir, 'build.log'); t0 = time.time(); rec = {'ok': False}
        with open(log, 'w') as f:
            for st in STAGES[STAGES.index(start):]:
                r = subprocess.run([BLENDER, '-b', '--factory-startup', '--python', os.path.join(HERE, id + '.py'), '--', st], cwd=ROOT, stdout=f, stderr=subprocess.STDOUT)
                f.flush(); text = open(log).read()
                if r.returncode or 'Traceback' in text or 'SyntaxError' in text: rec['stage'] = st; break      # Blender 는 파이썬 오류에도 0 으로 끝날 수 있다
            else:
                try: rec.update(ok=True, glb=check(id))
                except Exception as e: rec.update(stage='check', error=str(e))
        rec['sec'] = round(time.time() - t0); rec['log'] = log
        if not rec['ok']:
            fails += 1; tail = [l for l in open(log).read().splitlines() if l.strip()][-6:]
            rec.setdefault('error', '\n'.join(tail))
        state[id] = rec; json.dump(state, open(STATE, 'w'), ensure_ascii=False, indent=1)
        print(f"{'OK  ' if rec['ok'] else 'FAIL'} {id} {rec['sec']}s  {rec.get('glb') or rec.get('stage', '')}")
        if not rec['ok']: print('     ' + rec['error'].replace('\n', '\n     ') + f'\n     로그: {log}')
    return 1 if fails else 0

if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
