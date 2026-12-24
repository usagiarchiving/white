/* ==========================================================================
   book-ui.js — 시계토끼 세 화면이 같이 쓰는 그리기 조각 + 포켓북 · 메인 책 (window.EnUI) · 영어단어는 words.js · 모양 book.css
   --------------------------------------------------------------------------
   · open(root): 주소(#cb-words · #cb-pocket · #cb-main)에 맞는 화면을 [data-study] 안에 그림 → 공부 툴바 다시 붙임 (형광펜이 새 글 위에 칠해지게)
     원문이 아직 없으면 '구글로 연결' · 저장해 둔 게 있으면 바로 그리고 뒤에서 새 글 확인
   · 메인 책: 위 = PART 고르기 + 찾기 · 그 밑 = 소개 · 전략 · 기초 … (지금 PART 것만) · PART 하나씩 보임 · 소개 위 '목차' · 영어는 네모 칸(.enb) · 표(.tb) · 영상(.yt = book-video.js)
   · finder(el) = 책 안에서 찾기 (메인 책 · 포켓북 공통)
   · rowHtml(r) = 줄 하나 (포켓북 · 단어 공통): 번호 + 영어 / 한국어 + 스피커 · X · 화살표 · 체크
   ========================================================================== */
(function () {
    if (window.EnUI) return;
    var E = window.EnStudy, IC = E.IC, esc = E.esc;
    var btn = function (cls, attrs, ic, label) { return '<button type="button" class="bk-tap ' + cls + '" ' + attrs + ' aria-label="' + label + '" title="' + label + '" style="position:relative">' + IC[ic] + '</button>'; };

    function rowHtml(r) {
        if (r.head) return '<div class="row pt"><b>' + esc(r.ko) + '</b>' + (r.en[0] ? '<span>' + esc(r.en[0]) + '</span>' : '') + '</div>';
        return '<div class="row' + (r.ex ? ' ex' : '') + '"' + (r.id ? ' data-id="' + esc(r.id) + '"' : '') + '>' + (r.tag ? '<div class="tag">' + esc(r.tag) + '</div>' : '') +
            r.en.map(function (t, i) { return '<div class="en">' + (r.n && !i ? '<span class="no">' + r.n + '</span>' : '') + '<span class="t">' + esc(t) + '</span></div>'; }).join('') +
            '<div class="sub"><span class="ko' + (r.full ? ' t' : '') + '">' + esc(r.ko) + '</span><span class="ic">' + (r.more || '') + (r.au ? '<button type="button" class="vol" data-au="' + esc(r.au) + '" aria-label="듣기">' + IC.vol + '</button>' : '') + (r.key ? E.status(r.key) : '') + '</span></div>' +
            (r.full ? '<div class="full">' + esc(r.full) + '</div>' : '') + '</div>';
    }
    // 가리기 · 뜻 펼치기 (세 화면 공통)
    document.addEventListener('click', function (e) {
        var t = e.target, bk = t.closest && t.closest('.bk'); if (!bk || !window.getSelection().isCollapsed) return;
        var ey = t.closest('[data-eye]');
        if (ey) {
            var box = ey.closest('[data-hide]'), c = 'hide-' + box.dataset.hide, on = !box.classList.contains(c);
            box.classList.toggle(c, on); box.querySelectorAll('.row.show').forEach(function (r) { r.classList.remove('show'); });
            ey.innerHTML = on ? IC.eyeoff : IC.eye; ey.classList.toggle('on', on); ey.setAttribute('aria-pressed', on); return;
        }
        if (t.closest('button, a, input, summary, mark')) return;
        var row = t.closest('.row'); if (row) {
            if (t.closest('.hide-en') && t.closest('.en') || t.closest('.hide-ko') && t.closest('.ko, .full')) return row.classList.toggle('show');
            if (t.closest('.ko.t, .full')) row.classList.toggle('open');
            return;
        }
        var s = t.closest('.tt'); if (s) s.classList.toggle('open');
    });

    /* ---------------- 위 고르기 바 (스크롤 따라 지금 자리) ---------------- */
    function nav(items, lead, tail) { return '<div class="bk-top"><nav class="bk-nav bk-glass" data-lg="pill" aria-label="바로 가기">' + (lead ? '<small>' + lead + '</small>' : '') + items.map(function (x, i) { return '<button type="button" data-to="' + esc(x[0]) + '"' + (i ? '' : ' class="on"') + '>' + esc(x[1]) + '</button>'; }).join('') + (tail || '') + '</nav></div>'; }
    var SEEK = '<button type="button" class="sk" data-find aria-label="찾기" title="찾기">' + IC.search + '</button>';
    function spy(el) {
        var bs = Array.prototype.slice.call(el.querySelectorAll('[data-to]')); if (!bs.length) return;
        var to = bs.map(function (b) { return el.querySelector('[data-at="' + b.dataset.to + '"]'); }), wait = 0, now = -1, seen = function (x) { return x.offsetParent && !x.closest('[hidden]'); }, pinH = function () { return el.__pinH ? el.__pinH() : 0; };
        var see = function () {
            wait = 0; if (!el.isConnected) return window.removeEventListener('scroll', on);
            var i = 0; to.forEach(function (x, k) { if (x && seen(x) && (x.getBoundingClientRect().top < 130 + pinH() || !seen(to[i]))) i = k; });
            if (i !== now) { now = i; bs.forEach(function (b, k) { b.classList.toggle('on', k === i); }); var n = bs[i].parentElement; if (n.scrollWidth > n.clientWidth) n.scrollTo({ left: bs[i].offsetLeft - 60, behavior: 'smooth' }); }
        }, on = function () { if (!wait) wait = requestAnimationFrame(see); };
        window.addEventListener('scroll', on, { passive: true }); el.__spy = function () { now = -1; see(); };
        el.addEventListener('click', function (e) { var b = e.target.closest('[data-to]'); if (b) { var x = to[bs.indexOf(b)]; if (x) window.scrollTo({ top: Math.max(0, x.getBoundingClientRect().top + window.scrollY - (el.querySelector('.bk-top.two') ? 96 : 52) - pinH()), behavior: 'smooth' }); } });
        see();
    }
    var lecture = function (v) { return v ? '<a class="bk-tap" style="position:relative;color:inherit" target="_blank" rel="noopener" href="https://drive.google.com/file/d/' + encodeURIComponent(v.id) + '/view" aria-label="강의 보기 · ' + esc(v.name) + '" title="' + esc(v.name) + '">' + IC.play + '</a>' : ''; };

    // 숨은 PART 안 자리로 가기: 소리 창 · 형광펜 모음에서 고른 자리 (포켓북 · 메인 책 공통 · el.__show 가 PART 를 폄)
    function reach(el) {
        var toPlay = function () { var r = window.__enPlay; if (!r || !el.isConnected) return; var b = el.querySelector('[data-au="' + CSS.escape(r) + '"]'); if (!b) return; window.__enPlay = ''; el.__show(b); setTimeout(function () { b.scrollIntoView({ block: 'center' }); }, 60); };
        document.addEventListener('en-show', function f() { if (!el.isConnected) return document.removeEventListener('en-show', f); toPlay(); });
        el.addEventListener('click', function (e) { var h = e.target.closest('[data-act="hl-go"]'), w = h && h.closest('[data-row]'); if (w) el.__show(el.querySelector('mark[data-h="' + CSS.escape(w.dataset.row) + '"]')); }, true);
        toPlay();
    }
    function go(el, x) {   // 그 자리로 + 잠깐 표시
        el.__show(x); for (var d = x.closest('details'); d; d = d.parentElement.closest('details')) d.open = true;
        var t = x.closest('.tt, .row'); if (t && !x.matches('.s')) t.classList.add('open');
        setTimeout(function () { x.scrollIntoView({ block: x.matches('section, .mb-stp') ? 'start' : 'center' }); if (!x.matches('section, .mb-stp')) { x.classList.add('here'); setTimeout(function () { x.classList.remove('here'); }, 2200); } }, 40);
    }

    /* ---------------- 책 안에서 찾기 ---------------- */
    function finder(el, sel) {
        var bk = el.closest('.bk'), box = null, ix = null, wait = 0;
        var norm = function (s) { return s.replace(/\s+/g, ' ').trim(); };
        function shut() { if (!box) return; var x = box; box = null; document.removeEventListener('pointerdown', away, true); x.classList.remove('in'); setTimeout(function () { x.remove(); }, 200); }
        function away(e) { if (!el.isConnected || (box && !box.contains(e.target) && !e.target.closest('[data-find]'))) shut(); }
        function index() {
            ix = []; el.querySelectorAll(sel).forEach(function (n) {
                if (n.parentElement.closest(sel)) return; var c = n.closest('[data-sec]'), en = n.querySelector('.q, .en'), s = norm(Array.prototype.map.call(n.matches('.row, .exl, tr') ? n.querySelectorAll('.en .t, .ko, .full, .q, .tr, td') : [n], function (y) { return y.textContent; }).join(' '));
                if (s) ix.push({ n: n, s: s, l: s.toLowerCase(), w: c ? c.dataset.lb || c.dataset.sec : '' });
            });
        }
        function draw(v) {
            var q = norm(v).toLowerCase(), ws = q.split(' ').filter(Boolean), out = box.querySelector('.fr'); if (!q) { out.innerHTML = ''; return; }
            var hit = ix.filter(function (x) { return ws.every(function (w) { return x.l.indexOf(w) >= 0; }); }); hit.sort(function (a, b) { return (b.l.indexOf(q) >= 0) - (a.l.indexOf(q) >= 0); });   // 그대로 이어진 것 먼저
            out.innerHTML = hit.length ? '<p>' + hit.length + '곳</p>' + hit.slice(0, 80).map(function (x) {
                var at = x.l.indexOf(q), w = q; if (at < 0) { w = ws[0]; at = x.l.indexOf(w); } var a = Math.max(0, at - 26), b = Math.min(x.s.length, at + w.length + 60);
                return '<button type="button" data-n="' + ix.indexOf(x) + '"><small>' + esc(x.w) + '</small><span>' + (a ? '…' : '') + esc(x.s.slice(a, at)) + '<em>' + esc(x.s.slice(at, at + w.length)) + '</em>' + esc(x.s.slice(at + w.length, b)) + (b < x.s.length ? '…' : '') + '</span></button>';
            }).join('') : '<p>찾는 말이 없어요</p>';
        }
        el.addEventListener('click', function (e) {
            if (!e.target.closest('[data-find]')) return; if (box) return shut();
            index(); box = document.createElement('div'); box.className = 'bk-find bk-glass'; box.innerHTML = '<div class="fi">' + IC.search + '<input type="text" enterkeyhint="search" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="책에서 찾기" aria-label="책에서 찾기"><button type="button" aria-label="닫기">' + IC.x + '</button></div><div class="fr"></div>';
            bk.appendChild(box); var me = box, inp = box.querySelector('input'); inp.focus(); requestAnimationFrame(function () { me.classList.add('in'); });
            inp.addEventListener('input', function () { clearTimeout(wait); wait = setTimeout(function () { if (box) draw(inp.value); }, 90); });
            box.addEventListener('keydown', function (e) { if (e.key === 'Escape') shut(); if (e.key === 'Enter' && !e.isComposing) { var f = box.querySelector('[data-n]'); if (f) f.click(); } });
            box.addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; if (!b.dataset.n) return shut(); inp.blur(); var x = ix[+b.dataset.n].n; shut(); go(el, x); });
            document.addEventListener('pointerdown', away, true);
        });
    }

    /* ---------------- 포켓북 ---------------- */
    function pocket(el, B) {
        var ps = [], keys = {}, order = [];
        B.pocket.forEach(function (s) { if (ps.indexOf(s.part) < 0) ps.push(s.part); s.groups.forEach(function (g) { g.rows.forEach(function (r) { if (r.key && !keys[r.key]) { keys[r.key] = 1; if (r.au) order.push(r); } }); }); });
        // PART 하나씩만 보임 (위 바로 고름 · 이 기기에 기억) · 나머지는 숨겨만 둠 (형광펜 · 북마크 자리 그대로)
        var now = 0, KEY = 'en_part'; try { now = +localStorage.getItem(KEY); } catch (e) {}
        el.innerHTML = nav(ps.map(function (p) { return ['p' + p, p]; }), 'PART', SEEK) + '<div class="bk-h"><h1>포켓북</h1><span class="r"><button type="button" class="lrn" data-go="cb-learn">' + IC.pen + '학습</button>' + lecture(B.vids.pocket) + '</span></div>' +
            B.pocket.map(function (s) {
                var nm = 'PART ' + s.part + ' ' + s.title, pg = s.pages.length ? (s.pages[0] + (s.pages.length > 1 ? '–' + s.pages[s.pages.length - 1] : '') + '쪽') : '';
                return '<div data-hide="' + (s.kind === 'words' ? 'ko' : 'en') + '"' + ' data-pt="' + s.part + '"' + '><div class="sh"><span class="pill">PART ' + s.part + '</span><h2>' + esc(s.title) + '</h2>' + (s.mp3 ? '<span class="mp">' + s.mp3 + '</span>' : '') +
                    '<span class="r">' + (s.mp3 ? btn('play', 'data-au="' + s.mp3 + '"', 'play', '전체 듣기') : '') + btn('', 'data-eye aria-pressed="false"', 'eye', s.kind === 'words' ? '뜻 가리기' : '영어 가리기') + '</span></div>' +
                    '<div class="ssub">' + esc([s.sub, pg].filter(Boolean).join(' · ')) + '</div>' +
                    s.groups.map(function (g) { return '<section data-sec="' + esc(nm + (g.name ? ' · ' + g.name : '')) + '">' + (g.name ? '<h3 class="th">' + esc(g.name) + '</h3>' : '') + g.rows.map(rowHtml).join('') + '</section>'; }).join('') + '</div>';
            }).join('') +
            '<div class="bk-bar bk-glass" data-lg="pill"><span class="check" title="외운 개수">' + IC.check + '<b data-c="3">0</b></span><span class="x" title="틀린 개수">' + IC.x + '<b data-c="1">0</b></span><button type="button" data-wrong aria-label="틀린 것만 모아듣기" title="틀린 것만 모아듣기">' + IC.list + '</button></div>';
        var all = Object.keys(keys), wb = el.querySelector('[data-wrong]'), of = function (k) { return +k.split(':')[1] === now; };
        var count = function () { [1, 3].forEach(function (n) { el.querySelector('[data-c="' + n + '"]').textContent = all.filter(function (k) { return of(k) && E.get(k) === n; }).length; }); };
        function show(p, keep) {
            p = ps.indexOf(+p) < 0 ? ps[0] : +p; var same = p === now; now = p; try { localStorage.setItem(KEY, p); } catch (e) {}
            el.querySelectorAll('[data-pt]').forEach(function (x) { x.hidden = +x.dataset.pt !== p; });
            el.querySelectorAll('[data-to]').forEach(function (b) { var on = b.dataset.to === 'p' + p; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
            count(); if (!keep) window.scrollTo({ top: 0, behavior: same ? 'smooth' : 'auto' });
        }
        el.__show = function (x) { var d = x && x.closest('[data-pt]'); if (d && d.hidden) show(d.dataset.pt, true); };   // 숨은 PART 안 자리로 갈 때 먼저 펴기
        el.addEventListener('click', function (e) {
            var b = e.target.closest('[data-to]'); if (b) show(b.dataset.to.slice(1)); }, true);
        show(now, true); reach(el); finder(el, '.row');
        E.on(el, count); queueBtn(el, wb, function () { return order.filter(function (r) { return of(r.key) && E.get(r.key) === 1; }).map(function (r) { return r.au; }); });
    }
    // 모아듣기 버튼: 누르면 차례로 · 다시 누르면 멈춤 · 나오는 줄로 따라감
    function queueBtn(el, b, refs) {
        var show = function () { if (!el.isConnected || !b.isConnected) return document.removeEventListener('en-audio', show); b.innerHTML = EnAudio.queued() ? IC.stop : IC.list; };
        document.addEventListener('en-audio', show); if (EnAudio.queued()) show();
        b.addEventListener('click', function () {
            if (EnAudio.queued()) { EnAudio.stop(); return show(); }
            var l = refs(); if (!l.length) return E.toast('X 표시한 것이 아직 없어요');
            EnAudio.queue(l, function (r) { var x = el.querySelector('.row [data-au="' + CSS.escape(r) + '"]'); if (x) x.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, show); show();
        });
    }

    /* ---------------- 메인 책 ---------------- */
    // 글 조각 → 굵게(강조) · 핑크(강세) · / (끊어 읽기) · 화살표(억양)
    function marks(runs, cut) {   // cut = / 를 끊어 읽기로 (지문 · PART 1 예문만 — 다른 데선 '또는')
        // 화살표 · 끊어 읽기(/)는 앞 낱말에 붙음 (줄이 바뀌어도 혼자 안 떨어짐): 앞 빈칸까지 한 덩어리 .nw
        var GL = cut ? /^\s*(?:[↗↘→]|\/(?=\s|$))/ : /^\s*[↗↘→]/; runs = runs.map(function (r) { return r.slice(); });
        for (var k = 1; k < runs.length; k++) { var sp = /\s+$/.exec(runs[k - 1][0]); if (sp && GL.test(runs[k][0])) { runs[k - 1][0] = runs[k - 1][0].slice(0, sp.index); runs[k][0] = sp[0] + runs[k][0]; } }
        return runs.map(function (r) {
            var h = esc(r[0]).replace(/[A-Za-z]+(?:-[A-Za-z]+)+/g, function (x) { return x.length < 17 ? '<span class="nw">' + x + '</span>' : x; }).replace(/(\s*)([↗↘→])/g, '<span class="nw">$1<i class="ar mk">$2</i></span>').replace(/\[만능(\d-\d+)\]/g, '<i class="rf">만능 $1</i>');
            if (cut) h = h.replace(/(^|\s)\/(?=\s|$)/g, '<span class="nw">$1<i class="sl mk">/</i></span>');
            if (r[2]) h = '<span class="pk">' + h + '</span>';
            return r[1] && r[0].trim() ? '<b>' + h + '</b>' : h;
        }).join('');
    }
    var trim = function (runs) { runs = runs.map(function (r) { return r.slice(); }); while (runs.length && !runs[0][0].trim()) runs.shift(); if (runs.length) runs[0][0] = runs[0][0].replace(/^\s+/, ''); return runs; };
    var str = function (runs) { return runs.map(function (r) { return r[0]; }).join(''); };
    function slice(runs, a, b) { var o = [], i = 0; runs.forEach(function (r) { var x = Math.max(a - i, 0), y = Math.min(b - i, r[0].length); if (y > x) o.push([r[0].slice(x, y), r[1], r[2]]); i += r[0].length; }); return o; }
    function sents(s, re) { var o = [], a = 0, m; while ((m = re.exec(s))) { if (/\b(Mr|Ms|Mrs|Dr|a\.m|p\.m)\.\s*$/.test(s.slice(a, m.index + 1))) continue; o.push([a, m.index + m[0].length]); a = m.index + m[0].length; } if (s.slice(a).trim()) o.push([a, s.length]); return o; }
    // 영어 문장 ↔ 해석 문장 짝 (개수가 달라도 길이로 맞춤 · 1:1 · 1:2 · 2:1)
    function align(en, ko) {
        var N = en.length, M = ko.length, L = function (a) { return a.reduce(function (x, y) { return x + y.length; }, 0); }, te = L(en), tk = L(ko), D = [[0]], F = [], i, j;
        for (i = 0; i <= N; i++) { D[i] = D[i] || []; F[i] = []; for (j = 0; j <= M; j++) { if (!i && !j) continue; D[i][j] = 1e9; [[1, 1, 0], [1, 2, .1], [2, 1, .1], [1, 3, .3], [3, 1, .3]].forEach(function (s) { var a = i - s[0], b = j - s[1]; if (a < 0 || b < 0 || !(D[a][b] < 1e9)) return; var c = D[a][b] + Math.abs(L(en.slice(a, i)) / te - L(ko.slice(b, j)) / tk) + s[2]; if (c < D[i][j]) { D[i][j] = c; F[i][j] = s; } }); } }
        if (!(D[N][M] < 1e9)) return null;
        var o = []; for (i = N, j = M; i > 0 && j > 0;) { var s = F[i][j]; o.unshift([i - s[0], i, ko.slice(j - s[1], j).join(' ')]); i -= s[0]; j -= s[1]; }
        return o;
    }
    function passage(b) {
        var R = trim(b.runs), s = str(R), se = sents(s, /[.?!](?:\s*[↗↘→])?\s+(?=[A-Z])/g), html, m;
        var ko = b.ko ? sents(b.ko, /[.?!]\s+/g).map(function (x) { return b.ko.slice(x[0], x[1]).trim(); }) : [], al = ko.length && align(se.map(function (x) { return s.slice(x[0], x[1]); }), ko);
        if (al) html = al.map(function (x) { return '<span class="s tt" tabindex="0">' + marks(slice(R, se[x[0]][0], se[x[1] - 1][1]), 1) + '<span class="tr">' + esc(x[2]) + '</span></span>'; }).join('');
        else if ((m = /^(Questions? [\d-]+\s*:.*?)\s+(?=Directions\s*:)/.exec(s))) html = '<div class="s hd">' + esc(m[1]) + '</div><span class="s">' + marks(slice(R, m[0].length, s.length), 1) + '</span>' + (b.ko ? '<p class="cap">' + esc(b.ko) + '</p>' : '');
        else html = '<span class="s">' + marks(R, 1) + '</span>' + (b.ko ? '<p class="cap">' + esc(b.ko) + '</p>' : '');
        var has = R.some(function (r) { return r[1] || r[2]; }) || /[↗↘→]/.test(s);
        return (has ? '<div class="pt-t">' + btn('', 'data-mk', 'mark', '표시 켜기 · 끄기') + '<span>굵게 강조 · ' + (R.some(function (r) { return r[2]; }) ? '<i class="pk" style="font-style:normal">핑크</i> 강세 · ' : '') + '<i class="sl">/</i> 끊어 읽기 · <i class="ar">↗↘→</i> 억양</span></div>' : '') + '<div class="pass">' + html + '</div>';
    }
    var word = function (w) { return '<span class="w" data-w="' + esc(w.en) + '" data-m="' + esc(w.ko) + '"><b>' + esc(w.en) + '</b><small>' + esc(w.ko) + '</small></span>'; };
    // 표: 칸 안은 줄마다 영어 + 작은 한국어 · 칸이 많으면 옆으로 밀림
    function table(rows) {
        var big = rows[0].findIndex(function (c) { return /^더 큰/.test(c.t); }); if (big > 0) rows = rows.map(function (r) { r = r.slice(); r.unshift(r.splice(big, 1)[0]); return r; });   // 큰 범위가 왼쪽
        if (rows.length === 2 && rows[0].length > 5) rows = [[{ t: '항목', ln: [] }, { t: '내용', ln: [] }]].concat(rows[0].map(function (c, i) { return [{ t: c.t, ln: [{ runs: [[c.t]], ko: '' }] }, rows[1][i]]; }));   // 칸이 많고 한 줄뿐인 표 = 세로로
        var list = function (c) { return c.ln.length > 2 && c.ln.every(function (l) { return l.ko && str(l.runs).trim().length < 23 && l.ko.length < 14; }); };   // 짧은 낱말만 늘어선 칸 = 두 줄로 나란히
        var n = rows[0].length, all = function (c) { return c.ln.map(function (l) { return (str(l.runs) + ' ' + (l.ko || '')).trim(); }).join(' '); };
        if (/발음기호/.test(rows[0][0].t)) return '<div class="pn">' + rows.slice(1).map(function (r) {   // 단어 · 발음기호 표 = 표 말고 한 줄씩 (단어 /발음/ · 밑에 설명)
            var s = all(r[0]), m = /^(\S.*?)\s*(\/.*\/)$/.exec(s) || [0, s, '']; return '<div class="pr"><p class="q"><span class="w" data-w="' + esc(m[1]) + '" data-m="">' + esc(m[1]) + '</span>' + (m[2] ? ' <i>' + esc(m[2]) + '</i>' : '') + '</p>' + r.slice(1).map(function (c) { var t = all(c); return t ? '<p>' + esc(t) + '</p>' : ''; }).join('') + '</div>';
        }).join('') + '</div>';
        var cell = function (c, i) {
            return c.ln.map(function (l) {
                var s = str(l.runs);
                var d = /^\s*(·|ex )\s*/.exec(s), R = d ? slice(l.runs, d[0].length, s.length) : l.runs, h = /^[^가-힣]*[A-Za-z]/.test(s);
                return '<div class="' + (h ? 'q' : 'k') + (d ? d[1] === '·' ? ' dt' : ' x' : '') + '">' + marks(trim(R)) + '</div>' + (l.ko ? '<small>' + esc(l.ko) + '</small>' : '');
            }).join('');
        };
        return '<div class="tbw"><table class="tb n' + n + '"' + (n > 5 ? ' style="min-width:' + n * 88 + 'px"' : '') + '><thead><tr>' + rows[0].map(function (c) { return '<th>' + esc(c.t) + '</th>'; }).join('') + '</tr></thead><tbody>' + rows.slice(1).map(function (r) { return '<tr>' + r.map(function (c, i) { return n === 2 && i && list(c) ? '<td><div class="tw">' + c.ln.map(function (l) { return '<div>' + cell({ ln: [l] }, i) + '</div>'; }).join('') + '</div></td>' : '<td>' + cell(c, i) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>';
    }
    var video = window.EnVideo.html;   // 영상 칸 (book-video.js)
    // 이어진 영어(예문 · 지문)는 네모 칸 하나로
    function flow(bs) {
        var h = '', en = '', shut = function () { if (en) h += '<div class="enb">' + en + '</div>'; en = ''; };
        bs.forEach(function (b) { if (b.k === 'ex' || b.k === 'pass') en += block(b); else { shut(); h += block(b); } }); shut(); return h;
    }
    function block(b) {
        var k = b.k;
        if (k === 'p') return '<p>' + marks(trim(b.runs)) + '</p>';
        if (k === 'b') return '<p class="b">' + marks(trim(b.runs)) + '</p>';
        if (k === 'li') return '<p class="li' + (/^\s{4,}/.test(str(b.runs)) ? ' in' : '') + '">' + marks(trim(b.runs)) + '</p>';
        if (k === 'cap') return '<p class="cap">' + esc(b.t) + '</p>';
        if (k === 'page') return '<div class="pg">' + b.n + '쪽</div>';
        if (k === 'h') return '<div class="hh"><h4>' + esc(b.t) + (b.hot ? '<i>★빈출</i>' : '') + '</h4>' + (b.mp3 ? chip(b.mp3) : '') + '</div>';
        if (k === 'vid') return video(b);
        if (k === 'ans') return '<details class="card tip an"><summary>정답' + IC.go + '</summary><p>' + esc(b.t) + '</p></details>';
        if (k === 'key') return '<div class="key"><span>Key Point ' + b.n + '</span><h3>' + esc(b.t) + (b.hot ? '<i>★빈출</i>' : '') + '</h3></div>';
        if (k === 'words') return '<div class="ws">' + b.w.map(word).join('') + '</div>';
        if (k === 'voca') return '<div class="ws voca"><em>' + esc(b.nm || 'VOCA') + '</em>' + b.w.map(word).join('') + '</div>';
        if (k === 'ex') return '<div class="exl' + (b.ex ? ' i' : '') + (b.ko ? ' tt" tabindex="0' : '') + '"><div class="q' + (b.dot ? ' dt' : '') + '">' + (b.tg ? '<b class="tg' + (/^[QA]?\d*$/.test(b.tg) ? '' : ' l') + '">' + esc(b.tg) + '</b>' : '') + (b.ar ? '<i class="aw">→</i>' : '') + marks(trim(b.runs), b.tg == null) + '</div>' + (b.ko ? '<div class="tr">' + esc(b.ko) + '</div>' : '') + '</div>';
        if (k === 'pass') return passage(b);
        if (k === 'table') return table(b.rows);
        var in_ = (b.blocks || []).map(block).join('');
        if (k === 'tip') return '<details class="card tip"><summary>제니쌤 Tip' + IC.go + '</summary>' + in_.replace(/ class="li"/g, '') + '</details>';
        if (k === 'blue') return '<div class="card blue"><b>' + esc(b.t) + '</b>' + in_ + '</div>';
        if (k === 'note') return '<div class="card note"><b>' + esc(b.t) + '</b>' + in_ + '</div>';
        return '';
    }
    var chip = function (n) { return '<button type="button" class="chip bk-tap" data-au="' + n + '" aria-label="' + n + ' 듣기 · 멈추기">' + IC.play + n + '</button><span class="ic">' + E.status('mp:' + n) + '</span>'; };
    function main(el, B) {
        var P0 = B.main, now = 0, KEY = 'en_mpart', n = 0, toc = {}; try { now = +localStorage.getItem(KEY); } catch (e) {}
        var short = function (x) { return x.replace('기초 다지기', '기초').replace('유형 익히기', '유형').replace('실전 트레이닝', '실전').replace('만점 전략', '전략').replace('의문사 만능패턴', '의문사').replace('부연 설명 만들기', '부연 설명').replace('목표 레벨별 전략', '레벨별'); };
        var body = P0.map(function (P, i) {
            toc[i] = '';
            return '<div data-pt="' + P.part + '"><div class="mb-bar"><span class="pill">PART ' + P.part + '</span><h2>' + esc(P.title.replace(/^PART \d · /, '')) + '</h2></div>\u0001' + i + '\u0001' + P.steps.map(function (s, j) {
                toc[i] += '<button type="button" class="a" data-j="s' + i + '_' + j + '"><span>' + esc(s.name) + '</span>' + (s.page ? '<i>' + s.page + '쪽</i>' : '') + '</button>';
                return '<div class="mb-stp" data-at="s' + i + '_' + j + '"><h2 class="mb-step">' + esc(s.name) + '</h2>' + (s.vids ? '<div class="mb-sec">' + s.vids.map(video).join('') + '</div>' : '') + s.secs.map(function (c) {
                    var q = /^(Q(?:uestion )?\d+)\.\s*(.*)$/.exec(c.title), key = c.blocks.filter(function (b) { return b.k === 'key'; })[0], nm = c.title && !q ? c.title : key ? 'Key Point ' + key.n + ' · ' + key.t : ''; n++;
                    if (nm) toc[i] += '<button type="button" data-j="n' + n + '"><span>' + esc(nm) + '</span></button>';
                    return '<section class="mb-sec" data-n="n' + n + '" data-sec="' + esc(c.id) + '" data-lb="PART ' + P.part + ' · ' + esc(s.name + (nm || c.title ? ' · ' + (nm || q[1]) : '')) + '">' + (c.title || c.mp3 ? '<div class="mb-t">' + (c.title ? '<h3>' + esc(q ? q[1] : c.title) + '</h3>' : '') + (c.hot ? '<em class="ht">★빈출</em>' : '') + (q && q[2] ? '<em>' + esc(q[2]) + '</em>' : '') + (c.mp3 ? chip(c.mp3) : '') + '</div>' : '') + flow(c.blocks) + '</section>';
                }).join('') + '</div>';
            }).join('') + '</div>';
        }).join('').replace(/\u0001(\d+)\u0001/g, function (x, i) { return '<details class="toc"><summary>목차' + IC.go + '</summary><div>' + toc[i] + '</div></details>'; });
        el.innerHTML = '<div class="bk-top two"><nav class="bk-nav bk-glass" data-lg="pill" aria-label="PART 고르기"><small>PART</small>' + P0.map(function (P) { return '<button type="button" data-p="' + P.part + '">' + P.part + '</button>'; }).join('') + SEEK + '</nav>' +
            '<nav class="bk-nav bk-glass st" data-lg="pill" aria-label="바로 가기">' + P0.map(function (P, i) { return P.steps.map(function (s, j) { return '<button type="button" data-of="' + P.part + '" data-to="s' + i + '_' + j + '">' + esc(short(s.name)) + '</button>'; }).join(''); }).join('') + '</nav></div>' +
            '<div class="bk-h"><h1>메인 책</h1><span class="r">' + lecture(B.vids.main) + '</span></div>' + body;
        spy(el); hold(el); window.EnVideo.start(el, function (x) { go(el, x); });
        function show(p, keep) {
            var ps = P0.map(function (P) { return P.part; }); p = ps.indexOf(+p) < 0 ? ps[0] : +p; var same = p === now; now = p; try { localStorage.setItem(KEY, p); } catch (e) {}
            el.querySelectorAll('[data-pt]').forEach(function (x) { x.hidden = +x.dataset.pt !== p; });
            el.querySelectorAll('[data-of]').forEach(function (x) { x.hidden = +x.dataset.of !== p; });
            el.querySelectorAll('[data-p]').forEach(function (b) { var on = +b.dataset.p === p; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
            var st = el.querySelector('.bk-nav.st'); if (!same) st.scrollLeft = 0;
            if (!keep) window.scrollTo({ top: 0, behavior: same ? 'smooth' : 'auto' }); el.__spy();
        }
        el.__show = function (x) { var d = x && x.closest('[data-pt]'); if (d && d.hidden) show(d.dataset.pt, true); };
        el.addEventListener('click', function (e) {
            var b = e.target.closest('[data-p]'); if (b) return show(b.dataset.p);
            if ((b = e.target.closest('[data-j]'))) return go(el, el.querySelector(b.dataset.j[0] === 's' ? '[data-at="' + b.dataset.j + '"]' : '[data-n="' + b.dataset.j + '"]'));
            if (!e.target.closest('[data-mk]')) return; var pg = el.closest('.bk'), off = pg.classList.toggle('plain'); try { localStorage.setItem('en_plain', off ? '1' : ''); } catch (er) {}
        });
        show(now, true); reach(el); finder(el, '.mb-sec :is(h3, h4, p, .exl, .pass .s, tr, .ws, .pr)');
    }
    // 단어 길게 누르기 → 모르는 단어
    function hold(el) {
        var t = 0, x = 0, y = 0, off = function () { clearTimeout(t); el.querySelectorAll('.w.hold').forEach(function (w) { w.classList.remove('hold'); }); };
        el.addEventListener('pointerdown', function (e) {
            var w = e.target.closest('.w'); if (!w) return; x = e.clientX; y = e.clientY; off(); w.classList.add('hold');
            t = setTimeout(function () { off(); if (!E.dropWord(w.dataset.w)) E.addWord(w.dataset.w, w.dataset.m || (EnBook.local() || { dict: {} }).dict[w.dataset.w.toLowerCase()] || ''); }, 480);   // 이미 모르는 단어면 뺌
        });
        el.addEventListener('pointermove', function (e) { if (Math.abs(e.clientX - x) + Math.abs(e.clientY - y) > 10) off(); });
        ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (n) { el.addEventListener(n, off); });
        el.addEventListener('contextmenu', function (e) { if (e.target.closest('.w')) e.preventDefault(); });
        var got = function () { var m = {}; E.words().forEach(function (x) { m[x.w.toLowerCase()] = 1; }); el.querySelectorAll('.w[data-w]').forEach(function (w) { w.classList.toggle('got', !!m[w.dataset.w.toLowerCase()]); }); }; got(); E.on(el, got);   // 모르는 단어 = 파란 칸
    }

    /* ---------------- 열기 ---------------- */
    function glass(el) { if (window.siteDual && window.siteDual.lg) window.siteDual.lg().then(function (LG) { if (LG && LG.ok && el.isConnected) LG.scan(el); }).catch(function () {}); }
    function open(root, kind) {
        var page = root.closest('.en-page'), drawn = false;
        try { page.classList.toggle('plain', localStorage.getItem('en_plain') === '1'); } catch (e) {}
        // 새 글로 갈아 그릴 때는 통째로 새 칸 → 툴바가 형광펜을 다시 칠함
        function put(fn) {
            var n = document.createElement('div'); n.className = 'bk-in'; n.setAttribute('data-study', '');
            if (window.LiquidGlass) window.LiquidGlass.sweep(root);
            root.replaceWith(n); root = n; fn(n); glass(n);
            if (window.StudyTool && kind !== 'cb-learn' && kind !== 'cb-log') window.StudyTool.mount(n);   // 학습 화면엔 툴바 없음 (집중)
        }
        function gate(msg) {
            put(function (n) {
                n.innerHTML = '<div class="bk-top"></div><div class="link"><div>' + esc(msg || '책 원문과 MP3 는 구글 드라이브에 있어요. 이 기기에서 한 번 연결해 주세요.') + '</div><button type="button" data-con>' + IC.go + '<span>' + (msg ? '다시 연결' : '구글로 연결') + '</span></button></div>';
                n.querySelector('[data-con]').addEventListener('click', function () { window.GDrive.connect(true).then(function () { n.querySelector('.link').innerHTML = '책을 펴는 중…'; go(); E.sync(); if (window.StudyTool) window.StudyTool.sync(); }, function (e) { E.toast(e.message); }); });
            });
        }
        function go() {
            window.EnBook.load(function (B, again, err) {
                if (!root.isConnected) return;
                if (!B) return gate(err);
                if (again && (EnAudio.playing() || window.EnVideo.pinned())) return;   // 듣는 중엔 안 갈아 끼움 (다음에 열 때 새 글)
                var y = window.scrollY;
                put(function (n) { ({ 'cb-words': window.EnWords, 'cb-learn': window.EnLearnBook, 'cb-log': window.EnLogPage, 'cb-main': main }[kind] || pocket)(n, B); });
                if (drawn) window.scrollTo(0, y); drawn = true;
            });
        }
        if (window.GDrive && GDrive.connected() && !EnBook.local()) root.innerHTML = '<div class="link">책을 펴는 중…</div>';
        go(); E.sync();
        if (window.GDrive && !GDrive.connected() && !document.querySelector('script[src*="gsi/client"]')) { var s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true; document.head.appendChild(s); }   // 미리 받아 두면 누른 순간 바로 창이 뜸 (아이폰 팝업 막힘 방지)
        ['PB01', 'PB06'].forEach(function (n) { EnAudio.warm(n); });
        jump();
    }
    // 북마크에서 온 자리로 (words.js 북마크 모음)
    function jump() {
        var j = window.__enJump; if (!j) return; window.__enJump = null;
        var n = 0, t = setInterval(function () { var x = document.querySelector('.bk-in [data-sec="' + CSS.escape(j) + '"]'); if (x || ++n > 40) clearInterval(t); if (x) { var b = x.closest('.bk-in'); if (b.__show) b.__show(x); setTimeout(function () { x.scrollIntoView({ block: 'start' }); }, 250); } }, 200);
    }
    window.EnUI = { open: open, row: rowHtml, btn: btn, queueBtn: queueBtn, hold: hold, nav: nav };
})();
