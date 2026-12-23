/* ==========================================================================
   book-ui.js — 시계토끼 세 화면이 같이 쓰는 그리기 조각 + 포켓북 · 메인 책 (window.EnUI) · 영어단어는 words.js · 모양 book.css
   --------------------------------------------------------------------------
   · open(root): 주소(#cb-words · #cb-pocket · #cb-main)에 맞는 화면을 [data-study] 안에 그림 → 공부 툴바 다시 붙임 (형광펜이 새 글 위에 칠해지게)
     원문이 아직 없으면 '구글로 연결' · 저장해 둔 게 있으면 바로 그리고 뒤에서 새 글 확인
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
    function nav(items, lead) { return '<div class="bk-top"><nav class="bk-nav bk-glass" data-lg="pill" aria-label="바로 가기">' + (lead ? '<small>' + lead + '</small>' : '') + items.map(function (x, i) { return '<button type="button" data-to="' + esc(x[0]) + '"' + (i ? '' : ' class="on"') + '>' + esc(x[1]) + '</button>'; }).join('') + '</nav></div>'; }
    // 아래로 내리면 위 고르기 바가 스르르 없어지고 올리면 다시 (손으로 움직일 때만 · 바를 눌러 이동할 땐 그대로 · 공부 툴바 ✎ 와 같은 규칙)
    var hand = 0; ['touchmove', 'wheel', 'keydown'].forEach(function (n) { window.addEventListener(n, function () { hand = Date.now(); }, { passive: true }); });
    function slip(el) {
        var top = el.querySelector('.bk-top'), y0 = window.scrollY; if (!top) return;
        window.addEventListener('scroll', function on() {
            if (!top.isConnected) return window.removeEventListener('scroll', on);
            var y = Math.max(0, Math.min(window.scrollY, document.documentElement.scrollHeight - innerHeight)), d = y - y0;   // 끝에서 튕기는 건 빼고
            if (y < 60 || d < -6) top.classList.remove('off'); else if (d > 6 && Date.now() - hand < 1500) top.classList.add('off');
            if (Math.abs(d) > 6 || y < 60) y0 = y;
        }, { passive: true });
    }
    function spy(el) {
        slip(el); var bs = Array.prototype.slice.call(el.querySelectorAll('[data-to]')); if (!bs.length) return;
        var to = bs.map(function (b) { return el.querySelector('[data-at="' + b.dataset.to + '"]'); }), wait = 0, now = -1;
        var see = function () {
            wait = 0; if (!el.isConnected) return window.removeEventListener('scroll', on);
            var i = 0; to.forEach(function (x, k) { if (x && x.getBoundingClientRect().top < 120) i = k; });
            if (i !== now) { now = i; bs.forEach(function (b, k) { b.classList.toggle('on', k === i); }); var n = bs[i].parentElement; if (n.scrollWidth > n.clientWidth) n.scrollTo({ left: bs[i].offsetLeft - 60, behavior: 'smooth' }); }
        }, on = function () { if (!wait) wait = requestAnimationFrame(see); };
        window.addEventListener('scroll', on, { passive: true });
        el.addEventListener('click', function (e) { var b = e.target.closest('[data-to]'); if (b) { var x = to[bs.indexOf(b)]; if (x) window.scrollTo({ top: Math.max(0, x.getBoundingClientRect().top + window.scrollY - 52), behavior: 'smooth' }); } });
        see();
    }
    var lecture = function (v) { return v ? '<a class="bk-tap" style="position:relative;color:inherit" target="_blank" rel="noopener" href="https://drive.google.com/file/d/' + encodeURIComponent(v.id) + '/view" aria-label="강의 보기 · ' + esc(v.name) + '" title="' + esc(v.name) + '">' + IC.play + '</a>' : ''; };

    /* ---------------- 포켓북 ---------------- */
    function pocket(el, B) {
        var ps = [], keys = {}, order = [];
        B.pocket.forEach(function (s) { if (ps.indexOf(s.part) < 0) ps.push(s.part); s.groups.forEach(function (g) { g.rows.forEach(function (r) { if (r.key && !keys[r.key]) { keys[r.key] = 1; if (r.au) order.push(r); } }); }); });
        // PART 하나씩만 보임 (위 바로 고름 · 이 기기에 기억) · 나머지는 숨겨만 둠 (형광펜 · 북마크 자리 그대로)
        var now = 0, KEY = 'en_part'; try { now = +localStorage.getItem(KEY); } catch (e) {}
        el.innerHTML = nav(ps.map(function (p) { return ['p' + p, p]; }), 'PART') + '<div class="bk-h"><h1>포켓북</h1><span class="r">' + lecture(B.vids.pocket) + '</span></div>' +
            B.pocket.map(function (s) {
                var nm = 'PART ' + s.part + ' ' + s.title, pg = s.pages.length ? (s.pages[0] + (s.pages.length > 1 ? '–' + s.pages[s.pages.length - 1] : '') + '쪽') : '';
                return '<div data-hide="' + (s.kind === 'words' ? 'ko' : 'en') + '"' + ' data-pt="' + s.part + '"' + '><div class="sh"><span class="pill">PART ' + s.part + '</span><h2>' + esc(s.title) + '</h2>' + (s.mp3 ? '<span class="mp">' + s.mp3 + '</span>' : '') +
                    '<span class="r">' + (s.mp3 ? btn('play', 'data-au="' + s.mp3 + '"', 'play', '전체 듣기') : '') + btn('', 'data-eye aria-pressed="false"', 'eye', s.kind === 'words' ? '뜻 가리기' : '영어 가리기') + '</span></div>' +
                    '<div class="ssub">' + esc([s.sub, pg].filter(Boolean).join(' · ')) + '</div>' +
                    s.groups.map(function (g) { return '<section data-sec="' + esc(nm + (g.name ? ' · ' + g.name : '')) + '">' + (g.name ? '<h3 class="th">' + esc(g.name) + '</h3>' : '') + g.rows.map(rowHtml).join('') + '</section>'; }).join('') + '</div>';
            }).join('') +
            '<div class="bk-bar bk-glass" data-lg="pill"><span class="check" title="외운 개수">' + IC.check + '<b data-c="3">0</b></span><span class="x" title="틀린 개수">' + IC.x + '<b data-c="1">0</b></span><button type="button" data-wrong aria-label="틀린 것만 모아듣기" title="틀린 것만 모아듣기">' + IC.list + '</button></div>';
        slip(el);
        var all = Object.keys(keys), wb = el.querySelector('[data-wrong]'), of = function (k) { return +k.split(':')[1] === now; };
        var count = function () { [1, 3].forEach(function (n) { el.querySelector('[data-c="' + n + '"]').textContent = all.filter(function (k) { return of(k) && E.get(k) === n; }).length; }); };
        function show(p, keep) {
            p = ps.indexOf(+p) < 0 ? ps[0] : +p; var same = p === now; now = p; try { localStorage.setItem(KEY, p); } catch (e) {}
            el.querySelectorAll('[data-pt]').forEach(function (x) { x.hidden = +x.dataset.pt !== p; });
            el.querySelectorAll('[data-to]').forEach(function (b) { var on = b.dataset.to === 'p' + p; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
            count(); if (!keep) window.scrollTo({ top: 0, behavior: same ? 'smooth' : 'auto' });
        }
        el.__show = function (x) { var d = x && x.closest('[data-pt]'); if (d && d.hidden) show(d.dataset.pt, true); };   // 숨은 PART 안 자리로 갈 때 먼저 펴기
        var toPlay = function () { var r = window.__enPlay; if (!r || !el.isConnected) return; var b = el.querySelector('[data-au="' + CSS.escape(r) + '"]'); if (!b) return; window.__enPlay = ''; el.__show(b); setTimeout(function () { b.scrollIntoView({ block: 'center' }); }, 60); };
        document.addEventListener('en-show', function f() { if (!el.isConnected) return document.removeEventListener('en-show', f); toPlay(); });
        el.addEventListener('click', function (e) {
            var b = e.target.closest('[data-to]'); if (b) return show(b.dataset.to.slice(1));
            var h = e.target.closest('[data-act="hl-go"]'), w = h && h.closest('[data-row]'); if (w) el.__show(el.querySelector('mark[data-h="' + CSS.escape(w.dataset.row) + '"]'));   // 형광펜 모음에서 고른 자리
        }, true);
        show(now, true); toPlay();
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
    function marks(runs) {
        return runs.map(function (r) {
            var h = esc(r[0]).replace(/[↗↘→]/g, function (c) { return '<i class="ar mk">' + c + '</i>'; }).replace(/(^|\s)\/(?=\s|$)/g, '$1<i class="sl mk">/</i>');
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
        var R = trim(b.runs), s = str(R), se = sents(s, /[.?!](?:\s*[↗↘→])?\s+(?=[A-Z])/g), html;
        var ko = b.ko ? sents(b.ko, /[.?!]\s+/g).map(function (x) { return b.ko.slice(x[0], x[1]).trim(); }) : [], al = ko.length && align(se.map(function (x) { return s.slice(x[0], x[1]); }), ko);
        if (al) html = al.map(function (x) { return '<span class="s tt" tabindex="0">' + marks(slice(R, se[x[0]][0], se[x[1] - 1][1])) + '<span class="tr">' + esc(x[2]) + '</span></span>'; }).join('');
        else html = '<span class="s">' + marks(R) + '</span>' + (b.ko ? '<p class="cap">' + esc(b.ko) + '</p>' : '');
        var has = R.some(function (r) { return r[1] || r[2]; }) || /[↗↘→]/.test(s);
        return (has ? '<div class="pt-t">' + btn('', 'data-mk', 'mark', '표시 켜기 · 끄기') + '<span>굵게 강조 · ' + (R.some(function (r) { return r[2]; }) ? '<i class="pk" style="font-style:normal">핑크</i> 강세 · ' : '') + '<i class="sl">/</i> 끊어 읽기 · <i class="ar">↗↘→</i> 억양</span></div>' : '') + '<div class="pass">' + html + '</div>';
    }
    var word = function (w) { return '<span class="w" data-w="' + esc(w.en) + '" data-m="' + esc(w.ko) + '"><b>' + esc(w.en) + '</b><small>' + esc(w.ko) + '</small></span>'; };
    function table(rows) {
        var h = rows[0].map(function (c) { return c.t; }), body = rows.slice(1);
        if (h.length > 2) return body.map(function (r) { return r.map(function (c, i) { return '<div class="kv"><b>' + esc(h[i]) + '</b><div>' + marks(c.runs) + '</div></div>'; }).join(''); }).join('');
        var w = /발음기호/.test(h[0]);
        return body.map(function (r) {
            if (w) { var m = /^(\S.*?)\s*(\/.*\/)$/.exec(r[0].t); return '<div class="kv w"><b>' + (m ? '<span class="w" data-w="' + esc(m[1]) + '" data-m="">' + esc(m[1]) + '</span><i>' + esc(m[2]) + '</i>' : esc(r[0].t)) + '</b><div>' + esc(r[1].t) + '</div></div>'; }
            var s = str(r[1].runs), o = [], a = 0; s.replace(/ · /g, function (x, i) { o.push(slice(r[1].runs, a, i)); a = i + 3; return x; }); o.push(slice(r[1].runs, a, s.length));
            return '<div class="kv"><b>' + esc(r[0].t) + '</b>' + o.map(function (p) { var q = str(p), k = q.search(/ \/ [가-힣]/); return '<div>' + (k > 0 && !/\(/.test(q.slice(0, k)) ? marks(slice(p, 0, k)) + '<small>' + esc(q.slice(k + 3)) + '</small>' : marks(p)) + '</div>'; }).join('') + '</div>';
        }).join('');
    }
    function block(b) {
        var k = b.k;
        if (k === 'p') return '<p>' + marks(trim(b.runs)) + '</p>';
        if (k === 'b') return '<p class="b">' + marks(trim(b.runs)) + '</p>';
        if (k === 'li') return '<p class="li' + (/^\s{4,}/.test(str(b.runs)) ? ' in' : '') + '">' + marks(trim(b.runs)) + '</p>';
        if (k === 'cap') return '<p class="cap">' + esc(b.t) + '</p>';
        if (k === 'page') return '<div class="pg">' + b.n + '쪽</div>';
        if (k === 'h') return '<h4>' + esc(b.t) + '</h4>' + (b.mp3 ? chip(b.mp3) : '');
        if (k === 'key') return '<div class="key"><span>Key Point ' + b.n + '</span><h3>' + esc(b.t) + (b.hot ? '<i>★빈출</i>' : '') + '</h3></div>';
        if (k === 'words') return '<div class="ws">' + b.w.map(word).join('') + '</div>';
        if (k === 'voca') return '<div class="ws voca"><em>VOCA</em>' + b.w.map(word).join('') + '</div>';
        if (k === 'ex') return '<div class="exl' + (b.ex ? ' i' : '') + (b.ko ? ' tt" tabindex="0' : '') + '"><div class="q">' + marks(trim(b.runs)) + '</div>' + (b.ko ? '<div class="tr">' + esc(b.ko) + '</div>' : '') + '</div>';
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
        var P0 = B.main, steps = [];
        P0.forEach(function (P, i) { P.steps.forEach(function (s, j) { steps.push(['s' + i + '_' + j, (P0.length > 1 ? P.part + ' ' : '') + s.name.replace('기초 다지기', '기초').replace('유형 익히기', '유형').replace('실전 트레이닝', '실전').replace('만점 전략', '전략')]); }); });
        el.innerHTML = nav(steps) + '<div class="bk-h"><h1>메인 책</h1></div>' + P0.map(function (P, i) {
            return '<div class="mb-bar bk-glass" data-lg="pill"><span style="position:relative">' + esc(P.title) + '</span><span style="position:relative;margin-left:auto;color:var(--blue);font-size:18px">' + lecture(B.vids.main) + '</span></div>' + P.steps.map(function (s, j) {
                return '<div data-at="s' + i + '_' + j + '"><h2 class="mb-step">' + esc(s.name) + '</h2>' + s.secs.map(function (c) {
                    var q = /^(Q\d+)\.\s*(.*)$/.exec(c.title);
                    return '<section class="mb-sec" data-sec="' + esc(c.id) + '">' + (c.title || c.mp3 ? '<div class="mb-t"><h3>' + esc(q ? q[1] : c.title) + '</h3>' + (q ? '<em>' + esc(q[2]) + '</em>' : '') + (c.mp3 ? chip(c.mp3) : '') + '</div>' : '') + c.blocks.map(block).join('') + '</section>';
                }).join('') + '</div>';
            }).join('');
        }).join('') + [1, 2, 3, 4, 5].filter(function (n) { return !P0.some(function (P) { return P.part === n; }); }).map(function (n) { return '<div class="mb-sec" style="padding-top:18px"><span class="pill" style="opacity:.55">PART ' + n + '</span></div>'; }).join('') + '<p class="none">아직 원문이 없는 PART 는 문서에 넣으면 여기에 자동으로 채워져요</p>';
        spy(el); hold(el);
        el.addEventListener('click', function (e) { if (!e.target.closest('[data-mk]')) return; var pg = el.closest('.bk'), off = pg.classList.toggle('plain'); try { localStorage.setItem('en_plain', off ? '1' : ''); } catch (er) {} });
    }
    // 단어 길게 누르기 → 모르는 단어
    function hold(el) {
        var t = 0, x = 0, y = 0, off = function () { clearTimeout(t); el.querySelectorAll('.w.hold').forEach(function (w) { w.classList.remove('hold'); }); };
        el.addEventListener('pointerdown', function (e) {
            var w = e.target.closest('.w'); if (!w) return; x = e.clientX; y = e.clientY; off(); w.classList.add('hold');
            t = setTimeout(function () { off(); w.classList.add('got'); E.addWord(w.dataset.w, w.dataset.m || (EnBook.local() || { dict: {} }).dict[w.dataset.w.toLowerCase()] || ''); }, 480);
        });
        el.addEventListener('pointermove', function (e) { if (Math.abs(e.clientX - x) + Math.abs(e.clientY - y) > 10) off(); });
        ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (n) { el.addEventListener(n, off); });
        el.addEventListener('contextmenu', function (e) { if (e.target.closest('.w')) e.preventDefault(); });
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
            if (window.StudyTool) window.StudyTool.mount(n);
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
                if (again && EnAudio.playing()) return;   // 듣는 중엔 안 갈아 끼움 (다음에 열 때 새 글)
                var y = window.scrollY;
                put(function (n) { (kind === 'cb-words' ? window.EnWords : kind === 'cb-main' ? main : pocket)(n, B); });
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
    window.EnUI = { open: open, row: rowHtml, btn: btn, queueBtn: queueBtn, hold: hold };
})();
