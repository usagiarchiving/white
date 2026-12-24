/* ==========================================================================
   learn.js — B 모드 학습 화면 공통 엔진 (white 안 · 포켓북 · 메인 책 … 같이 씀 · 말해보카 · 듀오링고처럼 레슨) · window.EnLearn · 모양 learn.css
   --------------------------------------------------------------------------
   · 책마다 다른 것은 여기 없음 → 부르는 쪽이 재료(단원)만 넘김: EnLearn(host, units, { key: 고른 묶음 기억할 이름, unit: 'PART' })
       units = [{ part, title, items: [문제], groups: [{ name, lessons: [{ id: 'l:…', items }] }] }]   (여러 레슨으로 나누기 = EnLearn.chunk)
       문제 = { key(기록 자리), n, word(단어면 1), en, more[], ko, tip, au(소리 이름), say · sayAu(말하기 문장), ask{en,ko}, tag, u(단원) }
       지금 쓰는 곳: learn-book.js (포켓북 · 다른 책도 거기서 같은 모양만 만들면 됨)
   · 부르는 화면에 있어야 하는 것: EnStudy(기록 get · set · round · lesson · streak …) · EnAudio(play · stop · en · pace) · EnUI(btn · nav · row) · .bk 색 변수
   · 회독 (회독JLPT 앱처럼): 1바퀴 전체 → 2바퀴 틀린 것만 → 3바퀴 거기서 또 틀린 것만 … 하나도 안 남으면 1회독 끝 · 바퀴마다 순서 랜덤 · 한 개에 문제 하나
       첫 화면 큰 카드 = 묶음 전체 · 동그라미(레슨) = 몇 개씩 나눠서 · 둘 다 같은 lesson() · 모르겠어요 = 틀림 · 맞았어도 '헷갈려요' 누르면 다음 바퀴에 또
   · 진도: 문제마다 저절로 저장 (EnStudy.round(id)) → 앱이 꺼져도 남음 · 나갈 때 (X · Esc · 뒤로) '진도를 저장할까요?' — 저장 안 하면 들어오기 전 자리로 되돌림
       저장한 진도가 있는 걸 다시 열면 '이어서 / 처음부터' 고르기 (go) · X · 화살표 · 체크 표시는 진도와 따로 늘 남음
   · 망각곡선 하루 학습 (첫 화면 큰 카드 · study-plan.js): 1일 1 / 2일 1+2 / 3일 2+3 / 4일 1+3+4 … 하루치를 lesson({ id:'d:p:1', done }) 로 → 다 맞으면 done() 이 일정 · 기록에 적음 · 하루 개수는 처음에 고름
   · 문제 종류 = STEPS 에 하나씩: pick 뜻 · pickEn 영어 · catch 듣고 뜻 · blank 빈칸 · order 순서 배열 · hear 듣고 배열 · recall 안 보고 말하기 · speak 따라 말하기 (말하기만)
       새 종류 = STEPS 에 { q: 안내 글, on(s, done) } 더하고 kind() 에 넣기 · done(맞았는지, {answer, note})
   · 말하기 채점 = 기기 음성 인식 (webkitSpeechRecognition · 들린 단어를 원문과 맞춰 봄 match()) · 안 되는 기기(웹앱 등)는 녹음해서 원어민과 번갈아 듣기
   · X · 화살표 · 체크: 틀림 → X · 첫 바퀴에 맞음 → 한 칸 위 (새 것 = 화살표, 다음에 또 맞으면 체크) · 뒤 바퀴에서 맞음 → 화살표 / 복습 = X 전부 · 화살표 20시간 뒤 · 체크 7일 뒤
   · 설정 창 prefs() 에 화면마다 다른 줄 더하기 = EnLearn.rows.push({ b: 이름, small, opts: [[값, 글]…], get, set })
   ========================================================================== */
(function () {
    if (window.EnLearn) return;
    var E = window.EnStudy, IC = E.IC, esc = E.esc, A = window.EnAudio;
    var now = function () { return Math.floor(Date.now() / 1000); };
    var mix = function (a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), x = a[i]; a[i] = a[j]; a[j] = x; } return a; };
    var some = function (a) { return a[Math.floor(Math.random() * a.length)]; };
    var tap = function (cls, attrs, ic, label) { return window.EnUI.btn(cls, attrs, ic, label); };
    var FIRE = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12.600 2.300c.5 3.200-1.100 4.700-2.700 6.500C8.300 10.600 6 12.500 6 15.700A6.100 6.100 0 0 0 12.100 22 6 6 0 0 0 18.200 16c0-3.500-1.800-5.200-2.600-7.300-.9 1-1.300 1.700-1.500 2.800-1.300-2.300.4-5.900-1.500-9.200z"/></svg>';

    function chunk(a, n) { var k = Math.max(1, Math.round(a.length / n)), o = [], i = 0; for (var j = 0; j < k; j++) { var m = Math.ceil((a.length - i) / (k - j)); o.push(a.slice(i, i + m)); i += m; } return o.filter(function (x) { return x.length; }); }
    var HAN = /[가-힣\[\]~～]|\bp\.p\./;
    /* ---------------- 글 다루기 ---------------- */
    var bare = function (w) { if (/^([A-Za-z]\.){2,}$/.test(w)) return w; var x = w.replace(/^["“‘']+|["”’'.,?!:;]+$/g, ''); if (!/[(]/.test(x)) x = x.replace(/[)]["”.,?!]*$/, ''); if (!/[)]/.test(x)) x = x.replace(/^[(]/, ''); return x || w; };
    // 긴 줄은 문장으로 나눠 하나만 (a.m. · Mr. 뒤에서는 안 자름)
    function sents(t) {
        var o = [], b = '', w = t.split(/\s+/);
        w.forEach(function (x, i) { b += (b ? ' ' : '') + x; if (/[.?!]["”)]?$/.test(x) && !/^(Mr|Ms|Mrs|Dr|St)\.$/.test(x) && (!w[i + 1] || /^["“(]?[A-Z]/.test(w[i + 1]))) { o.push(b); b = ''; } });
        if (b) o.push(b); return o;
    }
    // 이번에 풀 부분: { pre, t, post }
    function part(t, max) {
        var l = sents(t); if (l.length < 2 || t.split(/\s+/).length <= (max || 0)) return { pre: '', t: t, post: '' };
        var ok = l.map(function (x, i) { return i; }).filter(function (i) { return l[i].split(/\s+/).length > 2; }), i = ok.length ? some(ok) : 0;
        return { pre: l.slice(0, i).join(' '), t: l[i], post: l.slice(i + 1).join(' '), k: i, of: l.length };
    }
    var words = function (t) { return t.replace(/\s+\/\s+/g, '\u0001').split(/\s+/).map(function (x) { return x.replace(/\u0001/g, ' / '); }).filter(Boolean); };
    function tiles(t) {   // 조각 10개까지 (길면 두세 단어씩 묶음)
        var w = words(t).map(bare); if (w.length <= 10) return w; return chunk(w, w.length / 9).map(function (x) { return x.join(' '); });
    }
    var around = function (p, mid) { return (p.pre ? '<i>' + esc(p.pre) + '</i> ' : '') + mid + (p.post ? ' <i>' + esc(p.post) + '</i>' : ''); };

    /* ---------------- 말하기 채점: 들린 글 ↔ 원문 ---------------- */
    var NUM = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
        first: '1st', second: '2nd', third: '3rd', fourth: '4th', fifth: '5th', sixth: '6th', seventh: '7th', eighth: '8th', ninth: '9th', tenth: '10th', twentieth: '20th', dr: 'doctor', mr: 'mister', ok: 'okay' };
    function norm(t) {   // 글 → 견줄 단어들 (줄임말은 풀고 숫자는 숫자로)
        return String(t).toLowerCase().replace(/[’‘]/g, "'").replace(/\$\s?([\d,.]*\d)/g, '$1 dollars').replace(/%/g, ' percent').replace(/\b([ap])\.\s?m\b\.?/g, '$1m').replace(/(\d)([ap]m)\b/g, '$1 $2').replace(/(\d),(\d{3})/g, '$1$2').replace(/(\d):00\b/g, '$1').replace(/(\d):(\d\d)/g, '$1 $2')
            .replace(/\bcannot\b/g, 'can not').replace(/\bcan't\b/g, 'can not').replace(/\bwon't\b/g, 'will not').replace(/n't\b/g, ' not').replace(/'(m|re|ve|ll|d|s)\b/g, function (m, x) { return ' ' + { m: 'am', re: 'are', ve: 'have', ll: 'will', d: 'would', s: 'is' }[x]; })
            .replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean).map(function (w) { return String(NUM[w] == null ? w : NUM[w]); });
    }
    function lev(a, b) { var p = [], i, j; for (j = 0; j <= b.length; j++) p[j] = j; for (i = 1; i <= a.length; i++) { var d = p[0]; p[0] = i; for (j = 1; j <= b.length; j++) { var t = p[j]; p[j] = Math.min(p[j] + 1, p[j - 1] + 1, d + (a[i - 1] === b[j - 1] ? 0 : 1)); d = t; } } return p[b.length]; }
    function target(t) {   // [{ i: 몇 번째 낱말, any: [맞는 것들], opt }] · 괄호 = 안 해도 됨 · a/b = 하나만
        var o = [], open = false;
        t.split(/\s+/).forEach(function (w, i) {
            if (/\(/.test(w)) open = true; var opt = open; if (/\)/.test(w)) open = false;
            var alt = w.split('/').map(norm).filter(function (x) { return x.length; });
            if (alt.length > 1) o.push({ i: i, any: alt.map(function (x) { return x[0]; }), opt: opt }); else (alt[0] || []).forEach(function (x) { o.push({ i: i, any: [x], opt: opt }); });
        });
        return o;
    }
    // 들린 말 여러 후보 중 가장 잘 맞는 것 → { score 0~1, ok: { 낱말 번호: true } }
    function match(t, said) {
        var T = target(t), best = { score: 0, ok: {} };
        said.forEach(function (s) {
            var H = norm(s), n = T.length, m = H.length, D = [], i, j;
            var eq = function (p, h) { return p.any.some(function (a) { return a === h || a.length > 4 && h.length > 3 && lev(a, h) <= 1; }); };
            for (i = n; i >= 0; i--) { D[i] = []; for (j = m; j >= 0; j--) D[i][j] = i === n || j === m ? 0 : eq(T[i], H[j]) ? 1 + D[i + 1][j + 1] : Math.max(D[i + 1][j], D[i][j + 1]); }
            var hit = [], a = 0, b = 0; while (a < n && b < m) { if (eq(T[a], H[b]) && D[a][b] === 1 + D[a + 1][b + 1]) { hit[a] = 1; a++; b++; } else if (D[a + 1][b] >= D[a][b + 1]) a++; else b++; }
            var need = T.filter(function (p, k) { return !p.opt || hit[k]; }).length, got = T.filter(function (p, k) { return hit[k]; }).length, sc = need ? got / need : 0;
            if (sc > best.score) { var ok = {}; T.forEach(function (p, k) { if (ok[p.i] !== false) ok[p.i] = !!hit[k] || !!p.opt; }); best = { score: sc, ok: ok }; }
        });
        return best;
    }

    /* ---------------- 마이크: 음성 인식 · 녹음 ---------------- */
    var SR = function () { return window.SpeechRecognition || window.webkitSpeechRecognition; }, srBad = !SR();
    // live(들린 글들) 말하는 동안 계속 · end(들린 글들, 오류) 한 번
    function listen(live, end) {
        var r = new (SR())(), said = [], over = false, quiet = 0, wait = setTimeout(function () { fin(); }, 9000);
        r.lang = 'en-US'; r.interimResults = true; r.maxAlternatives = 5; r.continuous = true;
        var fin = function (err) { if (over) return; over = true; clearTimeout(quiet); clearTimeout(wait); try { r.stop(); } catch (e) {} setTimeout(function () { try { r.abort(); } catch (e) {} end(said, err); }, 220); };
        r.onresult = function (e) {
            var head = '', alts = [''], i, k; for (i = 0; i < e.results.length; i++) head += ' ' + e.results[i][0].transcript;
            var L = e.results[e.results.length - 1], pre = ''; for (i = 0; i < e.results.length - 1; i++) pre += ' ' + e.results[i][0].transcript;
            for (k = 1; k < L.length; k++) alts.push(pre + ' ' + L[k].transcript); alts[0] = head; said = alts;
            clearTimeout(wait); clearTimeout(quiet); if (live(said)) { quiet = setTimeout(fin, 350); return; } quiet = setTimeout(function () { fin(); }, 1900);   // 다 맞으면 바로 · 아니면 1.9초 조용할 때 끝
        };
        r.onerror = function (e) { if (e.error !== 'no-speech' && e.error !== 'aborted') fin(e.error); };
        r.onend = function () { fin(); };
        r.start(); return { stop: function () { fin(); }, kill: function () { over = true; clearTimeout(quiet); clearTimeout(wait); try { r.abort(); } catch (e) {} } };
    }
    function record(ok, no) {   // 음성 인식이 안 되는 기기: 녹음만 (저장 안 함)
        var rec = null, st = null, c = [], dead = false, ses = function (t) { try { if (navigator.audioSession) navigator.audioSession.type = t; } catch (e) {} };
        if (!navigator.mediaDevices || !window.MediaRecorder) { no(); return null; }
        ses('play-and-record');
        var off = function () { if (st) st.getTracks().forEach(function (t) { t.stop(); }); ses('auto'); };
        navigator.mediaDevices.getUserMedia({ audio: true }).then(function (s) {
            st = s; if (dead) return off(); rec = new MediaRecorder(s); rec.ondataavailable = function (e) { if (e.data.size) c.push(e.data); };
            rec.onstop = function () { off(); if (!dead) ok(URL.createObjectURL(new Blob(c, { type: rec.mimeType }))); }; rec.start();
        }).catch(function () { off(); no(); });
        return { stop: function () { if (rec && rec.state === 'recording') rec.stop(); else { dead = true; off(); no(); } }, kill: function () { dead = true; if (rec && rec.state === 'recording') rec.stop(); else off(); } };
    }

    /* ---------------- 딩동 소리 (파일 없음) ---------------- */
    var AC = null;
    function ding(k) {
        try {
            AC = AC || new (window.AudioContext || window.webkitAudioContext)(); if (AC.state !== 'running') AC.resume();
            ({ ok: [[660, 0], [990, .09]], no: [[233, 0], [196, .12]], end: [[523, 0], [659, .1], [784, .2], [1047, .32]] }[k]).forEach(function (n) {
                var o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime + n[1] + .02; o.type = 'sine'; o.frequency.value = n[0]; o.connect(g); g.connect(AC.destination);
                g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(k === 'no' ? .09 : .07, t + .012); g.gain.exponentialRampToValueAtTime(.0008, t + .34); o.start(t); o.stop(t + .36);
            });
        } catch (e) {}
    }

    /* ========================================================================== 레슨 ========================================================================== */
    var RATES = [.7, 1, 1.25, 1.5], speed = 1; try { speed = +localStorage.getItem('en_lrate') || 1; } catch (e) {} if (RATES.indexOf(speed) < 0) speed = 1;
    var auto = false; try { auto = localStorage.getItem('en_lauto') === '1'; } catch (e) {}
    IC.tune = IC.tune || '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 8h8M18 8h2M4 16h2M12 16h8"/><circle cx="15" cy="8" r="2.6"/><circle cx="9" cy="16" r="2.6"/></svg>';
    var rates = function () { return '<span class="lx-r" role="group" aria-label="빠르기">' + RATES.map(function (n) { return '<button type="button" data-rate="' + n + '" aria-pressed="' + (n === speed) + '">' + (n === 1 ? '1.0' : n) + '×</button>'; }).join('') + '</span>'; };
    document.addEventListener('click', function (e) {   // 빠르기 (문제 화면 · 설정 창 같이 · 다음 소리부터, 듣는 중이면 바로)
        var b = e.target.closest && e.target.closest('.lx-r [data-rate]'); if (!b) return; speed = +b.dataset.rate; try { localStorage.setItem('en_lrate', speed); } catch (er) {}
        if (document.documentElement.classList.contains('lx-on')) A.pace(speed);
        document.querySelectorAll('.lx-r [data-rate]').forEach(function (x) { x.setAttribute('aria-pressed', +x.dataset.rate === speed); });
    });
    var ROWS = [];
    // 물어보는 창: o { title, sub, ok: [값, 글], no: [값, 글] } → cb(값) · 바깥 누름 · Esc = cb('')
    function ask(host, o, cb) {
        var d = document.createElement('div'), end = function (v) { document.removeEventListener('keydown', key, true); d.classList.add('out'); setTimeout(function () { d.remove(); }, 200); cb(v); }; d.className = 'lx-set lx-q2 bk'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', o.title);
        d.innerHTML = '<div><h2>' + o.title + '</h2><p>' + o.sub + '</p>' + [o.ok, o.no].map(function (b, i) { return '<button type="button" class="lx-go' + (i ? ' g' : '') + '" data-v="' + b[0] + '">' + b[1] + '</button>'; }).join('') + '</div>';
        d.addEventListener('click', function (e) { e.stopPropagation(); if (d.classList.contains('out')) return; var b = e.target.closest('[data-v]'); if (b) end(b.dataset.v); else if (e.target === d) end(''); });
        function key(e) { if (!d.isConnected) return document.removeEventListener('keydown', key, true); if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); end(''); } else if (/^[0-4]$/.test(e.key)) e.stopImmediatePropagation(); else if (e.key === 'Enter' && !e.target.closest('.lx-q2')) { e.preventDefault(); e.stopImmediatePropagation(); end(o.ok[0]); } }
        document.addEventListener('keydown', key, true); host.appendChild(d); d.querySelector('button').focus({ preventScroll: true });
    }
    function prefs(host) {   // 학습 설정 창: 소리 자동 재생 (기본 꺼짐) · 빠르기
        var d = document.createElement('div'); d.className = 'lx-set bk'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', '학습 설정');
        d.innerHTML = '<div><button type="button" class="r" role="switch" data-auto aria-checked="' + auto + '"><span><b>소리 자동 재생</b><small>끄면 스피커를 누를 때만 나와요</small></span><i></i></button><div class="r"><b>빠르기</b>' + rates() + '</div>' + ROWS.map(function (r, i) { return '<div class="r"><span><b>' + r.b + '</b>' + (r.small ? '<small>' + r.small + '</small>' : '') + '</span><span class="lx-r" role="group" aria-label="' + r.b + '">' + r.opts.map(function (o) { return '<button type="button" data-row="' + i + '" data-v="' + o[0] + '" aria-pressed="' + (r.get() === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</span></div>'; }).join('') + (window.StudyTool && StudyTool.view ? '<button type="button" class="r" data-vw><span><b>보기 설정</b><small>책 글자 크기 · 굵기 · 색 · 글꼴 · 간격</small></span><em>›</em></button>' : '') + '</div>';
        d.addEventListener('click', function (e) { var b = e.target.closest('[data-auto]'), w = e.target.closest('[data-row]'); if (w) { ROWS[+w.dataset.row].set(w.dataset.v); w.parentNode.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', x === w); }); return; } if (e.target.closest('[data-vw]')) { d.remove(); return StudyTool.view(); } if (b) { auto = !auto; b.setAttribute('aria-checked', auto); try { localStorage.setItem('en_lauto', auto ? '1' : ''); } catch (er) {} } else if (e.target === d) { d.classList.add('out'); setTimeout(function () { d.remove(); }, 200); } });
        host.appendChild(d);
    }
    var noTalk = false;   // '지금은 말하기 어려워요' (새로 열 때까지)
    var where = function (S) { return S.r + '바퀴 · ' + ROUND(S.r) + ' ' + (S.n - S.q.length) + ' / ' + S.n; };
    var ROUND = function (r) { return r === 1 ? '전체' : r === 2 ? '틀린 것' : '또 틀린 것'; };
    function kind(x, S, mode, last) {   // 이번 문제 종류 (앞 바퀴와 다르게) · 뜻만 보고 말하기는 한 번이라도 본 것만
        var own = x.say && x.say === x.en, l = mode === 'talk' ? (own ? ['speak', 'recall'] : ['speak']) : x.word ? ['pick', 'pickEn', 'catch'] : ['blank', 'order'].concat(HAN.test(x.en) ? [] : 'hear', own && !noTalk && (S.r > 1 || E.get(x.key)) ? 'recall' : []);
        return some(l.length > 1 ? l.filter(function (t) { return t !== last; }) : l);
    }
    // 하던 자리 (없어진 줄은 빼고) · 없으면 전체를 섞어서 1바퀴부터
    function state(L) {
        var by = {}, S = L.id && E.round(L.id), ok = function (k) { return by[k]; }; L.items.forEach(function (x) { by[x.key] = x; });
        if (S) { S.q = S.q.filter(ok); S.w = S.w.filter(ok); if (!S.q.length && !S.w.length) S = null; }
        return S || { r: 1, q: mix(Object.keys(by)), w: [], n: Object.keys(by).length, h: [], m: {} };
    }

    function lesson(L, after) {   // L { id, items, name, mode } · id 없으면(복습) 자리 저장 안 함
        var was = L.was || (L.id ? E.round(L.id) : null), S = state(L), by = {}, last = {}, pool = L.items, did = 0, said = 0, right = 0, run = 0, mic = null, cur = null, phase = 'ask', myUrl = '', asking = false; L.items.forEach(function (x) { by[x.key] = x; });
        var keepS = function () { if (L.id) E.round(L.id, S); };
        var lx = document.createElement('div'); lx.className = 'lx bk'; lx.setAttribute('role', 'dialog'); lx.setAttribute('aria-modal', 'true'); lx.setAttribute('aria-label', '레슨'); lx.tabIndex = -1;
        lx.innerHTML = '<div class="lx-h">' + tap('', 'data-x', 'x', '그만하기') + '<div class="lx-p" role="progressbar" aria-label="진행" aria-valuemin="0" aria-valuemax="100"><i></i></div><span class="lx-c" hidden></span>' + tap('', 'data-set', 'tune', '설정') + '</div><div class="lx-b"></div><div class="lx-f"></div>';
        document.body.appendChild(lx); document.documentElement.classList.add('lx-on'); lx.focus({ preventScroll: true });
        var $ = function (s) { return lx.querySelector(s); }, body = $('.lx-b'), foot = $('.lx-f');
        var hush = function () { if (mic) mic.kill(); mic = null; if (A.brief()) A.stop(); };
        A.pace(speed);
        // 뒤로 가기 (밀어서 뒤로 · 브라우저) = X 와 같게: 자리 하나를 더 쌓아 뒀다가 뒤로 오면 다시 쌓고 물어봄
        var here = location.href, trap = function () { history.pushState(Object.assign({}, history.state, { lx: 1 }), ''); }, back = function () { if (location.href !== here) return; trap(); leave(); };
        trap(); window.addEventListener('popstate', back);
        function quit(e) { if (quit.did) return; quit.did = 1; window.removeEventListener('popstate', back); if (!(e && e.type) && history.state && history.state.lx) history.back(); hush(); A.pace(0); if (myUrl) URL.revokeObjectURL(myUrl); document.removeEventListener('keydown', keys, true); window.removeEventListener('hashchange', quit); document.documentElement.classList.remove('lx-on'); lx.classList.add('out'); setTimeout(function () { lx.remove(); }, 260); }
        // 소리 = 포켓북 줄의 스피커와 똑같은 버튼 (data-au · study-audio.js 가 그 줄만 틀어 줌 · 단어는 영어만 · 여러 문장이면 묻는 문장만) · 음원 없는 템플릿만 기기 음성
        // 저절로는 안 나옴 — 설정(prefs)에서 '소리 자동 재생' 켰을 때만 voice() 가 틂
        var ref = function (x, own, p) { var r = own && x.sayAu || x.au; return p && p.of ? /^tts:/.test(r) ? 'tts:' + p.t : A.en(r, p.k, p.of) : A.en(r); };
        var mute = function (x, own) { return /[가-힣]/.test(x.en) && !(own && x.say); };
        function voice(x, own, p) { if (auto && !mute(x, own)) A.play(ref(x, own, p)); }
        var ears = function (x, cls, own, p) { var u = ref(x, own, p); return mute(x, own) ? '' : '<div class="lx-e ' + (cls || '') + '"><button type="button" class="vol" data-au="' + esc(u) + '" aria-label="듣기" title="듣기">' + IC.vol + '</button>' + rates() + (/^tts:/.test(u) ? '<small>기기 음성</small>' : '') + '</div>'; };
        var btn = function (t, attrs, cls) { return '<button type="button" class="lx-go ' + (cls || '') + '" ' + (attrs || '') + '>' + t + '</button>'; };
        var ko = function (x) { return '<p class="lx-ko">' + esc(x.ko) + '</p>'; }, chip = function (x) { return (x.ask && x.ask.en ? '<p class="lx-ask">' + esc(x.ask.en) + '<small>' + esc(x.ask.ko) + '</small></p>' : '') + (x.tag ? '<p class="lx-tag">' + esc(x.tag) + '</p>' : ''); };
        var others = function (x, f, n) { var has = {}; has[f(x)] = 1; return mix(pool).filter(function (y) { var v = f(y); return v && !has[v] && (has[v] = 1); }).sort(function (a, b) { return Math.abs(f(a).length - f(x).length) - Math.abs(f(b).length - f(x).length); }).slice(0, n * 3).sort(function () { return Math.random() - .5; }).slice(0, n); };

        function choose(s, list, ans, done, show) {   // 네 개 중 고르기 (누르면 바로 채점)
            var box = document.createElement('div'); box.className = 'lx-o' + (list.join('').length < 44 && list.length === 4 ? ' two' : ''); box.innerHTML = list.map(function (t, i) { return '<button type="button" data-o="' + i + '"><kbd>' + (i + 1) + '</kbd><span>' + esc(t) + '</span></button>'; }).join(''); body.appendChild(box);
            box.onclick = function (e) { var b = e.target.closest('[data-o]'); if (!b || phase !== 'ask') return; var ok = list[+b.dataset.o] === ans, r = box.children[list.indexOf(ans)]; r.classList.add('ok'); if (!ok) b.classList.add('no'); box.classList.add('fin'); done(ok, { answer: show || ans }); };
        }
        function build(s, p, done) {   // 조각 눌러 순서대로 (한 번 더 누르면 빠짐)
            var ans = tiles(p.t), want = ans.join(' ').toLowerCase(), extra = [];
            if (ans.length < 8) { var has = {}; words(p.t).forEach(function (w) { has[bare(w).toLowerCase()] = 1; }); mix(pool).some(function (y) { var w = some(words(y.en).map(bare)); if (w && w.length > 1 && !HAN.test(w) && !has[w.toLowerCase()]) { has[w.toLowerCase()] = 1; extra.push(w); } return extra.length >= (ans.length < 4 ? 3 : 2); }); }
            var bank = mix(ans.concat(extra)), put = [];
            body.insertAdjacentHTML('beforeend', '<div class="lx-line" aria-label="만든 문장"></div><div class="lx-bank"></div>'); var line = $('.lx-line'), bk = $('.lx-bank');
            bk.innerHTML = bank.map(function (t, i) { return '<button type="button" data-i="' + i + '">' + esc(t) + '</button>'; }).join('');
            foot.innerHTML = btn('확인', 'data-ok disabled');
            var draw = function () { line.innerHTML = put.map(function (i) { return '<button type="button" data-i="' + i + '">' + esc(bank[i]) + '</button>'; }).join(''); bk.querySelectorAll('button').forEach(function (b, i) { b.classList.toggle('used', put.indexOf(i) >= 0); b.disabled = put.indexOf(i) >= 0; }); $('[data-ok]').disabled = !put.length; };
            bk.onclick = line.onclick = function (e) { var b = e.target.closest('[data-i]'); if (!b || phase !== 'ask') return; var i = +b.dataset.i, k = put.indexOf(i); if (k < 0) put.push(i); else put.splice(k, 1); draw(); };
            foot.querySelector('[data-ok]').onclick = function () { var ok = put.map(function (i) { return bank[i]; }).join(' ').toLowerCase() === want; line.classList.add(ok ? 'ok' : 'no'); done(ok, { answer: p.t }); };
        }

        /* ---------------- 말하기 (따라 · 안 보고) ---------------- */
        function talk(s, done, blind) {
            var x = s.x, p = part(x.say, 12), t = p.t, w = t.split(/\s+/), shown = !blind, tried = 0;
            body.insertAdjacentHTML('beforeend', '<div class="lx-say' + (w.length > 9 ? ' s' : '') + (blind ? ' blind' : '') + '">' + around(p, w.map(function (a, i) { return '<span data-w="' + i + '"><b>' + esc(a) + '</b><u>' + esc(a.replace(/[A-Za-z0-9]/g, function (c, k) { return k ? '·' : c; })) + '</u></span>'; }).join(' ')) + '</div>' + (blind ? '' : ko(x) + ears(x, '', 1, p)) + '<p class="lx-now" role="status"></p>');
            var say = $('.lx-say'), msg = function (t, c) { var n = $('.lx-now'); n.textContent = t; n.className = 'lx-now ' + (c || ''); };
            var paint = function (r, over) { say.querySelectorAll('[data-w]').forEach(function (b, i) { b.classList.toggle('ok', !!r.ok[i]); b.classList.toggle('no', !!over && !r.ok[i]); }); };
            function pad(st) {   // 아래: 마이크 + 작은 것들
                foot.innerHTML = '<div class="lx-m">' + (blind ? '<button type="button" class="t" data-help>' + (shown ? '듣기' : '힌트') + '</button>' : '<span></span>') + '<button type="button" class="lx-mic ' + st + '" data-mic aria-label="' + (st === 'on' ? '말하기 끝' : '말하기') + '"><s></s>' + IC[st === 'on' ? 'wave' : 'mic'] + '</button><button type="button" class="t" data-skip>' + (tried ? '넘어가기' : '못 해요') + '</button></div>' + (tried || st === 'on' ? '' : '<button type="button" class="lx-no" data-mute>지금은 말하기 어려워요</button>');
            }
            function finish(r) {
                tried++; var pct = Math.round(r.score * 100), ok = r.score >= .7; paint(r, true); if (r.score > (s.best || 0)) s.best = r.score;
                if (ok || tried > 2) { if (ok) said++; msg(''); say.classList.add('open'); return done(ok || !blind, { say: 1, answer: ok ? '' : t, note: ok ? (pct >= 95 ? '완벽해요' : pct >= 85 ? '아주 좋아요' : '좋아요') + ' · ' + pct + '%' : '다음 바퀴에 다시 해 봐요', soft: !ok && !blind }); }
                msg(r.score ? pct + '% · 빨간 곳을 다시 말해 봐요' : '잘 안 들렸어요 · 다시 말해 주세요'); if (tried > 1 && blind) say.classList.add('open'); pad('');
            }
            function go() {
                var me = run; if (A.brief()) A.stop(); say.querySelectorAll('.ok, .no').forEach(function (b) { b.classList.remove('ok', 'no'); });
                if (srBad) return tape();
                pad('on'); msg('듣고 있어요');
                try { mic = listen(function (a) { if (me !== run) return true; var r = match(t, a); paint(r); return r.score >= .97; }, function (a, err) {
                    if (me !== run) return; mic = null;
                    if (err && !a.length) { pad(''); if (err === 'not-allowed' && !/standalone|fullscreen/.test(mode())) return msg('브라우저 설정에서 마이크와 음성 인식을 허용해 주세요', 'no'); srBad = true; return msg('이 기기는 채점을 못 해서 녹음해서 비교할게요 · 한 번 더 눌러 주세요'); }
                    finish(a.length ? match(t, a) : { score: 0, ok: {} });
                }); } catch (e) { mic = null; srBad = true; tape(); }
            }
            function tape() {   // 녹음 → 원어민 → 내 목소리 → 스스로 고르기
                var me = run; pad('on'); msg('녹음 중 · 다 말하면 눌러 주세요');
                mic = record(function (url) {
                    if (me !== run) return URL.revokeObjectURL(url); mic = null; if (myUrl) URL.revokeObjectURL(myUrl); myUrl = url; say.classList.add('open'); msg('원어민 → 내 목소리');
                    foot.innerHTML = '<div class="lx-2">' + btn('다시', 'data-again', 'g') + btn('잘했어요', 'data-good') + '</div>';
                    foot.onclick = function (e) { if (phase !== 'ask') return; if (e.target.closest('[data-again]')) { hush(); pad(''); msg(''); foot.onclick = act; } else if (e.target.closest('[data-good]')) { hush(); said++; foot.onclick = null; done(true, { note: '좋아요' }); } };
                    A.play(ref(x, 1, p), function () { if (me !== run) return; var a = new Audio(url); a.play().catch(function () {}); });
                }, function () { if (me !== run) return; mic = null; pad(''); msg('마이크를 허용해 주세요', 'no'); });
            }
            function act(e) {
                if (phase !== 'ask') return;
                if (e.target.closest('[data-mic]')) return mic ? mic.stop() : go();
                if (e.target.closest('[data-help]')) { if (blind && !shown) { shown = true; s.hint = 1; say.classList.add('hint'); return pad(mic ? 'on' : ''); } if (mic) return; if (blind) { say.classList.add('open'); s.hint = 2; } return A.play(ref(x, 1, p)); }
                if (e.target.closest('[data-skip]')) { if (mic) mic.kill(); mic = null; say.classList.add('open'); return done(!blind, { answer: t, note: blind ? '' : '다음 바퀴에 다시 나와요', soft: !blind }); }
                if (e.target.closest('[data-mute]')) { noTalk = true; hush(); if (L.mode === 'talk') return leave(); E.toast('이번엔 말하기를 빼고 할게요'); return step(); }
            }
            pad(''); foot.onclick = act;
            return p;
        }
        var mode = function () { return navigator.standalone || matchMedia('(display-mode: standalone)').matches ? 'standalone' : ''; };

        /* ---------------- 문제 종류 ---------------- */
        var STEPS = {
            pick: { q: '무슨 뜻일까요?', on: function (s, done) { var x = s.x; body.insertAdjacentHTML('beforeend', '<div class="lx-w">' + esc(x.en) + '</div>' + ears(x)); choose(s, mix(others(x, function (y) { return y.ko; }, 3).map(function (y) { return y.ko; }).concat(x.ko)), x.ko, done); voice(x); } },
            pickEn: { q: '영어로 고르세요', on: function (s, done) { var x = s.x; body.insertAdjacentHTML('beforeend', '<div class="lx-w k">' + esc(x.ko) + '</div>'); choose(s, mix(others(x, function (y) { return y.en; }, 3).map(function (y) { return y.en; }).concat(x.en)), x.en, function (ok, d) { voice(x); done(ok, d); }); } },
            catch: { q: '듣고 뜻을 고르세요', on: function (s, done) { var x = s.x; body.insertAdjacentHTML('beforeend', ears(x, 'xl')); choose(s, mix(others(x, function (y) { return y.ko; }, 3).map(function (y) { return y.ko; }).concat(x.ko)), x.ko, done); voice(x); } },
            blank: { q: '빈칸에 들어갈 말은?', on: function (s, done) {
                var x = s.x, p = part(x.en), w = words(p.t), ok = w.map(function (v, i) { return i; }).filter(function (i) { var b = bare(w[i]); return /^[A-Za-z][A-Za-z'-]{2,}$/.test(b) && !/^(the|and|for|are|was|has|have|this|that|with|you|they|their|from|can|will|not|its|it's|there|who|your|she|his|her)$/i.test(b); });
                if (!ok.length) ok = w.map(function (v, i) { return i; }).filter(function (i) { return /[A-Za-z]/.test(w[i]); }); var k = some(ok), a = bare(w[k]), has = {}; words(x.en).forEach(function (v) { has[bare(v).toLowerCase()] = 1; });
                var bag = []; mix(pool).forEach(function (y) { words(y.en).forEach(function (v) { v = bare(v); if (/^[A-Za-z][A-Za-z'-]{2,}$/.test(v) && !has[v.toLowerCase()]) { has[v.toLowerCase()] = 1; bag.push(v); } }); });
                bag.sort(function (m, n) { var g = function (v) { return Math.abs(v.length - a.length) - (v.slice(-2) === a.slice(-2) ? 4 : 0) - (/^[A-Z]/.test(v) === /^[A-Z]/.test(a) ? 2 : 0); }; return g(m) - g(n); });
                body.insertAdjacentHTML('beforeend', '<div class="lx-w s t">' + around(p, w.map(function (v, i) { return i === k ? esc(v).replace(esc(a), '<em></em>') : esc(v); }).join(' ')) + '</div>' + ko(x));
                choose(s, mix(mix(bag.slice(0, 8)).slice(0, 3).concat(a)), a, function (r, d) { var e = $('.lx-w em'); e.textContent = a; e.className = r ? 'ok' : 'no'; if (!HAN.test(x.en)) voice(x, 0, p); done(r, d); }, p.t);
            } },
            order: { q: '영어로 만들어 보세요', on: function (s, done) { var x = s.x, p = part(x.en); body.insertAdjacentHTML('beforeend', '<div class="lx-w k">' + esc(x.ko) + '</div>' + (p.pre || p.post ? '<p class="lx-cx">' + around(p, '<em></em>') + '</p>' : '')); build(s, p, function (ok, d) { if (!HAN.test(x.en)) voice(x, 0, p); done(ok, d); }); } },
            hear: { q: '들은 대로 만들어 보세요', on: function (s, done) { var x = s.x, p = part(x.en); body.insertAdjacentHTML('beforeend', ears(x, '', 0, p) + (p.pre || p.post ? '<p class="lx-cx">' + around(p, '<em></em>') + '</p>' : '')); build(s, p, function (ok, d) { d.sub = ok ? x.ko : ''; done(ok, d); }); voice(x, 0, p); } },
            speak: { q: '따라 말해 보세요', on: function (s, done) { body.insertAdjacentHTML('beforeend', chip(s.x)); voice(s.x, 1, talk(s, done, false)); } },
            recall: { q: '영어로 말해 보세요', on: function (s, done) { body.insertAdjacentHTML('beforeend', chip(s.x) + '<div class="lx-w k">' + esc(s.x.ko) + '</div>'); talk(s, done, true); } }
        };

        /* ---------------- 진행 ---------------- */
        function bar() { var v = S.n ? (S.n - S.q.length) / S.n * 100 : 100; $('.lx-p i').style.width = Math.max(3, v) + '%'; $('.lx-p').setAttribute('aria-valuenow', Math.round(v)); }
        function show(t, html) { body.className = 'lx-b'; void body.offsetWidth; body.className = 'lx-b in t-' + t; body.scrollTop = 0; body.innerHTML = html; }
        function step() {
            hush(); run++; foot.onclick = null; foot.className = 'lx-f'; foot.innerHTML = '';
            if (!S.q.length) return S.w.length ? lap() : result();
            var x = by[S.q[0]], me = run, t = kind(x, S, L.mode, last[x.key]), T = STEPS[t]; cur = { t: t, x: x }; last[x.key] = t; pool = x.u.items; phase = 'ask';
            show(t, '<h2 class="lx-q"><small>' + (S.r > 1 ? S.r + '바퀴 · ' : '') + ROUND(S.r) + '<i>' + (S.n - S.q.length + 1) + ' / ' + S.n + '</i></small>' + T.q + '</h2>');
            T.on(cur, function (ok, d) { if (me === run && phase === 'ask') told(ok, d || {}); }); bar();
            if (!/speak|recall/.test(t)) foot.insertAdjacentHTML('beforeend', '<button type="button" class="lx-no" data-dunno>모르겠어요</button>');
        }
        function card(x) {   // 모르겠어요 → 영어 · 뜻 · 예문
            show('learn', '<h2 class="lx-q">' + $('.lx-q small').outerHTML + '이거예요</h2>' + chip(x) + '<div class="lx-w' + (x.en.length > 26 ? ' s' : '') + '">' + esc(x.en) + x.more.map(function (m) { return '<small>' + esc(m) + '</small>'; }).join('') + '</div>' + ko(x) + (x.tip ? '<p class="lx-tip">' + esc(x.tip) + '</p>' : '') + (x.say && x.say !== x.en ? '<p class="lx-ex"><b>예</b>' + esc(x.say) + '</p>' : '') + ears(x, 'lg', x.say && x.say !== x.en));
            voice(x, x.say && x.say !== x.en);
        }
        var PRAISE = ['맞았어요', '좋아요', '정확해요', '잘했어요'];
        function wrong(x) { S.w.push(x.key); S.m[x.key] = (S.m[x.key] || 0) + 1; if (E.get(x.key) !== 1) E.set(x.key, 1); }
        function told(ok, d) {   // 채점 → 자리 저장 → 아래 알림 + 계속
            phase = 'told'; if (mic) mic.kill(); mic = null; foot.onclick = null; did++;
            var x = cur.x, s = E.get(x.key), bad = !ok || d.soft || cur.hint === 2, sent = /order|hear|blank/.test(cur.t); E.quiz(!bad); S.q.shift();   // 답을 듣고 말한 것 · 넘어간 것도 다시
            if (bad) { right = 0; wrong(x); } else { right++; var v = S.r > 1 ? Math.max(2, s) : s < 2 ? 2 : L.mode === 'talk' ? s : 3; if (v !== s) E.set(x.key, v); }
            keepS(); ding(ok ? 'ok' : 'no'); var c = $('.lx-c'); c.hidden = right < 3; if (right > 2) { c.innerHTML = FIRE + right; c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop'); }
            var say = !HAN.test(x.en) && !d.dunno ? '<button type="button" class="vol" data-au="' + esc(ref(x)) + '" aria-label="듣기" title="듣기">' + IC.vol + '</button>' : '';
            foot.className = 'lx-f ' + (ok ? 'ok' : 'no');
            foot.innerHTML = '<div class="lx-t" role="status">' + IC[ok ? 'check' : 'x'] + '<div><b>' + esc(d.dunno ? '다음 바퀴에 다시 나와요' : ok ? d.note || some(PRAISE) : sent || d.say ? '정답' : x.en) + '</b>' + (ok && cur.t === 'catch' ? '<p>' + esc(x.en) + '</p>' : d.dunno || ok && !sent ? '' : (sent || d.say ? '<p>' + esc(d.answer) + '</p>' : '') + '<p' + (sent || d.say ? ' class="k"' : '') + '>' + esc(x.ko) + '</p>') + '</div>' + (ok && !sent ? '' : say) + '</div>' + btn('계속', 'data-next') + (bad ? '' : '<button type="button" class="lx-no" data-again1>헷갈려요 · 다음 바퀴에 또</button>');
            bar();
        }
        var ring = function (p) { return '<div class="lx-ring" style="--p:' + p + '"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="44"/><circle cx="50" cy="50" r="44" pathLength="100"/></svg><b>' + p + '<small>%</small></b></div>'; };
        var pct = function (h) { return Math.round(h[1] / h[0] * 100); };
        function lap() {   // 한 바퀴 끝 → 틀린 것만 섞어서 다음 바퀴
            var h = [S.n, S.n - S.w.length]; S.h.push(h); S.r++; S.q = mix(S.w); S.n = S.q.length; S.w = []; keepS(); phase = 'told'; cur = null; ding('end'); right = 0; $('.lx-c').hidden = true;
            show('end', ring(pct(h)) + '<h2>' + (S.r - 1) + '바퀴 끝</h2><p class="lx-ko">' + h[0] + '개 중 ' + h[1] + '개 맞았어요</p>'); $('.lx-p i').style.width = '100%';
            foot.innerHTML = btn('틀린 ' + S.n + '개만 다시', 'data-next') + '<button type="button" class="lx-no" data-later>저장하고 나가기</button>';
        }
        lx.addEventListener('click', function (e) {
            if (e.target.closest('[data-next]')) return step();
            if (e.target.closest('[data-dunno]') && phase === 'ask') { var x = cur.x; run++; hush(); card(x); return told(false, { dunno: 1 }); }
            if (e.target.closest('[data-again1]') && phase === 'told') { wrong(cur.x); keepS(); return step(); }
            if (mic && e.target.closest('[data-au]')) return e.stopPropagation();   // 말하는 중엔 소리 안 틂
            if (e.target.closest('[data-set]')) return prefs(lx);
            if (e.target.closest('[data-later]')) return out('yes');
            if (e.target.closest('[data-x]')) return leave();
        });
        function out(v) { if (v === 'no') E.round(L.id, was); else if (v) E.toast('저장했어요 · 다음에 이어서 해요'); quit(); after(); }
        function leave() {   // 문제마다 저장은 이미 돼 있음 → '저장 안 함' 만 되돌리기 · 푼 게 없거나 복습이면 안 물어봄
            if (asking) return; if (phase === 'end' || !did || !L.id) return out(''); hush(); asking = true;
            ask(lx, { title: '진도를 저장할까요?', sub: '저장하면 다음에 ' + (S.q.length ? where(S) : (S.r + 1) + '바퀴') + '부터 이어서 해요', ok: ['yes', '저장하고 나가기'], no: ['no', '저장 안 하고 나가기'] }, function (v) { asking = false; if (v) out(v); });
        }
        function keys(e) {
            if (!lx.isConnected || asking || document.querySelector('.lx-set')) return; if (e.key === 'Escape') { e.preventDefault(); return leave(); }
            if (e.key === 'Enter' && !e.target.closest('button')) { var b = foot.querySelector('.lx-go:not(.g):not([disabled])') || foot.querySelector('[data-mic]'); if (b) { e.preventDefault(); b.click(); } }
            if (/^[1-4]$/.test(e.key) && phase === 'ask') { var o = body.querySelector('[data-o="' + (e.key - 1) + '"]'); if (o) o.click(); }
            if (e.key === '0' && phase === 'ask') { var n = foot.querySelector('[data-dunno]'); if (n) n.click(); }
        }
        document.addEventListener('keydown', keys, true); window.addEventListener('hashchange', quit);

        /* ---------------- 결과 ---------------- */
        function result() {   // 하나도 안 남음 = 1회독 끝
            phase = 'end'; cur = null; S.h.push([S.n, S.n]); var p = pct(S.h[0]), hard = Object.keys(S.m).filter(function (k) { return by[k]; }).sort(function (a, b) { return S.m[b] - S.m[a]; }).slice(0, 10), no = 0;
            if (L.id) E.round(L.id, null); var bye = L.done ? L.done(S, p) : null;
            if (L.id && !L.done) { E.lesson(L.id, p, { name: L.log || '', laps: S.h.length, cnt: S.h[0][0], m: S.m }); no = E.lesson(L.id)[0]; } ding('end');
            $('.lx-p i').style.width = '100%'; $('.lx-c').hidden = true;
            show('end', '<h2 class="d">' + (bye ? bye[0] : no ? no + '회독 끝!' : '다시 풀기 끝!') + '</h2><p class="lx-ko">' + S.h.length + '바퀴 만에 ' + S.h[0][0] + '개 전부 맞았어요' + (bye && bye[1] ? '<br>' + bye[1] : '') + '</p><div class="lx-hs">' + S.h.map(function (h, i) { return '<div><span>' + (i + 1) + '바퀴<small>' + ROUND(i + 1) + '</small></span><i><b style="width:' + pct(h) + '%"></b></i><em>' + h[1] + ' / ' + h[0] + '</em></div>'; }).join('') + '</div>' +
                (hard.length ? '<div class="lx-l"><h3>많이 틀린 것</h3>' + hard.map(function (k) { var x = by[k]; return window.EnUI.row({ key: x.key, n: x.n, en: [x.en], ko: x.ko, au: HAN.test(x.en) ? '' : ref(x) }); }).join('') + '</div>' : ''));
            if (bye) { foot.innerHTML = btn('확인', 'data-out'); foot.querySelector('[data-out]').onclick = function () { quit(); after(); }; return; }
            foot.innerHTML = '<div class="lx-2">' + btn('목록', 'data-out', 'g') + btn(L.next ? L.mode === 'review' ? '더 풀기' : '다음 레슨' : no ? (no + 1) + '회독 시작' : '한 번 더', 'data-more') + '</div>';
            foot.querySelector('[data-out]').onclick = function () { quit(); after(); }; foot.querySelector('[data-more]').onclick = function () { quit(); after(L.next || L); };
        }
        step();
    }

    /* ========================================================================== 첫 화면 ========================================================================== */
    window.EnLearn = function (host, U, opt) {
        opt = opt || {}; var KEY = opt.key || 'en_part', UNIT = opt.unit || 'PART', parts = [], el = document.createElement('div'), P = 0; U.forEach(function (u) { if (parts.indexOf(u.part) < 0) parts.push(u.part); });
        try { P = +localStorage.getItem(KEY); } catch (e) {} if (parts.indexOf(P) < 0) P = parts[0];
        host.appendChild(el); var open = '';
        var mine = function () { return U.filter(function (u) { return u.part === P; }); }, whole = function () { return { id: 'p:' + P, items: mine().reduce(function (a, u) { return a.concat(u.items); }, []) }; };
        var fin = function (l) { return E.lesson(l.id) || l.items.every(function (x) { return E.get(x.key) > 1; }); };
        var lessons = function () { var o = []; mine().forEach(function (u) { u.groups.forEach(function (g) { g.lessons.forEach(function (l) { l.name = g.name || u.title; o.push(l); }); }); }); o.forEach(function (l, i) { l.no = i + 1; l.next = o[i + 1]; }); return o; };
        function due() {   // 틀린 것(X)만 다시 · 오래된 것부터 (날짜 맞춘 복습은 망각곡선 일정이 함)
            var l = []; mine().forEach(function (u) { u.items.forEach(function (x) { if (E.get(x.key) === 1) l.push([1, E.at(x.key), x, u]); }); }); return l.sort(function (a, b) { return a[1] - b[1]; });
        }
        var about = function () { var A1 = whole(); return { id: A1.id, name: UNIT + ' ' + P, keys: A1.items.map(function (x) { return x.key; }), word: A1.items.every(function (x) { return x.word; }) }; };
        function daily(more) {   // 오늘 할 것 (망각곡선) 시작 · 이어서
            var o = about(), T = EnPlan.now(o.id, o.keys, more), by = {}; if (!T) return EnPlan.choose(o, function () { draw(); daily(); }); whole().items.forEach(function (x) { by[x.key] = x; });
            if (!T.s.length) { var nx = EnPlan.coming(o.id, o.keys), can = !more && EnPlan.now(o.id, o.keys, 1).s.length; if (!can) return E.toast(nx ? '오늘은 끝 · 다음은 ' + nx.when : '다 끝냈어요');
                return ask(document.body, { title: '오늘 할 것은 끝났어요', sub: nx ? '다음은 ' + nx.when + ' · ' + nx.label : '', ok: ['', '쉬기'], no: ['more', '새 것 ' + EnPlan.now(o.id, o.keys, 1).cnt + '개 더 하기'] }, function (v) { if (v) daily(1); }); }
            if (!T.on) EnPlan.begin(o.id, T);
            go({ id: 'd:' + o.id, items: T.keys.map(function (k) { return by[k]; }).filter(Boolean), log: o.name, done: function (S, p) {
                EnPlan.finish(o.id, T, o.name, S, p); var nx = EnPlan.coming(o.id, o.keys); return [T.neu >= 0 ? T.neu + 1 + '일차 끝!' : '오늘 복습 끝!', nx ? '다음은 ' + nx.when + ' · ' + nx.label : '일정이 다 끝났어요'];
            } });
        }
        function go(l, mode) {
            var L = Object.assign({}, l, { mode: mode || l.mode || '' });
            if (mode === 'review') { var d = due().slice(0, 20); L = { items: d.map(function (x) { return x[2]; }), mode: 'review' }; if (due().length > 20) L.next = { again: 1 }; }
            if (L.mode === 'talk') { noTalk = false; L.next = null; L.id += ':t'; L.items = L.items.filter(function (x) { return x.say; }); }   // 말할 문장이 있는 것만
            if (!L.done) L.log = UNIT + ' ' + P + (/^p:/.test(L.id || '') ? ' 전체' : ' 레슨 ' + L.no) + (L.mode === 'talk' ? ' 말하기' : '');   // 학습 기록에 적을 이름
            var old = L.id && E.round(L.id), S = old && state(L), run = function () { lesson(L, next); };
            if (S && (S.h.length || S.q.length < S.n)) return ask(document.body, { title: '어디서부터 할까요?', sub: '저장한 진도 · ' + where(S), ok: ['go', '저장한 진도부터'], no: ['zero', '처음부터'] }, function (v) { if (v === 'zero') { L.was = old; E.round(L.id, null); } if (v) run(); });
            run();
            function next(more) { open = ''; draw(); if (!more) return; if (more.again) return go({}, 'review'); if (more.mode === 'review') return due().length && go({}, 'review'); go(more === L ? l : more, more === L ? mode : ''); }
        }
        function draw() {
            var o = about(), T1 = EnPlan.now(o.id, o.keys), TS = T1 && T1.on, nx = T1 && !T1.s.length ? EnPlan.coming(o.id, o.keys) : null;
            var l = lessons(), A1 = whole(), S = E.round(A1.id), no = (E.lesson(A1.id) || [0])[0] + 1, cur = l.find(function (x) { return !fin(x); }), d = due(), n = E.streak(), k = 0;
            el.innerHTML = window.EnUI.nav(parts.map(function (p) { return ['p' + p, p]; }), UNIT) + '<div class="bk-h"><h1>학습</h1><span class="lr-s' + (n ? '' : ' z') + '" title="연속 학습한 날">' + FIRE + n + '일</span>' + tap('lr-t', 'data-log', 'clock', '학습 기록') + tap('lr-t', 'data-reset', 'reset', '리셋') + tap('lr-t', 'data-set', 'tune', '설정') + '</div>' +
                '<div class="start"><div><h2>' + UNIT + ' ' + P + (T1 ? ' · ' + (T1.neu >= 0 ? T1.neu + 1 + '일차' : T1.s.length ? '복습' : '오늘 끝') : '') + '</h2><p>' + (!T1 ? '망각곡선대로 잊을 때쯤 다시 나와요' : T1.s.length ? T1.label + (TS ? ' · ' + TS.r + '바퀴 ' + ROUND(TS.r) : '') : nx ? '다음은 ' + nx.when + ' · ' + nx.label : '일정이 다 끝났어요') + '</p><div class="g">' +
                (T1 ? '<span>' + (TS ? TS.n - TS.q.length + ' / ' + TS.n : T1.s.length ? (T1.nw.length ? '새 것 ' + T1.nw.length : '') + (T1.nw.length && T1.cnt > T1.nw.length ? ' · ' : '') + (T1.cnt > T1.nw.length ? '복습 ' + (T1.cnt - T1.nw.length) : '') : '하루 ' + T1.p.n + '개') + '</span>' + tap('', 'data-size', 'pen', '하루 몇 개 바꾸기') : '<span>하루에 몇 개씩 할지 골라요</span>') +
                '</div><div class="pbar"><i style="width:' + (TS ? (TS.n - TS.q.length) / TS.n * 100 : T1 && !T1.s.length ? 100 : 0) + '%"></i></div></div><button type="button" class="pl" data-day aria-label="' + (TS ? '이어서 하기' : '시작') + '" title="' + (TS ? '이어서 하기' : '시작') + '">' + IC.play + '</button></div>' +
                '<div class="menu lr-m">' + (T1 ? '<button type="button" data-plan>' + IC.plan + '일정<span>1 · 3 · 7 · 14 · 30일째</span>' + IC.go + '</button>' : '') + '<button type="button" data-rev' + (d.length ? '' : ' disabled') + '>' + IC.again + '틀린 것만<span>' + (d.length || '없어요') + '</span>' + (d.length ? IC.go : '') + '</button>' +
                '<button type="button" data-go1>' + IC.list + UNIT + ' ' + P + ' 전체 회독<span>' + (S ? S.r + '바퀴 ' + (S.n - S.q.length) + ' / ' + S.n : no + '회독 · ' + A1.items.length + '개') + '</span>' + IC.go + '</button></div>' +
                mine().map(function (u) { return u.groups.map(function (g, gi) {
                    var gd = g.lessons.filter(fin).length;
                    return '<section class="lr-g">' + (gi ? '' : '<h2>' + esc(u.title) + '</h2>') + (g.name ? '<h3>' + esc(g.name) + '<small>' + gd + '/' + g.lessons.length + '</small></h3>' : '') + '<div class="lr-p">' + g.lessons.map(function (x) {
                        var r = fin(x), at = x === cur, o = open === x.id, dx = Math.round(Math.sin(k++ * Math.PI / 4) * 68);
                        return '<div class="lr-n' + (r ? ' done' : at ? ' at' : '') + '" style="--x:' + dx + 'px"><button type="button" data-l="' + x.no + '" aria-expanded="' + o + '" aria-label="레슨 ' + x.no + (r ? ' · 끝냄' : '') + '">' + (r ? IC.check : at ? IC.play : x.no) + '</button>' + (r && r[0] > 1 ? '<i>' + r[0] + '</i>' : '') + '</div>' + (o ? pop(x) : '');
                    }).join('') + '</div></section>';
                }).join(''); }).join('');
            el.querySelectorAll('[data-to]').forEach(function (b) { b.classList.toggle('on', b.dataset.to === 'p' + P); });
            if (window.siteDual && siteDual.lg) siteDual.lg().then(function (G) { if (G && G.ok && el.isConnected) G.scan(el); }).catch(function () {});
        }
        function pop(x) {
            var r = E.lesson(x.id), S = E.round(x.id); return '<div class="lr-b"><b>레슨 ' + x.no + '</b>' + (r ? '<em>' + r[0] + '회독</em>' : '') + (S ? '<em>' + where(S) + '</em>' : '') + '<ul>' + x.items.map(function (i) { return '<li><span>' + esc(i.en) + '</span>' + (E.get(i.key) ? '<u class="s' + E.get(i.key) + '">' + IC[['', 'x', 'arrow', 'check'][E.get(i.key)]] + '</u>' : '') + '</li>'; }).join('') + '</ul><div>' + (x.items.some(function (i) { return i.say; }) ? '<button type="button" data-talk="' + x.no + '">' + IC.mic + '말하기만</button>' : '') + '<button type="button" class="on" data-start="' + x.no + '">' + IC.play + (S ? '이어서' : r ? (r[0] + 1) + '회독' : '시작') + '</button></div></div>';
        }
        el.addEventListener('click', function (e) {
            var q = function (s) { return e.target.closest(s); }, b, l;
            if ((b = q('[data-to]'))) { P = +b.dataset.to.slice(1); open = ''; try { localStorage.setItem(KEY, P); } catch (er) {} warm(); draw(); return window.scrollTo(0, 0); }
            if (q('[data-set]')) return prefs(document.body);
            if (q('[data-log]')) return window.EnLog.open();
            if (q('[data-reset]')) {
                var scope = function (name, ps) {
                    var us = U.filter(function (u) { return ps.indexOf(u.part) >= 0; }), ids = ps.map(function (p) { return 'p:' + p; }); us.forEach(function (u) { u.groups.forEach(function (g) { g.lessons.forEach(function (l) { ids.push(l.id); }); }); });
                    return { name: name, keys: us.reduce(function (a, u) { return a.concat(u.items.map(function (x) { return x.key; })); }, []), ids: ids.concat(ids.map(function (i) { return i + ':t'; }), ps.map(function (p) { return 'd:p:' + p; })) };
                };
                return window.EnLog.reset({ title: '학습', scopes: [scope(UNIT + ' ' + P, [P]), scope('전체', parts)], whats: [['전부', [1, 2, 3], 1], ['진도만', [], 1], ['표시만', [1, 2, 3]]] });
            }
            if (q('[data-day]')) return daily(); if (q('[data-size]')) return EnPlan.choose(about(), draw); if (q('[data-plan]')) return EnPlan.show(about());
            if (q('[data-go1]')) return go(whole());
            if (q('[data-rev]')) return due().length && go({}, 'review');
            if ((b = q('[data-start], [data-talk]'))) { l = lessons()[+(b.dataset.start || b.dataset.talk) - 1]; return go(l, b.dataset.talk ? 'talk' : ''); }
            if ((b = q('[data-l]'))) { l = lessons()[+b.dataset.l - 1]; open = open === l.id ? '' : l.id; draw(); var n = el.querySelector('.lr-b'); if (n) n.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
        });
        function warm() { mine().forEach(function (u) { if (u.mp3) A.warm(u.mp3); }); }
        warm(); draw(); E.on(host, function () { if (!document.documentElement.classList.contains('lx-on')) draw(); });
    };
    window.EnLearn.prefs = prefs; window.EnLearn.ask = ask; window.EnLearn.rows = ROWS; window.EnLearn.chunk = chunk; window.EnLearn.HAN = HAN;
    window.EnLearn.test = { match: match, norm: norm, kind: kind, state: state, tiles: tiles, part: part };
})();
