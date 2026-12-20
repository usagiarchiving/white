"""저장소 암호화 (사이트의 vault-core.js 와 같은 방식)

- 키: GitHub Secret VAULT_KEY (= 사이트에서 잠금 설정할 때 보여 준 복구 키)
- 잠긴 파일 모양
    글(JSON): "WENC1." + base64(iv 12바이트 + AES-256-GCM 암호문)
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

MAGIC = b'WENC\x01'
TXT = b'WENC1.'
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
    return b.startswith(MAGIC) or b.startswith(TXT)


def open_bytes(b):
    """잠긴 바이트면 풀고, 아니면 그대로"""
    if b.startswith(MAGIC):
        d = b[len(MAGIC):]
    elif b.startswith(TXT):
        d = base64.b64decode(b[len(TXT):].strip())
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
# 워크플로가 bang 의 공통 엔진을 .github/_engine/store.py 로 받고, 데이터 저장소를 _data/<이름>/ 에 받아 둠 (store.py pull)
# paths 가 없으면 예전 그대로.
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
    import urllib.request
    f = os.path.join(ROOT, '.github', '_engine', 'store.py')
    if not os.path.exists(f):
        os.makedirs(os.path.dirname(f), exist_ok=True)
        with urllib.request.urlopen(ENGINE_URL, timeout=30) as r, open(f, 'wb') as o:
            o.write(r.read())
    os.environ.setdefault('STORE_CODE_DIR', ROOT)
    spec = importlib.util.spec_from_file_location('store_engine', f)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    _E[0] = m
    return m


def routed(p):
    """옛 경로 → 받아 둔 데이터 저장소 안 경로 (길 바꿀 것 없으면 None)"""
    S = _stores()
    r = rel(p) if S else None
    if not r:
        return None
    eng = _engine()
    rt = eng.route_in(S, r)
    if not rt:
        return None
    name = S['kinds'][rt[0]]['prefix'] + str(eng.where_in(S, rt[0], rt[1]))
    d = os.path.join(DATA_DIR, name)
    if not os.path.isdir(d):
        eng.cmd_pull()   # 처음 쓸 때 받음 (DATA_TOKEN)
    if not os.path.isdir(d):
        raise VaultError(f'{r} 은(는) {name} 로 옮겨졌는데 받지 못했어요')
    return os.path.join(d, rt[1])


def _spec(p):
    """나눠 저장하는 파일이면 split 규칙 (store.js splitDoc · 바탕 + 칸별 · 달별 조각)"""
    S = _stores()
    r = rel(p) if S else None
    eng = _engine() if S else None
    for x in eng.all_paths(S) if S else []:
        if x.get('on') is False or not r:
            continue
        if x['from'].endswith('/'):
            if r.startswith(x['from']):
                return eng.split_for(x, r[len(x['from']):])
        elif x['from'] == r:
            return eng.split_for(x, '')
    return None


def _read_file_json(f):
    with open(f, 'rb') as fh:
        return json.loads(open_bytes(fh.read()).decode('utf-8'))


def _read_split(q, sp):
    eng = _engine()
    base = _read_file_json(q)
    parts = {}
    for k, names in ((base.get('_split') or {}) if isinstance(base, dict) else {}).items():
        for n in names:
            f = eng.part_file(q, k, n)
            if os.path.exists(f):
                parts[k + '/' + n] = _read_file_json(f)
    return eng.join_doc(base, parts, sp)   # 조각이 없으면 오류 (반쪽으로 저장하지 않게)


def _write_if_changed(f, text):
    if os.path.exists(f):
        try:
            if _engine().stringify(_read_file_json(f)) == text:
                return
        except (ValueError, VaultError):
            pass
    os.makedirs(os.path.dirname(f), exist_ok=True)
    data = text.encode('utf-8')
    with open(f, 'wb') as fh:
        fh.write(seal_text(data) if _key() else data)


def read_bytes(p):
    q = routed(p)
    if q and os.path.exists(q):   # 데이터 저장소에 아직 없으면 옛 자리 (처음 저장할 때 거기 생김)
        sp = _spec(p)
        if sp:
            return json.dumps(_read_split(q, sp), ensure_ascii=False).encode('utf-8')
        p = q
    with open(p, 'rb') as f:
        return open_bytes(f.read())


def read_json(p):
    return json.loads(read_bytes(p).decode('utf-8'))


def write_text(p, text):
    data = text.encode('utf-8')
    q = routed(p)
    sp = _spec(p) if q else None
    if sp and text.strip().startswith('{'):   # 나눠 저장: 바뀐 조각 + 바탕만 다시 씀
        eng = _engine()
        base, parts = eng.split_doc(json.loads(text), sp)
        for name, v in parts.items():
            k, n = name.split('/', 1)
            _write_if_changed(eng.part_file(q, k, n), eng.stringify(v))
        _write_if_changed(q, eng.stringify(base))
        return
    if q:   # 데이터 저장소는 늘 잠금 · 읽기 쉬운 모양 (store.py stringify)
        os.makedirs(os.path.dirname(q), exist_ok=True)
        if text.strip().startswith(('{', '[')):
            data = _engine().stringify(json.loads(text)).encode('utf-8')
        if should_seal(p) or _key():
            data = seal_text(data)
        p = q
    elif should_seal(p):
        data = seal_text(data)
    with open(p, 'wb') as f:
        f.write(data)


def write_bytes(p, raw):
    """파일(사진) 쓰기: 잠금 대상이면 잠가서 · 옮긴 폴더면 데이터 저장소 쪽 (올리는 건 data-push)"""
    q = routed(p)
    data = seal_bin(raw) if (should_seal(p) or (q and _key())) else raw
    t = q or p
    os.makedirs(os.path.dirname(t), exist_ok=True)
    with open(t, 'wb') as f:
        f.write(data)


def exists(p):
    """옮긴 경로면 데이터 저장소 쪽 · 아직 거기 없으면 옛 자리"""
    q = routed(p)
    return bool(q and os.path.exists(q)) or os.path.exists(p)


def remove(p):
    """파일 지우기 (옮긴 경로면 데이터 저장소 쪽) — 올리는 건 data-push · git add -A"""
    q = routed(p)
    for x in ([q] if q else [p]):
        if os.path.exists(x):
            os.remove(x)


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
