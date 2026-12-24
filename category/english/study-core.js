/* ==========================================================================
   study-core.js — English(B) 학습 기록 한 곳 (상태 아이콘 X · 화살표 · 체크 / 학습 시간 / 하루 목표) · window.EnStudy
   --------------------------------------------------------------------------
   · 저장: 이 기기 localStorage en_prog + 드라이브 English 폴더 english-study.json 의 `prog` 칸 (공부 툴바 studytool.js 와 같은 파일)
     { v:1, st:{ 자리: [0|1|2|3, 초] }, act:{ 기기:{ 'YYYY-MM-DD':{ words|pocket|main:[초, 푼 수], quiz:[맞힘, 전체] } } }, goal:[n, 초], tm:{ PB01:[…] }, ls:{ 레슨: [끝낸 수, 가장 높은 정확도 %, 초] } }   (ls = 학습 화면 learn.js)
     plan:{ 묶음:{ id 시작한 때, u, n 하루 몇 개, sets:[{ k:[자리], d 처음 외운 날, r:[복습한 날…] }], run 지금 하는 것 } } 망각곡선 일정 (계산 · 창은 study-plan.js · off:1 = 리셋함)
     log:{ 번호:{ u 고친 때, at, k:'done'|'reset'|'day'(망각곡선 하루)|'plan'(하루 개수 정함), … } } 학습 기록 한 줄 (회독 끝 · 리셋 · 지우면 { del:1 } 만 남겨 다른 기기에서도 지워짐) · rs:{ 레슨:[고친 때, 회독 수에서 뺄 값, 리셋한 때] }
     리셋 reset() = 표시(st) · 진도(rd) · 회독 수(rs)만 처음으로, 공부 시간 · 푼 수 · 회독 기록은 그대로 + 리셋 전 표시를 log 에 넣어 둠 (되살리기 back()) / 진짜 지우기 = drop(번호) · dropDay(날짜) (그 날 act = { g: 지운 때 })  화면은 study-log.js
     상태 1 = X(틀림) · 2 = 화살표(보류) · 3 = 체크(외움) · 0 = 껐음 / 자리마다 늦게 고친 쪽이 이김 · 시간은 기기마다 따로 적어서 합침 (두 기기가 안 덮음)
   · 같은 파일을 툴바도 쓰니까 GDrive.putJSON 을 감싸서 누가 쓰든 (드라이브 것 읽기 → prog 합치기 → 쓰기) 한 줄로 · 못 읽었으면 안 씀
   · 자리 이름: pb:<PART>:<번호> (포켓북 문장 · 단어 = PART 1) · pt:<PART>:<지문> (템플릿 · 패턴) · mp:P1_04 (메인 책 음원) · w:<id> (모르는 단어)
   · 학습 시간 = 화면 열어 둔 시간 + (화면 꺼져도) MP3 듣는 시간 · 겹치면 한 번만
   ========================================================================== */
(function () {
    if (window.EnStudy) return;
    var LS = 'en_prog', DIRTY = 'en_prog_dirty', DEV = 'en_dev', FILE = 'english-study.json', FID = 'en_study_fid', TOOL = 'en_study';
    var CAT = { 'cb-words': 'words', 'cb-pocket': 'pocket', 'cb-main': 'main', 'cb-learn': 'pocket' };
    var ls = { get: function (k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }, set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };
    var json = function (s, d) { try { return JSON.parse(s) || d; } catch (e) { return d; } };
    var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
    var now = function () { return Math.floor(Date.now() / 1000); };
    var kst = function () { return new Date(Date.now() + 324e5).toISOString().slice(0, 19) + '+09:00'; };
    var day = function (t) { return new Date((t ? t * 1000 : Date.now()) + 324e5).toISOString().slice(0, 10); };
    var hash = function (s) { var h = 5381; s = String(s).toLowerCase().replace(/[^a-z0-9가-힣]/g, ''); for (var i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return h.toString(36); };
    var dev = ls.get(DEV); if (!dev) { dev = Math.random().toString(36).slice(2, 8); ls.set(DEV, dev); }

    /* ---------------- 기록 ---------------- */
    var P = norm(json(ls.get(LS), {})), subs = [];
    function norm(p) { p = p && typeof p === 'object' ? p : {}; return { v: 1, st: p.st || {}, act: p.act || {}, goal: p.goal || [30, 0], tm: tidy(p.tm), ls: p.ls || {}, rd: p.rd || {}, log: p.log || {}, rs: p.rs || {}, plan: p.plan || {} }; }
    function tidy(t) { t = Object.assign({}, t || {}); delete t.PB01; return t; }   // 예전에 못 맞춘 단어 자리는 버림 (PB01v2 로 다시 잼)
    function merge(a, b) {
        a = norm(a); b = norm(b);
        var o = { v: 1, st: Object.assign({}, a.st), act: JSON.parse(JSON.stringify(a.act)), goal: b.goal[1] > a.goal[1] ? b.goal : a.goal, tm: Object.assign({}, b.tm, a.tm), ls: Object.assign({}, a.ls), rd: Object.assign({}, a.rd), log: Object.assign({}, a.log), rs: Object.assign({}, a.rs), plan: Object.assign({}, a.plan) };
        Object.keys(b.plan).forEach(function (k) { o.plan[k] = o.plan[k] ? both(o.plan[k], b.plan[k]) : b.plan[k]; });
        Object.keys(b.log).forEach(function (k) { if (!o.log[k] || b.log[k].u > o.log[k].u) o.log[k] = b.log[k]; }); Object.keys(b.rs).forEach(function (k) { if (!o.rs[k] || b.rs[k][0] > o.rs[k][0]) o.rs[k] = b.rs[k]; });
        Object.keys(b.rd).forEach(function (k) { if (!o.rd[k] || b.rd[k].at > o.rd[k].at) o.rd[k] = b.rd[k]; });   // 회독 중이던 자리 = 늦게 한 쪽
        Object.keys(b.ls).forEach(function (k) { var x = b.ls[k], y = o.ls[k]; o.ls[k] = y ? [Math.max(x[0], y[0]), Math.max(x[1], y[1]), Math.max(x[2], y[2])] : x; });
        Object.keys(b.st).forEach(function (k) { if (!o.st[k] || b.st[k][1] > o.st[k][1]) o.st[k] = b.st[k]; });
        var gen = function (Y) { return typeof Y.g === 'number' ? Y.g : 0; };   // 그 날 기록을 지운 때 (늦게 지운 쪽이 이김)
        Object.keys(b.act).forEach(function (d) { var D = o.act[d] = o.act[d] || {}; Object.keys(b.act[d]).forEach(function (y) {
            var X = b.act[d][y], Y = D[y]; if (!Y || gen(X) > gen(Y)) { D[y] = JSON.parse(JSON.stringify(X)); return; } if (gen(X) < gen(Y)) return;
            Object.keys(X).forEach(function (c) { if (c === 'g') return; var x = X[c], z = Y[c] || [0, 0]; Y[c] = [Math.max(x[0], z[0]), Math.max(x[1], z[1])]; });
        }); });
        return o;
    }
    function both(a, b) {   // 같은 일정을 두 기기에서: 하루치마다 더 나간 쪽
        if (a.id !== b.id) return a.id > b.id ? a : b; var x = a.u >= b.u ? a : b, y = x === a ? b : a, n = Object.assign({}, x, { sets: (x.sets || []).slice() }), far = function (s) { return s ? (s.d ? 1 : 0) + s.r.length : -1; };
        (y.sets || []).forEach(function (s, i) { if (far(s) > Math.max(0, far(n.sets[i])) && i <= n.sets.length) n.sets[i] = s; }); return n;
    }
    function plan(k, v) { if (v === undefined) return P.plan[k] && !P.plan[k].off ? JSON.parse(JSON.stringify(P.plan[k])) : null; P.plan[k] = Object.assign({}, v, { u: Date.now() }); touch(); tell(); }
    function keep() { ls.set(LS, JSON.stringify(P)); }
    function touch(ms) { keep(); ls.set(DIRTY, '1'); later(ms == null ? 2500 : ms); }
    function tell(k) { subs = subs.filter(function (s) { return !s.el || s.el.isConnected; }); subs.forEach(function (s) { s.fn(k); }); }
    function get(k) { return P.st[k] ? P.st[k][0] : 0; }
    function set(k, v) {
        P.st[k] = [v, now()];
        if (v) act(catOf(), 0, 1);
        touch(); paint(k); tell(k);
    }
    function act(cat, sec, n) {
        if (!cat) return;
        var D = P.act[dev] = P.act[dev] || {}, Y = D[day()] = D[day()] || {}, c = Y[cat] = Y[cat] || [0, 0];
        c[0] += sec; c[1] += n;
    }
    function catOf() { return document.querySelector('.en-page') ? CAT[location.hash.replace('#', '').split('/')[0]] || '' : ''; }
    function sum(d) { var o = {}; Object.keys(P.act).forEach(function (x) { var Y = P.act[x][d || day()] || {}; Object.keys(Y).forEach(function (c) { if (c === 'g') return; o[c] = o[c] || [0, 0]; o[c][0] += Y[c][0]; o[c][1] += Y[c][1]; }); }); return o; }

    // 레슨 하나 끝 (learn.js) · 연속 학습한 날 (문제를 푼 날만 · 오늘 아직이면 어제까지)
    function lesson(id, pct, more) {   // more = { name, laps, cnt } 학습 기록에 적을 것 · 읽을 때는 리셋한 뒤 것만
        var a = P.ls[id] || [0, 0, 0], b = (P.rs[id] || [0, 0])[1]; if (pct == null) return a[0] > b ? [a[0] - b, a[1], a[2]] : null;
        old(); P.ls[id] = [a[0] + 1, Math.max(a[1], pct), now()]; note(Object.assign({ k: 'done', id: id, n: a[0] + 1 - b, pct: pct }, more)); touch(); tell();
    }
    /* ---------------- 학습 기록 한 줄 · 리셋 · 지우기 ---------------- */
    function note(x) { var t = Date.now(), k = dev + t.toString(36); while (P.log[k]) k += '_'; P.log[k] = Object.assign(x, { u: t, at: t }); return k; }
    function old() {   // 기록 줄이 생기기 전에 끝낸 회독 → 한 줄로
        var has = {}; Object.keys(P.log).forEach(function (k) { if (P.log[k].id) has[P.log[k].id] = 1; });
        Object.keys(P.ls).forEach(function (id) { var a = P.ls[id]; if (!has[id] && a[0]) P.log['o:' + id] = { u: 1, at: a[2] * 1000, k: 'done', id: id, n: a[0], pct: a[1], all: 1 }; });
    }
    function days() {   // 날짜마다 { d, cat:{ words:[초, 수] … }, log:[줄] } 최신부터
        old(); var m = {}, at = function (d) { return m[d] = m[d] || { d: d, cat: {}, log: [] }; };
        Object.keys(P.act).forEach(function (x) { Object.keys(P.act[x]).forEach(function (d) { if (m[d]) return; var c = sum(d); if (Object.keys(c).some(function (k) { return c[k][0] >= 30 || c[k][1]; })) at(d).cat = c; }); });
        Object.keys(P.log).forEach(function (k) { var x = P.log[k]; if (!x.del) at(day(x.at / 1000)).log.push(Object.assign({ key: k }, x)); });
        return Object.keys(m).sort().reverse().map(function (d) { m[d].log.sort(function (a, b) { return b.at - a.at; }); return m[d]; });
    }
    // o { name, keys 표시 자리, marks [지울 상태], ids 레슨 (진도 · 회독 수) } → 바뀐 게 있으면 기록 번호
    function count(o) { var c = [0, 0, 0, 0], n = 0; (o.keys || []).forEach(function (k) { var v = get(k); if (v && o.marks.indexOf(v) >= 0) c[v]++; }); (o.ids || []).forEach(function (id) { if ((P.rd[id] && P.rd[id].q) || lesson(id) || plan(id)) n++; }); return { s: c, n: n }; }
    function reset(o) {
        var c = count(o), t = Date.now(), st = {}, rd = {}, rs = {}, pl = {}; if (!(c.s[1] + c.s[2] + c.s[3] + c.n)) return '';
        (o.keys || []).forEach(function (k) { var v = get(k); if (v && o.marks.indexOf(v) >= 0) { st[k] = P.st[k]; P.st[k] = [0, Math.max(now(), P.st[k][1] + 1)]; } });
        (o.ids || []).forEach(function (id) {
            if (P.rd[id] && P.rd[id].q) { rd[id] = P.rd[id]; P.rd[id] = { at: t }; }
            if (plan(id)) { pl[id] = plan(id); P.plan[id] = { id: t, u: t, off: 1, sets: [] }; }
            if (lesson(id)) { rs[id] = P.rs[id] || [0, 0, 0]; P.rs[id] = [t, P.ls[id][0], t]; }
        });
        var k = note({ k: 'reset', name: o.name, s: c.s, c: c.n, was: { st: st, rd: rd, rs: rs, pl: pl } });
        Object.keys(P.log).filter(function (x) { return P.log[x].was; }).sort(function (a, b) { return P.log[b].at - P.log[a].at; }).slice(6).forEach(function (x) { delete P.log[x].was; P.log[x].u = t; });   // 되살리기는 최근 6번까지 (파일이 커지지 않게)
        touch(); paintAll(); tell(); return k;
    }
    function back(k) {   // 리셋 되살리기: 그 뒤 새로 표시한 것 · 새로 시작한 진도는 그대로 둠
        var x = P.log[k], w = x && x.was; if (!w) return; var t = Date.now();
        Object.keys(w.st).forEach(function (i) { if (!get(i)) P.st[i] = [w.st[i][0], Math.max(now(), (P.st[i] || [0, 0])[1] + 1)]; });
        Object.keys(w.rd).forEach(function (i) { if (!(P.rd[i] && P.rd[i].q)) P.rd[i] = Object.assign({}, w.rd[i], { at: t }); });
        Object.keys(w.rs).forEach(function (i) { if (P.rs[i] && P.rs[i][2] === x.at) P.rs[i] = [t, w.rs[i][1], w.rs[i][2] || 0]; });
        Object.keys(w.pl || {}).forEach(function (i) { if (!plan(i)) P.plan[i] = Object.assign({}, w.pl[i], { id: t, u: t }); });
        P.log[k] = { u: t, at: x.at, del: 1 }; touch(); paintAll(); tell();
    }
    function drop(k, quiet) {   // 기록 한 줄 지우기 · 회독 기록이면 회독 수도 줄어듦 (리셋 전 것은 이미 빠져 있음)
        var x = P.log[k], t = Date.now(); if (!x || x.del) return;
        if (x.k === 'done') { var r = P.rs[x.id] || [0, 0, 0]; if (x.at > (r[2] || 0)) P.rs[x.id] = [t, Math.min(P.ls[x.id] ? P.ls[x.id][0] : 0, r[1] + (x.all ? x.n : 1)), r[2] || 0]; }
        P.log[k] = { u: t, at: x.at, del: 1 }; if (x.id) P.log[k].id = x.id; if (!quiet) { touch(); tell(); }
    }
    function dropDay(d) {   // d 없으면 전부
        var t = Date.now(); old(); Object.keys(P.act).forEach(function (x) { Object.keys(P.act[x]).forEach(function (y) { if (!d || y === d) P.act[x][y] = { g: t }; }); });
        Object.keys(P.log).forEach(function (k) { if (!d || day(P.log[k].at / 1000) === d) drop(k, true); }); touch(); tell();
    }
    // 회독 중인 자리 (learn.js) : { r 바퀴, q 이번 바퀴 남은 것, w 이번에 틀린 것, n 이번 바퀴 개수, h [[개수, 맞은 수]…], m {열쇠: 틀린 번수} } · 끝나면 빈 자리만
    function round(id, s) { if (s === undefined) return P.rd[id] && P.rd[id].q ? JSON.parse(JSON.stringify(P.rd[id])) : null; P.rd[id] = Object.assign(s ? JSON.parse(JSON.stringify(s)) : {}, { at: Date.now() }); touch(); }
    function streak() {
        var has = {}, n = 0, t = Math.floor(Date.now() / 1000); Object.keys(P.act).forEach(function (x) { Object.keys(P.act[x]).forEach(function (d) { var Y = P.act[x][d]; if (Object.keys(Y).some(function (c) { return Y[c][1] > 0; })) has[d] = 1; }); });
        if (!has[day(t)]) t -= 86400; while (has[day(t)]) { n++; t -= 86400; } return n;
    }

    /* ---------------- 학습 시간 ---------------- */
    var last = Date.now(), timeDirty = 0;
    setInterval(function () {
        var t = Date.now(), dt = (t - last) / 1000; last = t;
        var on = window.EnAudio && window.EnAudio.playing(), see = document.visibilityState === 'visible', c = catOf() || (on ? CAT[window.EnAudio.home()] : '');   // 다른 화면에서 떠 있는 창으로 듣는 시간도
        if (!c || !(on || see)) return;
        act(c, Math.round(Math.min(dt, on ? 90 : 8)), 0); keep(); timeDirty++;
        if (timeDirty >= 36) { timeDirty = 0; touch(0); }   // 3분에 한 번 드라이브로
    }, 5000);
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden' ? (timeDirty || ls.get(DIRTY)) : ls.get(DIRTY)) { timeDirty = 0; touch(0); } });

    /* ---------------- 드라이브 (english-study.json · 툴바와 같은 파일) ---------------- */
    var chain = Promise.resolve(), timer = 0;
    function hook() {
        var G = window.GDrive; if (!G || G.__prog) return G;
        G.__prog = true;
        var put = G.putJSON;
        G.putJSON = function (fo, name, data, id) {
            if (name !== FILE) return put(fo, name, data, id);
            return (chain = chain.catch(function () {}).then(function () { return write(G, put, fo, data, id); }));
        };
        return G;
    }
    function find(G, fo, id) {
        id = id || ls.get(FID); if (id) return Promise.resolve(id);
        return G.list(fo).then(function (fs) { var f = fs.find(function (x) { return x.name === FILE; }); return f ? f.id : ''; });
    }
    function read(G, id) { return id ? G.json(id).catch(function (e) { if (e.status === 404) return null; throw e; }) : Promise.resolve(null); }   // 못 읽으면 쓰지도 않음 (기록 지킴)
    function write(G, put, fo, data, id) {
        return find(G, fo, id).then(function (i) {
            return read(G, i).then(function (r) {
                if (!r) i = '';
                P = merge(P, r && r.prog); keep();
                var base = data;
                if (!base) { var l = json(ls.get(TOOL), null); base = r && !(l && (l.at || '') > (r.at || '')) ? r : l || r || { v: 1, at: '', hl: [], bm: [], words: [] }; }   // 툴바 것(형광펜 · 북마크 · 단어)은 늦게 고친 쪽 그대로
                return put(fo, FILE, Object.assign({}, base, { prog: P }), i || null);
            });
        }).then(function (r) { if (r && r.id) ls.set(FID, r.id); return r; });
    }
    function later(ms) { clearTimeout(timer); timer = setTimeout(push, ms); }
    function push() {
        var G = hook(); if (!G || !G.connected()) return Promise.resolve();
        ls.set(DIRTY, '');
        return G.folder().then(function (fo) { return G.putJSON(fo, FILE, null, null); }).then(function () { tell(); }, function (e) { ls.set(DIRTY, '1'); console.warn('[study-core] 드라이브', e); });
    }
    function sync() {
        var G = hook(); if (!G || !G.connected()) return Promise.resolve();
        if (ls.get(DIRTY)) return push();
        return G.folder().then(function (fo) { return find(G, fo); }).then(function (id) { return read(G, id).then(function (r) {
            if (!r || !r.prog) return; if (id) ls.set(FID, id);
            P = merge(P, r.prog); keep(); paintAll(); tell();
        }); }).catch(function (e) { console.warn('[study-core] sync', e); });
    }

    /* ---------------- 아이콘 · 상태 버튼 ---------------- */
    var S = function (d, w) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + (w || 2) + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; };
    var IC = {
        x: S('<path d="M6 6l12 12M18 6L6 18"/>', 2.4), arrow: S('<path d="M4 12h15M13 6l6 6-6 6"/>', 2.4), check: S('<path d="M5 12.5l4.5 4.5L19.5 7"/>', 2.4),
        vol: S('<path d="M4 9.5v5h3.5L12 18.5v-13L7.500 9.500z"/><path d="M15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a7.800 7.800 0 0 1 0 11"/>'),
        play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.800v14.400a.9.9 0 0 0 1.370.77l11.500-7.200a.9.9 0 0 0 0-1.540L8.370 4.030A.9.9 0 0 0 7 4.800z"/></svg>',
        stop: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1.300"/><rect x="14" y="5" width="4" height="14" rx="1.300"/></svg>',
        wave: '<svg viewBox="0 0 24 24" fill="currentColor" class="en-wv" aria-hidden="true"><rect x="3.5" y="5" width="3.4" height="14" rx="1.7"/><rect x="10.3" y="5" width="3.4" height="14" rx="1.7"/><rect x="17.1" y="5" width="3.4" height="14" rx="1.7"/></svg>',
        eye: S('<path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z"/><circle cx="12" cy="12" r="2.800"/>'),
        eyeoff: S('<path d="M4 4l16 16M9.500 5.900A9.500 9.500 0 0 1 12 5.500c6 0 9.500 6.500 9.500 6.500a17 17 0 0 1-3 3.700M6.300 7.800A17 17 0 0 0 2.500 12S6 18.500 12 18.500a9.400 9.400 0 0 0 4.400-1.100"/>'),
        list: S('<path d="M4 6.500h11M4 12h7M4 17.500h7"/><path d="M15 12.200v7l5.500-3.500z" fill="currentColor"/>'),
        pen: S('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.500 6.500l4 4"/>'), back: S('<path d="M15 5l-7 7 7 7"/>', 2.200), go: S('<path d="M9 5l7 7-7 7"/>'),
        plan: S('<rect x="4" y="5.500" width="16" height="14.500" rx="3"/><path d="M4 10h16M8.500 3.500v3.500M15.500 3.500v3.500M8.500 14.800l2.200 2.200 4.300-4.300"/>'),
        clock: S('<path d="M4.500 12a7.500 7.500 0 1 0 2.400-5.500M4.500 4v3.800h3.800"/><path d="M12 8v4.300l3 1.700"/>'), trash: S('<path d="M5 7h14M10 7V4.500h4V7M7 7l.8 12.500h8.400L17 7M10.500 10.500v5.500M13.500 10.500v5.500"/>', 1.800), reset: S('<path d="M19 12a7 7 0 1 1-2.300-5.200M19 4v4h-4"/>'),
        mic: S('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3"/>'), search: S('<circle cx="11" cy="11" r="6.500"/><path d="M16 16l4.500 4.500"/>'),
        book: S('<path d="M5 4h10a4 4 0 0 1 4 4v12H9a4 4 0 0 1-4-4z"/><path d="M5 16a4 4 0 0 1 4-4h10"/>'), bm: S('<path d="M7 4h10v16l-5-4-5 4z"/>'), ask: S('<path d="M9 9.200a3 3 0 1 1 4.300 2.700c-.9.450-1.300 1-1.300 2.100"/><path d="M12 17.700v.1"/><circle cx="12" cy="12" r="9"/>'),
        test: S('<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>'), again: S('<path d="M5 12a7 7 0 1 0 2.300-5.200M5 4v4h4"/>'), mark: S('<path d="M5 18L14 4l5 3-9 14H5z"/><path d="M4 21h16"/>')
    };
    var NM = ['', 'x', 'arrow', 'check'], LB = ['', '틀림', '보류', '외움'];
    function status(k) { var v = get(k); return [1, 2, 3].map(function (n) { return '<button type="button" class="' + NM[n] + (v === n ? ' on' : '') + '" data-st="' + n + '" data-k="' + esc(k) + '" aria-label="' + LB[n] + '" aria-pressed="' + (v === n) + '">' + IC[NM[n]] + '</button>'; }).join(''); }
    function draw(b) { var on = get(b.dataset.k) === +b.dataset.st; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }
    function paint(k) { document.querySelectorAll('[data-st][data-k="' + CSS.escape(k) + '"]').forEach(draw); }
    function paintAll() { document.querySelectorAll('[data-st][data-k]').forEach(draw); }
    document.addEventListener('click', function (e) {
        var b = e.target.closest && e.target.closest('[data-st][data-k]'); if (!b || b.dataset.hold) return;
        var n = +b.dataset.st, k = b.dataset.k, was = get(k), to = was === n ? 0 : n; set(k, to);
        if (window.StudyTool && StudyTool.rec) StudyTool.rec(['표시 끔', 'X', '화살표', '체크'][to], function () { set(k, was); return Promise.resolve(); }, function () { set(k, to); return Promise.resolve(); }, true);   // 되돌리기 (사이드바 · 툴바)
    });

    /* ---------------- 모르는 단어 (툴바와 같은 목록 en_study.words) · 알림 ---------------- */
    function tool() { return window.StudyTool ? window.StudyTool.data() : json(ls.get(TOOL), { v: 1, at: '', hl: [], bm: [], words: [] }); }
    function toolSave(d) { d.at = kst(); ls.set(TOOL, JSON.stringify(d)); ls.set(DIRTY, '1'); later(1500); tell(); }
    function words() { return (tool().words || []).filter(function (w) { return !w.done; }); }
    function addWord(w, mean, ctx) {
        var d = tool(); d.words = d.words || [];
        if (d.words.some(function (y) { return y.w.toLowerCase() === w.toLowerCase() && !y.done; })) return toast('이미 모르는 단어에 있어요');
        var x = { id: 'w' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), w: w, ctx: ctx || '', mean: mean || '', done: false, doc: location.hash.replace('#', '').split('/')[0], at: kst() };
        d.words.unshift(x); toolSave(d); toast('모르는 단어 · ' + w);
        if (window.StudyTool && StudyTool.rec) StudyTool.rec('모르는 단어', function () { var t = tool(); t.words = t.words.filter(function (y) { return y.id !== x.id; }); toolSave(t); return Promise.resolve(); }, function () { var t = tool(); t.words.unshift(x); toolSave(t); return Promise.resolve(); }, true);
    }
    function dropWord(w) {   // 모르는 단어에서 빼기 → 있었으면 true
        var d = tool(), low = w.toLowerCase(), hit = (d.words || []).filter(function (y) { return !y.done && y.w.toLowerCase() === low; }); if (!hit.length) return false;
        var out = function () { var t = tool(); t.words = (t.words || []).filter(function (y) { return !hit.some(function (h) { return h.id === y.id; }); }); toolSave(t); return Promise.resolve(); };
        out(); toast('모르는 단어에서 뺌 · ' + w); if (window.StudyTool && StudyTool.rec) StudyTool.rec('모르는 단어 빼기', function () { var t = tool(); t.words = hit.concat(t.words || []); toolSave(t); return Promise.resolve(); }, out, true); return true;
    }
    function meanWord(id, m) { var d = tool(); (d.words || []).forEach(function (w) { if (w.id === id) w.mean = m; }); toolSave(d); }
    var tT = 0;
    function toast(t) {
        var el = document.querySelector('.bk-toast'); if (!el) { el = document.createElement('div'); el.className = 'bk-toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
        el.textContent = t; el.classList.add('on'); clearTimeout(tT); tT = setTimeout(function () { el.classList.remove('on'); }, 2200);
    }

    hook();
    window.EnStudy = {
        get: get, set: set, status: status, IC: IC, esc: esc, hash: hash, day: day, sum: sum, toast: toast, sync: sync, kick: function () { touch(); },
        on: function (el, fn) { subs.push({ el: el, fn: fn }); },
        at: function (k) { return P.st[k] ? P.st[k][1] : 0; },
        quiz: function (ok) { act('quiz', ok ? 1 : 0, 1); touch(); },
        plan: plan, note: function (x) { note(x); touch(); tell(); }, days: days, count: count, reset: reset, back: back, drop: drop, dropDay: dropDay, lesson: lesson, round: round, streak: streak,
        goal: function (n) { if (n) { P.goal = [n, now()]; touch(); tell(); } return P.goal[0]; },
        times: function (name, v) { if (v) { P.tm[name] = v; touch(); } return P.tm[name]; },
        words: words, addWord: addWord, dropWord: dropWord, meanWord: meanWord, marks: function () { return tool().bm || []; }, prog: function () { return P; }
    };
})();
