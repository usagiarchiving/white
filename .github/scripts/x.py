"""X(트위터)에 내 글 올리기 (category/x) — GitHub Actions에서 실행 · AI 안 씀

  python x.py hello                       --out p.json   # Client ID 를 기록에 적어 둠 (사이트 'X 연결' 준비)
  python x.py auth  --tok tok.json        --out p.json   # 방금 받은 토큰 저장 + 내 @아이디 확인
  python x.py post                        --out p.json   # '올리는 중' 글을 전부 차례로 X에 (길면 단어 단위로 나눠 타래로)
  python x.py apply p.json                               # 결과를 최신 data/x.json · data/x-token.json 에 얹음
  python x.py split "글"                                  # 나누기 확인용

기록: data/x.json (글 · 상태, 잠금) · 토큰: data/x-token.json (잠금, 사이트는 안 읽음) · 사진: data/images/x/ (잠금)
열쇠: 저장소 Secrets X_CLIENT_ID · X_CLIENT_SECRET (OAuth 2.0 · '웹 앱, 자동화 앱 또는 봇')
글자 수: X 무료 계정 기준 280 (한글 · 이모지 2, 영어 · 숫자 · 기호 1, 링크 23) — x.js splitText 와 같은 규칙
"""
import argparse
import base64
import hashlib
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from datetime import datetime, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import vault  # noqa: E402

STORE = 'data/x.json'
TOKEN = 'data/x-token.json'
API = 'https://api.x.com/2'
LIMIT = 280


# ---------------------------------------------------------------- 글 나누기 (x.js 와 같은 규칙)
TOK = re.compile(r'https?://\S+|.', re.S)


def weight(t):
    if len(t) > 1:
        return 23   # 링크
    c = ord(t)
    return 1 if (c <= 4351 or 8192 <= c <= 8205 or 8208 <= c <= 8223 or 8242 <= c <= 8247) else 2


def split_text(text, limit=LIMIT):
    t = TOK.findall((text or '').strip())
    parts = []
    while t:
        ws = [weight(x) for x in t]
        if sum(ws) <= limit:
            parts.append(''.join(t).strip())
            break
        pre, m = [0], 0
        for x in ws:
            if pre[-1] + x > limit:
                break
            pre.append(pre[-1] + x)
            m += 1
        top = m + 1 if m < len(t) and t[m].isspace() else m   # 넘치는 자리가 바로 띄어쓰기면 거기서
        if top > m:
            pre.append(pre[-1])
        end = '.!?。…~'
        rules = [
            (lambda i: i >= 2 and t[i - 1] == '\n' and t[i - 2] == '\n', 0.5),            # 문단
            (lambda i: t[i - 1] == '\n', 0.6),                                            # 줄
            (lambda i: i >= 2 and t[i - 1].isspace() and t[i - 2] in end, 0.6),           # 문장
            (lambda i: t[i - 1].isspace(), 0.3),                                          # 단어
        ]
        cut = 0
        for f, r in rules:
            for i in range(top, 0, -1):
                if pre[i] < limit * r:
                    break
                if f(i):
                    cut = i
                    break
            if cut:
                break
        cut = cut or max(m, 1)
        part = ''.join(t[:cut]).strip()
        if part:
            parts.append(part)
        t = t[cut:]
        while t and t[0].isspace():
            t = t[1:]
    return [p for p in parts if p]


# ---------------------------------------------------------------- 저장소
def now():
    return datetime.now(timezone.utc).astimezone().isoformat(timespec='seconds')


def load(p, d):
    try:
        return vault.read_json(p)
    except FileNotFoundError:
        return d


def norm(d):
    d = d if isinstance(d, dict) else {}
    if not isinstance(d.get('posts'), list):
        d['posts'] = []
    return d


# ---------------------------------------------------------------- X API
class XError(Exception):
    pass


USE = {'post': 0, 'media': 0, 'read': 0, 'token': 0}   # 이번 실행에서 X 에 보낸 요청 (성공한 것만 · 사이트 '사용량'에서 단가를 곱해 봄)


def kind_of(method, url):
    if '/oauth2/token' in url:
        return 'token'
    if '/media/upload' in url:
        return 'media'
    if method == 'POST' and url.endswith('/tweets'):
        return 'post'
    return 'read'


def http(method, url, data=None, headers=None, raw=None):
    h = dict(headers or {})
    body = None
    if raw is not None:
        body = raw
    elif isinstance(data, dict) and h.get('Content-Type') == 'application/x-www-form-urlencoded':
        body = urllib.parse.urlencode(data).encode()
    elif data is not None:
        body = json.dumps(data).encode()
        h.setdefault('Content-Type', 'application/json')
    req = urllib.request.Request(url, data=body, headers=h, method=method)
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            txt = r.read().decode('utf-8', 'replace')
            USE[kind_of(method, url)] += 1
            return json.loads(txt) if txt.strip() else {}
    except urllib.error.HTTPError as e:
        txt = e.read().decode('utf-8', 'replace')[:600]
        try:
            j = json.loads(txt)
            msg = j.get('detail') or j.get('error_description') or j.get('title') or (j.get('errors') or [{}])[0].get('message') or txt
        except Exception:
            msg = txt
        raise XError(f'{e.code} {msg}'.strip())


def basic():
    cid, sec = os.environ.get('X_CLIENT_ID', ''), os.environ.get('X_CLIENT_SECRET', '')
    if not cid or not sec:
        raise XError('저장소 Secrets 에 X_CLIENT_ID · X_CLIENT_SECRET 을 넣어 주세요')
    return {'Authorization': 'Basic ' + base64.b64encode(f'{cid}:{sec}'.encode()).decode(),
            'Content-Type': 'application/x-www-form-urlencoded'}


def keep_token(j, old=None):
    if not j.get('access_token'):
        raise XError('토큰을 받지 못했어요: ' + json.dumps(j)[:200])
    tok = dict(old or {})
    tok.update({'access_token': j['access_token'],
                'refresh_token': j.get('refresh_token') or tok.get('refresh_token'),
                'scope': j.get('scope') or tok.get('scope'),
                'expires_at': int(time.time()) + int(j.get('expires_in') or 7200),
                'at': now()})
    return tok


def fresh_token(tok, patch):
    """2시간짜리 토큰이 곧 끝나면 새로 (새 refresh_token 은 바로 patch 에 — 한 번 쓰면 옛것은 못 씀)"""
    if not tok or not tok.get('refresh_token'):
        raise XError('X 연결이 안 돼 있어요. 사이트 X 화면에서 연결해 주세요')
    if tok.get('access_token') and tok.get('expires_at', 0) - time.time() > 300:
        return tok
    j = http('POST', API + '/oauth2/token', {'grant_type': 'refresh_token', 'refresh_token': tok['refresh_token'],
                                             'client_id': os.environ.get('X_CLIENT_ID', '')}, basic())
    tok = keep_token(j, tok)
    patch['token'] = tok
    return tok


def seeded(tok):
    """콘솔에서 만든 갱신 토큰(Secret X_REFRESH_TOKEN)이 새것이면 그걸로 시작 (한 번 쓰면 바뀌어서 그 뒤로는 data/x-token.json)"""
    sec = os.environ.get('X_REFRESH_TOKEN', '').strip()
    tok = tok if isinstance(tok, dict) else {}
    if sec:
        h = hashlib.sha256(sec.encode()).hexdigest()[:16]
        if tok.get('seed') != h:
            return {'refresh_token': sec, 'seed': h}
    return tok


def bearer(tok):
    return {'Authorization': 'Bearer ' + tok['access_token']}


def upload(tok, path):
    data = vault.read_bytes(path)
    kind = 'image/png' if path.lower().endswith('.png') else 'image/jpeg'
    b = uuid.uuid4().hex
    body = b''
    for k, v in (('media_category', 'tweet_image'), ('media_type', kind)):
        body += f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode()
    body += (f'--{b}\r\nContent-Disposition: form-data; name="media"; filename="{os.path.basename(path)}"\r\n'
             f'Content-Type: {kind}\r\n\r\n').encode() + data + f'\r\n--{b}--\r\n'.encode()
    j = http('POST', API + '/media/upload', headers=dict(bearer(tok), **{'Content-Type': f'multipart/form-data; boundary={b}'}), raw=body)
    mid = (j.get('data') or {}).get('id') or j.get('media_id_string')
    if not mid:
        raise XError('사진을 올리지 못했어요: ' + json.dumps(j)[:200])
    return str(mid)


# ---------------------------------------------------------------- 명령
def cmd_hello(a):
    cid = os.environ.get('X_CLIENT_ID', '')
    if not cid:
        raise XError('저장소 Secrets 에 X_CLIENT_ID 를 넣어 주세요')
    patch = {'client_id': cid, 'auth_err': ''}
    tok = seeded(load(TOKEN, {}))
    if not tok.get('refresh_token'):
        patch['auth_err'] = '콘솔에서 만든 갱신 토큰을 Secret X_REFRESH_TOKEN 에 넣어 주세요'
        return patch
    try:
        tok = fresh_token(tok, patch)
        me = http('GET', API + '/users/me', headers=bearer(tok)).get('data') or {}
        patch['account'] = {'username': me.get('username', ''), 'name': me.get('name', ''), 'id': me.get('id', ''), 'at': now()}
    except Exception as e:   # 새 토큰은 patch 에 남아 있음
        patch['auth_err'] = f'연결 실패: {e}'
    return patch


def cmd_auth(a):
    with open(a.tok, encoding='utf-8') as f:
        j = json.load(f)
    if j.get('error') or not j.get('access_token'):
        msg = j.get('error_description') or j.get('error') or '토큰 없음'
        return {'auth_err': f'연결 실패: {msg} (시간이 지났으면 다시 눌러 주세요)'}
    tok = keep_token(j)
    me = http('GET', API + '/users/me', headers=bearer(tok)).get('data') or {}
    return {'token': tok, 'account': {'username': me.get('username', ''), 'name': me.get('name', ''), 'id': me.get('id', ''), 'at': now()}, 'auth_err': ''}


def cmd_post(a):
    store = norm(load(STORE, {}))
    patch = {'posts': {}}
    todo = sorted([p for p in store['posts'] if p.get('status') == 'sending'], key=lambda p: p.get('at', ''))
    if not todo:
        print('올릴 글 없음')
        return patch
    tok = seeded(load(TOKEN, {}))
    try:
        tok = fresh_token(tok, patch)
    except Exception as e:
        for p in todo:
            patch['posts'][p['id']] = {'status': 'error', 'err': str(e)}
        return patch
    for p in todo:
        parts = split_text(p.get('text', ''))
        ids = list(p.get('ids') or [])          # 타래 중간에 실패했으면 이어서
        out = {'ids': ids}
        before = dict(USE)
        try:
            if not parts and not p.get('imgs'):
                raise XError('빈 글이에요')
            parts = parts or ['']
            for i, part in enumerate(parts):
                if i < len(ids):
                    continue
                tok = fresh_token(tok, patch)
                body = {'text': part} if part else {}
                if i == 0 and p.get('imgs'):
                    body['media'] = {'media_ids': [upload(tok, x) for x in p['imgs'][:4]]}
                if ids:
                    body['reply'] = {'in_reply_to_tweet_id': ids[-1]}
                j = http('POST', API + '/tweets', body, bearer(tok))
                tid = (j.get('data') or {}).get('id')
                if not tid:
                    raise XError('올리지 못했어요: ' + json.dumps(j)[:200])
                ids.append(str(tid))
                time.sleep(1)
            out.update({'status': 'posted', 'posted_at': now(), 'err': ''})
            print(f'{p["id"]}: {len(ids)}개 올림')
        except Exception as e:   # 무슨 일이 있어도 새 토큰 · 올린 데까지는 저장
            out.update({'status': 'error', 'err': str(e)})
            print(f'{p["id"]}: 못 올림 ({type(e).__name__})')
        used = {k: USE[k] - before[k] for k in USE if USE[k] - before[k]}
        if used:   # 이 글 하나 올리는 데 든 요청 (다시 올리면 더해짐)
            out['use'] = {k: (p.get('use') or {}).get(k, 0) + used.get(k, 0) for k in set(used) | set(p.get('use') or {})}
        patch['posts'][p['id']] = out
    return patch


def cmd_apply(a):
    with open(a.patch, encoding='utf-8') as f:
        patch = json.load(f)
    if patch.get('token'):
        os.makedirs(os.path.dirname(TOKEN), exist_ok=True)
        vault.write_json(TOKEN, patch['token'])
    store = norm(load(STORE, {}))
    if patch.get('client_id'):
        store['client_id'] = patch['client_id']
    if patch.get('account'):
        store['account'] = patch['account']
    if 'auth_err' in patch:
        store['auth_err'] = patch['auth_err']
        store['auth_at'] = now()
    for p in store['posts']:
        ch = (patch.get('posts') or {}).get(p.get('id'))
        if ch and p.get('status') == 'sending':   # 그 사이 지웠거나 되돌렸으면 안 얹음
            p.update(ch)
            if not p.get('err'):
                p.pop('err', None)
    if patch.get('usage'):
        u = store.setdefault('usage', [])
        u.append(patch['usage'])
        del u[:-1000]
    store['updated_at'] = now()
    os.makedirs(os.path.dirname(STORE), exist_ok=True)
    vault.write_json(STORE, store)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('cmd', choices=['hello', 'auth', 'post', 'apply', 'split'])
    ap.add_argument('arg', nargs='?')
    ap.add_argument('--tok')
    ap.add_argument('--out')
    a = ap.parse_args()
    if a.cmd == 'split':
        for i, p in enumerate(split_text(a.arg or sys.stdin.read()), 1):
            print(f'--- {i} ({sum(weight(x) for x in TOK.findall(p))})\n{p}')
        return
    if a.cmd == 'apply':
        a.patch = a.arg
        return cmd_apply(a)
    try:
        patch = {'hello': cmd_hello, 'auth': cmd_auth, 'post': cmd_post}[a.cmd](a)
    except XError as e:
        print('오류:', e)
        patch = {'auth_err': str(e)} if a.cmd in ('hello', 'auth') else None
        if not patch:
            sys.exit(1)
    with open(a.out, 'w', encoding='utf-8') as f:
        if any(USE.values()):
            patch['usage'] = dict({k: v for k, v in USE.items() if v}, at=now(), task=a.cmd)
        json.dump(patch, f, ensure_ascii=False)


if __name__ == '__main__':
    main()
