"""클린룸 노트 다리 시험 (가짜 저장소 · 시험 키만)   python .github/tests/test_lab_bridge.py"""
import base64
import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, '..', 'scripts')
sys.path.insert(0, SRC)
sys.path.insert(0, os.path.join(HERE, '..', '..', '.lab'))
import muse_crypto as MC  # noqa: E402
import client  # noqa: E402
from PIL import Image  # noqa: E402

N = [0]


def ok(c, m):
    N[0] += 1
    if not c:
        sys.exit('실패: ' + m)
    print('ok', N[0], m)


R = tempfile.mkdtemp(prefix='labbr-')
os.makedirs(R + '/.github/scripts')
os.makedirs(R + '/.lab/in')
os.makedirs(R + '/data')
for f in ('vault.py', 'muse_crypto.py', 'lab_bridge.py'):
    shutil.copy(os.path.join(SRC, f), R + '/.github/scripts/' + f)
bot = MC.X25519PrivateKey.generate()
os.environ.update(VAULT_KEY=base64.urlsafe_b64encode(os.urandom(32)).decode().rstrip('='), MUSE_BRIDGE_KEY=MC.private_pem(bot))
open(R + '/vault.json', 'w').write('{}')
sys.path.insert(0, R + '/.github/scripts')
import importlib.util  # noqa: E402
sp = importlib.util.spec_from_file_location('v', R + '/.github/scripts/vault.py')
V = importlib.util.module_from_spec(sp)
sp.loader.exec_module(V)
P = lambda x: os.path.join(R, x)
db0 = {'boards': [{'id': 'novel'}], 'posts': [{'id': 'novel/1', 'board': 'novel', 'n': 4, 'file': 'x'}], 'seq': 9}
V.write_json(P('data/posts.json'), db0)
c = [0]


def send(note, raw=None):
    c[0] += 1
    name = 'test%05d' % c[0]
    env = raw if raw is not None else client.make(note, MC.public_pem(bot))
    open(P('.lab/in/%s.json' % name), 'w').write(env if isinstance(env, str) else json.dumps(env))
    r = subprocess.run([sys.executable, P('.github/scripts/lab_bridge.py'), 'run'], capture_output=True, text=True)
    if r.returncode:
        sys.exit(r.stderr)
    send.log = r.stdout + r.stderr
    assert not os.listdir(P('.lab/in'))
    return json.load(open(P('.lab/out/%s.json' % name)))


db = lambda: V.read_json(P('data/posts.json'))
note = {'key': 'note-1', 'title': '비밀제목', 'date': '2026-12-24', 'tags': ['#ICP', 'ICP'], 'body': '## #12\n\n비밀본문\n![앞면](img:front)'}
im = Image.new('RGB', (3000, 1500), 'red')
ex = im.getexif()
ex[0x010F] = 'SECRETCAM'
bio = io.BytesIO()
im.save(bio, 'JPEG', exif=ex)
img = [{'name': 'front', 'data': base64.b64encode(bio.getvalue()).decode()}]
full = dict(note, images=img)

ok(send({'ping': True}) .get('ready') is False, 'ping: 카테고리 없음')
ok(not send(full)['ok'], '카테고리 없으면 거부')
d = db(); d['boards'].append({'id': 'lab', 'style': 'lab'}); V.write_json(P('data/posts.json'), d)
r = send(full)
ok(r['ok'] and r['act'] == 'new' and r['n'] == 10 and r['url'].endswith('#lab/10'), '새 글 · 번호는 seq 다음')
e = db()['posts'][0]
ok(e['hidden'] and e['board'] == 'lab' and e['tags'] == ['ICP'] and 'summary' not in e and len(db()['posts']) == 2, '비공개 · 다른 글 그대로')
ip = e['br']['i']['front']
b = V.read_bytes(P(e['file'])).decode()
ok(ip in b and 'img:' not in b, '사진 이름 → 저장 경로')
raw = V.read_bytes(P(ip))
ok(b'SECRETCAM' not in raw and Image.open(io.BytesIO(raw)).size == (2000, 1000), '메타데이터 없음 · 2000px')
ok(all(V.is_sealed(open(P(x), 'rb').read()) for x in (ip, e['file'], 'data/posts.json')), '전부 잠김')
allout = send.log + ''.join(open(P('.lab/out/' + f)).read() for f in os.listdir(P('.lab/out')))
ok('비밀' not in allout and 'ICP' not in allout, '로그 · 결과에 내용 없음')
ok(send(full)['act'] == 'same' and len(db()['posts']) == 2, '같은 것 두 번 = 한 번')
r = send(dict(note, body='고침 ![앞면](img:front)'))
ok(r['act'] == 'edit' and r['n'] == 10 and ip in V.read_bytes(P(e['file'])).decode(), '고치기: 사진은 다시 안 보내도 됨')
ok(send(dict(note, body='글만'))['ok'] and not os.path.exists(P(ip)), '안 쓰게 된 사진 지움')
ok(send(dict(note, key='note-2', body='둘째'))['n'] == 11 and db()['posts'][0]['id'] == 'lab/261224_2', '같은 날 둘째 글')
V.write_text(P(e['file']), '사용자가 고침\n')
ok('직접 고친' in send(dict(note, body='덮기'))['error'] and V.read_bytes(P(e['file'])) == '사용자가 고침\n'.encode(), '사이트에서 고친 본문은 안 덮음')
d = db(); x = d['posts'][0]; x['title'] = '사용자 제목'; V.write_json(P('data/posts.json'), d)
ok(not send(dict(note, key='note-2', body='셋째'))['ok'], '사이트에서 고친 제목도 안 덮음')
d['posts'].remove(x); V.write_json(P('data/posts.json'), d); V.write_json(P('data/trash.json'), {'items': [{'item': x}]})
ok('휴지통' in send(dict(note, key='note-2', body='둘째'))['error'], '휴지통에 있으면 되살리지 않음')
for bad, why in ((dict(note, key='k-bad1', body='![x](https://a.b/c.jpg)'), '바깥 사진'), (dict(note, key='k-bad2'), '없는 사진'), (dict(note, key='k-bad3', date='2026-13-01', body='x'), '날짜'),
                 (dict(note, key='../../x', body='x'), 'key'), (dict(note, key='k-bad4', body='x', exp=int(time.time()) - 5), '지난 봉투'), (dict(note, key='k-bad5', body='x', exp=int(time.time()) + 9 * 86400), '너무 긴 봉투'),
                 (dict(full, key='k-bad6', images=[{'name': 'front', 'data': 'aGk='}]), '깨진 사진')):
    n = len(db()['posts']); r = send(bad)
    ok(not r['ok'] and len(db()['posts']) == n, '거부: ' + why)
ok(not send(None, raw='{')['ok'], '깨진 JSON')
env = client.make(dict(note, key='k-bad7', body='x'), MC.public_pem(bot)); env['ct'] = env['ct'][:-8] + 'AAAAAAA='
ok(not send(None, raw=env)['ok'], '고친 봉투')
env = client.make({'ping': True}, MC.public_pem(bot)); env['typ'] = 'cmd'
ok(not send(None, raw=env)['ok'], '뮤즈 봉투 종류는 안 열림')
f = P('.lab/out/test00001.json'); j = json.load(open(f)); j['at'] -= 4 * 86400; json.dump(j, open(f, 'w')); send({'ping': True})
ok(not os.path.exists(f), '사흘 지난 결과 지움')
shutil.rmtree(R)
print('모두 통과', N[0])
