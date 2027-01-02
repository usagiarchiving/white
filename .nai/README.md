# 그림 다리 — Claude Duet "novelai-작태" 채널 → NovelAI 그림

다른 채팅의 Claude 가 그림을 부탁하고 결과 그림을 받아 보는 길. 브라우저 · NovelAI 토큰 없이 됨 (토큰은 GitHub Secrets 에만 있고 봇만 씀).
뽑은 그림은 **시범컷**으로 사용자 페이지 hasion.love/nai 에도 보임 ('Duet' 표시) · 저장소에 커밋되지 않고 **하루 뒤 지워짐** → 사용자가 맘에 든다고 한 것만 `--keep <id>` 로 남김 (페이지의 '남기기' 와 같음).
코드 `.github/workflows/nai.yml` · `.github/scripts/nai.py` · 시험 `.github/tests/test_nai.py`

## 순서
1. `usagiarchiving/white` main 최신을 받음 (main 에 올릴 수 있는 권한 필요) · `pip install cryptography`
2. 부탁.json 을 **저장소 밖**에 적고 `python .nai/client.py /저장소밖/부탁.json` → 이름이 찍히고 `.nai/in/<이름>.json` (잠긴 봉투 · 6시간 유효) 이 생김
3. 그 파일 하나만 커밋해서 main 에 push (메시지 `그림 부탁` · 프롬프트는 쓰지 말 것)
4. 1~2분 뒤 (한 장에 20초쯤 더) main 을 다시 받아 `.nai/out/<이름>.json` 이 생기면
5. `python .nai/client.py --open <이름> /저장소밖/폴더` → 그림 `<id>.jpg` + `read.json` (프롬프트 · 설정 · 시드) → 그림을 열어 보고 사용자에게 보여 줌

다리만 확인: `python .nai/client.py --ping` → `ready: true` 면 토큰까지 준비됨 (그림은 안 뽑음)

- 답은 이번만 쓰는 키로 잠겨 있음 (보낸 기기 `~/.nai-keys` · 풀면 지워짐 → 같은 세션에서 풀 것 · 못 풀면 `--read` 로 다시).
- **저장소가 공개라서** 프롬프트 · 그림을 저장소 안 · 커밋 메시지 · 로그에 그대로 두지 말 것. 다 쓰면 푼 폴더를 지움.
- 결과는 사흘 뒤 지워짐 (남긴 그림은 그대로).

## 부탁.json
```json
{ "op": "draw", "n": 1,
  "art": "artist:aaa, 0.8::artist:bbb::",
  "prompt": "1girl, solo, sitting by the window",
  "chars": [{ "p": "girl, long black hair", "n": "hat" }],
  "neg": "lowres, bad anatomy",
  "set": { "w": 832, "h": 1216 } }
```
- `art` 작태(아티스트 태그) → `prompt` 앞에 붙음 · `chars` 캐릭터마다 `p` 프롬프트 · `n` 네거티브 (6명까지) · `art` · `prompt` · `chars` 중 하나는 있어야 함
- `neg` 에는 `nsfw, nude` 가 늘 저절로 들어감
- `n` 1~4장 (한 장씩 차례로) · `seed` 안 적으면 랜덤 (적고 여러 장이면 1씩 커짐)
- `set` 은 바꿀 칸만. 기본 = `w` 832 · `h` 1216 · `steps` 28 · `scale` 5 · `rescale` 0 · `sampler` k_euler_ancestral · `noise` karras
  - 크기: 사람 832×1216 · 사람 없으면 1024×1024 · 커버 1216×640 + `"rescale": 0.5` · 64 의 배수, 넓이는 1024×1024 까지, `steps` 는 28 까지

다시 뽑기 · 고쳐서 뽑기 (이미 있는 그림에서):
```json
{ "op": "again", "id": "그림 id" }
{ "op": "again", "id": "그림 id", "prompt": "고친 전체 프롬프트", "set": { "scale": 6 } }
{ "op": "again", "id": "그림 id", "seed": 123, "art": "작태만 바꾸기" }
```
안 보낸 칸은 그 그림 것 그대로 · `seed` 를 안 보내면 새 시드.

보기: `--list [개수]` = 목록 + 저장된 작태 조합(`combos`) · `--read <id> …` = 그 그림들 (8개까지). 목록에서 `draft: true` = 아직 안 남긴 시범컷.
남기기: `--keep <id> …` (20개까지) · 시범컷 지우기: `--drop <id> …` 또는 `--drop` (안 남긴 것 전부 · 사용자가 지우라고 했을 때만). 남긴 그림 지우기는 다리로 안 됨 (사용자가 페이지에서).

## 결과
- 성공 `{ "ok": true, "act": "draw", "ids": […], "at": 유닉스초 }` · 일부만 됐으면 `warn` 에 이유
- 실패 `{ "ok": false, "error": "이유" }`: 토큰 없음 · 401 토큰 틀림/만료 · 402 Anlas 부족 · 429 바쁨(조금 뒤 다시) · 400 모델 이름이 바뀌었을 수 있음(`nai.py MODEL`)
- **402 · 401 이면 되풀이해서 보내지 말고 사용자에게 알릴 것.**
- 결과 파일이 5분 넘게 없으면 Actions 의 `nai` 실행을 봄 (로그에는 개수만)
