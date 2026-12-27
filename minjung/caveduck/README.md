# 케덕 백업 형식

케이브덕 대화방에서 북마클릿(`category/caveduck/grab.js`)으로 보낸 대화. 화면: 메뉴 **케덕 백업** (`#caveduck`).


갠홈 시온 기억: 사이트 저장소 `minjung/letters.json` 의 `cave_mem` → letter.py `memory()`
- `type: "ltm"` 케덕 대화 메모리 [시간] 줄 · 드래그로 고른 부분 `{ room, char, key: "2026-12-16 23:15" | "#관계" | "sel:..", d, title, text }` — 늘 붙음
- `type: "turns"` 고른 턴 · 에피소드 `{ room, key: "t:.." | "ep:<id>", d, d2, days: [상태창 날짜들 · 없으면 예전 것 = 채팅한 날 d~d2], title, memo, kw: [떠올릴 단어], n, ids }` — 제목 한 줄만 늘 붙고,
  최근 대화 12줄에 `kw`·그 날짜가 나오면 원문을 읽음 (많이 맞는 것부터 2개 · 이름과 흔한 말은 안 셈 · `kv: 2` 없는 예전 것은 단어 넷 이상이면 둘 나와야). 원문은 `minjung/caveduck/mem.json` `{ "items": { "<방UUID>|<key>": { "text", "at" } } }`
전부 잠금 대상(암호화). 글(내 말 · 답 · 상태창 값)은 케덕 원본 그대로 — 고친 건 `edit` 에 따로.

`minjung/caveduck/index.json` — 방 목록 · 상태창 모양
```json
{ "rooms": { "<방UUID>": { "char": "하시온", "url": "...", "count": 120, "first": "2026-12-01", "last": "2026-12-17", "at": "ISO" } },
  "skins": [ { "id": "sk..", "name": "Petalglass", "kind": "html|jsx", "code": "...", "map": { "prop": "상태창 칸 | =글자" } } ],
  "caveOff": true }
```
- `skins`: 턴의 상태창 값에 그 모양이 쓰는 칸이 다 있으면 자동으로 그 모양 (나중에 넣은 것 먼저 → 케덕 원본) · 없으면 기본 목록
- `caveOff`: 케덕 원본 모양을 지움 · `skins` 에 `id: "cave"` 가 있으면 고친 케덕 원본

`minjung/caveduck/<방UUID>.json` — 방 정보
```json
{ "uuid": "...", "char": "하시온", "user": "민정", "url": "...", "updated_at": "ISO",
  "widget": { "template": "케덕 상태창 틀 HTML", "labels": {} },
  "months": { "2026-12": { "count": 80, "first": "2026-12-01", "last": "2026-12-17" } },
  "hearts": { "<턴id>": { "k": "정렬 키", "d": "이야기 날짜", "x": "앞부분 70자" } },
  "eps": [ { "id": "..", "title": "에피소드 이름", "from": "<턴id>", "to": "<턴id>", "k1": "", "k2": "", "d1": "", "d2": "", "n": 12, "memo": "시온 기억용 메모", "at": "ISO" } ] }
```
- `eps`: 턴 범위에 붙인 이름표 (글은 안 건드림) · 시온 기억에 넣으면 `cave_mem` key `ep:<id>` (memo → 없으면 그 날짜들 케덕 메모리 칸)
(예전 형식은 여기 `turns` 가 통째로 — 다음 백업 때 달별로 옮겨짐)

`minjung/caveduck/<방UUID>/<YYYY-MM>.json` — 그 달 턴들 (케덕에 저장된 실제 시각 기준 달 · 오래된 순 · `id`로 중복 합침)
```json
{ "turns": [ { "id": 123, "at": "케덕 시각", "got": "받은 시각", "data": { "query": {"ko": ""}, "answer": {"ko": ""}, "player_widget_template_value": {}, "...": "케덕 원본" },
               "edit": { "q": "고친 내 말", "a": "고친 답", "at": "" }, "prev": [ { "data": {}, "got": "" } ] } ] }
```
- 덜어 내는 것(글 아님 · 매 턴 반복): 요청 id, 글자 수 기록, 상태창 틀, 빈 `media`
- `inline_long_term_memory`(케덕 대화 메모리 요약) · `environment_state.characters[].memories`(인물 기억)는 앞 턴과 바뀔 때만 남김 (그 달 첫 턴에는 항상)
- 화면 날짜는 상태창 `날짜`(이야기 속) 기준 · 없으면 본문 🗓 줄(예전 이모지 상태창) · 없으면 앞 턴 날짜
- `prev`: 케덕에서 고치거나 다시 뽑아서 바뀐 턴의 예전 원본 (최근 3개)
- `edit.q/a` 글 기호 (에디터 일괄 입력과 같게 · 드림홈에 글로 넘김): 줄 `*나레이션*` · `민트: "대사"` · `핑크: …` · `모브: …` · `# 제목` · `* 목록`
  / 글자 `**굵게**` `<i>기울임</i>` `++밑줄++` `~~취소~~` `==형광==` `<span style="color:…;background-color:…">`
- 방 파일 `eps[].auto` AI로 묶은 것 (letter.py caveep · 다시 묶으면 바뀜) · `kind: "info"` OOC 정보 · `ep_ai_at` 마지막으로 묶은 때
- 턴 `up`: 케덕 쪽 고친 때 (`updated_at`). 다시 받을 때 더 옛날 것이면 안 덮고, 내가 고친 뒤(`edit.at`)에 케덕이 바뀐 경우만 케덕 것으로 바뀜 (내 수정은 `prev`에 남김)
- 방 파일 `months[달].sm` · 색인 `rooms[방].sm`: 이야기 날짜 달별 턴 수 (첫 화면 달 카드 · 누르면 그 달만) · 방 파일 `ltmEdit`/`ltmHide`: 케덕 메모리 칸 고침 · 숨김
- 색인 `hl[]` 형광펜 `{id, room, char, tid, part, a, text, vis, c: "m"|"p", d, at}` (글은 안 바뀜 · 보이는 표시만)
- `clips.json` 모은 글 상자 `items[] {id, room, char, tid, part, d, text, want: "mem"|"ex", kind, tag, me, at}` · `cls_at`
  — letter.py caveclip 이 kind(기억/대사 예시)·tag 만 정함 (me:1 은 내가 바꾼 것 · AI가 안 건드림). 시온 기억에 원문 그대로 붙음
- 시온 기억 넣을 때 겹침 정리: 이미 더 큰 기억 안에 있는 글 · 턴이면 안 넣고, 새 것 안에 들어가는 예전 것들은 빼고 새 것 하나로 (되돌리기 가능) · 기억 상자 글이 케덕 메모리에 이미 있으면 시온한테 한 번만
- 방 파일 `ltmAcc {"YYYY-MM-DD HH:MM": {d, ep, text, at}}`: 케덕 메모리 모든 버전 모음 (케덕이 나중에 줄이거나 다시 써도 예전 조각 남김 · 같은 날짜·시간은 더 나중 것) · 메모리의 `[EP] 이름` 줄 → 에피소드 칸에 자동 (AI 안 씀)
- 나누기 · 달 카드 · 기억 넣기 날짜 = **실제로 채팅한 날** (턴 `at` · 한국 시간 · 달 파일과 같음) · 이야기 날짜(상태창 → 장면 → environment_state.time → 🗓)는 케덕 메모리 줄 맞추기에만 · 턴 `edit.d`(예전에 고친 이야기 날짜)도 그때만
- 북마크 1 = 최근 턴 (10 · 20 · 50 · 100 · 더보기) / 북마크 2 = 대화 전부 (`window.__cvdMode='all'`) / 북마크 3 = 새 턴만 (`'new'` · 케이브덕 쪽 localStorage `cvd_sent_sigs` 에 보낸 글 지문 · 5턴 연속 보낸 적 있는 글이면 그 위는 안 읽음 · 기기마다 따로) · 많으면 1500턴 안팎씩 나눠 커밋하고 마지막에 방 파일 · 색인
- 색인 `view`: 보기 설정 (fs 글자 px · lh 행간 · ls 자간 em · gn 나레↔나레 · gd 대사↔대사 · g2 나레↔대사 · gp 문단 사이(원문 빈 줄) em · nc 나레이션 색 · ni 기울임 · ds 대사 bold/plain/color/b1/b2 · ff sans/serif · ta left/justify · pre 프사 벌 base/daily · ch {m,p: name·nc 소설 색·bt·bb 말풍선 글자/배경} · av {base,daily: {m,p: 사진}} · imgs 올린 사진 경로들) · 이 기기 localStorage `cvd_view`
- 메시지 보기: [이름: 내용]·[이름] 내용·✉️·[14:30] 내용·(14:30) 내용 → 아이메시지 모양 (민정 = 오른쪽 · 내 말 안은 다 오른쪽 · 시간 없으면 턴 시간) · [내용] · 시간만 혼자 있는 줄은 그대로 · 색인 view.imc = 내 메시지 색
- 색인 `viewSets [{id, name, v, at}]`: 저장한 보기 설정 (v = 그때 view · 올린 사진 목록은 빼고) · 불러오기 · 덮어쓰기 · 이름 · 지우기
- 줄 종류 '메시지' (꾸미기 · 키보드 툴바): 그 줄을 `[이름: 내용]` 으로 (내 말 = 핑크 이름 · 답 = 민트 이름) · 다시 누르면 풀림
- `img/<id>.jpg`: 보기 설정에서 올린 프사 (1:1 로 잘라 480px · 잠금)
- 저장할 때 글이 똑같은 턴(q+a 20자 이상 같음)은 오래된 것 하나만 · ✎ → 중복 턴 정리 (고친 턴 · 하트 턴은 남김)
- 색인 `alias {갈래 방 uuid: 합칠 방 uuid}`: 케덕에서 분기 판 방 → 처음 받을 때 기존 방에 합칠지 물어봄
