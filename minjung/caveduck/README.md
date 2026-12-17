# 케덕 백업 형식

케이브덕 대화방에서 북마클릿(`category/caveduck/grab.js`)으로 보낸 대화. 화면: 메뉴 **케덕 백업** (`#caveduck`).
글은 케이브덕이 준 원본(`content.data`) 그대로 저장 — 고치지 않음.

`minjung/caveduck/index.json` (잠금 대상 · 암호화됨) — 방 목록
```json
{ "rooms": { "<세션UUID>": { "char": "하시온", "url": "...", "count": 120, "first": "2026-12-01", "last": "2026-12-17", "at": "ISO" } } }
```

`minjung/caveduck/<세션UUID>.json` — 그 방의 턴들 (오래된 순, `id`로 중복 합침)
```json
{ "uuid": "...", "char": "하시온", "user": "민정", "url": "...", "updated_at": "ISO",
  "turns": [ { "id": 123, "at": "케덕 시각", "got": "받은 시각", "data": { "query": {"ko": "..."}, "answer": {"ko": "..."}, "...": "케덕 원본" },
               "prev": [ { "data": {}, "got": "" } ] } ] }
```
- 한 턴 = 내 말(`data.query`) + 캐릭터 답(`data.answer`), 언어별 `{ko, en}`
- `prev`: 케덕에서 고치거나 다시 뽑아서 바뀐 턴의 예전 원본 (최근 3개)
