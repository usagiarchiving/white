"""Muse ↔ hasion.love 봇 다리 (muse-bridge.yml 이 부름)

Muse 가 봇 공개키(.muse/bot.pub.pem)로 잠근 명령을 보내면, 여기서 풀어서 기록을 읽고 고친 뒤
결과를 Muse 공개키(.muse/muse.pub.pem)로 잠가 .muse/out/ 에 둠. 형식은 .muse/README.md.

  python muse_bridge.py run <명령 폴더> <기록 파일>   # 명령 처리 · 데이터는 _data/ 에, white 쪽 바뀐 것은 기록 파일에도
  python muse_bridge.py replay <기록 파일>            # white push 가 밀렸을 때: 최신 white 위에 white 쪽만 다시 적용
  python muse_bridge.py keygen                         # 봇 키쌍 만들기 (비밀키는 표준 출력으로만 · 워크플로가 바로 Secret 에 넣음)
  python muse_bridge.py selftest                       # MUSE_BRIDGE_KEY 가 .muse/bot.pub.pem 과 맞는지

로그에는 개수 · 성공 여부만 (명령 · 기록 내용은 절대 안 찍음).
"""
import copy
import hashlib
import html as _html
import json
import os
import re
import secrets
import sys
import time
from datetime import datetime, timedelta, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import muse_crypto as MC  # noqa: E402
import vault  # noqa: E402

ROOT = vault.ROOT
KST = timezone(timedelta(hours=9))
DAY_START_H = 4                      # 하루 시작 = 새벽 4시 (letter.py 와 같음)
MAX_TTL = 24 * 3600                  # 명령 유효 시간 최대 하루
OUT_KEEP = 72 * 3600                 # 결과 파일은 사흘 뒤 저절로 지움
MUSE_PUB = '.muse/muse.pub.pem'
VERSION = '.muse/VERSION'             # 명령 · 형식이 바뀔 때마다 올림 (README 맨 위 바뀐 것)
BOT_PUB = '.muse/bot.pub.pem'
IN_DIR = '.muse/in'
OUT_DIR = '.muse/out'
USED = 'data/muse/used.json'          # 쓴 명령 id (해시) · 잠김
SYNC = 'data/muse/sync.json'          # 바뀐 것만 돌려주기(changedSince)용 마지막 목록 지문 · 보낸 키별 · 잠김
SYNC_KEEP = 2                         # 목록마다 커서 몇 개까지 기억 (결과를 못 받아 같은 커서로 다시 물어도 되게)
TRASH = 'data/trash.json'             # 공통 휴지통 (bang trash.js 형식)
TODO_BACK = 'data/todo-restore.json'  # 휴지통에서 되살린 할 일이 잠깐 머무는 곳 (todos.json 은 맨 위가 배열이라 trash.js 가 직접 못 넣음)

LETTERS = 'minjung/letters.json'      # 시온 Status 대화 (status.talk) — 🐰 기록 줄
SION = 'minjung/sion.json'            # 시온 설정 (ai.rec_<키> = Record 바로 알림 단계)
TODOS = 'data/todos.json'
MEMOS = 'diary/memos.json'
MYHOME = 'myhome/myhome.json'
CAL = 'diary/calendar.json'
MJ = 'minjung/minjung.json'
RECEIPT = 'diary/receipt.json'        # 시온 한마디 (밤 11시 letter.yml) — Muse 에는 그날 text 만
DIARYD = 'diary/diary.json'           # 다이어리 화면 (목표 · 버킷 · 디데이 · 이달의 한 줄 · 날짜 칸)

CATS = ('gray', 'red', 'yellow', 'green', 'mint', 'blue', 'navy', 'purple', 'pink')
TODO_OLD = {'is_completed': 'done', 'target_date': 'date', 'completed_date': 'doneDate', 'completed_at': 'doneAt', 'created_at': 'createdAt',
            'matrix_quadrant': 'quad', 'parent_id': 'parent', 'sort_order': 'order', 'repeat_type': 'repeat', 'repeat_days': 'repeatDays'}
DATE_RE = re.compile(r'^\d{4}-\d{2}-\d{2}$')
TIME_RE = re.compile(r'^\d{2}:\d{2}$')
ID_RE = re.compile(r'^[A-Za-z0-9_-]{8,64}$')


class OpError(Exception):
    pass


# ---------------------------------------------------------------- 시간 · 모양
def now():
    return datetime.now(KST)


def stamp(t=None):
    return (t or now()).strftime('%Y-%m-%dT%H:%M:%S+09:00')


def today(t=None):
    return ((t or now()) - timedelta(hours=DAY_START_H)).strftime('%Y-%m-%d')


def hm(t=None):
    return (t or now()).strftime('%H:%M')


def nid(prefix):
    return prefix + _b36(int(time.time() * 1000)) + _b36(secrets.randbelow(36 ** 3)).rjust(3, '0')


def _b36(n):
    s = ''
    while True:
        n, r = divmod(n, 36)
        s = '0123456789abcdefghijklmnopqrstuvwxyz'[r] + s
        if not n:
            return s


def p(path):
    return os.path.join(ROOT, path)


def s(v, name, n=2000, need=False):
    if v is None or v == '':
        if need:
            raise OpError(f'{name} 이(가) 비어 있어요')
        return None
    if not isinstance(v, str):
        raise OpError(f'{name} 은(는) 글자여야 해요')
    v = v.strip()
    if need and not v:
        raise OpError(f'{name} 이(가) 비어 있어요')
    if len(v) > n:
        raise OpError(f'{name} 이(가) 너무 길어요 ({n}자까지)')
    return v


def date_arg(v, name='date'):
    if v is None:
        return None
    if not isinstance(v, str) or not DATE_RE.match(v):
        raise OpError(f'{name} 은(는) YYYY-MM-DD')
    return v


def time_arg(v, name='time'):
    if v is None:
        return None
    if not isinstance(v, str) or not TIME_RE.match(v):
        raise OpError(f'{name} 은(는) HH:MM')
    return v


def str_list(v, name, n=30, each=100):
    if v is None:
        return None
    if not isinstance(v, list) or len(v) > n or not all(isinstance(x, str) and 0 < len(x.strip()) <= each for x in v):
        raise OpError(f'{name} 은(는) 글자 목록 ({n}개 · {each}자까지)')
    return [x.strip() for x in v]


def text_of_html(h):
    h = re.sub(r'(?i)<br\s*/?>|</p>|</div>', '\n', h or '')
    return _html.unescape(re.sub(r'<[^>]*>', '', h)).strip()


def html_of_text(t):
    return _html.escape(t, quote=True).replace('&#x27;', '&#39;').replace('\n', '<br>')


# ---------------------------------------------------------------- 문서 (한 명령 = 한 덩어리)
class Docs:
    """기록 파일을 읽어 두고 바꾼 것만 나중에 씀. 명령 하나가 실패하면 그 명령이 바꾼 것은 버림"""

    def __init__(self):
        self.cur = {}      # path → 값 (확정)
        self.dirty = set()
        self.tx = None     # 명령 하나 처리하는 동안의 복사본

    def _load(self, path, default):
        if path not in self.cur:
            try:
                self.cur[path] = vault.read_json(p(path))
            except FileNotFoundError:
                self.cur[path] = copy.deepcopy(default)
        return self.cur[path]

    def get(self, path, default=None):
        if self.tx is not None:
            if path not in self.tx:
                self.tx[path] = copy.deepcopy(self._load(path, default))
            return self.tx[path]
        return self._load(path, default)

    def touch(self, path):
        self.txd.add(path)

    def begin(self):
        self.tx, self.txd = {}, set()

    def commit(self):
        for k in self.txd:
            self.cur[k] = self.tx[k]
            self.dirty.add(k)
        self.tx = None

    def rollback(self):
        self.tx = None

    def save(self):
        for k in sorted(self.dirty):
            v = self.cur[k]
            if isinstance(v, dict) and 'updated_at' in v:
                v['updated_at'] = stamp()
            vault.write_json(p(k), v)
        return sorted(self.dirty)


def norm_todo(t):
    if isinstance(t, dict):
        for k, v in TODO_OLD.items():
            if k in t:
                if v not in t:
                    t[v] = t[k]
                del t[k]
        for x in t.get('subtasks') or []:
            norm_todo(x)
    return t


def todos(D):
    L = D.get(TODOS, [])
    if not isinstance(L, list):
        raise OpError('할 일 파일 모양이 달라요')
    for t in L:
        norm_todo(t)
    return L


def find(L, id_, what):
    for x in L:
        if isinstance(x, dict) and str(x.get('id')) == str(id_):
            return x
    raise OpError(f'{what} {id_} 을(를) 찾지 못했어요')


def trash_put(J, kind, title, text, path, key, item):
    """공통 휴지통 항목 (bang trash.js part() 와 같은 모양 · 30일 뒤 사이트가 지움)"""
    def cut(v, n):
        v = re.sub(r'[ \t]+', ' ', re.sub(r'<[^>]*>', ' ', str(v or ''))).strip()
        return v[:n] + '…' if len(v) > n else v
    J['trash'].append({'id': 't' + _b36(int(time.time() * 1000)) + _b36(secrets.randbelow(36 ** 4)), 'del': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.000Z'),
                       'kind': kind, 'title': cut(title, 80), 'text': cut(text, 4000), 'path': path, 'key': key, 'item': copy.deepcopy(item), 'from': 'muse'})


# ---------------------------------------------------------------- 시온한테 알리기 (사이트 ghdb.js sionRecord 와 같은 규칙)
# 사이트에서 새 기록을 남기면: 시온 설정 Record 단계가 '바로(now)'이고 기록 날짜가 오늘이면
#   Status 대화(letters.json status.talk)에 🐰 줄 { from:'me', kind:'act', src:'record', rk, text, cid } + letter.yml status 실행.
#   식사는 늦게 몰아서 적은 끼니면 안 알림 (ghdb.js sionMealLate). 고치기는 안 알림. 컨디션을 지우면 그 🐰 줄 + 시온 반응도 지움.
# 여기선 기록을 먼저 올리고(1단계), 🐰 줄은 따로 올림(announce) → letter.yml status 는 실행마다 한 번.
# 2026-12-21 토끼: AI 토큰을 아끼려고 Muse 기록은 시온을 깨우지 않음 (🐰 줄 · letter.yml 없음).
#   시온은 다음에 돌 때 하루 기록(letter.py day_context)으로 그대로 읽음. 다시 켜려면 True.
MUSE_TELL = False
REC_NOW = ('cond', 'line', 'sess', 'chore', 'cook')
MEAL_WIN = {'breakfast': (4, 12), 'lunch': (10, 16), 'dinner': (16, 24), 'night': (20, 28)}


def rec_level(D, rk):
    try:
        v = ((D.get(SION, {}) or {}).get('ai') or {}).get('rec_' + rk)
    except Exception:
        v = None
    return v if v in ('now', 'mem', 'know', 'off') else ('now' if rk in REC_NOW else 'mem')


def meal_late(slot, date, tm):
    t = now()
    if date and date != t.strftime('%Y-%m-%d'):
        return True
    h = t.hour + t.minute / 60
    w = MEAL_WIN.get(slot)
    if w:
        hh = h + 24 if h < 4 and w[1] > 24 else h
        if hh < w[0] or hh >= w[1]:
            return True
    m = re.match(r'^(\d{1,2}):(\d{2})', tm or '')
    return bool(m and h - (int(m.group(1)) + int(m.group(2)) / 60) > 1.5)


def tell(D, J, rk, text, date, cid=None, meal=None):
    if not MUSE_TELL:
        return
    text = re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', str(text or ''))).strip()
    if not text:
        return
    t = now()
    if date and date not in (t.strftime('%Y-%m-%d'), today(t)):   # 오늘 기록만 (새벽 4시 전엔 어제 날짜도 오늘로)
        return
    if meal and meal_late(meal[0], t.strftime('%Y-%m-%d') if date == today(t) else date, meal[1]):
        return
    if rec_level(D, rk) != 'now':
        return
    row = {'id': 'h' + _b36(int(time.time() * 1000)) + _b36(secrets.randbelow(36 ** 3)), 'from': 'me', 'kind': 'act', 'src': 'record', 'rk': rk,
           'text': text[:200] + '…' if len(text) > 200 else text, 'at': stamp(t), 'via': 'muse'}
    if cid:
        row['cid'] = cid
    J['tell'].append(row)


# ---------------------------------------------------------------- 바뀐 것만 (changedSince)
# 사이트는 고칠 때 시각을 안 남기는 곳이 있고(할 일 내용 · 장바구니 지우기 …) 지울 때 휴지통을 안 거치는 곳도 있어서,
# 시각 대신 '지난번에 돌려준 목록의 지문'과 비교함. 목록을 읽을 때마다 cursor(ISO 시각)를 돌려주고 그때 목록을 기억해 둠.
# 다음에 changedSince=그 cursor 로 물으면 그 뒤로 바뀐 것(새로 생긴 것 포함) · 사라진 id 만. 모르는 cursor 면 full:true + 전체.
_SYNC = {}   # cmd_run 이 읽어 둠: {보낸 키 지문: {목록: [{c, h}]}}


def _ihash(x):
    return hashlib.sha256(json.dumps(x, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode()).hexdigest()[:10]


def listing(J, name, rows, a, full_out, window=None):
    """rows: [(id, 돌려줄 모양)] · full_out: 전체 결과 dict (changedSince 없을 때 · 모르는 cursor 일 때)
    window: (지금 범위 안 id 집합, 전체 id 집합) — 범위 밖으로 나간 건 deleted 가 아니라 old 로"""
    fp = J.get('_fp') or '-'
    snaps = (J['sync'].get(fp) or {}).get(name)
    if snaps is None:
        snaps = list(((_SYNC.get(fp) or {}).get(name)) or [])
    cur = now().isoformat(timespec='milliseconds')
    h = {str(i): _ihash(o) for i, o in rows}
    J['sync'].setdefault(fp, {})[name] = ([x for x in snaps if x.get('c') != cur] + [{'c': cur, 'h': h}])[-SYNC_KEEP:]
    cs = a.get('changedSince')
    if cs is None:
        return dict(full_out, cursor=cur)
    if not isinstance(cs, str):
        raise OpError('changedSince 는 지난 결과의 cursor (ISO 시각)')
    old = next((x for x in snaps if x.get('c') == cs), None)
    if old is None:
        return dict(full_out, cursor=cur, full=True)
    oh = old['h']
    out = {'cursor': cur, 'changed': [o for i, o in rows if oh.get(str(i)) != h[str(i)]]}
    gone = [i for i in oh if i not in h]
    if window:
        allids = window
        out['deleted'] = [i for i in gone if i not in allids]
        left = [i for i in gone if i in allids]
        if left:
            out['old'] = left
    else:
        out['deleted'] = gone
    return out


# ---------------------------------------------------------------- 명령들
def ver():
    try:
        with open(p(VERSION)) as f:
            return int(f.read().split()[0])
    except (OSError, ValueError, IndexError):
        return 0


def op_ping(D, a, J):
    return {'at': stamp(), 'today': today(), 'ver': ver()}


def todo_out(t):
    return {k: t.get(k) for k in ('id', 'content', 'category', 'quad', 'done', 'date', 'doneDate', 'doneAt', 'createdAt', 'parent', 'subtasks', 'repeat', 'repeatDays', 'order') if k in t}


def op_todos_list(D, a, J):
    L = todos(D)
    since = date_arg(a.get('since')) or (now() - timedelta(days=14)).strftime('%Y-%m-%d')
    every = a.get('all') is True
    keep = [t for t in L if isinstance(t, dict) and (every or not t.get('done') or (t.get('doneDate') or t.get('date') or '') >= since)]
    rows = [(t.get('id'), todo_out(t)) for t in keep]
    return listing(J, 'todos' + ('/all' if every else '/' + since if a.get('since') else ''), rows, a,
                   {'items': [o for _, o in rows], 'total': len(L), 'today': today()},
                   window={str(t.get('id')) for t in L if isinstance(t, dict)})


def _todo_fields(a, t):
    if 'content' in a:
        t['content'] = s(a['content'], 'content', 500, True)
    if 'category' in a:
        if a['category'] not in CATS:
            raise OpError('category 는 ' + ' · '.join(CATS))
        t['category'] = a['category']
    if 'quad' in a:
        if not isinstance(a['quad'], int) or isinstance(a['quad'], bool) or not 0 <= a['quad'] <= 4:
            raise OpError('quad 는 0~4')
        t['quad'] = a['quad']
    if 'date' in a:
        t['date'] = date_arg(a['date'])
    if 'subtasks' in a:
        st = a['subtasks']
        if not isinstance(st, list) or len(st) > 50:
            raise OpError('subtasks 는 [{content, done}] 목록')
        t['subtasks'] = [{'content': s(x.get('content') if isinstance(x, dict) else None, 'subtasks.content', 300, True), 'done': bool(x.get('done'))} for x in st]
    if 'repeat' in a:
        if a['repeat'] not in (None, 'daily', 'weekly', 'monthly', 'yearly'):
            raise OpError('repeat 는 null · daily · weekly · monthly · yearly')
        t['repeat'] = a['repeat']
    if 'repeatDays' in a:
        rd = a['repeatDays']
        if rd is not None and (not isinstance(rd, list) or not all(isinstance(x, int) and 0 <= x <= 6 for x in rd)):
            raise OpError('repeatDays 는 null 또는 [0~6]')
        t['repeatDays'] = rd


def op_todos_add(D, a, J):
    L = todos(D)
    n = int(time.time() * 1000)
    ids = {str(x.get('id')) for x in L if isinstance(x, dict)}
    while str(n) in ids:
        n += 1
    t = {'id': n, 'createdAt': now().strftime('%Y-%m-%dT%H:%M:%S.000+09:00'), 'content': None, 'category': 'gray', 'quad': 0, 'done': False,
         'date': today(), 'parent': None, 'subtasks': [], 'repeat': None, 'repeatDays': None, 'order': n, 'doneDate': None}
    if 'content' not in a:
        raise OpError('content 가 비어 있어요')
    _todo_fields(a, t)
    if a.get('parent') is not None:
        find(L, a['parent'], '할 일')
        t['parent'] = a['parent']
    L.append(t)
    D.touch(TODOS)
    tell(D, J, 'todo', '📝 할 일 추가: ' + t['content'], t.get('date'))
    return {'item': todo_out(t)}


def op_todos_edit(D, a, J):
    t = find(todos(D), a.get('id'), '할 일')
    sets = a.get('set')
    if not isinstance(sets, dict) or not sets:
        raise OpError('set 에 바꿀 칸을 넣어 주세요')
    bad = set(sets) - {'content', 'category', 'quad', 'date', 'subtasks', 'repeat', 'repeatDays'}
    if bad:
        raise OpError('바꿀 수 없는 칸: ' + ', '.join(sorted(bad)))
    _todo_fields(sets, t)
    D.touch(TODOS)
    return {'item': todo_out(t)}


def op_todos_complete(D, a, J):
    t = find(todos(D), a.get('id'), '할 일')
    on = a.get('done', True)
    if not isinstance(on, bool):
        raise OpError('done 은 true · false')
    t['done'] = on
    t['doneDate'] = (date_arg(a.get('date')) or today()) if on else None
    if on:
        t['doneAt'] = stamp()
    else:
        t.pop('doneAt', None)
    for x in t.get('subtasks') or []:
        if isinstance(x, dict):
            x['done'] = on
    D.touch(TODOS)
    if on:
        tell(D, J, 'todo', '☑️ 할 일 끝: ' + str(t.get('content') or ''), t['doneDate'])
    return {'item': todo_out(t)}


def op_todos_delete(D, a, J):
    L = todos(D)
    t = find(L, a.get('id'), '할 일')
    kids = [x for x in L if isinstance(x, dict) and x.get('parent') is not None and str(x.get('parent')) == str(t.get('id'))]
    gone = [t] + kids
    L[:] = [x for x in L if x not in gone]
    for x in gone:
        trash_put(J, '할 일', x.get('content') or '할 일', ' · '.join(filter(None, [x.get('date'), x.get('category')])), TODO_BACK, 'items', x)
    D.touch(TODOS)
    return {'deleted': [x.get('id') for x in gone]}


def memos(D):
    M = D.get(MEMOS, {'tabs': [], 'items': []})
    if not isinstance(M, dict):
        raise OpError('메모 파일 모양이 달라요')
    M.setdefault('tabs', [])
    M.setdefault('items', [])
    return M


def memo_out(m):
    o = {k: m.get(k) for k in ('id', 'tab', 'title', 'tags', 'date', 'time', 'at', 'from') if k in m}
    o['text'] = text_of_html(m.get('html') or m.get('body') or '')
    return o


def op_memos_list(D, a, J):
    M = memos(D)
    lim = a.get('limit', 50)
    if not isinstance(lim, int) or not 1 <= lim <= 500:
        raise OpError('limit 은 1~500')
    items = [m for m in M['items'] if isinstance(m, dict) and (not a.get('tab') or m.get('tab') == a.get('tab'))]
    return {'tabs': M['tabs'], 'items': [memo_out(m) for m in items[:lim]], 'total': len(items)}


def _tab(M, v):
    if v is None:
        return M['tabs'][0]['id'] if M['tabs'] else None
    if not any(t.get('id') == v for t in M['tabs']):
        raise OpError(f'tab {v} 이(가) 없어요')
    return v


def op_memos_add(D, a, J):
    M = memos(D)
    t = now()
    m = {'id': nid('m'), 'tab': _tab(M, a.get('tab')), 'html': html_of_text(s(a.get('text'), 'text', 20000, True)),
         'date': date_arg(a.get('date')) or t.strftime('%Y-%m-%d'), 'time': hm(t), 'at': stamp(t), 'from': 'muse'}
    if a.get('title'):
        m['title'] = s(a['title'], 'title', 200)
    if a.get('tags') is not None:
        m['tags'] = str_list(a['tags'], 'tags')
    if m['tab'] is None:
        del m['tab']
    M['items'].insert(0, m)
    D.touch(MEMOS)
    tell(D, J, 'memo', '🗒️ 메모 ' + ('[' + m['title'] + '] ' if m.get('title') else '') + text_of_html(m['html'])[:200], m['date'])
    return {'item': memo_out(m)}


def op_memos_edit(D, a, J):
    M = memos(D)
    m = find(M['items'], a.get('id'), '메모')
    sets = a.get('set')
    if not isinstance(sets, dict) or not sets:
        raise OpError('set 에 바꿀 칸을 넣어 주세요')
    bad = set(sets) - {'text', 'title', 'tab', 'tags', 'date'}
    if bad:
        raise OpError('바꿀 수 없는 칸: ' + ', '.join(sorted(bad)))
    if 'text' in sets:
        if re.search(r'(?i)<(img|a|b|i|u|span|ul|ol|table|mark|font)\b', m.get('html') or ''):
            raise OpError('꾸민 메모(사진 · 링크 · 서식)라 글을 바꾸면 꾸밈이 사라져요. 다이어리에서 고쳐 주세요')
        m['html'] = html_of_text(s(sets['text'], 'text', 20000, True))
    if 'title' in sets:
        v = s(sets['title'], 'title', 200)
        if v:
            m['title'] = v
        else:
            m.pop('title', None)
    if 'tab' in sets:
        m['tab'] = _tab(M, sets['tab'])
    if 'tags' in sets:
        m['tags'] = str_list(sets['tags'], 'tags') or []
    if 'date' in sets:
        m['date'] = date_arg(sets['date'])
    m['at'] = stamp()
    D.touch(MEMOS)
    return {'item': memo_out(m)}


def op_memos_delete(D, a, J):
    M = memos(D)
    m = find(M['items'], a.get('id'), '메모')
    M['items'] = [x for x in M['items'] if x is not m]
    trash_put(J, '메모', m.get('title') or m.get('date') or '메모', m.get('html') or '', MEMOS, 'items', m)
    D.touch(MEMOS)
    return {'deleted': [m.get('id')]}


def myhome(D):
    H = D.get(MYHOME, {})
    if not isinstance(H, dict):
        raise OpError('마이홈 파일 모양이 달라요')
    return H


def op_cart_list(D, a, J):
    H = myhome(D)
    items = [x for x in H.get('shopping') or [] if isinstance(x, dict)]
    return listing(J, 'cart', [(x.get('id'), x) for x in items], a, {'items': items, 'tags': H.get('shop_tags') or []})


def op_cart_add(D, a, J):
    H = myhome(D)
    x = {'id': nid('sm'), 'name': s(a.get('name'), 'name', 200, True), 'tag': s(a.get('tag'), 'tag', 40) or '장보기', 'done': False, 'at': stamp(), 'from': 'muse'}
    H.setdefault('shopping', []).append(x)
    D.touch(MYHOME)
    return {'item': x}


def op_cart_delete(D, a, J):
    H = myhome(D)
    x = find(H.get('shopping') or [], a.get('id'), '장보기')
    H['shopping'] = [y for y in H['shopping'] if y is not x]
    trash_put(J, '장보기', x.get('name') or '장보기', x.get('tag') or '', MYHOME, 'shopping', x)
    D.touch(MYHOME)
    return {'deleted': [x.get('id')]}


def op_entrance_list(D, a, J):
    items = [x for x in myhome(D).get('notes') or [] if isinstance(x, dict)]
    return listing(J, 'entrance', [(x.get('id'), x) for x in items], a, {'items': items})


def op_entrance_add(D, a, J):
    H = myhome(D)
    x = {'id': nid('nm'), 'date': date_arg(a.get('date')) or today(), 'body': s(a.get('body'), 'body', 2000, True), 'at': stamp(), 'from': 'muse'}
    if a.get('title'):
        x['title'] = s(a['title'], 'title', 100)
    H.setdefault('notes', []).append(x)
    D.touch(MYHOME)
    return {'item': x}


def op_entrance_edit(D, a, J):
    H = myhome(D)
    x = find(H.get('notes') or [], a.get('id'), '현관 메모')
    sets = a.get('set')
    if not isinstance(sets, dict) or not sets:
        raise OpError('set 에 바꿀 칸을 넣어 주세요')
    bad = set(sets) - {'body', 'title', 'date'}
    if bad:
        raise OpError('바꿀 수 없는 칸: ' + ', '.join(sorted(bad)))
    if 'body' in sets:
        x['body'] = s(sets['body'], 'body', 2000, True)
    if 'title' in sets:
        v = s(sets['title'], 'title', 100)
        if v:
            x['title'] = v
        else:
            x.pop('title', None)
    if 'date' in sets:
        x['date'] = date_arg(sets['date']) or today()
    x['at'] = stamp()
    D.touch(MYHOME)
    return {'item': x}


def op_entrance_delete(D, a, J):
    H = myhome(D)
    x = find(H.get('notes') or [], a.get('id'), '현관 메모')
    H['notes'] = [y for y in H['notes'] if y is not x]
    # 사이트(myhome.js mhTrash)와 같은 모양 · 사이트 휴지통에서 되살리면 notes 로 돌아감
    trash_put(J, '메모', x.get('title') or x.get('date') or '메모', x.get('body') or '', MYHOME, 'notes', x)
    D.touch(MYHOME)
    return {'deleted': [x.get('id')]}


# ---------------------------------------------------------------- 읽기만 (2026-12-21 · 시온이랑 있는 것은 빼고)
# 편지 · 메시지 · Status · 시온 기억 · 영수증 밑 시온 한 줄 · 같이 하기는 Muse 에게 안 보임 (토끼 결정)
def _range(a, back=6):
    d1 = date_arg(a.get('to'), 'to') or today()
    d0 = date_arg(a.get('from'), 'from') or (datetime.strptime(d1, '%Y-%m-%d') - timedelta(days=back)).strftime('%Y-%m-%d')
    if d0 > d1 or (datetime.strptime(d1, '%Y-%m-%d') - datetime.strptime(d0, '%Y-%m-%d')).days > 92:
        raise OpError('기간은 93일까지 (from ≤ to)')
    return d0, d1


def _hm(at):
    m = re.search(r'T(\d{2}:\d{2})', str(at or ''))
    return m.group(1) if m else ''


def _pick(x, keys):
    return {k: x[k] for k in keys if x.get(k) not in (None, '', [], {})}


def op_diary_board(D, a, J):
    """다이어리 화면: 이달 목표 · 이달의 한 줄 · 버킷리스트 · 디데이 · 날짜 칸(글만 · 사진은 있음 표시)"""
    Y = D.get(DIARYD, {}) or {}
    mon = a.get('month') or today()[:7]
    if not isinstance(mon, str) or not re.match(r'^\d{4}-\d{2}$', mon):
        raise OpError('month 는 YYYY-MM')
    days = {}
    for k, v in sorted((Y.get('days') or {}).items()):
        if k.startswith(mon) and isinstance(v, dict):
            o = _pick(v, ('memo', 'color', 'link'))
            if v.get('photo'):
                o['photo'] = True
            if v.get('sticker'):
                o['sticker'] = True
            if o:
                days[k] = o
    return {'month': mon, 'mood': (Y.get('mood') or {}).get(mon), 'goals': (Y.get('goals') or {}).get(mon) or [],
            'bucket': Y.get('bucket') or [], 'ddays': Y.get('ddays') or [], 'days': days}


def op_me_get(D, a, J):
    """김민정 기록 (하트 · Beauty · 옷 글 · 그 기간 Library) — 대사 · 퀘스트는 빼고"""
    X = mj(D)
    d0, d1 = _range(a)
    on = lambda arr: [x for x in arr or [] if isinstance(x, dict) and d0 <= (x.get('date') or '') <= d1]
    return {'from': d0, 'to': d1,
            'hp': [_pick(x, ('id', 'date', 'time', 'v', 'memo')) for x in on(X.get('hp'))],
            'beauty': [_pick(x, ('id', 'date', 'time', 'slot', 'steps', 'memo')) for x in on(X.get('beauty'))],
            'outfit': [dict(_pick(x, ('id', 'date', 'time', 'memo')), photo=bool(x.get('img'))) for x in on(X.get('outfit'))],
            'library': [_lib(x) for x in on(X.get('library'))]}


def _lib(x):
    return _pick(x, ('id', 'type', 'title', 'creator', 'year', 'status', 'rating', 'tags', 'ep', 'memo', 'url', 'date', 'time'))


def op_library_list(D, a, J):
    """Library 전체 (표지 그림 주소는 뺌) · changedSince"""
    X = mj(D)
    items = [x for x in X.get('library') or [] if isinstance(x, dict)]
    if a.get('type'):
        items = [x for x in items if x.get('type') == a['type']]
    rows = [(x.get('id'), _lib(x)) for x in items]
    return listing(J, 'library' + ('/' + a['type'] if a.get('type') else ''), rows, a, {'items': [o for _, o in rows]})


def op_myhome_log(D, a, J):
    """마이홈 카드 기록 (그 기간 · 한 줄에 하나) — 집안일 횟수 · 메모 · 빨래 종류 · 요리 끼니"""
    H = myhome(D)
    d0, d1 = _range(a)
    objs = H.get('objects') or {}
    out = []
    for oid, days in (H.get('log') or {}).items():
        o = objs.get(oid) or {}
        for k, r in (days or {}).items():
            if not isinstance(r, dict) or not (d0 <= k <= d1):
                continue
            x = {'date': k, 'id': oid, 'name': o.get('name') or oid, 'act': o.get('act') or ''}
            n = r.get('count') or (1 if r.get('done') else 0)
            if n:
                x['count'] = n
            x.update(_pick(r, ('memo', 'items')))
            if r.get('meals'):
                x['meals'] = {sl: _pick(m, ('memo', 'time')) for sl, m in r['meals'].items() if isinstance(m, dict)}
            if r.get('at'):
                x['time'] = _hm(r['at'])
            out.append(x)
    out.sort(key=lambda x: (x['date'], x.get('time') or ''))
    return {'from': d0, 'to': d1, 'items': out}


TRASH_HIDE = ('메시지',)   # 시온이랑 나눈 말은 Muse 에게 안 보임


def _trash_items(D):
    T = D.get(TRASH, {'items': []}) or {}
    return [x for x in T.get('items') or [] if isinstance(x, dict) and x.get('kind') not in TRASH_HIDE
            and x.get('path') != 'minjung/letters.json']


def op_trash_list(D, a, J):
    """휴지통 (보기만 · 되살리기 · 완전 삭제는 사이트에서) · changedSince"""
    rows = []
    for x in _trash_items(D):
        try:
            left = max(0, 30 - int((time.time() - datetime.fromisoformat(str(x.get('del')).replace('Z', '+00:00')).timestamp()) // 86400))
        except ValueError:
            left = None
        rows.append((x.get('id'), _pick(dict(x, left=left), ('id', 'kind', 'title', 'del', 'left'))))
    return listing(J, 'trash', rows, a, {'items': [o for _, o in rows]})


def op_trash_get(D, a, J):
    x = find(_trash_items(D), a.get('id'), '휴지통 항목')
    return {'item': _pick(x, ('id', 'kind', 'title', 'text', 'del', 'item'))}


def _day_of(at):
    """시각 → 그 하루 (새벽 4시 전은 어제)"""
    try:
        return today(datetime.fromisoformat(str(at).replace('Z', '+00:00')).astimezone(KST))
    except ValueError:
        return str(at or '')[:10]


def op_receipt_get(D, a, J):
    """하루 결산 = 다이어리 '오늘의 영수증' 줄 (diary.js receiptLines 와 같은 재료) — 같이 하기는 빼고, 시온 한마디는 note (text 만)
    lines: ["HH:MM 글"] 시각 순 (시각 없으면 ✓)"""
    k = date_arg(a.get('date')) or today()
    X, H, Y = mj(D), myhome(D), D.get(DIARYD, {}) or {}
    L = []
    for t in todos(D):
        if isinstance(t, dict) and not t.get('parent') and t.get('done') and (t.get('doneDate') or t.get('date')) == k:
            L.append((_hm(t.get('doneAt')), '☑️ ' + str(t.get('content') or '')))
    qn = {q.get('id'): q.get('title') for q in X.get('quests') or [] if isinstance(q, dict)}
    for qid, v in ((X.get('quest_log') or {}).get(k) or {}).items():
        if qid in qn:
            L.append((str(v or '')[:5], '☘️ ' + str(qn[qid])))
    objs = H.get('objects') or {}
    for oid, days in (H.get('log') or {}).items():
        r = (days or {}).get(k)
        if isinstance(r, dict) and r.get('done'):
            o = objs.get(oid) or {}
            L.append((_hm(r.get('at')), ((o.get('emoji') or '') + ' ' + (o.get('act') or oid)).strip() + (' ×%d' % r['count'] if (r.get('count') or 0) > 1 else '')))
    meal = {'breakfast': '아침', 'lunch': '점심', 'dinner': '저녁', 'snack': '간식', 'night': '야식'}
    for c in X.get('condition') or []:
        if isinstance(c, dict) and c.get('date') == k:
            if c.get('type') == 'meal':
                L.append((c.get('time') or '', '🍽️ ' + meal.get(c.get('slot'), '') + (': ' + c['memo'] if c.get('memo') else '')))
            elif c.get('type') == 'medicine':
                L.append((c.get('time') or '', '💊 ' + (c.get('name') or '') + (': ' + c['memo'] if c.get('memo') else '')))
    bk = {'morning': '아침 스킨케어', 'night': '저녁 스킨케어', 'etc': '스페셜 케어', 'shower': '샤워'}
    for b in X.get('beauty') or []:
        if isinstance(b, dict) and b.get('date') == k:
            L.append((b.get('time') or '', '💅 ' + bk.get(b.get('slot'), b.get('slot') or '') + (': ' + ', '.join(b['steps']) if b.get('steps') else '')))
    for arr in (Y.get('goals') or {}).values():
        for g in arr or []:
            if isinstance(g, dict) and g.get('done') and _day_of(g.get('at')) == k:
                L.append((_hm(g.get('at')), '🔫 ' + str(g.get('text') or '')))
    for b in Y.get('bucket') or []:
        if isinstance(b, dict) and b.get('done') and _day_of(b.get('at')) == k:
            L.append((_hm(b.get('at')), '🐰 ' + str(b.get('text') or '')))
    emo = {'book': '📖', 'youtube': '▶️', 'movie': '🎬', 'drama': '📺', 'anime': '🌸', 'webtoon': '📱', 'game': '🎮', 'song': '🎵', 'show': '🎤'}
    for b in X.get('library') or []:
        if isinstance(b, dict) and b.get('date') == k and b.get('title'):
            L.append((b.get('time') or '', emo.get(b.get('type'), '📚') + ' ' + b['title'] + (' %s회' % b['ep'] if b.get('ep') else '')))
    L.sort(key=lambda x: x[0] or '99')
    ql = (X.get('quest_log') or {}).get(k) or {}
    quests = [dict({'id': q.get('id'), 'title': q.get('title'), 'done': q.get('id') in ql}, **({'time': ql[q['id']]} if q.get('id') in ql else {}))
              for q in X.get('quests') or [] if isinstance(q, dict)]
    # 남은 할 일: 다이어리 영수증 'Left' 와 같은 규칙 (오늘은 밀린 일까지, 다른 날은 그날 계획한 못 한 일 · 기한 없는 할 일은 안 셈)
    tk = today()
    left = sum(1 for t in todos(D) if isinstance(t, dict) and not t.get('parent') and not t.get('done') and t.get('date')
               and (t.get('date') <= tk if k == tk else t.get('date') == k))
    # 시온 한마디 (토끼가 열어 줌 · ver 8): 그날 text 만. 편지 · 메시지 · Status · 같이 하기는 계속 안 줌
    n = ((D.get(RECEIPT, {}) or {}).get('notes') or {}).get(k)
    note = str(n.get('text') or '') if isinstance(n, dict) else ''
    return {'date': k, 'lines': [(t or '✓') + ' ' + x for t, x in L], 'quests': quests, 'note': note, 'left': left}


# ---------------------------------------------------------------- 추가 · 고치기 · 지우기 (2026-12-21 · ver 6)
def _sets(a, allowed):
    sets = a.get('set')
    if not isinstance(sets, dict) or not sets:
        raise OpError('set 에 바꿀 칸을 넣어 주세요')
    bad = set(sets) - set(allowed)
    if bad:
        raise OpError('바꿀 수 없는 칸: ' + ', '.join(sorted(bad)))
    return sets


def _month(v):
    v = v or today()[:7]
    if not isinstance(v, str) or not re.match(r'^\d{4}-\d{2}$', v):
        raise OpError('month 는 YYYY-MM')
    return v


def board(D):
    Y = D.get(DIARYD, {})
    if not isinstance(Y, dict):
        raise OpError('다이어리 파일 모양이 달라요')
    for k in ('days', 'mood', 'goals'):
        Y.setdefault(k, {})
    for k in ('bucket', 'ddays'):
        Y.setdefault(k, [])
    return Y


def _done(x, on):
    if not isinstance(on, bool):
        raise OpError('done 은 true · false')
    x['done'] = on
    if on:
        x['at'] = stamp()
    else:
        x.pop('at', None)


# 목표 (이달) · 버킷리스트 — 다이어리 listAct 와 같은 모양 {id, text, done, at(끝낸 때)}
def _goal_list(Y, a, need_id=True):
    if need_id and a.get('month') is None:
        for m, arr in Y['goals'].items():
            if any(isinstance(x, dict) and x.get('id') == a.get('id') for x in arr or []):
                return m, arr
    m = _month(a.get('month'))
    return m, Y['goals'].setdefault(m, [])


def op_goal_add(D, a, J):
    Y = board(D)
    m, L = _goal_list(Y, a, False)
    x = {'id': nid('g'), 'text': s(a.get('text'), 'text', 300, True), 'done': False}
    L.append(x)
    D.touch(DIARYD)
    return {'item': dict(x, month=m)}


def op_goal_edit(D, a, J):
    Y = board(D)
    m, L = _goal_list(Y, a)
    x = find(L, a.get('id'), '목표')
    st = _sets(a, ('text', 'done'))
    if 'text' in st:
        x['text'] = s(st['text'], 'text', 300, True)
    if 'done' in st:
        _done(x, st['done'])
    D.touch(DIARYD)
    return {'item': dict(x, month=m)}


def op_goal_delete(D, a, J):
    Y = board(D)
    m, L = _goal_list(Y, a)
    x = find(L, a.get('id'), '목표')
    L.remove(x)
    trash_put(J, '목표', x.get('text') or '목표', m, DIARYD, 'goals.' + m, x)
    D.touch(DIARYD)
    return {'deleted': [x.get('id')]}


def op_bucket_add(D, a, J):
    Y = board(D)
    x = {'id': nid('b'), 'text': s(a.get('text'), 'text', 300, True), 'done': False}
    Y['bucket'].append(x)
    D.touch(DIARYD)
    return {'item': x}


def op_bucket_edit(D, a, J):
    x = find(board(D)['bucket'], a.get('id'), '버킷리스트')
    st = _sets(a, ('text', 'done'))
    if 'text' in st:
        x['text'] = s(st['text'], 'text', 300, True)
    if 'done' in st:
        _done(x, st['done'])
    D.touch(DIARYD)
    return {'item': x}


def op_bucket_delete(D, a, J):
    Y = board(D)
    x = find(Y['bucket'], a.get('id'), '버킷리스트')
    Y['bucket'].remove(x)
    trash_put(J, '버킷리스트', x.get('text') or '버킷', '', DIARYD, 'bucket', x)
    D.touch(DIARYD)
    return {'deleted': [x.get('id')]}


def op_dday_add(D, a, J):
    Y = board(D)
    x = {'id': nid('d'), 'title': s(a.get('title'), 'title', 100, True), 'date': date_arg(a.get('date')) or None}
    if not x['date']:
        raise OpError('date 가 비어 있어요')
    Y['ddays'].append(x)
    D.touch(DIARYD)
    return {'item': x}


def op_dday_edit(D, a, J):
    x = find(board(D)['ddays'], a.get('id'), 'D-day')
    st = _sets(a, ('title', 'date'))
    if 'title' in st:
        x['title'] = s(st['title'], 'title', 100, True)
    if 'date' in st:
        x['date'] = date_arg(st['date']) or x['date']
    D.touch(DIARYD)
    return {'item': x}


def op_dday_delete(D, a, J):
    Y = board(D)
    x = find(Y['ddays'], a.get('id'), 'D-day')
    Y['ddays'].remove(x)
    trash_put(J, 'D-day', x.get('title') or 'D-day', x.get('date') or '', DIARYD, 'ddays', x)
    D.touch(DIARYD)
    return {'deleted': [x.get('id')]}


def op_mood_set(D, a, J):
    """이달의 한 줄 (달마다 하나 · 빈 글자면 지움 — 줄 하나라 휴지통엔 안 감, 지운 글은 결과 old 에)"""
    Y = board(D)
    m = _month(a.get('month'))
    if 'text' not in a:
        raise OpError('text 를 넣어 주세요 (빈 글자면 지움)')
    v = s(a.get('text'), 'text', 300)
    old = Y['mood'].get(m)
    if v:
        Y['mood'][m] = v
    else:
        Y['mood'].pop(m, None)
    D.touch(DIARYD)
    return {'item': {'month': m, 'text': v or None, 'old': old}}


def op_cell_set(D, a, J):
    """다이어리 날짜 칸의 글(memo · color · link) — 사진 · 스티커는 안 건드림 · 빈 글자면 그 칸 지움"""
    Y = board(D)
    k = date_arg(a.get('date'))
    if not k:
        raise OpError('date 가 비어 있어요')
    st = _sets(a, ('memo', 'color', 'link'))
    day = dict(Y['days'].get(k) or {})
    for key, n in (('memo', 2000), ('color', 30), ('link', 500)):
        if key in st:
            v = s(st[key], key, n)
            if v:
                day[key] = v
            else:
                day.pop(key, None)
    if day:
        Y['days'][k] = day
    else:
        Y['days'].pop(k, None)
    D.touch(DIARYD)
    o = _pick(day, ('memo', 'color', 'link'))
    if day.get('photo'):
        o['photo'] = True
    return {'item': dict(o, date=k)}


# Library · Beauty (김민정) — 사이트와 같은 모양 · 표지 그림은 안 건드림
LIB_TYPES = ('book', 'youtube', 'movie', 'drama', 'anime', 'webtoon', 'game', 'song', 'show', 'etc')


def _lib_fields(X, x, st):
    types = [t.get('key') for t in ((X.get('settings') or {}).get('lib_types') or []) if isinstance(t, dict)] or list(LIB_TYPES)
    if 'type' in st:
        if st['type'] not in types:
            raise OpError('type 은 ' + ' · '.join(types))
        x['type'] = st['type']
    if 'title' in st:
        x['title'] = s(st['title'], 'title', 200, True)
    for k, n in (('creator', 200), ('year', 10), ('memo', 3000), ('url', 500), ('ep', 20)):
        if k in st:
            v = s(st[k] if not isinstance(st[k], int) else str(st[k]), k, n)
            if v:
                x[k] = v
            else:
                x.pop(k, None)
    if 'status' in st:
        if st['status'] not in ('want', 'now', 'done'):
            raise OpError('status 는 want · now · done')
        x['status'] = st['status']
    if 'rating' in st:
        if st['rating'] is None:
            x.pop('rating', None)
        elif not isinstance(st['rating'], int) or isinstance(st['rating'], bool) or not 1 <= st['rating'] <= 5:
            raise OpError('rating 은 1~5')
        else:
            x['rating'] = st['rating']
    if 'tags' in st:
        x['tags'] = str_list(st['tags'], 'tags') or []
    if 'date' in st:
        x['date'] = date_arg(st['date']) or x.get('date') or today()
    if 'time' in st:
        x['time'] = time_arg(st['time']) or x.get('time') or hm()


LIB_KEYS = ('type', 'title', 'creator', 'year', 'status', 'rating', 'tags', 'memo', 'url', 'ep', 'date', 'time')


def op_library_add(D, a, J):
    X = mj(D)
    t = now()
    x = {'id': nid('lb'), 'type': 'etc', 'status': 'want', 'date': today(t), 'time': hm(t), 'at': stamp(t), 'from': 'muse'}
    if not a.get('title'):
        raise OpError('title 이 비어 있어요')
    _lib_fields(X, x, {k: v for k, v in a.items() if k in LIB_KEYS})
    X.setdefault('library', []).append(x)
    D.touch(MJ)
    return {'item': _lib(x)}


def op_library_edit(D, a, J):
    X = mj(D)
    x = find(X.get('library') or [], a.get('id'), 'Library')
    _lib_fields(X, x, _sets(a, LIB_KEYS))
    x['at'] = stamp()
    D.touch(MJ)
    return {'item': _lib(x)}


def op_library_delete(D, a, J):
    X = mj(D)
    x = find(X.get('library') or [], a.get('id'), 'Library')
    X['library'] = [y for y in X['library'] if y is not x]
    trash_put(J, 'Library', x.get('title') or 'Library', x.get('memo') or x.get('type') or '', MJ, 'library', x)
    D.touch(MJ)
    return {'deleted': [x.get('id')]}


def _beauty_fields(X, x, st):
    slots = [b.get('key') for b in ((X.get('settings') or {}).get('beauty_slots') or []) if isinstance(b, dict)] or ['morning', 'night', 'etc', 'shower']
    if 'slot' in st:
        if st['slot'] not in slots:
            raise OpError('slot 은 ' + ' · '.join(slots))
        x['slot'] = st['slot']
    if 'steps' in st:
        x['steps'] = str_list(st['steps'], 'steps') or []
    if 'memo' in st:
        v = s(st['memo'], 'memo', 1000)
        if v:
            x['memo'] = v
        else:
            x.pop('memo', None)
    if 'date' in st:
        x['date'] = date_arg(st['date']) or x.get('date') or today()
    if 'time' in st:
        x['time'] = time_arg(st['time']) or x.get('time') or hm()


def op_beauty_add(D, a, J):
    X = mj(D)
    t = now()
    if not a.get('slot'):
        raise OpError('slot 이 비어 있어요')
    x = {'id': nid('bt'), 'date': today(t), 'time': hm(t), 'steps': [], 'at': stamp(t), 'from': 'muse'}
    _beauty_fields(X, x, {k: v for k, v in a.items() if k in ('slot', 'steps', 'memo', 'date', 'time')})
    X.setdefault('beauty', []).append(x)
    D.touch(MJ)
    return {'item': x}


def op_beauty_edit(D, a, J):
    X = mj(D)
    x = find(X.get('beauty') or [], a.get('id'), 'Beauty')
    _beauty_fields(X, x, _sets(a, ('slot', 'steps', 'memo', 'date', 'time')))
    x['at'] = stamp()
    D.touch(MJ)
    return {'item': x}


def op_beauty_delete(D, a, J):
    X = mj(D)
    x = find(X.get('beauty') or [], a.get('id'), 'Beauty')
    X['beauty'] = [y for y in X['beauty'] if y is not x]
    trash_put(J, 'Beauty', ' '.join(filter(None, ['Beauty', x.get('date'), x.get('slot')])), ', '.join(x.get('steps') or []), MJ, 'beauty', x)
    D.touch(MJ)
    return {'deleted': [x.get('id')]}


def op_outfit_edit(D, a, J):
    """오늘의 옷: 글(memo) · 날짜 · 시각만 — 사진은 안 건드림 (추가 · 지우기는 사진이라 사이트에서)"""
    X = mj(D)
    x = find(X.get('outfit') or [], a.get('id'), '오늘의 옷')
    st = _sets(a, ('memo', 'date', 'time'))
    if 'memo' in st:
        v = s(st['memo'], 'memo', 1000)
        if v:
            x['memo'] = v
        else:
            x.pop('memo', None)
    if 'date' in st:
        x['date'] = date_arg(st['date']) or x.get('date')
    if 'time' in st:
        x['time'] = time_arg(st['time']) or x.get('time')
    x['at'] = stamp()
    D.touch(MJ)
    return {'item': dict(_pick(x, ('id', 'date', 'time', 'memo')), photo=bool(x.get('img')))}


# 퀘스트 체크 (하루 결산에 들어가는 루틴) — quest_log.<날짜>.<id> = 'HH:MM'
def op_quest_check(D, a, J):
    X = mj(D)
    q = find(X.get('quests') or [], a.get('id'), '퀘스트')
    k = date_arg(a.get('date')) or today()
    on = a.get('done', True)
    if not isinstance(on, bool):
        raise OpError('done 은 true · false')
    log = X.setdefault('quest_log', {})
    day = dict(log.get(k) or {})
    if on:
        day[q['id']] = time_arg(a.get('time')) or hm()
    else:
        day.pop(q['id'], None)
    if day:
        log[k] = day
    else:
        log.pop(k, None)
    D.touch(MJ)
    return {'item': {'id': q['id'], 'title': q.get('title'), 'date': k, 'done': on, 'time': day.get(q['id'])}}


# 마이홈 카드 기록 — myhome.js addCount · saveMemo · toggleKind · saveMeal 과 같게 (+ 요리 → 김민정 식사 복사)
#   시온 반응(Status 🐰 줄 · letter.yml)은 안 함 · 날짜 기록 하나(로그 칸)라 휴지통엔 안 감 (사이트도 그래)
MH_IDS = ('entrance', 'shoes', 'sink', 'stove', 'cook', 'upper1', 'upper2', 'lower1', 'lower2', 'washer', 'fridge', 'trash', 'kfloor',
          'recycle', 'table', 'lfloor', 'books', 'drawer', 'desk', 'bed', 'vanity', 'plant', 'closet', 'bath')
MH_MEALS = {'breakfast': '아침', 'lunch': '점심', 'dinner': '저녁', 'night': '밤'}


def _mh_at(k):
    t = now()
    return stamp(t) if k >= t.strftime('%Y-%m-%d') else k + 'T23:59:59+09:00'


def _mh_rec(H, a):
    oid = a.get('id')
    if oid not in set(MH_IDS) | set((H.get('objects') or {}).keys()):
        raise OpError(f'마이홈 카드 {oid} 을(를) 찾지 못했어요')
    k = date_arg(a.get('date')) or today()
    H.setdefault('log', {})
    return oid, k, dict((H['log'].get(oid) or {}).get(k) or {})


def _mh_put(H, oid, k, r):
    r['at'] = _mh_at(k)
    if not r.get('count') and not r.get('done') and not r.get('memo') and not r.get('meals') and not r.get('items'):
        (H['log'].get(oid) or {}).pop(k, None)
    else:
        H['log'].setdefault(oid, {})[k] = r


def _mh_out(H, oid, k):
    r = (H['log'].get(oid) or {}).get(k) or {}
    o = (H.get('objects') or {}).get(oid) or {}
    return dict({'date': k, 'id': oid, 'name': o.get('name') or oid, 'act': o.get('act') or ''}, **_pick(r, ('count', 'memo', 'items', 'meals')))


def op_myhome_count(D, a, J):
    H = myhome(D)
    oid, k, r = _mh_rec(H, a)
    if oid == 'washer':
        raise OpError('빨래는 myhome.wash 로 종류를 넣어 주세요')
    dlt = a.get('delta', 1)
    if dlt not in (1, -1):
        raise OpError('delta 는 1 또는 -1')
    n = max(0, (r.get('count') or (1 if r.get('done') else 0)) + dlt)
    if n:
        r['count'], r['done'] = n, True
    else:
        r.pop('count', None)
        r.pop('done', None)
    _mh_put(H, oid, k, r)
    D.touch(MYHOME)
    return {'item': _mh_out(H, oid, k)}


def op_myhome_memo(D, a, J):
    H = myhome(D)
    oid, k, r = _mh_rec(H, a)
    if 'memo' not in a:
        raise OpError('memo 를 넣어 주세요 (빈 글자면 지움)')
    v = s(a.get('memo'), 'memo', 1000)
    if v:
        r['memo'] = v
    else:
        r.pop('memo', None)
    _mh_put(H, oid, k, r)
    D.touch(MYHOME)
    return {'item': _mh_out(H, oid, k)}


def op_myhome_wash(D, a, J):
    H = myhome(D)
    oid, k, r = _mh_rec(H, dict(a, id='washer'))
    items = str_list(a.get('items'), 'items', 20, 30)
    if items is None:
        raise OpError('items 에 빨래 종류 목록을 넣어 주세요 (빈 목록이면 지움)')
    if items:
        r['items'], r['done'], r['count'] = items, True, len(items)
    else:
        for x in ('items', 'done', 'count'):
            r.pop(x, None)
    _mh_put(H, oid, k, r)
    D.touch(MYHOME)
    return {'item': _mh_out(H, oid, k)}


def _meal_copy(D, k, slot, m):
    """myhome.js mealToMinjung: 요리 칸 식사 → 김민정 Condition Meal (id cd_cook_<날짜>_<칸>) · 한쪽으로만"""
    X = mj(D)
    L = X.setdefault('condition', [])
    mid = 'cd_cook_%s_%s' % (k, slot)
    i = next((n for n, x in enumerate(L) if isinstance(x, dict) and x.get('id') == mid), -1)
    twin = None if i >= 0 else next((x for x in L if isinstance(x, dict) and x.get('type') == 'meal' and x.get('date') == k
                                     and x.get('slot') == slot and x.get('from') != 'myhome-cook'), None)
    if twin:   # 그 식사는 요리로 이어 둠 (cook: 1 · minjung.js Cooked) · 요리 칸을 비우면 이음만 풂
        if m and m.get('memo'):
            if not twin.get('memo') or twin.get('cook'):
                twin['memo'] = m['memo']
            twin['cook'] = 1
        else:
            twin.pop('cook', None)
        twin['at'] = stamp()
    elif not m or not m.get('memo'):
        if i >= 0:
            L.pop(i)
    else:
        it = {'id': mid, 'date': k, 'time': m.get('time') or hm(), 'at': stamp(), 'type': 'meal', 'slot': slot, 'memo': m['memo'], 'from': 'myhome-cook'}
        if i >= 0:
            L[i] = dict(L[i], **it)
        else:
            L.append(it)
    D.touch(MJ)


def op_myhome_meal(D, a, J):
    H = myhome(D)
    oid, k, r = _mh_rec(H, dict(a, id='cook'))
    slot = a.get('slot')
    if slot not in MH_MEALS:
        raise OpError('slot 은 breakfast · lunch · dinner · night')
    if 'memo' not in a:
        raise OpError('memo 를 넣어 주세요 (빈 글자면 그 끼니 지움)')
    meals = dict(r.get('meals') or {})
    m = dict(meals.get(slot) or {})
    v = s(a.get('memo'), 'memo', 500)
    if v:
        m['memo'] = v
        if a.get('time') is not None:
            m['time'] = time_arg(a.get('time'))
        elif not m.get('time'):
            m['time'] = hm()
        meals[slot] = m
    else:
        meals.pop(slot, None)
    if meals:
        r['meals'] = meals
    else:
        r.pop('meals', None)
    _mh_put(H, oid, k, r)
    D.touch(MYHOME)
    _meal_copy(D, k, slot, meals.get(slot))
    return {'item': _mh_out(H, oid, k)}


def op_myhome_clear(D, a, J):
    """그날 그 카드 기록을 통째로 지움 (요리면 김민정 식사 복사본도) · 결과 old 에 지운 기록"""
    H = myhome(D)
    oid, k, r = _mh_rec(H, a)
    if not r:
        raise OpError(f'{k} {oid} 기록이 없어요')
    (H['log'].get(oid) or {}).pop(k, None)
    D.touch(MYHOME)
    if oid == 'cook':
        for slot in (r.get('meals') or {}):
            _meal_copy(D, k, slot, None)
    return {'deleted': [oid + '/' + k], 'old': r}


# 휴지통 되살리기 (bang trash.js restore 와 같게) · 완전 삭제는 두 단계 (purge → 10분 안에 purge.confirm)
PENDING = 'data/muse/pending.json'


def _dig(o, key):
    ks = [k for k in str(key or '').split('.') if k]
    if not ks:
        raise OpError('되살릴 자리가 없어요')
    x = o
    for k in ks[:-1]:
        x[k] = x[k] if isinstance(x.get(k), dict) else {}
        x = x[k]
    if not isinstance(x.get(ks[-1]), list):
        x[ks[-1]] = []
    return x[ks[-1]]


def op_trash_restore(D, a, J):
    x = find(_trash_items(D), a.get('id'), '휴지통 항목')
    it, path = x.get('item'), x.get('path')
    if not isinstance(it, dict) or not path:
        raise OpError('되살릴 수 없는 항목이에요 (사이트 휴지통에서)')
    if path == TODO_BACK:   # 할 일은 바로 할 일 목록으로
        L = todos(D)
        if not any(str(y.get('id')) == str(it.get('id')) for y in L if isinstance(y, dict)):
            L.append(norm_todo(copy.deepcopy(it)))
        D.touch(TODOS)
    elif path in (MEMOS, MYHOME, MJ, DIARYD):
        doc = D.get(path, {})
        arr = _dig(doc, x.get('key'))
        if it.get('id') is None or not any(isinstance(y, dict) and y.get('id') == it.get('id') for y in arr):
            if it.get('at') and arr and all(isinstance(y, dict) and y.get('at') for y in arr):
                j = next((n for n, y in enumerate(arr) if y['at'] > it['at']), len(arr))
                arr.insert(j, copy.deepcopy(it))
            else:
                arr.append(copy.deepcopy(it))
        D.touch(path)
    else:
        raise OpError('이 항목은 사이트 휴지통에서 되살려 주세요')
    J['trash_drop'].append(x['id'])
    return {'item': it, 'restored': x['id']}


def op_trash_purge(D, a, J):
    """완전 삭제 1단계: 지울 것만 보여 주고 confirm 표를 줌 (아무것도 안 지움)"""
    ids = a.get('ids')
    if not isinstance(ids, list) or not 1 <= len(ids) <= 50:
        raise OpError('ids 는 휴지통 id 1~50개')
    items = [find(_trash_items(D), i, '휴지통 항목') for i in ids]
    if any(x.get('files') for x in items):
        raise OpError('파일 · 사진이 딸린 항목은 사이트 휴지통에서 완전히 지워 주세요')
    tok = secrets.token_urlsafe(12)
    J['pending'][tok] = {'ids': [x['id'] for x in items], 'exp': int(time.time()) + 600, 'fp': J.get('_fp')}
    return {'confirm': tok, 'expires_in': 600, 'items': [_pick(x, ('id', 'kind', 'title')) for x in items],
            'note': '되돌릴 수 없어요. 맞으면 10분 안에 다른 명령으로 trash.purge.confirm 에 이 confirm 을 넣어 주세요'}


def op_trash_purge_confirm(D, a, J):
    tok = a.get('confirm')
    P = dict(_PENDING)
    P.update(J['pending'])
    pe = P.get(tok) if isinstance(tok, str) else None
    if not pe or pe.get('exp', 0) < time.time() or pe.get('fp') != J.get('_fp'):
        raise OpError('confirm 이 없거나 지났어요 (trash.purge 부터 다시)')
    if tok in J['pending']:
        raise OpError('purge 와 같은 명령에선 확인할 수 없어요 (다른 명령으로 보내 주세요)')
    have = {x.get('id') for x in _trash_items(D)}
    gone = [i for i in pe['ids'] if i in have]
    J['trash_drop'].extend(gone)
    J['pending_done'].append(tok)
    return {'deleted': gone}


_PENDING = {}


def op_calendar_list(D, a, J):
    C = D.get(CAL, {})
    d0 = date_arg(a.get('from'), 'from') or today()
    d1 = date_arg(a.get('to'), 'to') or (datetime.strptime(d0, '%Y-%m-%d') + timedelta(days=7)).strftime('%Y-%m-%d')
    if d1 < d0 or (datetime.strptime(d1, '%Y-%m-%d') - datetime.strptime(d0, '%Y-%m-%d')).days > 120:
        raise OpError('기간은 120일까지 (from ≤ to)')
    ev = [e for e in (C.get('events') or []) if isinstance(e, dict) and (e.get('date') or '') <= d1 and (e.get('endDate') or e.get('date') or '') >= d0]
    ev.sort(key=lambda e: (e.get('date') or '', e.get('start') or ''))
    return {'from': d0, 'to': d1, 'events': ev, 'updated_at': C.get('updated_at')}


def mj(D):
    X = D.get(MJ, {})
    if not isinstance(X, dict):
        raise OpError('김민정 파일 모양이 달라요')
    return X


def op_day_get(D, a, J):
    X = mj(D)
    d = date_arg(a.get('date')) or today()
    cs = [c for c in X.get('condition') or [] if isinstance(c, dict) and c.get('date') == d]
    ds = [c for c in X.get('diary') or [] if isinstance(c, dict) and c.get('date') == d]
    # id 없는 옛 기록이 있으면 한 번만 id 를 붙여 둠 (사이트 화면은 그대로 · 다음부터 같은 id) · 시험 키는 안 붙임
    miss = [(c, 'cd') for c in cs if not c.get('id')] + [(c, 'dy') for c in ds if not c.get('id')]
    if miss and not J.get('_test'):
        for c, pre in miss:
            c['id'] = nid(pre)
        D.touch(MJ)
    return {'date': d, 'condition': cs, 'diary': ds}


COND_FIELDS = {'meal': {'slot'}, 'medicine': {'meds', 'other'}, 'symptom': {'tags', 'level'}, 'mood': {'mood'}}
COND_COMMON = {'memo', 'date', 'time'}


def _cond_fields(X, c, a):
    """type 별 칸 검사 + 넣기 (a 에 있는 칸만 · 넣은 뒤 그 type 에 꼭 있어야 할 칸 확인)"""
    typ = c['type']
    if typ == 'meal' and 'slot' in a:
        if a['slot'] not in ('breakfast', 'lunch', 'dinner', 'snack', 'night'):
            raise OpError('slot 은 breakfast · lunch · dinner · snack · night')
        c['slot'] = a['slot']
    elif typ == 'medicine' and ('meds' in a or 'other' in a):
        if 'meds' in a:
            meds = str_list(a['meds'], 'meds') or []
            if meds:
                c['meds'] = meds
            else:
                c.pop('meds', None)
        if 'other' in a:
            other = s(a['other'], 'other', 200)
            if other:
                c['other'] = other
            else:
                c.pop('other', None)
        c['name'] = ', '.join((c.get('meds') or []) + ([c['other']] if c.get('other') else []))
    elif typ == 'symptom' and ('tags' in a or 'level' in a):
        if 'tags' in a:
            c['tags'] = str_list(a['tags'], 'tags') or []
        if 'level' in a:
            if a['level'] is None:
                c.pop('level', None)
            elif not isinstance(a['level'], int) or isinstance(a['level'], bool) or not 1 <= a['level'] <= 5:
                raise OpError('level 은 1~5')
            else:
                c['level'] = a['level']
    elif typ == 'mood' and 'mood' in a:
        keys = [m.get('key') for m in ((X.get('settings') or {}).get('mood_list') or []) if isinstance(m, dict)] or ['love', 'good', 'okay', 'meh', 'tired', 'sad', 'anxious', 'angry']
        if a['mood'] not in keys:
            raise OpError('mood 는 ' + ' · '.join(keys))
        c['mood'] = a['mood']
    if 'memo' in a:
        memo = s(a['memo'], 'memo', 1000)
        if memo:
            c['memo'] = memo
        else:
            c.pop('memo', None)
    if 'date' in a:
        c['date'] = date_arg(a['date']) or c.get('date') or today()
    if 'time' in a:
        c['time'] = time_arg(a['time']) or c.get('time') or hm()
    if typ == 'meal' and not c.get('slot'):
        raise OpError('slot 은 breakfast · lunch · dinner · snack · night')
    if typ == 'medicine' and not c.get('meds') and not c.get('other'):
        raise OpError('meds 나 other 를 넣어 주세요')
    if typ == 'symptom' and not c.get('tags'):
        raise OpError('tags 를 넣어 주세요')
    if typ == 'mood' and not c.get('mood'):
        raise OpError('mood 를 넣어 주세요')


def op_condition_add(D, a, J):
    X = mj(D)
    typ = a.get('type')
    if typ not in COND_FIELDS:
        raise OpError('type 은 meal · medicine · symptom · mood')
    t = now()
    c = {'id': nid('cd'), 'type': typ, 'date': date_arg(a.get('date')) or today(t), 'time': time_arg(a.get('time')) or hm(t), 'at': stamp(t), 'from': 'muse'}
    _cond_fields(X, c, {k: v for k, v in a.items() if k in COND_FIELDS[typ] | {'memo'}})
    L = X.setdefault('condition', [])
    # 마이홈 요리에서 이미 들어온 같은 끼니가 있으면 새로 만들지 않고 그 기록을 고침 (사이트 minjung.js 와 같게 · 시온한테도 한 번만)
    twin = next((x for x in L if isinstance(x, dict) and typ == 'meal' and x.get('type') == 'meal' and x.get('from') == 'myhome-cook'
                 and x.get('date') == c['date'] and x.get('slot') == c.get('slot')), None) if typ == 'meal' else None
    if twin:
        c['id'], c['from'] = twin['id'], twin['from']
        if not c.get('memo') and twin.get('memo'):
            c['memo'] = twin['memo']
        L[L.index(twin)] = c
    else:
        L.append(c)
    D.touch(MJ)
    if not twin:
        if typ == 'meal':
            tell(D, J, 'cond', '🍽️ ' + {'breakfast': '아침', 'lunch': '점심', 'dinner': '저녁', 'snack': '간식', 'night': '야식'}.get(c['slot'], '식사')
                 + (' ' + c['memo'][:80] if c.get('memo') else ''), c['date'], c['id'], meal=(c['slot'], c['time']))
        else:
            tell(D, J, 'cond', '🩺 ' + {'mood': '기분', 'symptom': '증상', 'medicine': '약'}[typ] + ' '
                 + ' / '.join(x for x in [c.get('mood'), ', '.join(c.get('tags') or []), c.get('name'), c.get('memo')] if x), c['date'], c['id'])
    return {'item': c}


def _not_cook(c):
    if c.get('from') == 'myhome-cook':   # Cooked 를 끈 식사는 id 가 cd_cook_ 여도 여기서 고칠 수 있음
        raise OpError('마이홈 요리 칸에서 온 식사 기록이라 마이홈 요리에서 고쳐 주세요')


def op_condition_edit(D, a, J):
    X = mj(D)
    c = find(X.get('condition') or [], a.get('id'), '컨디션 기록')
    _not_cook(c)
    sets = a.get('set')
    if not isinstance(sets, dict) or not sets:
        raise OpError('set 에 바꿀 칸을 넣어 주세요')
    typ = c.get('type')
    if typ not in COND_FIELDS:
        raise OpError(f'고칠 수 없는 종류예요 ({typ})')
    bad = set(sets) - COND_FIELDS[typ] - COND_COMMON
    if bad:
        raise OpError(f'{typ} 에서 바꿀 수 없는 칸: ' + ', '.join(sorted(bad)) + ' (type 을 바꾸려면 지우고 새로 넣어 주세요)')
    _cond_fields(X, c, sets)
    c['at'] = stamp()
    D.touch(MJ)
    return {'item': c}


def op_condition_delete(D, a, J):
    X = mj(D)
    c = find(X.get('condition') or [], a.get('id'), '컨디션 기록')
    _not_cook(c)
    X['condition'] = [y for y in X['condition'] if y is not c]
    J['untell'].append(c.get('id'))
    label = {'meal': '식사', 'medicine': '약', 'symptom': '증상', 'mood': '기분'}.get(c.get('type'), '컨디션')
    trash_put(J, '컨디션', ' '.join(filter(None, [label, c.get('date'), c.get('time')])),
              c.get('memo') or c.get('name') or ' '.join(c.get('tags') or []) or c.get('mood') or '', MJ, 'condition', c)
    D.touch(MJ)
    return {'deleted': [c.get('id')]}


def op_diary_add(D, a, J):
    X = mj(D)
    t = now()
    d = {'id': nid('dy'), 'date': date_arg(a.get('date')) or today(t), 'time': time_arg(a.get('time')) or hm(t),
         'title': s(a.get('title'), 'title', 200) or '', 'body': s(a.get('text'), 'text', 5000, True), 'tags': str_list(a.get('tags'), 'tags') or [], 'at': stamp(t), 'from': 'muse'}
    X.setdefault('diary', []).append(d)
    D.touch(MJ)
    tell(D, J, 'diary', '📖 일기 ' + ('[' + d['title'] + '] ' if d['title'] else '') + d['body'][:300], d['date'], d['id'])
    return {'item': d}


def op_diary_edit(D, a, J):
    X = mj(D)
    d = find(X.get('diary') or [], a.get('id'), '일기')
    sets = a.get('set')
    if not isinstance(sets, dict) or not sets:
        raise OpError('set 에 바꿀 칸을 넣어 주세요')
    bad = set(sets) - {'text', 'title', 'tags', 'date', 'time'}
    if bad:
        raise OpError('바꿀 수 없는 칸: ' + ', '.join(sorted(bad)))
    if 'text' in sets:
        if '![](' in (d.get('body') or '') or d.get('imgs'):
            raise OpError('사진이 들어간 일기라 글을 바꾸면 사진 자리가 사라져요. 갠홈에서 고쳐 주세요')
        d['body'] = s(sets['text'], 'text', 5000, True)
    if 'title' in sets:
        d['title'] = s(sets['title'], 'title', 200) or ''
    if 'tags' in sets:
        d['tags'] = str_list(sets['tags'], 'tags') or []
    if 'date' in sets:
        d['date'] = date_arg(sets['date']) or d.get('date') or today()
    if 'time' in sets:
        d['time'] = time_arg(sets['time']) or d.get('time') or hm()
    d['at'] = stamp()
    D.touch(MJ)
    return {'item': d}


def op_diary_delete(D, a, J):
    X = mj(D)
    d = find(X.get('diary') or [], a.get('id'), '일기')
    X['diary'] = [y for y in X['diary'] if y is not d]
    # 사진 파일은 그대로 둠 (휴지통에서 되살리면 다시 보이게)
    trash_put(J, '일기', d.get('title') or d.get('date') or '일기', d.get('body') or '', MJ, 'diary', d)
    D.touch(MJ)
    return {'deleted': [d.get('id')]}


def _cart_done(x, on):
    # 사이트 마이홈 장바구니와 같게: 산 것 = done true + done_at, 되돌리면 done_at 지움
    x['done'] = on
    if on:
        x['done_at'] = stamp()
    else:
        x.pop('done_at', None)


def op_cart_complete(D, a, J):
    H = myhome(D)
    x = find(H.get('shopping') or [], a.get('id'), '장보기')
    on = a.get('done', True)
    if not isinstance(on, bool):
        raise OpError('done 은 true · false')
    _cart_done(x, on)
    D.touch(MYHOME)
    return {'item': x}


def op_cart_edit(D, a, J):
    H = myhome(D)
    x = find(H.get('shopping') or [], a.get('id'), '장보기')
    sets = a.get('set')
    if not isinstance(sets, dict) or not sets:
        raise OpError('set 에 바꿀 칸을 넣어 주세요')
    bad = set(sets) - {'name', 'tag', 'done'}
    if bad:
        raise OpError('바꿀 수 없는 칸: ' + ', '.join(sorted(bad)))
    if 'done' in sets and not isinstance(sets['done'], bool):
        raise OpError('done 은 true · false')
    if 'name' in sets:
        x['name'] = s(sets['name'], 'name', 200, True)
    if 'tag' in sets:
        x['tag'] = s(sets['tag'], 'tag', 40) or '장보기'
    if 'done' in sets:
        _cart_done(x, sets['done'])
    x['at'] = stamp()
    D.touch(MYHOME)
    return {'item': x}


# ---------------------------------------------------------------- 섭취 예정 Planned (2026-12-21 · ver 9)
# 저장: minjung.json planned [{id, kind, name, memo, at}] (minjung.js · simple.js 와 같음)
# 종류: minjung.js 의 PLAN_KINDS (사이트 코드 한 곳) 를 그때그때 읽음 → 종류를 사이트에 더하면 Muse 도 바로 봄
PLAN_FALLBACK = [('cook', '요리'), ('out', '외식'), ('snack', '간식'), ('delivery', '배달'), ('med', '약')]


def plan_kinds():
    try:
        src = open(os.path.join(ROOT, 'category', 'minjung', 'minjung.js'), encoding='utf-8').read()
        m = re.search(r'const\s+PLAN_KINDS\s*=\s*\[(.*?)\];', src, re.S)
        ks = re.findall(r"\[\s*'([^']+)'\s*,\s*'([^']*)'\s*\]", m.group(1)) if m else []
        return ks or PLAN_FALLBACK
    except OSError:
        return PLAN_FALLBACK


def _plan_kind(v):
    ks = plan_kinds()
    if v not in [k for k, _ in ks]:
        raise OpError('type 은 ' + ' · '.join(k for k, _ in ks) + ' 중 하나 (planned.list 의 types)')
    return v


def _plan_out(x, ks=None):
    ks = dict(ks or plan_kinds())
    return dict(_pick(x, ('id', 'name', 'memo', 'at')), type=x.get('kind'), label=ks.get(x.get('kind'), x.get('kind')))


def op_planned_list(D, a, J):
    ks = plan_kinds()
    rows = sorted([x for x in mj(D).get('planned') or [] if isinstance(x, dict)], key=lambda x: str(x.get('at') or ''), reverse=True)
    return {'items': [_plan_out(x, ks) for x in rows], 'types': [{'type': k, 'label': l} for k, l in ks]}


def op_planned_add(D, a, J):
    X = mj(D)
    x = {'id': nid('pl'), 'kind': _plan_kind(a.get('type')), 'name': s(a.get('name'), 'name', 200, True), 'at': stamp(), 'from': 'muse'}
    memo = s(a.get('memo'), 'memo', 1000)
    if memo:
        x['memo'] = memo
    X.setdefault('planned', []).append(x)
    D.touch(MJ)
    return {'item': _plan_out(x)}


def op_planned_edit(D, a, J):
    X = mj(D)
    x = find(X.get('planned') or [], a.get('id'), '섭취 예정')
    sets = _sets(a, ('type', 'name', 'memo'))
    if 'type' in sets:
        x['kind'] = _plan_kind(sets['type'])
    if 'name' in sets:
        x['name'] = s(sets['name'], 'name', 200, True)
    if 'memo' in sets:
        memo = s(sets['memo'], 'memo', 1000)
        if memo:
            x['memo'] = memo
        else:
            x.pop('memo', None)
    x['at'] = stamp()
    D.touch(MJ)
    return {'item': _plan_out(x)}


def op_planned_delete(D, a, J):
    X = mj(D)
    x = find(X.get('planned') or [], a.get('id'), '섭취 예정')
    X['planned'] = [y for y in X['planned'] if y is not x]
    trash_put(J, '섭취 예정', x.get('name') or '섭취 예정', x.get('memo') or '', MJ, 'planned', x)
    D.touch(MJ)
    return {'deleted': [x.get('id')]}


COOK_SLOTS = ('breakfast', 'lunch', 'dinner', 'night')
MEAL_EN = {'breakfast': 'Breakfast', 'lunch': 'Lunch', 'dinner': 'Dinner', 'snack': 'Snack', 'night': 'Late night'}


def _at_arg(v):
    """planned.done 의 at: 'YYYY-MM-DDTHH:MM' (초 · +09:00 있어도 됨) 또는 'YYYY-MM-DD HH:MM' · 한국 시각"""
    if v is None:
        t = now()
        return today(t), hm(t)
    m = re.match(r'^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$', v) if isinstance(v, str) else None
    if not m:
        raise OpError("at 은 'YYYY-MM-DDTHH:MM' (한국 시각)")
    k, h = m.group(1), m.group(2)
    if m.group(5) and m.group(5) not in ('+09:00', '+0900'):
        dt = datetime.fromisoformat(v.replace('Z', '+00:00')).astimezone(KST)
        k, h = dt.strftime('%Y-%m-%d'), dt.strftime('%H:%M')
    return date_arg(k), time_arg(h)


def _guess_slot(h):   # minjung.js guessSlot 과 같음 (그 시각 기준)
    n = int(h[:2])
    return 'breakfast' if n < 11 else 'lunch' if n < 16 else 'dinner' if n < 21 else 'night'


def _cook_slot(D, k, slot, memo, tm):
    """minjung.js cookEdit: 마이홈 요리 칸 log.cook[날짜].meals[끼니] 에 같은 메모 · 시각"""
    H = myhome(D)
    L = H.setdefault('log', {}).setdefault('cook', {})
    r = dict(L.get(k) or {})
    meals = dict(r.get('meals') or {})
    meals[slot] = dict(meals.get(slot) or {'from': 'minjung'}, memo=memo, time=tm or (meals.get(slot) or {}).get('time') or '')
    r['meals'] = meals
    r['at'] = stamp()
    L[k] = r
    H['updated_at'] = stamp()
    D.touch(MYHOME)


def op_planned_done(D, a, J):
    """사이트 '먹었어요'(Done) 와 같은 변환 → 진짜 기록을 만들고 Planned 에서 뺌 (한 명령 안이라 하나라도 실패하면 둘 다 취소)
    요리 = Meal + Cooked (마이홈 요리 칸) · 외식 · 배달 = Meal · 간식 = Meal(Snack) · 약 = Medicine"""
    X = mj(D)
    p = find(X.get('planned') or [], a.get('id'), '섭취 예정')
    k, tm = _at_arg(a.get('at'))
    kind = p.get('kind')
    c = {'id': nid('cd'), 'date': k, 'time': tm, 'at': stamp(), 'from': 'muse'}
    L = X.setdefault('condition', [])
    cook = False
    twin = None
    if kind == 'med':
        med = [(m.get('label') or m.get('key')) for m in ((X.get('settings') or {}).get('med_list') or []) if isinstance(m, dict)]
        names = [n for n in re.split(r'\s*,\s*', str(p.get('name') or '')) if n]
        c['type'] = 'medicine'
        meds, other = [n for n in names if n in med], ', '.join(n for n in names if n not in med)
        if meds:
            c['meds'] = meds
        if other:
            c['other'] = other
        c['name'] = ', '.join(meds + ([other] if other else []))
        if p.get('memo'):
            c['memo'] = p['memo']
    else:
        c['type'] = 'meal'
        c['slot'] = 'snack' if kind == 'snack' else _guess_slot(tm)
        c['memo'] = ' · '.join(x for x in (p.get('name'), p.get('memo')) if x)
        cook = kind == 'cook' and c['slot'] in COOK_SLOTS
        # 마이홈 요리에서 이미 들어온 같은 끼니 → 새로 안 만들고 그 기록을 고침 · 그 끼니는 요리
        twin = next((x for x in L if isinstance(x, dict) and x.get('type') == 'meal' and x.get('from') == 'myhome-cook'
                     and x.get('date') == k and x.get('slot') == c['slot']), None)
        if twin:
            c['id'], c['from'] = twin['id'], twin['from']
            cook = True
        if cook:
            if not (c.get('from') == 'myhome-cook' and c['id'] == 'cd_cook_%s_%s' % (k, c['slot'])):
                if c.get('from') == 'myhome-cook':
                    del c['from']
                c['cook'] = 1
            _cook_slot(D, k, c['slot'], re.sub(r'<[^>]+>', ' ', c['memo']).strip() or MEAL_EN.get(c['slot'], ''), tm)
    if twin:
        L[L.index(twin)] = c
    else:
        L.append(c)
    X['planned'] = [y for y in X['planned'] if y is not p]
    D.touch(MJ)
    if not twin:
        tell(D, J, 'cond', ('🍽️ ' + MEAL_EN.get(c.get('slot'), '') + ' ' + c.get('memo', '')) if c['type'] == 'meal' else ('🩺 약 ' + c['name']), k, c['id'])
    return {'done': p.get('id'), 'record': {'id': c['id'], 'type': c['type'], 'slot': c.get('slot'), 'cooked': bool(cook)}, 'item': c}


def op_clear(D, a, J):
    rids = a.get('rids')
    if not isinstance(rids, list) or not all(isinstance(r, str) and re.match(r'^[0-9a-f]{16,64}$', r) for r in rids):
        raise OpError('rids 는 결과 id 목록')
    J['clear'].extend(rids)
    return {'clear': len(rids)}


OPS = {
    'bridge.ping': op_ping, 'bridge.clear': op_clear,
    'todos.list': op_todos_list, 'todos.add': op_todos_add, 'todos.edit': op_todos_edit, 'todos.complete': op_todos_complete, 'todos.delete': op_todos_delete,
    'memos.list': op_memos_list, 'memos.add': op_memos_add, 'memos.edit': op_memos_edit, 'memos.delete': op_memos_delete,
    'cart.list': op_cart_list, 'cart.add': op_cart_add, 'cart.edit': op_cart_edit, 'cart.complete': op_cart_complete, 'cart.delete': op_cart_delete,
    'entrance.list': op_entrance_list, 'entrance.add': op_entrance_add, 'entrance.edit': op_entrance_edit, 'entrance.delete': op_entrance_delete,
    'calendar.list': op_calendar_list,
    'planned.list': op_planned_list, 'planned.add': op_planned_add, 'planned.edit': op_planned_edit, 'planned.delete': op_planned_delete, 'planned.done': op_planned_done,
    'diary.board': op_diary_board, 'me.get': op_me_get, 'library.list': op_library_list, 'myhome.log': op_myhome_log,
    'trash.list': op_trash_list, 'trash.get': op_trash_get, 'receipt.get': op_receipt_get,
    'goal.add': op_goal_add, 'goal.edit': op_goal_edit, 'goal.delete': op_goal_delete,
    'bucket.add': op_bucket_add, 'bucket.edit': op_bucket_edit, 'bucket.delete': op_bucket_delete,
    'dday.add': op_dday_add, 'dday.edit': op_dday_edit, 'dday.delete': op_dday_delete,
    'mood.set': op_mood_set, 'cell.set': op_cell_set,
    'library.add': op_library_add, 'library.edit': op_library_edit, 'library.delete': op_library_delete,
    'beauty.add': op_beauty_add, 'beauty.edit': op_beauty_edit, 'beauty.delete': op_beauty_delete,
    'outfit.edit': op_outfit_edit, 'quest.check': op_quest_check,
    'myhome.count': op_myhome_count, 'myhome.memo': op_myhome_memo, 'myhome.wash': op_myhome_wash, 'myhome.meal': op_myhome_meal, 'myhome.clear': op_myhome_clear,
    'trash.restore': op_trash_restore, 'trash.purge': op_trash_purge, 'trash.purge.confirm': op_trash_purge_confirm,
    'day.get': op_day_get, 'condition.add': op_condition_add, 'condition.edit': op_condition_edit, 'condition.delete': op_condition_delete,
    'diary.add': op_diary_add, 'diary.edit': op_diary_edit, 'diary.delete': op_diary_delete,
}
READ_ONLY = {'bridge.ping', 'todos.list', 'memos.list', 'cart.list', 'entrance.list', 'calendar.list', 'day.get',
             'diary.board', 'me.get', 'library.list', 'myhome.log', 'trash.list', 'trash.get', 'receipt.get', 'planned.list'}


# ---------------------------------------------------------------- 키
def bot_key():
    pem = os.environ.get('MUSE_BRIDGE_KEY') or ''
    if not pem.strip():
        raise SystemExit('MUSE_BRIDGE_KEY Secret 이 없어요')
    k = MC.load_private(pem)
    with open(p(BOT_PUB), 'rb') as f:
        if MC.raw_pub(MC.load_public(f.read())) != MC.raw_pub(k):
            raise SystemExit('MUSE_BRIDGE_KEY 가 .muse/bot.pub.pem 과 맞지 않아요')
    return k


def senders():
    """보낼 수 있는 쪽: Muse 공개키 (+ 시험 키 .muse/test-*.pub.pem 은 읽기만)"""
    out = {}
    with open(p(MUSE_PUB), 'rb') as f:
        k = MC.load_public(f.read())
        out[MC.fingerprint(k)] = (k, False)
    d = p('.muse')
    for n in sorted(os.listdir(d)) if os.path.isdir(d) else []:
        if n.startswith('test-') and n.endswith('.pub.pem'):
            with open(os.path.join(d, n), 'rb') as f:
                k = MC.load_public(f.read())
                out.setdefault(MC.fingerprint(k), (k, True))
    return out


def rid_of(cid):
    return hashlib.sha256(('muse-bridge/rid/' + cid).encode()).hexdigest()[:24]


def used_key(cid):
    return hashlib.sha256(('muse-bridge/used/' + cid).encode()).hexdigest()[:32]


def parse_exp(v):
    if isinstance(v, (int, float)) and not isinstance(v, bool):
        return float(v)
    if isinstance(v, str):
        try:
            return datetime.fromisoformat(v.replace('Z', '+00:00')).timestamp()
        except ValueError:
            pass
    raise OpError('exp 는 유닉스 초 또는 ISO 시각')


# ---------------------------------------------------------------- 실행
def new_journal():
    return {'trash': [], 'used': {}, 'out': {}, 'drop_in': [], 'clear': [], 'restore_clear': False, 'sync': {}, 'tell': [], 'untell': [], 'trash_drop': [], 'pending': {}, 'pending_done': []}


def handle(env, D, J, keys, bot, used_now, t0):
    """봉투 하나 → (결과 dict, 보낼 공개키) · 못 열면 (None, None)"""
    frm = env.get('from') if isinstance(env, dict) else None
    if frm not in keys:
        return None, None
    spub, test = keys[frm]
    try:
        cmd = MC.open_json(env, 'cmd', bot, spub)
    except (MC.EnvelopeError, ValueError):
        return None, None
    res = {'v': 1, 'ver': ver(), 'at': stamp(), 'ok': False}
    cid = cmd.get('id') if isinstance(cmd, dict) else None
    if not isinstance(cid, str) or not ID_RE.match(cid):
        return None, None   # id 없으면 결과 파일 이름도 못 정함
    res['id'] = cid
    try:
        exp = parse_exp(cmd.get('exp'))
        if exp <= t0:
            raise OpError('만료된 명령이에요')
        if exp - t0 > MAX_TTL + 60:
            raise OpError('exp 는 24시간 안이어야 해요')
        uk = used_key(cid)
        if uk in used_now or uk in J['used']:
            raise OpError('이미 쓴 id 예요 (재실행 막음)')
        J['used'][uk] = int(exp)
        ops = cmd.get('ops')
        if not isinstance(ops, list) or not 1 <= len(ops) <= 50:
            raise OpError('ops 는 1~50개 목록')
        D.begin()
        tr0, cl0, sy0, te0, un0 = len(J['trash']), len(J['clear']), copy.deepcopy(J['sync']), len(J['tell']), len(J['untell'])
        td0, pe0, pd0 = len(J['trash_drop']), dict(J['pending']), len(J['pending_done'])
        J['_fp'], J['_test'] = frm, test
        out = []
        try:
            for i, o in enumerate(ops):
                name = o.get('op') if isinstance(o, dict) else None
                if name not in OPS:
                    raise OpError(f'ops[{i}]: 모르는 명령 {name!r}')
                if test and name not in READ_ONLY:
                    raise OpError(f'ops[{i}]: 시험 키는 읽기만 돼요')
                try:
                    out.append({'op': name, 'ok': True, 'data': OPS[name](D, o, J)})
                except OpError as e:
                    raise OpError(f'ops[{i}] {name}: {e}')
        except Exception:
            D.rollback()
            del J['trash'][tr0:]
            del J['clear'][cl0:]
            J['sync'] = sy0
            del J['tell'][te0:]
            del J['untell'][un0:]
            del J['trash_drop'][td0:]
            J['pending'] = pe0
            del J['pending_done'][pd0:]
            raise
        D.commit()
        res['ok'] = True
        res['results'] = out
    except OpError as e:
        res['error'] = str(e)
    except Exception as e:   # 코드 문제 · 내용은 결과(잠김)에만
        res['error'] = '처리하다 멈췄어요: ' + type(e).__name__
    return res, spub


def restore_todos(D, J):
    """사이트 휴지통에서 되살린 할 일 → todos.json (이미 있으면 건너뜀)"""
    try:
        back = vault.read_json(p(TODO_BACK))
    except FileNotFoundError:
        return 0
    items = [x for x in (back or {}).get('items') or [] if isinstance(x, dict) and x.get('id') is not None]
    J['restore_clear'] = bool((back or {}).get('items'))
    if not items:
        return 0
    D.begin()
    L = todos(D)
    have = {str(x.get('id')) for x in L if isinstance(x, dict)}
    n = 0
    for x in items:
        if str(x['id']) not in have:
            L.append(norm_todo(copy.deepcopy(x)))
            have.add(str(x['id']))
            n += 1
    D.touch(TODOS)
    D.commit()
    return n


def cmd_run(in_dir, jpath):
    t0 = time.time()
    D, J = Docs(), new_journal()
    n_back = restore_todos(D, J)
    files = sorted(f for f in os.listdir(in_dir) if f.endswith('.json')) if os.path.isdir(in_dir) else []
    envs = []
    for f in files:
        J['drop_in'].append(f)
        try:
            with open(os.path.join(in_dir, f), 'rb') as fh:
                envs.append(json.loads(fh.read().decode('utf-8')))
        except (ValueError, OSError):
            envs.append(None)
    if os.environ.get('MUSE_CMD', '').strip():
        try:
            envs.append(json.loads(os.environ['MUSE_CMD']))
        except ValueError:
            envs.append(None)
    ok = bad = rej = 0
    if envs:
        bot, keys = bot_key(), senders()
        used_now = load_used(t0)
        _SYNC.clear()
        _SYNC.update(load_sync())
        _PENDING.clear()
        _PENDING.update(load_pending())
        for env in envs:
            res, spub = handle(env, D, J, keys, bot, used_now, t0)
            if res is None:
                rej += 1
                continue
            ok += res['ok']
            bad += not res['ok']
            # 이미 쓴 id 로 다시 온 명령: 그 id 의 결과 파일이 남아 있으면 덮지 않음 (처음 결과가 그대로 보이게)
            soft = not res['ok'] and res.get('error', '').startswith('이미 쓴 id')
            J['out'][rid_of(res['id'])] = {'env': MC.seal_json(res, 'res', bot, spub), 'soft': soft}
    changed = D.save()
    with open(jpath, 'w') as f:
        json.dump(J, f, ensure_ascii=False)
    apply_white(J)
    print(f'명령 {len(envs)}개: 성공 {ok} · 실패 {bad} · 거부 {rej} · 되살린 할 일 {n_back} · 바뀐 기록 파일 {len(changed)}개')
    return 0


def load_used(t0):
    try:
        U = vault.read_json(p(USED))
    except FileNotFoundError:
        return {}
    return {k: v for k, v in (U.get('ids') or {}).items() if v > t0}


def wj(path, obj):
    os.makedirs(os.path.dirname(p(path)), exist_ok=True)
    vault.write_json(p(path), obj)


def load_sync():
    try:
        S = vault.read_json(p(SYNC))
    except FileNotFoundError:
        return {}
    return (S or {}).get('s') or {}


def load_pending():
    try:
        P = vault.read_json(p(PENDING))
    except FileNotFoundError:
        return {}
    return {k: v for k, v in ((P or {}).get('p') or {}).items() if v.get('exp', 0) > time.time()}


def apply_white(J):
    """white 쪽: 휴지통 · 쓴 id · 결과 파일 · 받은 명령 파일 지우기 · 오래된 결과 지우기 (replay 에서도 같은 것)"""
    t0 = time.time()
    if J['trash'] or J.get('trash_drop'):
        try:
            T = vault.read_json(p(TRASH))
        except FileNotFoundError:
            T = {'items': []}
        T = T if isinstance(T, dict) and isinstance(T.get('items'), list) else {'items': []}
        have = {x.get('id') for x in T['items'] if isinstance(x, dict)}
        T['items'] += [x for x in J['trash'] if x['id'] not in have]
        drop = set(J.get('trash_drop') or [])
        T['items'] = [x for x in T['items'] if not (isinstance(x, dict) and x.get('id') in drop)]
        wj(TRASH, T)
    if J.get('pending') or J.get('pending_done'):
        P = load_pending()
        P.update(J.get('pending') or {})
        for t in J.get('pending_done') or []:
            P.pop(t, None)
        wj(PENDING, {'v': 1, 'p': P})
    if J['used']:
        U = {'v': 1, 'ids': load_used(t0)}
        U['ids'].update(J['used'])
        wj(USED, U)
    if J.get('sync'):
        S = {'v': 1, 's': load_sync()}
        for fp, lists in J['sync'].items():
            S['s'].setdefault(fp, {}).update(lists)
        wj(SYNC, S)
    if J.get('restore_clear'):
        wj(TODO_BACK, {'items': []})
    os.makedirs(p(OUT_DIR), exist_ok=True)
    stamp_s = str(int(t0))
    have = {f.split('-', 1)[1][:-5] for f in os.listdir(p(OUT_DIR)) if re.match(r'^\d+-[0-9a-f]+\.json$', f)}
    for rid, o in J['out'].items():
        if o['soft'] and rid in have:
            continue
        with open(p(f'{OUT_DIR}/{stamp_s}-{rid}.json'), 'w') as f:
            json.dump(o['env'], f, separators=(',', ':'))
            f.write('\n')
    clear = set(J['clear'])
    for f in os.listdir(p(OUT_DIR)):
        m = re.match(r'^(\d+)-([0-9a-f]+)\.json$', f)
        if m and (m.group(2) in clear or t0 - int(m.group(1)) > OUT_KEEP):
            os.remove(p(f'{OUT_DIR}/{f}'))
    for f in J['drop_in']:
        if os.path.exists(p(f'{IN_DIR}/{f}')):
            os.remove(p(f'{IN_DIR}/{f}'))


def cmd_replay(jpath):
    with open(jpath) as f:
        J = json.load(f)
    apply_white(J)
    print('white 쪽 다시 적용')
    return 0


def cmd_announce(jpath, flag):
    """3단계: 시온 Status 대화에 🐰 줄 넣기 · 지운 컨디션의 줄과 시온 반응 빼기 (몇 번 다시 해도 같은 결과)
    넣은 줄이 있으면 flag 파일을 만들어 둠 → 워크플로가 letter.yml status 를 한 번 부름"""
    with open(jpath) as f:
        J = json.load(f)
    tells, untell = J.get('tell') or [], [c for c in J.get('untell') or [] if c]
    if not tells and not untell:
        print('알릴 것 없음')
        return 0
    try:
        L = vault.read_json(p(LETTERS))
    except FileNotFoundError:
        L = {}
    L = L if isinstance(L, dict) else {}
    st = L.setdefault('status', {})
    talk = [r for r in st.get('talk') or []]
    n0 = len(talk)
    if untell:
        gone = {r.get('id') for r in talk if isinstance(r, dict) and ((r.get('src') == 'record' and r.get('cid') in untell)
                or (r.get('src') == 'myhome' and isinstance(r.get('ref'), dict) and r['ref'].get('o') == 'cook'
                    and any(c == 'cd_cook_%s_%s' % (r['ref'].get('d'), r['ref'].get('s')) for c in untell)))}
        talk = [r for r in talk if not (isinstance(r, dict) and (r.get('id') in gone or r.get('re') in gone))]
    have = {r.get('id') for r in talk if isinstance(r, dict)}
    new = [r for r in tells if r['id'] not in have]
    talk = (talk + new)[-3000:]
    if len(talk) == n0 and not new:
        print('알릴 것 없음 (이미 반영)')
        return 0
    st['talk'] = talk
    vault.write_json(p(LETTERS), L)
    if new:
        open(flag, 'w').write('1')
    print(f'시온한테 알림 {len(new)}줄 · 뺀 줄 {n0 + len(new) - len(talk)}')
    return 0


def cmd_keygen():
    """새 봇 키쌍. 공개키는 .muse/bot.pub.pem 에 쓰고, 비밀키 PEM 은 표준 출력으로만 (워크플로가 그대로 gh secret set 에 넘김)"""
    from cryptography.hazmat.primitives.asymmetric.x25519 import X25519PrivateKey
    k = X25519PrivateKey.generate()
    os.makedirs(p('.muse'), exist_ok=True)
    with open(p(BOT_PUB + '.new'), 'w') as f:
        f.write(MC.public_pem(k))
    sys.stdout.write(MC.private_pem(k))
    return 0


def cmd_selftest():
    """봇 키 확인 + 실제 기록으로 끝까지 한 바퀴 (이번만 쓰는 시험 키 · 읽기만 · 아무것도 저장 안 함)"""
    from cryptography.hazmat.primitives.asymmetric.x25519 import X25519PrivateKey
    k = bot_key()
    m = senders()
    print(f'봇 키 맞음 · 봇 지문 {MC.fingerprint(k)} · 보낼 수 있는 키 {len(m)}개 ({", ".join(fp + (" 시험" if t else "") for fp, (_, t) in m.items())})')
    me = X25519PrivateKey.generate()
    cid = 'selftest-' + secrets.token_hex(8)
    env = MC.seal_json({'id': cid, 'exp': int(time.time()) + 300, 'ops': [{'op': 'bridge.ping'}, {'op': 'todos.list'}, {'op': 'calendar.list'}]}, 'cmd', me, MC.load_public(MC.public_pem(k)))
    res, spub = handle(env, Docs(), new_journal(), {MC.fingerprint(me): (me.public_key(), True)}, k, {}, time.time())
    back = MC.open_json(MC.seal_json(res, 'res', k, spub), 'res', me, MC.load_public(MC.public_pem(k)))
    if not back.get('ok'):
        print('끝까지 시험: 실패 · ' + str(back.get('error', ''))[:80])
        return 1
    print('끝까지 시험 (잠그기 → 풀기 → 할 일 · 달력 읽기 → 결과 잠그기 → 풀기): 성공')
    return 0


if __name__ == '__main__':
    a = sys.argv[1:]
    try:
        if a[:1] == ['run'] and len(a) == 3:
            sys.exit(cmd_run(a[1], a[2]))
        elif a[:1] == ['announce'] and len(a) == 3:
            sys.exit(cmd_announce(a[1], a[2]))
        elif a[:1] == ['replay'] and len(a) == 2:
            sys.exit(cmd_replay(a[1]))
        elif a == ['keygen']:
            sys.exit(cmd_keygen())
        elif a == ['selftest']:
            sys.exit(cmd_selftest())
        else:
            sys.exit(__doc__)
    except vault.VaultError as e:
        sys.exit(str(e))
