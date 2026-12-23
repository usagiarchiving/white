# white — 작업 규칙 (토큰 절약)

GitHub Pages 정적 사이트. 빌드·테스트 없음. 데이터는 화면에서 GitHub API로 직접 커밋됨 (`ghdb.js`).

## 지도
- `index.html` + 루트 `script.js` `style.css` `theme.css` `ghdb.js` `vault*.js` `site-*.js` — 메인 화면
- `category/<메뉴>/` — 메뉴별 페이지 (`index.html` + 같은 이름 `.js` `.css`)
  - `category/minjung/minjung.js` (380KB) · `category/minjung/status/` (index.html 320KB) · `category/diary/diary.js` (210KB) — **매우 큼**
- `editor/` 에디터·스킨 · `apt-sim/` 별도 앱 · `.github/workflows/` 봇(insta·letter·ohaasa·calendar·vault·x)
- **규칙: white · bang 두 곳에 같은 기능을 넣거나 고칠 땐 묻지 말고 공통 엔진(bang 저장소 파일 하나)으로 만들고 양쪽에서 불러 씀** (복사본 금지 · 예: 휴지통 `trash.js` · 케덕 `caveduck/kit.js`)
- **되돌리기 · 다시 = bang 공통 엔진 `undo.js`** (index.html 맨 아래에서 부름 · 사이드바 꾸미기 도구(.sb-tools) ↔ CATEGORY 사이 작은 줄 (화면에 띄우지 않음) · 위 유리 알림 `glass-toast.js`): ghdb.js 커밋이 끝나면 'ghdb-commit' 이벤트 → 자동 기록 (이 사이트 것만 · bang 과 안 섞임) · **새 기능에 되돌리기가 필요하면 따로 만들지 말고 저장을 ghdb.commit 으로 하면 끝** (기록 빼기 `skip(/메시지/)` · 알림은 `toast()`) · 알림에 나오는 이름 = 커밋 메시지
- **휴지통 = bang 공통 엔진 `trash.js`**: 지울 때 `ghdb.trash([{ kind, title, text, path, key, item }])` → white `data/trash.json` (형식 bang data/README.md) · 사이드 도구 휴지통 → `board/?b=trash` (bang #trash · 30일 · 되살리기 = 원래 파일 · 배열로) · 연결된 곳: 메시지(minjung.js sionTrash) · 장보기 · 현관 메모(myhome.js mhTrash) · 메모(diary.js · simple.js memoTrash) · 글(bang script.js) · 새로 지우기 기능 만들면 여기도 연결
- **듀얼 모드 (카테고리 목록 A ↔ B)** = `site-dual.js` (window.siteDual): 사이드바 CATEGORY 줄 알약 `#dual-sw` (index.html) · 고른 모드는 기기마다 (localStorage `dual_mode` · `<html data-mode>`) · 이름 = 편집 모드 data-edit `dual.a` `dual.b` (content.json) · B 목록 = `data/site.json dual.b` (+ `dual.start` B 처음 화면) · A = 나머지 전부 · 숨김 줄은 같이 · renderMenu 가 `shows` 로 거름 · 다른 모드 화면이 열리면 `follow` · 카테고리 편집(#cats)은 지금 모드 것만 (frame.html `pages` 거름 + `other` → bang SP.other · setCats 가 다른 모드 줄 그대로 · B 에서 저장 = dual.b) · B 화면 = index.html 고정 페이지 `english`(category/english/ · 진도 정리 · 진도표 · 타임라인) · `clockbook`(category/english/book.html · 탭 영어단어 · 포켓북 · 메인 책 · `parent:'english'` → 메뉴 들여쓰기 `.cate-sub`) · 둘 다 아직 빈 칸 · 공통 english.css/js · **B 공부 툴바** = `category/english/studytool.js` (window.StudyTool · Log 툴바 sltool.js 바탕 공부용 변형 · 따로 · 떠 있는 유리 알약: 펜 모드 · 형광펜 모음 · 북마크 · 모르는 단어 · 위로 · 드래그 바: 블루/노랑 형광 · 모르는 단어 · 복사 · 자리 = [data-sec] + 앞뒤 24자 · 저장 localStorage `en_study` + 드라이브 English 폴더 `english-study.json`) · **English 저장소 = 구글 드라이브 (사이트에서 바로)** `category/english/gdrive.js` (window.GDrive · GIS 토큰 · drive.readonly + drive.file · 설정 = site.json `english.client` · `english.folder` · English 화면 '구글 드라이브' 카드에서 넣음 · 비밀 키 없음) · site-dual `DEFAULT_B` · seed(seeded 2) = 예전 글 카테고리 english 정리 · **B 디자인** = `mode-b.css` (html[data-mode=b] 만 · 13px · 포인트 #0A84FF(다크 #4BA3FF) · 사이드바 블루 빛) + 리퀴드글라스 `vendor/liquid-glass/` (MIT 원본 엔진 + React 한 파일 · `data-lg` / `LiquidGlass.mount(el,'card'|'button'|'pill')` · B 에서만 불러옴 · 지금은 `.cate-item.on` · `#dual-sw` · siteDual.glass · 화면은 `data-lg` + `siteDual.lg().then(LG=>LG.scan(root))` · 화면 바꿀 때 script.js loadPage 가 `LiquidGlass.sweep`) · 글 카테고리 화면은 frame.html `white-b` 로 블루
- **글 · 갤러리 카테고리 = bang 엔진 그대로** (`category/board/` · 메뉴 path `category/board/?b=<id>` · 고칠 땐 bang 저장소의 `shell.js` `script.js` `kinds.js` `gallery.js` `write.js` `caveduck/` — 여기는 고치지 말 것, 두 사이트 같이 바뀜)
  - `category/board/index.html` = 화면 가득 iframe · `frame.html` = `BANG_SITE`(usagiarchiving/white · 토큰 `gh_token` · 사진 저장소 `white-img-N`) + white 잠금(vault.js) + 뱅.love/shell.js
  - 데이터: `data/posts.json`(boards · posts) · `data/post/<카테고리>/` · `data/gallery/` (형식은 bang data/README.md) · 사진 파일은 공개 저장소 `usagiarchiving/white-img-1` (사용자가 README 넣어 만듦 · 900MB 차면 -2 …)
  - 카테고리 편집 `#cats` (사이드 도구 톱니 · 머리 톱니 = 바로 여기 · 처음 열 화면도 여기 · 설정 창은 디자인만): 고정 페이지(이름 · 순서 · 숨김) + 글 · 갤러리 카테고리 추가 · 목록 모양(양식은 bang `kinds.js`) → 저장하면 posts.json + `data/site.json` 메뉴(site-settings.js `setCats`) 같이 · 카테고리별 웹앱 아이콘 · 앱 이름도 여기 (아이콘 파일 `data/images/appicons/`) · 사이드 도구 '보기 설정'(슬라이더) = `#view` → 케덕 백업 엔진 #view (글 카테고리도 `cvLocal` 로 같은 minjung/caveduck/index.json view · 형광펜)
  - 주소: `#<카테고리id>` · 글은 `#<카테고리id>/YYMMDD-번호` (script.js `catOf`) · 메뉴판 `window.CATEGORIES`
- **공개글 공유 = bang 공통 엔진 `share.js` · `share-view.js`**: 글 화면 공유 버튼 (공개글만) → 이 저장소 평문 사본 `pub/<번호>.json` · 사진 `pub/img/` (메타데이터 지운 사본) · 링크 `hasion.love/s/#카테고리/번호` = `s/index.html` (잠금 없이 사본만 읽음) · 비공개 · 예약 · 지운 글은 사본 자동 삭제 · 글 주소는 `#카테고리/고유번호`(posts.json posts[].n)
- **케덕 백업(`#caveduck`) = bang 케덕 엔진 그대로** (복사본 없음): `category/caveduck/index.html` = iframe `board/frame.html?cave` → `BANG_SITE.cave`(데이터 `minjung/caveduck/` · 북마클릿도 bang 공통 엔진 `caveduck/grab.js` (site 'white' · 여기 `grab.js` 는 예전 북마크용 다리) · 바깥 창이 케덕 창 메시지를 안쪽으로 넘김 `__cv` (ready 는 안쪽이 hello 에 답할 때만)). 보기 설정 · 꾸미기 · 형광펜 · 시온 기억 · 모은 글 상자 · AI 에피소드 전부 bang `caveduck/caveduck.js` 에서 고침 (white 전용은 `HOST` · `BAR` 로 켜짐)
- **Log(`#sionlog`) 툴바** = `category/sionlog/sltool.js`: 떠 있는 버튼(펜 모드 · 형광펜 모음 · 되돌리기 · 다시 · 위로)만 여기 · 드래그 바 · 민트/핑크 형광 · 형광펜 상자 · 확인 창 · 되돌리기 줄은 bang `caveduck/kit.js` + caveduck.css 그대로 (뱅.love 에서 불러옴) · 데이터 `minjung/loghl.json`
- **기록 제안** = `category/minjung/suggest.js` (+ 알림 `sg-toast.js` = bang glass-toast 와 같은 모양에 상세 칸 · 기울기 더한 white 전용 복사본, bang 에 올릴 수 없어서) · 봇 `letter.py make_suggest` (chat · status · aftercall · callend 때 답장과 같이 · AI 설정 '기록 제안' 기본 무료 키) → letters.json `suggest` → minjung.js `loadSion` 끝 `suggestKick` 이 띄움 · 누를 때만 저장 · 식사는 `cook`(집에서 해 먹음) 이면 요리 = 마이홈 요리 칸 + Meal 같이 (`saveCook`) · 대상 더: 새 할 일(색) · 오늘 한 일 · Planned · 현관 메모 · 버킷 · 목표 · 메모 · Library · 완료 처리(할 일 날짜 · 장바구니 · Planned Done = 식사·약 + Planned 빼기 한 커밋) · 어디로 넣을지 = AI 설정 etc. '기록 제안' 밑 유저노트 `prompt.suggest_note` (기본 글 두 곳: `minjung.js PROMPT_DEF.suggest_note` = `letter.py SUGGEST_NOTE`, 고치면 같이)
- **식사 ↔ 마이홈 요리** = Meal 편집 Cooked 버튼 (`minjung.js` `isCooked` · `cookEdit`) ↔ `myhome.js mealToMinjung` (같은 끼니 식사에 `cook: 1`) · 봇 쪽 `muse_bridge.py _meal_copy` 도 같게
- **섭취 예정** = Meal · Medicine 창 `Planned` 탭 (`minjung.js` `PLAN_TAB` · `PLAN_KINDS` · `planView` · `planDone`) + 심플 Status '섭취 예정' (`simple.js` `openPlan` · `planDone` → `openCond(pre)`) · 저장 `minjung.json planned` · Done = 기록 칸 채워 열고 저장할 때 같은 커밋에서 목록에서 뺌
- **보내기 (앨범 · 파일 · 사진 묶음)** = `chat-core.js` mediaPack · gridHtml · vidHtml · fileHtml · player (+ `chat-ui.css` ch-grid · ch-vid · ch-file) → 메시지 `minjung.js sionSendPhoto` · 대화 `status.js talkPhoto` (`P.media`) · + 시트 앨범 = 사진 · 움짤 · 동영상, '파일' 줄 = 글 · 링크 옆 · 25MB까지 · 봇은 `letter.py media_paths`
- **마이홈 저장** = `myhome.js` `save` → 바로 안 올리고 모았다가 마지막 수정 1분 뒤 커밋 하나 (`flushHold` · 누른 순서대로 다시 적용 = 최종 모양만 · 켰다 껐다면 커밋 없음) · 화면 숨김 · 메뉴 이동 · 창 닫기 때 바로 올림 · 못 올리고 꺼지면 localStorage `mh_hold` → 다음에 열 때 `sendLeftover` (그 사이 저장소가 안 바뀌었을 때만) · 카드 달력 날짜 = 누르면 고르기 · 고른 날 한 번 더 = 도장 켜고 끄기, + 버튼도 켜고 끄기 (`toggleDay` · 빨래 카드는 고르기만)
- **편지 팝업** = `category/minjung/letter-pop.js` (글처럼 · 프리텐다드 · 오늘 편지 없으면 '오늘 편지 받기') · 툴바는 Log 툴바 `category/sionlog/sltool.js` 그대로 따로 mount (모양 `sltool.css` 공통 · 형광펜은 같은 `minjung/loghl.json` 그 날짜) · 여는 곳: 메시지 · 대화 ☰ '편지' (`chat-core.js headItems letter`) · 채팅 '편지가 도착했어요' 줄 (`minjung.js letterNotes` · 받은 때 같이 있었으면(`letters[날짜].with` · letter.py `together`) 대화에, 아니면 메시지에) · 위 알림 띠 · 민정이 보내는 편지 = + 시트 · `/편지` (plus-sheet.js `letter` 카드 → `window.__lpCard` → 같은 팝업) · 자동 편지는 AI 설정 '밤 편지 자동'(`ai.letter_auto` 기본 끄기)
- **약속한 시각 메시지** = 시온 답 끝 `/예약 HH:MM 무엇` (`letter.py PROMISE_RULE` · `take_promise` · 대화는 JSON `promise`) → letters.json `promises` → tick 이 65분 안이면 `promise.yml` (따로 줄 서서 · letter 실행을 '답장 중'으로 안 묶음) → `make_promise` 가 2분 반 전에 쓰고 딱 그 시각으로 올림 · 알림도 그 시각 (`notify`)
- **시온 통화 소리 길** = `minjung.js` `callAudioOn` · `callAudioOff` (통화 내내 `navigator.audioSession.type = 'play-and-record'` → 이어폰 있으면 이어폰 · 없으면 스피커 · 끝나면 auto) · **끊고 다시 건 통화** = `letter.py` `call_before_note` (끊은 지 `CALL_AGAIN_MIN` 60분 안이면 방금 통화 끝부분을 통화 프롬프트에)
- **AI 멈춤** = AI 설정 AI 탭 맨 아래 (`minjung.js` `pausePlans` · `aiPaused` · `pauseView` · `pz-*`) · sion.json `ai_pause.plans` [{id, from, until}] 여러 기간 (예약 · 수정 · 삭제 · 시작하기 = 지금 걸린 기간만 끝냄) · 예전 `{on, from, until}` 도 기간 하나로 읽음 · 봇 `letter.py ai_paused` (insta.py 도 이걸 씀) 같은 규칙
- **포괄실행목록** = 기한 없는 할 일 (todos.json `date` 없음): 다이어리 창 `later` (`diary.js` `RENDER.later` · `l-add` `l-chk`) · 심플 화면 `later` (`simple.js` `viewLater`) · 위클리 할 일(`todosFor`) · 사분면 · 남은 할 일 수에는 안 셈 · 상세 카드 '기한 없음' 버튼으로 오고 감 · 기록 제안 task `nodate`
- **알림 → 화면 바로** = 웹 푸시에 시온 말풍선을 실어 보냄 (`letter.py push_row` · row · to chat/talk · 3KB 넘으면 뺌) → `sw.js` postMessage → `script.js` → `minjung.js __sionPush` · `sionPushRow` (저장소 받기 전에 그림 · 옛 파일 와도 `pushMerge` 5분) · 대화는 `status.js` `P.onShow` · 시간차로 숨긴 말은 그 알림 때 보임 · `ghdb.js live` 돌아오면 데이터 저장소도 바로 확인
- **Muse 봇 다리** = `.muse/README.md` (형식 · 명령 목록) · `.github/workflows/muse-bridge.yml` + `.github/scripts/muse_bridge.py` · 암호 `muse_crypto.py` · 시험 `.github/tests/test_muse_bridge.py` · 기록은 vault.py 로만 읽고 씀 (데이터 저장소 길 그대로) · 지우기는 휴지통
- 하시온(캡처 갤러리)은 bang 으로 옮김 → 뱅.love/bunny 의 사진 갤러리 (dailycapture). white 에는 없음.
- 데이터(코드 아님): `data/` `minjung/*.json` `myhome/*.json` `diary/*.json` — 형식은 각 폴더 README.md

## 디자인 규칙
- **글 넣는 칸(input · textarea · 수정 칸) 글자 크기 = 그 화면 기본 글자 크기 그대로** (OOC 13px · 정보 줄 12px …). 16px 처럼 크게 키우지 말 것 · 아이폰 확대가 걱정되면 화면의 maximum-scale(bunny 는 이미 있음) 이나 scale 트릭으로 보이는 크기만 맞춤 · 수정은 보던 모양 그대로 그 자리에서 (칸 테두리 · 크기 바뀌지 않게, 밑에 저장 · 취소만)

## 토큰 규칙
1. **큰 파일 통째로 Read 금지.** 먼저 `Grep`(-n)으로 위치 찾고 `Read`에 offset/limit(≈80줄)으로 그 부분만.
2. 데이터 JSON·이미지·`vendor/`·`.claude/skills/`는 읽지 말 것 (`.ignore`로 검색에서 제외됨). 형식이 필요하면 README.md만.
3. 수정은 `Edit`으로 작은 단위. 파일 전체 다시 쓰기(Write) 금지.
4. 화면 확인은 `node .claude/preview/preview.js <해시> [--click "셀렉터"]… [--scroll px] [--shot] [--pc]` 한 줄로 (비밀번호 없이 열림 · 가짜 데이터 `.claude/preview/fake.js`). 출력은 가로 넘침·화면 밖 요소·JS 에러만 짧게 → 레이아웃·깨짐 버그 고친 뒤 이걸로 검증. `--shot`(스샷 Read)은 꼭 눈으로 봐야 할 때만. 직접 Playwright 스크립트 새로 짜지 말 것.
5. 디자인 스킬(taste-skill 등)은 사용자가 `/이름`으로 부를 때만.
6. 탐색용 서브에이전트(Explore 등) 쓰지 말고 직접 Grep.
7. `.js`/`.css` 고치면 불러오는 HTML의 `?v=` 숫자 +1 (캐시).
8. 답변은 짧게: 바꾼 것만 한두 줄. 코드 전문 붙여넣지 말 것.
9. git: **수정이 끝나면 묻지 말고 바로 main 에도 올림** (사용자 지시: "앞으로 메인 바로 올려 묻지 말고"). 작업 브랜치 커밋·push → `git fetch origin main && git merge --no-edit FETCH_HEAD` (사이트가 쌓은 데이터 커밋 합치기) → 브랜치 push → `git push origin <브랜치>:main`. 강제 push 금지. `git log`/`git diff`는 `--stat`이나 `-n 5`로 짧게.

## 기능 규칙
- 새로 AI를 쓰는 기능을 만들면 **AI 설정 카테고리에 알아서 추가**: `minjung.js` `AI_CATS`(+ 필요하면 `AI_DEF`) ↔ `letter.py` `AI_CATS`·`THINK_DEFAULT`, 호출은 `gemini(..., cat='새이름', cfg=cfg)`.
- 채팅 관련 수정은 **공통 함수 `category/minjung/chat-core.js` (window.ChatCore) · 모양 `chat-ui.css` (ch-*)** 에서 → 메시지(`minjung.js` sn-*)와 대화(`status.js` st-talk-*)가 같이 바뀜. 메뉴 · 입력창 · 채팅방 설정 · 검색 · 공감 · /수정 · 시간 표시가 여기. 한쪽에만 있는 건 각 파일에서 이 함수에 값만 넘김.
