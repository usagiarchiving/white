/* study-log.js — 학습 기록 창 · 리셋 창 (영어단어 · 학습 화면 같이 씀) · window.EnLog · 모양 learn.css 맨 아래 · 기록 자체는 study-core.js
   · EnLog.open() = 날짜마다 공부 시간 · 푼 수 · 맞힌 % + 회독 끝 · 리셋 줄 · 휴지통 = 진짜 지움 (한 줄 · 하루 · 전부) · 리셋 줄은 되살리기
   · EnLog.reset({ title, scopes: [{ name, keys, ids }], whats: [[이름, [지울 상태], 진도도?]…] }) = 학습할 때 쓰는 표시 · 진도만 처음으로 (기록은 남음) */
(function () {
    if (window.EnLog) return;
    var E = window.EnStudy, IC = E.IC, esc = E.esc, NAME = { words: '영어단어', pocket: '포켓북', main: '메인 책' };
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

    /* ---------------- 학습 기록 ---------------- */
    function open() {
        var d = sheet('lg', '학습 기록'), box = d.firstElementChild, max = 30;
        function line(x) {
            var done = x.k === 'done'; return '<div class="lg-l">' + IC[done ? 'check' : 'reset'] + '<span>' + (done ? esc(x.name || place(x.id)) + ' ' + x.n + '회독' : esc(x.name) + ' 리셋') + '<small>' + (done ? (x.laps ? x.laps + '바퀴 · ' : '') + '처음에 ' + x.pct + '% 맞음' : marks(x.s, x.c)) + '</small></span>' + (x.was ? '<button type="button" class="t" data-back="' + esc(x.key) + '">되살리기</button>' : '') + ib('data-del="' + esc(x.key) + '"', 'trash', '이 기록 지우기') + '</div>';
        }
        function draw() {
            var l = E.days(), all = 0, y = box.scrollTop; l.forEach(function (x) { Object.keys(x.cat).forEach(function (c) { all += x.cat[c][0]; }); });
            box.innerHTML = '<div class="lg-h"><b>학습 기록</b>' + (l.length ? ib('data-all', 'trash', '전부 지우기') : '') + ib('data-shut', 'x', '닫기') + '</div>' + (l.length ? '<p class="lg-s">모두 ' + time(all) + ' · 연속 ' + E.streak() + '일</p>' : '<p class="lg-n">아직 기록이 없어요</p>') + l.slice(0, max).map(function (x) {
                var c = x.cat, q = c.quiz, ks = Object.keys(NAME).filter(function (k) { return c[k] && (c[k][0] >= 30 || c[k][1]); });
                return '<section><div class="lg-d"><b>' + when(x.d) + '</b>' + (q && q[1] ? '<span>' + q[1] + '문제 · 맞힘 ' + Math.round(q[0] / q[1] * 100) + '%</span>' : '') + ib('data-day="' + x.d + '"', 'trash', '이 날 기록 지우기') + '</div>' +
                    ks.map(function (k) { return '<p>' + NAME[k] + '<span>' + time(c[k][0]) + (c[k][1] ? ' · 표시 ' + c[k][1] + '개' : '') + '</span></p>'; }).join('') + x.log.map(line).join('') + '</section>';
            }).join('') + (l.length > max ? '<button type="button" class="lg-m" data-more>더 보기</button>' : '');
            box.scrollTop = y;
        }
        box.addEventListener('click', function (e) {
            var b = e.target.closest('button'); if (!b) return; var v = b.dataset;
            if (v.back) { E.back(v.back); draw(); E.toast('되살렸어요'); }
            else if (v.del) sure('이 기록을 지울까요?', '지우면 되돌릴 수 없어요', function () { E.drop(v.del); draw(); });
            else if (v.day) sure(when(v.day) + ' 기록을 지울까요?', '공부 시간 · 푼 수 · 회독 기록이 지워져요', function () { E.dropDay(v.day); draw(); });
            else if (v.all != null) sure('학습 기록을 전부 지울까요?', '공부 시간 · 푼 수 · 회독 기록이 모두 지워져요', function () { E.dropDay(); draw(); });
            else if (v.more != null) { max += 60; draw(); }
        });
        draw();
    }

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
    window.EnLog = { open: open, reset: reset };
})();
