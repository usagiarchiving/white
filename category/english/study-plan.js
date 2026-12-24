/* study-plan.js — 망각곡선 일정 (에빙하우스) · window.EnPlan · 학습 화면(learn.js) · 영어단어 · 학습 기록 화면이 같이 씀 · 책 내용 모름
   · 하루 = 새 것 한 묶음 + 다시 볼 묶음: 1일 1 / 2일 1+2 / 3일 2+3 / 4일 1+3+4 / 5일 2+4+5 … = 외운 날부터 1 · 3 · 7 · 15 · 30일 뒤 다시 (GAP = 바로 앞에 본 날부터 며칠)
     하루 빠지면: 못 본 것은 다음에 열 때 같이 나오고, 그 다음 날짜는 실제로 본 날부터 다시 셈 · 하루 복습은 5묶음까지 (넘치면 다음 날)
   · 하루치가 다 끝나야(틀린 것까지 다 맞아야) 본 것으로 침 · 중간에 나가면 그 묶음 그대로 이어서 (run)
   · 저장 = EnStudy.plan(id) (드라이브) · 기록 줄 = EnStudy.note ({ k:'plan' 하루 개수 정함 } · { k:'day' 하루 끝 }) */
(function () {
    if (window.EnPlan) return;
    var E = window.EnStudy, IC = E.IC, esc = E.esc, GAP = [1, 2, 4, 8, 15], MAX = 5;
    var add = function (d, n) { return new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10); };
    var next = function (s) { return !s || !s.d || s.r.length >= GAP.length ? '' : add(s.r[s.r.length - 1] || s.d, GAP[s.r.length]); };   // 다음에 볼 날
    var left = function (p, keys) { var has = {}; p.sets.forEach(function (s) { if (s.d) s.k.forEach(function (k) { has[k] = 1; }); }); return keys.filter(function (k) { return !has[k]; }); };
    // 그 날 할 것: { rev:[묶음 번호 …], neu: 새 묶음 번호 | -1, keys, cnt } · more = 오늘 새 것을 이미 했어도 하나 더
    function today(p, keys, day, more) {
        var rev = p.sets.map(function (s, i) { return [next(s), i]; }).filter(function (x) { return x[0] && x[0] <= day; }).sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] - b[1]; }).slice(0, MAX).map(function (x) { return x[1]; }).sort(function (a, b) { return a - b; });
        var nw = !more && p.sets.some(function (s) { return s.d === day; }) ? [] : left(p, keys).slice(0, p.n), neu = nw.length ? p.sets.filter(function (s) { return s.d; }).length : -1;
        return { rev: rev, neu: neu, nw: nw, s: rev.concat(neu < 0 ? [] : neu), cnt: rev.reduce(function (n, i) { return n + p.sets[i].k.length; }, 0) + nw.length };
    }
    var label = function (t) { return t.s.map(function (i) { return i + 1; }).join(' + '); };
    function mark(p, t, day) { if (t.neu >= 0) p.sets[t.neu] = { k: t.nw, d: day, r: [] }; t.rev.forEach(function (i) { p.sets[i].r.push(day); }); }
    // 앞으로 n일 (날마다 다 한다고 치고) · from = 오늘 것이 남았으면 오늘부터
    function ahead(p, keys, n, day) { p = JSON.parse(JSON.stringify(p)); p.sets = p.sets.filter(function (s) { return s.d; }); var o = []; for (var i = 0; i < n; i++) { var d = add(day, i), t = today(p, keys, d); if (t.s.length) o.push(Object.assign({ d: d }, t)); mark(p, t, d); } return o; }
    // 지금 할 것 (하던 게 있으면 그대로)
    function now(id, keys, more) {
        var p = E.plan(id); if (!p) return null; var S = E.round('d:' + id), run = p.run, t;
        if (S && run) { t = { rev: run.rev, neu: run.neu, nw: run.nw, s: run.rev.concat(run.neu < 0 ? [] : run.neu) }; t.cnt = t.rev.reduce(function (n, i) { return n + (p.sets[i] ? p.sets[i].k.length : 0); }, 0) + t.nw.length; t.on = S; }
        else t = today(p, keys, E.day(), more);
        t.p = p; t.label = label(t); t.day = t.neu >= 0 ? t.neu + 1 : p.sets.length; t.keys = t.rev.reduce(function (a, i) { return a.concat(p.sets[i] ? p.sets[i].k : []); }, []).concat(t.nw); return t;
    }
    function begin(id, t) { var p = E.plan(id); p.run = { rev: t.rev, neu: t.neu, nw: t.nw }; E.plan(id, p); }
    function finish(id, t, name, S, pct) {   // 하루치 끝 → 묶음마다 날짜 · 기록 한 줄
        var p = E.plan(id), d = E.day(); if (!p) return; t.rev = t.rev.filter(function (i) { return p.sets[i]; }); mark(p, t, d); delete p.run; E.plan(id, p);
        E.note({ k: 'day', id: 'd:' + id, name: name, day: t.neu >= 0 ? t.neu + 1 : 0, w: t.s.map(function (i) { return i + 1; }), neu: t.nw.length, rev: t.cnt - t.nw.length, laps: S.h.length, pct: pct, ks: t.keys, m: S.m });
    }
    var date = function (d) { return d === E.day() ? '오늘' : d === add(E.day(), 1) ? '내일' : +d.slice(5, 7) + '월 ' + +d.slice(8) + '일'; };
    function coming(id, keys) { var p = E.plan(id); if (!p) return null; var l = ahead(p, keys, 40, add(E.day(), 1)); return l[0] ? { d: l[0].d, when: date(l[0].d), label: label(l[0]), cnt: l[0].cnt } : null; }

    /* ---------------- 하루에 몇 개? (처음 · 바꾸기) ---------------- */
    // o { id, name 'PART 1', keys, word, title } → cb() 정하고 나서
    function choose(o, cb) {
        var p = E.plan(o.id), opts = o.word ? [10, 20, 30, 50] : [5, 10, 15, 20], n = p ? p.n : o.word ? 20 : 10;
        var d = window.EnLog.sheet('lg-r pl-s', '하루 학습량'), box = d.firstElementChild;
        box.innerHTML = '<div class="lg-h"><b>' + esc(o.name) + (p ? ' 하루 학습량' : ' · 하루에 몇 개씩 할까요?') + '</b><button type="button" data-shut aria-label="닫기">' + IC.x + '</button></div>' +
            '<div class="r"><b>새 ' + (o.word ? '단어' : '문장') + '</b><span class="lx-r" role="group" aria-label="하루 개수">' + opts.map(function (x) { return '<button type="button" data-n="' + x + '">' + x + '개</button>'; }).join('') + '<input type="text" inputmode="numeric" maxlength="3" placeholder="직접" aria-label="직접 넣기"></span></div><div data-v></div><button type="button" class="lx-go" data-ok>' + (p ? '바꾸기' : '시작하기') + '</button>';
        var inp = box.querySelector('input'); if (opts.indexOf(n) < 0) inp.value = n;
        function draw() {
            box.querySelectorAll('[data-n]').forEach(function (b) { b.setAttribute('aria-pressed', !inp.value && +b.dataset.n === n); });
            var q = p || { n: n, sets: [] }, l = ahead(Object.assign({}, q, { n: n }), o.keys, 5, p && p.sets.some(function (s) { return s.d === E.day(); }) ? add(E.day(), 1) : E.day()), rest = left(q, o.keys).length;
            box.querySelector('[data-v]').innerHTML = '<div class="pl-t">' + l.map(function (t) { return '<p><b>' + (t.neu >= 0 ? t.neu + 1 + '일차' : '복습') + '</b><span>' + label(t) + '</span><small>' + t.cnt + '개</small></p>'; }).join('') + '</div><p class="lg-t">외운 건 1 · 3 · 7 · 15 · 30일 뒤에 다시 나와요<br>' + (rest ? '남은 새 ' + (o.word ? '단어 ' : '문장 ') + rest + '개 · ' + Math.ceil(rest / n) + '일이면 다 봐요' : '새로 할 것은 다 했어요') + '</p>';
        }
        inp.addEventListener('input', function () { var v = parseInt(inp.value.replace(/\D/g, ''), 10); inp.value = v || ''; n = Math.min(300, v || p && p.n || opts[1]); draw(); });
        box.addEventListener('click', function (e) {
            var b = e.target.closest('button'); if (!b) return; if (b.dataset.n) { inp.value = ''; n = +b.dataset.n; return draw(); } if (b.dataset.ok == null) return;
            d.shut(); set(o, n); if (cb) cb();
        });
        draw();
    }
    function set(o, n) {
        var p = E.plan(o.id), was = p ? p.n : 0; if (was === n) return; if (p) p.n = n; else p = { id: Date.now(), n: n, sets: [] }; E.plan(o.id, p);
        if (o.word && E.goal() !== n) E.goal(n); E.note({ k: 'plan', name: o.name, n: n, was: 0, from: was });
    }

    /* ---------------- 일정 보기 ---------------- */
    function table(id, keys, n) {
        var p = E.plan(id); if (!p) return ''; var td = p.sets.some(function (s) { return s.d === E.day(); }), l = ahead(p, keys, n || 14, E.day());
        return '<div class="pl-t">' + (td && !(l[0] && l[0].d === E.day()) ? '<p><b>오늘</b><span>끝</span><small>' + IC.check + '</small></p>' : '') + l.map(function (t) { return '<p><b>' + date(t.d) + '</b><span>' + label(t) + (t.neu >= 0 ? '' : ' <i>복습만</i>') + '</span><small>' + t.cnt + '개</small></p>'; }).join('') + '</div>';
    }
    function show(o) {
        var p = E.plan(o.id); if (!p) return; var d = window.EnLog.sheet('lg', '일정'), box = d.firstElementChild, i = 0;
        box.innerHTML = '<div class="lg-h"><b>' + esc(o.name) + ' 일정</b><button type="button" data-shut aria-label="닫기">' + IC.x + '</button></div>' + table(o.id, o.keys, 14) +
            (p.sets.some(function (s) { return s.d; }) ? '<p class="pl-h">지금까지<small>● = 다시 본 횟수</small></p><div class="pl-t">' + p.sets.filter(function (s) { return s.d; }).map(function (s) { var nx = next(s); i++; return '<p><b>' + i + '</b><span>' + s.k.length + '개 · ' + date(s.d) + '</span><i class="pl-d" role="img" aria-label="다시 본 횟수 ' + s.r.length + '">' + GAP.map(function (g, k) { return '<u' + (k < s.r.length ? ' class="on"' : '') + '></u>'; }).join('') + '</i><small>' + (nx ? date(nx < E.day() ? E.day() : nx) : '다 봄') + '</small></p>'; }).join('') + '</div>' : '');
    }
    window.EnPlan = { now: now, begin: begin, finish: finish, coming: coming, choose: choose, set: set, table: table, show: show, test: { today: today, ahead: ahead, mark: mark, label: label, next: next } };
})();
