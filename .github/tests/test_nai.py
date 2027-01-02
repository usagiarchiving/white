"""그림 봇 · 다리 시험 (가짜 저장소 · 가짜 NovelAI · 시험 키만)   python .github/tests/test_nai.py [bang/store.py]"""
import base64
import hashlib
import http.server
import importlib.util
import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, '..', 'scripts')
sys.path.insert(0, SRC)
import muse_crypto as MC  # noqa: E402
from PIL import Image  # noqa: E402
from PIL.PngImagePlugin import PngInfo  # noqa: E402

T = tempfile.mkdtemp(prefix='nai-')
R = T + '/white'
N = [0]


def ok(c, m):
    N[0] += 1
    if not c:
        sys.exit('실패: ' + m)
    print('ok', N[0], m)


def sh(*a, cwd=None):
    return subprocess.run(a, cwd=cwd, check=True, capture_output=True, text=True).stdout


# 가짜 NovelAI
GOT, PLAN, BLOBS = [], [], {}


class H(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):   # 가짜 GitHub blob
        b = BLOBS.get(self.path.rsplit('/', 1)[1])
        self.send_response(200 if b else 404)
        self.end_headers()
        self.wfile.write(json.dumps({'content': b}).encode())

    def do_POST(self):
        b = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        if self.path.startswith('/gh'):
            sha = hashlib.sha1(b['content'].encode()).hexdigest()
            BLOBS[sha] = b['content']
            self.send_response(201)
            self.end_headers()
            return self.wfile.write(json.dumps({'sha': sha}).encode())
        GOT.append((dict(self.headers), b))
        code = PLAN.pop(0) if PLAN else 200
        self.send_response(code)
        self.end_headers()
        if code != 200:
            return self.wfile.write(b'{"message":"SECRET-ECHO"}')
        q = b['parameters']
        info, png, z = PngInfo(), io.BytesIO(), io.BytesIO()
        info.add_text('Comment', 'SECRETPROMPT')
        Image.effect_noise((q['width'], q['height']), 60).convert('RGB').save(png, 'PNG', pnginfo=info)
        with zipfile.ZipFile(z, 'w') as f:
            f.writestr('image_0.png', png.getvalue())
        self.wfile.write(z.getvalue())


srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), H)
threading.Thread(target=srv.serve_forever, daemon=True).start()

# 가짜 white + 그림 저장소 white-nai-1
os.makedirs(R + '/.github/scripts')
os.makedirs(R + '/.github/_engine')
os.makedirs(R + '/.nai/in')
os.makedirs(R + '/.muse')
os.makedirs(R + '/data')
for f in ('vault.py', 'muse_crypto.py', 'nai.py'):
    shutil.copy(os.path.join(SRC, f), R + '/.github/scripts/' + f)
shutil.copy(os.path.join(HERE, '..', '..', '.nai', 'client.py'), R + '/.nai/client.py')
eng = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '..', '..', '..', 'bang', 'store.py')
shutil.copy(eng, R + '/.github/_engine/store.py')
bot = MC.X25519PrivateKey.generate()
open(R + '/.muse/bot.pub.pem', 'w').write(MC.public_pem(bot))
open(R + '/vault.json', 'w').write('{}')
os.environ.update(VAULT_KEY=base64.urlsafe_b64encode(os.urandom(32)).decode(), MUSE_BRIDGE_KEY=MC.private_pem(bot), NOVELAI_TOKEN='tok-SECRET', NAI_API='http://127.0.0.1:%d/' % srv.server_port, NAI_GH='http://127.0.0.1:%d/gh' % srv.server_port, GH_TOKEN='g',
                  NAI_TMP=T + '/tmp', NAI_WAITS='0,0', NAI_GIT='file://' + T, NAI_KEYS=T + '/keys', DATA_TOKEN='x', GIT_CONFIG_GLOBAL=T + '/gitconfig', no_proxy='127.0.0.1', NO_PROXY='127.0.0.1')
open(T + '/gitconfig', 'w').write('[user]\nname=t\nemail=t@t\n[init]\ndefaultBranch=main\n[uploadpack]\nallowFilter=true\nallowAnySHA1InWant=true\n')
sh('git', 'init', '-q', '--bare', T + '/white-nai-1.git')
sh('git', 'clone', '-q', T + '/white-nai-1.git', T + '/seed')
open(T + '/seed/README.md', 'w').write('x')
sh('git', 'add', '-A', cwd=T + '/seed')
sh('git', 'commit', '-qm', 'i', cwd=T + '/seed')
sh('git', 'push', '-q', 'origin', 'HEAD:main', cwd=T + '/seed')


def mod(name, path):
    sp = importlib.util.spec_from_file_location(name, path)
    m = importlib.util.module_from_spec(sp)
    sys.modules[name] = m
    sp.loader.exec_module(m)
    return m


V = mod('v', R + '/.github/scripts/vault.py')
C = mod('c', R + '/.nai/client.py')
V._S[0] = {}
V.write_json(R + '/data/stores.json', {'owner': 'o', 'kinds': {'nai': {'prefix': 'white-nai-', 'cur': 1, 'repos': [{'n': 1, 'from': '0000-00'}]}}, 'paths': [], 'paths2': [
    {'from': 'data/nai.json', 'kind': 'nai', 'to': 'nai.json', 'split': {'items': 'chunks'}}, {'from': 'data/images/nai/', 'kind': 'nai', 'to': 'img/'}]})
V._S[0] = None
E = mod('e', eng)
SP = {'items': 'chunks'}


def remote():
    """사이트가 보는 그대로: 새로 받은 그림 저장소"""
    d = tempfile.mkdtemp(dir=T)
    sh('git', 'clone', '-q', T + '/white-nai-1.git', d)
    return d


def db():
    return V._read_split(remote() + '/nai.json', SP)


def put(d):
    """사이트가 저장 (다른 기기)"""
    r = remote()
    base, parts = E.split_doc(d, SP)
    for k, v in [('', base)] + list(parts.items()):
        f = r + '/nai.json' if not k else E.part_file(r + '/nai.json', *k.split('/', 1))
        os.makedirs(os.path.dirname(f), exist_ok=True)
        open(f, 'wb').write(V.seal_text(json.dumps(v).encode()))
    sh('git', 'add', '-A', cwd=r)
    sh('git', 'commit', '-qm', 's', cwd=r)
    sh('git', 'push', '-q', 'origin', 'HEAD:main', cwd=r)


LOG = []


def step(push=True):
    r = subprocess.run([sys.executable, R + '/.github/scripts/nai.py', 'step'], capture_output=True, text=True)
    LOG.append(r.stdout + r.stderr)
    if r.returncode:
        sys.exit(r.stderr)
    if push:
        q = subprocess.run([sys.executable, R + '/.github/scripts/vault.py', 'data-push', 'nai'], capture_output=True, text=True, cwd=R)
        LOG.append(q.stdout + q.stderr)
        step.code = q.returncode
    return int(open(T + '/tmp/left').read())


W = lambda i, **k: dict({'id': i, 'at': '2027-01-02T10:00:00+09:00', 'st': 'wait', 'art': 'artist:aaa', 'prompt': '1girl, SECRETPROMPT', 'chars': [{'p': 'girl, red hair', 'n': 'hat'}], 'neg': 'lowres', 'set': {}}, **k)

# ---- 사이트에서 부탁
put({'items': [W('a1111'), W('a2222', seed=7, set={'w': 1216, 'h': 640, 'rescale': 0.5})], 'combos': [{'id': 'c1', 'name': 'x', 'art': 'artist:aaa'}]})
ok(step() == 1 and step.code == 10, '한 장씩 · 하나 남음')
d = db()
x = d['items'][0]
ok(x['st'] == 'done' and d['items'][1]['st'] == 'wait' and d['combos'][0]['id'] == 'c1', '첫 장만 끝남 · 조합 그대로')
raw = base64.b64decode(BLOBS[x['tmp']['b']])
im = V.open_bytes(raw)
ok(V.is_sealed(raw[:8]) and Image.open(io.BytesIO(im)).size == (832, 1216) and b'SECRETPROMPT' not in im, '그림 잠김 · 메타데이터 없음')
ok(not os.path.exists(R + '/data/nai.json') and not os.path.exists(R + '/data/images'), 'white 에는 아무것도 안 생김')
h, b = GOT[0]
q = b['parameters']
ok(h['User-Agent'].startswith('nai-page/') and h['Authorization'] == 'Bearer tok-SECRET', '머리')
ok(b['model'] == 'nai-diffusion-4-5-full' and b['input'] == 'artist:aaa, 1girl, SECRETPROMPT' == q['v4_prompt']['caption']['base_caption'] and q['seed'] == x['seed'] and q['params_version'] == 3, '본문')
ok(q['negative_prompt'] == 'nsfw, nude, lowres' == q['v4_negative_prompt']['caption']['base_caption'] and q['v4_negative_prompt']['caption']['char_captions'][0]['char_caption'] == 'nsfw, nude, hat', '네거티브에 nsfw · nude')
ok(step() == 0 and db()['items'][1]['seed'] == 7 and GOT[1][1]['parameters']['cfg_rescale'] == 0.5, '시드 · 커버 설정')
ok('img' not in x and not os.path.exists(remote() + '/img') and len(BLOBS) == 4, '시범컷은 저장소에 안 들어감')
ok(step() == 0 and step.code == 0, '할 일 없으면 커밋 없음')

# ---- 밀림: 뽑는 사이 다른 기기가 저장 → 다시 돌아도 NovelAI 는 한 번
d = db(); d['items'].append(W('a3333')); put(d)
n, nb = len(GOT), len(BLOBS)
step(False)
d = db(); d['items'].append(W('a4444')); put(d)
V2 = subprocess.run([sys.executable, R + '/.github/scripts/vault.py', 'data-push', 'nai'], capture_output=True, cwd=R)
ok(V2.returncode == 1, '밀림 알아챔')
ok(step() == 1 and len(GOT) == n + 1 and len(BLOBS) == nb + 2 and [y['st'] for y in db()['items']] == ['done'] * 3 + ['wait'], '다시 돌 때 또 안 부름 · 새 부탁도 그대로')

# ---- 오류
PLAN[:] = [429, 200]
ok(step() == 0 and db()['items'][3]['st'] == 'done', '429 는 기다렸다 다시')
for code, word in ((401, '토큰'), (402, 'Anlas'), (400, '모델')):
    PLAN[:] = [code]
    d = db(); d['items'].append(W('e%d1' % code)); put(d)
    step()
    y = db()['items'][-1]
    ok(y['st'] == 'error' and word in y['err'] and 'SECRET' not in y['err'], '%d → %s' % (code, word))
d = db(); d['items'].append(W('big11', set={'w': 1536, 'h': 1536})); put(d)
n = len(GOT); step()
ok(db()['items'][-1]['st'] == 'error' and len(GOT) == n, '너무 큰 크기는 안 부름')
d = db(); d['items'] = d['items'][:4]; put(d)


# ---- 다리
def ask(o, twice=False):
    name = C.send(o)
    keep = R + '/.nai/in/%s.json' % name
    env = open(keep).read()
    ok('SECRET' not in env, '봉투 잠김')
    step()
    if twice:   # 답장(white 쪽)만 밀려서 다시
        open(keep, 'w').write(env)
        step()
    out = open(R + '/.nai/out/%s.json' % name).read()
    ok('SECRET' not in out, '결과에 내용 없음')
    return C.open_reply(name, T + '/open')


ok(ask({'op': 'ping'})['ready'] is True, 'ping')
n, m = len(GOT), len(db()['items'])
r = ask({'op': 'draw', 'art': 'artist:bbb', 'prompt': 'SECRETPROMPT cat', 'n': 2, 'seed': 10}, True)
o = json.load(open(r['read']))
ok(r['ok'] and len(r['files']) == 2 and Image.open(r['files'][0]).size == (832, 1216) and [y['seed'] for y in o['items']] == [10, 11], '다리 그림 두 장')
ok(len(GOT) == n + 2 and len(db()['items']) == m + 2 and db()['items'][-1]['src'] == 'duet', '답장이 밀려도 두 번 안 뽑고 안 넣음')
r2 = ask({'op': 'again', 'id': r['ids'][0], 'prompt': 'dog', 'set': {'scale': 6}})
y = db()['items'][-1]
ok(y['prompt'] == 'dog' and y['art'] == 'artist:bbb' and y['set']['scale'] == 6 and y['from'] == r['ids'][0] and y['seed'] != 10, '고쳐서 다시 · 새 시드')
o = json.load(open(ask({'op': 'list', 'limit': 3})['read']))
ok(len(o['items']) == 3 and o['combos'][0]['id'] == 'c1', '목록')
ok(len(ask({'op': 'read', 'ids': ['a1111']})['files']) == 1, '저장된 그림 읽기')
ok('없어요' in ask({'op': 'read', 'ids': ['nope1']})['error'], '없는 그림')
ok(not ask({'op': 'draw', 'prompt': ''})['ok'] and not ask({'op': 'draw', 'prompt': 'a', 'n': 9})['ok'], '빈 프롬프트 · 너무 많이 거부')
# ---- 남기기 · 시범컷 지우기 · 하루 뒤
ok(ask({'op': 'keep', 'ids': ['a1111']})['ok'], '남기기')
y = db()['items'][0]
raw = open(remote() + '/' + y['img'].replace('data/images/nai/', 'img/'), 'rb').read()
ok('tmp' not in y and V.is_sealed(raw[:8]) and V.open_bytes(raw) == im and os.path.exists(remote() + '/' + y['th'].replace('data/images/nai/', 'img/')), '남긴 것만 저장소에 · 같은 그림 · 잠김')
ok(len(ask({'op': 'read', 'ids': ['a1111']})['files']) == 1, '남긴 그림 읽기')
m = len(db()['items'])
ok(ask({'op': 'drop', 'ids': ['a1111', 'a2222']})['n'] == 1 and len(db()['items']) == m - 1, '하나 지우기 · 남긴 것은 안 지움')
d = db(); d['items'][1]['done'] = '2026-12-31T10:00:00+09:00'; gid = d['items'][1]['id']; d['items'].append(dict(W('old11'), st='error', at='2026-12-30T10:00:00+09:00')); d['items'][0]['done'] = '2026-01-01T10:00:00+09:00'; put(d)
step()
ids = [x['id'] for x in db()['items']]
ok('a1111' in ids and gid not in ids and 'old11' not in ids and len(ids) > 2, '하루 지난 시범컷만 저절로 빠짐')
ok(ask({'op': 'drop', 'all': True})['n'] == len(ids) - 1 and [x['id'] for x in db()['items']] == ['a1111'], '모두 지우기 · 남긴 것은 그대로')
ok(not ask({'op': 'drop'})['ok'], '대상 없이 지우기 거부')
open(R + '/.nai/in/badbadbad.json', 'w').write('{"v":1}')
step()
ok(json.load(open(R + '/.nai/out/badbadbad.json'))['ok'] is False and not os.listdir(R + '/.nai/in'), '이상한 봉투')
del os.environ['NOVELAI_TOKEN']
ok(ask({'op': 'ping'})['ready'] is False and 'NOVELAI_TOKEN' in ask({'op': 'draw', 'prompt': 'a'})['error'], '토큰 없을 때')
ok('SECRET' not in ''.join(LOG) and 'artist' not in ''.join(LOG), '로그에 내용 없음')
for root, _, fs in os.walk(remote()):
    for f in fs:
        if '/.git' not in root and f != 'README.md':
            bb = open(os.path.join(root, f), 'rb').read()
            if not (V.is_sealed(bb[:8]) or (b'"ct"' in bb and b'SECRET' not in bb)):
                sys.exit('실패: 안 잠긴 파일 ' + f)
ok(True, '그림 저장소 전부 잠김')
shutil.rmtree(T)
print('모두 통과')
