"""그림 다리 — 보내는 쪽 (pip install cryptography · 미리 받을 비밀키 없음) · 쓰는 순서는 README.md

  python .nai/client.py 부탁.json                    → 그림 부탁 (draw · again · list · read · 부탁.json 은 저장소 밖에)
  python .nai/client.py --list [개수]                → 저장된 그림 목록 + 작태 조합
  python .nai/client.py --read <id> [<id> …]         → 그 그림들 + 프롬프트 · 설정 · 시드
  python .nai/client.py --keep <id> [<id> …]         → 시범컷을 저장소에 남기기 (안 남기면 하루 뒤 지워짐)
  python .nai/client.py --drop [<id> …]              → 시범컷 지우기 (id 안 적으면 안 남긴 것 전부)
  python .nai/client.py --ping                       → 다리 · 토큰이 준비됐는지
     위 것들은 .nai/in/<무작위>.json 을 만들고 그 이름을 찍음 → 커밋해서 main 에 push
  python .nai/client.py --open <이름> /저장소밖/폴더  → 답 풀기 (read.json · 그림 <id>.jpg)
"""
import base64
import json
import os
import re
import secrets
import subprocess
import sys
import time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.realpath(os.path.join(HERE, '..'))
sys.path.insert(0, os.path.join(ROOT, '.github', 'scripts'))
import muse_crypto as MC  # noqa: E402

KEYS = os.environ.get('NAI_KEYS') or os.path.expanduser('~/.nai-keys')   # 일회용 비밀키 (저장소 밖 · 답을 풀면 지움)


OWNER = 'usagiarchiving'
API = os.environ.get('NAI_GH') or 'https://api.github.com/repos/' + OWNER + '/white'


def bot_key(pem=None):
    return MC.load_public(pem or open(os.path.join(ROOT, '.muse', 'bot.pub.pem')).read())


def make(o, me, bot_pem=None):
    env = MC.seal_json(dict({'exp': int(time.time()) + 6 * 3600}, **o), 'nai', me, bot_key(bot_pem))
    env['spk'] = base64.b64encode(MC.raw_pub(me)).decode()
    return env


def outside(d):
    """푼 그림 · 프롬프트 · 키는 저장소(공개) 안에 두지 않음"""
    d = os.path.realpath(d)
    if d == ROOT or d.startswith(ROOT + os.sep):
        sys.exit('저장소 밖 폴더로 해 주세요 (공개 저장소라 안에 두면 안 됨)')
    os.makedirs(d, mode=0o700, exist_ok=True)
    return d


def send(o, bot_pem=None):
    name, me = secrets.token_hex(12), MC.X25519PrivateKey.generate()
    with os.fdopen(os.open(os.path.join(outside(KEYS), name + '.pem'), os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), 'w') as f:
        f.write(MC.private_pem(me))
    os.makedirs(os.path.join(HERE, 'in'), exist_ok=True)
    with open(os.path.join(HERE, 'in', name + '.json'), 'w') as f:
        json.dump(make(o, me, bot_pem), f)
    return name


def fetch(r):
    """그림이 든 답장은 커밋 없는 blob 에 있음 → 그것만 받음 (토큰 없이 → 안 되면 gh)"""
    sha = r.pop('blob', None)
    if not sha:
        return None
    if not re.fullmatch(r'[0-9a-f]{40}', sha):
        sys.exit('답장 주소가 이상해요')
    try:
        rq = urllib.request.Request(API + '/git/blobs/' + sha, headers={'Accept': 'application/vnd.github+json', 'User-Agent': 'nai-client/1.0'})
        with urllib.request.urlopen(rq, timeout=90) as x:
            b = json.load(x)
    except OSError:
        b = json.loads(subprocess.run(['gh', 'api', 'repos/%s/white/git/blobs/%s' % (OWNER, sha)], check=True, capture_output=True).stdout)
    return json.loads(base64.b64decode(b['content']))


def open_reply(name, d, bot_pem=None):
    if not re.fullmatch(r'[0-9a-f]{24}', name):
        sys.exit('이름: 보낼 때 찍힌 24글자')
    d, kf = outside(d), os.path.join(KEYS, name + '.pem')
    with open(os.path.join(HERE, 'out', name + '.json'), encoding='utf-8') as f:
        r = json.load(f)
    env = r.pop('env', None) or fetch(r)
    if env:
        with open(kf) as f:
            o = MC.open_json(env, 'naires', MC.load_private(f.read()), bot_key(bot_pem))
        r['files'] = []
        for n, data in (o.pop('images', None) or {}).items():
            r['files'].append(os.path.join(d, os.path.basename(n)))
            with open(r['files'][-1], 'wb') as f:
                f.write(base64.b64decode(data))
        r['read'] = os.path.join(d, 'read.json')
        with open(r['read'], 'w', encoding='utf-8') as f:
            json.dump(o, f, ensure_ascii=False, indent=1)
    if os.path.exists(kf):
        os.remove(kf)
    return r


if __name__ == '__main__':
    a = sys.argv[1:]
    if not a or a[0] in ('-h', '--help') or (a[0] == '--open' and len(a) != 3):
        sys.exit(__doc__)
    if a[0] == '--open':
        print(json.dumps(open_reply(a[1], a[2]), ensure_ascii=False))
    elif a[0] == '--ping':
        print(send({'op': 'ping'}))
    elif a[0] == '--list':
        print(send({'op': 'list', 'limit': int(a[1]) if len(a) > 1 else 30}))
    elif a[0] == '--keep':
        print(send({'op': 'keep', 'ids': a[1:]}))
    elif a[0] == '--drop':
        print(send({'op': 'drop', 'ids': a[1:]} if a[1:] else {'op': 'drop', 'all': True}))
    elif a[0] == '--read':
        print(send({'op': 'read', 'ids': a[1:]}))
    else:
        f = os.path.realpath(a[0])
        if f.startswith(ROOT + os.sep):
            sys.exit('부탁 파일은 저장소 밖에 두세요 (프롬프트가 공개로 올라갈 수 있음)')
        print(send(json.load(open(f, encoding='utf-8'))))
