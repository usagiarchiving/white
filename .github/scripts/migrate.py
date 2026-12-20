# 기록 저장 양식 맞추기 (한 번만 · 다시 돌려도 같은 결과)
#   python migrate.py preview   # 바뀔 개수만 보여 줌 (파일은 그대로)
#   python migrate.py apply     # 실제로 바꿈 (워크플로 migrate.yml 이 커밋 하나로 올림)
# 하는 일
#   1. 다이어리 칸 일정(diary.json days.날짜.events · 시간 없음) → diary/calendar.json local 의 종일 일정 (캘린더 '직접 기록')
#   2. 다이어리 타임테이블 일정(diary.json tt) → 같은 local (memo 는 note 로)
#   3. 시각 모양: 'Z'(세계 표준시)나 다른 시간대로 적힌 시각 → 한국 시간 '+09:00' (자릿수는 그대로)
#   4. 마이홈: 횟수(count) 없이 done 만 있는 옛 기록 → count 1
#   5. 할 일(data/todos.json): 예전 Supabase 이름 → 새 이름 (is_completed → done · target_date → date …, letter.py TODO_OLD)
# 저장소가 공개라서 출력에는 개수만 (기록 내용은 절대 찍지 않음)
import hashlib, json, os, re, sys
from datetime import datetime, timedelta, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import vault  # noqa: E402
import calendar_sync  # noqa: E402  expand_local · sort_events (simple · 다이어리와 같은 규칙)

KST = timezone(timedelta(hours=9))
TODO_OLD = {'is_completed': 'done', 'target_date': 'date', 'completed_date': 'doneDate', 'completed_at': 'doneAt', 'created_at': 'createdAt',
            'matrix_quadrant': 'quad', 'parent_id': 'parent', 'sort_order': 'order', 'repeat_type': 'repeat', 'repeat_days': 'repeatDays'}
MINE_CAL = '직접 기록'
TIME_KEYS = {'at', 'created_at', 'completed_at', 'done_at', 'updated_at', 'meAt'}
ISO = re.compile(r'^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(\.\d+)?)?)(Z|[+-]\d{2}:\d{2})$')
FILES = ['minjung/minjung.json', 'minjung/letters.json', 'myhome/myhome.json', 'diary/diary.json',
         'diary/memos.json', 'diary/calendar.json', 'data/todos.json']

count = {}


def bump(k, n=1):
    count[k] = count.get(k, 0) + n


def load(p):
    full = os.path.join(vault.ROOT, p)
    if not os.path.exists(full):
        return None
    return vault.read_json(full)


def kst_iso(s):
    m = ISO.match(s)
    if not m or m.group(3) == '+09:00':
        return s
    try:
        d = datetime.fromisoformat(s.replace('Z', '+00:00')).astimezone(KST)
    except ValueError:
        return s
    frac = m.group(2)
    base = d.strftime('%Y-%m-%dT%H:%M') + (d.strftime(':%S') if len(m.group(1)) > 16 else '')
    if frac:
        base += frac
    return base + '+09:00'


def fix_times(o, name):
    if isinstance(o, dict):
        for k, v in o.items():
            if k in TIME_KEYS and isinstance(v, str):
                nv = kst_iso(v)
                if nv != v:
                    o[k] = nv
                    bump('시각 고침 · ' + name)
            else:
                fix_times(v, name)
    elif isinstance(o, list):
        for v in o:
            fix_times(v, name)


def main(mode):
    vault.need_key()
    data = {p: load(p) for p in FILES}
    before = {p: json.dumps(v, ensure_ascii=False, sort_keys=True) for p, v in data.items()}

    dy = data['diary/diary.json'] or {}
    cal = data['diary/calendar.json'] or {}
    local = cal.setdefault('local', [])
    have = {x.get('id') for x in local}
    now = datetime.now(KST).isoformat(timespec='seconds')

    # 1. 다이어리 칸 일정 → 종일 일정
    for k, day in list((dy.get('days') or {}).items()):
        evs = day.get('events') if isinstance(day, dict) else None
        if not evs:
            continue
        for e in evs:
            text = str((e or {}).get('text') or '').strip()
            if not text:
                continue
            eid = str(e.get('id') or '')
            lid = eid if eid.startswith('l') else 'l' + (eid or hashlib.sha1((k + text).encode()).hexdigest()[:10])
            if lid not in have:
                local.append({'id': lid, 'cal': MINE_CAL, 'title': text, 'date': k, 'endDate': k, 'allDay': True, 'at': now, 'from': 'diary-cell'})
                have.add(lid)
                bump('다이어리 칸 일정 → 캘린더')
        del day['events']
        if not day:
            del dy['days'][k]

    # 2. 타임테이블 일정 → 캘린더
    for t in dy.get('tt') or []:
        if not isinstance(t, dict) or not t.get('date'):
            continue
        tid = str(t.get('id') or '')
        if tid in have:
            continue
        row = {'id': tid or 'l' + hashlib.sha1(json.dumps(t, sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:10], 'cal': MINE_CAL,
               'title': t.get('title') or '', 'date': t['date'], 'endDate': t.get('endDate') or t['date'], 'at': now, 'from': 'diary-tt'}
        if t.get('allDay'):
            row['allDay'] = True
        else:
            row['start'] = t.get('start') or '09:00'
            row['end'] = t.get('end') or t.get('start') or '10:00'
        if t.get('memo'):
            row['note'] = t['memo']
        local.append(row)
        have.add(row['id'])
        bump('타임테이블 일정 → 캘린더')
    if dy.get('tt'):
        dy['tt'] = []

    # 캘린더 events 다시 펼치기 (calendar_sync.py 와 같은 범위 · 같은 모양)
    if count.get('다이어리 칸 일정 → 캘린더') or count.get('타임테이블 일정 → 캘린더'):
        today = datetime.now(KST).date()
        start, end = today - timedelta(days=calendar_sync.BACK), today + timedelta(days=calendar_sync.AHEAD)
        cal['events'] = calendar_sync.sort_events([e for e in cal.get('events') or [] if not e.get('local')]
                                                  + calendar_sync.expand_local(local, start, end))
        data['diary/calendar.json'] = cal
        data['diary/diary.json'] = dy

    # 4. 마이홈 done 만 있는 옛 기록 → count 1
    mh = data['myhome/myhome.json'] or {}
    for oid, days in (mh.get('log') or {}).items():
        for k, r in (days or {}).items():
            if isinstance(r, dict) and r.get('done') and not r.get('count'):
                r['count'] = 1
                bump('마이홈 count 채움')

    # 5. 할 일 이름
    todos = data['data/todos.json']
    if isinstance(todos, list):
        def norm(t):
            hit = False
            if isinstance(t, dict):
                for a, b in TODO_OLD.items():
                    if a in t:
                        t.setdefault(b, t[a])
                        del t[a]
                        hit = True
                for st in t.get('subtasks') or []:
                    norm(st)
            return hit
        for t in todos:
            if norm(t):
                bump('할 일 이름 바꿈')
        TIME_KEYS.update({'createdAt', 'doneAt'})

    # 3. 시각 모양
    for p, v in data.items():
        if v is not None:
            fix_times(v, p)

    changed = [p for p, v in data.items() if v is not None and json.dumps(v, ensure_ascii=False, sort_keys=True) != before[p]]
    print('== ' + ('미리 보기' if mode != 'apply' else '적용'))
    for k in sorted(count):
        print(f'- {k}: {count[k]}')
    print('바뀌는 파일:', ', '.join(changed) or '없음')
    if mode == 'apply':
        for p in changed:
            vault.write_json(os.path.join(vault.ROOT, p), data[p])
    if os.environ.get('GITHUB_OUTPUT'):
        with open(os.environ['GITHUB_OUTPUT'], 'a') as f:
            f.write('changed=' + ' '.join(changed) + '\n')


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'preview')
