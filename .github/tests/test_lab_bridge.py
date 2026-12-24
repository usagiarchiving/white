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


def send(note, raw=None, me=None):
    c[0] += 1
    name = 'test%05d' % c[0]
    env = raw if raw is not None else client.make(note, MC.public_pem(bot), me)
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
# ---------------- 읽기 · 번호로 고치기 · 지우기 · 웨이퍼/장비
def ask(o):
    me = MC.X25519PrivateKey.generate(); r = send(o, me=me)
    ask.raw = json.dumps(r, ensure_ascii=False)
    if r['ok']:
        assert set(r) == {'ok', 'act', 'env', 'at'}, r.keys()
        try:
            MC.open_json(r['env'], 'labres', MC.X25519PrivateKey.generate(), bot.public_key()); ask.other = True
        except Exception:
            ask.other = False
        return MC.open_json(r['env'], 'labres', me, bot.public_key())
    return r


V.write_text(P('data/post/lab/site.txt'), '# 손글\n\n![](data/images/aa11.jpg)\n![밖](https://x.y/z.png)\n')
V.write_bytes(P('data/images/aa11.jpg'), b'PIC'); V.write_text(P('data/post/novel1.txt'), '소설본문\n')
d = db(); d['boards'][1]['name'] = '노트'
d['posts'] = [{'id': 'lab/site', 'board': 'lab', 'n': 20, 'title': '사이트글', 'date': '2026-12-20', 'hidden': True, 'file': 'data/post/lab/site.txt', 'au': 'x'}] + d['posts']; d['seq'] = 20
d['posts'][-1]['file'] = 'data/post/novel1.txt'; V.write_json(P('data/posts.json'), d)
V.write_json(P('data/lab.json'), {'v': 1, 'memo': '기준', 'wafers': [{'id': 'w1', 'no': '12', 'kind': 'cap', 'st': 'on', 'steps': [{'d': '12/24', 't': 'Ashing'}], 'memo': ''}], 'tools': [{'id': 't1', 'name': 'ICP'}]})
a = ask({'op': 'list'})
ok({x['n'] for x in a['notes']} == {10, 20} and 'body' not in a['notes'][0] and a['lab']['wafers'][0]['no'] == '12' and a['lab']['tools'][0]['rev'], '목록 + 웨이퍼 · 장비')
ok(not ask.other and not any(w in ask.raw + send.log for w in ('사이트글', '손글', 'Ashing')), '답은 보낸 키로만 열림 · 밖엔 내용 없음')
a = ask({'op': 'read', 'n': [20], 'images': True}); s0 = a['notes'][0]
ok(s0['body'].startswith('# 손글') and base64.b64decode(a['images']['data/images/aa11.jpg']) == b'PIC' and len(a['images']) == 1 and 'lab' not in a, '사이트에서 쓴 글 본문 + 사진')
ok(len(ask({'op': 'read'})['notes']) == 2 and '소설본문' not in json.dumps(ask({'op': 'read', 'n': 'all'}), ensure_ascii=False), '전부 읽기 = lab 만')
ok(not send({'op': 'read', 'n': [4]})['ok'] and not send({'op': 'del', 'n': 4, 'rev': 'x'})['ok'] and not send({'n': 4, 'rev': 'x', 'body': 'x'})['ok'], '다른 카테고리는 읽기 · 지우기 · 고치기 안 됨')
r = send({'n': 20, 'rev': s0['rev'], 'body': s0['body'] + '\n추가 줄\n![새](img:front)', 'images': img}); e = db()['posts'][0]
bd = V.read_bytes(P('data/post/lab/site.txt')).decode()
ok(r['act'] == 'edit' and '추가 줄' in bd and 'https://x.y/z.png' in bd and '](data/images/' in bd.split('[새')[1] and e['title'] == '사이트글' and e['au'] == 'x' and 'br' not in e, '사이트에서 쓴 글 고치기 · 안 보낸 칸 그대로')
ok('바뀐 글' in send({'n': 20, 'rev': s0['rev'], 'body': '덮기'})['error'] and not send({'n': 20, 'body': '덮기'})['ok'] and '추가 줄' in V.read_bytes(P('data/post/lab/site.txt')).decode(), '예전 rev · rev 없음은 거부')
r2 = send({'n': 20, 'rev': r['rev'], 'title': '새 제목'}); ok(r2['ok'] and db()['posts'][0]['title'] == '새 제목' and V.read_bytes(P('data/post/lab/site.txt')).decode() == bd, '제목만 고치기 · 본문 그대로')
ok(not send({'n': 20, 'rev': r['rev'], 'body': bd + '덮기'})['ok'], '사용자가 제목만 바꿔도 예전 rev 거부')
ok(not send({'n': 20, 'rev': r2['rev'], 'body': '![x](https://evil/x.png)'})['ok'], '새 바깥 사진 거부')
ok(send({'n': 20, 'rev': r['rev'], 'title': '새 제목', 'body': bd})['act'] == 'same', '다시 돌아도 한 번')
ok(not send({'op': 'del', 'n': 20, 'rev': r['rev']})['ok'] and len(db()['posts']) == 3, '지우기도 예전 rev 거부')
r = send({'op': 'del', 'n': 20, 'rev': r2['rev']}); t = V.read_json(P('data/trash.json'))['items'][-1]
ok(r['act'] == 'del' and len(db()['posts']) == 2 and t['path'] == 'data/posts.json' and t['key'] == 'posts' and t['item']['id'] == 'lab/site' and t['files'] == ['data/post/lab/site.txt'] and os.path.exists(P('data/post/lab/site.txt')) and V.is_sealed(open(P('data/trash.json'), 'rb').read()), '지우기 = 휴지통 (본문 남음 · 잠김)')
ok(send({'op': 'del', 'n': 20, 'rev': r2['rev']})['ok'] and len(V.read_json(P('data/trash.json'))['items']) == 2, '두 번 지워도 한 번')
lab = lambda: V.read_json(P('data/lab.json'))
w = ask({'op': 'list'})['lab']['wafers'][0]
r = send({'op': 'row', 'kind': 'wafers', 'id': 'w1', 'rev': w['rev'], 'set': {'st': 'done'}})
ok(r['ok'] and lab()['wafers'][0]['st'] == 'done' and lab()['wafers'][0]['steps'][0]['t'] == 'Ashing' and 'rev' not in lab()['wafers'][0] and lab()['memo'] == '기준', '웨이퍼 고치기')
ok(not send({'op': 'row', 'kind': 'wafers', 'id': 'w1', 'rev': w['rev'], 'set': {'st': 'bad'}})['ok'], '웨이퍼도 예전 rev 거부')
r3 = send({'op': 'row', 'kind': 'wafers', 'set': {'no': '#30', 'kind': 'rs', 'steps': [{'d': '12/24', 't': 'PI'}]}})
ok(r3['ok'] and lab()['wafers'][1]['no'] == '30' and lab()['wafers'][1]['st'] == '' and not send({'op': 'row', 'kind': 'wafers', 'set': {'no': '30', 'memo': 'z'}})['ok'], '웨이퍼 넣기 · 같은 번호 거부')
ok(not send({'op': 'row', 'kind': 'wafers', 'id': r3['id'], 'rev': r3['rev'], 'set': {'no': '12'}})['ok'] and not send({'op': 'row', 'kind': 'tools', 'set': {'name': 'x', 'url': 'javascript:1'}})['ok'] and not send({'op': 'row', 'kind': 'memo', 'set': {'a': 'b'}})['ok'] and not send({'op': 'row', 'kind': 'tools', 'set': {'name': 'x', 'id': 'q'}})['ok'], '번호 겹침 · 이상한 주소 · 모르는 칸 거부')
r = send({'op': 'rowdel', 'kind': 'tools', 'id': 't1', 'rev': a['lab']['tools'][0]['rev'] if 'lab' in a else ask({'op': 'list'})['lab']['tools'][0]['rev']})
ok(r['ok'] and lab()['tools'] == [] and V.read_json(P('data/trash.json'))['items'][-1]['key'] == 'tools', '장비 지우기 = 휴지통')
w = lab()['wafers'][1]; rv = lambda i: ask({'op': 'list'})['lab']['wafers'][i]['rev']
r = send({'op': 'row', 'kind': 'wafers', 'id': w['id'], 'rev': rv(1), 'set': {'no': '31', 'old': '#30', 'img': [{'u': 'img:a', 'd': '12/24'}]}, 'images': [dict(img[0], name='a')]}); w = lab()['wafers'][1]
ok(r['ok'] and w['old'] == '#30' and w['img'][0]['d'] == '12/24' and V.is_sealed(open(P(w['img'][0]['u']), 'rb').read()) and b'SECRETCAM' not in V.read_bytes(P(w['img'][0]['u'])), '웨이퍼 사진 · 이전 번호 (잠김 · 메타데이터 없음)')
a = ask({'op': 'list', 'wafer': '31'}); ok(list(a['images']) == [w['img'][0]['u']] and 'images' not in ask({'op': 'list', 'wafer': '12'}), '웨이퍼 사진 읽기')
ok(not send({'op': 'row', 'kind': 'wafers', 'id': w['id'], 'rev': rv(1), 'set': {'img': [{'u': 'data/images/aa11.jpg'}]}})['ok'] and not send({'op': 'row', 'kind': 'wafers', 'id': w['id'], 'rev': rv(1), 'set': {'st': 'on'}, 'images': img})['ok'], '남의 사진 · 안 쓴 사진 거부')
r = send({'op': 'row', 'kind': 'wafers', 'id': w['id'], 'rev': rv(1), 'set': {'st': 'on'}}); ok(r['ok'] and lab()['wafers'][1]['img'] == w['img'], '다른 칸 고쳐도 사진 그대로')
send({'op': 'rowdel', 'kind': 'wafers', 'id': w['id'], 'rev': rv(1)}); t = V.read_json(P('data/trash.json'))['items'][-1]; ok(t['files'] == [w['img'][0]['u']] and os.path.exists(P(t['files'][0])), '웨이퍼 지우면 사진도 휴지통에 같이')
r = send({'op': 'row', 'kind': 'wafers', 'set': {'no': '7 (이전 #11)'}}); w = lab()['wafers'][-1]; ok(r['ok'] and w['no'] == '7' and w['old'] == '#11', '번호 칸에 이전 번호까지 적으면 나눠 넣음')
ok(not send({'op': 'wipe'})['ok'], '모르는 op 거부')
# 보내는 쪽 도구: 저장소 안에는 안 풂 · 풀면 키 지움
os.environ['LAB_KEYS'] = client.KEYS = R + '/keys'; os.makedirs(client.KEYS); me = MC.X25519PrivateKey.generate(); nm = 'ab' * 12
send({'op': 'read', 'images': True}, me=me); shutil.copy(P('.lab/out/test%05d.json' % c[0]), P('.lab/out/%s.json' % nm)); open(R + '/keys/%s.pem' % nm, 'w').write(MC.private_pem(me)); client.HERE, client.ROOT = P('.lab'), os.path.realpath(P('.lab'))
try:
    client.open_reply(nm, P('.lab/x'), MC.public_pem(bot)); ok(False, '저장소 안 거부')
except SystemExit as er:
    ok('저장소 밖' in str(er), '저장소 안에는 안 풂')
z = client.open_reply(nm, R + '/plain', MC.public_pem(bot)); ok(z['notes'] == 1 and not os.listdir(R + '/keys') and json.load(open(z['file']))['notes'][0]['body'], '답 풀기 · 쓴 키는 지움')
f = P('.lab/out/test00001.json'); j = json.load(open(f)); j['at'] -= 4 * 86400; json.dump(j, open(f, 'w')); send({'ping': True})
ok(not os.path.exists(f), '사흘 지난 결과 지움')
shutil.rmtree(R)
print('모두 통과', N[0])
