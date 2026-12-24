/* ==========================================================================
   words.js — 영어단어 화면 (window.EnWords · book-ui.js 가 부름) · 모양 book.css
   --------------------------------------------------------------------------
   · 탭 = 책 단어(포켓북 PART 1 · 자리 pb:1:<번호>) / 모르는 단어(공부 툴바 · 메인 책 길게 누르기로 모은 것 · 자리 w:<id>)
   · 화면: home(시작 카드 · 목록) → sort(분류) · quiz(테스트) · list(모아보기) · marks(북마크) · dict(사전) · talk(발음 연습) · 뒤로 = home
   · 테스트 = X · 화살표 위주 + 체크 가끔(20%) · 맞히면 한 칸 위, 틀리면 X
     문제 종류는 TYPES 에 하나씩 (화면 quiz = choice 뜻 4개 중 고르기 · write = 뜻 보고 영어로 쓰기: 글자 칸 · 힌트 한 글자씩(쓰면 표시는 그대로 · 절반 넘게 쓰면 틀림) · 틀리면 '다음' 눌러야 넘어감)
     write 는 입력 칸을 문제마다 새로 안 만듦 (새로 만들면 아이폰 자판이 닫힘 · 닫힌 뒤엔 코드로 다시 못 엶)
   ========================================================================== */
(function () {
    if (window.EnWords) return;
    var E = window.EnStudy, IC = E.IC, esc = E.esc, N = 20;
    var mix = function (a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), x = a[i]; a[i] = a[j]; a[j] = x; } return a; };
    var pick = function (a, n) { return mix(a).slice(0, n); };

    window.EnWords = function (host, B) {
        var el = document.createElement('div'), btn = window.EnUI.btn, tab = 'book', view = 'home', stopRec = null;
        try { tab = sessionStorage.getItem('en_wtab') || 'book'; } catch (e) {}
        host.appendChild(el);

        /* ---------------- 단어 모으기 ---------------- */
        var book = [];
        B.pocket.filter(function (s) { return s.kind === 'words'; }).forEach(function (s) { s.groups.forEach(function (g) { g.rows.forEach(function (r) { if (r.key) book.push({ key: r.key, n: r.n, w: r.en.join(' / '), ko: r.ko, au: r.au, src: g.name || '' }); }); }); });
        function mine() { return E.words().map(function (w) { return { key: 'w:' + w.id, id: w.id, w: w.w, ko: w.mean || B.dict[w.w.toLowerCase()] || '', au: 'tts:' + w.w, src: w.ctx || '' }; }); }
        function items() { return tab === 'book' ? book : mine(); }
        var by = function (l, s) { return l.filter(function (x) { return E.get(x.key) === s; }); };
        var today = function (l) { var d = E.day(); return l.filter(function (x) { return E.get(x.key) && E.day(E.at(x.key)) === d; }).length; };
        var row = function (x, more) { return window.EnUI.row({ key: x.key, id: x.id, n: x.n, en: [x.w], ko: x.ko || '뜻 없음', au: x.au, more: more }); };

        /* ---------------- 틀 ---------------- */
        function go(v, arg) { if (stopRec) stopRec(); if (window.EnAudio.brief()) window.EnAudio.stop(); view = v; el.onclick = null; el.onkeydown = null; VIEWS[v](arg); if (v !== 'home') window.scrollTo(0, 0); }
        var head = function (t, em, r) { return '<div class="bk-top" style="height:20px"></div><div class="vh">' + btn('', 'data-home', 'back', '뒤로') + '<h2>' + esc(t) + '</h2>' + (em != null ? '<em>' + em + '</em>' : '') + (r ? '<span class="r">' + r + '</span>' : '') + '</div>'; };
        el.addEventListener('click', function (e) { if (e.target.closest('[data-home]')) { e.stopImmediatePropagation(); go('home'); } }, true);
        var line = function (i, n) { return '<div class="line"><i style="width:' + (n ? i / n * 100 : 0) + '%"></i></div>'; };
        var VIEWS = {};

        // 망각곡선 하루 학습 (학습 화면 PART 1 과 같은 일정) 한 줄
        var W1 = B.pocket.find(function (s) { return s.kind === 'words'; }), PID = W1 ? 'p:' + W1.part : '';
        function daily() { if (!PID) return ''; var T = window.EnPlan.now(PID, book.map(function (x) { return x.key; })); return '<button type="button" data-daily>' + IC.plan + '오늘 학습<span>' + (!T ? '하루 몇 개 고르기' : T.s.length ? (T.neu >= 0 ? T.neu + 1 + '일차 · ' : '복습 · ') + T.label : '끝') + '</span>' + IC.go + '</button>'; }
        VIEWS.home = function () {
            var l = items(), un = tab === 'mine', g = E.goal(), t = today(l), li = function (v, ic, name, n, cls) { return '<button type="button" class="' + (cls || '') + '" data-v="' + v + '">' + IC[ic] + name + '<span>' + (n == null ? '' : n) + '</span>' + IC.go + '</button>'; };
            el.innerHTML = '<div class="bk-top" style="height:20px"></div><div class="bk-h"><h1>영어단어</h1><span class="r sm">' + btn('', 'data-reset', 'reset', '리셋') + '</span></div>' +
                '<div class="wt" role="tablist"><button type="button" role="tab" data-tab="book" aria-selected="' + !un + '"' + (un ? '' : ' class="on"') + '>책 단어</button><button type="button" role="tab" data-tab="mine" aria-selected="' + un + '"' + (un ? ' class="on"' : '') + '>모르는 단어</button></div>' +
                '<div class="start' + (un ? ' u' : '') + '"><div><h2>' + (un ? '모르는 단어' : '빈출 단어 ' + l.length) + '</h2><p>외움 ' + by(l, 3).length + ' / ' + l.length + '</p><div class="g"><span data-goal>오늘 ' + t + ' / ' + g + '개</span>' + btn('', 'data-pen', 'pen', '하루 목표 고치기') + '</div><div class="pbar"><i style="width:' + Math.min(100, t / g * 100) + '%"></i></div></div><button type="button" class="pl" data-v="sort" aria-label="학습 시작" title="학습 시작">' + IC.play + '</button></div>' +
                '<div class="menu">' + (un ? '' : daily()) + li('quiz', 'test', '뜻 고르기 테스트') + li('write', 'pen', '영어로 쓰기 테스트') + li('list:1', 'x', '틀린 것 모아보기', by(l, 1).length, 'x') + li('list:2', 'arrow', '보류한 것', by(l, 2).length, 'arrow') + li('list:9', 'check', '내가 학습한 단어', l.filter(function (x) { return E.get(x.key); }).length) +
                '<button type="button" data-log>' + IC.clock + '학습 기록<span></span>' + IC.go + '</button>' + li('marks', 'bm', '북마크 모음', E.marks().length) + li('list:mine', 'ask', '모르는 단어 모음', E.words().length) + '<h3>사전</h3>' + li('dict', 'book', '단어 사전') + '<h3>기타</h3>' + li('talk', 'mic', '발음 연습') + '</div>';
            el.onclick = function (e) {
                var b = e.target.closest('[data-tab]'); if (b) { tab = b.dataset.tab; try { sessionStorage.setItem('en_wtab', tab); } catch (er) {} return VIEWS.home(); }
                if (e.target.closest('[data-daily]')) { try { localStorage.setItem('en_part', W1.part); } catch (er) {} return window.loadPageByHash('cb-learn'); }
                if (e.target.closest('[data-pen]')) return goal(); if (e.target.closest('[data-log]')) return window.EnLog.open();
                if (e.target.closest('[data-reset]')) return window.EnLog.reset({ title: un ? '모르는 단어' : '책 단어', warn: un ? '' : '포켓북 · 학습의 PART 1 표시도 같이 바뀌어요', scopes: [{ name: un ? '모르는 단어' : '책 단어', keys: l.map(function (x) { return x.key; }) }], whats: [['전부', [1, 2, 3]], ['X', [1]], ['화살표', [2]], ['체크', [3]]] });
                b = e.target.closest('[data-v]'); if (!b) return;
                var v = b.dataset.v.split(':'); go(v[0], v[1]);
            };
        };
        function goal() {
            var s = el.querySelector('[data-goal]'); if (s.querySelector('input')) return;
            s.innerHTML = '하루 <input type="number" inputmode="numeric" min="1" max="500" aria-label="하루 목표 개수" value="' + E.goal() + '"> 개';
            var i = s.firstElementChild, ok = function () { var n = Math.min(500, Math.max(1, parseInt(i.value, 10) || 0)); if (i.value && n !== E.goal()) { E.goal(n); if (PID && E.plan(PID)) window.EnPlan.set({ id: PID, name: 'PART ' + W1.part, word: 1 }, n); } if (view === 'home') VIEWS.home(); };
            i.focus(); i.select(); i.onblur = ok; i.onkeydown = function (e) { if (e.key === 'Enter' && !e.isComposing) i.blur(); };
        }
        var none = function (t) { return '<div class="none">' + t + '</div>'; };
        var end = function (h, p, list) { return '<div class="end"><b>' + h + '</b><p>' + p + '</p><div>' + list + '</div>' + btn('', 'data-more', 'again', '이어서 하기') + '</div>'; };

        /* ---------------- 분류: 하나씩 크게 ---------------- */
        VIEWS.sort = function () {
            var l = items(), left = Math.max(E.goal() - today(l), 0) || E.goal(), un = l.filter(function (x) { return !E.get(x.key); }), q = un.slice(0, left), i = 0, got = [0, 0, 0, 0], name = tab === 'book' ? '책 단어' : '모르는 단어';
            if (!q.length) q = by(l, 1).concat(by(l, 2)).slice(0, left);
            if (!q.length) { el.innerHTML = head(name) + none(l.length ? '전부 외웠어요' : '아직 모은 단어가 없어요<br>글을 드래그하거나 메인 책 단어를 길게 누르면 여기에 모여요'); return; }
            function draw() {
                if (i >= q.length) {
                    el.innerHTML = head(name) + end(q.length + '개', '오늘 ' + today(items()) + ' / ' + E.goal(), '<span style="color:var(--red)">' + IC.x + got[1] + '</span><span style="color:var(--yel)">' + IC.arrow + got[2] + '</span><span style="color:var(--blue)">' + IC.check + got[3] + '</span>');
                    return;
                }
                var x = q[i], s = E.get(x.key);
                el.innerHTML = head(name, (i + 1) + ' / ' + q.length, i ? btn('', 'data-prev', 'again', '앞 단어 다시') : '') + line(i, q.length) +
                    '<div class="big" tabindex="0" role="button" aria-label="뜻 보기">' + (x.n ? '<div class="no">' + x.n + '</div>' : '') + '<div class="w1">' + esc(x.w) + '</div><div class="k1">' + esc(x.ko || '뜻 없음') + '</div>' + (x.src ? '<div class="c1">' + esc(x.src) + '</div>' : '') + btn('', 'data-au="' + esc(window.EnAudio.en(x.au)) + '"', 'vol', '발음 듣기') + '</div>' +
                    '<div class="acts">' + ['x', 'arrow', 'check'].map(function (c, k) { return '<button type="button" class="' + c + (s === k + 1 ? ' on' : '') + '" data-s="' + (k + 1) + '" aria-label="' + ['틀림', '보류', '외움'][k] + '">' + IC[c] + '</button>'; }).join('') + '</div>';
            }
            el.onclick = function (e) {
                if (e.target.closest('[data-au]')) return;
                if (e.target.closest('[data-more]')) return go('sort');
                if (e.target.closest('[data-prev]')) { i--; return draw(); }
                var b = e.target.closest('[data-s]'); if (b) { var n = +b.dataset.s, k = q[i].key; if (window.EnAudio.brief()) window.EnAudio.stop(); if (q[i].was) got[q[i].was]--; q[i].was = n; got[n]++; E.set(k, n); i++; return draw(); }
                b = e.target.closest('.big'); if (b) b.classList.toggle('open');
            };
            el.onkeydown = function (e) { if ((e.key === ' ' || e.key === 'Enter') && e.target.classList.contains('big')) { e.preventDefault(); e.target.classList.toggle('open'); } };
            q = q.map(function (x) { return Object.assign({}, x, { was: 0 }); }); draw();
        };

        /* ---------------- 테스트 ---------------- */
        var TYPES = {
            choice: {   // 뜻 4개 중 고르기
                make: function (x, all) {
                    var seen = {}; seen[x.ko] = 1;
                    var o = mix(all).filter(function (y) { return y.ko && !seen[y.ko] && (seen[y.ko] = 1); }).slice(0, 3).map(function (y) { return y.ko; });
                    return { o: mix(o.concat(x.ko)) };
                },
                html: function (x, d) { return '<div class="opts">' + d.o.map(function (t, i) { return '<button type="button" data-o="' + i + '">' + esc(t) + '</button>'; }).join('') + '</div>'; },
                on: function (box, x, d, done) {
                    box.onclick = function (e) {
                        var b = e.target.closest('[data-o]'); if (!b) return; box.onclick = null;
                        var ok = d.o[+b.dataset.o] === x.ko; if (!ok) { b.classList.add('no1'); b.insertAdjacentHTML('beforeend', IC.x); }
                        var r = box.querySelectorAll('[data-o]')[d.o.indexOf(x.ko)]; r.classList.add('ok'); r.insertAdjacentHTML('beforeend', IC.check);
                        done(ok);
                    };
                }
            },
            write: {   // 뜻 보고 영어로 쓰기
                fit: function (x) { return /[A-Za-z]{2}/.test(x.w) && !/[가-힣]/.test(x.w) && x.w.length < 41; },
                make: function (x, all) {   // 'assemble / assembly' 처럼 짝이면 그중 하나 (뜻도 그 짝)
                    var w = x.w.split(' / '), k = x.ko.split(' / '), j = w.length === k.length ? Math.floor(Math.random() * w.length) : 0, a = w[j].replace(/\s*~\s*$/, '').trim();
                    var ko = w.length === k.length ? k[j] : x.ko, twin = all.some(function (y) { return y.ko === x.ko && y.w.toLowerCase() !== x.w.toLowerCase(); });   // 뜻이 똑같은 다른 단어가 있으면 첫 글자는 보여 줌
                    return { a: a, ko: ko, L: a.replace(/[^A-Za-z0-9]/g, ''), au: w.length > 1 ? 'tts:' + a : window.EnAudio.en(x.au), hint: 0, first: twin ? 1 : 0 };
                },
                frame: function () { return '<label class="wr"><span class="wk"></span><span class="ws2" aria-hidden="true"></span><input type="text" inputmode="email" lang="en" enterkeyhint="done" aria-label="영어로 쓰기" autocapitalize="off" autocorrect="off" autocomplete="off" spellcheck="false"></label><p class="wm" aria-live="polite"></p><div class="wb"></div>'; },
                on: function (box, x, d, done, next) {
                    var i = box.querySelector('input'), S = box.querySelector('.ws2'), M = box.querySelector('.wm'), B2 = box.querySelector('.wb'), n = d.L.length, over = 0, low = d.L.toLowerCase(), v = d.L.slice(0, d.first).toLowerCase();
                    var draw = function () {
                        var p = 0; S.innerHTML = d.a.split(/(\s+)/).map(function (w) {
                            return !w.trim() ? ' ' : '<span class="wd">' + w.split('').map(function (c) {
                                if (!/[A-Za-z0-9]/.test(c)) return '<b>' + esc(c) + '</b>'; var t = v[p] || '', big = c !== c.toLowerCase(), bad = over && t !== low[p], h = '<i class="' + (over ? bad ? 'bad' : 'ok' : p === v.length ? 'nx' : '') + '">' + esc(over ? c : big ? t.toUpperCase() : t) + '</i>'; p++; return h;
                            }).join('') + '</span>';
                        }).join('');
                        B2.innerHTML = over ? btn('', 'data-au="' + esc(d.au) + '"', 'vol', '발음 듣기') + (over < 0 ? '<button type="button" class="go" data-nx>다음</button>' : '') : '<button type="button" data-hint>힌트</button><button type="button" data-idk>모르겠어요</button><button type="button" class="go" data-ok' + (v.length < n ? ' disabled' : '') + '>확인</button>';
                    };
                    var fin = function (ok) { over = ok ? 1 : -1; M.innerHTML = ok ? '' : v ? '내가 쓴 답 <b>' + esc(v) + '</b>' : ''; draw(); done(ok, d.hint > 0); };
                    var check = function () { if (v.length < n) { M.textContent = n - v.length + '글자 더 있어요'; return; } fin(v === low && d.hint * 2 <= n); };
                    box.querySelector('.wk').textContent = d.ko; M.textContent = ''; i.value = v; draw();
                    i.oninput = function (e) {
                        if (over) { i.value = ''; return; }
                        if (/[ㄱ-ㅎㅏ-ㅣ가-힣]/.test(i.value)) { M.textContent = '영어 자판으로 바꿔 주세요'; if (!e.isComposing) i.value = v; return; }
                        v = i.value.replace(/[^A-Za-z0-9]/g, '').slice(0, n).toLowerCase(); if (i.value !== v) i.value = v; M.textContent = ''; draw();
                    };
                    i.oncompositionend = function () { setTimeout(function () { if (!over && i.value !== v && /[ㄱ-ㅎㅏ-ㅣ가-힣]/.test(i.value)) i.value = v; }, 0); };
                    i.onkeydown = function (e) { if (e.key !== 'Enter' || e.isComposing) return; e.preventDefault(); if (e.repeat) return; if (over < 0) next(); else if (!over) check(); };
                    B2.onmousedown = function (e) { e.preventDefault(); };   // 단추를 눌러도 자판이 안 닫히게
                    B2.onclick = function (e) {
                        var b = e.target.closest('button'); if (!b) return;
                        if (b.dataset.nx != null) next(); else if (b.dataset.ok != null) check(); else if (b.dataset.idk != null) fin(false);
                        else if (b.dataset.hint != null) { var k = 0; while (k < v.length && v[k] === low[k]) k++; if (k >= n) return; v = low.slice(0, k + 1); d.hint++; i.value = v; M.textContent = ''; draw(); }
                    };
                    i.focus({ preventScroll: true });
                }
            }
        };
        VIEWS.quiz = function () { test('choice'); };
        VIEWS.write = function () { test('write'); };
        function test(kind) {
            var T = TYPES[kind], name = { choice: '뜻 고르기', write: '영어로 쓰기' }[kind], l = items().filter(function (x) { return x.ko && (!T.fit || T.fit(x)); }), hot = by(l, 1).concat(by(l, 2)), ok3 = by(l, 3), nc = Math.min(ok3.length, Math.max(Math.round(N * .2), N - hot.length)), q = mix(pick(hot, N - Math.min(nc, Math.round(N * .2))).concat(pick(ok3, hot.length ? Math.min(nc, Math.round(N * .2)) : N)));
            var all = book.concat(mine()), i = 0, good = 0, tm = 0, at = view;
            if (!q.length) { el.innerHTML = head(name) + none('분류한 단어가 아직 없어요<br>먼저 학습을 시작해서 X · 화살표 · 체크로 나눠 주세요'); return; }
            function draw() {
                if (i >= q.length) { el.innerHTML = head(name) + end(Math.round(good / q.length * 100) + '%', q.length + '문제', '<span style="color:var(--blue)">' + IC.check + good + '</span><span style="color:var(--red)">' + IC.x + (q.length - good) + '</span>'); return; }
                var x = q[i], d = T.make(x, all), no = (i + 1) + ' / ' + q.length;
                if (!T.frame) el.innerHTML = head(name, no) + line(i, q.length) + '<div class="big" style="min-height:26vh;cursor:default"><div class="w1">' + esc(x.w) + '</div>' + btn('', 'data-au="' + esc(window.EnAudio.en(x.au)) + '"', 'vol', '발음 듣기') + '</div><div data-q>' + T.html(x, d) + '</div>';
                else if (!el.querySelector('.wr')) el.innerHTML = head(name, no) + line(i, q.length) + '<div data-q>' + T.frame() + '</div>';
                else { el.querySelector('.vh em').textContent = no; el.querySelector('.line i').style.width = i / q.length * 100 + '%'; }
                var next = function () { clearTimeout(tm); if (view === at && el.isConnected) { if (window.EnAudio.brief()) window.EnAudio.stop(); i++; draw(); } };
                T.on(el.querySelector('[data-q]'), x, d, function (ok, soft) {   // soft = 힌트 보고 맞힘 (표시는 그대로)
                    var s = E.get(x.key); if (!ok) E.set(x.key, 1); else if (!soft && s < 3) E.set(x.key, s + 1); E.quiz(ok); if (ok) good++;
                    if (T.frame) { clearTimeout(tm); if (ok) tm = setTimeout(next, 1100); return; }
                    clearTimeout(tm); var my = i; tm = setTimeout(function () { if (i === my) next(); }, ok ? 750 : 1900);
                }, next);
            }
            el.onclick = function (e) { if (e.target.closest('[data-more]')) go(at); };
            draw();
        }

        /* ---------------- 모아보기 ---------------- */
        VIEWS.list = function (a) {
            var un = a === 'mine', l = un ? mine() : a === '9' ? items().filter(function (x) { return E.get(x.key); }).sort(function (x, y) { return E.at(y.key) - E.at(x.key); }) : by(items(), +a), d = '', T = E.day();
            var body = l.map(function (x) {
                var h = '', dd = a === '9' ? E.day(E.at(x.key)) : ''; if (dd !== d) { d = dd; h = '<h3 class="th">' + (dd === T ? '오늘' : dd.slice(2).replace(/-/g, '.')) + '</h3>'; }
                return h + row(x, x.id ? '<button type="button" data-mean="' + esc(x.id) + '" aria-label="뜻 고치기">' + IC.pen + '</button>' : '');
            }).join('');
            el.innerHTML = '<div data-hide="ko">' + head(un ? '모르는 단어' : { 1: '틀린 것', 2: '보류한 것', 9: '내가 학습한 단어' }[a], l.length, l.length ? btn('', 'data-eye aria-pressed="false"', 'eye', '뜻 가리기') + btn('play', 'data-all', 'list', '모아듣기') : '') + (l.length ? body : none(un ? '글을 드래그해서 모르는 단어로 저장하면<br>여기에 모여요' : '아직 없어요')) + '</div>';
            var w = el.querySelector('[data-all]'); if (w) window.EnUI.queueBtn(el, w, function () { return l.map(function (x) { return x.au; }); });
            el.onclick = function (e) {
                var b = e.target.closest('[data-mean]'); if (!b) return;
                var k = b.closest('.row').querySelector('.ko'), x = l.find(function (y) { return y.id === b.dataset.mean; }); if (k.querySelector('input')) return;
                k.innerHTML = '<input class="mean" aria-label="뜻" value="' + esc(x.ko) + '" placeholder="뜻">'; var i = k.firstElementChild; i.focus();
                i.onblur = function () { var v = i.value.trim(); if (v !== x.ko) { x.ko = v; E.meanWord(x.id, v); } k.textContent = v || '뜻 없음'; };
                i.onkeydown = function (ev) { if (ev.key === 'Enter' && !ev.isComposing) i.blur(); };
            };
        };
        VIEWS.marks = function () {
            var l = E.marks(), nm = { 'cb-pocket': '포켓북', 'cb-main': '메인 책', 'cb-words': '영어단어', english: 'English' };
            el.innerHTML = head('북마크', l.length) + (l.length ? '<div class="menu" style="padding-top:0">' + l.map(function (b, i) { return '<button type="button" data-b="' + i + '">' + IC.bm + '<b style="font-weight:600;min-width:0">' + esc(b.title || b.sec) + '</b><span style="padding-left:10px;flex:none">' + esc(nm[b.doc] || b.doc) + '</span>' + IC.go + '</button>'; }).join('') + '</div>' : none('공부 툴바의 이 자리 북마크로 표시하면<br>여기에 모여요'));
            el.onclick = function (e) { var b = e.target.closest('[data-b]'); if (!b) return; b = l[+b.dataset.b]; window.__enJump = b.sec; if (window.loadPageByHash) window.loadPageByHash(b.doc); };
        };

        /* ---------------- 단어 사전 (책 단어 + 메인 책 단어 + 모르는 단어) ---------------- */
        VIEWS.dict = function () {
            var has = {}, all = book.concat(mine()); all.forEach(function (x) { x.w.split(' / ').concat(x.w).forEach(function (w) { has[w.toLowerCase().trim()] = 1; }); });
            Object.keys(B.dict).forEach(function (w) { if (!has[w]) all.push({ w: w, ko: B.dict[w], au: 'tts:' + w, add: 1 }); });
            all.sort(function (a, b) { return a.w.toLowerCase() < b.w.toLowerCase() ? -1 : 1; });
            el.innerHTML = head('단어 사전', all.length) + '<label class="find">' + IC.search + '<input type="search" aria-label="단어나 뜻 찾기" placeholder="단어 · 뜻" autocapitalize="off" autocomplete="off" spellcheck="false"></label><div data-r style="padding-top:8px"></div>';
            var i = el.querySelector('input'), r = el.querySelector('[data-r]');
            function draw() {
                var q = i.value.trim().toLowerCase(), l = q ? all.filter(function (x) { return x.w.toLowerCase().indexOf(q) >= 0 || x.ko.indexOf(q) >= 0; }).sort(function (a, b) { return (b.w.toLowerCase().indexOf(q) === 0) - (a.w.toLowerCase().indexOf(q) === 0); }) : all;
                r.innerHTML = l.map(function (x) { return row({ key: x.key, id: x.id, w: x.w, ko: x.ko, au: x.au }, x.add ? '<button type="button" data-add="' + esc(x.w) + '" aria-label="모르는 단어로 저장" title="모르는 단어로 저장">' + IC.ask + '</button>' : ''); }).join('') || none('책에 없는 단어예요');
            }
            i.oninput = draw; draw();
            el.onclick = function (e) { var b = e.target.closest('[data-add]'); if (b) { E.addWord(b.dataset.add, B.dict[b.dataset.add] || ''); b.classList.add('on', 'check'); } };
        };

        /* ---------------- 발음 연습: 원어민 → 내 녹음 번갈아 (녹음은 이 화면에만 · 저장 안 함) ---------------- */
        VIEWS.talk = function (from) {
            from = from || 'PB01'; var i = 0, my = '', rec = null, st = null, au = new Audio(), run = 0, src = {}, l;
            B.pocket.forEach(function (s) { if (s.mp3) src[s.mp3] = s.kind === 'words' ? '단어' : 'PART ' + s.part + (s.kind === 'pat' ? ' 패턴' : ''); });
            if (from === 'PB01') { l = by(book, 1).concat(by(book, 2)); if (!l.length) l = book; }
            else { l = []; B.pocket.filter(function (s) { return s.mp3 === from; }).forEach(function (s) { s.groups.forEach(function (g) { g.rows.forEach(function (r) { if (r.au) l.push({ w: r.en.join(' '), ko: r.full || r.ko, au: r.au, n: r.n }); }); }); }); }
            var halt = function () { run++; if (rec && rec.state === 'recording') { rec.onstop = null; rec.stop(); } rec = null; if (st) st.getTracks().forEach(function (t) { t.stop(); }); st = null; au.pause(); window.EnAudio.stop(); };
            stopRec = function () { halt(); if (my) URL.revokeObjectURL(my); my = ''; stopRec = null; };
            function draw() {
                var x = l[i];
                el.innerHTML = head('발음 연습', (i + 1) + ' / ' + l.length) + '<nav class="bk-nav" style="padding:0 6px" aria-label="연습할 것">' + Object.keys(src).map(function (k) { return '<button type="button" data-src="' + k + '"' + (k === from ? ' class="on"' : '') + '>' + src[k] + '</button>'; }).join('') + '</nav>' +
                    '<div class="big" style="cursor:default"><div class="w1"' + (x.w.length > 40 ? ' style="font-size:19px;line-height:1.5"' : '') + '>' + esc(x.w) + '</div><div class="k1" style="opacity:1;font-size:13px">' + esc(x.ko) + '</div>' + btn('', 'data-au="' + esc(window.EnAudio.en(x.au)) + '"', 'vol', '원어민 듣기') + '</div>' +
                    '<div class="acts" style="gap:38px;font-size:28px"><button type="button" data-mv="-1" aria-label="앞"' + (i ? '' : ' disabled') + '>' + IC.back + '</button><button type="button" data-rec class="' + (rec ? 'rec' : '') + '" aria-label="' + (rec ? '녹음 멈추기' : '녹음') + '">' + IC[rec ? 'stop' : 'mic'] + '</button><button type="button" class="b" data-ab aria-label="번갈아 듣기" title="원어민 ↔ 내 녹음"' + (my ? '' : ' disabled') + '>' + IC.play + '</button><button type="button" data-mv="1" aria-label="다음"' + (i < l.length - 1 ? '' : ' disabled') + '>' + IC.go + '</button></div><p class="none" style="padding:0" role="status" data-now>' + (rec ? '녹음 중 · 한 번 더 누르면 끝' : '') + '</p>';
            }
            var say = function (t) { var n = el.querySelector('[data-now]'); if (n) n.textContent = t; };
            function record() {
                if (rec) { if (rec.state === 'recording') rec.stop(); return; }
                if (!navigator.mediaDevices || !window.MediaRecorder) return E.toast('이 기기는 녹음을 못 해요');
                halt(); var me = run;
                navigator.mediaDevices.getUserMedia({ audio: true }).then(function (s) {
                    if (me !== run || !el.isConnected) return s.getTracks().forEach(function (t) { t.stop(); });
                    var c = []; st = s; rec = new MediaRecorder(s); rec.ondataavailable = function (e) { if (e.data.size) c.push(e.data); };
                    rec.onstop = function () { var ty = rec.mimeType; st.getTracks().forEach(function (t) { t.stop(); }); st = rec = null; if (my) URL.revokeObjectURL(my); my = URL.createObjectURL(new Blob(c, { type: ty })); draw(); };
                    rec.start(); draw();
                }).catch(function () { E.toast('마이크를 허용해 주세요'); });
            }
            function ab() {   // 원어민 → 나 → 원어민 → 나
                halt(); var me = run, n = 0;
                au.src = my; au.muted = true; au.play().then(function () { if (me === run && au.muted) { au.pause(); au.currentTime = 0; au.muted = false; } }).catch(function () { au.muted = false; });   // 아이폰: 누른 순간에 열어 두기
                var step = function (ok) {
                    if (me !== run || !el.isConnected) return; if (ok === false || n >= 4) return say('');
                    if (n++ % 2 === 0) { say('원어민'); window.EnAudio.play(window.EnAudio.en(l[i].au), function (o) { setTimeout(function () { step(o); }, 350); }); }
                    else { say('내 녹음'); au.muted = false; au.currentTime = 0; au.onended = function () { setTimeout(function () { step(true); }, 350); }; au.play().catch(function () { step(false); }); }
                };
                step(true);
            }
            el.onclick = function (e) {
                var b = e.target.closest('[data-src]'); if (b) return go('talk', b.dataset.src);
                b = e.target.closest('[data-mv]'); if (b) { halt(); if (my) URL.revokeObjectURL(my); my = ''; i = Math.min(l.length - 1, Math.max(0, i + +b.dataset.mv)); return draw(); }
                if (e.target.closest('[data-rec]')) return record();
                if (e.target.closest('[data-ab]')) return ab();
            };
            draw();
        };

        VIEWS.home();
        E.on(host, function () { if (view === 'home' && !el.querySelector('.start input')) VIEWS.home(); });
        window.addEventListener('hashchange', function off() { window.removeEventListener('hashchange', off); if (stopRec) stopRec(); });
    };
})();
