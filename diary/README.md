# 다이어리 · 캘린더 · 메모 기록 형식

전부 잠금(암호화) 대상. 시각 `at` 은 한국 시간 `+09:00`, 날짜는 `YYYY-MM-DD`, 하루 시작(밤을 어제로 보는 기준)은 **새벽 4시** (letter.py `DAY_START_H`).

## `diary/calendar.json` — 일정은 전부 여기 하나
```json
{ "updated_at": "…", "calendars": ["work", "ATracker"], "colors": { "work": "#5AB0F0" },
  "events": [ { "id": "c…", "cal": "work", "title": "…", "date": "2026-12-20", "endDate": "2026-12-20", "start": "09:00", "end": "10:00", "loc": "…", "note": "…" } ],
  "local":  [ { "id": "l…", "cal": "직접 기록", "title": "…", "date": "2026-12-20", "endDate": "2026-12-20", "allDay": true, "repeat": "weekly", "alert": 10, "note": "…", "at": "…" } ] }
```
- `events`: 아이폰 캘린더 · ATracker(`AT…` 캘린더) — `calendar.yml` 이 15분마다 다시 받음 (오늘 기준 60일 전 ~ 120일 뒤)
- `local`: 직접 넣은 일정. simple 일정 · 다이어리 칸 일정(시간 없음 → `allDay`) · 다이어리 타임테이블 일정. 캘린더 이름은 고르지 않으면 `직접 기록`
  - 저장할 때 `events` 에도 펼쳐 둠 (`lid` = local id, `local: true`) → 시온 · Status · 다이어리 · simple 이 `events` 만 읽어도 다 보임
  - 펼치는 규칙은 `calendar_sync.py expand_local` = `simple.js expandLocal` = `diary.js localRow` (반복 없는 것)
- 예전 자리 `diary.json` 의 `tt` · `days.날짜.events` 는 2026-12-20 에 여기로 옮김 (`migrate.py` · `from: diary-tt | diary-cell`). 화면은 남은 게 있으면 읽고, 고치면 여기로 옮김

## `diary/diary.json` — 다이어리 화면 전용
`days.날짜` { photo, thumb, sticker, link, color } · `mood.YYYY-MM` 이달의 한 줄 · `goals.YYYY-MM` [{ id, text, done }] · `bucket` [{ id, text, done }] · `ddays` [{ id, title, date, o }] · `profile` { photo, note } · `receipt` { title, sub, … 글귀 설정 · (img = 예전 공통 그림 · 이제 안 씀, 기본은 c-white) · from { 시작날짜: 그림 } 그 날부터 기본 (가장 가까운 앞 날짜 · 없으면 c-white) · days.날짜 그날만 고른 그림 (from 보다 먼저) · back [{ id, img, date, at }] 휴지통에서 되살린 바꾸기 전 그림 } · `theme` · `view` · `stickers`

## `diary/memos.json` — 메모 (다이어리 · simple)
`tabs` [{ id, name }] · `items` [{ id: "m…", tab, title, html, tags, date, time, at, from }] (새 것이 앞)

## `data/todos.json` — 할 일 (다이어리 · simple 이 쓰고, 김민정 · 시온이 읽음)
```json
[ { "id": 1797000000000, "createdAt": "…+09:00", "content": "장보기", "category": "yellow", "quad": 0,
    "done": false, "date": "2026-12-20", "doneDate": null, "doneAt": null,
    "parent": null, "subtasks": [ { "content": "우유", "done": false } ], "repeat": null, "repeatDays": null, "order": 1797000000000 } ]
```
- `category` = 색 이름 (gray 기본 · red 공부 · yellow 일상 · green 기록 · mint 자기돌봄 · blue 운동 · navy 작업 · purple 학업 · pink 취미) · `quad` 0 미지정 ~ 4 제거
- 2026-12-20 에 예전 이름(is_completed · target_date · completed_date · completed_at · created_at · matrix_quadrant · parent_id · sort_order · repeat_type · repeat_days)을 바꿈. 화면 · letter.py 는 예전 이름도 읽을 때 바꿔 줌 (common.js `TODO_OLD`)

## 같이 쓰는 다른 파일
일기 `minjung/minjung.json diary` · 집안일 `myhome/myhome.json` · 영수증 한 줄 `diary/receipt.json` · 운세 `diary/ohaasa.json`(공개)
