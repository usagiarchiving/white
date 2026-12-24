"""클린룸 노트 다리 (lab-bridge.yml 이 부름) — 다른 채팅의 Claude 가 정리한 노트를 'lab' 카테고리 글로. 형식은 .lab/README.md

  python lab_bridge.py run      # .lab/in/*.json 처리 → 글 · 사진 저장(잠김) · 결과 .lab/out/<같은 이름>.json (평문 · 내용 없음)

할 수 있는 것: lab 카테고리에 글 추가 · 이 다리로 올린 글 고치기. 읽기 · 지우기 · 공개 · 다른 카테고리는 안 됨.
보낸 사람 확인은 'white main 에 올릴 수 있는 권한' 하나 (봉투는 일회용 키 · 내용이 저장소에 평문으로 안 남게 하는 것).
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
POSTS, TRASH = 'data/posts.json', 'data/trash.json'
NAME = re.compile(r'^[A-Za-z0-9_-]{8,64}\.json$')
KEY = re.compile(r'^[A-Za-z0-9_-]{4,64}$')
IMG = re.compile(r'(!\[[^\]\n]*\]\()img:([A-Za-z0-9_-]{1,40})(\))')
KEEP, MAX_TTL = 72 * 3600, 24 * 3600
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


def handle(o):
    db = read_json(POSTS, None)
    ready = bool(db) and any(b.get('id') == BOARD for b in db.get('boards') or [])
    if o.get('ping'):
        return {'ok': True, 'act': 'ping', 'ready': ready}
    if not ready:
        raise Bad('카테고리가 아직 없어요 (토큰 있는 기기에서 사이트를 한 번 열면 생겨요)')
    key = o.get('key')
    if not isinstance(key, str) or not KEY.match(key):
        raise Bad('key: 노트마다 하나 (영문 · 숫자 · _ - · 4~64자)')
    title, date = text(o.get('title'), 'title', 120, True), o.get('date')
    try:
        time.strptime(date, '%Y-%m-%d')
        assert re.fullmatch(r'\d{4}-\d\d-\d\d', date)
    except Exception:
        raise Bad('date: YYYY-MM-DD')
    summary, body = text(o.get('summary'), 'summary', 300), text(o.get('body'), 'body', MAX_BODY, True).replace('\r', '')
    tags = o.get('tags') or []
    if not isinstance(tags, list) or len(tags) > 12 or not all(isinstance(t, str) and 0 < len(t.strip()) <= 30 for t in tags):
        raise Bad('tags: 글자 목록 (12개 · 30자까지)')
    tags = list(dict.fromkeys(t.strip().lstrip('#') for t in tags))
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
            raise Bad('사이트에서 직접 고친 노트라 덮어쓰지 않았어요 (사용자에게 확인)')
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
                r = handle(open_note(env, bot, t0))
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
