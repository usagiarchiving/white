"""클린룸 노트 다리 (lab-bridge.yml 이 부름) — 다른 채팅의 Claude 가 정리한 노트를 'lab' 카테고리 글로. 형식은 .lab/README.md

  python lab_bridge.py run      # .lab/in/*.json 처리 → 글 · 사진 저장(잠김) · 결과 .lab/out/<같은 이름>.json (평문엔 내용 없음 · 읽은 것은 env 에 잠김)

할 수 있는 것: lab 카테고리만 — 글 읽기 · 추가 · 고치기 · 지우기(휴지통), data/lab.json 웨이퍼 · 장비 줄도 같게. 공개 · 완전히 지우기 · 다른 카테고리는 안 됨.
고치기 · 지우기는 읽을 때 받은 rev 가 지금과 같을 때만 (그 사이 사용자가 바꿨으면 거부).
보낸 사람 확인은 'white main 에 올릴 수 있는 권한' 하나 → 그 권한이 있으면 노트를 읽을 수 있음. 읽은 것은 보낸 쪽 일회용 공개키로 잠가서 돌려줌.
로그 · 커밋 · 결과에는 글 내용을 남기지 않음.
"""
import base64
import hashlib
import hmac
import io
import json
import os
import re
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import muse_crypto as MC  # noqa: E402
import vault  # noqa: E402

BOARD, IN, OUT = 'lab', '.lab/in', '.lab/out'
POSTS, TRASH, LAB = 'data/posts.json', 'data/trash.json', 'data/lab.json'
NAME = re.compile(r'^[A-Za-z0-9_-]{8,64}\.json$')
KEY = re.compile(r'^[A-Za-z0-9_-]{4,64}$')
IMG = re.compile(r'(!\[[^\]\n]*\]\()img:([A-Za-z0-9_-]{1,40})(\))')
KEEP, MAX_TTL = 72 * 3600, 24 * 3600
PIC = re.compile(r'!\[[^\]\n]*\]\(([^)\s]+)\)')
PATHI = re.compile(r'data/images/[A-Za-z0-9_-]+\.[a-z0-9]{2,5}')
MAX_READ = 12 * 1024 * 1024   # 한 번에 읽을 사진 합
MAX_BODY, MAX_IMGS, MAX_IMG, MAX_SIDE = 60000, 12, 12 * 1024 * 1024, 2000


class Bad(Exception):
    """결과에 그대로 나가는 짧은 이유 (내용 넣지 말 것)"""


def p(x):
    return os.path.join(vault.ROOT, x)


def sha(x):
    return hashlib.sha256(x.encode() if isinstance(x, str) else x).hexdigest()[:24]


def meta_hash(e):
    return sha(json.dumps([e.get('title'), e.get('date'), e.get('summary') or '', e.get('tags') or []], ensure_ascii=False))


def read_json(path, default):
    try:
        return vault.read_json(p(path))
    except FileNotFoundError:
        return default


def text(v, name, n, need=False):
    if v is None:
        v = ''
    if not isinstance(v, str) or len(v) > n or (need and not v.strip()):
        raise Bad('%s: 비었거나 너무 길거나 글자가 아니에요 (%d자까지)' % (name, n))
    return v.strip()


def open_note(env, bot, t0):
    try:
        spk = MC.X25519PublicKey.from_public_bytes(base64.b64decode(env['spk'], validate=True))
        o = MC.open_json(env, 'lab', bot, spk)
        o['_spk'] = spk
    except Exception:
        raise Bad('봉투를 못 열었어요 (.lab/client.py 로 다시 만들어 주세요)')
    if not isinstance(o, dict) or isinstance(o.get('exp'), bool) or not isinstance(o.get('exp'), (int, float)) or not t0 < o['exp'] <= t0 + MAX_TTL + 300:
        raise Bad('exp: 지금부터 24시간 안의 유닉스 초여야 해요')
    return o


def clean_image(raw):
    """픽셀만 새로 그려 메타데이터(EXIF · GPS · 색 프로필 · 주석)를 다 버림 · 긴 변 2000px 까지"""
    from PIL import Image, ImageOps
    Image.MAX_IMAGE_PIXELS = 60_000_000
    try:
        im = Image.open(io.BytesIO(raw), formats=('JPEG', 'PNG', 'WEBP'))
        if im.size[0] * im.size[1] > 60_000_000:
            raise ValueError
        im = ImageOps.exif_transpose(im)
        im.thumbnail((MAX_SIDE, MAX_SIDE))
        alpha = im.mode in ('RGBA', 'LA', 'PA') or 'transparency' in im.info
        mode = 'RGBA' if alpha else 'RGB'
        c = Image.new(mode, im.size)
        c.paste(im.convert(mode))
        out = io.BytesIO()
        c.save(out, 'PNG', optimize=True) if alpha else c.save(out, 'JPEG', quality=90, optimize=True)
        return out.getvalue(), 'png' if alpha else 'jpg'
    except Exception:
        raise Bad('images: 못 여는 사진이 있어요 (jpg · png · webp)')


def view_image(raw):
    """읽어 보기용 사본: 긴 변 1600px JPEG (답이 저장소 기록에 그대로 남아서 원본째 보내면 한 번에 10MB 넘게 쌓임 · 원본은 안 바뀜)"""
    from PIL import Image
    try:
        im = Image.open(io.BytesIO(raw))
        big = max(im.size) > 1600
        if not big and len(raw) < 400 * 1024:
            return raw
        im.thumbnail((1600, 1600))
        if im.mode != 'RGB':
            a = im.convert('RGBA')
            im = Image.alpha_composite(Image.new('RGBA', a.size, (255, 255, 255, 255)), a).convert('RGB')
        out = io.BytesIO()
        im.save(out, 'JPEG', quality=82, optimize=True, progressive=True)
        return out.getvalue() if out.tell() < len(raw) else raw
    except Exception:
        return raw


def images_of(o):
    L = o.get('images') or []
    if not isinstance(L, list) or len(L) > MAX_IMGS:
        raise Bad('images: %d장까지예요' % MAX_IMGS)
    out = {}
    for x in L:
        n = x.get('name') if isinstance(x, dict) else None
        if not isinstance(n, str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,40}', n) or n in out:
            raise Bad('images: name 은 겹치지 않는 영문 · 숫자 · _ - (40자까지)')
        try:
            raw = base64.b64decode(x.get('data') or '', validate=True)
        except Exception:
            raise Bad('images: data 는 base64')
        if not raw or len(raw) > MAX_IMG:
            raise Bad('images: 한 장에 12MB 까지예요')
        img, ext = clean_image(raw)
        # 이름 = 비밀 키를 섞은 해시: 다시 돌려도 같은 이름 · 밖에서는 내용을 짐작할 수 없음
        h = hmac.new(os.environ['VAULT_KEY'].strip().encode(), b'lab-img|' + img, hashlib.sha256).hexdigest()[:20]
        out[n] = ('data/images/%s.%s' % (h, ext), img)
    return out


def write(path, data):
    os.makedirs(os.path.dirname(p(path)), exist_ok=True)
    vault.write_bytes(p(path), data) if isinstance(data, bytes) else vault.write_text(p(path), data)


def taken(pid, body):
    """그 이름 본문이 이미 있나 (밀려서 다시 돌 때 이 노트 본문만 먼저 올라가 있으면 그 자리 그대로)"""
    f = p('data/post/%s.txt' % pid)
    return vault.exists(f) and vault.read_bytes(f).decode().strip() != body.strip()


def link(e):
    return 'https://hasion.love/#%s/%d' % (BOARD, e['n'])


def meta_of(o):
    title, date = text(o.get('title'), 'title', 120, True), o.get('date')
    try:
        time.strptime(date, '%Y-%m-%d')
        assert re.fullmatch(r'\d{4}-\d\d-\d\d', date)
    except Exception:
        raise Bad('date: YYYY-MM-DD')
    tags = o.get('tags') or []
    if not isinstance(tags, list) or len(tags) > 12 or not all(isinstance(t, str) and 0 < len(t.strip()) <= 30 for t in tags):
        raise Bad('tags: 글자 목록 (12개 · 30자까지)')
    return title, date, text(o.get('summary'), 'summary', 300), list(dict.fromkeys(t.strip().lstrip('#') for t in tags))


def body_of(e):
    try:
        return vault.read_bytes(p(e['file'])).decode() if e.get('file') else ''
    except FileNotFoundError:
        return ''


def rev_of(e, body):
    """읽은 뒤 바뀌었는지 = 제목 등 지문 . 본문 지문"""
    return meta_hash(e)[:12] + '.' + sha(body.strip())[:12]


def find(o, db):
    n = o.get('n')
    if isinstance(n, bool) or not isinstance(n, int):
        raise Bad('n: 글 번호 (숫자)')
    e = next((x for x in db.get('posts') or [] if x.get('board') == BOARD and x.get('n') == n), None)
    if not e:
        raise Bad('lab 에 그 번호 글이 없어요 (지웠거나 다른 카테고리)')
    return e


STALE = '읽은 뒤에 바뀐 글이라 그대로 뒀어요 (다시 읽고 고쳐 주세요)'


def in_trash(test):
    return any(isinstance(x, dict) and isinstance(x.get('item'), dict) and test(x) for x in read_json(TRASH, {}).get('items') or [])


def to_trash(kind, title, about, path, key, item, files=None):
    """bang trash.js part() 와 같은 모양 · 30일 뒤 사이트가 완전히 지움 (그 전엔 되살리기)"""
    t = read_json(TRASH, {})
    tid = 't' + sha(json.dumps([time.time(), title, os.urandom(8).hex()]))[:14]
    x = {'id': tid, 'del': time.strftime('%Y-%m-%dT%H:%M:%S.000Z', time.gmtime()), 'kind': kind, 'title': str(title)[:80], 'text': str(about or '')[:4000], 'path': path, 'key': key, 'item': item, 'from': 'lab'}
    if files:
        x['files'] = files
    if kind == '글':
        x['href'] = '#trash=' + tid
    t.setdefault('items', []).append(x)
    write(TRASH, json.dumps(t, ensure_ascii=False, separators=(',', ':')) + '\n')


def split_no(v):
    """'1 (이전 #20)' → ('1', '#20') (사이트 lab.js splitNo 와 같게)"""
    v = str(v or '').lstrip('#').strip()
    m = re.match(r'(.+?)\s*\(\s*이전\s*(.+?)\s*\)$', v)
    return m.groups() if m else (v, '')


def row_rev(x):
    return sha(json.dumps(x, ensure_ascii=False, sort_keys=True))[:16]


def lab_out():
    d = read_json(LAB, {})
    return {'memo': d.get('memo') or '', **{k: [dict(x, rev=row_rev(x)) for x in d.get(k) or []] for k in ('wafers', 'tools')}}


def do_read(o, db):
    posts = [x for x in db.get('posts') or [] if x.get('board') == BOARD]
    full = o.get('op') == 'read'
    if full and o.get('n', 'all') != 'all':
        ns = o['n'] if isinstance(o['n'], list) else [o['n']]
        posts = [find({'n': n}, db) for n in ns]
    notes, pics, size, want = [], {}, 0, []
    for e in posts:
        body = body_of(e)
        x = {'n': e.get('n'), 'title': e.get('title') or '', 'date': e.get('date') or '', 'summary': e.get('summary') or '', 'tags': e.get('tags') or [], 'public': not e.get('hidden'), 'rev': rev_of(e, body)}
        if (e.get('br') or {}).get('k'):
            x['key'] = e['br']['k']
        if full:
            x['body'] = body
            if o.get('images'):
                want += PIC.findall(body)
        notes.append(x)
    out = {'notes': notes}
    if o.get('lab') or not full:
        out['lab'] = lab_out()
    if o.get('wafer') is not None:   # 그 번호 웨이퍼 사진까지
        out['lab'] = lab_out()
        want += [y.get('u') or '' for w in out['lab']['wafers'] if split_no(w.get('no'))[0] == split_no(o['wafer'])[0] for y in w.get('img') or []]
    for path in want:
        if PATHI.fullmatch(path) and path not in pics and vault.exists(p(path)):
            raw = vault.read_bytes(p(path))
            if not o.get('orig'):
                raw = view_image(raw)
            size += len(raw)
            if size > MAX_READ:
                raise Bad('images: 사진이 너무 많아요 (글을 나눠서 읽어 주세요)')
            pics[path] = base64.b64encode(raw).decode()
    if pics:
        out['images'] = pics
    return {'ok': True, 'act': o['op'], '_seal': out}


def do_edit(o, db):
    """번호로 고치기 (사이트에서 쓴 글도) · 안 보낸 칸은 그대로 · 예전 사진 파일은 안 지움"""
    e, posts = find(o, db), db['posts']
    if e.get('cave') or not str(e.get('file') or '').endswith('.txt'):
        raise Bad('이 글은 다리로 못 고쳐요 (사이트에서)')
    cur = body_of(e)
    want = dict(zip(('title', 'date', 'summary', 'tags'), meta_of({k: o[k] if k in o else e.get(k) for k in ('title', 'date', 'summary', 'tags')})))
    body = text(o['body'], 'body', MAX_BODY, True).replace('\r', '') if 'body' in o else cur.strip()
    new = images_of(o)
    names = dict((e.get('br') or {}).get('i') or {})
    names.update({n: v[0] for n, v in new.items()})
    # 원래 글에 있던 사진 주소는 그대로 둘 수 있음 · 새로 넣는 건 img:이름 만
    ok, used = set(PIC.findall(cur)), {}
    if any(not x.startswith('img:') and x not in ok for x in PIC.findall(body)) or len(PIC.findall(body)) != len(re.findall(r'!\[[^\]\n]*\]\(', body)):
        raise Bad('body: 새 사진은 ![설명](img:이름) 으로만 (바깥 주소 안 됨)')

    def sub(m):
        if m.group(2) not in names:
            raise Bad('body: images 에 없는 사진 이름이 있어요')
        used[m.group(2)] = names[m.group(2)]
        return m.group(1) + names[m.group(2)] + m.group(3)
    body = IMG.sub(sub, body) + '\n'
    if set(new) - set(used):
        raise Bad('images: 본문에 안 쓴 사진이 있어요')
    same_body, same_meta = cur.strip() == body.strip(), meta_hash(e) == meta_hash(want)
    if same_body and same_meta:
        return {'ok': True, 'act': 'same', 'n': e['n'], 'url': link(e), 'rev': rev_of(e, cur)}
    m, _, h = str(o.get('rev') or '').partition('.')
    # 본문만 먼저 올라간 채 다시 돈 경우(same_body)는 이어서
    if m != meta_hash(e)[:12] or (h != sha(cur.strip())[:12] and not (h and same_body and 'body' in o)):
        raise Bad(STALE)
    for k, v in want.items():
        e[k] = v
        if not v:
            del e[k]
    if e.get('br'):
        e['br'].update(h=sha(body.strip()), m=meta_hash(e))
        i = {n: x for n, x in names.items() if x in PIC.findall(body)}
        e['br'].pop('i', None)
        if i:
            e['br']['i'] = i
    for path, img in new.values():
        if not vault.exists(p(path)):
            write(path, img)
    if not same_body:
        write(e['file'], body)
    write(POSTS, json.dumps(db, ensure_ascii=False, separators=(',', ':')) + '\n')
    return {'ok': True, 'act': 'edit', 'n': e['n'], 'url': link(e), 'rev': rev_of(e, body)}


def do_del(o, db):
    n = o.get('n')
    if not isinstance(n, bool) and isinstance(n, int) and not any(x.get('n') == n and x.get('board') == BOARD for x in db.get('posts') or []) \
            and in_trash(lambda x: x.get('path') == POSTS and x['item'].get('board') == BOARD and x['item'].get('n') == n):
        return {'ok': True, 'act': 'del', 'n': n}
    e = find(o, db)
    if o.get('rev') != rev_of(e, body_of(e)):
        raise Bad(STALE)
    db['posts'] = [x for x in db['posts'] if x is not e]
    name = next((b.get('name') for b in db['boards'] if b.get('id') == BOARD), '') or ''
    to_trash('글', e.get('title') or '(제목 없음)', ' · '.join(x for x in (name, e.get('date'), e.get('summary')) if x), POSTS, 'posts', e, [e['file']] if e.get('file') else None)
    write(POSTS, json.dumps(db, ensure_ascii=False, separators=(',', ':')) + '\n')
    return {'ok': True, 'act': 'del', 'n': e['n']}


TOOL = ('name', 'group', 'model', 'maker', 'loc', 'use', 'spec', 'memo', 'url')


def row_set(kind, old, s, new=None):
    if not isinstance(s, dict) or not s or set(s) - set(TOOL if kind == 'tools' else ('no', 'kind', 'st', 'steps', 'memo', 'old', 'img')):
        raise Bad('set: 바꿀 칸 (모르는 칸 이름이 있어요)')
    x = dict(old)
    for k, v in s.items():
        if k == 'steps':
            if not isinstance(v, list) or len(v) > 200 or not all(isinstance(t, dict) and set(t) <= {'d', 't'} for t in v):
                raise Bad('steps: [{"d":"12/24","t":"공정"}] (200개까지)')
            x[k] = [{'d': text(t.get('d'), 'steps.d', 20), 't': text(t.get('t'), 'steps.t', 300, True)} for t in v]
        elif k == 'img':   # 사진: 있던 것 { u: 'data/images/…' } 그대로 · 새것 { u: 'img:이름' }
            have, new = {y.get('u') for y in old.get('img') or []}, new or {}
            if not isinstance(v, list) or len(v) > 60 or not all(isinstance(t, dict) and set(t) <= {'u', 'd'} and isinstance(t.get('u'), str) for t in v):
                raise Bad('img: [{"u":"img:이름","d":"12/24"}] (60장까지)')
            x[k] = []
            for t in v:
                u = new[t['u'][4:]][0] if t['u'].startswith('img:') and t['u'][4:] in new else t['u']
                if u not in have and u not in [n[0] for n in new.values()]:
                    raise Bad('img: images 에 없는 사진 이름이 있어요')
                x[k].append({'u': u, 'd': text(t.get('d'), 'img.d', 20)})
        else:
            x[k] = text(v, k, 4000 if k in ('memo', 'spec', 'use') else 300, k in ('no', 'name'))
    if kind == 'wafers':
        x['no'] = str(x.get('no') or '').lstrip('#').strip()
        no, was = split_no(x['no'])
        if was:
            x['no'], x['old'] = no, x.get('old') or was
        if not x['no'] or x.get('kind', '') not in ('cap', 'rs', '') or x.get('st', '') not in ('on', 'done', 'bad', ''):
            raise Bad('wafers: no 필수 · kind = cap · rs · "" · st = on · done · bad · ""')
        for k in ('old', 'img'):
            if not x.get(k):
                x.pop(k, None)
        for k, v in (('kind', ''), ('st', ''), ('steps', []), ('memo', '')):
            x.setdefault(k, v)
    else:
        if not x.get('name') or (x.get('url') and not re.match(r'https?://', x['url'])):
            raise Bad('tools: name 필수 · url 은 http 로 시작')
        x = {k: v for k, v in x.items() if v}
    return x


def do_row(o, drop):
    """웨이퍼 · 장비 한 줄 넣기 · 고치기 · 지우기 (data/lab.json)"""
    kind, rid = o.get('kind'), o.get('id')
    if kind not in ('wafers', 'tools'):
        raise Bad('kind: wafers · tools')
    d = read_json(LAB, {})
    L = d.setdefault(kind, [])
    new = images_of(o)
    s = o.get('set')
    if new and set(new) != {t['u'][4:] for t in (s.get('img') if isinstance(s, dict) and isinstance(s.get('img'), list) else []) if isinstance(t, dict) and str(t.get('u')).startswith('img:')}:
        raise Bad('images: set.img 에 안 쓴 사진이 있어요')
    old = next((x for x in L if x.get('id') == rid), None) if rid else None
    if rid and not old:
        if drop and in_trash(lambda x: x.get('path') == LAB and x['item'].get('id') == rid):
            return {'ok': True, 'act': 'rowdel', 'id': rid}
        raise Bad('그 id 줄이 없어요')
    if drop or old:
        if not old:
            raise Bad('id: 지울 줄')
        x = None if drop else row_set(kind, old, s, new)
        if x == old:
            return {'ok': True, 'act': 'same', 'id': rid, 'rev': row_rev(old)}
        if o.get('rev') != row_rev(old):
            raise Bad(STALE)
    else:
        x = row_set(kind, {}, s, new)
        x = dict({'id': kind[0] + sha(json.dumps([o.get('exp'), x], sort_keys=True))[:12]}, **x)   # 다시 돌아도 같은 줄
        if any(y.get('id') == x['id'] for y in L):
            return {'ok': True, 'act': 'same', 'id': x['id'], 'rev': row_rev(x)}
    name = 'no' if kind == 'wafers' else 'name'
    if not drop and any(y is not old and (split_no(y.get(name))[0] if name == 'no' else str(y.get(name))) == str(x[name]) for y in L):
        raise Bad('같은 번호 · 이름이 이미 있어요 (그 줄 id 로 고치기)')
    if drop:
        L.remove(old)
        to_trash('장비' if kind == 'tools' else '웨이퍼', old.get('name') or '#%s' % old.get('no'), old.get('memo'), LAB, kind, old, [y['u'] for y in old.get('img') or []])
    elif old:
        L[L.index(old)] = x
    else:
        L.append(x)
    for path, img in new.values():
        if not vault.exists(p(path)):
            write(path, img)
    write(LAB, json.dumps(d, ensure_ascii=False, separators=(',', ':')) + '\n')
    return {'ok': True, 'act': 'rowdel', 'id': rid} if drop else {'ok': True, 'act': 'row', 'id': x['id'], 'rev': row_rev(x)}


def handle(o):
    db = read_json(POSTS, None)
    ready = bool(db) and any(b.get('id') == BOARD for b in db.get('boards') or [])
    if o.get('ping'):
        return {'ok': True, 'act': 'ping', 'ready': ready}
    if not ready:
        raise Bad('카테고리가 아직 없어요 (토큰 있는 기기에서 사이트를 한 번 열면 생겨요)')
    op = o.get('op', 'put')
    if op in ('list', 'read'):
        return do_read(o, db)
    if op == 'del':
        return do_del(o, db)
    if op in ('row', 'rowdel'):
        return do_row(o, op == 'rowdel')
    if op != 'put':
        raise Bad('op: list · read · put · del · row · rowdel')
    if o.get('n') is not None:
        return do_edit(o, db)
    key = o.get('key')
    if not isinstance(key, str) or not KEY.match(key):
        raise Bad('key: 노트마다 하나 (영문 · 숫자 · _ - · 4~64자)')
    title, date, summary, tags = meta_of(o)
    body = text(o.get('body'), 'body', MAX_BODY, True).replace('\r', '')
    if re.search(r'!\[[^\]\n]*\]\((?!img:)', body):
        raise Bad('body: 사진은 ![설명](img:이름) 으로만 (바깥 주소 안 됨)')
    posts = db.setdefault('posts', [])
    old = next((x for x in posts if x.get('board') == BOARD and (x.get('br') or {}).get('k') == key), None)
    if not old and any(((x.get('item') or {}).get('br') or {}).get('k') == key for x in read_json(TRASH, {}).get('items') or [] if isinstance(x, dict) and isinstance(x.get('item'), dict)):
        raise Bad('이 노트는 사이트 휴지통에 있어요 (되살린 뒤 고치거나 새 key 로)')
    new = images_of(o)
    have = dict((old or {}).get('br', {}).get('i') or {})
    have.update({n: v[0] for n, v in new.items()})
    used = {}

    def sub(m):
        if m.group(2) not in have:
            raise Bad('body: images 에 없는 사진 이름이 있어요')
        used[m.group(2)] = have[m.group(2)]
        return m.group(1) + have[m.group(2)] + m.group(3)
    body = IMG.sub(sub, body) + '\n'
    if set(new) - set(used):
        raise Bad('images: 본문에 안 쓴 사진이 있어요')
    want = {'title': title, 'date': date, 'summary': summary, 'tags': tags}
    if old:
        b = old['br']
        try:
            cur = vault.read_bytes(p(old['file'])).decode()
        except FileNotFoundError:
            cur = ''
        if sha(cur.strip()) not in (b.get('h'), sha(body.strip())) or meta_hash(old) != b.get('m'):
            raise Bad('사이트에서 직접 고친 노트라 덮어쓰지 않았어요 (읽은 뒤 n · rev 로 고치기)')
        if sha(body.strip()) == b['h'] and meta_hash(want) == b['m']:
            return {'ok': True, 'act': 'same', 'n': old['n'], 'url': link(old)}
        e = old
    else:
        # 고유번호: script.js numberAll 과 같게 (지운 번호 다시 안 씀)
        db['seq'] = max([db.get('seq') or 0] + [int(x.get('n') or 0) for x in posts]) + 1
        base = '%s/%s' % (BOARD, date.replace('-', '')[2:])
        pid, k, ids = base, 2, {x.get('id') for x in posts}
        while pid in ids or taken(pid, body):
            pid, k = '%s_%d' % (base, k), k + 1
        e = {'id': pid, 'board': BOARD, 'file': 'data/post/%s.txt' % pid, 'hidden': True, 'n': db['seq']}
        posts.insert(0, e)
    drop = set(((old or {}).get('br') or {}).get('i', {}).values()) - set(used.values())
    for k, v in want.items():
        e[k] = v
        if not v:
            del e[k]
    e['br'] = {'k': key, 'h': sha(body.strip()), 'm': meta_hash(e)}
    if used:
        e['br']['i'] = used
    for n, (path, img) in new.items():
        if not vault.exists(p(path)):
            write(path, img)
    write(e['file'], body)
    write(POSTS, json.dumps(db, ensure_ascii=False, separators=(',', ':')) + '\n')
    for path in drop:   # 바뀌어서 안 쓰는 사진 (다른 다리 글이 쓰면 둠)
        if not any(path in ((x.get('br') or {}).get('i') or {}).values() for x in posts):
            vault.remove(p(path))
    return {'ok': True, 'act': 'edit' if old else 'new', 'n': e['n'], 'url': link(e)}


def cmd_run():
    t0 = time.time()
    bot = MC.load_private(os.environ.get('MUSE_BRIDGE_KEY') or '')
    vault.need_key()
    files = sorted(os.listdir(p(IN))) if os.path.isdir(p(IN)) else []
    os.makedirs(p(OUT), exist_ok=True)
    good = bad = 0
    for f in files:
        if NAME.match(f):
            try:
                try:
                    with open(p(IN + '/' + f), encoding='utf-8') as fh:
                        env = json.load(fh)
                except ValueError:
                    raise Bad('JSON 파일이 아니에요')
                o = open_note(env, bot, t0)
                r = handle(o)
                if '_seal' in r:   # 읽은 내용 = 보낸 쪽 일회용 키로만 열림
                    r['env'] = MC.seal_json(r.pop('_seal'), 'labres', bot, o['_spk'])
                good += 1
            except Bad as er:
                r = {'ok': False, 'error': str(er)}
                bad += 1
            r['at'] = int(t0)
            with open(p(OUT + '/' + f), 'w', encoding='utf-8') as fh:
                json.dump(r, fh, ensure_ascii=False)
                fh.write('\n')
        os.remove(p(IN + '/' + f))
    for f in os.listdir(p(OUT)):   # 결과는 사흘 뒤 지움
        try:
            with open(p(OUT + '/' + f), encoding='utf-8') as fh:
                dead = t0 - json.load(fh)['at'] > KEEP
        except Exception:
            dead = True
        if dead:
            os.remove(p(OUT + '/' + f))
    print('노트 %d · 실패 %d' % (good, bad))


if __name__ == '__main__':
    if sys.argv[1:] != ['run']:
        sys.exit(__doc__)
    cmd_run()
