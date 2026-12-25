"""클린룸 노트 다리 — 보내는 쪽 (pip install cryptography · 미리 받을 비밀키 없음) · 쓰는 순서는 README.md

  python .lab/client.py --list                         → 글 목록 + 웨이퍼 · 장비 읽기
  python .lab/client.py --read 12 13 | all [--images [--orig]]  → 글 전체 본문 (사진도)
  python .lab/client.py --wafer 12                     → 웨이퍼 · 장비 + 그 번호 웨이퍼 사진
  python .lab/client.py note.json [이름=사진.jpg …]    → 넣기 · 고치기 · 지우기 (한 파일에 하나)
  python .lab/client.py --ping                         → 다리가 살아 있는지
     위 다섯은 .lab/in/<무작위>.json 을 만들고 그 이름을 찍음 → 커밋해서 main 에 push
  python .lab/client.py --open <이름> /저장소밖/폴더    → 읽기 답 풀기 (read.json · 사진 파일)
"""
import base64
import json
import os
import re
import secrets
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.realpath(os.path.join(HERE, '..'))
sys.path.insert(0, os.path.join(HERE, '..', '.github', 'scripts'))
import muse_crypto as MC  # noqa: E402

KEYS = os.environ.get('LAB_KEYS') or os.path.expanduser('~/.lab-keys')   # 일회용 비밀키 (저장소 밖 · 답을 풀면 지움)


def bot_key(pem=None):
    return MC.load_public(pem or open(os.path.join(HERE, '..', '.muse', 'bot.pub.pem')).read())


def make(note, bot_pem=None, me=None):
    me = me or MC.X25519PrivateKey.generate()   # 이번만 쓰는 키
    env = MC.seal_json(dict({'exp': int(time.time()) + 6 * 3600}, **note), 'lab', me, bot_key(bot_pem))
    env['spk'] = base64.b64encode(MC.raw_pub(me)).decode()
    return env


def outside(d):
    """푼 내용 · 키는 저장소(공개) 안에 두지 않음"""
    d = os.path.realpath(d)
    if d == ROOT or d.startswith(ROOT + os.sep):
        sys.exit('저장소 밖 폴더로 해 주세요 (공개 저장소라 푼 내용을 안에 두면 안 됨)')
    os.makedirs(d, mode=0o700, exist_ok=True)
    return d


def open_reply(name, d, bot_pem=None):
    if not re.fullmatch(r'[0-9a-f]{24}', name):
        sys.exit('이름: 보낼 때 찍힌 24글자')
    d, kf = outside(d), os.path.join(KEYS, name + '.pem')
    with open(os.path.join(HERE, 'out', name + '.json'), encoding='utf-8') as f:
        r = json.load(f)
    if 'env' not in r:
        return r
    with open(kf) as f:
        o = MC.open_json(r['env'], 'labres', MC.load_private(f.read()), bot_key(bot_pem))
    for path, data in (o.pop('images', None) or {}).items():
        b, n = base64.b64decode(data), os.path.basename(path)
        if b[:2] == b'\xff\xd8':   # 보기용으로 줄인 사본은 JPEG (본문의 x.png → x.jpg)
            n = os.path.splitext(n)[0] + '.jpg'
        with open(os.path.join(d, n), 'wb') as f:
            f.write(b)
    with open(os.path.join(d, 'read.json'), 'w', encoding='utf-8') as f:
        json.dump(o, f, ensure_ascii=False, indent=1)
    os.remove(kf)
    return {'ok': True, 'notes': len(o['notes']), 'file': os.path.join(d, 'read.json')}


if __name__ == '__main__':
    a = sys.argv[1:]
    if not a or a[0] in ('-h', '--help'):
        sys.exit(__doc__)
    if a[0] == '--open':
        if len(a) != 3:
            sys.exit(__doc__)
        print(json.dumps(open_reply(a[1], a[2]), ensure_ascii=False))
        sys.exit()
    if a[0] == '--ping':
        note = {'ping': True}
    elif a[0] == '--list':
        note = {'op': 'list'}
    elif a[0] == '--wafer':
        note = {'op': 'list', 'wafer': a[1]}
    elif a[0] == '--read':
        ns = [x for x in a[1:] if x not in ('--images', '--orig')]
        note = {'op': 'read', 'n': 'all' if ns in ([], ['all']) else [int(x) for x in ns], 'images': '--images' in a, 'lab': True}
        if '--orig' in a:
            note['orig'] = True
    else:
        note = json.load(open(a[0], encoding='utf-8'))
        for x in a[1:]:
            n, f = x.split('=', 1)
            note.setdefault('images', []).append({'name': n, 'data': base64.b64encode(open(f, 'rb').read()).decode()})
    name, me = secrets.token_hex(12), MC.X25519PrivateKey.generate()
    if note.get('op') in ('list', 'read'):
        with os.fdopen(os.open(os.path.join(outside(KEYS), name + '.pem'), os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), 'w') as f:
            f.write(MC.private_pem(me))
    os.makedirs(os.path.join(HERE, 'in'), exist_ok=True)
    with open(os.path.join(HERE, 'in', name + '.json'), 'w') as f:
        json.dump(make(note, me=me), f)
    print(name)
