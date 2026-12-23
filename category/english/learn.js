/* ==========================================================================
   learn.js — 학습 화면 (#cb-learn · window.EnLearn · book-ui.js 가 부름) · 모양 learn.css
   --------------------------------------------------------------------------
   · 첫 화면 = PART 별 레슨 길 (동그라미) + 이어서 학습 · 복습 / 레슨 = 화면 가득 (.lx) 한 문제씩 → 결과
   · 재료 = 포켓북 원문 (EnBook) · 소리 = 진짜 음원 (EnAudio 의 그 줄 구간 · 없으면 기기 음성) · 기록 = EnStudy (X · 화살표 · 체크 = 포켓북 · 영어단어와 같은 자리)
   · 문제 종류 = STEPS 에 하나씩: learn 익히기 · speak 따라 말하기 · recall 안 보고 말하기 · order 순서 배열 · hear 듣고 배열 · blank 빈칸 · pick 뜻 · pickEn 영어 · catch 듣고 뜻 · match 짝
       새 종류 = STEPS 에 { q: 안내 글, html(s), on(s, done) } 더하고 plan() 에 넣기 · done(맞았는지, {answer, note})
   · 말하기 채점 = 기기 음성 인식 (webkitSpeechRecognition · 들린 단어를 원문과 맞춰 봄 match()) · 안 되는 기기(웹앱 등)는 녹음해서 원어민과 번갈아 듣기
   · 끝나면: 한 번도 안 틀림 → 한 칸 위 (새 것 = 화살표, 복습에서 또 맞으면 체크) · 틀림 → X / 복습 = X 전부 · 화살표 20시간 뒤 · 체크 7일 뒤
   · 메인 책도 붙일 땐 units() 가 같은 모양 [{ part, title, groups:[{ name, lessons:[{ id, items }] }] }] 을 돌려주면 됨
   ========================================================================== */
(function () {
    if (window.EnLearn) return;
    var E = window.EnStudy, IC = E.IC, esc = E.esc, A = window.EnAudio, DAY = 86400, KEY = 'en_part';
    var now = function () { return Math.floor(Date.now() / 1000); };
    var mix = function (a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), x = a[i]; a[i] = a[j]; a[j] = x; } return a; };
    var some = function (a) { return a[Math.floor(Math.random() * a.length)]; };
    var tap = function (cls, attrs, ic, label) { return window.EnUI.btn(cls, attrs, ic, label); };
    var FIRE = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12.600 2.300c.5 3.200-1.100 4.700-2.700 6.500C8.300 10.600 6 12.500 6 15.700A6.100 6.100 0 0 0 12.100 22 6 6 0 0 0 18.200 16c0-3.500-1.800-5.200-2.600-7.300-.9 1-1.300 1.700-1.500 2.800-1.300-2.300.4-5.900-1.500-9.200z"/></svg>';

    /* ---------------- 재료: 포켓북 → 레슨 ---------------- */
    function chunk(a, n) { var k = Math.max(1, Math.round(a.length / n)), o = [], i = 0; for (var j = 0; j < k; j++) { var m = Math.ceil((a.length - i) / (k - j)); o.push(a.slice(i, i + m)); i += m; } return o.filter(function (x) { return x.length; }); }
    var HAN = /[가-힣\[\]~～]|\bp\.p\./;
    function units(B) {
        return B.pocket.map(function (s) {
            var U = { part: s.part, title: s.title, sub: s.sub, kind: s.kind, mp3: s.mp3, items: [], groups: [] };
            s.groups.forEach(function (g) {
                var l = [], ask = null, last = null;
                g.rows.forEach(function (r) {
                    if (r.head) { ask = { en: r.en[0] || '', ko: r.ko }; return; }
                    if (r.ex) { if (last && !last.say) { last.say = r.en.join(' '); last.sayAu = 'tts:' + last.say; } return; }   // 템플릿 예문 = 말하기 연습 문장
                    if (!r.key || !r.en[0]) return;
                    var tpl = s.kind === 'tpl', en = tpl ? r.en[0] : r.en.join(s.kind === 'words' ? ' / ' : ' '), x = last = { key: r.key, n: r.n, word: s.kind === 'words', en: en, more: tpl ? r.en.slice(1) : [], ko: r.full || r.ko, tip: r.full ? r.ko : '', au: r.au || 'tts:' + en, ask: ask, tag: r.tag || '' };
                    if (!HAN.test(en) && !/ \/ /.test(en)) { x.say = en; x.sayAu = x.au; }
                    l.push(x);
                });
                if (!l.length) return; U.items = U.items.concat(l);
                U.groups.push({ name: g.name, lessons: chunk(l, s.kind === 'words' ? 6 : s.kind === 'pat' ? 5 : 4).map(function (it) { return { id: 'l:' + it[0].key, items: it, unit: U }; }) });
            });
            return U;
        }).filter(function (U) { return U.items.length; });
    }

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
    function prefs(host) {   // 학습 설정 창: 소리 자동 재생 (기본 꺼짐) · 빠르기
        var d = document.createElement('div'); d.className = 'lx-set bk'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', '학습 설정');
        d.innerHTML = '<div><button type="button" class="r" role="switch" data-auto aria-checked="' + auto + '"><span><b>소리 자동 재생</b><small>끄면 스피커를 누를 때만 나와요</small></span><i></i></button><div class="r"><b>빠르기</b>' + rates() + '</div>' + (window.StudyTool && StudyTool.view ? '<button type="button" class="r" data-vw><span><b>보기 설정</b><small>책 글자 크기 · 굵기 · 색 · 글꼴 · 간격</small></span><em>›</em></button>' : '') + '</div>';
        d.addEventListener('click', function (e) { var b = e.target.closest('[data-auto]'); if (e.target.closest('[data-vw]')) { d.remove(); return StudyTool.view(); } if (b) { auto = !auto; b.setAttribute('aria-checked', auto); try { localStorage.setItem('en_lauto', auto ? '1' : ''); } catch (er) {} } else if (e.target === d) { d.classList.add('out'); setTimeout(function () { d.remove(); }, 200); } });
        host.appendChild(d);
    }
    var noTalk = false;   // '지금은 말하기 어려워요' (새로 열 때까지)
    function plan(items, mode) {   // 문제 순서: 익히기 → 바로 써 보기 → 섞어서 → 안 보고 말하기
        var o = [], add = function (t, x) { o.push({ t: t, x: x }); }, can = function (x) { return x.say && !noTalk; }, own = function (x) { return can(x) && x.say === x.en; };   // own: 뜻만 보고 말할 수 있는 것 (템플릿 예문은 뜻이 없어서 따라 말하기만)
        if (mode === 'talk') { items.forEach(function (x) { if (x.say) { add('speak', x); } }); mix(items).forEach(function (x) { if (x.say === x.en) add('recall', x); }); return o; }
        if (mode === 'review') { mix(items).forEach(function (x) { add(x.word ? some(['pick', 'pickEn', 'catch']) : some(['blank', 'order', 'hear']), x); }); mix(items).forEach(function (x) { add(own(x) ? 'recall' : x.word ? 'pickEn' : 'order', x); }); return o; }
        if (items[0].word) {
            chunk(items, 3).forEach(function (g) { var k = mix(['pick', 'catch', 'pickEn']); g.forEach(function (x) { add('learn', x); }); mix(g).forEach(function (x, i) { add(k[i % 3], x); }); });
            if (items.length > 3) o.push({ t: 'match', x: items[0], l: mix(items).slice(0, 5) });
            mix(items).filter(own).slice(0, 3).forEach(function (x, i) { add(i ? 'recall' : 'speak', x); }); mix(items).slice(0, noTalk ? 3 : 1).forEach(function (x) { add('pickEn', x); });
            return o;
        }
        chunk(items, 2).forEach(function (g) {
            g.forEach(function (x) { add('learn', x); if (can(x)) add('speak', x); });
            mix(g).forEach(function (x, i) { add(i % 2 ? 'blank' : 'order', x); });
        });
        mix(items).slice(0, 2).forEach(function (x) { add('hear', x); });
        mix(items).forEach(function (x) { add(own(x) ? 'recall' : 'blank', x); });
        return o;
    }

    function lesson(L, after) {   // L { id, items, unit, name, mode }
        var pool = L.unit ? L.unit.items : L.items, todo = plan(L.items, L.mode).map(function (q) { if (q.t === 'hear' && HAN.test(q.x.en)) q.t = 'order'; return q; }), good = 0, miss = {}, said = 0, tries = 0, right = 0, run = 0, t0 = Date.now(), mic = null, cur = null, phase = 'ask', myUrl = '', timers = [];
        var lx = document.createElement('div'); lx.className = 'lx bk'; lx.setAttribute('role', 'dialog'); lx.setAttribute('aria-modal', 'true'); lx.setAttribute('aria-label', '레슨'); lx.tabIndex = -1;
        lx.innerHTML = '<div class="lx-h">' + tap('', 'data-x', 'x', '그만하기') + '<div class="lx-p" role="progressbar" aria-label="진행" aria-valuemin="0" aria-valuemax="100"><i></i></div><span class="lx-c" hidden></span>' + tap('', 'data-set', 'tune', '설정') + '</div><div class="lx-b"></div><div class="lx-f"></div>';
        document.body.appendChild(lx); document.documentElement.classList.add('lx-on'); lx.focus({ preventScroll: true });
        var $ = function (s) { return lx.querySelector(s); }, body = $('.lx-b'), foot = $('.lx-f'), later = function (f, ms) { timers.push(setTimeout(f, ms)); };
        var hush = function () { timers.forEach(clearTimeout); timers = []; if (mic) mic.kill(); mic = null; if (A.brief()) A.stop(); };
        A.pace(speed);
        function quit() { hush(); A.pace(0); if (myUrl) URL.revokeObjectURL(myUrl); document.removeEventListener('keydown', keys, true); window.removeEventListener('hashchange', quit); document.documentElement.classList.remove('lx-on'); lx.classList.add('out'); setTimeout(function () { lx.remove(); }, 260); }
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
                tried++; var pct = Math.round(r.score * 100), ok = r.score >= .7; paint(r, true); tries++; if (r.score > (s.best || 0)) s.best = r.score;
                if (ok || tried > 2) { if (ok) said++; msg(''); say.classList.add('open'); return done(ok || !blind, { say: 1, answer: ok ? '' : t, note: ok ? (pct >= 95 ? '완벽해요' : pct >= 85 ? '아주 좋아요' : '좋아요') + ' · ' + pct + '%' : '괜찮아요, 다음에 또 해 봐요', soft: !ok && !blind }); }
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
                if (e.target.closest('[data-skip]')) { if (mic) mic.kill(); mic = null; say.classList.add('open'); return done(!blind, { answer: t, note: blind ? '' : '넘어갈게요', soft: !blind }); }
                if (e.target.closest('[data-mute]')) { noTalk = true; E.toast('이번엔 말하기를 빼고 할게요'); todo = todo.map(function (q) { return /speak|recall/.test(q.t) ? q.t === 'speak' ? null : { t: q.x.word ? 'pickEn' : 'order', x: q.x } : q; }).filter(Boolean); hush(); return step(); }
            }
            pad(''); foot.onclick = act;
            return p;
        }
        var mode = function () { return navigator.standalone || matchMedia('(display-mode: standalone)').matches ? 'standalone' : ''; };

        /* ---------------- 문제 종류 ---------------- */
        var STEPS = {
            learn: { q: '새로 배워요', on: function (s) {
                var x = s.x; body.insertAdjacentHTML('beforeend', '<div class="lx-w' + (x.en.length > 26 ? ' s' : '') + '">' + esc(x.en) + x.more.map(function (m) { return '<small>' + esc(m) + '</small>'; }).join('') + '</div>' + ko(x) + (x.tip ? '<p class="lx-tip">' + esc(x.tip) + '</p>' : '') + (x.say && x.say !== x.en ? '<p class="lx-ex"><b>예</b>' + esc(x.say) + '</p>' : '') + ears(x, 'lg', x.say && x.say !== x.en));
                foot.innerHTML = btn('계속', 'data-next'); phase = 'told'; good++; voice(x, x.say && x.say !== x.en);
            } },
            pick: { q: '무슨 뜻일까요?', on: function (s, done) { var x = s.x; body.insertAdjacentHTML('beforeend', '<div class="lx-w">' + esc(x.en) + '</div>' + ears(x)); choose(s, mix(others(x, function (y) { return y.ko; }, 3).map(function (y) { return y.ko; }).concat(x.ko)), x.ko, done); voice(x); } },
            pickEn: { q: '영어로 고르세요', on: function (s, done) { var x = s.x; body.insertAdjacentHTML('beforeend', '<div class="lx-w k">' + esc(x.ko) + '</div>'); choose(s, mix(others(x, function (y) { return y.en; }, 3).map(function (y) { return y.en; }).concat(x.en)), x.en, function (ok, d) { voice(x); done(ok, d); }); } },
            catch: { q: '듣고 뜻을 고르세요', on: function (s, done) { var x = s.x; body.insertAdjacentHTML('beforeend', ears(x, 'xl')); choose(s, mix(others(x, function (y) { return y.ko; }, 3).map(function (y) { return y.ko; }).concat(x.ko)), x.ko, done, x.en + ' — ' + x.ko); voice(x); } },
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
            match: { q: '짝을 맞춰 보세요', on: function (s, done) {
                var l = s.l, sel = null, left = l.length, bad = 0, col = function (f, k) { return '<div>' + mix(l.map(function (x, i) { return i; })).map(function (i) { return '<button type="button" data-k="' + k + '" data-i="' + i + '">' + esc(f(l[i])) + '</button>'; }).join('') + '</div>'; };
                body.insertAdjacentHTML('beforeend', '<div class="lx-x">' + col(function (x) { return x.en; }, 'e') + col(function (x) { return x.ko; }, 'k') + '</div>');
                $('.lx-x').onclick = function (e) {
                    var b = e.target.closest('button'); if (!b || b.classList.contains('ok') || phase !== 'ask') return; if (b.dataset.k === 'e') voice(l[+b.dataset.i]);
                    if (!sel || sel.dataset.k === b.dataset.k) { if (sel) sel.classList.remove('sel'); sel = sel === b ? null : b; if (sel) b.classList.add('sel'); return; }
                    var a = sel; sel = null; a.classList.remove('sel');
                    if (a.dataset.i === b.dataset.i) { [a, b].forEach(function (n) { n.classList.add('ok'); }); if (!--left) later(function () { done(true, { note: bad ? '' : '한 번에 다 맞혔어요' }); }, 350); }
                    else { bad++; miss[l[+a.dataset.i].key] = miss[l[+a.dataset.i].key] || .5; [a, b].forEach(function (n) { n.classList.remove('no'); void n.offsetWidth; n.classList.add('no'); }); later(function () { [a, b].forEach(function (n) { n.classList.remove('no'); }); }, 450); }
                };
            } },
            speak: { q: '따라 말해 보세요', on: function (s, done) { body.insertAdjacentHTML('beforeend', chip(s.x)); voice(s.x, 1, talk(s, done, false)); } },
            recall: { q: '영어로 말해 보세요', on: function (s, done) { body.insertAdjacentHTML('beforeend', chip(s.x) + '<div class="lx-w k">' + esc(s.x.ko) + '</div>'); talk(s, done, true); } }
        };

        /* ---------------- 진행 ---------------- */
        function bar() { var all = good + todo.length + (cur && phase === 'ask' ? 1 : 0), v = all ? good / all * 100 : 100; $('.lx-p i').style.width = Math.max(3, v) + '%'; $('.lx-p').setAttribute('aria-valuenow', Math.round(v)); }
        function step() {
            hush(); run++; foot.onclick = null; foot.className = 'lx-f'; if (!todo.length) return result();
            cur = todo.shift(); phase = 'ask'; var me = run, T = STEPS[cur.t];
            body.className = 'lx-b'; void body.offsetWidth; body.className = 'lx-b in t-' + cur.t; body.scrollTop = 0; foot.innerHTML = '';
            body.innerHTML = '<h2 class="lx-q">' + (cur.back ? '<small>다시 한번</small>' : '') + T.q + '</h2>' + (cur.t === 'learn' ? chip(cur.x) : '');
            T.on(cur, function (ok, d) { if (me === run && phase === 'ask') told(ok, d || {}); }); bar();
        }
        var PRAISE = ['맞았어요', '좋아요', '정확해요', '잘했어요'];
        function told(ok, d) {   // 채점 → 아래 알림 + 계속
            phase = 'told'; if (mic) mic.kill(); mic = null; var x = cur.x, multi = cur.t === 'match'; foot.onclick = null;
            if (!multi) E.quiz(ok);
            if (ok) { good++; if (!d.soft) right++; var c = $('.lx-c'); if (!d.soft) { if (right > 2) { c.hidden = false; c.innerHTML = FIRE + right; c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop'); } ding('ok'); } }
            else { right = 0; $('.lx-c').hidden = true; miss[x.key] = 1; if (cur.t === 'recall' && cur.back) good++; else todo.push({ t: cur.t, x: x, l: cur.l, back: 1 }); ding('no'); }   // 말하기는 두 번까지만 다시
            if (ok && cur.hint === 2) miss[x.key] = miss[x.key] || .5;   // 답을 듣고 말한 건 '다시 볼 것'
            foot.className = 'lx-f ' + (ok ? 'ok' : 'no');
            foot.innerHTML = '<div class="lx-t" role="status">' + IC[ok ? 'check' : 'x'] + '<div><b>' + esc(ok ? d.note || some(PRAISE) : '정답') + '</b>' + (!ok ? '<p>' + esc(d.answer) + '</p>' : /order|hear|blank/.test(cur.t) ? '<p>' + esc(d.answer) + '</p>' + (d.sub ? '<p>' + esc(d.sub) + '</p>' : '') : '') + '</div></div>' + btn('계속', 'data-next');
            bar();
        }
        lx.addEventListener('click', function (e) {
            if (e.target.closest('[data-next]')) return step();
            if (mic && e.target.closest('[data-au]')) return e.stopPropagation();   // 말하는 중엔 소리 안 틂
            if (e.target.closest('[data-set]')) return prefs(lx);
            if (e.target.closest('[data-x]')) return leave();
        });
        function leave() { if (!cur || phase === 'end' || good < 2) { save(true); quit(); return after(); } hush(); foot.onclick = null; phase = 'told'; foot.className = 'lx-f'; foot.innerHTML = '<div class="lx-t"><div><b>그만할까요?</b><p>틀린 것만 기록해 둬요</p></div></div><div class="lx-2">' + btn('나가기', 'data-out', 'g') + btn('계속하기', 'data-stay') + '</div>'; var c = cur; foot.querySelector('[data-stay]').onclick = function () { todo.unshift(c); step(); }; foot.querySelector('[data-out]').onclick = function () { save(true); quit(); after(); }; }
        function keys(e) {
            if (!lx.isConnected) return; if (e.key === 'Escape') { e.preventDefault(); return leave(); }
            if (e.key === 'Enter' && !e.target.closest('button')) { var b = foot.querySelector('.lx-go:not(.g):not([disabled])') || foot.querySelector('[data-mic]'); if (b) { e.preventDefault(); b.click(); } }
            if (/^[1-4]$/.test(e.key) && phase === 'ask') { var o = body.querySelector('[data-o="' + (e.key - 1) + '"]'); if (o) o.click(); }
        }
        document.addEventListener('keydown', keys, true); window.addEventListener('hashchange', quit);

        /* ---------------- 결과 ---------------- */
        var saved = false;
        function save(part) {   // 중간에 나가면 틀린 것만
            if (saved) return; saved = true;
            L.items.forEach(function (x) { var s = E.get(x.key), m = miss[x.key], v = m === 1 ? 1 : part ? 0 : m ? Math.max(2, Math.min(s, 2)) : s < 2 ? 2 : L.mode === 'talk' ? s : 3; if (v && (v !== s || !part)) E.set(x.key, v); });
        }
        function result() {
            phase = 'end'; cur = null; save(); var bad = L.items.filter(function (x) { return miss[x.key]; }), pct = Math.round((1 - bad.length / L.items.length) * 100), sec = Math.round((Date.now() - t0) / 1000);
            if (L.id && L.mode !== 'talk') E.lesson(L.id, pct); ding('end'); var n = E.streak();
            $('.lx-p i').style.width = '100%'; $('.lx-c').hidden = true;
            body.className = 'lx-b in t-end';
            body.innerHTML = '<div class="lx-ring" style="--p:' + pct + '"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="44"/><circle cx="50" cy="50" r="44" pathLength="100"/></svg><b>' + pct + '<small>%</small></b></div><h2>' + (pct === 100 ? '하나도 안 틀렸어요' : pct >= 60 ? '잘했어요' : '한 번 더 하면 외워져요') + '</h2>' +
                '<div class="lx-n"><span><b>' + Math.floor(sec / 60) + ':' + ('0' + sec % 60).slice(-2) + '</b>시간</span><span><b>' + said + '</b>말한 문장</span><span><b class="f">' + FIRE + n + '일</b>연속</span></div>' +
                '<div class="lx-l">' + (bad.length ? '<h3>다시 볼 것</h3>' : '') + (bad.length ? bad : L.items).map(function (x) { return window.EnUI.row({ key: x.key, n: x.n, en: [x.en], ko: x.ko, au: HAN.test(x.en) ? '' : ref(x) }); }).join('') + '</div>';
            foot.className = 'lx-f'; foot.innerHTML = '<div class="lx-2">' + btn('목록', 'data-out', 'g') + btn(L.next ? '다음 레슨' : '한 번 더', 'data-more') + '</div>';
            foot.querySelector('[data-out]').onclick = function () { quit(); after(); }; foot.querySelector('[data-more]').onclick = function () { quit(); after(L.next || L); };
        }
        step();
    }

    /* ========================================================================== 첫 화면 ========================================================================== */
    window.EnLearn = function (host, B) {
        var U = units(B), parts = [], el = document.createElement('div'), P = 0; U.forEach(function (u) { if (parts.indexOf(u.part) < 0) parts.push(u.part); });
        try { P = +localStorage.getItem(KEY); } catch (e) {} if (parts.indexOf(P) < 0) P = parts[0];
        host.appendChild(el); var open = '';
        var mine = function () { return U.filter(function (u) { return u.part === P; }); };
        var lessons = function () { var o = []; mine().forEach(function (u) { u.groups.forEach(function (g) { g.lessons.forEach(function (l) { l.name = g.name || u.title; o.push(l); }); }); }); o.forEach(function (l, i) { l.no = i + 1; l.next = o[i + 1]; }); return o; };
        function due() {   // 복습: X 전부 → 화살표(20시간 뒤) → 체크(7일 뒤)
            var t = now(), l = []; mine().forEach(function (u) { u.items.forEach(function (x) { var s = E.get(x.key), a = t - E.at(x.key); if (s === 1 || s === 2 && a > 20 * 3600 || s === 3 && a > 7 * DAY) l.push([s, -a, x, u]); }); });
            return l.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
        }
        function go(l, mode) {
            var L = Object.assign({}, l, { mode: mode || l.mode || '' });
            if (mode === 'review') { var d = due().slice(0, 8); L = { items: d.map(function (x) { return x[2]; }), unit: d[0][3], mode: 'review' }; if (due().length > 8) L.next = { again: 1 }; }
            if (L.mode === 'talk') { noTalk = false; L.next = null; }
            lesson(L, function (more) { open = ''; draw(); if (!more) return; if (more.again) return go({}, 'review'); go(more, more === l || more.mode === 'review' ? more.mode : ''); });
        }
        function draw() {
            var l = lessons(), done = l.filter(function (x) { return E.lesson(x.id); }).length, cur = l.find(function (x) { return !E.lesson(x.id); }), d = due(), n = E.streak(), T = E.day(), k = 0, today = 0;
            mine().forEach(function (u) { u.items.forEach(function (x) { if (E.get(x.key) && E.day(E.at(x.key)) === T) today++; }); });
            el.innerHTML = window.EnUI.nav(parts.map(function (p) { return ['p' + p, p]; }), 'PART') + '<div class="bk-h"><h1>학습</h1><span class="lr-s' + (n ? '' : ' z') + '" title="연속 학습한 날">' + FIRE + n + '일</span>' + tap('lr-t', 'data-set', 'tune', '설정') + '</div>' +
                '<div class="start"><div><h2>' + (cur ? 'PART ' + P + ' · 레슨 ' + cur.no : 'PART ' + P + ' 다 했어요') + '</h2><p>' + esc(cur ? cur.name : '복습으로 굳혀 봐요') + '</p><div class="g"><span>' + done + ' / ' + l.length + ' 레슨 · 오늘 ' + today + '개</span></div><div class="pbar"><i style="width:' + done / l.length * 100 + '%"></i></div></div>' + (cur ? '<button type="button" class="pl" data-go1 aria-label="이어서 학습" title="이어서 학습">' + IC.play + '</button>' : '') + '</div>' +
                '<div class="menu lr-m"><button type="button" data-rev' + (d.length ? '' : ' disabled') + '>' + IC.again + '복습<span>' + (d.length || '지금은 없어요') + '</span>' + (d.length ? IC.go : '') + '</button></div>' +
                mine().map(function (u) { return u.groups.map(function (g, gi) {
                    var gd = g.lessons.filter(function (x) { return E.lesson(x.id); }).length;
                    return '<section class="lr-g">' + (gi ? '' : '<h2>' + esc(u.title) + '</h2>') + (g.name ? '<h3>' + esc(g.name) + '<small>' + gd + '/' + g.lessons.length + '</small></h3>' : '') + '<div class="lr-p">' + g.lessons.map(function (x) {
                        var r = E.lesson(x.id), at = x === cur, o = open === x.id, dx = Math.round(Math.sin(k++ * Math.PI / 4) * 68);
                        return '<div class="lr-n' + (r ? ' done' : at ? ' at' : '') + '" style="--x:' + dx + 'px"><button type="button" data-l="' + x.no + '" aria-expanded="' + o + '" aria-label="레슨 ' + x.no + (r ? ' · 끝냄' : '') + '">' + (r ? IC.check : at ? IC.play : x.no) + '</button>' + (r && r[1] === 100 ? '<i>100</i>' : '') + '</div>' + (o ? pop(x, r) : '');
                    }).join('') + '</div></section>';
                }).join(''); }).join('');
            el.querySelectorAll('[data-to]').forEach(function (b) { b.classList.toggle('on', b.dataset.to === 'p' + P); });
            if (window.siteDual && siteDual.lg) siteDual.lg().then(function (G) { if (G && G.ok && el.isConnected) G.scan(el); }).catch(function () {});
        }
        function pop(x, r) {
            return '<div class="lr-b"><b>레슨 ' + x.no + '</b>' + (r ? '<em>' + r[0] + '번 · 최고 ' + r[1] + '%</em>' : '') + '<ul>' + x.items.map(function (i) { return '<li><span>' + esc(i.en) + '</span>' + (E.get(i.key) ? '<u class="s' + E.get(i.key) + '">' + IC[['', 'x', 'arrow', 'check'][E.get(i.key)]] + '</u>' : '') + '</li>'; }).join('') + '</ul><div>' + (x.items.some(function (i) { return i.say; }) ? '<button type="button" data-talk="' + x.no + '">' + IC.mic + '말하기만</button>' : '') + '<button type="button" class="on" data-start="' + x.no + '">' + IC.play + (r ? '다시 하기' : '시작') + '</button></div></div>';
        }
        el.addEventListener('click', function (e) {
            var q = function (s) { return e.target.closest(s); }, b, l;
            if ((b = q('[data-to]'))) { P = +b.dataset.to.slice(1); open = ''; try { localStorage.setItem(KEY, P); } catch (er) {} warm(); draw(); return window.scrollTo(0, 0); }
            if (q('[data-set]')) return prefs(document.body);
            if (q('[data-go1]')) return go(lessons().find(function (x) { return !E.lesson(x.id); }));
            if (q('[data-rev]')) return due().length && go({}, 'review');
            if ((b = q('[data-start], [data-talk]'))) { l = lessons()[+(b.dataset.start || b.dataset.talk) - 1]; return go(l, b.dataset.talk ? 'talk' : ''); }
            if ((b = q('[data-l]'))) { l = lessons()[+b.dataset.l - 1]; open = open === l.id ? '' : l.id; draw(); var n = el.querySelector('.lr-b'); if (n) n.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
        });
        function warm() { mine().forEach(function (u) { if (u.mp3) A.warm(u.mp3); }); }
        warm(); draw(); E.on(host, function () { if (!document.documentElement.classList.contains('lx-on')) draw(); });
    };
    window.EnLearn.prefs = prefs;
    window.EnLearn.test = { match: match, norm: norm, units: units, plan: plan, tiles: tiles, part: part };
})();
