"""데이터 저장소 처음 준비 (한 번만) — .github/workflows/store-setup.yml 이 부름

1) STORE_ADMIN · DATA_TOKEN 확인 (어느 계정 토큰인지만 · 값은 안 찍음)
2) 저장소 만들기: white-archive (비공개 · 빈 저장소) · white-minjung-1 · white-hasion-1 · white-caveduck-1 (공개 · README)
   이미 있으면 건너뜀
3) white 전체 기록(모든 브랜치 · 태그)을 bundle 파일 하나로 white-archive 릴리스에 올림 (이미 있으면 건너뜀)
4) DATA_TOKEN 으로 데이터 저장소에 쓸 수 있는지 확인
결과는 .github/store-setup/result.txt (토큰 · 내용 없음)
"""
import json
import os
import re
import shutil
import subprocess
import sys
import urllib.error
import urllib.request

OWNER = os.environ.get('GITHUB_REPOSITORY_OWNER', 'usagiarchiving')
SRC = os.environ.get('GITHUB_REPOSITORY', OWNER + '/white')
ADMIN = (os.environ.get('STORE_ADMIN') or '').strip()
DATA = (os.environ.get('DATA_TOKEN') or '').strip()
GH = (os.environ.get('GH_TOKEN') or '').strip()
ARCHIVE = 'white-archive'
DATA_REPOS = ['white-minjung-1', 'white-hasion-1', 'white-caveduck-1', 'white-img-1', 'white-nai-1']
OUT = []
REQ = ['']


def hide(t):
    for x in (ADMIN, DATA, GH):
        if x:
            t = t.replace(x, '***')
    return t


def say(s):
    print(s)
    OUT.append(s)


def api(tok, path, method='GET', body=None):
    req = urllib.request.Request('https://api.github.com' + path, method=method,
                                 data=json.dumps(body).encode() if body is not None else None,
                                 headers={'Authorization': 'Bearer ' + tok, 'Accept': 'application/vnd.github+json',
                                          'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'store-setup'})
    try:
        with urllib.request.urlopen(req) as r:
            t = r.read()
            return r.status, (json.loads(t) if t else None)
    except urllib.error.HTTPError as e:
        try:
            msg = json.loads(e.read()).get('message', '')
        except Exception:
            msg = ''
        return e.code, {'message': msg}


def who(name, tok):
    if not tok:
        say(f'{name}: 없음 (Secret 이 비어 있어요)')
        return None
    c, me = api(tok, '/user')
    if c != 200:
        say(f'{name}: 안 됨 ({c} {me.get("message", "")})')
        return None
    say(f'{name}: 있음 · 계정 {me.get("login")}')
    return me.get('login')


def run(*a, cwd=None):
    return subprocess.run(list(a), cwd=cwd, capture_output=True, text=True)


def delete_empty(name):
    """README 하나뿐인 빈 저장소만 지움 (커밋 1개 · 파일 README.md 하나가 아니면 안 지움)"""
    c, r = api(ADMIN, f'/repos/{OWNER}/{name}')
    if c != 200:
        say(f'{name}: 이미 없음 ({c})')
        return
    c, commits = api(ADMIN, f'/repos/{OWNER}/{name}/commits?per_page=5')
    c2, tree = api(ADMIN, f'/repos/{OWNER}/{name}/git/trees/{r.get("default_branch", "main")}?recursive=1')
    files = [t['path'] for t in (tree or {}).get('tree', []) if t.get('type') == 'blob']
    if c != 200 or c2 != 200 or len(commits or []) != 1 or files != ['README.md']:
        say(f'{name}: 빈 저장소가 아니라서 안 지움 (커밋 {len(commits or [])}개 · 파일 {len(files)}개)')
        return
    c, d = api(ADMIN, f'/repos/{OWNER}/{name}', 'DELETE')
    say(f'{name}: ' + ('지움' if c == 204 else f'못 지움 ({c} {(d or {}).get("message", "")})'))


ROUTES = {   # 옛 경로 → 목적 · 데이터 저장소 안 이름 (설계안 '저장소별 파일 구조')
    'letters': {'from': 'minjung/letters.json', 'kind': 'hasion', 'to': 'letters.json'},
    'usage': {'from': 'data/ai/usage.json', 'kind': 'hasion', 'to': 'usage.json'},
    'usagedays': {'from': 'data/ai/usage/', 'kind': 'hasion', 'to': 'usage/'},   # 폴더째 (날짜 파일 · 달 묶음 · 새로 생기는 것만)
    # 김민정 · 다이어리 · 마이홈 상태 기록 (작은 파일 · 통째로) → white-minjung-…
    **{k: {'from': f, 'kind': 'minjung', 'to': f} for k, f in {
        'mj-minjung': 'minjung/minjung.json', 'mj-insta': 'minjung/insta.json', 'mj-sion': 'minjung/sion.json', 'mj-push': 'minjung/push.json',
        'mj-calendar': 'diary/calendar.json', 'mj-memos': 'diary/memos.json', 'mj-diary': 'diary/diary.json', 'mj-receipt': 'diary/receipt.json',
        'mj-myhome': 'myhome/myhome.json', 'mj-todos': 'data/todos.json'}.items()},
    # 김민정 화면 사진 (인스타 · 대화 · 이모티콘 · 프로필 · 방 액자 …) 폴더째 → 사진 저장소 white-img-… (안 경로 그대로 · 바이트 그대로)
    #   white 옛 사진은 막이 없이 그대로 둠 (안 바뀌는 파일 · 옛 화면도 계속 보임 · 나중에 옛 기록 정리 때 지움)
    'photos': {'from': 'minjung/images/', 'kind': 'img', 'to': 'minjung/images/', 'nofence': True, 'prefix': 'white-img-'},
    # 케덕 백업 폴더째 · 달 파일(방/2026-12.json)은 턴 묶음(chunks)으로 나눠 저장 → paths2 (엔진 6부터만 따라감)
    'caveduck': {'from': 'minjung/caveduck/', 'kind': 'caveduck', 'to': '', 'list': 'paths2',
                 'splitFiles': [{'re': r'^[0-9a-f-]{36}/\d{4}-\d{2}\.json$', 'split': {'turns': 'chunks'}},
                                {'re': r'^[0-9a-f-]{36}\.json$', 'split': {'ltmAcc': 'hash'}}]},   # 방 정보: 케덕 메모리 모음 1MB+ → 16묶음
}


LIVE = [('https://xn--oi3b.love/store.js?v=7', 'HASHN'),
        ('https://xn--oi3b.love/ghdb.js', 'rawUrlOf'),
        ('https://xn--oi3b.love/vault.js', 'rawUrlOf'),
        ('https://hasion.love/', 'xn--oi3b.love/vault.js'),
        ('https://hasion.love/', 'xn--oi3b.love/ghdb.js'),
        ('https://xn--oi3b.love/ghdb.js', 'store.js?v='),   # 케덕 백업 화면은 bang 엔진 ghdb
        ('https://xn--oi3b.love/shell.js', 'ghdb: 17')]
SPLITS = {   # 나눠 저장 (store.js splitDoc): 칸 → list(기록 배열 · at 달) / dates(날짜 칸 사전)
    'letters': {'chat': 'list', 'calls': 'list', 'status.talk': 'list', 'memory_log': 'list', 'days': 'dates', 'briefs': 'dates', 'letters': 'dates'},
}
FENCE = '이 파일은 데이터 저장소 {repo} 의 {to} 로 옮겼어요. 화면을 새로고침해 주세요. (예전 화면이 여기에 쓰지 못하게 막아 둔 것)'


def sh(*a, cwd=None):
    p = subprocess.run(list(a), cwd=cwd, capture_output=True, text=True)
    if p.returncode:
        raise RuntimeError(' '.join(a[:3]) + ': ' + hide(p.stderr or '')[-300:])
    return p.stdout


def _setup_vault():
    sys.path.insert(0, os.path.join(os.getcwd(), '.github', 'scripts'))
    import vault
    return vault


def _stores(vault):
    vault._S[0] = {}   # 이 실행에선 길 바꾸기 없이 파일 자체를 읽고 씀
    p = os.path.join(os.getcwd(), 'data', 'stores.json')
    try:
        S = vault.read_json(p)
    except FileNotFoundError:
        S = None
    return p, S or {'v': 2, 'owner': OWNER, 'limits': {'warn': 650, 'prepare': 750, 'min': 780, 'max': 880, 'ceil': 900, 'days': 14},
                    'kinds': {k: {'prefix': f'white-{k}-', 'cur': 1, 'repos': [{'n': 1, 'from': '0000-00'}]} for k in ('minjung', 'hasion', 'caveduck')},
                    'paths': []}


def _white_push(message, paths_changed):
    """white 에 올림. 그 사이 누가 옮길 파일을 바꿨으면 False (처음부터 다시) · 안 바꿨으면 rebase 해서 올림"""
    sh('git', 'config', 'user.name', 'store-bot')
    sh('git', 'config', 'user.email', 'store-bot@users.noreply.github.com')
    sh('git', 'add', '-A', '--', *paths_changed)
    sh('git', 'commit', '-q', '-m', message)
    for _ in range(4):
        if subprocess.run(['git', 'push', '-q', 'origin', 'HEAD:main']).returncode == 0:
            return True
        sh('git', 'fetch', '-q', 'origin', 'main')
        moved = sh('git', 'diff', '--name-only', 'HEAD~1', 'FETCH_HEAD', '--', *[x for x in paths_changed if x != 'data/stores.json'])
        if moved.strip():
            return False
        sh('git', 'rebase', '-q', 'FETCH_HEAD')
    return False


def routes_on(keys):
    """옮기기 (한 번에): white 최신 내용을 데이터 저장소에 옮겨 적고 → stores.json 에 길 적고 → white 옛 파일엔 '옮겼어요' 막이
    (막이: 예전 화면이 열린 채로 남아 있어도 옛 자리에 쓰지 못하고 오류가 남 → 새로고침하면 새 길)
    화면은 20초 안에, 봇은 다음 실행부터 따라감. 되돌리기: request.txt 에 routes-off:<이름>"""
    # 사이트에 새 엔진 · 새 ghdb 가 올라가 있는지 먼저 (옛 화면이 아니라 새 화면이 길을 따라가야 함)
    for url, mark in LIVE:
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'Cache-Control': 'no-cache'}), timeout=30) as r:
                body = r.read().decode('utf-8', 'replace')
        except Exception as e:
            raise RuntimeError(f'{url} 못 받음 ({e}) → 길 안 켬')
        if mark not in body:
            raise RuntimeError(f'{url} 아직 옛 버전 → 길 안 켬 (조금 뒤 다시)')
        say(f'사이트 확인: {url.split("//")[1]}')
    vault = _setup_vault()
    eng = vault._engine()
    for attempt in range(4):
        sh('git', 'fetch', '-q', 'origin', 'main')
        sh('git', 'reset', '-q', '--hard', 'FETCH_HEAD')
        head = sh('git', 'rev-parse', '--short', 'HEAD').strip()
        p, S = _stores(vault)
        S.setdefault('paths', [])
        todo = []
        for k in keys:
            r = ROUTES.get(k.strip())
            if not r:
                say(f'모르는 길: {k}')
                continue
            cur = next((x for x in S['paths'] + (S.get('paths2') or []) if x['from'] == r['from']), None)
            if cur and cur.get('on') is not False:
                say(f'{r["from"]}: 이미 켜져 있음')
                continue
            todo.append(r)
            if r['kind'] not in S['kinds']:   # 새 목적 (예: 사진 img → white-img-1 이미 있음)
                S['kinds'][r['kind']] = {'prefix': r.get('prefix') or f"white-{r['kind']}-", 'cur': 1, 'repos': [{'n': 1, 'from': '0000-00'}]}
        if not todo:
            return
        # 1) 데이터 저장소에 옮겨 적기 (길이 꺼져 있는 동안은 white 가 진짜라서 늘 white 내용으로)
        #    파일 길: 풀어서 읽기 쉬운 모양으로 다시 잠금 · 폴더 길: 안의 파일을 바이트 그대로 (잠긴 채) · 달 파일은 그 달 저장소로
        by = {}
        for r in todo:
            if r['from'].endswith('/'):
                for root, _, fs in os.walk(r['from']):
                    for fn in fs:
                        rel = os.path.relpath(os.path.join(root, fn), r['from']).replace(os.sep, '/')
                        to = r['to'] + rel
                        by.setdefault(S['kinds'][r['kind']]['prefix'] + str(eng.where_in(S, r['kind'], to)), []).append((r, os.path.join(r['from'], rel), to, True))
            else:
                by.setdefault(S['kinds'][r['kind']]['prefix'] + str(eng.where_in(S, r['kind'], r['to'])), []).append((r, r['from'], r['to'], False))
        for name, rs in by.items():
            d = os.path.join('/tmp', 'cut-' + name)
            if os.path.isdir(d):
                sh('rm', '-rf', d)
            eng.clone(OWNER, name, d)
            for r, src, to, raw in rs:
                os.makedirs(os.path.dirname(os.path.join(d, to)) or d, exist_ok=True)
                if raw:
                    with open(src, 'rb') as fh:
                        head8 = fh.read(8)
                    if vault.should_seal(src) and not vault.is_sealed(head8):
                        raise RuntimeError(f'{src} 가 안 잠겨 있음 → 안 옮김')
                    shutil.copyfile(src, os.path.join(d, to))
                else:
                    obj = vault.read_json(src)
                    with open(os.path.join(d, to), 'wb') as f:
                        f.write(vault.seal_text(eng.stringify(obj).encode('utf-8')))
            say(f'옮겨 적음: {len(rs)}개 (white {head}) → {name}')
            if eng.push(d, '옮겨 옴'):
                say(f'{name}: 올림')
            # 다시 받아서 확인
            chk = d + '-chk'
            if os.path.isdir(chk):
                sh('rm', '-rf', chk)
            eng.clone(OWNER, name, chk)
            for r, src, to, raw in rs:
                got = open(os.path.join(chk, to), 'rb').read()
                if raw:
                    same = got == open(src, 'rb').read()
                else:
                    same = vault.is_sealed(got[:8]) and json.loads(vault.open_bytes(got).decode('utf-8')) == vault.read_json(src)
                if not same:
                    raise RuntimeError(f'{name}/{to} 확인 실패 → 길 안 켬')
            say(f'확인: {name} {len(rs)}개 같음')
        # 2) 길 적기 + 3) 옛 파일에 막이 → white 에 커밋 하나로
        changed = ['data/stores.json']
        for r in todo:
            cur = next((x for x in S['paths'] + (S.get('paths2') or []) if x['from'] == r['from']), None)
            if cur:
                cur['on'] = True
            else:
                e = {k: v for k, v in r.items() if k not in ('list', 'nofence', 'prefix')}
                S.setdefault(r.get('list', 'paths'), []).append(e)
            if r.get('nofence'):
                continue
            if r['from'].endswith('/'):   # 폴더: 안의 파일마다 막이 (설명 .md 는 그대로)
                for root, _, fs in os.walk(r['from']):
                    for fn in fs:
                        fp = os.path.join(root, fn).replace(os.sep, '/')
                        if fn.lower().endswith('.md'):
                            continue
                        to = r['to'] + fp[len(r['from']):]
                        nm = S['kinds'][r['kind']]['prefix'] + str(eng.where_in(S, r['kind'], to))
                        with open(fp, 'wb') as f:
                            f.write(vault.seal_text(FENCE.format(repo=nm, to=to).encode('utf-8')))
                        changed.append(fp)
                continue
            nm = S['kinds'][r['kind']]['prefix'] + str(eng.where_in(S, r['kind'], r['to']))
            with open(r['from'], 'wb') as f:
                f.write(vault.seal_text(FENCE.format(repo=nm, to=r['to']).encode('utf-8')))
            changed.append(r['from'])
        S['v'] = 2
        vault.write_json(p, S)
        if _white_push('데이터 저장소: 길 켜기', changed):
            for r in todo:
                say(f'길 켬: {r["from"]} → {r["kind"]}/{r["to"]}')
            return
        say(f'그 사이 옮길 파일이 바뀌어서 처음부터 다시 ({attempt + 1})')
    say('길 켜기 실패: 계속 바뀌어서 못 켬 (아무것도 안 바뀜)')


def rules_sync(keys):
    """켜진 길의 나눠 저장 규칙(split · splitFiles)을 ROUTES 그대로 맞춤 (길 · 데이터는 그대로 · 다음 저장부터)"""
    for url, mark in LIVE:
        with urllib.request.urlopen(urllib.request.Request(url, headers={'Cache-Control': 'no-cache'}), timeout=30) as r:
            if mark not in r.read().decode('utf-8', 'replace'):
                raise RuntimeError(f'{url} 아직 옛 버전 → 안 바꿈 (조금 뒤 다시)')
    vault = _setup_vault()
    for attempt in range(4):
        sh('git', 'fetch', '-q', 'origin', 'main')
        sh('git', 'reset', '-q', '--hard', 'FETCH_HEAD')
        p, S = _stores(vault)
        done = []
        for k in keys:
            r = ROUTES.get(k.strip())
            cur = r and next((x for x in (S.get('paths') or []) + (S.get('paths2') or []) if x['from'] == r['from']), None)
            if not cur:
                say(f'{k}: 길 없음')
                continue
            for f in ('split', 'splitFiles'):
                if r.get(f):
                    cur[f] = r[f]
            done.append(k)
        if not done:
            return
        vault.write_json(p, S)
        if _white_push('데이터 저장소: 나눠 저장 규칙', ['data/stores.json']):
            say('규칙 맞춤: ' + ', '.join(done))
            return
    say('규칙 맞추기 실패')


def nai_on():
    """NovelAI 그림 (hasion.love/nai) 길: 옮길 옛 파일이 없는 새 기록이라 목록에만 적음 → white-nai-1 (토끼가 2027-01-02 새 그림 저장소 고름)
    그림 = img/<달>/ (달이 있어서 다음 번호로 넘어갈 때 안 베낌) · 기록 = nai.json + 묶음(chunks)"""
    vault = _setup_vault()
    c, r = api(ADMIN, f'/repos/{OWNER}/white-nai-1')
    if c != 200:
        raise RuntimeError('white-nai-1 이 없어서 길 안 켬')
    want = [{'from': 'data/nai.json', 'kind': 'nai', 'to': 'nai.json', 'split': {'items': 'chunks'}},
            {'from': 'data/images/nai/', 'kind': 'nai', 'to': 'img/'}]
    sh('git', 'fetch', '-q', 'origin', 'main')
    sh('git', 'reset', '-q', '--hard', 'FETCH_HEAD')
    p, S = _stores(vault)
    S['kinds'].setdefault('nai', {'prefix': 'white-nai-', 'cur': 1, 'repos': [{'n': 1, 'from': '0000-00'}]})
    have = {x['from'] for x in (S.get('paths') or []) + (S.get('paths2') or [])}
    add = [x for x in want if x['from'] not in have]
    if not add:
        say('이미 켜져 있음')
        return
    S.setdefault('paths2', []).extend(add)
    vault.write_json(p, S)
    say('길 켬: ' + ' · '.join(f"{x['from']} → {x['to']}" for x in add) if _white_push('데이터 저장소: 그림 길', ['data/stores.json']) else '길 켜기 실패')


def split_on(keys):
    """나눠 저장 켜기: 그 길을 paths2 로 옮기고 split 규칙을 적음 (옛 엔진 화면은 이 길을 안 따라가서 white 막이에 걸림 → 새로고침)
    실제 나누기는 다음 저장 때 (바탕 + 조각) · 그 전엔 한 파일 그대로 읽힘"""
    for url, mark in LIVE:
        with urllib.request.urlopen(urllib.request.Request(url, headers={'Cache-Control': 'no-cache'}), timeout=30) as r:
            if mark not in r.read().decode('utf-8', 'replace'):
                raise RuntimeError(f'{url} 아직 옛 버전 → 안 켬 (조금 뒤 다시)')
        say(f'사이트 확인: {url.split("//")[1]}')
    vault = _setup_vault()
    for attempt in range(4):
        sh('git', 'fetch', '-q', 'origin', 'main')
        sh('git', 'reset', '-q', '--hard', 'FETCH_HEAD')
        p, S = _stores(vault)
        done = []
        for k in keys:
            r, sp = ROUTES.get(k.strip()), SPLITS.get(k.strip())
            cur = r and next((x for x in S.get('paths') or [] if x['from'] == r['from'] and x.get('on') is not False), None)
            if not (r and sp):
                say(f'{k}: 나눌 규칙 없음')
                continue
            if not cur:
                say(f'{k}: 켜진 길이 paths 에 없음 (이미 나눔?)')
                continue
            S['paths'].remove(cur)
            cur['split'] = sp
            S.setdefault('paths2', []).append(cur)
            done.append(k)
        if not done:
            return
        vault.write_json(p, S)
        if _white_push('데이터 저장소: 나눠 저장 켜기', ['data/stores.json']):
            say('나눠 저장 켬: ' + ', '.join(done))
            return
    say('나눠 저장 켜기 실패')


def split_off(keys):
    """되돌리기: 조각을 합쳐 한 파일로 다시 쓰고 split 을 뺀 길을 paths 로 (데이터 저장소 쪽 조각 파일은 남겨 둠)"""
    vault = _setup_vault()
    eng = vault._engine()
    for attempt in range(4):
        sh('git', 'fetch', '-q', 'origin', 'main')
        sh('git', 'reset', '-q', '--hard', 'FETCH_HEAD')
        p, S = _stores(vault)
        done = []
        for k in keys:
            r = ROUTES.get(k.strip())
            cur = r and next((x for x in S.get('paths2') or [] if x['from'] == r['from'] and x.get('split')), None)
            if not cur:
                say(f'{k}: 나눠 저장 중이 아님')
                continue
            name = S['kinds'][cur['kind']]['prefix'] + str(eng.where_in(S, cur['kind'], cur['to']))
            d = os.path.join('/tmp', 'join-' + name)
            if os.path.isdir(d):
                sh('rm', '-rf', d)
            eng.clone(OWNER, name, d)
            q = os.path.join(d, cur['to'])
            whole = vault._read_split(q, cur['split'])
            with open(q, 'wb') as f:
                f.write(vault.seal_text(eng.stringify(whole).encode('utf-8')))
            eng.push(d, '합침')
            S['paths2'].remove(cur)
            cur.pop('split', None)
            S['paths'].append(cur)
            done.append(k)
        if not done:
            return
        vault.write_json(p, S)
        if _white_push('데이터 저장소: 나눠 저장 끄기', ['data/stores.json']):
            say('나눠 저장 끔: ' + ', '.join(done))
            return
    say('나눠 저장 끄기 실패')


def routes_off(keys):
    """되돌리기: 데이터 저장소의 최신 내용을 white 옛 자리로 돌려 적고 길을 끔 (on: false) — 데이터 저장소 파일은 그대로 둠"""
    vault = _setup_vault()
    eng = vault._engine()
    for attempt in range(4):
        sh('git', 'fetch', '-q', 'origin', 'main')
        sh('git', 'reset', '-q', '--hard', 'FETCH_HEAD')
        p, S = _stores(vault)
        changed = ['data/stores.json']
        for k in keys:
            r = ROUTES.get(k.strip())
            cur = r and next((x for x in (S.get('paths') or []) + (S.get('paths2') or []) if x['from'] == r['from'] and x.get('on') is not False), None)
            if not cur:
                say(f'{k}: 켜진 길 없음')
                continue
            name = S['kinds'][cur['kind']]['prefix'] + str(eng.where_in(S, cur['kind'], cur['to']))
            d = os.path.join('/tmp', 'back-' + name)
            if os.path.isdir(d):
                sh('rm', '-rf', d)
            eng.clone(OWNER, name, d)
            if r['from'].endswith('/'):   # 폴더 길: 그 목적의 저장소 전부에서 · 나눈 파일은 합쳐서 · 조각은 건너뜀
                for rp in S['kinds'][cur['kind']]['repos']:
                    nm2 = S['kinds'][cur['kind']]['prefix'] + str(rp['n'])
                    d2 = os.path.join('/tmp', 'back-' + nm2)
                    if not os.path.isdir(d2):
                        eng.clone(OWNER, nm2, d2)
                    src = os.path.join(d2, cur['to'])
                    files = []
                    for root, dirs, fs in os.walk(src):
                        dirs[:] = [x for x in dirs if x != '.git']
                        files += [os.path.relpath(os.path.join(root, fn), src).replace(os.sep, '/') for fn in fs]
                    skip = set()
                    for rel in files:
                        sp = eng.split_for(cur, rel)
                        if sp and rel.endswith('.json'):
                            try:
                                if '_split' in vault._read_file_json(os.path.join(src, rel)):
                                    skip.add(rel[:-5] + '/')
                            except Exception:
                                pass
                    for rel in files:
                        if rel.lower() == 'readme.md' and not cur['to'] or any(rel.startswith(x) for x in skip):
                            continue
                        dst = os.path.join(r['from'], rel)
                        os.makedirs(os.path.dirname(dst), exist_ok=True)
                        sp = eng.split_for(cur, rel)
                        if sp and rel[:-5] + '/' in skip:
                            whole = vault._read_split(os.path.join(src, rel), sp)
                            with open(dst, 'wb') as f:
                                f.write(vault.seal_text(eng.stringify(whole).encode('utf-8')))
                        else:
                            shutil.copyfile(os.path.join(src, rel), dst)
                        changed.append(dst)
            else:
                obj = json.loads(vault.open_bytes(open(os.path.join(d, cur['to']), 'rb').read()).decode('utf-8'))
                vault.write_json(r['from'], obj)
            cur['on'] = False
            changed.append(r['from'])
            say(f'되돌림: {name}/{cur["to"]} → {r["from"]}')
        if len(changed) == 1:
            return
        vault.write_json(p, S)
        if _white_push('데이터 저장소: 길 끄기 (되돌리기)', changed):
            say('길 끔')
            return
    say('되돌리기 실패')


TAG = 'white-full-2026-12-20'


def backup(TAG=TAG, LABEL='2026-12-20'):
    """white 전체 기록(모든 브랜치 · 태그)을 git bundle 파일 하나로 만들어 white-archive 의 릴리스에 올림
    (토큰에 workflow 권한이 없어 브랜치째 올리기는 막혀서 · 되살리기: git clone white.bundle)"""
    c, r = api(ADMIN, f'/repos/{OWNER}/{ARCHIVE}/releases/tags/{TAG}')
    if c == 200 and any(a.get('name') == 'white.bundle' and a.get('state') == 'uploaded' for a in r.get('assets', [])):
        a = next(a for a in r['assets'] if a.get('name') == 'white.bundle')
        say(f'이미 있음: 릴리스 {TAG} · white.bundle {a.get("size", 0) / 1048576:.0f}MB')
        return
    p = run('git', 'clone', '-q', '--mirror', f'https://x-access-token:{GH}@github.com/{SRC}.git', 'src.git')
    if p.returncode:
        say('white 받기 실패')
        return
    p = run('git', 'bundle', 'create', '../white.bundle', '--branches', '--tags', cwd='src.git')
    if p.returncode or run('git', 'bundle', 'verify', '../white.bundle', cwd='src.git').returncode:
        say('bundle 만들기 실패')
        return
    nb = len(run('git', 'for-each-ref', 'refs/heads', cwd='src.git').stdout.strip().split('\n'))
    nt = len([x for x in run('git', 'tag', cwd='src.git').stdout.split() if x])
    main_sha = run('git', 'rev-parse', 'main', cwd='src.git').stdout.strip()
    size = os.path.getsize('white.bundle')
    # 릴리스에는 커밋이 하나 있어야 해서 README 하나 넣음
    c, _ = api(ADMIN, f'/repos/{OWNER}/{ARCHIVE}/contents/README.md')
    if c != 200:
        import base64
        txt = ('# white-archive\n\n토끼굴(white) 전체 기록 백업 (2026-12-20, 저장소 정리 전).\n'
               '릴리스 ' + TAG + ' 의 white.bundle 하나에 모든 브랜치와 기록이 들어 있음.\n'
               '되살리기: `git clone white.bundle white`\n')
        api(ADMIN, f'/repos/{OWNER}/{ARCHIVE}/contents/README.md', 'PUT',
            {'message': 'README', 'content': base64.b64encode(txt.encode()).decode()})
    cr, rel = api(ADMIN, f'/repos/{OWNER}/{ARCHIVE}/releases/tags/{TAG}')
    if cr != 200:
        cr, rel = api(ADMIN, f'/repos/{OWNER}/{ARCHIVE}/releases', 'POST',
                      {'tag_name': TAG, 'name': f'white 전체 기록 ({LABEL})', 'body': f'main {main_sha[:7]} · 브랜치 {nb}개 · 태그 {nt}개'})
    if cr not in (200, 201):
        say(f'릴리스 못 만듦 ({cr} {rel.get("message", "")})')
        return
    up = rel['upload_url'].split('{')[0] + '?name=white.bundle'
    p = subprocess.run(['curl', '-sS', '-f', '-X', 'POST', '-H', 'Authorization: Bearer ' + ADMIN,
                        '-H', 'Content-Type: application/octet-stream', '--upload-file', 'white.bundle', up],
                       capture_output=True, text=True)
    if p.returncode:
        say('올리기 실패: ' + (p.stderr or '').replace(ADMIN, '***')[-200:])
        return
    got = json.loads(p.stdout or '{}').get('size')
    say(f'올림: 릴리스 {TAG} · white.bundle {size / 1048576:.0f}MB (받은 크기 {"같음" if got == size else "다름"}) · 브랜치 {nb}개 · 태그 {nt}개 · main {main_sha[:7]}')


SELFTEST = r"""
import json, os, sys, subprocess, time
sys.path.insert(0, '.github/scripts')
import vault
S = {'v': 1, 'owner': 'usagiarchiving',
     'kinds': {'hasion': {'prefix': 'white-hasion-', 'cur': 1, 'repos': [{'n': 1, 'from': '0000-00'}]}},
     'paths': [{'from': 'data/_selftest.json', 'kind': 'hasion', 'to': '_selftest.json'}]}
vault._S[0] = {}
vault.write_json('data/stores.json', S)
vault._S[0] = None
p = 'data/_selftest.json'
want = {'at': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()), 'rows': [{'id': 1, 'n': 'a'}, {'id': 2, 'n': 'b'}]}
try:
    vault.read_json(p); print('옛 자리 없음: 아님 (이상함)')
except FileNotFoundError:
    print('옛 자리 · 데이터 저장소 둘 다 없음: 맞음')
vault.write_json(p, want)
print('올림 코드 (10 = 올림):', vault.cmd_data_push('저장소 점검'))
subprocess.run(['git', 'clone', '-q', '--depth', '1', 'https://x-access-token:%s@github.com/usagiarchiving/white-hasion-1.git' % os.environ['DATA_TOKEN'], '/tmp/chk'], check=True)
raw = open('/tmp/chk/_selftest.json', 'rb').read()
print('새로 받은 파일 잠김:', vault.is_sealed(raw[:8]))
got = json.loads(vault.open_bytes(raw).decode('utf-8'))
print('풀면 같음:', got == want)
print('한 줄에 한 기록:', '\n{"id":1,"n":"a"}' in vault.open_bytes(raw).decode('utf-8'))
os.remove('_data/white-hasion-1/_selftest.json')
print('지우고 올림 코드:', vault.cmd_data_push('저장소 점검 끝'))
"""


def selftest():
    """데이터 저장소에 진짜로 한 번 쓰고 · 다시 받아 확인하고 · 지움 (white 는 안 건드림 · 임시 폴더에서)"""
    import shutil
    import tempfile
    d = tempfile.mkdtemp()
    shutil.copytree('.github/scripts', os.path.join(d, '.github', 'scripts'))
    os.makedirs(os.path.join(d, 'data'))
    p = subprocess.run([sys.executable, '-c', SELFTEST], cwd=d, capture_output=True, text=True,
                       env=dict(os.environ, STORE_CODE_DIR=d))
    for line in (p.stdout or '').splitlines():
        say(line)
    if p.returncode:
        say('점검 실패: ' + hide(p.stderr or '')[-400:])


def runs():
    """봇 워크플로 최근 실행 결과 (바뀐 뒤에도 잘 도는지)"""
    for wf in ['letter.yml', 'calendar.yml', 'insta.yml', 'x.yml', 'reply.yml']:
        c, r = api(GH, f'/repos/{SRC}/actions/workflows/{wf}/runs?per_page=6')
        if c != 200:
            say(f'{wf}: 못 읽음 ({c})')
            continue
        rows = [f"{x.get('created_at', '')[11:16]} {x.get('event', '')} {x.get('conclusion') or x.get('status')} {x.get('head_sha', '')[:7]}" for x in r.get('workflow_runs', [])]
        say(f'{wf}: ' + ' | '.join(rows))


def check():
    """켠 길 상태: 데이터 저장소 파일 (잠김 · 크기 · 기록 수) · white 옛 파일 막이 · 저장소 크기"""
    vault = _setup_vault()
    eng = vault._engine()
    p, S = _stores(vault)
    allp = (S.get('paths') or []) + (S.get('paths2') or [])
    for x in allp:
        say(f"길: {x['from']} → {x['kind']}/{x['to']} ({'꺼짐' if x.get('on') is False else '켜짐'}{' · 나눠 저장' if x.get('split') else ''})")
    names = sorted({S['kinds'][x['kind']]['prefix'] + str(eng.where_in(S, x['kind'], x['to'])) for x in allp})
    for name in names:
        d = os.path.join('/tmp', 'chk-' + name)
        if os.path.isdir(d):
            sh('rm', '-rf', d)
        sh('git', 'clone', '-q', f'https://x-access-token:{DATA}@github.com/{OWNER}/{name}.git', d)
        n = sh('git', 'rev-list', '--count', 'HEAD', cwd=d).strip()
        c, r = api(DATA, f'/repos/{OWNER}/{name}')
        say(f"{name}: 커밋 {n}개 · 크기 {(r.get('size') or 0) / 1024:.1f}MB (GitHub 집계)")
        for f in sorted(os.listdir(d)):
            if f.startswith('.') or os.path.isdir(os.path.join(d, f)):
                continue
            raw = open(os.path.join(d, f), 'rb').read()
            info = f'{len(raw) / 1048576:.2f}MB · ' + ('잠김' if vault.is_sealed(raw[:8]) else '안 잠김')
            if f.endswith('.json') and vault.is_sealed(raw[:8]):
                try:
                    o = json.loads(vault.open_bytes(raw).decode('utf-8'))
                    info += ' · ' + (', '.join(f'{k} {len(v)}' for k, v in o.items() if isinstance(v, (list, dict)))[:200] if isinstance(o, dict) else f'{len(o)}줄')
                    if isinstance(o, dict) and 'sizes' in REQ[0]:   # 칸별 크기 (내용은 안 남김) — 나누기 설계용
                        for k, v in sorted(o.items(), key=lambda kv: -len(json.dumps(kv[1], ensure_ascii=False))):
                            b = len(json.dumps(v, ensure_ascii=False).encode('utf-8'))
                            sub = ''
                            if isinstance(v, dict):
                                sub = ' · ' + ', '.join((kk if re.fullmatch(r'[A-Za-z_][A-Za-z0-9_]{0,20}|\d{4}-\d{2}(-\d{2})?', kk) else '(이름)') + f' {len(json.dumps(vv, ensure_ascii=False).encode()) // 1024}KB' + (f'({len(vv)})' if isinstance(vv, (list, dict)) else '') for kk, vv in sorted(v.items(), key=lambda x: -len(json.dumps(x[1], ensure_ascii=False)))[:6])
                            elif isinstance(v, list) and v and isinstance(v[0], dict):
                                by = {}
                                for x in v:
                                    m = next((str(x.get(f))[:7] for f in ('at', 'date', 'day') if re.match(r'\d{4}-\d{2}', str(x.get(f) or ''))), '?')   # 날짜 모양만 (내용 글자는 절대 안 남김)
                                    by[m] = by.get(m, 0) + 1
                                sub = ' · 달별 ' + ', '.join(f'{m} {n}' for m, n in sorted(by.items())[-6:])
                            say(f'    {k}: {b // 1024}KB{sub}')
                except Exception as e:
                    info += f' · 못 읽음 ({type(e).__name__})'
            say(f'  {f}: {info}')
    for x in allp:
        if x.get('on') is False or not os.path.isfile(x['from']):
            if x.get('on') is not False and os.path.isdir(x['from']):
                n = sum(len(fs) for _, _, fs in os.walk(x['from']))
                say(f"white {x['from']}: 파일 {n}개 (설명 .md 빼고 막이)")
            continue
        raw = open(x['from'], 'rb').read()
        try:
            json.loads(vault.open_bytes(raw).decode('utf-8'))
            say(f"white {x['from']}: 아직 데이터 (막이 아님)")
        except ValueError:
            say(f"white {x['from']}: 막이 ({len(raw)}바이트)")


def verify_backup(tag):
    """백업이 진짜 되살아나는지: 릴리스의 white.bundle 을 받아서 clone → 지금 white 와 브랜치 · main · 커밋 수 비교"""
    c, r = api(ADMIN, f'/repos/{OWNER}/{ARCHIVE}/releases/tags/{tag}')
    a = c == 200 and next((x for x in r.get('assets', []) if x.get('name') == 'white.bundle'), None)
    if not a:
        say(f'{tag}: 릴리스 · white.bundle 없음')
        return False
    d = '/tmp/vb-' + tag
    sh('rm', '-rf', d)
    os.makedirs(d)
    p = subprocess.run(['curl', '-sS', '-f', '-L', '-H', 'Authorization: Bearer ' + ADMIN, '-H', 'Accept: application/octet-stream',
                        '-o', d + '/white.bundle', f'https://api.github.com/repos/{OWNER}/{ARCHIVE}/releases/assets/{a["id"]}'], capture_output=True, text=True)
    if p.returncode:
        say(f'{tag}: 받기 실패 ' + hide(p.stderr or '')[-200:])
        return False
    if run('git', 'clone', '-q', '--mirror', 'white.bundle', 'r.git', cwd=d).returncode:
        say(f'{tag}: clone 실패')
        return False
    heads = run('git', 'for-each-ref', '--format=%(refname:short) %(objectname)', 'refs/heads', cwd=d + '/r.git').stdout.split('\n')
    heads = dict(x.split(' ', 1) for x in heads if ' ' in x)
    n = run('git', 'rev-list', '--count', '--all', cwd=d + '/r.git').stdout.strip()
    nm = run('git', 'rev-list', '--count', 'main', cwd=d + '/r.git').stdout.strip()
    fsck = run('git', 'fsck', '--connectivity-only', '--no-dangling', cwd=d + '/r.git').returncode == 0   # 모든 기록이 빠짐없이 이어져 있는지
    live = {}
    for line in run('git', 'ls-remote', '--heads', f'https://x-access-token:{GH}@github.com/{SRC}.git').stdout.split('\n'):
        if '\t' in line:
            sha, ref = line.split('\t')
            live[ref.replace('refs/heads/', '')] = sha
    same = [b for b in live if heads.get(b) == live[b]]
    newer = [b for b in live if b in heads and heads[b] != live[b]]
    say(f'{tag}: {a["size"] / 1048576:.0f}MB · 되살림 됨 · 연결 검사 {"통과" if fsck else "실패"} · 브랜치 {len(heads)}개 · 커밋 {n}개 (main {nm}개)')
    say(f'  지금 white 와 같은 브랜치 {len(same)}/{len(live)}' + (f' · 그 뒤로 바뀐 것: {", ".join(newer)}' if newer else '') + f' · main {heads.get("main", "")[:7]}')
    sh('rm', '-rf', d)
    return fsck


def delete_branches(tag):
    """main 말고 브랜치 지우기 (토끼가 2026-12-20 옛 기록 정리 고름) — 백업 tag 를 되살려서 같은 커밋으로 들어 있는 브랜치만"""
    c, r = api(ADMIN, f'/repos/{OWNER}/{ARCHIVE}/releases/tags/{tag}')
    a = c == 200 and next((x for x in r.get('assets', []) if x.get('name') == 'white.bundle'), None)
    if not a:
        say(f'{tag} 백업이 없어서 안 지움')
        return
    d = '/tmp/db-' + tag
    sh('rm', '-rf', d)
    os.makedirs(d)
    subprocess.run(['curl', '-sS', '-f', '-L', '-H', 'Authorization: Bearer ' + ADMIN, '-H', 'Accept: application/octet-stream',
                    '-o', d + '/white.bundle', f'https://api.github.com/repos/{OWNER}/{ARCHIVE}/releases/assets/{a["id"]}'], check=True)
    sh('git', 'clone', '-q', '--mirror', 'white.bundle', 'r.git', cwd=d)
    if run('git', 'fsck', '--connectivity-only', '--no-dangling', cwd=d + '/r.git').returncode:
        say('백업 연결 검사 실패 → 안 지움')
        return
    have = dict(x.split(' ', 1) for x in run('git', 'for-each-ref', '--format=%(refname:short) %(objectname)', 'refs/heads', cwd=d + '/r.git').stdout.split('\n') if ' ' in x)
    gone, keep = [], []
    for line in run('git', 'ls-remote', '--heads', f'https://x-access-token:{GH}@github.com/{SRC}.git').stdout.split('\n'):
        if '\t' not in line:
            continue
        sha, ref = line.split('\t')
        b = ref.replace('refs/heads/', '')
        if b == 'main':
            continue
        if have.get(b) != sha:
            keep.append(b)
            continue
        c2, _ = api(ADMIN, f'/repos/{SRC}/git/refs/heads/{b}', 'DELETE')
        (gone if c2 == 204 else keep).append(b)
    say(f'브랜치 지움 {len(gone)}개' + (f' · 못 지움/백업과 다름 {len(keep)}개: {", ".join(keep)}' if keep else ''))
    sh('rm', '-rf', d)


def presplit(key, only):
    """나눠 저장 규칙이 있는 파일을 지금 미리 조각으로 (다음 저장 때 통째로 한 번 더 쌓이지 않게)
    only: 파일 이름에 들어 있어야 하는 글자 (예: 2026-12 · .json 이면 방 정보) · 합쳐 읽어서 원래와 같을 때만 올림"""
    vault = _setup_vault()
    eng = vault._engine()
    p, S = _stores(vault)
    r = ROUTES.get(key)
    cur = r and next((x for x in (S.get('paths') or []) + (S.get('paths2') or []) if x['from'] == r['from'] and x.get('on') is not False), None)
    if not cur:
        say(f'{key}: 켜진 길 없음')
        return
    for attempt in range(3):
        names = sorted({S['kinds'][cur['kind']]['prefix'] + str(n['n']) for n in S['kinds'][cur['kind']]['repos']})
        ok_all = True
        for name in names:
            d = os.path.join('/tmp', 'ps-' + name)
            sh('rm', '-rf', d)
            eng.clone(OWNER, name, d)
            src = os.path.join(d, cur['to'])
            done = []
            for root, dirs, fs in os.walk(src):
                dirs[:] = [x for x in dirs if x != '.git']
                for fn in fs:
                    rel = os.path.relpath(os.path.join(root, fn), src).replace(os.sep, '/')
                    sp = eng.split_for(cur, rel)
                    if not sp or not any(o in rel for o in only):
                        continue
                    q = os.path.join(src, rel)
                    whole = vault._read_file_json(q)
                    if isinstance(whole, dict) and whole.get('_split'):
                        say(f'  {rel}: 이미 조각')
                        continue
                    base, parts = eng.split_doc(whole, sp)
                    for nm, v in parts.items():
                        k, n = nm.split('/', 1)
                        vault._write_if_changed(eng.part_file(q, k, n), eng.stringify(v))
                    vault._write_if_changed(q, eng.stringify(base))
                    back = vault._read_split(q, sp)
                    if back != whole:
                        raise RuntimeError(f'{rel}: 합쳐 읽은 게 원래와 다름 → 안 올림')
                    cnt = {k: len(v) for k, v in whole.items() if isinstance(v, (list, dict)) and k in sp}
                    size = sum(os.path.getsize(os.path.join(rr, f)) for rr, _, ff in os.walk(q[:-5]) for f in ff)
                    done.append(f'{rel} {os.path.getsize(q) // 1024}KB + 조각 {len(parts)}개 {size / 1048576:.1f}MB · ' + ', '.join(f'{k} {n}' for k, n in cnt.items()) + ' 같음')
            if done:
                if not eng.push(d, '미리 나눔'):
                    ok_all = False
                    break
                for x in done:
                    say('  ' + x)
                say(f'{name}: 올림')
        if ok_all:
            return
        say('그 사이 저장이 있어서 다시')
    say('미리 나누기 실패')


def main():
    say('== 토큰')
    admin_login = who('STORE_ADMIN', ADMIN)
    who('DATA_TOKEN', DATA)

    say('== 저장소')
    if admin_login:
        for name, private in [(ARCHIVE, True)] + [(n, False) for n in DATA_REPOS]:
            c, r = api(ADMIN, f'/repos/{OWNER}/{name}')
            if c == 200:
                say(f'{name}: 이미 있음 ({r.get("visibility")})')
                continue
            path = '/user/repos' if admin_login.lower() == OWNER.lower() else f'/orgs/{OWNER}/repos'
            body = {'name': name, 'private': private, 'auto_init': not private,
                    'description': '토끼굴 전체 기록 백업 (2026-12-20)' if private else '잠긴 데이터 저장소'}
            c, r = api(ADMIN, path, 'POST', body)
            say(f'{name}: ' + ('만듦' if c == 201 else f'못 만듦 ({c} {r.get("message", "")})'))

    say('== 백업 (white → white-archive)')
    if admin_login and GH:
        backup()

    req = open('.github/store-setup/request.txt', encoding='utf-8').read() if os.path.exists('.github/store-setup/request.txt') else ''
    REQ[0] = req
    if admin_login and 'delete-caveduck' in req:
        say('== 빈 caveduck 저장소 지우기 (토끼가 2026-12-20 삭제 고름)')
        delete_empty('caveduck')

    if 'runs' in req and GH:
        say('== 봇 최근 실행 (UTC)')
        runs()

    if 'selftest' in req and DATA:
        say('== 데이터 저장소 점검 (봇 쓰기 · 읽기 · 잠금)')
        selftest()

    m = re.search(r'backup:(\S+)', req)
    if m and admin_login and GH:
        say('== 새 백업 ' + m.group(1))
        backup(m.group(1), m.group(1).replace('white-full-', ''))
    for tag in re.findall(r'verify:(\S+)', req):
        if ADMIN and GH:
            say('== 백업 되살려 보기 ' + tag)
            verify_backup(tag)

    m = re.search(r'delete-branches:(\S+)', req)
    if m and ADMIN and GH:
        say('== 브랜치 지우기 (main 빼고 · 백업 ' + m.group(1) + ' 에 있는 것만)')
        delete_branches(m.group(1))

    m = re.search(r'presplit:(\w+):(\S+)', req)
    if m:
        say('== 미리 조각으로 ' + m.group(1))
        try:
            presplit(m.group(1), m.group(2).split(','))
        except Exception as e:
            say('멈춤: ' + hide(str(e)))

    if 'routes-on:' in req:
        say('== 길 켜기 (옮겨 적기 → data/stores.json → 옛 파일 막이)')
        try:
            routes_on(req.split('routes-on:', 1)[1].split()[0].split(','))
        except Exception as e:
            say('길 켜기 멈춤: ' + str(e))

    for mode, fn in (('split-on:', split_on), ('split-off:', split_off), ('rules:', rules_sync)):
        if mode in req:
            say('== ' + ('나눠 저장 켜기' if fn is split_on else '나눠 저장 끄기 (되돌리기)'))
            try:
                fn(req.split(mode, 1)[1].split()[0].split(','))
            except Exception as e:
                say('멈춤: ' + hide(str(e)))

    if 'nai-on' in req:
        say('== 그림 저장소 길 (white-nai-1)')
        try:
            nai_on()
        except Exception as e:
            say('멈춤: ' + hide(str(e)))

    if 'routes-off:' in req:
        say('== 길 끄기 (되돌리기)')
        try:
            routes_off(req.split('routes-off:', 1)[1].split()[0].split(','))
        except Exception as e:
            say('되돌리기 멈춤: ' + str(e))

    if 'check' in req and DATA:
        say('== 길 상태')
        try:
            check()
        except Exception as e:
            say('상태 보기 멈춤: ' + str(e))

    say('== DATA_TOKEN 쓰기 권한')
    if DATA:
        for name in DATA_REPOS:
            c, r = api(DATA, f'/repos/{OWNER}/{name}')
            if c != 200:
                say(f'{name}: 못 봄 ({c})')
            else:
                say(f'{name}: ' + ('쓰기 됨' if (r.get('permissions') or {}).get('push') else '읽기만 됨'))
    os.makedirs('.github/store-setup', exist_ok=True)
    with open('.github/store-setup/result.txt', 'w', encoding='utf-8') as f:
        f.write('\n'.join(OUT) + '\n')


if __name__ == '__main__':
    main()
