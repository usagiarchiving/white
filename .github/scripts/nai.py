"""NovelAI 그림 봇 (nai.yml 이 부름) — hasion.love/nai 에서 부탁한 것 + 그림 다리(.nai/README.md)

  python nai.py step    # 그림 하나(다리는 봉투 하나)만 뽑아 저장 → 남은 수를 $NAI_TMP/left 에 적음 (nai.yml 이 0 될 때까지 되풀이)

- 부탁 = data/nai.json items 중 st 'wait' (사이트가 잠가서 저장) · 전부 vault.py 로 잠금 (형식은 category/nai/nai.js 머리)
- 뽑은 것 = 시범컷: 커밋하지 않고 잠근 blob 만 만들어 둠 (x.tmp { b, s } = white 의 blob sha · 어느 커밋에도 안 걸려서 저장소 기록 · 받는 크기가 안 늘고 GitHub 이 알아서 치움) → 하루 지나면 기록에서 뺌 (expired)
  '남기기'(사이트 · 다리 keep) 를 눌러야 그림 = data/images/nai/<달>/<id>.webp (+ 작은 것 <id>-s.webp) 로 커밋
- 위 두 경로는 그림 저장소 white-nai-<번호> 로 감 (data/stores.json 길 · 차면 store.yml 이 다음 번호로) → white 는 안 커짐
  그림 저장소는 통째로 받지 않음 (need · 기록만 받고 그림은 쓸 것만)
- 뽑은 그림은 $NAI_TMP 에 들고 있음 → push 가 밀려서 다시 돌아도 NovelAI 를 또 부르지 않음 (Anlas 두 번 안 씀)
- 토큰 = Secrets NOVELAI_TOKEN. 로그 · 커밋 · 결과 파일에 프롬프트 · 토큰 · NovelAI 답을 남기지 않음 (개수만)
"""
import base64
import io
import json
import os
import random
import re
import subprocess
import sys
import time
import urllib.error
import urllib.request
import zipfile
from datetime import datetime, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import muse_crypto as MC  # noqa: E402
import vault  # noqa: E402

API = os.environ.get('NAI_API') or 'https://image.novelai.net/ai/generate-image'   # NAI_API = 시험용 가짜 서버
UA = 'nai-page/1.0 (GitHub Actions)'
MODEL = 'nai-diffusion-4-5-full'
DB, PICS, IN, OUT = 'data/nai.json', 'data/images/nai', '.nai/in', '.nai/out'
TMP = os.environ.get('NAI_TMP') or '/tmp/nai'
ALWAYS = ('nsfw', 'nude')   # 네거티브에 늘
SAMPLERS = ('k_euler_ancestral', 'k_euler', 'k_dpmpp_2s_ancestral', 'k_dpmpp_2m', 'k_dpmpp_2m_sde', 'k_dpmpp_sde')
NOISES = ('karras', 'exponential', 'polyexponential')
BASE = {'w': 832, 'h': 1216, 'steps': 28, 'scale': 5, 'rescale': 0, 'sampler': 'k_euler_ancestral', 'noise': 'karras'}
NAME = re.compile(r'^[A-Za-z0-9_-]{8,64}\.json$')
IDS = re.compile(r'^[A-Za-z0-9_-]{4,80}$')
DRAFT, KEEP, MAX_TTL, MAX_N = 24 * 3600, 72 * 3600, 24 * 3600, 4


class Bad(Exception):
    """결과에 그대로 나가는 짧은 이유 (프롬프트 · NovelAI 답 넣지 말 것)"""


def p(x):
    return os.path.join(vault.ROOT, x)


def now():
    return time.strftime('%Y-%m-%dT%H:%M:%S+09:00', time.gmtime(time.time() + 9 * 3600))


# ---------------------------------------------------------------- 부탁 내용 확인
def text(v, name, n):
    if v is None:
        return ''
    if not isinstance(v, str) or len(v) > n:
        raise Bad('%s: 글자가 아니거나 너무 길어요 (%d자까지)' % (name, n))
    return v.strip()


def num(v, name, lo, hi, whole=False):
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not lo <= v <= hi or (whole and v != int(v)):
        raise Bad('%s: %s ~ %s' % (name, lo, hi))
    return int(v) if whole else v


def clean(o):
    """사이트 · 다리 같은 규칙 → { art, prompt, chars, neg, set, seed }"""
    chars = o.get('chars') or []
    if not isinstance(chars, list) or len(chars) > 6 or not all(isinstance(c, dict) for c in chars):
        raise Bad('chars: [{"p":"캐릭터 프롬프트","n":"네거티브"}] (6명까지)')
    s = o.get('set') or {}
    if not isinstance(s, dict) or set(s) - set(BASE):
        raise Bad('set: ' + ' · '.join(BASE))
    s = dict(BASE, **s)
    for k in ('w', 'h'):
        if num(s[k], 'set.' + k, 64, 2048, True) % 64:
            raise Bad('set.%s: 64 의 배수' % k)
        s[k] = int(s[k])
    if s['w'] * s['h'] > 1024 * 1024:
        raise Bad('set: 가로 × 세로는 1024 × 1024 넓이까지')
    num(s['steps'], 'set.steps', 1, 28, True)
    num(s['scale'], 'set.scale', 0, 10)
    num(s['rescale'], 'set.rescale', 0, 1)
    if s['sampler'] not in SAMPLERS or s['noise'] not in NOISES:
        raise Bad('set: sampler = %s · noise = %s' % (' '.join(SAMPLERS), ' '.join(NOISES)))
    out = {'art': text(o.get('art'), 'art', 3000), 'prompt': text(o.get('prompt'), 'prompt', 6000), 'neg': text(o.get('neg'), 'neg', 6000), 'set': s,
           'chars': [{'p': text(c.get('p'), 'chars.p', 3000), 'n': text(c.get('n'), 'chars.n', 3000)} for c in chars]}
    out['chars'] = [c for c in out['chars'] if c['p']]
    if not (out['art'] or out['prompt'] or out['chars']):
        raise Bad('prompt: 비어 있어요')
    if o.get('seed') is not None:
        out['seed'] = num(o['seed'], 'seed', 0, 2 ** 32 - 1, True)
    return out


def negative(s):
    """nsfw · nude 가 꼭 들어가게 (약하게 적은 {…} · 0.5::…:: 안에만 있어도 따로 더함)"""
    have = {x.strip().lower() for x in s.split(',')}
    return ', '.join([x for x in ALWAYS if x not in have] + ([s.strip().strip(',').strip()] if s.strip(' ,') else []))


def payload(o, seed):
    s, base = o['set'], ', '.join(x.strip().strip(',').strip() for x in (o['art'], o['prompt']) if x.strip(' ,\n'))
    neg = negative(o['neg'])
    cap = lambda t: {'char_caption': t, 'centers': [{'x': 0.5, 'y': 0.5}]}
    return {'input': base, 'model': MODEL, 'action': 'generate', 'parameters': {
        'params_version': 3, 'width': s['w'], 'height': s['h'], 'steps': s['steps'], 'scale': s['scale'], 'sampler': s['sampler'], 'noise_schedule': s['noise'],
        'cfg_rescale': s['rescale'], 'n_samples': 1, 'ucPreset': 0, 'qualityToggle': True, 'seed': seed, 'negative_prompt': neg,
        'v4_prompt': {'caption': {'base_caption': base, 'char_captions': [cap(c['p']) for c in o['chars']]}, 'use_coords': False, 'use_order': True},
        'v4_negative_prompt': {'caption': {'base_caption': neg, 'char_captions': [cap(negative(c['n'])) for c in o['chars']]}, 'legacy_uc': False}}}


# ---------------------------------------------------------------- NovelAI
WHY = {400: 'NovelAI 가 부탁을 거절했어요 (400 · 모델 이름이 바뀌었을 수 있어요)', 401: 'NovelAI 토큰이 틀렸거나 만료됐어요 (401)', 402: 'Anlas 가 부족해요 (402)',
       403: 'NovelAI 가 접속을 막았어요 (403)', 429: 'NovelAI 가 바빠요 (429 · 조금 뒤 다시)'}


def call(body):
    """→ png 바이트 · 한 장씩만 · 429 · 5xx 만 기다렸다 다시"""
    tok = (os.environ.get('NOVELAI_TOKEN') or '').strip()
    if not tok:
        raise Bad('NovelAI 토큰이 아직 없어요 (깃허브 Secrets 의 NOVELAI_TOKEN)')
    waits = [float(x) for x in (os.environ.get('NAI_WAITS') or '10,25,45').split(',')]
    for i in range(len(waits) + 1):
        rq = urllib.request.Request(API, data=json.dumps(body).encode(), headers={'Authorization': 'Bearer ' + tok, 'Content-Type': 'application/json', 'Accept': '*/*', 'User-Agent': UA})
        try:
            with urllib.request.urlopen(rq, timeout=180) as r:
                raw = r.read()
            break
        except urllib.error.HTTPError as e:
            if (e.code == 429 or e.code in (500, 502, 503)) and i < len(waits):
                time.sleep(waits[i])
                continue
            raise Bad(WHY.get(e.code) or 'NovelAI 오류 (%d)' % e.code) from None
        except (OSError, ValueError):   # 끊김 · 시간 초과: 이미 그려졌을 수 있어서 저절로 다시 부르지 않음 · ValueError = 토큰에 줄바꿈 등
            raise Bad('NovelAI 와 연결이 끊겼어요 (다시 눌러 주세요)') from None
    try:
        z = zipfile.ZipFile(io.BytesIO(raw))
        return z.read(next(n for n in z.namelist() if n.lower().endswith('.png')))
    except Exception:
        raise Bad('NovelAI 답에 그림이 없어요') from None


def shrink(png):
    """메타데이터(프롬프트가 들어 있음) 없이 새로 그려서 → (webp, 목록용 작은 webp)"""
    from PIL import Image
    im = Image.open(io.BytesIO(png)).convert('RGB')
    c = Image.new('RGB', im.size)
    c.paste(im)
    a, b = io.BytesIO(), io.BytesIO()
    c.save(a, 'WEBP', quality=95, method=6)
    c.thumbnail((480, 640))
    c.save(b, 'WEBP', quality=80, method=6)
    return a.getvalue(), b.getvalue()


def draw(iid, o):
    """한 장 → { o, seed, big, small } 또는 { err } · 한 번 한 것은 TMP 에서 (push 가 밀려 다시 돌 때)"""
    f = os.path.join(TMP, iid + '.json')
    if os.path.exists(f):
        r = json.load(open(f, encoding='utf-8'))
    else:
        try:
            o = clean(o)
            seed = o.pop('seed', None)
            seed = random.SystemRandom().randrange(2 ** 32) if seed is None else seed
            big, small = shrink(call(payload(o, seed)))
            r = {'o': o, 'seed': seed, 'm': now()[:7], 'big': base64.b64encode(big).decode(), 'small': base64.b64encode(small).decode()}
        except Bad as e:
            r = {'err': str(e)}
        os.makedirs(TMP, mode=0o700, exist_ok=True)
        with open(f, 'w', encoding='utf-8') as fh:
            json.dump(r, fh)
    return r


# ---------------------------------------------------------------- 커밋 없는 blob (white)
def gh(path, body=None):
    base = os.environ.get('NAI_GH') or 'https://api.github.com/repos/' + (os.environ.get('GITHUB_REPOSITORY') or 'usagiarchiving/white')   # NAI_GH = 시험용
    rq = urllib.request.Request(base + path, data=json.dumps(body).encode() if body else None, headers={
        'Authorization': 'Bearer ' + (os.environ.get('GH_TOKEN') or ''), 'Accept': 'application/vnd.github+json', 'Content-Type': 'application/json', 'User-Agent': UA})
    for i in range(3):
        try:
            with urllib.request.urlopen(rq, timeout=90) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code < 500 or i == 2:
                raise
        except OSError:
            if i == 2:
                raise
        time.sleep(2 + 3 * i)


def blob_put(sealed):
    return gh('/git/blobs', {'content': base64.b64encode(sealed).decode(), 'encoding': 'base64'})['sha']


def blob_get(sha):
    try:
        return vault.open_bytes(base64.b64decode(gh('/git/blobs/' + sha)['content']))
    except urllib.error.HTTPError as e:
        if e.code == 404:
            raise Bad('시범컷이 벌써 지워졌어요') from None
        raise


def expired(x):
    """안 남긴 시범컷 · 못 뽑은 부탁은 하루 뒤 뺌"""
    if not (x.get('tmp') or x.get('st') == 'error'):
        return False
    try:
        t = datetime.fromisoformat(str(x.get('done') or x.get('at')).replace('Z', '+00:00'))
        return time.time() - (t if t.tzinfo else t.replace(tzinfo=timezone.utc)).timestamp() > DRAFT
    except ValueError:
        return False


# ---------------------------------------------------------------- 그림 저장소 (white-nai-<번호>) 가볍게 받기
def git(d, *a, ok=False):
    r = subprocess.run(['git', *a], cwd=d, capture_output=True, text=True)
    if r.returncode and not ok:
        raise RuntimeError('git ' + a[0])   # 오류 글에는 주소(토큰)가 있을 수 있어서 안 찍음
    return r.stdout


FRESH = set()


def need(path):
    """옛 경로 → 그 그림 저장소를 (그림 · 답장 빼고) 받아 두고 이 파일만 꺼낼 수 있게 · 길이 없으면 None"""
    S = vault._stores()
    eng = vault._engine() if S else None
    rt = eng.route_in(S, path) if S else None
    if not rt:
        return None
    name = S['kinds'][rt[0]]['prefix'] + str(eng.where_in(S, rt[0], rt[1]))
    d = os.path.join(vault.DATA_DIR, name)
    if name not in FRESH:
        if os.path.isdir(d):
            git(d, 'fetch', '-q', '--depth=1', 'origin', 'main')
            git(d, 'reset', '-q', '--hard', 'FETCH_HEAD')
        else:
            os.makedirs(vault.DATA_DIR, exist_ok=True)
            base = os.environ.get('NAI_GIT') or 'https://x-access-token:%s@github.com/%s' % (os.environ.get('DATA_TOKEN', '').strip(), S.get('owner') or 'usagiarchiving')   # NAI_GIT = 시험용
            git(vault.DATA_DIR, 'clone', '-q', '--depth', '1', '--filter=blob:none', '--no-checkout', '%s/%s.git' % (base, name), name)
            git(d, 'config', 'user.name', 'nai')
            git(d, 'config', 'user.email', '41898282+github-actions[bot]@users.noreply.github.com')
            git(d, 'sparse-checkout', 'set', '--no-cone', '/*', '!/img/', '!/out/')
            git(d, 'checkout', '-q', 'main')
        FRESH.add(name)
    if rt[1].startswith('img/'):
        git(d, 'sparse-checkout', 'add', '/' + rt[1])
    return name, d


# ---------------------------------------------------------------- 저장
def load():
    need(DB)
    try:
        d = vault.read_json(p(DB))
    except FileNotFoundError:
        d = {}
    d = d if isinstance(d, dict) else {}
    for k in ('items', 'combos'):
        if not isinstance(d.get(k), list):
            d[k] = []
    n = len(d['items'])
    d['items'] = [x for x in d['items'] if not (isinstance(x, dict) and expired(x))]
    load.cut = len(d['items']) < n
    return d


def store(x, r):
    """뽑은 결과를 기록 한 줄 x 에 (그림은 커밋 없이 blob 으로)"""
    x.pop('err', None)
    if r.get('err'):
        x.update(st='error', err=r['err'], done=now())
        return
    if not r.get('tmp'):   # push 가 밀려 다시 돌 때 또 안 올림
        r['tmp'] = {a: blob_put(vault.seal_bin(base64.b64decode(r[k]))) for a, k in (('b', 'big'), ('s', 'small'))}
        with open(os.path.join(TMP, x['id'] + '.json'), 'w', encoding='utf-8') as fh:
            json.dump(r, fh)
    x.update(r['o'], st='done', seed=r['seed'], tmp=r['tmp'], done=now())


def keep(x):
    """시범컷 → 그림 저장소에 남김"""
    if not x.get('tmp'):
        if x.get('img'):
            return
        raise Bad('아직 그림이 없어요')
    paths = ['%s/%s/%s%s.webp' % (PICS, now()[:7], x['id'], s) for s in ('', '-s')]
    for path, k in zip(paths, 'bs'):
        raw = blob_get(x['tmp'][k])
        need(path)
        vault.write_bytes(p(path), raw)
    x.update(img=paths[0], th=paths[1])
    del x['tmp']


def save(d):
    vault.write_text(p(DB), json.dumps(d, ensure_ascii=False, separators=(',', ':')) + '\n')


# ---------------------------------------------------------------- 다리 (봉투)
def open_env(env, bot):
    try:
        spk = MC.X25519PublicKey.from_public_bytes(base64.b64decode(env['spk'], validate=True))
        o = MC.open_json(env, 'nai', bot, spk)
    except Exception:
        raise Bad('봉투를 못 열었어요 (.nai/client.py 로 다시 만들어 주세요)')
    t = time.time()
    if not isinstance(o, dict) or isinstance(o.get('exp'), bool) or not isinstance(o.get('exp'), (int, float)) or not t < o['exp'] <= t + MAX_TTL + 300:
        raise Bad('exp: 지금부터 24시간 안의 유닉스 초여야 해요')
    return o, spk


META = ('id', 'at', 'st', 'err', 'art', 'prompt', 'chars', 'neg', 'set', 'seed', 'from', 'src', 'tag', 'memo', 'model')


def meta(x):
    return dict({k: x[k] for k in META if k in x}, **({'draft': True} if x.get('tmp') else {}))


def view(x):
    """보낼 사본: 긴 변 1280 JPEG (답이 저장소 기록에 남아서 작게 · 사이트 원본은 그대로)"""
    from PIL import Image
    if x.get('tmp'):
        raw = blob_get(x['tmp']['b'])
    else:
        need(x['img'])
        raw = vault.read_bytes(p(x['img']))
    im = Image.open(io.BytesIO(raw)).convert('RGB')
    im.thumbnail((1280, 1280))
    b = io.BytesIO()
    im.save(b, 'JPEG', quality=88, optimize=True)
    return base64.b64encode(b.getvalue()).decode()


def find(d, iid):
    x = next((x for x in d['items'] if x.get('id') == iid), None)
    if not x:
        raise Bad('그 id 그림이 없어요 (지웠을 수 있어요)')
    return x


def bridge(o, d, name):
    """→ (평문 결과, 잠가서 보낼 것 또는 None)"""
    op = o.get('op')
    if op == 'ping':
        return {'ok': True, 'act': 'ping', 'ready': bool((os.environ.get('NOVELAI_TOKEN') or '').strip())}, None
    if op == 'list':
        n = num(o.get('limit', 30), 'limit', 1, 200, True)
        return {'ok': True, 'act': op}, {'items': [meta(x) for x in d['items'][-n:][::-1]], 'combos': d['combos']}
    if op == 'read':
        ids = o.get('ids')
        if not isinstance(ids, list) or not 0 < len(ids) <= 8:
            raise Bad('ids: 그림 id 목록 (8개까지)')
        xs = [find(d, i) for i in ids]
        return {'ok': True, 'act': op}, {'items': [meta(x) for x in xs], 'images': {x['id'] + '.jpg': view(x) for x in xs if x.get('img') or x.get('tmp')}}
    if op == 'keep':
        ids = o.get('ids')
        if not isinstance(ids, list) or not 0 < len(ids) <= 20:
            raise Bad('ids: 남길 그림 id 목록 (20개까지)')
        for x in [find(d, i) for i in ids]:
            keep(x)
        save(d)
        return {'ok': True, 'act': op, 'ids': ids}, None
    if op == 'drop':   # 안 남긴 시범컷만 · 남긴 그림 · 뽑는 중인 것은 그대로
        ids = o.get('ids')
        if o.get('all') is not True and not (isinstance(ids, list) and ids):
            raise Bad('drop: "ids": [시범컷 id] 또는 "all": true')
        gone = [x for x in d['items'] if (x.get('tmp') or x.get('st') == 'error') and (o.get('all') is True or x.get('id') in ids)]
        d['items'] = [x for x in d['items'] if x not in gone]
        if gone:
            save(d)
        return {'ok': True, 'act': op, 'n': len(gone)}, None
    if op not in ('draw', 'again'):
        raise Bad('op: draw · again · keep · drop · list · read · ping')
    w = {k: o[k] for k in ('art', 'prompt', 'chars', 'neg', 'set', 'seed') if k in o}
    if op == 'again':   # 그 그림 것에 보낸 칸만 바꿔서 · seed 안 보내면 새 시드
        old = find(d, o.get('id'))
        w = dict({k: old[k] for k in ('art', 'prompt', 'chars', 'neg') if k in old}, **w)
        if not isinstance(o.get('set') or {}, dict):
            raise Bad('set: ' + ' · '.join(BASE))
        w['set'] = dict(old.get('set') or {}, **(o.get('set') or {}))
    n = num(o.get('n', 1), 'n', 1, MAX_N, True)
    clean(w)
    done, err = [], ''
    for i in range(n):
        x = dict(w, id='b%s-%d' % (name[:-5], i), at=now(), src='duet')
        if op == 'again':
            x['from'] = old['id']
        if i and w.get('seed') is not None:   # 시드를 정하고 여러 장이면 하나씩 커짐
            x['seed'] = (w['seed'] + i) % 2 ** 32
        r = draw(x['id'], x)
        if r.get('err'):
            err = r['err']
            break
        store(x, r)
        done.append(x)
    if not done:
        raise Bad(err)
    ids = {x['id'] for x in done}   # 기록만 먼저 올라가고 답장이 밀려 다시 돈 것은 두 번 안 넣음
    d['items'] = [x for x in d['items'] if x.get('id') not in ids] + done
    save(d)
    out = {'ok': True, 'act': op, 'ids': [x['id'] for x in done]}
    if err:
        out['warn'] = err
    return out, {'items': [meta(x) for x in done], 'images': {x['id'] + '.jpg': view(x) for x in done}}


def reply(r, env):
    """답장(그림이 들어 커짐)도 커밋 없는 blob 으로 · 결과 파일에는 번호만"""
    r['blob'] = blob_put(json.dumps(env).encode())


def one_envelope(f):
    path = p(IN + '/' + f)
    if NAME.match(f):
        bot = MC.load_private(os.environ.get('MUSE_BRIDGE_KEY') or '')
        try:
            try:
                with open(path, encoding='utf-8') as fh:
                    env = json.load(fh)
            except ValueError:
                raise Bad('JSON 파일이 아니에요')
            o, spk = open_env(env, bot)
            r, sec = bridge(o, load(), f)
            if sec is not None:
                reply(r, MC.seal_json(sec, 'naires', bot, spk))
        except Bad as e:
            r = {'ok': False, 'error': str(e)}
        r['at'] = int(time.time())
        os.makedirs(p(OUT), exist_ok=True)
        with open(p(OUT + '/' + f), 'w', encoding='utf-8') as fh:
            json.dump(r, fh, ensure_ascii=False)
            fh.write('\n')
    os.remove(path)


def sweep():   # 결과는 사흘 뒤 지움
    for f in os.listdir(p(OUT)) if os.path.isdir(p(OUT)) else []:
        try:
            with open(p(OUT + '/' + f), encoding='utf-8') as fh:
                dead = time.time() - json.load(fh)['at'] > KEEP
        except Exception:
            dead = True
        if dead:
            os.remove(p(OUT + '/' + f))
    w = need(DB)
    if w:
        edge = time.strftime('%Y-%m-%d', time.gmtime(time.time() + 9 * 3600 - KEEP))
        for x in git(w[1], 'ls-tree', '--name-only', 'HEAD', 'out/').split():
            if x[4:] < edge:
                git(w[1], 'rm', '-rq', '--sparse', '--ignore-unmatch', x)


def cmd_step():
    vault.need_key()
    d = load()
    wait = [x for x in d['items'] if isinstance(x, dict) and x.get('st') == 'wait']
    files = sorted(os.listdir(p(IN))) if os.path.isdir(p(IN)) else []
    left = len(wait) + len(files)
    if wait:
        x = wait[0]
        ok = isinstance(x.get('id'), str) and IDS.match(x['id'])
        store(x, draw(x['id'], x) if ok else {'err': 'id 모양이 이상해요'})
        save(d)
    elif files:
        one_envelope(files[0])
    elif load.cut:
        save(d)
    sweep()
    left = max(0, left - 1)
    os.makedirs(TMP, mode=0o700, exist_ok=True)
    with open(os.path.join(TMP, 'left'), 'w') as fh:
        fh.write(str(left))
    print('남은 부탁 %d' % left)


if __name__ == '__main__':
    if sys.argv[1:] != ['step']:
        sys.exit(__doc__)
    try:
        cmd_step()
    except Exception as e:   # 로그는 공개 → 오류 종류만
        sys.exit('멈춤: ' + type(e).__name__)
