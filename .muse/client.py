"""Muse 쪽 도우미 (참고용 · Muse 워크스페이스에서 씀). 비밀키는 Muse 워크스페이스에만.

  python client.py make <muse 비밀키.pem> <ops.json> [유효 분, 기본 30]   → 봉투 JSON (표준 출력) · 명령 id 는 표준 오류로
  python client.py open <muse 비밀키.pem> <결과 봉투.json>              → 결과 JSON
  python client.py rid <명령 id>                                          → 결과 파일 이름에 들어가는 rid

봇 공개키는 같은 폴더의 bot.pub.pem, 암호 함수는 ../.github/scripts/muse_crypto.py (형식은 README.md).
"""
import hashlib
import json
import os
import secrets
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '.github', 'scripts'))
import muse_crypto as MC  # noqa: E402


def rid_of(cid):
    return hashlib.sha256(('muse-bridge/rid/' + cid).encode()).hexdigest()[:24]


def make(priv_pem, ops, minutes=30, bot_pub_pem=None):
    me = MC.load_private(priv_pem)
    bot = MC.load_public(bot_pub_pem or open(os.path.join(HERE, 'bot.pub.pem')).read())
    cid = secrets.token_urlsafe(18)
    env = MC.seal_json({'id': cid, 'exp': int(time.time()) + int(minutes) * 60, 'ops': ops}, 'cmd', me, bot)
    return cid, env


def open_result(priv_pem, env, bot_pub_pem=None):
    me = MC.load_private(priv_pem)
    bot = MC.load_public(bot_pub_pem or open(os.path.join(HERE, 'bot.pub.pem')).read())
    return MC.open_json(env, 'res', me, bot)


if __name__ == '__main__':
    a = sys.argv[1:]
    if a[:1] == ['make'] and len(a) in (3, 4):
        cid, env = make(open(a[1]).read(), json.load(open(a[2])), *(a[3:]))
        print(cid, rid_of(cid), file=sys.stderr)
        print(json.dumps(env))
    elif a[:1] == ['open'] and len(a) == 3:
        print(json.dumps(open_result(open(a[1]).read(), json.load(open(a[2]))), ensure_ascii=False, indent=1))
    elif a[:1] == ['rid'] and len(a) == 2:
        print(rid_of(a[1]))
    else:
        sys.exit(__doc__)
