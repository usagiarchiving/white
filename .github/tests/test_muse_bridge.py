"""Muse 봇 다리 시험 (가짜 white + 가짜 데이터 저장소 · 진짜 bang 엔진 store.py)

  python .github/tests/test_muse_bridge.py [store.py 경로]
  store.py 를 안 주면 raw.githubusercontent.com/lovebullets/bang/main/store.py 를 받음.
진짜 Muse 비밀키는 없으니 시험용 키쌍을 새로 만들어 씀. 아무 데도 올리지 않음.
"""
import base64
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.abspath(os.path.join(HERE, '..', 'scripts'))
sys.path.insert(0, SRC)
import muse_crypto as MC  # noqa: E402
from cryptography.hazmat.primitives.asymmetric.x25519 import X25519PrivateKey  # noqa: E402
from cryptography.hazmat.primitives.ciphers.aead import AESGCM  # noqa: E402

N = [0]


def ok(c, msg):
    N[0] += 1
    if not c:
        raise SystemExit('실패: ' + msg)
    print('ok', N[0], msg)


def sh(*a, cwd=None, env=None, check=True):
    r = subprocess.run(list(a), cwd=cwd, env=env, capture_output=True, text=True)
    if check and r.returncode:
        raise SystemExit(f'{a} 실패\n{r.stdout}\n{r.stderr}')
    return r


class World:
    def __init__(self, engine):
        self.t = tempfile.mkdtemp(prefix='musebr-')
        self.root = os.path.join(self.t, 'white')
        R = self.root
        os.makedirs(os.path.join(R, '.github', 'scripts'))
        os.makedirs(os.path.join(R, '.github', '_engine'))
        for f in ('vault.py', 'muse_crypto.py', 'muse_bridge.py'):
            shutil.copy(os.path.join(SRC, f), os.path.join(R, '.github', 'scripts', f))
        shutil.copy(engine, os.path.join(R, '.github', '_engine', 'store.py'))
        self.vkey = base64.urlsafe_b64encode(os.urandom(32)).decode().rstrip('=')
        self.env = dict(os.environ, VAULT_KEY=self.vkey, STORE_CODE_DIR=R, DATA_TOKEN='x', MUSE_CMD='')
        self.env.pop('PYTHONPATH', None)
        with open(os.path.join(R, 'vault.json'), 'w') as f:
            json.dump({'v': 1, 'check': 'x'}, f)
        # 키: 봇 · 시험용 Muse · 시험 키(읽기만) · 낯선 키
        self.bot, self.muse, self.tester, self.stranger = (X25519PrivateKey.generate() for _ in range(4))
        os.makedirs(os.path.join(R, '.muse'))
        open(os.path.join(R, '.muse', 'bot.pub.pem'), 'w').write(MC.public_pem(self.bot))
        open(os.path.join(R, '.muse', 'muse.pub.pem'), 'w').write(MC.public_pem(self.muse))
        open(os.path.join(R, '.muse', 'test-claude.pub.pem'), 'w').write(MC.public_pem(self.tester))
        shutil.copy(os.path.join(SRC, '..', '..', '.muse', 'VERSION'), os.path.join(R, '.muse', 'VERSION'))
        self.env['MUSE_BRIDGE_KEY'] = MC.private_pem(self.bot)
        # 데이터 저장소 (가짜 원격 + _data 에 받아 둔 것)
        self.remote = os.path.join(self.t, 'remote', 'white-minjung-1.git')
        sh('git', 'init', '-q', '--bare', '-b', 'main', self.remote)
        seed = os.path.join(self.t, 'seed')
        sh('git', 'clone', '-q', self.remote, seed)
        for a in (('config', 'user.name', 't'), ('config', 'user.email', 't@t')):
            sh('git', *a, cwd=seed)
        open(os.path.join(seed, 'README.md'), 'w').write('x\n')
        sh('git', 'add', '-A', cwd=seed)
        sh('git', 'commit', '-q', '-m', 'init', cwd=seed)
        sh('git', 'push', '-q', 'origin', 'HEAD:main', cwd=seed)
        self.data = os.path.join(R, '_data', 'white-minjung-1')
        sh('git', 'clone', '-q', self.remote, self.data)
        for a in (('config', 'user.name', 't'), ('config', 'user.email', 't@t')):
            sh('git', *a, cwd=self.data)
        sys.path.insert(0, os.path.join(R, '.github', 'scripts'))
        os.environ.update(VAULT_KEY=self.vkey, STORE_CODE_DIR=R)
        import importlib
        import vault
        importlib.reload(vault)
        self.vault = vault
        assert vault.ROOT == R
        paths = ['data/todos.json', 'diary/memos.json', 'myhome/myhome.json', 'diary/calendar.json', 'minjung/minjung.json', 'diary/diary.json']
        S = {'v': 2, 'owner': 'usagiarchiving', 'kinds': {'minjung': {'prefix': 'white-minjung-', 'cur': 1, 'repos': [{'n': 1, 'from': '0000-00'}]}},
             'paths': [{'from': x, 'kind': 'minjung', 'to': x} for x in paths]}
        self.write('data/stores.json', S, sealed=True)
        # 처음 기록 (옛 white 자리 · 데이터 저장소엔 아직 없음 → 처음 쓸 때 옮겨짐)
        self.write('data/todos.json', [{'id': 1, 'content': '옛 할 일', 'category': 'red', 'is_completed': False, 'target_date': '2026-12-01', 'order': 1, 'subtasks': []},
                                       {'id': 2, 'content': '끝난 일', 'category': 'gray', 'done': True, 'date': '2020-01-01', 'doneDate': '2020-01-02', 'order': 2}], sealed=True)
        self.write('diary/memos.json', {'tabs': [{'id': 'tb1', 'name': '기본'}, {'id': 'tb2', 'name': '공부'}],
                                        'items': [{'id': 'm1', 'tab': 'tb1', 'html': '첫 <b>메모</b>', 'date': '2026-12-01', 'time': '10:00'}]}, sealed=True)
        self.write('myhome/myhome.json', {'version': 1, 'updated_at': 'x', 'shopping': [{'id': 'sm1', 'name': '우유', 'tag': '마트', 'done': False}], 'notes': []}, sealed=True)
        self.write('diary/calendar.json', {'updated_at': 'u', 'events': [{'id': 'c1', 'title': '병원', 'date': '2026-12-21', 'endDate': '2026-12-21', 'start': '09:00'},
                                                                        {'id': 'c2', 'title': '먼 일정', 'date': '2027-06-01'}]}, sealed=True)
        self.write('minjung/minjung.json', {'version': 1, 'updated_at': 'x', 'settings': {},
                   'condition': [{'id': 'cd_cook_2026-12-01_dinner', 'type': 'meal', 'date': '2026-12-01', 'time': '19:00', 'slot': 'dinner', 'memo': '찌개', 'from': 'myhome-cook'},
                                 {'type': 'mood', 'date': '2026-12-01', 'time': '20:00', 'mood': 'good'}],
                   'diary': [{'date': '2026-12-01', 'time': '23:00', 'title': '옛 일기', 'body': 'id 없는 옛 글'},
                             {'id': 'dyphoto', 'date': '2026-12-01', 'time': '22:00', 'body': '사진\n![](minjung/images/diary/a.jpg)', 'imgs': ['minjung/images/diary/a.jpg']}]}, sealed=True)

    def write(self, rel, obj, sealed=False):
        f = os.path.join(self.root, rel)
        os.makedirs(os.path.dirname(f), exist_ok=True)
        b = json.dumps(obj, ensure_ascii=False).encode()
        if sealed:
            k = base64.urlsafe_b64decode(self.vkey + '=' * (-len(self.vkey) % 4))
            iv = os.urandom(12)
            b = b'WENC1.' + base64.b64encode(iv + AESGCM(k).encrypt(iv, b, None)) + b'\n'
        open(f, 'wb').write(b)

    def read(self, rel):
        return self.vault.read_json(os.path.join(self.root, rel))

    def raw(self, rel):
        return open(os.path.join(self.root, rel), 'rb').read()

    def cmd(self, ops, sender=None, cid=None, exp=None, to=None):
        cid = cid or base64.urlsafe_b64encode(os.urandom(12)).decode().rstrip('=')
        body = {'id': cid, 'exp': exp if exp is not None else int(time.time()) + 600, 'ops': ops}
        return cid, MC.seal_json(body, 'cmd', sender or self.muse, to or self.bot.public_key())

    def run(self, envs=(), dispatch=None):
        ind = os.path.join(self.t, 'in')
        shutil.rmtree(ind, ignore_errors=True)
        os.makedirs(ind)
        os.makedirs(os.path.join(self.root, '.muse', 'in'), exist_ok=True)
        for i, e in enumerate(envs):
            txt = e if isinstance(e, str) else json.dumps(e)
            open(os.path.join(self.root, '.muse', 'in', f'c{i}.json'), 'w').write(txt)
            open(os.path.join(ind, f'c{i}.json'), 'w').write(txt)
        env = dict(self.env, MUSE_CMD=json.dumps(dispatch) if dispatch else '')
        self.journal = os.path.join(self.t, 'j.json')
        r = sh(sys.executable, '-I', os.path.join(self.root, '.github', 'scripts', 'muse_bridge.py'), 'run', ind, self.journal, env=env)
        self.vault._S[0] = None
        return r.stdout + r.stderr

    def result(self, cid, key=None):
        import muse_bridge as B
        rid = B.rid_of(cid)
        d = os.path.join(self.root, '.muse', 'out')
        fs = sorted(f for f in os.listdir(d) if f.endswith(rid + '.json')) if os.path.isdir(d) else []
        if not fs:
            return None
        return MC.open_json(json.load(open(os.path.join(d, fs[-1]))), 'res', key or self.muse, self.bot.public_key())

    def push(self):
        r = sh(sys.executable, '-I', os.path.join(self.root, '.github', 'scripts', 'vault.py'), 'data-push', 'Muse 다리', env=self.env, check=False)
        return r.returncode


def main():
    engine = sys.argv[1] if len(sys.argv) > 1 else None
    if not engine:
        engine = os.path.join(tempfile.mkdtemp(prefix='eng-'), 'store.py')
        urllib.request.urlretrieve('https://raw.githubusercontent.com/lovebullets/bang/main/store.py', engine)
    W = World(engine)
    sys.path.insert(0, SRC)
    SECRET = '비밀할일문구'

    # --- 봉투
    e = MC.seal_json({'a': 1}, 'cmd', W.muse, W.bot.public_key())
    ok(MC.open_json(e, 'cmd', W.bot, W.muse.public_key()) == {'a': 1}, '봉투 열기')
    for k, v in (('ct', base64.b64encode(b'x' * 40).decode()), ('typ', 'res'), ('from', '0' * 16)):
        bad = dict(e, **{k: v})
        try:
            MC.open_json(bad, 'cmd', W.bot, W.muse.public_key())
            ok(False, '고친 봉투 ' + k)
        except MC.EnvelopeError:
            ok(True, '고친 봉투 거부 ' + k)
    try:
        MC.open_json(e, 'cmd', W.bot, W.stranger.public_key())
        ok(False, '다른 보낸 사람')
    except MC.EnvelopeError:
        ok(True, '보낸 사람 확인 (지문)')
    forged = MC.seal_json({'a': 1}, 'cmd', W.stranger, W.bot.public_key())
    forged['from'] = e['from']
    try:
        MC.open_json(forged, 'cmd', W.bot, W.muse.public_key())
        ok(False, '지문만 바꾼 위조')
    except MC.EnvelopeError:
        ok(True, '지문만 바꾼 위조 거부 (고정 키 DH)')

    import muse_bridge as B0
    # --- 할 일 읽기 (처음 단계)
    cid, env = W.cmd([{'op': 'todos.list'}])
    out = W.run([env])
    r = W.result(cid)
    ok(r and r['ok'] and r['id'] == cid, '할 일 읽기 결과 ' + out.strip())
    items = r['results'][0]['data']['items']
    ok([x['id'] for x in items] == [1] and items[0]['done'] is False and items[0]['date'] == '2026-12-01', '옛 이름 바꿔 읽음 · 오래된 끝난 일 뺌')
    ok(not os.listdir(os.path.join(W.root, '.muse', 'in')), '받은 명령 파일 지움')
    ok('옛 할 일' not in out, '로그에 내용 없음')
    used = W.read('data/muse/used.json')
    ok(len(used['ids']) == 1 and cid not in json.dumps(used) and W.raw('data/muse/used.json').startswith(b'WENC1.'), '쓴 id 는 해시로 · 잠김')
    ok(W.push() == 0, '읽기만이면 데이터 저장소 안 바뀜')
    cid2, env2 = W.cmd([{'op': 'todos.list', 'all': True}])
    W.run([env2])
    ok(len(W.result(cid2)['results'][0]['data']['items']) == 2, 'all=true 면 전부')

    # --- 같은 명령 다시 · 만료 · 너무 긴 만료 · 낯선 키 · 시험 키
    used = W.read('data/muse/used.json')
    W.run([env])
    rr = W.result(cid)
    ok(rr and rr['ok'] and len([f for f in os.listdir(os.path.join(W.root, '.muse', 'out')) if B0.rid_of(cid) in f]) == 1, '재실행: 처음 결과 그대로 (덮지 않음)')
    lu = W.read('data/muse/used.json')
    ok(lu == used, '재실행: 다시 처리 안 함')
    import muse_bridge as B1
    for f in os.listdir(os.path.join(W.root, '.muse', 'out')):
        if B1.rid_of(cid) in f:
            os.remove(os.path.join(W.root, '.muse', 'out', f))
    W.run([env])
    rr = W.result(cid)
    ok(rr and not rr['ok'] and '이미 쓴' in rr['error'], '재실행 막음 (결과 없으면 알려 줌)')
    c3, e3 = W.cmd([{'op': 'bridge.ping'}], exp=int(time.time()) - 5)
    W.run([e3])
    ok('만료' in W.result(c3)['error'], '만료 거부')
    c4, e4 = W.cmd([{'op': 'bridge.ping'}], exp=int(time.time()) + 3 * 86400)
    W.run([e4])
    ok('24시간' in W.result(c4)['error'], '하루 넘는 만료 거부')
    c5, e5 = W.cmd([{'op': 'todos.add', 'content': 'x'}], sender=W.stranger)
    out = W.run([e5, 'not json'])
    ok(W.result(c5) is None and '거부 2' in out, '낯선 키 · 깨진 파일 거부 (결과 없음)')
    c6, e6 = W.cmd([{'op': 'todos.list'}, {'op': 'todos.add', 'content': 'x'}], sender=W.tester)
    W.run([e6])
    r6 = W.result(c6, key=W.tester)
    ok(r6 and not r6['ok'] and '읽기만' in r6['error'], '시험 키는 읽기만')
    c7, e7 = W.cmd([{'op': 'todos.list'}], sender=W.tester)
    W.run([e7])
    ok(W.result(c7, key=W.tester)['ok'], '시험 키 읽기 됨 (결과는 시험 키로 잠김)')

    # --- 쓰기: 할 일
    c, e = W.cmd([{'op': 'todos.add', 'content': SECRET, 'category': 'mint', 'subtasks': [{'content': '하위'}]},
                  {'op': 'todos.add', 'content': '두번째', 'date': '2026-12-25'}])
    out = W.run([e])
    r = W.result(c)
    ok(r['ok'], '할 일 추가 2개')
    t1, t2 = r['results'][0]['data']['item'], r['results'][1]['data']['item']
    ok(t1['category'] == 'mint' and t1['id'] != t2['id'] and t2['date'] == '2026-12-25', '할 일 칸')
    ok(SECRET not in out, '로그에 내용 없음 (쓰기)')
    dfile = os.path.join(W.data, 'data', 'todos.json')
    ok(os.path.exists(dfile) and open(dfile, 'rb').read().startswith(b'WENC1.'), '데이터 저장소에 잠겨서 씀')
    ok(W.push() == 10, '데이터 저장소 올림')
    log = sh('git', '--git-dir', W.remote, 'log', '-1', '--format=%s').stdout.strip()
    ok(log == 'Muse 다리', '커밋 메시지에 내용 없음')
    c, e = W.cmd([{'op': 'todos.edit', 'id': t1['id'], 'set': {'content': '고친 할 일', 'category': 'blue', 'quad': 2}},
                  {'op': 'todos.complete', 'id': t2['id']}])
    W.run([e])
    r = W.result(c)
    ok(r['ok'] and r['results'][0]['data']['item']['content'] == '고친 할 일' and r['results'][1]['data']['item']['done'], '할 일 고침 · 완료')
    L = W.read('data/todos.json')
    x2 = [x for x in L if x['id'] == t2['id']][0]
    ok(x2['doneDate'] and x2['doneAt'].endswith('+09:00'), '완료 날짜 · 시각')
    ok(all('is_completed' not in x for x in L), '옛 이름 정리됨')
    c, e = W.cmd([{'op': 'todos.edit', 'id': t1['id'], 'set': {'id': 5}}])
    W.run([e])
    ok('바꿀 수 없는' in W.result(c)['error'], '없는 칸 거부')
    c, e = W.cmd([{'op': 'todos.add', 'content': 'x', 'category': 'rainbow'}])
    W.run([e])
    ok('category' in W.result(c)['error'], '없는 색 거부')

    # --- 한 명령은 통째로 (중간에 실패하면 아무것도 안 바뀜)
    before = W.read('data/todos.json')
    c, e = W.cmd([{'op': 'todos.add', 'content': '반쯤'}, {'op': 'todos.delete', 'id': 999}])
    W.run([e])
    r = W.result(c)
    ok(not r['ok'] and 'ops[1]' in r['error'] and W.read('data/todos.json') == before, '실패하면 통째로 취소')

    # --- 삭제 → 휴지통 → 사이트에서 되살림 → 할 일로 돌아옴
    c, e = W.cmd([{'op': 'todos.delete', 'id': t1['id']}])
    W.run([e])
    ok(W.result(c)['ok'] and all(x['id'] != t1['id'] for x in W.read('data/todos.json')), '할 일 지움')
    T = W.read('data/trash.json')['items']
    ok(len(T) == 1 and T[0]['kind'] == '할 일' and T[0]['path'] == 'data/todo-restore.json' and T[0]['key'] == 'items' and T[0]['item']['id'] == t1['id'], '휴지통에 들어감')
    ok(W.raw('data/trash.json').startswith(b'WENC1.'), '휴지통 잠김')
    # trash.js restore 가 하는 일 흉내: path 의 key 배열에 item 넣기
    W.write('data/todo-restore.json', {'items': [T[0]['item']]}, sealed=True)
    out = W.run([])
    ok('되살린 할 일 1' in out and any(x['id'] == t1['id'] for x in W.read('data/todos.json')), '되살린 할 일 돌아옴')
    ok(W.read('data/todo-restore.json') == {'items': []}, '머무는 파일 비움')
    W.write('data/todo-restore.json', {'items': [T[0]['item']]}, sealed=True)
    W.run([])
    ok(sum(x['id'] == t1['id'] for x in W.read('data/todos.json')) == 1, '두 번 되살려도 하나')

    # --- 메모
    c, e = W.cmd([{'op': 'memos.add', 'text': '줄1\n<줄2>', 'tab': 'tb2', 'title': '제목'}, {'op': 'memos.list', 'tab': 'tb2'}])
    W.run([e])
    r = W.result(c)
    m = r['results'][0]['data']['item']
    ok(r['ok'] and m['text'] == '줄1\n<줄2>' and r['results'][1]['data']['total'] == 1, '메모 추가 · 읽기')
    M = W.read('diary/memos.json')
    ok(M['items'][0]['html'] == '줄1<br>&lt;줄2&gt;' and M['items'][0]['id'] == m['id'], '메모는 html 로 · 맨 앞')
    c, e = W.cmd([{'op': 'memos.edit', 'id': m['id'], 'set': {'text': '고침'}}, {'op': 'memos.edit', 'id': 'm1', 'set': {'text': 'x'}}])
    W.run([e])
    ok('꾸민 메모' in W.result(c)['error'], '꾸민 메모는 글 못 바꿈')
    c, e = W.cmd([{'op': 'memos.edit', 'id': m['id'], 'set': {'text': '고침', 'title': ''}}, {'op': 'memos.delete', 'id': 'm1'}])
    W.run([e])
    ok(W.result(c)['ok'], '메모 고침 · 지움')
    M = W.read('diary/memos.json')
    ok(len(M['items']) == 1 and 'title' not in M['items'][0], '메모 결과')
    T = W.read('data/trash.json')['items']
    ok(T[-1]['kind'] == '메모' and T[-1]['path'] == 'diary/memos.json' and T[-1]['item']['id'] == 'm1', '메모 휴지통 (사이트 되살리기 그대로)')

    # --- 장바구니 · 현관 · 달력 · 컨디션 · 일기
    c, e = W.cmd([{'op': 'cart.add', 'name': '계란', 'tag': '마트'}, {'op': 'cart.delete', 'id': 'sm1'}, {'op': 'cart.list'},
                  {'op': 'entrance.add', 'body': '택배 경비실', 'title': '택배'}, {'op': 'entrance.list'},
                  {'op': 'calendar.list', 'from': '2026-12-20', 'to': '2026-12-31'},
                  {'op': 'condition.add', 'type': 'mood', 'mood': 'tired', 'memo': '졸림'},
                  {'op': 'condition.add', 'type': 'medicine', 'meds': ['비타민C']},
                  {'op': 'diary.add', 'text': '오늘 한 줄'}, {'op': 'day.get'}])
    W.run([e])
    r = W.result(c)
    ok(r['ok'], '나머지 명령 한 번에 ' + (r.get('error') or ''))
    d = [x['data'] for x in r['results']]
    ok([x['name'] for x in d[2]['items']] == ['계란'], '장바구니 추가 · 지움')
    ok(d[4]['items'][0]['body'] == '택배 경비실', '현관 메모')
    ok([x['id'] for x in d[5]['events']] == ['c1'], '달력 기간')
    ok(len(d[9]['condition']) == 2 and len(d[9]['diary']) == 1 and d[8]['item']['body'] == '오늘 한 줄', '오늘 컨디션 · 일기')
    ok(d[7]['item']['name'] == '비타민C', '약 이름')
    H = W.read('myhome/myhome.json')
    ok(H['updated_at'] != 'x', 'updated_at 바뀜')
    ok(W.read('data/trash.json')['items'][-1]['kind'] == '장보기', '장보기 휴지통')
    nid_ = d[3]['item']['id']
    c, e = W.cmd([{'op': 'entrance.edit', 'id': nid_, 'set': {'body': '택배 찾음', 'title': '', 'date': '2026-12-21'}}, {'op': 'entrance.list'}])
    W.run([e])
    r = W.result(c)
    it = r['results'][0]['data']['item']
    ok(r['ok'] and it['body'] == '택배 찾음' and 'title' not in it and it['date'] == '2026-12-21', '현관 메모 고침')
    c, e = W.cmd([{'op': 'entrance.edit', 'id': nid_, 'set': {'at': 'x'}}])
    W.run([e])
    ok('바꿀 수 없는' in W.result(c)['error'], '현관 메모 없는 칸 거부')
    c, e = W.cmd([{'op': 'entrance.delete', 'id': nid_}, {'op': 'entrance.list'}])
    W.run([e])
    r = W.result(c)
    ok(r['ok'] and r['results'][0]['data']['deleted'] == [nid_] and r['results'][1]['data']['items'] == [], '현관 메모 지움')
    T = W.read('data/trash.json')['items'][-1]
    ok(T['kind'] == '메모' and T['path'] == 'myhome/myhome.json' and T['key'] == 'notes' and T['item']['id'] == nid_ and T['item']['body'] == '택배 찾음', '현관 메모 휴지통 (사이트 되살리기 그대로)')
    c, e = W.cmd([{'op': 'entrance.delete', 'id': 'nm-none'}])
    W.run([e])
    ok('찾지 못했' in W.result(c)['error'], '없는 현관 메모 지우기 거부')
    c, e = W.cmd([{'op': 'entrance.delete', 'id': nid_}], sender=W.tester)
    W.run([e])
    ok('읽기만' in W.result(c, key=W.tester)['error'], '시험 키는 현관 메모 못 지움')
    # --- 일기 · 컨디션 고치기 · 지우기, 장바구니 고치기
    c, e = W.cmd([{'op': 'day.get', 'date': '2026-12-01'}])
    W.run([e])
    d0 = W.result(c)['results'][0]['data']
    ok(all(x.get('id') for x in d0['condition'] + d0['diary']), 'day.get: id 없던 옛 기록에도 id')
    c, e = W.cmd([{'op': 'day.get', 'date': '2026-12-01'}])
    W.run([e])
    d1 = W.result(c)['results'][0]['data']
    ok([x['id'] for x in d1['condition'] + d1['diary']] == [x['id'] for x in d0['condition'] + d0['diary']], 'day.get: 다음에도 같은 id')
    old_dy = [x for x in d1['diary'] if x.get('title') == '옛 일기'][0]['id']
    old_cd = [x for x in d1['condition'] if x['type'] == 'mood'][0]['id']
    diary_id, mood_id, med_id = d[8]['item']['id'], d[6]['item']['id'], d[7]['item']['id']
    c, e = W.cmd([{'op': 'diary.edit', 'id': diary_id, 'set': {'text': '고친 일기', 'title': '제목', 'tags': ['기분'], 'time': '23:30'}},
                  {'op': 'condition.edit', 'id': mood_id, 'set': {'mood': 'sad', 'memo': ''}},
                  {'op': 'condition.edit', 'id': med_id, 'set': {'meds': [], 'other': '타이레놀'}},
                  {'op': 'condition.edit', 'id': old_cd, 'set': {'date': '2026-12-02'}},
                  {'op': 'diary.edit', 'id': old_dy, 'set': {'text': '고친 옛 글'}}])
    W.run([e])
    r = W.result(c)
    dd = [x['data']['item'] for x in r['results']] if r['ok'] else []
    ok(r['ok'] and dd[0]['body'] == '고친 일기' and dd[0]['tags'] == ['기분'] and dd[0]['time'] == '23:30', '일기 고침 ' + str(r.get('error', '')))
    ok(dd[1]['mood'] == 'sad' and 'memo' not in dd[1] and dd[2]['name'] == '타이레놀' and 'meds' not in dd[2], '컨디션 고침 (type 별 칸)')
    ok(dd[3]['date'] == '2026-12-02' and dd[4]['body'] == '고친 옛 글', 'id 붙인 옛 기록도 고침')
    for bad_set, word in (({'slot': 'lunch'}, '바꿀 수 없는'), ({'mood': 'xx'}, 'mood'), ({'type': 'meal'}, '바꿀 수 없는'), ({'time': '25'}, 'HH:MM')):
        c, e = W.cmd([{'op': 'condition.edit', 'id': mood_id, 'set': bad_set}])
        W.run([e])
        ok(word in (W.result(c).get('error') or ''), '컨디션 고침 검사 ' + json.dumps(bad_set))
    c, e = W.cmd([{'op': 'condition.edit', 'id': med_id, 'set': {'other': ''}}])
    W.run([e])
    ok('meds 나 other' in W.result(c)['error'], '약 기록이 비면 거부')
    c, e = W.cmd([{'op': 'diary.edit', 'id': 'dyphoto', 'set': {'text': 'x'}}])
    W.run([e])
    ok('사진' in W.result(c)['error'], '사진 든 일기 글은 못 바꿈')
    c, e = W.cmd([{'op': 'condition.edit', 'id': 'cd_cook_2026-12-01_dinner', 'set': {'memo': 'x'}}])
    W.run([e])
    ok('마이홈 요리' in W.result(c)['error'], '마이홈 요리에서 온 식사는 못 고침')
    before = W.read('minjung/minjung.json')
    c, e = W.cmd([{'op': 'diary.delete', 'id': diary_id}, {'op': 'condition.delete', 'id': 'nope'}])
    W.run([e])
    ok('찾지 못했' in W.result(c)['error'] and W.read('minjung/minjung.json') == before, '없는 id 면 통째로 취소')
    sh_id = W.read('myhome/myhome.json')['shopping'][0]['id']
    c, e = W.cmd([{'op': 'diary.delete', 'id': diary_id}, {'op': 'condition.delete', 'id': mood_id}, {'op': 'diary.delete', 'id': 'dyphoto'},
                  {'op': 'cart.edit', 'id': sh_id, 'set': {'name': '계란 30구', 'tag': '쿠팡'}}])
    W.run([e])
    r = W.result(c)
    ok(r['ok'] and r['results'][0]['data'] == {'deleted': [diary_id]} and r['results'][1]['data'] == {'deleted': [mood_id]}, '일기 · 컨디션 지움 {deleted}')
    ok(r['results'][3]['data']['item']['name'] == '계란 30구' and r['results'][3]['data']['item']['tag'] == '쿠팡', '장바구니 고침 {item}')
    T = W.read('data/trash.json')['items']
    td = {x['kind']: x for x in T[-3:]}
    ok(td['일기']['path'] == 'minjung/minjung.json' and td['일기']['key'] == 'diary' and td['컨디션']['key'] == 'condition'
       and td['컨디션']['item']['id'] == mood_id, '일기 · 컨디션 휴지통 (원래 자리로 되살림)')
    M = W.read('minjung/minjung.json')
    ok(all(x['id'] not in (diary_id, 'dyphoto') for x in M['diary']) and all(x['id'] != mood_id for x in M['condition']), '지워짐')
    c, e = W.cmd([{'op': 'cart.edit', 'id': sh_id, 'set': {'price': 3}}])
    W.run([e])
    ok('바꿀 수 없는' in W.result(c)['error'], '장바구니 없는 칸 거부')
    # 장바구니 완료 (ver 7): cart.complete · cart.edit set.done
    c, e = W.cmd([{'op': 'cart.complete', 'id': sh_id}])
    W.run([e])
    it = W.result(c)['results'][0]['data']['item']
    x = [y for y in W.read('myhome/myhome.json')['shopping'] if y['id'] == sh_id][0]
    ok(it['done'] is True and it.get('done_at') and x['done'] is True and x['done_at'] == it['done_at'], 'cart.complete → done · done_at')
    c, e = W.cmd([{'op': 'cart.complete', 'id': sh_id, 'done': False}])
    W.run([e])
    x = [y for y in W.read('myhome/myhome.json')['shopping'] if y['id'] == sh_id][0]
    ok(x['done'] is False and 'done_at' not in x and 'done_at' not in W.result(c)['results'][0]['data']['item'], 'cart.complete done:false → 완료 취소 · done_at 지움')
    c, e = W.cmd([{'op': 'cart.edit', 'id': sh_id, 'set': {'done': True, 'name': '계란 한 판'}}])
    W.run([e])
    x = [y for y in W.read('myhome/myhome.json')['shopping'] if y['id'] == sh_id][0]
    ok(x['done'] is True and x.get('done_at') and x['name'] == '계란 한 판', 'cart.edit set.done true → done_at')
    c, e = W.cmd([{'op': 'cart.edit', 'id': sh_id, 'set': {'done': False}}])
    W.run([e])
    x = [y for y in W.read('myhome/myhome.json')['shopping'] if y['id'] == sh_id][0]
    ok(x['done'] is False and 'done_at' not in x, 'cart.edit set.done false → done_at 지움')
    before = W.read('myhome/myhome.json')
    c, e = W.cmd([{'op': 'cart.complete', 'id': sh_id, 'done': 'yes'}])
    W.run([e])
    ok('true · false' in W.result(c)['error'] and W.read('myhome/myhome.json') == before, 'done 이 참거짓 아니면 거부')
    c, e = W.cmd([{'op': 'cart.complete', 'id': sh_id}, {'op': 'cart.complete', 'id': 'nope'}])
    W.run([e])
    ok('찾지 못했' in W.result(c)['error'] and W.read('myhome/myhome.json') == before, '없는 id 면 통째로 취소')
    c, e = W.cmd([{'op': 'day.get', 'date': '2026-12-01'}], sender=W.tester)
    W.run([e])
    ok(W.result(c, key=W.tester)['ok'], '시험 키 day.get 됨')
    # --- 시온: Muse 기록은 깨우지 않음 · 지운 컨디션의 🐰 줄은 뺌 · ver
    c, e = W.cmd([{'op': 'condition.add', 'type': 'mood', 'mood': 'okay', 'memo': '시온 시험'}, {'op': 'bridge.ping'}])
    W.run([e])
    r = W.result(c)
    cid_ = r['results'][0]['data']['item']['id']
    J = json.load(open(W.journal))
    ok(J['tell'] == [] and r['ver'] == int(open(os.path.join(W.root, '.muse', 'VERSION')).read().split()[0]) == r['results'][1]['data']['ver'] > 0, 'Muse 기록은 시온을 안 깨움 · 결과 · ping 에 ver')
    W.write('minjung/letters.json', {'status': {'talk': [
        {'id': 'h1', 'from': 'me', 'kind': 'act', 'src': 'record', 'rk': 'cond', 'cid': cid_, 'text': '🩺 기분'},
        {'id': 'h2', 'from': 'ai', 're': 'h1', 'text': '괜찮아?'}, {'id': 'h3', 'from': 'me', 'text': '다른 말'}]}}, sealed=True)
    c, e = W.cmd([{'op': 'condition.delete', 'id': cid_}])
    W.run([e])
    flag = os.path.join(W.t, 'told')
    out = sh(sys.executable, '-I', os.path.join(W.root, '.github', 'scripts', 'muse_bridge.py'), 'announce', W.journal, flag, env=W.env).stdout
    talk = W.read('minjung/letters.json')['status']['talk']
    ok([x['id'] for x in talk] == ['h3'] and not os.path.exists(flag), '지운 컨디션의 🐰 줄 + 시온 반응 뺌 · letter.yml 안 부름 ' + out.strip())
    sh(sys.executable, '-I', os.path.join(W.root, '.github', 'scripts', 'muse_bridge.py'), 'announce', W.journal, flag, env=W.env)
    ok([x['id'] for x in W.read('minjung/letters.json')['status']['talk']] == ['h3'], 'announce 다시 해도 같음')
    # --- 읽기만: 다이어리 화면 · 김민정 · Library · 마이홈 카드 · 휴지통 · 하루 결산
    import muse_bridge as B2
    tdy = B2.today()
    vw = lambda rel, obj: (setattr(W.vault, '_S', [None]) or W.vault.write_json(os.path.join(W.root, rel), obj))
    vw('diary/diary.json', {'days': {tdy: {'memo': '칸 메모', 'photo': 'diary/photos/a.jpg', 'color': 'pink'}, '2020-01-01': {'memo': '옛'}},
                            'mood': {tdy[:7]: '이달의 한 줄'}, 'goals': {tdy[:7]: [{'id': 'g1', 'text': '운동 10번', 'done': True, 'at': tdy + 'T10:00:00+09:00'}]},
                            'bucket': [{'id': 'b1', 'text': '오로라', 'done': False}], 'ddays': [{'id': 'd1', 'title': '생일', 'date': '2027-03-01'}]})
    M = W.read('minjung/minjung.json')
    M.update(hp=[{'id': 'hp1', 'date': tdy, 'time': '09:00', 'v': 3}], beauty=[{'id': 'bt1', 'date': tdy, 'time': '23:00', 'slot': 'night', 'steps': ['토너']}],
             outfit=[{'id': 'of1', 'date': tdy, 'time': '10:00', 'img': 'minjung/images/outfit/x.jpg', 'memo': '니트'}],
             library=[{'id': 'lb1', 'type': 'book', 'title': '책', 'cover': 'https://img/x.jpg', 'status': 'now', 'date': tdy, 'time': '21:00'}],
             lines=[{'id': 'ln1', 'date': tdy, 'text': '혼잣말'}], quests=[{'id': 'q1', 'kind': 'daily', 'title': '이부자리'}], quest_log={tdy: {'q1': '08:10'}})
    vw('minjung/minjung.json', M)
    H = W.read('myhome/myhome.json')
    H.update(objects={'sink': {'name': '싱크대', 'act': '설거지', 'emoji': '🫧'}}, log={'sink': {tdy: {'count': 2, 'done': True, 'memo': '다 함', 'at': tdy + 'T21:40:00+09:00'}}})
    vw('myhome/myhome.json', H)
    T = W.read('data/trash.json')
    T['items'].append({'id': 'tmsg', 'kind': '메시지', 'title': '시온', 'text': '비밀 대화', 'path': 'minjung/letters.json', 'key': 'chat', 'item': {}})
    W.write('data/trash.json', T, sealed=True)
    c, e = W.cmd([{'op': 'diary.board'}, {'op': 'me.get'}, {'op': 'library.list'}, {'op': 'myhome.log'}, {'op': 'trash.list'}, {'op': 'receipt.get'}], sender=W.tester)
    W.run([e])
    r = W.result(c, key=W.tester)
    ok(r and r['ok'], '읽기 명령 6개 (시험 키로도 됨) ' + str((r or {}).get('error', '')))
    bd, me, lib, mh, tr, rc = [x['data'] for x in r['results']]
    ok(bd['mood'] == '이달의 한 줄' and bd['goals'][0]['text'] == '운동 10번' and list(bd['days']) == [tdy] and bd['days'][tdy] == {'memo': '칸 메모', 'color': 'pink', 'photo': True}, '다이어리 화면 (사진은 있음 표시만)')
    ok(me['hp'][0]['v'] == 3 and me['outfit'][0] == {'id': 'of1', 'date': tdy, 'time': '10:00', 'memo': '니트', 'photo': True} and 'lines' not in me and 'cover' not in me['library'][0], '김민정 (대사 · 퀘스트 · 표지 빼고 · 옷은 글만)')
    ok(lib['items'][0]['title'] == '책' and lib['cursor'], 'Library 목록 + cursor')
    ok(mh['items'] == [{'date': tdy, 'id': 'sink', 'name': '싱크대', 'act': '설거지', 'count': 2, 'memo': '다 함', 'time': '21:40'}], '마이홈 카드 기록')
    ok(all(x['kind'] != '메시지' for x in tr['items']) and all('text' not in x for x in tr['items']) and tr['items'], '휴지통 목록 (시온 메시지 빼고 · 글은 안 줌)')
    ok(any('이부자리' in l for l in rc['lines']) and any('설거지 ×2' in l for l in rc['lines']) and any('운동 10번' in l for l in rc['lines'])
       and any('책' in l for l in rc['lines']) and rc['lines'] == sorted(rc['lines'], key=lambda l: l[:5] if l[0].isdigit() else '99'), '하루 결산 줄 (시각 순)')
    TD = W.read('data/todos.json')
    TD = TD if isinstance(TD, list) else TD.get('items', TD)
    exp = sum(1 for x in TD if isinstance(x, dict) and not x.get('parent') and not x.get('done') and (not x.get('date') or x.get('date') <= tdy))
    ok(rc['note'] == '' and rc['left'] == exp, '하루 결산: 한마디 없으면 빈 글 · 남은 할 일 수 ' + str((rc['left'], exp)))
    vw('diary/receipt.json', {'notes': {tdy: {'text': '오늘도 수고했어', 'at': tdy + 'T23:00:00+09:00', 'model': 'm'}, '2026-01-01': {'text': '다른 날'}}})
    c, e = W.cmd([{'op': 'todos.add', 'content': '남은 거 하나', 'date': tdy}, {'op': 'receipt.get'}, {'op': 'receipt.get', 'date': '2026-01-01'}, {'op': 'receipt.get', 'date': '2026-01-02'}])
    W.run([e])
    r = W.result(c)
    rc, ro, rn = [x['data'] for x in r['results'][1:]]
    ok(rc['note'] == '오늘도 수고했어' and rc['left'] == exp + 1 and ro['note'] == '다른 날' and rn['note'] == '' and rn['left'] == 0
       and 'T23:00' not in json.dumps(rc) and '"model"' not in json.dumps(rc), '하루 결산: 그날 시온 한마디 글만 · 남은 할 일 +1')
    tid = [x for x in tr['items'] if x['kind'] == '메모'][0]['id']
    c, e = W.cmd([{'op': 'trash.get', 'id': tid}, {'op': 'trash.get', 'id': 'tmsg'}], sender=W.tester)
    W.run([e])
    ok('찾지 못했' in W.result(c, key=W.tester)['error'], '휴지통 시온 메시지는 하나씩 읽기도 안 됨')
    c, e = W.cmd([{'op': 'trash.get', 'id': tid}])
    W.run([e])
    ok(W.result(c)['results'][0]['data']['item']['kind'] == '메모', '휴지통 하나 읽기')
    # --- 추가 · 고치기 · 지우기 (다이어리 화면 · Library · Beauty · 옷 글 · 퀘스트 · 마이홈 카드)
    mon = tdy[:7]
    c, e = W.cmd([{'op': 'goal.add', 'text': '책 3권'}, {'op': 'bucket.add', 'text': '바다'}, {'op': 'dday.add', 'title': '여행', 'date': '2027-01-10'},
                  {'op': 'mood.set', 'text': '새 한 줄'}, {'op': 'cell.set', 'date': tdy, 'set': {'memo': '고친 칸', 'link': ''}},
                  {'op': 'library.add', 'title': '영화', 'type': 'movie', 'rating': 4}, {'op': 'beauty.add', 'slot': 'morning', 'steps': ['선크림']},
                  {'op': 'outfit.edit', 'id': 'of1', 'set': {'memo': '코트'}}, {'op': 'quest.check', 'id': 'q1', 'done': False}])
    W.run([e])
    r = W.result(c)
    ok(r['ok'], '다이어리 화면 · Library · Beauty · 옷 · 퀘스트 한 번에 ' + str(r.get('error', '')))
    g, b, dd, md, cl, lb, bt, of, qc = [x['data']['item'] for x in r['results']]
    Y = W.read('diary/diary.json')
    ok(Y['goals'][mon][-1]['text'] == '책 3권' and Y['mood'][mon] == '새 한 줄' and md['old'] == '이달의 한 줄', '목표 · 이달의 한 줄')
    ok(Y['days'][tdy] == {'memo': '고친 칸', 'photo': 'diary/photos/a.jpg', 'color': 'pink'} and cl['photo'] is True, '날짜 칸 글만 (사진 그대로)')
    M = W.read('minjung/minjung.json')
    ok([x for x in M['outfit'] if x['id'] == 'of1'][0]['img'] == 'minjung/images/outfit/x.jpg' and of['memo'] == '코트', '옷 글만 고침 (사진 그대로)')
    ok(M['quest_log'].get(tdy, {}).get('q1') is None and qc['done'] is False, '퀘스트 체크 풀기')
    c, e = W.cmd([{'op': 'goal.edit', 'id': g['id'], 'set': {'done': True}}, {'op': 'bucket.edit', 'id': b['id'], 'set': {'text': '겨울 바다'}},
                  {'op': 'dday.edit', 'id': dd['id'], 'set': {'date': '2027-02-01'}}, {'op': 'library.edit', 'id': lb['id'], 'set': {'status': 'done', 'rating': None}},
                  {'op': 'beauty.edit', 'id': bt['id'], 'set': {'memo': '촉촉'}}, {'op': 'quest.check', 'id': 'q1', 'time': '07:30'}])
    W.run([e])
    r = W.result(c)
    it = [x['data']['item'] for x in r['results']]
    ok(r['ok'] and it[0]['done'] and it[0]['at'] and it[1]['text'] == '겨울 바다' and it[2]['date'] == '2027-02-01' and 'rating' not in it[3] and it[4]['memo'] == '촉촉' and it[5]['time'] == '07:30', '고치기 여섯 가지')
    c, e = W.cmd([{'op': 'receipt.get'}])
    W.run([e])
    rc2 = W.result(c)['results'][0]['data']
    ok(any('책 3권' in l for l in rc2['lines']) and rc2['quests'] == [{'id': 'q1', 'title': '이부자리', 'done': True, 'time': '07:30'}], '하루 결산에 반영 · 퀘스트 목록')
    for bad, word in (({'op': 'library.edit', 'id': lb['id'], 'set': {'cover': 'x'}}, '바꿀 수 없는'), ({'op': 'beauty.add', 'slot': 'noon'}, 'slot'),
                      ({'op': 'outfit.edit', 'id': 'of1', 'set': {'img': 'x'}}, '바꿀 수 없는'), ({'op': 'cell.set', 'date': tdy, 'set': {'photo': ''}}, '바꿀 수 없는'),
                      ({'op': 'goal.edit', 'id': 'nope', 'set': {'done': True}}, '찾지 못했')):
        c, e = W.cmd([bad])
        W.run([e])
        ok(word in (W.result(c).get('error') or ''), '거부: ' + bad['op'])
    c, e = W.cmd([{'op': 'goal.delete', 'id': g['id']}, {'op': 'bucket.delete', 'id': b['id']}, {'op': 'dday.delete', 'id': dd['id']},
                  {'op': 'library.delete', 'id': lb['id']}, {'op': 'beauty.delete', 'id': bt['id']}])
    W.run([e])
    r = W.result(c)
    ok(r['ok'] and [x['data'] for x in r['results']] == [{'deleted': [i]} for i in (g['id'], b['id'], dd['id'], lb['id'], bt['id'])], '지우기 다섯 가지 {deleted}')
    T = W.read('data/trash.json')['items'][-5:]
    ok([x['key'] for x in T] == ['goals.' + mon, 'bucket', 'ddays', 'library', 'beauty'], '휴지통 자리 (목표는 그 달 목록)')
    # 되살리기 (원래 자리로) · 완전 삭제는 두 단계
    gtr = T[0]['id']
    c, e = W.cmd([{'op': 'trash.restore', 'id': gtr}, {'op': 'trash.restore', 'id': T[3]['id']}])
    W.run([e])
    ok(W.result(c)['ok'] and any(x['id'] == g['id'] for x in W.read('diary/diary.json')['goals'][mon])
       and any(x['id'] == lb['id'] for x in W.read('minjung/minjung.json')['library']) and all(x['id'] not in (gtr, T[3]['id']) for x in W.read('data/trash.json')['items']), '되살리기: 원래 자리 · 휴지통에서 빠짐')
    tdel = [x for x in W.read('data/trash.json')['items'] if x['kind'] == '할 일'][0]
    c, e = W.cmd([{'op': 'trash.restore', 'id': tdel['id']}])
    W.run([e])
    ok(W.result(c)['ok'], '할 일 되살리기 (할 일 목록으로 바로)')
    c, e = W.cmd([{'op': 'trash.purge', 'ids': [T[1]['id']]}])
    W.run([e])
    pr = W.result(c)['results'][0]['data']
    ok(pr['confirm'] and any(x['id'] == T[1]['id'] for x in W.read('data/trash.json')['items']), '완전 삭제 1단계: 아무것도 안 지움 · confirm')
    c, e = W.cmd([{'op': 'trash.purge', 'ids': [T[2]['id']]}, {'op': 'trash.purge.confirm', 'confirm': 'x'}])
    W.run([e])
    ok('confirm' in W.result(c)['error'], '없는 confirm 거부')
    c, e = W.cmd([{'op': 'trash.purge.confirm', 'confirm': pr['confirm']}], sender=W.tester)
    W.run([e])
    ok('읽기만' in W.result(c, key=W.tester)['error'], '시험 키는 완전 삭제 못 함')
    c, e = W.cmd([{'op': 'trash.purge.confirm', 'confirm': pr['confirm']}])
    W.run([e])
    ok(W.result(c)['results'][0]['data'] == {'deleted': [T[1]['id']]} and all(x['id'] != T[1]['id'] for x in W.read('data/trash.json')['items']), '완전 삭제 2단계')
    c, e = W.cmd([{'op': 'trash.purge.confirm', 'confirm': pr['confirm']}])
    W.run([e])
    ok('confirm' in W.result(c)['error'], 'confirm 은 한 번만')
    ok(W.raw('data/muse/pending.json').startswith(b'WENC1.'), 'confirm 표 파일 잠김')
    # 마이홈 카드 (요리 → 김민정 식사 복사)
    c, e = W.cmd([{'op': 'myhome.count', 'id': 'sink'}, {'op': 'myhome.memo', 'id': 'sink', 'memo': '반짝'}, {'op': 'myhome.wash', 'items': ['양말', '속옷']},
                  {'op': 'myhome.meal', 'slot': 'dinner', 'memo': '김치찌개', 'time': '19:00'}])
    W.run([e])
    r = W.result(c)
    it = [x['data']['item'] for x in r['results']]
    ok(r['ok'] and it[0]['count'] == 3 and it[1]['memo'] == '반짝' and it[2]['count'] == 2 and it[3]['meals']['dinner']['memo'] == '김치찌개', '마이홈 카드 기록')
    cp = [x for x in W.read('minjung/minjung.json')['condition'] if x['id'] == 'cd_cook_%s_dinner' % tdy]
    ok(cp and cp[0]['memo'] == '김치찌개' and cp[0]['from'] == 'myhome-cook', '요리 → 김민정 식사로 복사')
    c, e = W.cmd([{'op': 'myhome.clear', 'id': 'cook'}, {'op': 'myhome.count', 'id': 'sink', 'delta': -1}])
    W.run([e])
    r = W.result(c)
    ok(r['ok'] and not any(x['id'] == 'cd_cook_%s_dinner' % tdy for x in W.read('minjung/minjung.json')['condition'])
       and r['results'][1]['data']['item']['count'] == 2, '요리 지우면 복사본도 · 횟수 빼기')
    c, e = W.cmd([{'op': 'myhome.count', 'id': 'sofa'}])
    W.run([e])
    ok('찾지 못했' in W.result(c)['error'], '없는 카드 거부')
    c, e = W.cmd([{'op': 'myhome.log', 'from': '2026-01-01', 'to': '2026-12-31'}])
    W.run([e])
    ok('93일' in W.result(c)['error'], '기간 제한')
    c, e = W.cmd([{'op': 'condition.add', 'type': 'mood', 'mood': 'happyyy'}])
    W.run([e])
    ok('mood' in W.result(c)['error'], '없는 기분 거부')
    c, e = W.cmd([{'op': 'calendar.write'}])
    W.run([e])
    ok('모르는 명령' in W.result(c)['error'], '달력 쓰기 없음')

    # --- 바뀐 것만 (changedSince)
    c, e = W.cmd([{'op': 'todos.list'}, {'op': 'cart.list'}, {'op': 'entrance.list'}])
    W.run([e])
    r = W.result(c)
    cur = [x['data']['cursor'] for x in r['results']]
    ok(r['ok'] and all(cur) and 'items' in r['results'][0]['data'], '목록마다 cursor')
    ok(W.raw('data/muse/sync.json').startswith(b'WENC1.'), '지문 파일 잠김')
    L = W.read('data/todos.json')
    open_ = [x for x in L if not x.get('done')]
    edited, removed = open_[0], open_[1] if len(open_) > 1 else None
    edited['content'] = '사이트에서 고침'          # 사이트처럼 시각 없이 고침
    L = [x for x in L if removed is None or x['id'] != removed['id']]   # 사이트처럼 휴지통 없이 지움
    W.vault._S[0] = None
    W.vault.write_json(os.path.join(W.root, 'data/todos.json'), L)
    c, e = W.cmd([{'op': 'todos.add', 'content': '새로 넣음'}, {'op': 'todos.list', 'changedSince': cur[0]},
                  {'op': 'cart.list', 'changedSince': cur[1]}, {'op': 'entrance.list', 'changedSince': cur[2]}])
    W.run([e])
    r = W.result(c)
    d = r['results'][1]['data']
    ch = {x['content'] for x in d['changed']}
    ok(r['ok'] and ch == {'사이트에서 고침', '새로 넣음'} and 'items' not in d, '할 일 바뀐 것만 (시각 없는 고침 · 새 것)')
    ok(removed is None or d['deleted'] == [str(removed['id'])], '할 일 사라진 id (휴지통 없이 지운 것도)')
    ok(r['results'][2]['data'] == {'cursor': r['results'][2]['data']['cursor'], 'changed': [], 'deleted': []}, '바뀐 것 없으면 빈 목록')
    ok(len(json.dumps(r['results'][2]['data'])) < 120, '응답 작음')
    c2 = r['results'][1]['data']['cursor']
    c, e = W.cmd([{'op': 'todos.list', 'changedSince': cur[0]}])
    W.run([e])
    ok(W.result(c)['results'][0]['data'].get('full') is not True, '바로 전 커서도 기억 (결과 못 받아 다시 물어도 됨)')
    c, e = W.cmd([{'op': 'todos.list', 'changedSince': '2020-01-01T00:00:00+09:00'}])
    W.run([e])
    d = W.result(c)['results'][0]['data']
    ok(d.get('full') is True and 'items' in d and d['cursor'], '모르는 커서면 full + 전체')
    # 끝난 일이 범위(14일) 밖으로 나가면 deleted 가 아니라 old
    L = W.read('data/todos.json')
    for x in L:
        if x.get('content') == '새로 넣음':
            x.update(done=True, doneDate='2020-01-01')
            gone_id = str(x['id'])
    W.vault._S[0] = None
    W.vault.write_json(os.path.join(W.root, 'data/todos.json'), L)
    c, e = W.cmd([{'op': 'todos.list', 'changedSince': d['cursor']}])
    W.run([e])
    d2 = W.result(c)['results'][0]['data']
    ok(d2.get('old') == [gone_id] and gone_id not in d2['deleted'], '범위 밖으로 나간 건 old')
    # 시험 키 커서는 Muse 커서와 따로
    c, e = W.cmd([{'op': 'cart.list'}], sender=W.tester)
    W.run([e])
    tc = W.result(c, key=W.tester)['results'][0]['data']['cursor']
    c, e = W.cmd([{'op': 'cart.list', 'changedSince': tc}])
    W.run([e])
    ok(W.result(c)['results'][0]['data'].get('full') is True, '보낸 키마다 커서 따로')
    # 실패한 명령은 커서를 남기지 않음
    c, e = W.cmd([{'op': 'cart.list'}, {'op': 'cart.delete', 'id': 'none'}])
    W.run([e])
    bad = W.result(c)
    ok(not bad['ok'], '실패 명령')
    S = W.read('data/muse/sync.json')['s']
    ok(all(len(v) <= 2 for lists in S.values() for v in lists.values()), '커서는 목록마다 2개까지')

    # --- 결과 정리 · workflow_dispatch 입력 · replay
    import muse_bridge as B
    c, e = W.cmd([{'op': 'bridge.clear', 'rids': [B.rid_of(cid)]}], cid='clear-' + 'a' * 10)
    W.run(dispatch=e)
    ok(W.result(cid) is None and W.result(c)['ok'], '결과 지우기 · dispatch 입력')
    out_dir = os.path.join(W.root, '.muse', 'out')
    old = os.path.join(out_dir, '1000-' + 'f' * 24 + '.json')
    open(old, 'w').write('{}')
    W.run([])
    ok(not os.path.exists(old), '사흘 지난 결과 지움')
    J = json.load(open(W.journal))
    c, e = W.cmd([{'op': 'cart.delete', 'id': [x for x in W.read('myhome/myhome.json')['shopping']][0]['id']}])
    W.run([e])
    J = json.load(open(W.journal))
    W.write('data/trash.json', {'items': [{'id': 'site1', 'kind': '메모'}]}, sealed=True)   # 그사이 사이트가 휴지통에 넣음
    sh(sys.executable, '-I', os.path.join(W.root, '.github', 'scripts', 'muse_bridge.py'), 'replay', W.journal, env=W.env)
    T = W.read('data/trash.json')['items']
    ok([x['id'] for x in T][0] == 'site1' and T[-1]['kind'] == '장보기' and len(T) == 2, 'replay: 최신 휴지통에 더함')
    sh(sys.executable, '-I', os.path.join(W.root, '.github', 'scripts', 'muse_bridge.py'), 'replay', W.journal, env=W.env)
    ok(len(W.read('data/trash.json')['items']) == 2, 'replay 두 번 해도 한 번')

    # --- selftest (실제 워크플로가 키 만든 뒤 부르는 것)
    r = sh(sys.executable, '-I', os.path.join(W.root, '.github', 'scripts', 'muse_bridge.py'), 'selftest', env=W.env)
    ok('끝까지 시험' in r.stdout and '성공' in r.stdout and '할 일' not in r.stdout.split('끝까지')[0][-5:], 'selftest 끝까지 ' + r.stdout.strip().splitlines()[-1])

    # --- 봇 키가 bot.pub.pem 과 다르면 멈춤
    env = dict(W.env, MUSE_BRIDGE_KEY=MC.private_pem(X25519PrivateKey.generate()))
    c, e = W.cmd([{'op': 'bridge.ping'}])
    open(os.path.join(W.root, '.muse', 'in', 'z.json'), 'w').write(json.dumps(e))
    r = sh(sys.executable, '-I', os.path.join(W.root, '.github', 'scripts', 'muse_bridge.py'), 'run', os.path.join(W.root, '.muse', 'in'), W.journal, env=env, check=False)
    ok(r.returncode != 0 and '맞지 않아요' in r.stderr, '다른 봇 키면 멈춤')

    # --- 섭취 예정 Planned (ver 9)
    os.makedirs(os.path.join(W.root, 'category', 'minjung'), exist_ok=True)
    open(os.path.join(W.root, 'category', 'minjung', 'minjung.js'), 'w').write(
        "const PLAN_TAB = 'Planned';\nconst PLAN_KINDS = [['cook', '요리'], ['out', '외식'], ['snack', '간식'], ['delivery', '배달'], ['med', '약'], ['tea', '차']];\n")
    M = W.read('minjung/minjung.json')
    M.setdefault('settings', {})['med_list'] = [{'key': 'tyl', 'label': '타이레놀'}]
    vw('minjung/minjung.json', M)
    c, e = W.cmd([{'op': 'planned.list'}])
    W.run([e])
    pl = W.result(c)['results'][0]['data']
    ok(pl['items'] == [] and [x['type'] for x in pl['types']] == ['cook', 'out', 'snack', 'delivery', 'med', 'tea'] and pl['types'][5]['label'] == '차',
       'planned.list: 종류는 사이트 코드에서 (새 종류도 보임)')
    c, e = W.cmd([{'op': 'planned.add', 'type': 'cook', 'name': '김치찌개', 'memo': '돼지고기'}, {'op': 'planned.add', 'type': 'out', 'name': '초밥'},
                  {'op': 'planned.add', 'type': 'snack', 'name': '붕어빵'}, {'op': 'planned.add', 'type': 'med', 'name': '타이레놀, 비타민', 'memo': '식후'},
                  {'op': 'planned.add', 'type': 'tea', 'name': '보리차'}, {'op': 'planned.add', 'type': 'delivery', 'name': '치킨'}])
    W.run([e])
    r = W.result(c)
    ok(r['ok'], 'planned.add 여섯 개 ' + str(r.get('error', '')))
    pc, po, ps, pm, pt, pd = [x['data']['item'] for x in r['results']]
    P = W.read('minjung/minjung.json')['planned']
    ok(len(P) == 6 and P[0]['kind'] == 'cook' and P[0]['id'].startswith('pl') and P[0]['memo'] == '돼지고기' and pc['type'] == 'cook' and pc['label'] == '요리',
       'Planned 저장 모양 (kind · name · memo · at)')
    before = W.read('minjung/minjung.json')
    for bad, word in (([{'op': 'planned.add', 'type': 'cook', 'name': 'x'}, {'op': 'planned.add', 'type': 'pizza', 'name': 'y'}], 'type 은'),
                      ([{'op': 'planned.edit', 'id': po['id'], 'set': {'name': 'z'}}, {'op': 'planned.edit', 'id': 'nope', 'set': {'name': 'z'}}], '찾지 못했'),
                      ([{'op': 'planned.edit', 'id': po['id'], 'set': {'type': 'pizza'}}], 'type 은'),
                      ([{'op': 'planned.done', 'id': pc['id']}, {'op': 'planned.done', 'id': 'nope'}], '찾지 못했'),
                      ([{'op': 'planned.done', 'id': pc['id'], 'at': '저녁'}], 'at 은')):
        c, e = W.cmd(bad)
        W.run([e])
        ok(word in (W.result(c).get('error') or '') and W.read('minjung/minjung.json') == before, '통째로 취소: ' + ' + '.join(x['op'] for x in bad))
    c, e = W.cmd([{'op': 'planned.edit', 'id': po['id'], 'set': {'type': 'delivery', 'name': '연어초밥', 'memo': '두 판'}},
                  {'op': 'planned.edit', 'id': pm['id'], 'set': {'memo': ''}}])
    W.run([e])
    r = W.result(c)
    ok(r['ok'] and r['results'][0]['data']['item']['type'] == 'delivery' and r['results'][0]['data']['item']['name'] == '연어초밥'
       and 'memo' not in [x for x in W.read('minjung/minjung.json')['planned'] if x['id'] == pm['id']][0], 'planned.edit (종류 · 이름 · 메모 지우기)')
    c, e = W.cmd([{'op': 'planned.delete', 'id': pt['id']}])
    W.run([e])
    T = W.read('data/trash.json')['items'][-1]
    ok(W.result(c)['results'][0]['data'] == {'deleted': [pt['id']]} and T['path'] == 'minjung/minjung.json' and T['key'] == 'planned' and T['kind'] == '섭취 예정'
       and all(x['id'] != pt['id'] for x in W.read('minjung/minjung.json')['planned']), 'planned.delete → 휴지통')
    c, e = W.cmd([{'op': 'trash.restore', 'id': T['id']}])
    W.run([e])
    ok(any(x['id'] == pt['id'] for x in W.read('minjung/minjung.json')['planned']), '휴지통에서 Planned 로 되살림')
    # Done: 요리 = Meal + Cooked + 마이홈 요리 칸 · 외식(→배달) = Meal · 간식 = Snack · 약 = Medicine
    c, e = W.cmd([{'op': 'planned.done', 'id': pc['id'], 'at': '2026-12-10T19:30'}, {'op': 'planned.done', 'id': po['id'], 'at': '2026-12-11 12:30'},
                  {'op': 'planned.done', 'id': ps['id'], 'at': '2026-12-11T15:00:00+09:00'}, {'op': 'planned.done', 'id': pm['id'], 'at': '2026-12-11T00:30:00Z'}])
    W.run([e])
    r = W.result(c)
    ok(r['ok'], 'planned.done 넷 ' + str(r.get('error', '')))
    dc, do, ds, dm = [x['data'] for x in r['results']]
    M = W.read('minjung/minjung.json')
    C = {x['id']: x for x in M['condition']}
    H = W.read('myhome/myhome.json')
    ok(dc['record']['type'] == 'meal' and dc['record']['cooked'] and C[dc['record']['id']]['slot'] == 'dinner' and C[dc['record']['id']]['cook'] == 1
       and C[dc['record']['id']]['memo'] == '김치찌개 · 돼지고기' and C[dc['record']['id']]['date'] == '2026-12-10' and C[dc['record']['id']]['time'] == '19:30'
       and H['log']['cook']['2026-12-10']['meals']['dinner'] == {'from': 'minjung', 'memo': '김치찌개 · 돼지고기', 'time': '19:30'}, '요리 → Cooked 식사 + 마이홈 요리 칸')
    ok(do['record'] == {'id': do['record']['id'], 'type': 'meal', 'slot': 'lunch', 'cooked': False} and 'cook' not in C[do['record']['id']]
       and C[do['record']['id']]['memo'] == '연어초밥 · 두 판' and '2026-12-11' not in H['log']['cook'], '배달 → 식사 기록만')
    ok(C[ds['record']['id']]['slot'] == 'snack' and ds['record']['type'] == 'meal', '간식 → Snack')
    cm = C[dm['record']['id']]
    ok(dm['record']['type'] == 'medicine' and cm['meds'] == ['타이레놀'] and cm['other'] == '비타민' and cm['name'] == '타이레놀, 비타민'
       and cm['date'] == '2026-12-11' and cm['time'] == '09:30' and 'memo' not in cm, '약 → Medicine (약 목록에 있는 건 meds · 나머지 other · UTC 시각은 한국 시각으로)')
    ok({x['id'] for x in M['planned']} == {pt['id'], pd['id']}, 'Done 한 건 Planned 에서 빠짐')
    # 마이홈 요리로 이미 들어온 같은 끼니 → 그 기록을 고침 (두 번 안 들어감) · Done 시각 없으면 지금
    c, e = W.cmd([{'op': 'planned.add', 'type': 'cook', 'name': '된장찌개'}])
    W.run([e])
    pid = W.result(c)['results'][0]['data']['item']['id']
    n0 = len(W.read('minjung/minjung.json')['condition'])
    c, e = W.cmd([{'op': 'planned.done', 'id': pid, 'at': '2026-12-01T18:00'}, {'op': 'planned.done', 'id': pd['id']}])
    W.run([e])
    r = W.result(c)
    M = W.read('minjung/minjung.json')
    tw = [x for x in M['condition'] if x['id'] == 'cd_cook_2026-12-01_dinner'][0]
    ok(r['results'][0]['data']['record']['id'] == 'cd_cook_2026-12-01_dinner' and tw['from'] == 'myhome-cook' and 'cook' not in tw and tw['memo'] == '된장찌개'
       and len(M['condition']) == n0 + 1, '같은 끼니 마이홈 요리 기록을 고침 (새로 안 만듦)')
    nd = [x for x in M['condition'] if x['id'] == r['results'][1]['data']['record']['id']][0]
    ok(nd['date'] == r['results'][1]['data']['item']['date'] and nd['time'] and M['planned'] == [x for x in M['planned'] if x['id'] == pt['id']], 'at 없으면 지금 시각')
    # --- 모든 기록 파일 잠김 · 평문 문구가 데이터 · white 어디에도 없음
    found = []
    for base in (W.root,):
        for dp, _, fs in os.walk(base):
            if '.git' in dp:
                continue
            for f in fs:
                if SECRET.encode() in open(os.path.join(dp, f), 'rb').read():
                    found.append(f)
    ok(not found, '평문이 파일에 없음')
    shutil.rmtree(W.t)
    print('모두 통과', N[0])


if __name__ == '__main__':
    main()
