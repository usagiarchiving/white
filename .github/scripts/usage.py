"""AI 사용량 기록 (토끼굴 → AI → 사용량)

letter.py · insta.py 가 AI 를 부를 때마다 한 줄씩 모아 두고 (log), 실행이 끝나면 $RUNNER_TEMP/usage.json 에 씀.
워크플로의 저장 단계가 그 파일을 data/ai/usage.json 에 덧붙임 (잠금이 켜져 있으면 잠가서):

  python usage.py add <usage.json>     # 이번 실행 기록을 최신 data/ai/usage.json 에 덧붙임 (같은 건 두 번 안 붙음)
  (저장 단계가 못 붙인 기록 — 실패한 실행 등 — 은 워크플로 마지막 단계 usage-save.sh 가 따로 커밋)

data/ai/usage.json  (요약 · 작음 · v2)
  months: 달별 · 모델별 합계 (지워지지 않음) — {"2026-12": {"gemini-4-neon": {n, fail, in, out, think, img, unk, keys: {키: {n, in, out, think, img}}}}}
  days:  {"2026-12-20": 줄 수} — 이번 달 날짜 파일
  packs: {"2026-11": 줄 수} — 지난 달 묶음 파일
data/ai/usage/YYYY-MM-DD.json  그날 기록 [{id, at, wf, mode, cat, model, key, in, out, think, img, ok, err, ms, text(쓴 글 앞부분), ref(만든 사진 경로)}]
data/ai/usage/YYYY-MM.json     지난 달 기록 묶음 (달이 바뀌면 날짜 파일을 한 번 묶고 지움)
  → 한 번 저장할 때 그날 파일(작음)만 다시 써서 저장소가 천천히 참 (예전엔 1.4MB 통째로)
  in · out · think 가 null 이면 토큰 수를 모르는 기록 (사용량 기록을 시작하기 전, Actions 실행 기록에서 되살린 것)
"""
import atexit
import json
import os
import sys
import time
from datetime import datetime, timedelta, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import vault  # noqa: E402

FILE = 'data/ai/usage.json'
DIR = 'data/ai/usage/'   # 날짜 파일 · 달 묶음 (데이터 저장소 white-hasion-… 의 usage/)
KEEP = 3000   # (v1) 예전 한 파일일 때 남기던 줄 수
TEXT_MAX = 600   # 한 줄에 남기는 글 길이
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
KST = timezone(timedelta(hours=9))
ITEMS = []
CTX = {'wf': '', 'mode': ''}
_n = [0]

KEY_SHORT = {'VERTEX_API_KEY': '버텍스', 'GEMINI_API_KEY_PAID': '유료 키', 'GEMINI_API_KEY': '1번 키',
             'GEMINI_API_KEY_2': '2번 키', 'GEMINI_API_KEY_3': '3번 키', 'GEMINI_API_KEY_4': '4번 키'}


def stamp():
    return datetime.now(KST).isoformat(timespec='seconds')


def start(wf, mode):
    CTX['wf'], CTX['mode'] = wf, mode or ''


def log(model, key, cat='', data=None, err='', img=0, t0=None, text='', ask='', why='', ctx=0):
    """AI 를 한 번 부른 결과. data: 응답 JSON (usageMetadata 로 토큰 수) · err: 실패 이유 (있으면 실패) · text: 쓴 글 앞부분 (사용량 → 꾹 누르면 보임)
    ask: 실패했을 때 무엇을 하려던 건지 · why: 구글이 준 실패 메시지"""
    u = (data or {}).get('usageMetadata') or {}
    _n[0] += 1
    row = {'id': f"{int(time.time() * 1000):x}{os.getpid() % 997:03d}{_n[0]}", 'at': stamp(), 'wf': CTX['wf'], 'mode': CTX['mode'],
           'cat': cat or '', 'model': model, 'key': KEY_SHORT.get(key, key or ''), 'ok': not err}
    if data is not None:
        row['in'] = int(u.get('promptTokenCount') or 0)
        row['out'] = int(u.get('candidatesTokenCount') or 0)
        row['think'] = int(u.get('thoughtsTokenCount') or 0)
    if img:
        row['img'] = img
    if ctx:   # 넣은 대화 기록 글자 수 (AI 설정 '기록 보는 범위' 조정용)
        row['ctx'] = int(ctx)
    if err:
        row['err'] = str(err)[:300]
        if ask:   # 뭘 하려다 실패했는지 (부탁 첫머리)
            row['ask'] = str(ask)[:200]
        if why:   # 구글이 돌려준 이유 원문
            row['why'] = str(why)[:240]
    if t0:
        row['ms'] = int((time.time() - t0) * 1000)
    if text and not err:
        row['text'] = str(text)[:TEXT_MAX]
    ITEMS.append(row)


def note(**kw):
    """방금 기록한 줄에 덧붙임 (예: 만든 사진을 저장한 경로 ref)"""
    if ITEMS:
        ITEMS[-1].update({k: v for k, v in kw.items() if v})


@atexit.register
def _dump():
    if not ITEMS:
        return
    tmp = os.environ.get('RUNNER_TEMP') or ''
    if not tmp:
        return
    p = os.path.join(tmp, 'usage.json')
    old = []
    try:
        with open(p, encoding='utf-8') as f:
            old = json.load(f)
    except (OSError, ValueError):
        pass
    with open(p, 'w', encoding='utf-8') as f:
        json.dump(old + ITEMS, f, ensure_ascii=False)


def month_add(months, r):
    m = months.setdefault(r['at'][:7], {}).setdefault(r.get('model') or '?', {'n': 0, 'fail': 0, 'in': 0, 'out': 0, 'think': 0, 'img': 0, 'unk': 0})
    if r.get('ok'):
        m['n'] += 1
    else:
        m['fail'] += 1
    if r.get('in') is None and r.get('ok'):
        m['unk'] += 1   # 토큰 수를 모르는 기록
    for k in ('in', 'out', 'think', 'img'):
        m[k] += int(r.get(k) or 0)
    if r.get('ok'):   # 키별 (무료 키는 요금 0 으로 셈)
        kk = m.setdefault('keys', {}).setdefault(r.get('key') or '?', {'n': 0, 'in': 0, 'out': 0, 'think': 0, 'img': 0})
        kk['n'] += 1
        for k in ('in', 'out', 'think', 'img'):
            kk[k] += int(r.get(k) or 0)


def merge(cur, rows):
    cur = cur if isinstance(cur, dict) else {}
    items = cur.get('items') or []
    months = cur.get('months') or {}
    seen = {r.get('id') for r in items}
    for r in rows:
        if not isinstance(r, dict) or r.get('id') in seen:
            continue
        seen.add(r.get('id'))
        items.append(r)
        month_add(months, r)
    items.sort(key=lambda r: r.get('at') or '')
    cur['items'] = items[-KEEP:]
    cur['months'] = months
    cur['updated_at'] = stamp()
    return cur


BACKFILL = '.github/ai-usage-backfill.json'   # 사용량 기록을 시작하기 전 기록 (Actions 실행 기록에서 되살린 것) — 한 번 덧붙이고 지움


def _read(p, fb):
    try:
        return vault.read_json(p)
    except FileNotFoundError:
        return fb


def _put(p, rows):
    rows = sorted(rows, key=lambda r: r.get('at') or '')
    if not vault.routed(p):   # 옮긴 경로면 데이터 저장소 쪽 폴더는 vault 가 만듦
        os.makedirs(os.path.dirname(p), exist_ok=True)
    vault.write_json(p, rows)
    return len(rows)


def save(cur, rows):
    """요약(v2) + 날짜 파일에 덧붙임. 예전 한 파일(v1 items)이면 처음 한 번 날짜 · 달 파일로 나눔"""
    cur = cur if isinstance(cur, dict) else {}
    this_month = datetime.now(KST).strftime('%Y-%m')
    months = cur.get('months') or {}
    days = dict(cur.get('days') or {})
    packs = dict(cur.get('packs') or {})
    if cur.get('items'):   # v1 → v2 (months 는 이미 다 셈 · 다시 안 셈)
        by = {}
        for r in cur['items']:
            if isinstance(r, dict) and r.get('at'):
                by.setdefault(r['at'][:10] if r['at'][:7] == this_month else r['at'][:7], []).append(r)
        for k, rs in by.items():
            n = _put(os.path.join(ROOT, DIR + k + '.json'), rs)
            (days if len(k) == 10 else packs)[k] = n
    # 새 줄: 날짜별로 (지난 달 날짜면 그 달 묶음으로)
    by = {}
    for r in rows:
        if isinstance(r, dict) and r.get('at'):
            m = r['at'][:7]
            k = m if m < this_month and m in packs else r['at'][:10]   # 이미 묶은 달이면 묶음에 · 아니면 날짜 파일 (아래에서 묶임)
            by.setdefault(k, []).append(r)
    added = 0
    for k, rs in sorted(by.items()):
        p = os.path.join(ROOT, DIR + k + '.json')
        have = _read(p, [])
        seen = {r.get('id') for r in have}
        new = [r for r in rs if r.get('id') not in seen and not seen.add(r.get('id'))]
        if not new:
            continue
        for r in new:
            month_add(months, r)
        n = _put(p, have + new)
        (days if len(k) == 10 else packs)[k] = n
        added += len(new)
    # 지난 달 날짜 파일 → 달 묶음 하나로 (달이 바뀐 뒤 처음 한 번)
    for m in sorted({d[:7] for d in days if d[:7] < this_month}):
        ds = sorted(d for d in days if d.startswith(m))
        pp = os.path.join(ROOT, DIR + m + '.json')
        allr, seen = _read(pp, []), set()
        for r in allr:
            seen.add(r.get('id'))
        for d in ds:
            for r in _read(os.path.join(ROOT, DIR + d + '.json'), []):
                if r.get('id') not in seen:
                    seen.add(r.get('id'))
                    allr.append(r)
        packs[m] = _put(pp, allr)
        for d in ds:
            vault.remove(os.path.join(ROOT, DIR + d + '.json'))
            del days[d]
    out = {'v': 2, 'months': months, 'days': dict(sorted(days.items())), 'packs': dict(sorted(packs.items())), 'updated_at': stamp()}
    return out, added


def add(src):
    rows = []
    try:
        with open(src, encoding='utf-8') as f:
            rows = json.load(f)
    except (OSError, ValueError):
        pass
    bf = os.path.join(ROOT, BACKFILL)
    if os.path.exists(bf):
        try:
            with open(bf, encoding='utf-8') as f:
                rows = json.load(f) + rows
        except ValueError:
            pass
        os.remove(bf)
    if not rows:
        print('덧붙일 사용량이 없어요.')
        return False
    p = os.path.join(ROOT, FILE)
    cur = _read(p, {})
    out, added = save(cur, rows)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    vault.write_json(p, out)
    print(f'사용량 {added}줄 기록')
    return True


if __name__ == '__main__':
    if len(sys.argv) >= 3 and sys.argv[1] == 'add':
        sys.exit(0 if add(sys.argv[2]) else 1)
    else:
        print(__doc__)
