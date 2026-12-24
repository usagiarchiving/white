"""클린룸 노트 봉투 만들기 (보내는 쪽 · pip install cryptography · 비밀키 필요 없음)

  python .lab/client.py note.json [이름=사진.jpg …]   → .lab/in/<무작위>.json 을 만들고 그 이름을 찍음
  python .lab/client.py --ping                         → 다리가 살아 있는지 (글은 안 만듦)
"""
import base64
import json
import os
import secrets
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '.github', 'scripts'))
import muse_crypto as MC  # noqa: E402


def make(note, bot_pem=None):
    bot = MC.load_public(bot_pem or open(os.path.join(HERE, '..', '.muse', 'bot.pub.pem')).read())
    me = MC.X25519PrivateKey.generate()   # 이번만 쓰는 키
    env = MC.seal_json(dict({'exp': int(time.time()) + 6 * 3600}, **note), 'lab', me, bot)
    env['spk'] = base64.b64encode(MC.raw_pub(me)).decode()
    return env


if __name__ == '__main__':
    a = sys.argv[1:]
    if not a:
        sys.exit(__doc__)
    if a[0] == '--ping':
        note = {'ping': True}
    else:
        note = json.load(open(a[0], encoding='utf-8'))
        for x in a[1:]:
            n, f = x.split('=', 1)
            note.setdefault('images', []).append({'name': n, 'data': base64.b64encode(open(f, 'rb').read()).decode()})
    os.makedirs(os.path.join(HERE, 'in'), exist_ok=True)
    name = secrets.token_hex(12)
    with open(os.path.join(HERE, 'in', name + '.json'), 'w') as f:
        json.dump(make(note), f)
    print(name)
