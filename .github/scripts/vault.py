"""저장소 암호화 (사이트의 vault-core.js 와 같은 방식)

- 키: GitHub Secret VAULT_KEY (= 사이트에서 잠금 설정할 때 보여 준 복구 키)
- 잠긴 파일 모양
    글(JSON): "WENC1." + base64(iv 12바이트 + AES-256-GCM 암호문)
         "WENC2." + base64(iv + 암호문(zlib 압축한 글))   ← 압축판 · 읽기는 늘 둘 다 · 쓰기는 WRITE_V
    그 밖(사진): b"WENC\\x01" + iv 12바이트 + 암호문
- vault.json 이 있으면(잠금 켜짐) 키 없이는 읽지도 쓰지도 않음 → 실수로 평문을 덮어쓰는 일 없음

  python vault.py check                 # VAULT_KEY 가 vault.json 과 맞는지
  python vault.py data-push "<메시지>"   # 데이터 저장소(_data/)에 바뀐 게 있으면 올림 · 밀리면 1
  python vault.py encrypt-all           # 아직 안 잠긴 파일을 모두 잠금 (저장소 루트에서)
  python vault.py assert-sealed 경로…   # 잠금이 켜져 있는데 평문이면 실패 (자동 작업이 올리기 전에)
"""
import base64
import json
import os
import subprocess
import sys
import zlib

MAGIC = b'WENC\x01'
TXT = b'WENC1.'
TXT2 = b'WENC2.'   # 압축(zlib) 후 잠금 · vault-core.js 와 같음
WRITE_V = 1   # 글을 잠글 때 모양: 1 = WENC1 · 2 = WENC2 (모든 화면 · 봇이 WENC2 를 읽게 된 뒤에 2 로)
CHECK = 'white-vault-ok'
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
PRIVATE = ('data/', 'minjung/', 'diary/', 'myhome/', 'capture/')


class VaultError(Exception):
    pass


def rel(p):
    a = os.path.abspath(p if os.path.isabs(p) else os.path.join(ROOT, p))
    r = os.path.relpath(a, ROOT).replace(os.sep, '/')
    return None if r.startswith('../') else r


def is_private(p):
    """잠그는 파일인지 (vault-core.js isPrivatePath 와 같은 규칙)"""
    r = rel(p)
    if not r or not r.startswith(PRIVATE):
        return False
    if r.startswith(('data/images/appicons/', 'data/share/')) or '/assets/' in r or r == 'diary/ohaasa.json' or r.lower().endswith('.md'):
        return False
    return True


def enabled():
    return os.path.exists(os.path.join(ROOT, 'vault.json'))


_aes = None


def _key():
    global _aes
    if _aes is not None:
        return _aes
    v = ''.join((os.environ.get('VAULT_KEY') or '').split())
    if not v:
        return None
    try:
        raw = base64.urlsafe_b64decode(v.replace('+', '-').replace('/', '_') + '=' * (-len(v) % 4))
    except Exception:
        raise VaultError('VAULT_KEY 모양이 이상해요 (복구 키를 그대로 넣어 주세요)')
    if len(raw) != 32:
        raise VaultError('VAULT_KEY 길이가 맞지 않아요 (복구 키를 그대로 넣어 주세요)')
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    _aes = AESGCM(raw)
    return _aes


def need_key():
    k = _key()
    if not k:
        raise VaultError('잠긴 파일인데 VAULT_KEY Secret이 없어요')
    return k


def is_sealed(b):
    return b.startswith(MAGIC) or b.startswith(TXT) or b.startswith(TXT2)


def open_bytes(b):
    """잠긴 바이트면 풀고, 아니면 그대로"""
    if b.startswith(MAGIC):
        d = b[len(MAGIC):]
    elif b.startswith(TXT):
        d = base64.b64decode(b[len(TXT):].strip())
    elif b.startswith(TXT2):
        try:
            return zlib.decompress(open_bytes(TXT + b[len(TXT2):]))
        except zlib.error:
            raise VaultError('풀었는데 압축이 깨져 있어요')
    else:
        return b
    try:
        return need_key().decrypt(d[:12], d[12:], None)
    except VaultError:
        raise
    except Exception:
        raise VaultError('풀지 못했어요 (VAULT_KEY가 복구 키와 다른가요?)')


def _seal(plain):
    iv = os.urandom(12)
    return iv + need_key().encrypt(iv, plain, None)


def seal_text(plain_bytes):
    if WRITE_V == 2:
        return TXT2 + base64.b64encode(_seal(zlib.compress(plain_bytes, 9))) + b'\n'
    return TXT + base64.b64encode(_seal(plain_bytes)) + b'\n'


def seal_bin(plain_bytes):
    return MAGIC + _seal(plain_bytes)


def should_seal(p):
    """이 경로에 쓸 때 잠가야 하나. 잠금이 켜져 있는데 키가 없으면 오류 (평문으로 덮어쓰지 않게)"""
    if not is_private(p):
        return False
    if _key():
        return True
    if enabled():
        raise VaultError(f'잠금이 켜져 있는데 VAULT_KEY Secret이 없어서 {rel(p)} 을(를) 저장하지 않았어요')
    return False


# ---------------------------------------------------------------- 데이터 저장소 길 바꾸기
# data/stores.json 의 paths 에 있는 옛 경로(minjung/letters.json …)는 데이터 저장소에서 읽고 씀.
# 읽고 쓰는 길은 bang 공통 엔진 store.py 의 Router 하나 (white · bang 같이) · 여기는 이름만 이어 줌.
# 데이터 저장소는 처음 만질 때 그 저장소만 _data/<이름>/ 에 받음 · paths 가 없으면 예전 그대로.
DATA_DIR = os.path.join(ROOT, '_data')
_S = [None]


def _stores():
    if _S[0] is None:
        try:
            with open(os.path.join(ROOT, 'data', 'stores.json'), 'rb') as f:
                S = json.loads(open_bytes(f.read()).decode('utf-8'))
        except FileNotFoundError:
            S = None
        _S[0] = S if S and any(r.get('on') is not False for r in (S.get('paths') or []) + (S.get('paths2') or [])) else {}
    return _S[0]


_E = [None]
ENGINE_URL = 'https://raw.githubusercontent.com/lovebullets/bang/main/store.py'


def _engine():
    """bang 공통 엔진 store.py (없으면 받아 둠 · 복사본을 저장소에 두지 않음)"""
    if _E[0]:
        return _E[0]
    import importlib.util
    import time
    import urllib.request
    f = os.path.join(ROOT, '.github', '_engine', 'store.py')
    os.environ.setdefault('STORE_CODE_DIR', ROOT)
    # bang 이 막 바뀌어서 raw 캐시(최대 5분)가 예전 판(Router 없음)을 주면: 다른 주소 모양으로 · 그래도면 잠깐씩 기다렸다 다시
    # raw 가 잠깐 막히면(429 · 5xx · 끊김) 죽지 말고 뱅.love 사이트 것 → 기다렸다 다시
    urls = [ENGINE_URL, ENGINE_URL.replace('/main/', '/refs/heads/main/'), 'https://xn--oi3b.love/store.py'] + [ENGINE_URL + '?t=%d'] * 10
    m = err = None
    for i, u in enumerate([None] + urls):
        if u is not None or not os.path.exists(f):
            u = u or ENGINE_URL
            if i > 3:
                time.sleep(30)
            os.makedirs(os.path.dirname(f), exist_ok=True)
            try:
                with urllib.request.urlopen(u.replace('%d', str(int(time.time()))), timeout=30) as r:
                    b = r.read()
            except OSError as e:   # HTTPError · URLError · 시간 초과
                err = e
                continue
            with open(f, 'wb') as o:
                o.write(b)
        spec = importlib.util.spec_from_file_location('store_engine', f)
        m = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(m)
        if hasattr(m, 'Router'):
            break
    if m is None:
        raise err or RuntimeError('store.py')
    _E[0] = m
    return m


_R = [None]


def _router():
    if _R[0] is None:
        _R[0] = _engine().Router(sys.modules[__name__], ROOT)
    return _R[0]


def routed(p):
    """옛 경로 → 받아 둔 데이터 저장소 안 경로 (길 바꿀 것 없으면 None)"""
    return _router().routed(p) if _stores() else None


def _spec(p):
    return _router().spec(p) if _stores() else None


def _read_file_json(f):
    with open(f, 'rb') as fh:
        return json.loads(open_bytes(fh.read()).decode('utf-8'))


def _read_split(q, sp):
    return _router().read_split(q, sp)


def _write_if_changed(f, text):
    _router().write_if_changed(f, text)


def read_bytes(p):
    if not _stores():
        with open(p, 'rb') as f:
            return open_bytes(f.read())
    return _router().read_bytes(p)


def read_json(p):
    return json.loads(read_bytes(p).decode('utf-8'))


def write_text(p, text):
    if _stores():
        return _router().write_text(p, text)
    data = text.encode('utf-8')
    with open(p, 'wb') as f:
        f.write(seal_text(data) if should_seal(p) else data)


def write_bytes(p, raw):
    """파일(사진) 쓰기: 잠금 대상이면 잠가서 · 옮긴 폴더면 데이터 저장소 쪽 (올리는 건 data-push)"""
    if _stores():
        return _router().write_bytes(p, raw)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, 'wb') as f:
        f.write(seal_bin(raw) if should_seal(p) else raw)


def exists(p):
    """옮긴 경로면 데이터 저장소 쪽 · 아직 거기 없으면 옛 자리"""
    return _router().exists(p) if _stores() else os.path.exists(p)


def remove(p):
    """파일 지우기 (옮긴 경로면 데이터 저장소 쪽) — 올리는 건 data-push · git add -A"""
    if _stores():
        return _router().remove(p)
    if os.path.exists(p):
        os.remove(p)


def write_json(p, obj):
    write_text(p, json.dumps(obj, ensure_ascii=False, indent=1) + '\n')


def cmd_data_push(message):
    """데이터 저장소에 바뀐 게 있으면 커밋 · 올림. 밀리면 최신으로 되돌리고 1 (부른 쪽이 다시 적용)"""
    if not os.path.isdir(DATA_DIR):
        return 0
    return _engine().cmd_push(message)

# ---------------------------------------------------------------- 명령
def cmd_check():
    if not enabled():
        sys.exit('vault.json 이 없어요 (사이트에서 잠금 설정을 먼저)')
    with open(os.path.join(ROOT, 'vault.json'), encoding='utf-8') as f:
        cfg = json.load(f)
    try:
        ok = open_bytes(cfg['check'].encode()).decode() == CHECK
    except VaultError as e:
        sys.exit(str(e))
    if not ok:
        sys.exit('VAULT_KEY 가 vault.json 과 맞지 않아요')
    print('VAULT_KEY 확인 완료')


def tracked():
    out = subprocess.run(['git', 'ls-files', '-z'], cwd=ROOT, capture_output=True, check=True).stdout
    return [x for x in out.decode().split('\0') if x]


def cmd_encrypt_all():
    need_key()
    n = 0
    for r in tracked():
        if not is_private(r):
            continue
        p = os.path.join(ROOT, r)
        if not os.path.isfile(p):
            continue
        with open(p, 'rb') as f:
            b = f.read()
        if is_sealed(b):
            continue
        out = seal_text(b) if r.lower().endswith('.json') else seal_bin(b)
        with open(p, 'wb') as f:
            f.write(out)
        n += 1
    print(f'잠근 파일 {n}개')


def cmd_assert_sealed(paths):
    if not enabled():
        return
    bad = []
    for p in paths:
        try:
            q = routed(p)   # 옮긴 파일은 데이터 저장소 쪽도 확인
        except Exception:
            q = None
        for x in [p] + ([q] if q else []):
            if is_private(p) and os.path.isfile(x):
                with open(x, 'rb') as f:
                    if not is_sealed(f.read(8)):
                        bad.append(rel(x) or x)
    if bad:
        sys.exit('잠기지 않은 파일이 있어서 올리지 않아요: ' + ', '.join(bad))


def cmd_verify_all():
    """잠금 대상인데 평문인 파일이 하나라도 있으면 실패"""
    bad = []
    for r in tracked():
        p = os.path.join(ROOT, r)
        if is_private(r) and os.path.isfile(p):
            with open(p, 'rb') as f:
                if not is_sealed(f.read(8)):
                    bad.append(r)
    if bad:
        sys.exit('평문 파일: ' + ', '.join(bad))
    print('모두 잠겨 있어요')


if __name__ == '__main__':
    a = sys.argv[1:]
    try:
        if a[:1] == ['check']:
            cmd_check()
        elif a[:1] == ['encrypt-all']:
            cmd_encrypt_all()
        elif a[:1] == ['assert-sealed']:
            cmd_assert_sealed(a[1:])
        elif a[:1] == ['verify-all']:
            cmd_verify_all()
        elif a[:1] == ['data-push'] and len(a) == 2:
            sys.exit(cmd_data_push(a[1]))
        else:
            sys.exit(__doc__)
    except VaultError as e:
        sys.exit(str(e))
