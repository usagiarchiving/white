/* ==========================================================================
   studytool.js — B 모드 공부 툴바 (bang 공통 툴바 그대로 + 공부용 몇 개만 얹음)
   --------------------------------------------------------------------------
   · 모양 · 동작 = bang 케덕 엔진 공통 조각 그대로 (뱅.love/caveduck/kit.js · base.css · caveduck.css — 케덕 백업 · 글 · Log 툴바랑 같이 바뀜)
     - 오른쪽 아래 동그란 버튼 하나 (.cv-fab · 접혀 있음) → 누르면 작은 메뉴 (.cv-menu): 펜 모드 · 형광펜 모음 · 이 자리 북마크 · 맨 위로
     - 아래로 스크롤하면 동그란 버튼 숨고 위로 올리면 다시 (cv-sdown · 케덕 백업 fabScroll 과 같음)
     - 글 드래그하면 바로 아래 드래그 바 (.cv-sb.cv-pop): [되돌리기 · 다시] [블루 형광] [노랑 형광] [모르는 단어] [복사] · 펜 모드면 드래그 = 바로 블루
     - 칠한 곳 누르면 '이 형광펜을 지울까요?' (kit ask) · 되돌리기 줄 (kit undoBar · makeHist) · 형광펜 모음 = 케덕 형광펜 상자 모양 (rowHtml · ICB) + Log 모음 창 틀 (sltool.css)
   · 버튼은 아이콘만 (회색 · 둥근 칸 · 글자 없음 · studytool.css .st-icons) — 블루 / 노랑은 형광펜 아이콘 밑 색 줄로
   · 모르는 단어 · 북마크는 넣기만 (모아 보기는 영어단어 화면 학습 목록에서)
   · 저장: 이 기기 localStorage en_study + 구글 드라이브 English 폴더 english-study.json (gdrive.js · 연결 전엔 기기에만, 연결되면 늦게 고친 쪽으로 맞춤)
     { v:1, at, hl:[{id, doc, sec, text, pre, suf, c:'b'|'y', at}], bm:[{id, doc, sec, title, at}], words:[{id, w, ctx, mean, done, doc, at}] }
   · B 모드 화면에서 한 줄: <script src="category/english/studytool.js"></script> (A 에서는 아무것도 안 함)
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
    need('link', 'href', 'studytool.css?v=3');
    need('link', 'href', '../sionlog/sltool.css?v=1');   // 모음 창 틀 · 알림 (Log 툴바와 같은 모양)
    if (!window.GDrive) need('script', 'src', 'gdrive.js?v=3');
    function inB() { return document.documentElement.getAttribute('data-mode') === 'b'; }   // B 모드에서만
    function auto() {
        setTimeout(function () {
            if (!inB()) return;
            var el = document.querySelector('[data-study]') || document.querySelector('.en-page') || document.getElementById('content-area') || document.body;
            if (window.StudyTool) window.StudyTool.mount(el);
        }, 0);
    }
    if (window.StudyTool) return auto();

    var ENG = 'https://xn--oi3b.love/caveduck/';
    var LS = 'en_study', FILE = 'english-study.json', FID = 'en_study_fid';
    var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
    var uid = function () { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); };
    var kst = function () { return new Date(Date.now() + 324e5).toISOString().slice(0, 19) + '+09:00'; };
    var clone = function (o) { return JSON.parse(JSON.stringify(o)); };
    var PEN = '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>';
    // 아이콘만 (회색 · 칸 없음) — 드래그 바 · 메뉴
    var I = function (d) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; };
    var MARK = '<path d="M14.5 4.5l5 5-7.5 7.5H7v-5z"/><path d="M5 20h6"/>';
    var IC = {
        hlb: I(MARK + '<path class="st-c" d="M13 20h6" style="stroke:#0A84FF;stroke-width:2.6"/>'),
        hly: I(MARK + '<path class="st-c" d="M13 20h6" style="stroke:#F5C400;stroke-width:2.6"/>'),
        word: I('<path d="M5 5h9a4 4 0 0 1 4 4v10H9a4 4 0 0 1-4-4z"/><path d="M9 10h5M9 13.5h3"/>'),
        pen: I('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>'),
        list: I('<path d="M8 6.5h11M8 12h11M8 17.5h11"/><circle cx="4.5" cy="6.5" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="17.5" r="1"/>'),
        bm: I('<path d="M7 4h10v16l-5-3.5L7 20z"/>'),
        bmOn: I('<path d="M7 4h10v16l-5-3.5L7 20z" fill="currentColor"/>'),
        top: I('<path d="M6 14l6-6 6 6"/><path d="M6 5h12"/>')
    };
    var XS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';

    /* ---------------- bang 공통 조각 (kit.js · base.css · caveduck.css) ---------------- */
    var K = null, HIST = null, kitP = null;
    function kit() {
        if (K) return Promise.resolve(K);
        if (kitP) return kitP;
        var day = Math.floor(Date.now() / 864e5);   // 하루 한 번 새로 (bang 고친 게 넘어오게)
        ['base.css', 'caveduck.css'].forEach(function (f) { if (!document.querySelector('link[data-cvk="' + f + '"]')) { var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = ENG + f + '?d=' + day; l.dataset.cvk = f; document.head.appendChild(l); } });
        kitP = import(ENG + 'kit.js?d=' + day).then(function (k) {
            K = k;
            HIST = k.makeHist({ note: function (t) { if (/없어요/.test(t)) toast(t); }, toast: function (l) { if (box) k.undoBar(box, HIST, l); } });
            return k;
        });
        return kitP;
    }

    /* ---------------- 저장 (기기 + 드라이브) ---------------- */
    var D = null, saveT = null, synced = false;
    function blank() { return { v: 1, at: '', hl: [], bm: [], words: [] }; }
    function local() { try { var d = JSON.parse(localStorage.getItem(LS) || 'null'); return d && d.v ? d : blank(); } catch (e) { return blank(); } }
    function data() { if (!D) D = local(); ['hl', 'bm', 'words'].forEach(function (k) { if (!Array.isArray(D[k])) D[k] = []; }); return D; }
    function drive() { return window.GDrive && window.GDrive.connected() ? window.GDrive : null; }
    function driveFile(G) {
        var id = ''; try { id = localStorage.getItem(FID) || ''; } catch (e) {}
        if (id) return Promise.resolve(id);
        return G.folder().then(function (fo) { return G.list(fo); }).then(function (fs) {
            var f = fs.find(function (x) { return x.name === FILE; }); if (!f) return '';
            try { localStorage.setItem(FID, f.id); } catch (e) {} return f.id;
        });
    }
    function sync() {
        var G = drive(); if (!G || synced) return Promise.resolve();
        synced = true;
        return driveFile(G).then(function (id) {
            if (!id) return save(true);
            return G.json(id).then(function (r) {
                var l = data();
                if (r && r.v && (r.at || '') > (l.at || '')) { D = r; try { localStorage.setItem(LS, JSON.stringify(D)); } catch (e) {} paint(); }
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
    // 바꾸기 + 되돌리기 기록 (전 모양 · 뒤 모양 통째로 · 작은 파일이라)
    function change(label, fn) {
        var before = clone(data()); fn(data()); var after = clone(data());
        save(); paint(); drawSheet();
        if (HIST) HIST.rec(label, function () { return setD(before); }, function () { return setD(after); });
        else toast(label);
    }
    function setD(s) { D = clone(s); save(); paint(); drawSheet(); return Promise.resolve(); }

    /* ---------------- 화면 글자 ↔ 자리 ---------------- */
    var page = null, doc = '', box = null, fab = null, menu = null, pop = null, sheet = null, sel = null, pen = false, hlF = '', rowOpen = null;
    try { pen = localStorage.getItem('en_study_pen') === '1'; } catch (e) {}
    function secOf(node) { var el = node && (node.nodeType === 1 ? node : node.parentElement); var s = el && el.closest('[data-sec]'); return s ? s.dataset.sec : 'top'; }
    function secEl(sec) { return page && (page.querySelector('[data-sec="' + (window.CSS && CSS.escape ? CSS.escape(sec) : sec) + '"]') || page); }
    function secTitle(el) { var h = el && el.querySelector('h1,h2,h3,h4'); return (h ? h.textContent : (el && el.textContent || '')).replace(/\s+/g, ' ').trim().slice(0, 40) || '맨 위'; }
    function textNodes(root) {
        var out = [], w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: function (n) { return n.parentElement.closest('.st-cv, .slt-sheet, script, style') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT; } });
        while (w.nextNode()) out.push(w.currentNode);
        return out;
    }
    function wrap(root, h) {
        var ns = textNodes(root), all = '', map = [];
        ns.forEach(function (n) { map.push([n, all.length]); all += n.data; });
        var key = (h.pre || '') + h.text + (h.suf || ''), at = all.indexOf(key), s;
        if (at >= 0) s = at + (h.pre || '').length; else { s = all.indexOf(h.text); if (s < 0) return; }
        var e = s + h.text.length;
        for (var i = map.length - 1; i >= 0; i--) {
            var n = map[i][0], o = map[i][1], ne = o + n.data.length;
            if (ne <= s || o >= e) continue;
            var a = Math.max(s, o) - o, b = Math.min(e, ne) - o; if (!n.data.slice(a, b).trim()) continue;
            var r = document.createRange(); r.setStart(n, a); r.setEnd(n, b);
            var m = document.createElement('mark'); m.className = 'cv-hlx st-hl ' + (h.c === 'y' ? 'hy' : 'hb'); m.dataset.h = h.id;
            try { r.surroundContents(m); } catch (er) {}
        }
    }
    function unwrapAll() { if (!page) return; page.querySelectorAll('mark.st-hl').forEach(function (m) { var p = m.parentNode; while (m.firstChild) p.insertBefore(m.firstChild, m); p.removeChild(m); p.normalize(); }); }
    function paint() { if (!page) return; unwrapAll(); data().hl.filter(function (h) { return h.doc === doc; }).forEach(function (h) { wrap(secEl(h.sec), h); }); }

    function selInfo() {
        var s = window.getSelection(); if (!s || s.isCollapsed || !s.rangeCount) return null;
        var r = s.getRangeAt(0), raw = s.toString(), clean = raw.replace(/\s+/g, ' ').trim();
        if (!clean || !page || !page.contains(r.commonAncestorContainer)) return null;
        var ce = r.commonAncestorContainer.nodeType === 1 ? r.commonAncestorContainer : r.commonAncestorContainer.parentElement;
        if (ce && ce.closest('.st-cv, .slt-sheet, input, textarea, [contenteditable]')) return null;
        var sec = secOf(r.startContainer), root = secEl(sec), ns = textNodes(root), all = '', st = -1;
        ns.forEach(function (n) { if (n === r.startContainer) st = all.length + r.startOffset; all += n.data; });
        if (st < 0) st = all.indexOf(raw);
        var lead = raw.length - raw.replace(/^\s+/, '').length, text = raw.trim(); if (st >= 0) st += lead;
        var pre = st >= 0 ? all.slice(Math.max(0, st - 24), st) : '', suf = st >= 0 ? all.slice(st + text.length, st + text.length + 24) : '';
        var ctx = '';   // 나온 문장 (모르는 단어용)
        if (st >= 0) { var a = Math.max(all.lastIndexOf('.', st - 1), all.lastIndexOf('?', st - 1), all.lastIndexOf('!', st - 1), all.lastIndexOf('\n', st - 1)) + 1, ends = [all.indexOf('.', st + text.length), all.indexOf('?', st + text.length), all.indexOf('!', st + text.length)].filter(function (x) { return x >= 0; }), b = ends.length ? Math.min.apply(null, ends) + 1 : all.length; ctx = all.slice(a, b).replace(/\s+/g, ' ').trim().slice(0, 200); }
        return { text: text, clean: clean, sec: sec, pre: pre, suf: suf, ctx: ctx };
    }

    /* ---------------- 하는 일 ---------------- */
    function addHl(c) {
        if (!sel) return; var x = sel; popDone();
        var h = { id: 'h' + uid(), doc: doc, sec: x.sec, text: x.text, pre: x.pre, suf: x.suf, c: c, at: kst() };
        change(c === 'y' ? '노랑 형광' : '블루 형광', function (d) { d.hl.push(h); });
    }
    function delHl(id) { change('형광펜 지움', function (d) { d.hl = d.hl.filter(function (h) { return h.id !== id; }); }); }
    function swapHl(id) { change('형광펜 색', function (d) { d.hl.forEach(function (h) { if (h.id === id) h.c = h.c === 'y' ? 'b' : 'y'; }); }); }
    function addWord() {
        if (!sel) return; var x = sel; popDone();
        var w = x.clean.slice(0, 80);
        if (data().words.some(function (y) { return y.w.toLowerCase() === w.toLowerCase() && !y.done; })) return toast('이미 모르는 단어에 있어요');
        change('모르는 단어 · ' + w, function (d) { d.words.unshift({ id: 'w' + uid(), w: w, ctx: x.ctx, mean: '', done: false, doc: doc, at: kst() }); });
    }
    function copySel() {
        if (!sel) return; var t = sel.text; popDone();
        (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { toast('복사했어요'); }, function () { toast('복사하지 못했어요'); });
    }
    // 북마크 = 지금 화면 위쪽에 보이는 칸 ([data-sec]) · 같은 칸이면 빼기
    function toggleBm() {
        var el = document.elementFromPoint(window.innerWidth / 2, 96), se = el && el.closest && el.closest('[data-sec]');
        var sec = se && page.contains(se) ? se.dataset.sec : 'top', has = data().bm.find(function (b) { return b.doc === doc && b.sec === sec; });
        if (has) change('북마크 뺌', function (d) { d.bm = d.bm.filter(function (b) { return b.id !== has.id; }); });
        else change('북마크 · ' + secTitle(se || page), function (d) { d.bm.unshift({ id: 'b' + uid(), doc: doc, sec: sec, title: secTitle(se || page), at: kst() }); });
    }
    function goHl(h) {
        var ms = page.querySelectorAll('mark[data-h="' + (window.CSS && CSS.escape ? CSS.escape(h.id) : h.id) + '"]'), t = ms[0] || secEl(h.sec);
        if (t) t.scrollIntoView({ block: 'center', behavior: 'smooth' });
        ms.forEach(function (e) { e.classList.remove('slt-flash'); void e.offsetWidth; e.classList.add('slt-flash'); });
    }

    /* ---------------- 드래그 바 · 동그란 버튼 · 메뉴 ---------------- */
    function popShow(on) { if (!pop) return; pop.hidden = !on; box.classList.toggle('cv-popon', !!on); }
    function popDone() { try { window.getSelection().removeAllRanges(); } catch (e) {} sel = null; popShow(false); }
    function menuHtml() {   // 아이콘만 · 이름은 길게 누르면 (title)
        var nb = data().bm.some(function (b) { return b.doc === doc; });
        var bt = function (m, ic, lbl, on) { return '<button type="button" data-m="' + m + '"' + (on ? ' class="on"' : '') + ' aria-label="' + lbl + '" title="' + lbl + '">' + ic + '</button>'; };
        return bt('pen', IC.pen, '펜 모드' + (pen ? ' 켜짐' : ''), pen) + bt('hl', IC.list, '형광펜 모음') + bt('bm', nb ? IC.bmOn : IC.bm, '이 자리 북마크', nb) + bt('top', IC.top, '맨 위로');
    }
    function live() { return page && page.isConnected && box && box.isConnected; }
    var scrollY0 = null, touched = 0;
    function fabScroll() {   // 케덕 백업 fabScroll 그대로: 손으로 아래로 내리면 숨고 위로 올리면 다시
        if (scrollY0 != null) return;
        scrollY0 = window.scrollY;
        ['touchmove', 'wheel', 'keydown'].forEach(function (ev) { window.addEventListener(ev, function () { touched = Date.now(); }, { passive: true }); });
        window.addEventListener('scroll', function () {
            var y = window.scrollY;
            if (!live()) { scrollY0 = y; return; }
            if (menu && !menu.hidden) menu.hidden = true;
            var keep = box.classList.contains('cv-popon') || !!sheet;
            if (keep || y < 60 || y < scrollY0 - 6) box.classList.remove('cv-sdown');
            else if (y > scrollY0 + 6 && Date.now() - touched < 1500) box.classList.add('cv-sdown');
            if (Math.abs(y - scrollY0) > 6 || y < 60) scrollY0 = y;
        }, { passive: true });
    }

    /* ---------------- 형광펜 모음 (케덕 형광펜 상자 모양 · Log 모음 창 틀) ---------------- */
    function openSheet() {
        if (sheet) return closeSheet();
        menu.hidden = true; popDone();
        sheet = document.createElement('div'); sheet.className = 'slt-sheet';
        sheet.innerHTML = '<div class="slt-sh" role="dialog" aria-label="형광펜 모음"><header><b>형광펜 모음</b><button type="button" class="ic" data-s="x" aria-label="닫기">' + XS + '</button></header><div class="cv slt-cv"></div></div>';
        box.appendChild(sheet);
        sheet.addEventListener('click', function (e) {
            if (e.target === sheet || e.target.closest('[data-s="x"]')) return closeSheet();
            var r = K.rowTap(sheet, e); if (r) { rowOpen = r.on ? r.id : null; return; }
            var b = e.target.closest('[data-act]'); if (!b) return;
            e.preventDefault();
            var a = b.dataset.act, id = b.dataset.v;
            if (a === 'hlf') { hlF = id; return drawSheet(); }
            var h = data().hl.find(function (y) { return y.id === id; });
            if (a === 'hl-go') { closeSheet(); if (h) goHl(h); return; }
            if (a === 'hl-swap') return swapHl(id);
            if (a === 'hl-del') { rowOpen = null; return delHl(id); }
        });
        drawSheet();
    }
    function closeSheet() { if (sheet) { sheet.remove(); sheet = null; } }
    function drawSheet() {
        if (!sheet || !K) return;
        var all = data().hl.filter(function (h) { return h.doc === doc; }).slice().reverse();
        var hs = hlF ? all.filter(function (h) { return h.c === hlF; }) : all, n = function (c) { return all.filter(function (h) { return h.c === c; }).length; };
        var cut = function (s, k) { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > k ? s.slice(0, k) + '…' : s; };
        var secName = function (h) { var el = page.querySelector('[data-sec="' + (window.CSS && CSS.escape ? CSS.escape(h.sec) : h.sec) + '"]'); return el ? secTitle(el) : ''; };
        sheet.querySelector('.slt-cv').innerHTML = '<details class="cv-box cv-hls" open><summary>형광펜</summary>' +
            '<div class="cv-pills"><button class="' + (!hlF ? 'on' : '') + '" data-act="hlf" data-v="">전체 ' + all.length + '</button><button class="bl' + (hlF === 'b' ? ' on' : '') + '" data-act="hlf" data-v="b">블루 ' + n('b') + '</button><button class="yl' + (hlF === 'y' ? ' on' : '') + '" data-act="hlf" data-v="y">노랑 ' + n('y') + '</button></div>' +
            (hs.length ? hs.map(function (h) {
                var sub = secName(h);
                return K.rowHtml('hl:' + h.id, '<p><span class="cv-hlx ' + (h.c === 'y' ? 'hy' : 'hb') + '">' + esc(cut(h.text, 140)) + '</span>' + (sub ? '<br><small>' + esc(sub) + '</small>' : '') + '</p>',
                    K.ICB('hl-go', h.id, K.KSVG.go, '그 자리로') + K.ICB('hl-swap', h.id, K.KSVG.swap, h.c === 'y' ? '블루로' : '노랑으로') + K.ICB('hl-del', h.id, K.KSVG.trash, '삭제', 'del'), '', rowOpen === 'hl:' + h.id);
            }).join('') : '<p class="cv-hint">글을 드래그해서 블루 · 노랑으로 칠하면 여기 모여요</p>') + '</details>';
    }

    var toastT = 0;
    function toast(t) {
        var el = document.querySelector('.slt-toast.st-toast');
        if (!el) { el = document.createElement('div'); el.className = 'slt-toast st-toast'; document.body.appendChild(el); }
        el.textContent = t; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(function () { el.classList.remove('on'); }, 1800);
    }
    var step = function (dir) { if (HIST) HIST.step(dir).catch(function () {}); };

    /* ---------------- 듣기 (한 번만) ---------------- */
    var bound = false;
    function bind() {
        if (bound) return; bound = true;
        var stT = 0;
        document.addEventListener('selectionchange', function () {   // 글자 고르면 드래그 바 (펜 모드면 바로 블루)
            clearTimeout(stT);
            stT = setTimeout(function () {
                if (!live() || !pop) return;
                var s = selInfo();
                if (s && pen) { sel = s; return addHl('b'); }
                if (s) { sel = s; popShow(true); menu.hidden = true; } else { sel = null; popShow(false); }
            }, 200);
        });
        document.addEventListener('click', function (e) {   // 칠한 곳 누르면 지우기 · 메뉴 밖 누르면 닫기
            if (!live()) return;
            if (menu && !menu.hidden && !e.target.closest('.st-cv .cv-menu, .st-cv .cv-fab')) menu.hidden = true;
            var m = e.target.closest('mark.st-hl[data-h]'); if (!m || !page.contains(m) || !window.getSelection().isCollapsed) return;
            e.stopPropagation();
            kit().then(function (k) { return k.ask('이 형광펜을 지울까요?'); }).then(function (ok) { if (ok) delHl(m.dataset.h); });
        }, true);
        document.addEventListener('keydown', function (e) {
            if (!live() || /input|textarea/i.test((document.activeElement || {}).tagName || '')) return;
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); step(e.shiftKey); }
        });
        fabScroll();
    }

    function build(k) {
        box = document.createElement('div'); box.className = 'cv st-cv st-icons';
        box.innerHTML = '<div class="cv-menu" hidden></div>' +
            '<button class="cv-fab" type="button" aria-label="공부 도구">' + PEN + '</button>' +
            '<div class="cv-sb cv-pop" hidden><div class="cv-sbr">' + k.B('act', 'pundo', k.IC_UNDO, '', ' aria-label="되돌리기"') + k.B('act', 'predo', k.IC_REDO, '', ' aria-label="다시하기"') + '<i></i>' +
            k.B('act', 'hlb', IC.hlb, 'bl', ' aria-label="블루 형광"') + k.B('act', 'hly', IC.hly, 'yl', ' aria-label="노랑 형광"') + '<i></i>' + k.B('act', 'word', IC.word, '', ' aria-label="모르는 단어"') + k.B('act', 'copy', k.KSVG.copy, '', ' aria-label="복사"') + '</div></div>';
        page.appendChild(box);
        fab = box.querySelector('.cv-fab'); menu = box.querySelector('.cv-menu'); pop = box.querySelector('.cv-pop');
        box.addEventListener('pointerdown', function (e) { if (e.target.closest('.cv-sb button')) e.preventDefault(); });   // 고른 글자 안 풀리게
        box.addEventListener('click', function (e) {
            if (e.target.closest('.cv-fab')) { if (menu.hidden) menu.innerHTML = menuHtml(); menu.hidden = !menu.hidden; return; }
            var mb = e.target.closest('.cv-menu [data-m]');
            if (mb) {
                var m = mb.dataset.m; menu.hidden = true;
                if (m === 'pen') { pen = !pen; try { localStorage.setItem('en_study_pen', pen ? '1' : '0'); } catch (er) {} fab.classList.toggle('st-pen', pen); return toast(pen ? '펜 모드: 드래그하면 바로 블루 형광' : '펜 모드 끔'); }
                if (m === 'hl') return openSheet();
                if (m === 'bm') return toggleBm();
                if (m === 'top') return window.scrollTo({ top: 0, behavior: 'smooth' });
                return;
            }
            var b = e.target.closest('[data-act]'); if (!b || (sheet && sheet.contains(b))) return;
            var a = b.dataset.act;
            if (a === 'undo-x') { b.closest('#cv-undo').hidden = true; return; }
            if (a === 'pundo' || a === 'predo') return step(a === 'predo');
            if (a === 'hlb' || a === 'hly') return addHl(a === 'hly' ? 'y' : 'b');
            if (a === 'word') return addWord();
            if (a === 'copy') return copySel();
        });
        fab.classList.toggle('st-pen', pen);
    }

    function mount(el) {
        if (!el || !inB() || (el === page && live())) return;
        page = el; doc = (location.hash.replace('#', '').split('/')[0]) || 'english';
        box = null; sheet = null; sel = null; rowOpen = null; hlF = '';
        bind();
        kit().then(function (k) {
            if (page !== el || !el.isConnected) return;
            build(k); paint();
            sync().then(function () { if (page === el) paint(); });
        }).catch(function (e) { console.warn('[study] kit', e); });
    }
    window.StudyTool = { mount: mount, data: data, sync: sync };
    auto();
})();
