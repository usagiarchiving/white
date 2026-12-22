# Muse ↔ hasion.love 봇 다리

Muse(AI 비서)가 hasion.love 기록을 읽고 고치는 통로. VAULT_KEY 는 GitHub Secret 에만 있고 Muse 는 모름.

- 코드: `.github/workflows/muse-bridge.yml` · `.github/scripts/muse_bridge.py` · 암호 `.github/scripts/muse_crypto.py`
- 키: 봇 공개키 `.muse/bot.pub.pem` (비밀키 = white Secret `MUSE_BRIDGE_KEY`) · Muse 공개키 `.muse/muse.pub.pem` (비밀키 = Muse 워크스페이스에만)
- Muse 쪽 참고 도우미: `.muse/client.py` (만들기 · 결과 열기)
- 시험: `python .github/tests/test_muse_bridge.py` (가짜 저장소 · 시험 키만 씀)

## 버전 (`.muse/VERSION` · 결과마다 `"ver"` · `bridge.ping` 에도)

결과의 `ver` 가 Muse 가 아는 숫자보다 크면 이 표만 다시 읽으면 돼.

| ver | 날짜 | 바뀐 것 |
| --- | --- | --- |
| 9 | 2026-12-21 | 섭취 예정 Planned: `planned.list` · `planned.add` {type, name, memo} · `planned.edit` {id, set} · `planned.delete` {id} · `planned.done` {id, at}. 예: `{"op":"planned.add","type":"cook","name":"김치찌개"}` → `{"op":"planned.done","id":"<id>","at":"2026-12-21T19:30"}`. 자세한 건 아래 '섭취 예정 Planned' |
| 8 | 2026-12-21 | `receipt.get` 에 `note` (그날 하시온 한마디 글만, 없으면 빈 글) · `left` (그날 남은 할 일 개수, 다이어리 영수증 Left 와 같은 규칙) 추가. 다른 시온 내용은 그대로 안 보임 |
| 7 | 2026-12-21 | `cart.complete` (`id` · `done` 기본 true, false 면 완료 취소) · `cart.edit` `set` 에 `done` 허용. 완료하면 `done_at` 찍힘, 취소하면 지워짐 |
| 6 | 2026-12-21 | 추가 · 고치기 · 지우기: 목표 · 버킷 · 디데이 · 이달의 한 줄 · 날짜 칸 글 · Library · Beauty · 옷 글 · 퀘스트 체크 · 마이홈 카드 · 휴지통 되살리기 · 완전 삭제(두 단계) |
| 5 | 2026-12-21 | 읽기만: `diary.board` · `me.get` · `library.list` · `myhome.log` · `trash.list` · `trash.get` · `receipt.get` (시온이랑 있는 건 빼고) |
| 4 | 2026-12-21 | `diary.edit/delete` · `condition.edit/delete` · `cart.edit` · `day.get` 항목마다 `id` · 결과에 `ver` · Muse 기록은 시온을 깨우지 않음 (시온은 다음에 하루 기록으로 읽음) |
| 3 | 2026-12-20 | `changedSince` · `cursor` (할 일 · 장바구니 · 현관 메모) |
| 2 | 2026-12-20 | `entrance.edit` · `entrance.delete` |
| 1 | 2026-12-20 | 처음 |

## 흐름

1. Muse 가 명령 JSON 을 만들어 **봇 공개키 + Muse 비밀키**로 잠근 봉투를 만든다.
2. 보내기 (둘 중 하나)
   - 파일: `.muse/in/<아무 이름>.json` 으로 white main 에 올림 (GitHub API `PUT /repos/usagiarchiving/white/contents/.muse/in/<이름>.json`) → push 로 워크플로가 돎. **이 방법 권장** (몇 개를 연달아 올려도 다음 실행이 다 처리)
   - Run workflow: `muse-bridge` 의 `cmd` 입력에 봉투 JSON 한 줄. 실행이 겹치면 기다리던 실행이 취소될 수 있어서 한 번에 하나만.
   - 어느 쪽이든 Muse 에게 white 에 쓸 수 있는 GitHub 토큰이 필요함 (토끼가 정함 · Contents 쓰기, Run workflow 쓰면 Actions 쓰기).
3. 봇이 풀어서 처리하고, 기록은 데이터 저장소(white-minjung-1 등)에 잠근 채로 커밋, white 에는 휴지통 · 쓴 id · 결과만 커밋.
4. 결과: `.muse/out/<유닉스초>-<rid>.json` (봉투, **Muse 공개키**로 잠김). `rid = sha256("muse-bridge/rid/" + 명령 id)` hex 앞 24자리.
   GitHub API `GET /repos/usagiarchiving/white/contents/.muse/out` 로 찾음 (raw 주소는 몇 분 늦게 보일 수 있음).
5. 다 읽었으면 지우기: 다음 명령에 `{"op":"bridge.clear","rids":[…]}` 넣거나 API 로 지움. 안 지워도 사흘 뒤 저절로 지워짐.

받은 명령 파일은 처리 뒤 지워짐. 로그 · 커밋 메시지에는 개수 · 성공 여부만 (내용 없음).

## 봉투 (명령 `cmd` · 결과 `res` 같은 모양)

```json
{ "v": 1, "suite": "X25519-HKDF-SHA256-AES256GCM-auth", "typ": "cmd",
  "from": "보낸 쪽 지문", "to": "받는 쪽 지문",
  "epk": "base64(임시 공개키 32바이트)", "nonce": "base64(12바이트)", "ct": "base64(암호문+태그)" }
```

- 지문 = `sha256(X25519 공개키 원본 32바이트)` hex 앞 16자리. (Muse 지금 키: `edecfb3f59850cad`)
- 보낼 때 (S = 보내는 쪽 고정 키, R = 받는 쪽 공개키, E = 이번만 쓰는 임시 키)
  - `ikm  = X25519(E비밀, R) ‖ X25519(S비밀, R)` (각 32바이트)
  - `salt = E공개 ‖ S공개 ‖ R공개` (원본 32바이트씩)
  - `info = "muse-bridge/v1/" + typ` · `key = HKDF-SHA256(ikm, salt, info, 32바이트)`
  - `aad  = "muse-bridge/v1|" + typ + "|" + from + "|" + to` (UTF-8)
  - `ct = AES-256-GCM(key, nonce, 평문 JSON UTF-8, aad)` · 태그 16바이트는 ct 끝에
- 받을 때: `ikm = X25519(R비밀, E공개) ‖ X25519(R비밀, S공개)` 로 같은 키.
- 두 번째 DH(고정 키끼리) 때문에 **보낸 쪽 비밀키를 가진 쪽만** 열리는 봉투를 만들 수 있음 (봇 공개키는 공개돼 있으니까). 결과도 봇 비밀키로만 만들 수 있어서 Muse 는 진짜 봇 결과인지 앎.
- base64 는 표준(`+/`, `=` 채움). Python `cryptography`, Node/브라우저 WebCrypto(X25519 · HKDF · AES-GCM) 모두 됨.

## 명령 (봉투 안 평문)

```json
{ "id": "무작위 16자 이상 (A-Z a-z 0-9 _ -, 8~64자)", "exp": 1797780000,
  "ops": [ { "op": "todos.list" }, { "op": "todos.add", "content": "장보기", "category": "yellow" } ] }
```

- `exp` 만료 (유닉스 초 또는 ISO 시각). 지금보다 뒤 · 24시간 안. 지난 명령은 거부.
- `id` 는 한 번만. 같은 id 를 다시 보내면 처리 안 함 (재실행 막음 · 쓴 id 는 해시로 잠근 `data/muse/used.json` 에 만료까지). 그 id 결과 파일이 남아 있으면 그대로 두고, 없으면 '이미 쓴 id' 결과를 남김.
- `ops` 1~50개, 순서대로. **하나라도 실패하면 그 명령 전체를 취소** (아무것도 안 바뀜). 그래서 디바운스로 모은 변경을 한 명령에 넣으면 커밋 · 되돌리기가 한 번.
- 하루 기준: 새벽 4시 (그 전은 어제). 시각은 한국 시간 `+09:00`.

## 결과 (평문)

```json
{ "v": 1, "ver": 6, "id": "명령 id", "at": "2026-12-21T09:00:03+09:00", "ok": true,
  "results": [ { "op": "todos.list", "ok": true, "data": { … } } ] }
{ "v": 1, "id": "…", "ok": false, "error": "ops[1] todos.delete: 할 일 123 을(를) 찾지 못했어요" }
```

봉투를 못 열거나(다른 키 · 고친 봉투) id 가 없으면 결과 파일 없이 버림.

## 명령 목록 (1차)

| op | 넣는 것 | 돌려받는 것 |
| --- | --- | --- |
| `bridge.ping` | | `at` · `today` · `ver` |
| `bridge.clear` | `rids` [결과 rid] | 그 결과 파일 지움 |
| `todos.list` | `all` (true 면 전부) · `since` 날짜 (기본 14일 전) · `changedSince` | `items` (안 끝난 것 전부 + since 뒤에 끝난 것) · `total` · `today` · `cursor` |
| `todos.add` | `content` 필수 · `category` · `quad` 0~4 · `date` (기본 오늘 · `null` = 기한 없는 할 일) · `subtasks` [{content, done}] · `repeat` · `repeatDays` · `parent` | `item` (id = 숫자) |
| `todos.edit` | `id` · `set` {content, category, quad, date, subtasks, repeat, repeatDays} (`date: null` = 기한 없음으로) | `item` |
| `todos.complete` | `id` · `done` (기본 true, false 면 되돌림) · `date` (완료 날짜, 기본 오늘) | `item` |
| `todos.delete` | `id` (하위 할 일도 같이) | `deleted` · 휴지통으로 |
| `memos.list` | `tab` · `limit` (기본 50) | `tabs` · `items` (`text` = 글자만) · `total` |
| `memos.add` | `text` 필수 · `title` · `tab` (기본 첫 탭) · `tags` · `date` | `item` |
| `memos.edit` | `id` · `set` {text, title, tab, tags, date} | `item` · 사진 · 링크 · 서식 있는 메모는 글 못 바꿈 |
| `memos.delete` | `id` | 휴지통으로 |
| `cart.list` | `changedSince` | `items` (장바구니 `shopping`) · `tags` · `cursor` |
| `cart.add` | `name` 필수 · `tag` (기본 장보기) | `item` |
| `cart.edit` | `id` · `set` {name, tag, done} | `item` |
| `cart.complete` | `id` · `done` (기본 true · false 면 완료 취소) | `item` (`done` · `done_at`) |
| `cart.delete` | `id` | 휴지통으로 |
| `entrance.list` | `changedSince` | `items` (현관 메모 `notes`) · `cursor` |
| `entrance.add` | `body` 필수 · `title` · `date` | `item` |
| `entrance.edit` | `id` · `set` {body, title, date} (title 을 빈 글자로 주면 지움) | `item` |
| `entrance.delete` | `id` | 휴지통으로 |
| `calendar.list` | `from` · `to` (기본 오늘부터 7일 · 최대 120일) | `events` (읽기만 · 쓰기는 아이폰 캘린더) |
| `day.get` | `date` (기본 오늘) | 그날 `condition` · `diary` (모두 `id` 있음 · id 없던 옛 기록엔 처음 읽을 때 한 번 붙임) |
| `condition.add` | `type` meal(`slot`) · medicine(`meds` [] · `other`) · symptom(`tags` [] · `level` 1~5) · mood(`mood` 키) · `memo` · `date` · `time` | `item` |
| `condition.edit` | `id` · `set` 에 바꿀 칸만 (type 별 칸 + memo · date · time) | `item` |
| `condition.delete` | `id` | `deleted` · 휴지통으로 |
| `diary.add` | `text` 필수 · `title` · `tags` · `date` · `time` | `item` (김민정 Diary 한 칸) |
| `diary.edit` | `id` · `set` {text, title, tags, date, time} | `item` (사진 든 일기는 글 못 바꿈) |
| `diary.delete` | `id` | `deleted` · 휴지통으로 (사진 파일은 그대로) |

### 읽기만 (ver 5)

| op | 넣는 것 | 돌려받는 것 |
| --- | --- | --- |
| `receipt.get` | `date` (기본 오늘) | 하루 결산 = 다이어리 '오늘의 영수증' 줄 `lines` ["HH:MM 글", …] 시각 순 (끝낸 할 일 · 퀘스트 · 마이홈 집안일 · 식사 · 약 · 뷰티 · 끝낸 목표 · 버킷 · Library) + `quests` [{id, title, done, time}] + `note` (그날 시온 한마디 글만, 없으면 "") + `left` (그날 남은 할 일 개수). 자기 전에 읽기 좋음 |
| `diary.board` | `month` (YYYY-MM, 기본 이번 달) | `mood` 이달의 한 줄 · `goals` 이달 목표 · `bucket` · `ddays` · `days` 날짜 칸 (memo · color · link · 사진은 `photo: true` 만) |
| `me.get` | `from` · `to` (기본 최근 7일 · 최대 93일) | `hp` 하트 · `beauty` · `outfit` (글만 · `photo: true`) · 그 기간 `library` |
| `library.list` | `type` · `changedSince` | Library 전체 (표지 주소 빼고) · `cursor` |
| `myhome.log` | `from` · `to` (기본 최근 7일) | 마이홈 카드 기록 한 줄씩 {date, id, name, act, count, memo, items(빨래), meals(요리), time} |
| `trash.list` | `changedSince` | 휴지통 {id, kind, title, del, left(남은 날)} · `cursor` (되살리기 · 완전 삭제는 아래 ver 6) |
| `trash.get` | `id` | 그 항목 글 · 지운 줄 그대로 |

- 시온이랑 있는 것은 Muse 에게 안 보임: 편지 · 메시지 · Status · 시온 기억 · 같이 하기 · 휴지통의 메시지. 김민정 대사(혼잣말)도 뺌. 예외: 하루 결산의 시온 한마디 글(`receipt.get` 의 `note`)은 토끼가 열어 줌.
- 일정은 아이폰 캘린더로 Muse 가 직접 (여기선 `calendar.list` 읽기만 그대로).

### 추가 · 고치기 · 지우기 (ver 6)

공통: 없는 id 면 그 명령 전체 취소 + `error` · 고치기 `{item}` · 지우기 `{deleted:[id]}` · 지운 건 사이트 휴지통 30일, 되살리면 원래 자리. 시온은 안 깨움.

| op | 넣는 것 |
| --- | --- |
| `goal.add` · `goal.edit` · `goal.delete` | 이달 목표 `month`(기본 이번 달) · `text` / `id` · `set` {text, done} / `id` |
| `bucket.add` · `bucket.edit` · `bucket.delete` | `text` / `id` · `set` {text, done} / `id` |
| `dday.add` · `dday.edit` · `dday.delete` | `title` · `date` / `id` · `set` {title, date} / `id` |
| `mood.set` | 이달의 한 줄 `month` · `text` (빈 글자면 지움 · 한 줄이라 휴지통 대신 결과 `old` 에 전 글) |
| `cell.set` | 다이어리 날짜 칸 `date` · `set` {memo, color, link} (빈 글자면 그 칸 지움 · 사진 · 스티커는 안 건드림) |
| `library.add` · `library.edit` · `library.delete` | `title` 필수 · type · creator · year · status(want·now·done) · rating(1~5, null 지움) · tags · memo · url · ep · date · time (표지는 안 건드림) |
| `beauty.add` · `beauty.edit` · `beauty.delete` | `slot` 필수(morning·night·etc·shower) · steps · memo · date · time |
| `outfit.edit` | 오늘의 옷 `id` · `set` {memo, date, time} — 사진은 안 건드림 (사진 넣기 · 지우기는 사이트) |
| `quest.check` | 퀘스트 `id` · `date` · `done`(기본 true) · `time` (퀘스트 id 는 `receipt.get` 의 `quests`) |
| `myhome.count` | 마이홈 카드 `id`(sink …) · `date` · `delta` 1 또는 -1 → 그날 횟수 |
| `myhome.memo` | `id` · `date` · `memo` (빈 글자면 지움) |
| `myhome.wash` | `date` · `items` 빨래 종류 목록 (빈 목록이면 지움) |
| `myhome.meal` | 요리 칸 `slot`(breakfast·lunch·dinner·night) · `memo` (빈 글자면 그 끼니 지움) · `time` → 김민정 식사에도 같이 (사이트와 같게) |
| `myhome.clear` | `id` · `date` → 그날 그 카드 기록 통째로 지움 (요리면 식사 복사본도) · 결과 `old` 에 지운 기록 |
| `trash.restore` | 휴지통 `id` → 원래 자리로 |
| `trash.purge` → `trash.purge.confirm` | 완전 삭제는 두 번: `trash.purge` {ids} 는 아무것도 안 지우고 `confirm` 을 줌 → 10분 안에 **다른 명령**으로 `trash.purge.confirm` {confirm}. 파일 · 사진 딸린 건 사이트에서만 |

- 하루 결산(`receipt.get`)은 기록에서 만들어지는 거라 따로 고칠 칸이 없어. 위 명령이나 할 일 · 컨디션 명령으로 기록을 고치면 결산도 바뀜. 결산 밑 시온 한마디는 `note` 로 읽기만 됨 (시온이 밤 11시에 남김).
- 마이홈 카드 기록은 날짜 칸 하나라 휴지통엔 안 가 (사이트도 그래). 그 대신 `myhome.clear` 결과에 지운 기록이 남음.
- 하트는 아직 명령 없음.

### 섭취 예정 Planned (ver 9)

김민정 › Meal · Medicine 의 Planned 탭 (먹고 싶은 것 · 먹을 약). 저장은 사이트와 같은 `minjung.json` `planned`, Done 은 사이트 '먹었어요' 와 같은 변환.

| op | 넣을 것 | 결과 |
| --- | --- | --- |
| `planned.list` | 없음 | `items` [{id, type, label, name, memo, at}] (최근 것 먼저) · `types` [{type, label}] = 지금 쓸 수 있는 종류 (사이트 코드에서 그때그때 읽음) |
| `planned.add` | `type` 필수 (`types` 의 값) · `name` 필수 · `memo` | `item` |
| `planned.edit` | `id` · `set` {type, name, memo} (memo `""` 면 지움) | `item` |
| `planned.delete` | `id` | `deleted` · 휴지통으로 (30일, `trash.restore` 로 Planned 에 되살림) |
| `planned.done` | `id` · `at` (선택, `"2026-12-21T19:30"` 한국 시각 · 없으면 지금) | `done` (Planned id) · `record` {id, type, slot, cooked} · `item` (만든 기록) |

- Done 변환: 요리 `cook` = 식사(Meal) + Cooked + 마이홈 요리 칸 · 외식 `out` · 배달 `delivery` = 식사 · 간식 `snack` = 식사 Snack · 약 `med` = Medicine (약 목록에 있는 이름은 `meds`, 나머지는 `other`). 그 밖의 종류는 식사로.
- 식사 끼니는 `at` 시각으로 정함 (11시 전 아침 · 16시 전 점심 · 21시 전 저녁 · 그 뒤 야식), 메모 = `이름 · 메모`.
- 같은 날 같은 끼니에 마이홈 요리 기록이 이미 있으면 새로 안 만들고 그 기록을 고침 (사이트와 같음).
- 기록 만들기와 Planned 에서 빼기는 한 번에. 하나라도 실패하면 둘 다 취소. 없는 `id` · 없는 `type` 도 명령 전체 취소.

```json
{ "op": "planned.list" }
{ "op": "planned.add", "type": "cook", "name": "김치찌개", "memo": "돼지고기 넣어서" }
{ "op": "planned.add", "type": "med", "name": "타이레놀", "memo": "식후" }
{ "op": "planned.edit", "id": "<id>", "set": { "type": "delivery", "memo": "" } }
{ "op": "planned.delete", "id": "<id>" }
{ "op": "planned.done", "id": "<id>", "at": "2026-12-21T19:30" }
```

### 바뀐 것만 받기 (`changedSince`)

`todos.list` · `cart.list` · `entrance.list` 는 늘 `cursor` (ISO 시각)를 같이 돌려줌. 다음에 같은 명령에 `"changedSince": "<그 cursor>"` 를 넣으면 전체 목록 대신

```json
{ "cursor": "새 cursor", "changed": [ 바뀌었거나 새로 생긴 항목 ], "deleted": [ "사라진 id" ] }
```

- 사이트는 고칠 때 시각을 안 남기거나 휴지통 없이 지우는 곳이 있어서, 시각이 아니라 **지난번에 돌려준 목록과 비교**함 (사이트에서 고친 것 · 지운 것도 다 잡힘). 그래서 `changedSince` 에는 아무 시각이 아니라 받은 `cursor` 를 그대로 넣어야 해.
- 목록마다 최근 cursor 2개를 기억함 (결과를 못 받아서 전 cursor 로 다시 물어도 됨). 모르는 cursor 면 `"full": true` + 전체 목록 + 새 cursor.
- `todos.list` 는 원래 범위(안 끝난 것 + `since` 날짜 뒤에 끝난 것) 안에서 비교. 범위 밖으로 나간 것(오래전에 끝난 일)은 `deleted` 가 아니라 `old` 에. `since` 를 바꿔 물으면 cursor 도 따로.
- 미리알림 집안일은 할 일 `category: "yellow"` 로 넣고 읽음 (마이홈 전용 명령은 없음).
- cursor 는 보낸 키마다 따로. Muse 가 같은 명령에서 한 추가 · 수정도 다음 changed 에 나옴.

- 고치기 · 지우기 공통: 없는 id 면 그 명령 전체가 취소되고 `error`. 고치기는 `{ "item": … }`, 지우기는 `{ "deleted": [id] }`. 지운 건 사이트 휴지통에 30일, 되살리면 원래 자리(같은 목록)로 돌아감.
- `condition.edit`: type 은 못 바꿈 (지우고 새로 넣기). meal = `slot` · medicine = `meds` · `other` (둘 다 비면 거부) · symptom = `tags` · `level` (`null` 이면 지움) · mood = `mood`, 공통 `memo` (`""` 면 지움) · `date` · `time`. 다른 칸은 거부.
- 마이홈 요리 칸에서 온 식사 기록(`id` 가 `cd_cook_` 로 시작)은 마이홈에서만 고치고 지움 (Muse 명령은 거부).
- 할 일 `category` = gray 기본 · red 공부 · yellow 일상 · green 기록 · mint 자기돌봄 · blue 운동 · navy 작업 · purple 학업 · pink 취미
- Muse 가 넣은 기록에는 `"from": "muse"` 가 붙음 (할 일 빼고).
- 기록 형식은 `diary/README.md` · `myhome/README.md` · `minjung/README.md`.

## 시온도 읽음

Muse 로 넣은 할 일 · 메모 · 일기 · 컨디션은 날짜 · 시각이 있어서, 시온이 다음에 돌 때(답장 · 선톡 · 편지) 하루 기록으로 그대로 읽어. 사이트 기록과 똑같이 봐.
AI 토큰을 아끼려고 Muse 기록은 시온을 바로 깨우지는 않아 (Status 🐰 줄 · 바로 반응 없음). 장바구니 · 현관 메모는 사이트 기록처럼 하루 기록엔 안 들어가 (장바구니는 기록 제안에만).
Muse 로 컨디션을 지우면 그 기록의 Status 🐰 줄과 시온 반응도 같이 지워져 (사이트와 같게).

## 지우기 = 휴지통

지운 것(할 일 · 메모 · 장바구니 · 현관 메모)은 사이트 공통 휴지통(`data/trash.json`, bang `trash.js` 형식)에 30일 있다가 사라짐. 사이트 휴지통에서 되살리기 · 완전히 지우기.
할 일은 `data/todos.json` 이 맨 위부터 배열이라 휴지통이 직접 못 넣어서, 되살리면 `data/todo-restore.json` 에 들어갔다가 봇이 바로 할 일로 돌려놓음 (그 파일이 바뀌면 muse-bridge 가 돎). 완전 삭제는 사이트 휴지통에서만.

## 준비 · 키 바꾸기

`.muse/setup/request.txt` 첫 줄 끝 낱말 `keygen` (처음) · `keygen-force` (바꾸기) · `selftest` → `muse-setup` 워크플로 · 결과 `.muse/setup/result.txt`.
keygen 은 비밀키를 Actions 안에서 만들어 바로 Secret 으로 넣음 (STORE_ADMIN 토큰에 white Secrets 쓰기 권한 필요). 비밀키는 화면 · 로그 · 저장소 어디에도 안 남음.
keygen 이 되면 selftest(이번만 쓰는 시험 키로 할 일 · 달력 읽기 한 바퀴, 저장 없음)까지 저절로 부름. 봇 키는 2026-12-20 에 만듦 (봇 지문 `27c11b729eaa6a82`). 평소 다리는 STORE_ADMIN 을 안 씀 (키 바꿀 때만 Secrets 권한 필요).
`check` = STORE_ADMIN 이 Secrets 를 다룰 수 있는지 상태 코드만.
시험 키: `.muse/test-<이름>.pub.pem` 은 읽기 명령만 됨 (시험 끝나면 지움).

## 되돌리기

명령 한 번 = 데이터 저장소 커밋 하나 + white 커밋 하나 (white 커밋 메시지 `Muse 다리 · white-minjung-1 <해시>`). 둘 다 `git revert`.
다리 전체를 끄려면 `.github/workflows/muse-bridge.yml` 을 지우거나 Actions 에서 Disable.
