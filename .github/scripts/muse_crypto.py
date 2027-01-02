"""Muse ↔ 봇 다리 암호 봉투 (표준 조합만 · 직접 만든 암호 없음)

X25519 (임시 키 + 보내는 쪽 고정 키, 두 번 DH) → HKDF-SHA256 → AES-256-GCM.
보내는 쪽 고정 키 DH 를 같이 섞어서, 받는 쪽은 '누가 보냈는지'도 확인함 (HPKE auth 모드와 같은 생각).
봇 공개키는 저장소에 공개돼 있으니, 이게 없으면 아무나 명령을 만들 수 있음.

봉투 (JSON):
  { "v": 1, "suite": "X25519-HKDF-SHA256-AES256GCM-auth", "typ": "cmd" | "res",
    "from": 보낸 쪽 공개키 지문, "to": 받는 쪽 공개키 지문,
    "epk": base64(임시 공개키 32바이트), "nonce": base64(12바이트), "ct": base64(암호문 + 태그 16바이트) }
  지문 = sha256(공개키 32바이트) 앞 16자리 hex
  ikm  = X25519(임시 비밀키, 받는 쪽 공개키) || X25519(보내는 쪽 비밀키, 받는 쪽 공개키)
  salt = epk || 보내는 쪽 공개키 || 받는 쪽 공개키      (각 32바이트 원본)
  info = "muse-bridge/v1/" + typ
  key  = HKDF-SHA256(ikm, salt, info, 32바이트)
  aad  = "muse-bridge/v1|" + typ + "|" + from + "|" + to   (UTF-8)
  base64 = 표준(+/ · = 채움)
"""
import base64
import hashlib
import json
import os

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric.x25519 import X25519PrivateKey, X25519PublicKey
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

SUITE = 'X25519-HKDF-SHA256-AES256GCM-auth'
TYPES = ('cmd', 'res', 'lab', 'labres', 'nai', 'naires')   # nai · naires = 그림 다리 (nai.py) · lab · labres = 클린룸 노트 다리 (lab_bridge.py) 보내기 · 읽기 답 · 종류가 달라서 뮤즈 다리와 서로 안 열림


class EnvelopeError(Exception):
    pass


def raw_pub(k):
    if isinstance(k, X25519PrivateKey):
        k = k.public_key()
    return k.public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)


def fingerprint(k):
    return hashlib.sha256(raw_pub(k)).hexdigest()[:16]


def load_public(pem):
    if isinstance(pem, str):
        pem = pem.encode()
    k = serialization.load_pem_public_key(pem)
    if not isinstance(k, X25519PublicKey):
        raise EnvelopeError('X25519 공개키가 아니에요')
    return k


def load_private(pem):
    if isinstance(pem, str):
        pem = pem.encode()
    k = serialization.load_pem_private_key(pem.strip() + b'\n', password=None)
    if not isinstance(k, X25519PrivateKey):
        raise EnvelopeError('X25519 비밀키가 아니에요')
    return k


def public_pem(k):
    if isinstance(k, X25519PrivateKey):
        k = k.public_key()
    return k.public_bytes(serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo).decode()


def private_pem(k):
    return k.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()).decode()


def _key(ikm, salt, typ):
    return HKDF(algorithm=hashes.SHA256(), length=32, salt=salt, info=b'muse-bridge/v1/' + typ.encode()).derive(ikm)


def _aad(typ, frm, to):
    return ('muse-bridge/v1|%s|%s|%s' % (typ, frm, to)).encode()


def seal(plain, typ, sender_priv, recipient_pub):
    """plain(bytes) → 봉투 dict"""
    if typ not in TYPES:
        raise EnvelopeError('typ')
    eph = X25519PrivateKey.generate()
    epk, s_pub, r_pub = raw_pub(eph), raw_pub(sender_priv), raw_pub(recipient_pub)
    ikm = eph.exchange(recipient_pub) + sender_priv.exchange(recipient_pub)
    frm, to = fingerprint(sender_priv), fingerprint(recipient_pub)
    nonce = os.urandom(12)
    ct = AESGCM(_key(ikm, epk + s_pub + r_pub, typ)).encrypt(nonce, plain, _aad(typ, frm, to))
    b = lambda x: base64.b64encode(x).decode()
    return {'v': 1, 'suite': SUITE, 'typ': typ, 'from': frm, 'to': to, 'epk': b(epk), 'nonce': b(nonce), 'ct': b(ct)}


def open_(env, typ, recipient_priv, sender_pub):
    """봉투 dict → plain(bytes). 보낸 사람 · 받는 사람 · 종류가 다르거나 고쳐졌으면 EnvelopeError"""
    try:
        if not isinstance(env, dict) or env.get('v') != 1 or env.get('suite') != SUITE or env.get('typ') != typ:
            raise EnvelopeError('봉투 모양이 달라요')
        frm, to = fingerprint(sender_pub), fingerprint(recipient_priv)
        if env.get('from') != frm or env.get('to') != to:
            raise EnvelopeError('보낸 사람이나 받는 사람이 달라요')
        epk = base64.b64decode(env['epk'], validate=True)
        nonce = base64.b64decode(env['nonce'], validate=True)
        ct = base64.b64decode(env['ct'], validate=True)
        if len(epk) != 32 or len(nonce) != 12:
            raise EnvelopeError('길이가 달라요')
        e = X25519PublicKey.from_public_bytes(epk)
        ikm = recipient_priv.exchange(e) + recipient_priv.exchange(sender_pub)
        k = _key(ikm, epk + raw_pub(sender_pub) + raw_pub(recipient_priv), typ)
        return AESGCM(k).decrypt(nonce, ct, _aad(typ, frm, to))
    except EnvelopeError:
        raise
    except Exception:
        raise EnvelopeError('풀지 못했어요')


def seal_json(obj, typ, sender_priv, recipient_pub):
    return seal(json.dumps(obj, ensure_ascii=False, separators=(',', ':')).encode(), typ, sender_priv, recipient_pub)


def open_json(env, typ, recipient_priv, sender_pub):
    return json.loads(open_(env, typ, recipient_priv, sender_pub).decode('utf-8'))
