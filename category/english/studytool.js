/* ==========================================================================
   studytool.js — B 모드 공부 툴바 (English · 시계토끼 화면 공통)
   Log 툴바(category/sionlog/sltool.js)를 바탕으로 한 공부용 변형 · 파일은 따로 (Log 툴바는 그대로)
   --------------------------------------------------------------------------
   · 떠 있는 유리 알약(오른쪽 아래): 펜 모드 · 형광펜 모음 · 북마크 · 모르는 단어 · 위로
   · 글 드래그 → 작은 유리 바: 형광펜(블루 · 노랑) · 모르는 단어에 넣기 · 복사 (펜 모드면 드래그 = 바로 블루 형광)
   · 칠한 곳 누르면 '지울까요?' · 북마크 = 지금 보는 섹션 ([data-sec]) · 목록에서 누르면 그 자리로
   · 모르는 단어 = 단어 + 나온 문장 · 뜻 적기 · 외웠어요
   · 저장: 이 기기 localStorage en_study + 구글 드라이브 English 폴더 english-study.json (gdrive.js · 연결 안 됐으면 기기에만 두었다가 연결되면 올림)
     { v:1, at, hl:[{id, doc, sec, text, pre, suf, c:'b'|'y', at}], bm:[{id, doc, sec, title, at}], words:[{id, w, ctx, mean, done, doc, at}] }
   · B 모드 카테고리 화면에서 한 줄 (A 에서는 아무것도 안 함): <script src="category/english/studytool.js"></script>
     → 그 화면에 툴바가 붙음 (모양 studytool.css · 드라이브 gdrive.js 는 이 파일이 알아서 불러옴)
     붙는 자리 = [data-study] 있으면 거기 · 없으면 .en-page · 없으면 #content-area · 북마크 단위 = [data-sec] (없으면 화면 전체)
   · window.StudyTool.mount(pageEl) — 직접 붙일 때 (같은 곳 두 번 불러도 한 번만)
   ========================================================================== */
(function () {
    var me = document.querySelector('script[src*="studytool.js"]');
    var BASE = me ? me.src.replace(/studytool\.js.*$/, '') : 'category/english/';
    function need(tag, attr, url) {
        if (document.querySelector(tag + '[' + attr + '*="' + url.split('/').pop().split('?')[0] + '"]')) return;
        var e = document.createElement(tag);
        if (tag === 'link') { e.rel = 'stylesheet'; e.href = BASE + url; } else { e.src = BASE + url; }
        document.head.appendChild(e);
    }
    need('link', 'href', 'studytool.css?v=1');
    if (!window.GDrive) need('script', 'src', 'gdrive.js?v=3');
    function inB() { return document.documentElement.getAttribute('data-mode') === 'b'; }   // B 모드에서만 (A 에서는 한 줄 넣어도 아무것도 안 함)
    function auto() {
        setTimeout(function () {
            if (!inB()) return;
            var el = document.querySelector('[data-study]') || document.querySelector('.en-page') || document.getElementById('content-area') || document.body;
            if (window.StudyTool) window.StudyTool.mount(el);
        }, 0);
    }
    if (window.StudyTool) return auto();
    var LS = 'en_study', FILE = 'english-study.json', FID = 'en_study_fid';
    var IC = {
        pen: '<path d="M14.5 5.5l4 4L9 19H5v-4z"/><path d="M12.5 7.5l4 4"/>',
        list: '<path d="M8 6.5h11M8 12h11M8 17.5h11"/><circle cx="4.5" cy="6.5" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="17.5" r="1"/>',
        bm: '<path d="M7 4h10v16l-5-3.5L7 20z"/>',
        word: '<path d="M5 5h9a4 4 0 0 1 4 4v10H9a4 4 0 0 1-4-4z"/><path d="M9 10h5M9 13.5h3"/>',
        top: '<path d="M6 14l6-6 6 6"/><path d="M6 5h12"/>',
        copy: '<rect x="8" y="8" width="11" height="12" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/>',
        plus: '<path d="M12 6v12M6 12h12"/>',
        x: '<path d="M6 6l12 12M18 6L6 18"/>'
    };
    var svg = function (n) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + IC[n] + '</svg>'; };
    var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
    var uid = function () { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); };
    var kst = function () { return new Date(Date.now() + 324e5).toISOString().slice(0, 19) + '+09:00'; };

    /* ---------------- 저장 (기기 + 드라이브) ---------------- */
    var D = null, saveT = null, synced = false;
    function blank() { return { v: 1, at: '', hl: [], bm: [], words: [] }; }
    function local() { try { var d = JSON.parse(localStorage.getItem(LS) || 'null'); return d && d.v ? d : blank(); } catch (e) { return blank(); } }
    function data() { if (!D) D = local(); return D; }
    function drive() { return window.GDrive && window.GDrive.connected() ? window.GDrive : null; }
    // 드라이브 파일 찾기: 사이트가 만든 english-study.json (이 기기에 id 기억)
    function driveFile(G) {
        var id = ''; try { id = localStorage.getItem(FID) || ''; } catch (e) {}
        if (id) return Promise.resolve(id);
        return G.folder().then(function (fo) { return G.list(fo); }).then(function (fs) {
            var f = fs.find(function (x) { return x.name === FILE; }); if (!f) return '';
            try { localStorage.setItem(FID, f.id); } catch (e) {} return f.id;
        });
    }
    // 처음 한 번: 드라이브 것과 기기 것 중 늦게 고친 쪽으로
    function sync() {
        var G = drive(); if (!G || synced) return Promise.resolve();
        synced = true;
        return driveFile(G).then(function (id) {
            if (!id) return save(true);
            return G.json(id).then(function (r) {
                var l = data();
                if (r && r.v && (r.at || '') > (l.at || '')) { D = r; try { localStorage.setItem(LS, JSON.stringify(D)); } catch (e) {} redraw(); }
                else if ((l.at || '') > ((r && r.at) || '')) save(true);
            });
        }).catch(function (e) { synced = false; console.warn('[study] sync', e); });
    }
    function save(now) {
        var d = data(); d.at = kst();
        try { localStorage.setItem(LS, JSON.stringify(d)); } catch (e) {}
        clearTimeout(saveT);
        var go = function () {
            var G = drive(); if (!G) return Promise.resolve();
            return driveFile(G).then(function (id) {
                return G.folder().then(function (fo) { return G.putJSON(fo, FILE, data(), id || null); });
            }).then(function (r) { if (r && r.id) try { localStorage.setItem(FID, r.id); } catch (e) {} })
              .catch(function (e) { console.warn('[study] save', e); });
        };
        if (now) return go();
        saveT = setTimeout(go, 1200);
        return Promise.resolve();
    }

    /* ---------------- 화면 ---------------- */
    var page = null, doc = '', bar = null, tools = null, sheet = null, pen = false;
    try { pen = localStorage.getItem('en_study_pen') === '1'; } catch (e) {}
    function secOf(node) { var el = node && (node.nodeType === 1 ? node : node.parentElement); var s = el && el.closest('[data-sec]'); return s ? s.dataset.sec : 'top'; }
    function secEl(sec) { return page && (page.querySelector('[data-sec="' + (window.CSS && CSS.escape ? CSS.escape(sec) : sec) + '"]') || page); }
    function secTitle(el) { var h = el && el.querySelector('h1,h2,h3,h4'); return (h ? h.textContent : (el && el.textContent || '')).trim().slice(0, 40) || '맨 위'; }

    // 형광펜 다시 칠하기: 섹션 글 안에서 text(+앞뒤 글)를 찾아 <mark> 로 감쌈
    function textNodes(root) {
        var out = [], w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: function (n) { return n.parentElement.closest('.st-ui, script, style') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT; } });
        while (w.nextNode()) out.push(w.currentNode);
        return out;
    }
    function wrap(root, h) {
        var ns = textNodes(root), all = '', map = [];
        ns.forEach(function (n) { map.push([n, all.length]); all += n.data; });
        var key = (h.pre || '') + h.text + (h.suf || ''), at = all.indexOf(key), s;
        if (at >= 0) s = at + (h.pre || '').length; else { s = all.indexOf(h.text); if (s < 0) return false; }
        var e = s + h.text.length;
        for (var i = map.length - 1; i >= 0; i--) {
            var n = map[i][0], o = map[i][1], ne = o + n.data.length;
            if (ne <= s || o >= e) continue;
            var a = Math.max(s, o) - o, b = Math.min(e, ne) - o;
            var r = document.createRange(); r.setStart(n, a); r.setEnd(n, b);
            var m = document.createElement('mark'); m.className = 'st-hl st-' + (h.c || 'b'); m.dataset.hl = h.id;
            try { r.surroundContents(m); } catch (er) {}
        }
        return true;
    }
    function unwrapAll() { if (!page) return; page.querySelectorAll('mark.st-hl').forEach(function (m) { var p = m.parentNode; while (m.firstChild) p.insertBefore(m.firstChild, m); p.removeChild(m); p.normalize(); }); }
    function paint() { if (!page) return; unwrapAll(); data().hl.filter(function (h) { return h.doc === doc; }).forEach(function (h) { wrap(secEl(h.sec), h); }); }
    function redraw() { paint(); if (sheet) openSheet(sheet.dataset.k); drawTools(); }

    // 고른 글 → 앞뒤 24자 (같은 글이 여러 번 나와도 그 자리)
    function selInfo() {
        var s = window.getSelection(); if (!s || s.isCollapsed || !s.rangeCount) return null;
        var r = s.getRangeAt(0), text = s.toString().replace(/\s+/g, ' ').trim();
        if (!text || !page || !page.contains(r.commonAncestorContainer) || r.commonAncestorContainer.parentElement && r.commonAncestorContainer.parentElement.closest('.st-ui')) return null;
        var sec = secOf(r.startContainer), root = secEl(sec), ns = textNodes(root), all = '', st = -1;
        ns.forEach(function (n) { if (n === r.startContainer) st = all.length + r.startOffset; all += n.data; });
        var raw = s.toString();
        if (st < 0) st = all.indexOf(raw);
        var pre = st >= 0 ? all.slice(Math.max(0, st - 24), st) : '', suf = st >= 0 ? all.slice(st + raw.length, st + raw.length + 24) : '';
        // 나온 문장 (모르는 단어용): 고른 곳이 든 문장
        var ctx = '';
        if (st >= 0) { var a = Math.max(all.lastIndexOf('.', st - 1), all.lastIndexOf('?', st - 1), all.lastIndexOf('!', st - 1), all.lastIndexOf('\n', st - 1)) + 1, ends = [all.indexOf('.', st + raw.length), all.indexOf('?', st + raw.length), all.indexOf('!', st + raw.length)].filter(function (x) { return x >= 0; }), b = ends.length ? Math.min.apply(null, ends) + 1 : all.length; ctx = all.slice(a, b).replace(/\s+/g, ' ').trim().slice(0, 200); }
        return { text: raw, clean: text, sec: sec, pre: pre, suf: suf, ctx: ctx, rect: r.getBoundingClientRect() };
    }

    function addHl(info, c) {
        var h = { id: uid(), doc: doc, sec: info.sec, text: info.text, pre: info.pre, suf: info.suf, c: c, at: kst() };
        data().hl.push(h); save(); window.getSelection().removeAllRanges(); hideBar(); paint(); toast(c === 'y' ? '노랑으로 칠했어요' : '블루로 칠했어요');
    }
    function addWord(info) {
        var w = info.clean.slice(0, 80), d = data();
        if (d.words.some(function (x) { return x.w.toLowerCase() === w.toLowerCase() && !x.done; })) { hideBar(); return toast('이미 모르는 단어에 있어요'); }
        d.words.unshift({ id: uid(), w: w, ctx: info.ctx, mean: '', done: false, doc: doc, at: kst() });
        save(); window.getSelection().removeAllRanges(); hideBar(); toast('모르는 단어에 넣었어요');
    }

    /* ---------------- 드래그 바 ---------------- */
    function showBar(info) {
        hideBar();
        bar = document.createElement('div'); bar.className = 'st-ui st-bar'; bar.setAttribute('data-lg', 'pill');
        bar.innerHTML = '<button type="button" data-a="b" aria-label="블루 형광펜"><i class="st-dot st-b"></i></button><button type="button" data-a="y" aria-label="노랑 형광펜"><i class="st-dot st-y"></i></button>' +
            '<button type="button" data-a="w">' + svg('word') + '<span>모르는 단어</span></button><button type="button" data-a="c" aria-label="복사">' + svg('copy') + '</button>';
        document.body.appendChild(bar);
        var r = info.rect, bw = bar.offsetWidth, x = Math.min(Math.max(8, r.left + r.width / 2 - bw / 2), innerWidth - bw - 8), y = r.bottom + 10;
        if (y + 44 > innerHeight) y = Math.max(8, r.top - 50);
        bar.style.left = x + 'px'; bar.style.top = y + 'px';
        bar._info = info;
        bar.addEventListener('pointerdown', function (e) { barAt = Date.now(); e.preventDefault(); });   // 누르는 순간 선택이 풀려도 바는 남게 (아이폰)
        glass(bar);
    }
    function hideBar() { if (!bar) return; if (window.LiquidGlass) LiquidGlass.unmount(bar); bar.remove(); bar = null; }

    /* ---------------- 떠 있는 툴바 ---------------- */
    function drawTools() {
        if (!tools) return;
        var d = data(), nh = d.hl.filter(function (h) { return h.doc === doc; }).length, nw = d.words.filter(function (w) { return !w.done; }).length;
        tools.querySelector('[data-t=pen]').classList.toggle('on', pen);
        tools.querySelector('[data-t=pen]').setAttribute('aria-pressed', pen ? 'true' : 'false');
        var b = tools.querySelector('[data-t=hl] i'); b.textContent = nh || ''; b.hidden = !nh;
        var c = tools.querySelector('[data-t=word] i'); c.textContent = nw || ''; c.hidden = !nw;
    }
    function mountTools() {
        tools = document.createElement('div'); tools.className = 'st-ui st-tools'; tools.setAttribute('data-lg', 'pill');
        tools.innerHTML = [['pen', 'pen', '펜 모드'], ['hl', 'list', '형광펜 모음'], ['bm', 'bm', '북마크'], ['word', 'word', '모르는 단어'], ['top', 'top', '위로']].map(function (t) {
            return '<button type="button" data-t="' + t[0] + '" aria-label="' + t[2] + '" title="' + t[2] + '">' + svg(t[1]) + '<i hidden></i></button>';
        }).join('');
        page.appendChild(tools);
        drawTools(); glass(tools);
    }

    /* ---------------- 아래 시트 (형광펜 모음 · 북마크 · 모르는 단어) ---------------- */
    function closeSheet() { if (!sheet) return; if (window.LiquidGlass) LiquidGlass.unmount(sheet); sheet.remove(); sheet = null; }
    function openSheet(k) {
        closeSheet();
        var d = data(), body = '', title = '';
        if (k === 'hl') {
            title = '형광펜 모음';
            var hs = d.hl.filter(function (h) { return h.doc === doc; }).slice().reverse();
            body = hs.length ? hs.map(function (h) { return '<li class="st-row"><button type="button" class="st-go" data-go-hl="' + h.id + '"><i class="st-dot st-' + h.c + '"></i><span>' + esc(h.text) + '</span></button><button type="button" class="st-x" data-del-hl="' + h.id + '" aria-label="지우기">' + svg('x') + '</button></li>'; }).join('') : '<li class="st-none">글을 드래그해서 칠하면 여기 모여요.</li>';
        } else if (k === 'bm') {
            title = '북마크';
            var bs = d.bm.filter(function (b) { return b.doc === doc; });
            body = '<li class="st-row"><button type="button" class="st-add" data-add-bm>' + svg('plus') + '<span>지금 보는 곳 북마크</span></button></li>' +
                (bs.length ? bs.map(function (b) { return '<li class="st-row"><button type="button" class="st-go" data-go-bm="' + b.id + '">' + svg('bm') + '<span>' + esc(b.title) + '</span></button><button type="button" class="st-x" data-del-bm="' + b.id + '" aria-label="지우기">' + svg('x') + '</button></li>'; }).join('') : '<li class="st-none">아직 북마크가 없어요.</li>');
        } else {
            title = '모르는 단어';
            var ws = d.words.slice().sort(function (a, b) { return (a.done ? 1 : 0) - (b.done ? 1 : 0); });
            body = ws.length ? ws.map(function (w) {
                return '<li class="st-word' + (w.done ? ' done' : '') + '" data-w="' + w.id + '"><div class="st-wh"><b>' + esc(w.w) + '</b><label class="st-chk"><input type="checkbox" data-done' + (w.done ? ' checked' : '') + '>외웠어요</label><button type="button" class="st-x" data-del-w aria-label="지우기">' + svg('x') + '</button></div>' +
                    (w.ctx ? '<p class="st-ctx">' + esc(w.ctx) + '</p>' : '') + '<input class="st-mean" data-mean placeholder="뜻 적기" value="' + esc(w.mean) + '"></li>';
            }).join('') : '<li class="st-none">글에서 단어를 드래그해 \'모르는 단어\'를 누르면 여기 모여요.</li>';
        }
        sheet = document.createElement('div'); sheet.className = 'st-ui st-sheet'; sheet.dataset.k = k; sheet.setAttribute('data-lg', 'card');
        sheet.innerHTML = '<div class="st-sh"><b>' + title + '</b><button type="button" class="st-x" data-close aria-label="닫기">' + svg('x') + '</button></div><ul class="st-list">' + body + '</ul>' +
            (drive() ? '' : '<p class="st-note">구글 드라이브를 연결하기 전이라 이 기기에만 저장돼요.</p>');
        page.appendChild(sheet); glass(sheet);
    }

    function goSec(sec) { var el = secEl(sec); if (window.__enTab && el && el.dataset.panel) window.__enTab(el.dataset.panel); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    function flash(el) { if (!el) return; el.classList.add('st-flash'); setTimeout(function () { el.classList.remove('st-flash'); }, 1600); }

    var toastT = null;
    function toast(msg) {
        var t = document.querySelector('.st-toast'); if (!t) { t = document.createElement('div'); t.className = 'st-ui st-toast'; document.body.appendChild(t); }
        t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove('on'); }, 1600);
    }
    function glass(el) { if (window.siteDual && window.siteDual.lg) window.siteDual.lg().then(function (LG) { if (LG && LG.ok && el.isConnected) LG.mount(el, el.dataset.lg); }).catch(function () {}); }

    /* ---------------- 이벤트 ---------------- */
    var selT = null, barAt = 0;
    function onSel() {
        clearTimeout(selT);
        selT = setTimeout(function () {
            if (!live()) return;
            var info = selInfo();
            if (!info) { if (bar && Date.now() - barAt > 700) hideBar(); return; }
            if (pen) return addHl(info, 'b');
            showBar(info);
        }, 260);
    }
    function onClick(e) {
        if (!live()) return;
        var t = e.target;
        var a = t.closest('.st-bar [data-a]');
        if (a && bar) {
            var info = bar._info; e.preventDefault();
            if (a.dataset.a === 'b' || a.dataset.a === 'y') return addHl(info, a.dataset.a);
            if (a.dataset.a === 'w') return addWord(info);
            if (a.dataset.a === 'c') { try { navigator.clipboard.writeText(info.clean); toast('복사했어요'); } catch (er) {} return hideBar(); }
        }
        var tb = t.closest('.st-tools [data-t]');
        if (tb) {
            var k = tb.dataset.t;
            if (k === 'pen') { pen = !pen; try { localStorage.setItem('en_study_pen', pen ? '1' : '0'); } catch (er) {} drawTools(); return toast(pen ? '펜 모드: 드래그하면 바로 칠해요' : '펜 모드를 껐어요'); }
            if (k === 'top') { closeSheet(); return window.scrollTo({ top: 0, behavior: 'smooth' }); }
            return sheet && sheet.dataset.k === k ? closeSheet() : openSheet(k);
        }
        if (t.closest('[data-close]')) return closeSheet();
        var m = t.closest('mark.st-hl');
        if (m && !t.closest('.st-ui')) {
            if (confirm('이 형광펜을 지울까요?')) { data().hl = data().hl.filter(function (h) { return h.id !== m.dataset.hl; }); save(); paint(); drawTools(); }
            return;
        }
        var g;
        if ((g = t.closest('[data-go-hl]'))) { var h = data().hl.find(function (x) { return x.id === g.dataset.goHl; }); closeSheet(); if (h) { goSec(h.sec); flash(page.querySelector('mark[data-hl="' + h.id + '"]')); } return; }
        if ((g = t.closest('[data-del-hl]'))) { data().hl = data().hl.filter(function (x) { return x.id !== g.dataset.delHl; }); save(); paint(); drawTools(); return openSheet('hl'); }
        if (t.closest('[data-add-bm]')) {
            var y = 72, el = document.elementFromPoint(innerWidth / 2, y), sec = secOf(el), se = secEl(sec);
            if (!data().bm.some(function (b) { return b.doc === doc && b.sec === sec; })) data().bm.unshift({ id: uid(), doc: doc, sec: sec, title: secTitle(se), at: kst() });
            save(); toast('북마크했어요'); return openSheet('bm');
        }
        if ((g = t.closest('[data-go-bm]'))) { var b = data().bm.find(function (x) { return x.id === g.dataset.goBm; }); closeSheet(); if (b) { goSec(b.sec); flash(secEl(b.sec)); } return; }
        if ((g = t.closest('[data-del-bm]'))) { data().bm = data().bm.filter(function (x) { return x.id !== g.dataset.delBm; }); save(); return openSheet('bm'); }
        var wr = t.closest('.st-word');
        if (wr && t.closest('[data-del-w]')) { if (!confirm('이 단어를 지울까요?')) return; data().words = data().words.filter(function (x) { return x.id !== wr.dataset.w; }); save(); drawTools(); return openSheet('word'); }
        if (bar && !t.closest('.st-bar')) hideBar();
    }
    function onChange(e) {
        var wr = e.target.closest && e.target.closest('.st-word'); if (!wr) return;
        var w = data().words.find(function (x) { return x.id === wr.dataset.w; }); if (!w) return;
        if (e.target.hasAttribute('data-done')) { w.done = e.target.checked; wr.classList.toggle('done', w.done); save(); drawTools(); }
        if (e.target.hasAttribute('data-mean')) { w.mean = e.target.value; save(); }
    }
    var bound = false;
    function bind() {
        if (bound) return; bound = true;
        document.addEventListener('selectionchange', onSel);
        document.addEventListener('click', onClick);
        document.addEventListener('change', onChange);
        document.addEventListener('input', function (e) { if (e.target.hasAttribute && e.target.hasAttribute('data-mean')) onChange(e); });
        window.addEventListener('scroll', function () { if (bar) hideBar(); }, { passive: true });
    }

    function live() { return page && page.isConnected && tools && tools.isConnected; }
    function mount(el) {
        if (!el || !inB() || (el === page && live())) return;
        page = el; doc = (location.hash.replace('#', '').split('/')[0]) || 'english';
        sheet = null; bar = null;
        bind(); mountTools(); paint();
        sync().then(function () { if (page === el) { paint(); drawTools(); } });
    }
    window.StudyTool = { mount: mount, data: data, sync: sync };
    auto();
})();
