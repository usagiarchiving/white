/* study-log.js — 학습 기록 화면 (#cb-log) · 리셋 창 (영어단어 · 학습 화면 같이 씀) · window.EnLog · EnLogPage · 모양 learn.css 맨 아래 · 기록 자체는 study-core.js
   · EnLogPage(host, 책) = 오늘 · 이번 주 · 연속 · 외움 / 막대(시간 · 문제 · 맞힘 × 7일 · 30일 · 달마다) / 달력(진하기 = 시간) / PART 마다 외운 양 / 망각곡선 일정 / 많이 틀린 것 / 날짜별 기록
     날짜별 기록 = 공부 시간 · 푼 수 · 맞힌 % + 하루 학습 · 회독 · 개수 정함 · 리셋 줄 · 휴지통 = 진짜 지움 (한 줄 · 하루 · 전부) · 리셋 줄은 되살리기 · EnLog.open() = 이 화면으로
   · EnLog.reset({ title, scopes: [{ name, keys, ids }], whats: [[이름, [지울 상태], 진도도?]…] }) = 학습할 때 쓰는 표시 · 진도만 처음으로 (기록은 남음) */
(function () {
    if (window.EnLog) return;
    var E = window.EnStudy, IC = E.IC, esc = E.esc, NAME = { words: '영어단어', pocket: '포켓북 · 학습', main: '메인 책' };
    var time = function (s) { var m = Math.round(s / 60); return m < 60 ? m + '분' : Math.floor(m / 60) + '시간' + (m % 60 ? ' ' + m % 60 + '분' : ''); };
    var when = function (d) { return d === E.day() ? '오늘' : d === E.day(Date.now() / 1000 - 86400) ? '어제' : (d.slice(0, 4) === E.day().slice(0, 4) ? '' : d.slice(0, 4) + '년 ') + +d.slice(5, 7) + '월 ' + +d.slice(8) + '일 ' + '일월화수목금토'[new Date(d + 'T00:00:00Z').getUTCDay()]; };
    var marks = function (s, c) { return [s[1] && 'X ' + s[1], s[2] && '화살표 ' + s[2], s[3] && '체크 ' + s[3], c && '진도 ' + c + '곳'].filter(Boolean).join(' · '); };
    var place = function (id) { var m = /^p:(\w+)/.exec(id) || /^l:\w+:(\w+)/.exec(id); return (m ? 'PART ' + m[1] + (id[0] === 'p' ? ' 전체' : ' 레슨') : '학습') + (/:t$/.test(id) ? ' 말하기' : ''); };
    var ib = function (a, ic, t) { return '<button type="button" ' + a + ' aria-label="' + t + '" title="' + t + '">' + IC[ic] + '</button>'; };
    function sheet(cls, label) {
        var d = document.createElement('div'); d.className = 'lx-set bk ' + cls; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', label); d.innerHTML = '<div></div>';
        d.shut = function () { document.removeEventListener('keydown', key, true); d.classList.add('out'); setTimeout(function () { d.remove(); }, 200); };
        function key(e) { if (!d.isConnected) return document.removeEventListener('keydown', key, true); if (e.key === 'Escape' && !document.querySelector('.lx-q2')) { e.preventDefault(); e.stopImmediatePropagation(); d.shut(); } }
        document.addEventListener('keydown', key, true); d.addEventListener('click', function (e) { if (e.target === d || e.target.closest('[data-shut]')) d.shut(); }); document.body.appendChild(d); return d;
    }
    var sure = function (title, sub, fn) { window.EnLearn.ask(document.body, { title: title, sub: sub, ok: ['yes', '지우기'], no: ['', '그만두기'] }, function (v) { if (v) fn(); }); };

    /* ---------------- 학습 기록 화면 (#cb-log): 통계 + 날짜별 기록 ---------------- */
    function open() { if (window.loadPageByHash) window.loadPageByHash('cb-log'); }
    var D = function (n) { return E.day(Date.now() / 1000 - n * 86400); }, SPAN = [['7', '7일'], ['30', '30일'], ['m', '달마다']], WHAT = [['sec', '시간'], ['q', '문제'], ['pct', '맞힘']];
    window.EnLogPage = function (host, B) {
        var el = document.createElement('div'); el.className = 'lgp'; host.appendChild(el);
        var span = '7', what = 'sec', at = -1, mon = E.day().slice(0, 7), pick = '', max = 20, openK = '', by = {}, tap = window.EnUI.btn;
        try { span = localStorage.getItem('en_lgspan') || '7'; } catch (e) {}
        // 단어 · 문장 이름 (기록에는 자리만 적혀 있음)
        var name = {}, parts = []; B.pocket.forEach(function (s) { var p = parts.find(function (x) { return x.part === s.part; }); if (!p) parts.push(p = { part: s.part, title: s.title, keys: [] }); s.groups.forEach(function (g) { g.rows.forEach(function (r) { if (r.key && r.en[0]) { p.keys.push(r.key); name[r.key] = { key: r.key, n: r.n, en: [r.en[0]], ko: r.full || r.ko, au: r.au || 'tts:' + r.en[0] }; } }); }); });
        var sums = function (c) { var o = { sec: 0, q: 0, ok: 0 }; Object.keys(c).forEach(function (k) { if (k === 'quiz') { o.ok = c[k][0]; o.q = c[k][1]; } else o.sec += c[k][0]; }); return o; };
        var seg = function (k, l, v, t) { return '<span class="lx-r" role="group" aria-label="' + t + '">' + l.map(function (x) { return '<button type="button" data-' + k + '="' + x[0] + '" aria-pressed="' + (x[0] === v) + '">' + x[1] + '</button>'; }).join('') + '</span>'; };
        var val = function (o, w) { return w === 'sec' ? time(o.sec) : w === 'q' ? o.q + '문제' : o.q ? Math.round(o.ok / o.q * 100) + '%' : '없음'; };

        function bars() {   // 막대: 7일 · 30일 · 달마다 (12달) · 막대를 누르거나 가리키면 위 줄에 그 날 값
            var l = [], i; if (span === 'm') { var y = +E.day().slice(0, 4), m = +E.day().slice(5, 7); for (i = 11; i >= 0; i--) { var k = new Date(Date.UTC(y, m - 1 - i, 1)).toISOString().slice(0, 7), o = { sec: 0, q: 0, ok: 0 }; Object.keys(by).forEach(function (d) { if (d.slice(0, 7) === k) { o.sec += by[d].sec; o.q += by[d].q; o.ok += by[d].ok; } }); l.push(Object.assign({ t: +k.slice(0, 4) + '년 ' + +k.slice(5) + '월', x: +k.slice(5) + '월' }, o)); } }
            else for (i = +span - 1; i >= 0; i--) { var d = D(i); l.push(Object.assign({ t: when(d), x: span === '7' ? '일월화수목금토'[new Date(d + 'T00:00:00Z').getUTCDay()] : i % 7 === 0 ? +d.slice(5, 7) + '.' + +d.slice(8) : '' }, by[d] || { sec: 0, q: 0, ok: 0 })); }
            var v = function (o) { return what === 'sec' ? o.sec / 60 : what === 'q' ? o.q : o.q ? o.ok / o.q * 100 : 0; }, top = Math.max.apply(null, l.map(v)), hr = what === 'sec' && top > 120, steps = what === 'pct' ? [100] : hr ? [180, 240, 360, 480, 600, 900, 1200, 1800, 3000, 6000, 12000] : [10, 20, 40, 60, 100, 120, 200, 300, 400, 600, 1000, 2000, 4000, 10000, 40000];
            top = steps.find(function (x) { return x >= top; }) || top; var tick = function (n) { return what === 'pct' ? n + '%' : what === 'q' ? n.toLocaleString() : hr ? n / 60 + '시간' : n + '분'; };
            if (at < 0 || at >= l.length) at = l.length - 1;
            el.querySelector('.ch').innerHTML = '<p class="now" aria-live="polite"></p><div class="pl"><i style="bottom:100%"><u>' + tick(top) + '</u></i><i style="bottom:50%"><u>' + tick(top / 2) + '</u></i><div class="bs">' + l.map(function (o, i) { var h = v(o) / top * 100; return '<button type="button" data-i="' + i + '" aria-label="' + o.t + ' ' + val(o, what) + '"><b' + (h ? ' style="height:max(3px,' + h.toFixed(1) + '%)"' : '') + '></b></button>'; }).join('') + '</div></div><div class="xs">' + l.map(function (o) { return '<span>' + o.x + '</span>'; }).join('') + '</div>';
            var say = function (i) { var o = l[i]; el.querySelector('.now').innerHTML = '<b>' + val(o, what) + '</b><span>' + o.t + (what !== 'sec' ? ' · ' + time(o.sec) : '') + (what !== 'q' && o.q ? ' · ' + o.q + '문제' : '') + (what !== 'pct' && o.q ? ' · 맞힘 ' + val(o, 'pct') : '') + '</span>'; el.querySelectorAll('.bs button').forEach(function (b, k) { b.classList.toggle('on', k === i); }); };
            say(at); var bs = el.querySelector('.bs'), hit = function (e) { var b = e.target.closest('[data-i]'); if (b) { at = +b.dataset.i; say(at); } }; bs.onpointerover = hit; bs.onfocusin = hit; bs.onclick = hit;
            var y2 = l.map(function (o) { return o.sec; }).reduce(function (a, b) { return a + b; }, 0); el.querySelector('.tot').textContent = '모두 ' + time(y2);
        }
        function month() {   // 달력: 진할수록 오래 함 · 누르면 아래 기록이 그 날 것만
            var y = +mon.slice(0, 4), m = +mon.slice(5), n = new Date(Date.UTC(y, m, 0)).getUTCDate(), f = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(), h = '', T = E.day(), days = 0;
            for (var i = 1; i <= n; i++) { var d = mon + '-' + ('0' + i).slice(-2), o = by[d], s = o ? o.sec / 60 : 0, lv = !o ? 0 : s < 10 ? 1 : s < 30 ? 2 : s < 60 ? 3 : 4; if (o) days++; h += '<button type="button" data-d="' + d + '" class="l' + lv + (d === T ? ' t' : '') + (d === pick ? ' on' : '') + '"' + (i === 1 ? ' style="grid-column:' + (f + 1) + '"' : '') + (o ? '' : ' disabled') + ' aria-label="' + when(d) + (o ? ' ' + time(o.sec) : '') + '">' + i + '</button>'; }
            return '<div class="mh"><h2>' + (y === +T.slice(0, 4) ? '' : y + '년 ') + m + '월</h2><small>' + days + '일 공부</small>' + tap('', 'data-mv="-1"', 'back', '지난달') + tap('', 'data-mv="1"' + (mon >= T.slice(0, 7) ? ' disabled' : ''), 'go', '다음 달') + '</div><div class="cal">' + '일월화수목금토'.split('').map(function (x) { return '<span>' + x + '</span>'; }).join('') + h + '</div><p class="key">적게<i class="l1"></i><i class="l2"></i><i class="l3"></i><i class="l4"></i>많이</p>';
        }
        function line(x) {
            var t, sub, k = x.k, can = (x.ks && x.ks.length) || (x.m && Object.keys(x.m).length);
            if (k === 'done') { t = esc(x.name || place(x.id)) + ' ' + x.n + '회독'; sub = (x.laps ? x.laps + '바퀴 · ' : '') + '처음에 ' + x.pct + '% 맞음'; }
            else if (k === 'day') { t = esc(x.name) + ' ' + (x.day ? x.day + '일차' : '복습') + ' · ' + x.w.join(' + '); sub = [x.neu && '새 것 ' + x.neu, x.rev && '복습 ' + x.rev, x.laps + '바퀴', '처음에 ' + x.pct + '% 맞음'].filter(Boolean).join(' · '); }
            else if (k === 'plan') { t = esc(x.name) + (x.from ? ' 하루 개수 바꿈' : ' 시작'); sub = '하루 ' + (x.from ? x.from + '개 → ' : '') + x.n + '개'; }
            else { t = esc(x.name) + ' 리셋'; sub = marks(x.s, x.c); }
            var o = openK === x.key; return '<div class="lg-l">' + IC[{ done: 'check', day: 'check', plan: 'plan' }[k] || 'reset'] + (can ? '<button type="button" class="tx" data-open="' + esc(x.key) + '" aria-expanded="' + o + '">' : '<span class="tx">') + t + '<small>' + sub + '</small>' + (can ? '</button>' : '</span>') + (x.was ? '<button type="button" class="t" data-back="' + esc(x.key) + '">되살리기</button>' : '') + ib('data-del="' + esc(x.key) + '"', 'trash', '이 기록 지우기') + '</div>' + (can && o ? words(x) : '');
        }
        function words(x) { var m = x.m || {}, ks = (x.ks || Object.keys(m)).filter(function (k) { return name[k]; }).sort(function (a, b) { return (m[b] || 0) - (m[a] || 0); }); return '<ul class="lg-w">' + ks.map(function (k) { return '<li' + (m[k] ? ' class="w"' : '') + '><span>' + esc(name[k].en[0]) + '</span><small>' + (m[k] ? m[k] + '번 틀림' : esc(name[k].ko)) + '</small></li>'; }).join('') + '</ul>'; }
        function list(l) {
            if (pick) l = l.filter(function (x) { return x.d === pick; });
            return '<div class="mh"><h2>기록</h2>' + (pick ? '<small>' + when(pick) + '</small><button type="button" class="tx" data-allday>모두 보기</button>' : l.length ? ib('data-all', 'trash', '기록 전부 지우기') : '') + '</div>' + l.slice(0, max).map(function (x) {
                var c = x.cat, q = c.quiz, ks = Object.keys(NAME).filter(function (k) { return c[k] && (c[k][0] >= 30 || c[k][1]); });
                return '<section><div class="lg-d"><b>' + when(x.d) + '</b>' + (q && q[1] ? '<span>' + q[1] + '문제 · 맞힘 ' + Math.round(q[0] / q[1] * 100) + '%</span>' : '') + ib('data-day="' + x.d + '"', 'trash', '이 날 기록 지우기') + '</div>' +
                    ks.map(function (k) { return '<p>' + NAME[k] + '<span>' + [c[k][0] >= 30 && time(c[k][0]), c[k][1] && '표시 ' + c[k][1] + '개'].filter(Boolean).join(' · ') + '</span></p>'; }).join('') + x.log.map(line).join('') + '</section>';
            }).join('') + (l.length > max ? '<button type="button" class="lg-m" data-more>더 보기</button>' : '') + (l.length ? '' : '<p class="lg-n">아직 기록이 없어요</p>');
        }
        function hard() {   // 레슨 · 하루 학습에서 많이 틀린 것 10
            var m = {}, P = E.prog().log; Object.keys(P).forEach(function (k) { var x = P[k]; if (!x.del && x.m) Object.keys(x.m).forEach(function (w) { m[w] = (m[w] || 0) + x.m[w]; }); });
            var ks = Object.keys(m).filter(function (k) { return name[k]; }).sort(function (a, b) { return m[b] - m[a]; }).slice(0, 10); return ks.length ? '<div class="mh"><h2>많이 틀린 것</h2></div>' + ks.map(function (k) { return window.EnUI.row(Object.assign({}, name[k], { more: '<em class="hn">' + m[k] + '번</em>' })); }).join('') : '';
        }
        function draw() {
            var l = E.days(), w = 0, dow = new Date(E.day() + 'T00:00:00Z').getUTCDay(), k3 = 0; by = {}; l.forEach(function (x) { var o = sums(x.cat); if (o.sec || o.q) by[x.d] = o; });
            for (var i = 0; i <= (dow + 6) % 7; i++) w += by[D(i)] ? by[D(i)].sec : 0; parts.forEach(function (p) { p.s = [0, 0, 0, 0]; p.keys.forEach(function (k) { p.s[E.get(k)]++; }); k3 += p.s[3]; });
            var tile = function (t, v) { return '<div><small>' + t + '</small><b>' + v + '</b></div>'; }, plans = parts.filter(function (p) { return E.plan('p:' + p.part); });
            el.innerHTML = '<div class="bk-top" style="height:20px"></div><div class="bk-h"><h1>학습 기록</h1></div><div class="ti">' + tile('오늘', time((by[E.day()] || { sec: 0 }).sec)) + tile('이번 주', time(w)) + tile('연속', E.streak() + '일') + tile('외움', k3 + '개') + '</div>' +
                '<div class="mh"><h2>공부한 양</h2><small class="tot"></small></div><div class="fl">' + seg('what', WHAT, what, '무엇을') + seg('span', SPAN, span, '기간') + '</div><div class="ch"></div>' + month() +
                '<div class="mh"><h2>얼마나 외웠나</h2></div><p class="lk"><span class="check">' + IC.check + '외움</span><span class="arrow">' + IC.arrow + '보류</span><span class="x">' + IC.x + '틀림</span></p>' + parts.map(function (p) { var n = p.keys.length; return '<div class="pp"><p><b>PART ' + p.part + '</b><span>' + p.s[3] + ' / ' + n + '</span></p><div class="bar" role="img" aria-label="외움 ' + p.s[3] + ' 보류 ' + p.s[2] + ' 틀림 ' + p.s[1] + ' 전체 ' + n + '">' + [3, 2, 1].map(function (s) { return p.s[s] ? '<i class="' + ['', 'x', 'arrow', 'check'][s] + '" style="width:' + p.s[s] / n * 100 + '%"></i>' : ''; }).join('') + '</div>' + (p.s[2] || p.s[1] ? '<small>' + [p.s[2] && '보류 ' + p.s[2], p.s[1] && '틀림 ' + p.s[1]].filter(Boolean).join(' · ') + '</small>' : '') + '</div>'; }).join('') +
                (plans.length ? '<div class="mh"><h2>망각곡선 일정</h2></div>' + plans.map(function (p) { return '<h3 class="ph">PART ' + p.part + '</h3>' + window.EnPlan.table('p:' + p.part, p.keys, 7); }).join('') : '') + hard() + '<div class="ls">' + list(l) + '</div>';
            bars();
        }
        el.addEventListener('click', function (e) {
            var b = e.target.closest('button'); if (!b) return; var v = b.dataset, y = window.scrollY, again = function () { draw(); window.scrollTo(0, y); };
            if (v.what || v.span) { if (v.what) what = v.what; else { span = v.span; at = -1; try { localStorage.setItem('en_lgspan', span); } catch (er) {} } b.parentNode.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', x === b); }); bars(); }
            else if (v.mv) { mon = new Date(Date.UTC(+mon.slice(0, 4), +mon.slice(5) - 1 + +v.mv, 1)).toISOString().slice(0, 7); again(); }
            else if (v.d) { pick = pick === v.d ? '' : v.d; again(); if (pick) el.querySelector('.ls').scrollIntoView({ block: 'center', behavior: 'smooth' }); }
            else if (v.allday != null) { pick = ''; again(); }
            else if (v.open) { openK = openK === v.open ? '' : v.open; again(); }
            else if (v.back) { E.back(v.back); E.toast('되살렸어요'); }
            else if (v.del) sure('이 기록을 지울까요?', '지우면 되돌릴 수 없어요 · 표시와 일정은 그대로예요', function () { E.drop(v.del); });
            else if (v.day) sure(when(v.day) + ' 기록을 지울까요?', '공부 시간 · 푼 수 · 회독 기록이 지워져요', function () { if (pick === v.day) pick = ''; E.dropDay(v.day); });
            else if (v.all != null) sure('학습 기록을 전부 지울까요?', '공부 시간 · 푼 수 · 회독 기록이 모두 지워져요', function () { pick = ''; E.dropDay(); });
            else if (v.more != null) { max += 40; again(); }
        });
        draw(); E.on(host, function () { var y = window.scrollY; draw(); window.scrollTo(0, y); });
    };

    /* ---------------- 리셋 ---------------- */
    function reset(o) {
        var d = sheet('lg-r', '리셋'), box = d.firstElementChild, a = 0, w = 0;
        var row = function (t, k, l, at) { return '<div class="r"><b>' + t + '</b><span class="lx-r" role="group" aria-label="' + t + '">' + l.map(function (x, i) { return '<button type="button" data-' + k + '="' + i + '" aria-pressed="' + (i === at) + '">' + esc(x) + '</button>'; }).join('') + '</span></div>'; };
        var plan = function () { var s = o.scopes[a], x = o.whats[w]; return { name: s.name + (w ? ' ' + x[0] : ''), keys: x[1].length ? s.keys : [], marks: x[1], ids: x[2] ? s.ids : [] }; };
        function draw() {
            var c = E.count(plan()), t = marks(c.s, c.n);
            box.innerHTML = '<div class="lg-h"><b>' + esc(o.title) + ' 리셋</b>' + ib('data-shut', 'x', '닫기') + '</div>' + (o.scopes.length > 1 ? row('어디를', 'a', o.scopes.map(function (x) { return x.name; }), a) : '') + row('무엇을', 'w', o.whats.map(function (x) { return x[0]; }), w) +
                '<p class="lg-t">' + (t ? t + (o.warn ? '<br>' + o.warn : '') + '<br>학습 기록에는 남고, 거기서 되살릴 수 있어요' : '리셋할 것이 없어요') + '</p><button type="button" class="lx-go" data-ok' + (t ? '' : ' disabled') + '>처음으로 리셋</button>';
        }
        box.addEventListener('click', function (e) {
            var b = e.target.closest('button'); if (!b) return; if (b.dataset.a) { a = +b.dataset.a; draw(); } else if (b.dataset.w) { w = +b.dataset.w; draw(); }
            else if (b.dataset.ok != null) { E.reset(plan()); d.shut(); E.toast('리셋했어요 · 학습 기록에는 남아 있어요'); }
        });
        draw();
    }
    window.EnLog = { open: open, reset: reset, sheet: sheet };
})();
