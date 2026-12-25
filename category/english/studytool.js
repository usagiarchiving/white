/* ==========================================================================
   studytool.js — B 모드 공부 툴바 (bang 글 · 케덕 툴바와 같은 구성 · 조각도 뱅.love/caveduck/kit.js · base.css · caveduck.css 그대로)
   --------------------------------------------------------------------------
   · 오른쪽 아래 ✎ (.cv-fab) → 메뉴 (.cv-menu · 이름 + 작은 설명)
       꾸미기 : 아래 꾸미기 줄이 떠 있고 드래그한 글에 B I U S · 형광 · 글자색 · 배경색 · 지우개 → ✓ 끝 / ✕ 버리기 (책 글은 그대로 · 위에 덧칠만)
       주석 넣기 : 고른 글(없으면 고르라고 함)에 메모 → 밑줄 + 말풍선 · 누르면 보기 · 고치기 · 지우기
       페이지 북마크 넣기 : 지금 보는 칸([data-sec]) · 이미 있으면 빼기
       모아 보기 : 이 화면 형광펜 · 주석 · 북마크 (누르면 그 자리로)
       보기 설정 : 영어 · 한국어 따로 (크기 · 굵기 · 색 · 글꼴) + 행간 · 자간 · 간격 (kit viewCard · 책 화면만 · 값 → .bk 의 CSS 변수 · book.css)
   · 글 드래그하면 늘 아래 드래그 바만 뜸 (바로 칠해지지 않음 · 펜 모드 없앰): [되돌리기 · 다시] [블루 · 노랑 형광] [주석] [모르는 단어] [복사]
   · 아래로 스크롤하면 ✎ 숨고 위로 올리면 다시 (cv-sdown)
   · 되돌리기 = kit makeHist 하나 (드래그 바 · 아래 유리 줄 · 사이드바 되돌리기 버튼 undo.js attach 가 같은 기록) · 책 화면 X · 화살표 · 체크도 여기로 (rec)
   · 저장: 이 기기 localStorage en_study + 구글 드라이브 English 폴더 english-study.json (gdrive.js · 연결 전엔 기기에만, 연결되면 늦게 고친 쪽으로 맞춤)
     { v:1, at, hl:[{id, doc, sec, text, pre, suf, c:'b'|'y' 또는 f:'b'|'i'|'u'|'s' · fg · bg (꾸미기), at}], notes:[{id, doc, sec, text, pre, suf, t, at}],
       bm:[{id, doc, sec, title, at}], words:[{id, w, ctx, mean, done, doc, at}], view:{ es, ew, ef, ec, ks, kw, kf, kc, lh, ls, gap, ta } }
   · B 모드 화면에서 한 줄: <script src="category/english/studytool.js"></script> (A 에서는 아무것도 안 함)
     붙는 자리 = [data-study] 있으면 거기 · 없으면 .en-page · 없으면 #content-area · 북마크 단위 = [data-sec] (없으면 화면 전체)
   · window.StudyTool = { mount(pageEl), data(), sync(), rec(이름, 되돌리기, 다시) }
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
    need('link', 'href', 'studytool.css?v=6');
    need('link', 'href', '../sionlog/sltool.css?v=4');   // 모음 창 틀 · 알림 (Log 툴바와 같은 모양)
    if (!window.GDrive) need('script', 'src', 'gdrive.js?v=4');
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
        note: I('<path d="M5 5.5h14v10H12l-4 3.500v-3.500H5z"/><path d="M8.500 9h7M8.500 12h4.500"/>'),
        erase: I('<path d="M9 19h10M5.500 14.500l8-8a1.500 1.500 0 0 1 2 0l3 3a1.500 1.500 0 0 1 0 2L12 18.500H9.500z"/><path d="M10 10l5 5"/>'),
        list: I('<path d="M8 6.5h11M8 12h11M8 17.5h11"/><circle cx="4.5" cy="6.5" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="17.5" r="1"/>'),
        bm: I('<path d="M7 4h10v16l-5-3.5L7 20z"/>')
    };
    var XS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';

    /* ---------------- bang 공통 조각 (kit.js · base.css · caveduck.css) ---------------- */
    var K = null, HIST = null, kitP = null, recQ = [];
    function rec(label, undo, redo, quiet) { if (HIST) HIST.rec(label, undo, redo, quiet); else recQ.push([label, undo, redo, quiet]); }
    function kit() {
        if (K) return Promise.resolve(K);
        if (kitP) return kitP;
        var day = Math.floor(Date.now() / 864e5);   // 하루 한 번 새로 (bang 고친 게 넘어오게)
        ['base.css', 'caveduck.css'].forEach(function (f) { if (!document.querySelector('link[data-cvk="' + f + '"]')) { var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = ENG + f + '?d=' + day; l.dataset.cvk = f; document.head.appendChild(l); } });
        kitP = import(ENG + 'kit.js?v=11&d=' + day).then(function (k) {
            K = k;
            HIST = k.makeHist({ note: function (t) { if (/없어요/.test(t)) toast(t); }, toast: function (l) { if (box && box.isConnected) k.undoBar(box, HIST, l); } });
            recQ.splice(0).forEach(function (x) { HIST.rec.apply(HIST, x); });
            import(ENG.replace('caveduck/', 'undo.js?v=4')).then(function (U) { if (U.attach) U.attach(HIST); }).catch(function (e) { console.warn('[study] undo', e); });   // 사이드바 되돌리기 버튼도 같은 기록
            return k;
        });
        return kitP;
    }

    /* ---------------- 저장 (기기 + 드라이브) ---------------- */
    var D = null, saveT = null, synced = false;
    function blank() { return { v: 1, at: '', hl: [], notes: [], bm: [], words: [] }; }
    function local() { try { var d = JSON.parse(localStorage.getItem(LS) || 'null'); return d && d.v ? d : blank(); } catch (e) { return blank(); } }
    function data() { if (!D) D = local(); ['hl', 'notes', 'bm', 'words'].forEach(function (k) { if (!Array.isArray(D[k])) D[k] = []; }); return D; }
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
                if (r && r.v && (r.at || '') > (l.at || '')) { D = r; try { localStorage.setItem(LS, JSON.stringify(D)); } catch (e) {} paint(); viewApply(); }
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
        var ks = ['hl', 'notes', 'bm', 'words', 'view'].filter(function (k) { return JSON.stringify(before[k]) !== JSON.stringify(after[k]); });   // 바뀐 칸만 (그 사이 다른 칸에 넣은 건 그대로)
        rec(label, function () { return setD(before, ks); }, function () { return setD(after, ks); }, !!styling);
    }
    function setD(s, ks) { var d = data(); s = clone(s); ks.forEach(function (k) { if (s[k] === undefined) delete d[k]; else d[k] = s[k]; }); save(); paint(); viewApply(); drawSheet(); return Promise.resolve(); }

    /* ---------------- 화면 글자 ↔ 자리 ---------------- */
    var page = null, doc = '', box = null, fab = null, menu = null, pop = null, sheet = null, sel = null, hlF = '', rowOpen = null, bar = null, fabx = null, styling = null, noting = false;
    try { localStorage.removeItem('en_study_pen'); } catch (e) {}
    function secOf(node) { var el = node && (node.nodeType === 1 ? node : node.parentElement); var s = el && el.closest('[data-sec]'); return s ? s.dataset.sec : 'top'; }
    function secEl(sec) { return page && (page.querySelector('[data-sec="' + (window.CSS && CSS.escape ? CSS.escape(sec) : sec) + '"]') || page); }
    function secTitle(el) { var h = el && el.querySelector('h1,h2,h3,h4'); if (!h && el && el.closest('[data-pt]')) h = el.closest('[data-pt]').querySelector('h2'); return (h ? h.textContent : (el && el.textContent || '')).replace(/\s+/g, ' ').trim().slice(0, 40) || '맨 위'; }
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
        var e = s + h.text.length, first = true;
        for (var i = map.length - 1; i >= 0; i--) {
            var n = map[i][0], o = map[i][1], ne = o + n.data.length;
            if (ne <= s || o >= e) continue;
            var a = Math.max(s, o) - o, b = Math.min(e, ne) - o; if (!n.data.slice(a, b).trim()) continue;
            var r = document.createRange(); r.setStart(n, a); r.setEnd(n, b);
            var m = document.createElement('mark'); m.dataset.h = h.id;
            m.className = 'st-hl' + (h.t != null ? ' st-note' + (first ? ' end' : '') : h.c ? ' cv-hlx ' + (h.c === 'y' ? 'hy' : 'hb') : h.f ? ' st-f' + h.f : ''); first = false;
            if (h.fg) m.style.color = h.fg; if (h.bg) { m.style.background = h.bg; m.style.borderRadius = '3px'; }
            try { r.surroundContents(m); } catch (er) {}
        }
    }
    function unwrapAll() { if (!page) return; page.querySelectorAll('mark.st-hl').forEach(function (m) { var p = m.parentNode; while (m.firstChild) p.insertBefore(m.firstChild, m); p.removeChild(m); p.normalize(); }); }
    function paint() { if (!page) return; unwrapAll(); data().hl.concat(data().notes).filter(function (h) { return h.doc === doc; }).forEach(function (h) { wrap(secEl(h.sec), h); }); }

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
        return { text: text, clean: clean, sec: sec, pre: pre, suf: suf, ctx: ctx, range: r.cloneRange() };
    }

    /* ---------------- 하는 일 ---------------- */
    function addHl(c) {
        deco({ c: c }, c === 'y' ? '노랑 형광' : '블루 형광');
    }
    function deco(o, label) {   // 고른 글에 덧칠 (형광 · B I U S · 색)
        if (!sel) return; var x = sel; popDone();
        var h = Object.assign({ id: 'h' + uid(), doc: doc, sec: x.sec, text: x.text, pre: x.pre, suf: x.suf, at: kst() }, o);
        change(label, function (d) { d.hl.push(h); });
    }
    function erase() {   // 고른 글에 걸친 덧칠 전부 (주석은 그대로)
        if (!sel) return; var r = sel.range, ids = {}; popDone();
        page.querySelectorAll('mark.st-hl:not(.st-note)').forEach(function (m) { try { if (r.intersectsNode(m)) ids[m.dataset.h] = 1; } catch (e) {} });
        if (!Object.keys(ids).length) return toast('지울 꾸밈이 없어요');
        change('꾸밈 지움', function (d) { d.hl = d.hl.filter(function (h) { return !ids[h.id]; }); });
    }
    /* 주석: 글에 붙인 메모 */
    function short(s) { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > 90 ? s.slice(0, 90) + '…' : s; }
    function addNote() {
        if (!sel) { noting = true; barDraw(); return; }
        var x = sel; noting = false; popDone(); barDraw();
        kit().then(function (k) { return k.ask({ title: '주석 넣기', msg: '“' + short(x.text) + '”', fields: [{ area: 4, ph: '메모' }], ok: '저장' }); }).then(function (r) {
            var t = r && r[0].trim(); if (!t) return;
            change('주석', function (d) { d.notes.push({ id: 'n' + uid(), doc: doc, sec: x.sec, text: x.text, pre: x.pre, suf: x.suf, t: t, at: kst() }); });
        });
    }
    function openNote(id) {
        var n = data().notes.find(function (y) { return y.id === id; }); if (!n) return;
        kit().then(function (k) { return k.ask({ title: '주석', msg: '“' + short(n.text) + '”', fields: [{ area: 4, value: n.t }], ok: '저장', no: '닫기', extra: [['del', '지우기']], danger: false }); }).then(function (r) {
            if (r === 'del') return delNote(id);
            var t = r && r[0].trim(); if (!t || t === n.t) return;
            change('주석 고침', function (d) { d.notes.forEach(function (y) { if (y.id === id) { y.t = t; y.at = kst(); } }); });
        });
    }
    function delNote(id) { change('주석 지움', function (d) { d.notes = d.notes.filter(function (y) { return y.id !== id; }); }); }
    /* 꾸미기: 아래 줄이 떠 있는 동안 드래그 → 덧칠 · ✓ 끝 · ✕ = 시작할 때로 */
    function startStyle() { styling = { was: clone(data()), n: HIST ? HIST.back.length : 0 }; noting = false; popShow(false); box.classList.add('cv-styling'); fab.classList.add('on'); fabx.hidden = false; barDraw(); }
    function endStyle(drop) {
        if (!styling) return; var was = styling.was; styling = null;
        box.classList.remove('cv-styling'); fab.classList.remove('on'); fabx.hidden = true; popDone(); barDraw();
        if (drop) change('꾸민 것 버림', function (d) { d.hl = was.hl; });
    }
    function barDraw() {   // 꾸미기 줄 · '주석 달 글을 드래그해요' 줄
        if (!bar) return;
        bar.hidden = !(styling || noting); if (bar.hidden) return;
        bar.innerHTML = '<div class="cv-sbr">' + (styling ? K.G(undoBtns()) + (sel ? K.G(fmtBtns()) + K.G(K.B('act', 'erase', IC.erase, '', ' aria-label="지우개"')) + '<b class="cv-br"></b>' +
            K.G(K.B('act', 'hlb', IC.hlb, 'bl', ' aria-label="블루 형광"') + K.B('act', 'hly', IC.hly, 'yl', ' aria-label="노랑 형광"') +
            '<label class="cv-col" aria-label="글자색"><span class="a" style="color:#0A84FF">A</span><input type="color" data-col="fg" value="#0a84ff"></label><label class="cv-col" aria-label="배경색"><span class="bgc" style="background:linear-gradient(135deg,#cfe6ff,#ffe9a8)"></span><input type="color" data-col="bg" value="#cfe6ff"></label>') : K.G('<span>글을 드래그하면 꾸밀 수 있어요</span>'))
            : K.G('<span>주석 달 글을 드래그해요</span>' + K.B('act', 'note-x', '취소', 'tx bl'))) + '</div>';
    }
    var fmtBtns = function () { return [['b', '<b>B</b>', '굵게'], ['i', '<em>I</em>', '기울임'], ['u', '<u>U</u>', '밑줄'], ['s', '<s>S</s>', '취소선']].map(function (x) { return K.B('act', 'f' + x[0], x[1], '', ' aria-label="' + x[2] + '"'); }).join(''); };
    var undoBtns = function () { return K.B('act', 'pundo', K.IC_UNDO, '', ' aria-label="되돌리기"') + K.B('act', 'predo', K.IC_REDO, '', ' aria-label="다시하기"'); };
    /* 보기 설정 (kit viewCard) — 책 화면 글자만 · 툴바 · 메뉴는 그대로 */
    var VDEF = { es: 15, ew: '600', ef: 'sans', ec: '', ks: 13, kw: '400', kf: 'sans', kc: '', lh: 1.6, ls: 0, gap: 1, ta: 'left', ep: 1.7, ww: -.02 };
    var VC = ['#1C1C1E', '#4A4A55', '#8A8A8E', '#0A84FF', '#0E865E', '#B8860B', '#FF3B30', '#D04978'];
    function vNow() {   // 저장한 값 (예전 한 벌짜리 fs · ff 는 영어 · 한국어 둘 다로)
        var v = Object.assign({}, data().view || {}); if (v.fs) { v.es = v.es || Math.round(v.fs / 13 * 30) / 2; v.ks = v.ks || v.fs; } if (v.ff) { v.ef = v.ef || v.ff; v.kf = v.kf || v.ff; } delete v.fs; delete v.ff; return v;
    }
    function viewVars(el, v) {
        if (!el) return; var g = function (k) { return v[k] != null && v[k] !== '' ? v[k] : VDEF[k]; }, set = function (n, x) { if (x == null) el.style.removeProperty(n); else el.style.setProperty(n, x); }, num = function (n, k, d) { set(n, +g(k) === d ? null : (g(k) / d).toFixed(3)); };
        num('--ez', 'es', 15); num('--kz', 'ks', 13); num('--lz', 'lh', 1.6); num('--gz', 'gap', 1); num('--px', 'ep', 1.7); set('--ww', v.ww != null && v.ww !== '' ? v.ww + 'em' : null); set('--ls', v.ls ? v.ls + 'em' : null); set('--ta', v.ta || null); el.classList.toggle('v-ls', !!v.ls);
        ['e', 'k'].forEach(function (x) {
            var f = K && K.FONTS[g(x + 'f')] ? g(x + 'f') : 'sans', w = g(x + 'w') !== VDEF[x + 'w']; if (K && f !== 'sans') K.fontLoad(f);
            set('--' + x + 'f', f === 'sans' || !K ? null : K.FONTS[f][1]); set('--' + x + 'w', w ? g(x + 'w') : null); set('--' + x + 'c', g(x + 'c') || null);
            el.classList.toggle('v-' + x + 'f', f !== 'sans'); el.classList.toggle('v-' + x + 'w', w); el.classList.toggle('v-' + x + 'c', !!g(x + 'c'));
        });
    }
    function viewApply() { var bk = page && page.closest('.bk'); if (bk) viewVars(bk, vNow()); }
    function viewOpen() {
        var fs = Object.keys(K.FONTS).map(function (k) { return [k, K.FONTS[k][0]]; });
        K.viewCard({ title: '보기 설정', sub: '책 화면만 · 저장 눌러야 반영', v: vNow(), def: VDEF, prevCls: 'bk st-prev', apply: viewVars,
            prev: '<div class="row"><div class="en"><span class="no">1</span><span class="t">I usually take the bus to work.</span></div><div class="sub"><span class="ko">나는 보통 버스를 타고 출근해요.</span></div></div>' +
                '<div class="row"><div class="en"><span class="no">2</span><span class="t">The stop is right in front of my house.</span></div><div class="sub"><span class="ko">집 바로 앞에 정류장이 있어요.</span></div></div><div class="enb"><div class="pass">In this part of the test, you will read aloud the text on the screen. You will have 45 seconds to prepare.</div></div>',
            rows: [['h', '영어'], ['rng', 'es', '크기', 12, 22, .5, 'px'], ['seg', 'ew', '굵기', [['400', '보통'], ['600', '조금 굵게'], ['700', '굵게']]], ['sw', 'ec', '색', VC], ['seg', 'ef', '글꼴', fs],
                ['h', '영어 지문 (네모 칸)'], ['rng', 'ep', '줄 간격', 1.2, 2.4, .05], ['rng', 'ww', '띄어쓰기', -.12, .2, .01, 'em'],
                ['h', '한국어'], ['rng', 'ks', '크기', 10, 20, .5, 'px'], ['seg', 'kw', '굵기', [['400', '보통'], ['600', '조금 굵게'], ['700', '굵게']]], ['sw', 'kc', '색', VC], ['seg', 'kf', '글꼴', fs],
                ['h', '줄 · 간격'], ['seg', 'ta', '정렬', [['left', '왼쪽'], ['justify', '양쪽']]], ['rng', 'lh', '행간', 1.2, 2.4, .05], ['rng', 'ls', '자간', -.05, .1, .01, 'em'], ['rng', 'gap', '줄 사이', .4, 2.4, .1, '배']],
            save: function (v) { change('보기 설정', function (d) { d.view = v; }); viewApply(); } });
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
    function bmHere() {
        var se = null; [96, 160, 230, 320].some(function (y) { var el = document.elementFromPoint(window.innerWidth / 2, y); se = el && el.closest && el.closest('[data-sec]'); if (se && !page.contains(se)) se = null; return !!se; });
        var sec = se ? se.dataset.sec : 'top'; return { se: se, sec: sec, has: data().bm.find(function (b) { return b.doc === doc && b.sec === sec; }) };
    }
    function toggleBm() {
        var x = bmHere(), se = x.se, sec = x.sec, has = x.has;
        if (has) change('북마크 뺌', function (d) { d.bm = d.bm.filter(function (b) { return b.id !== has.id; }); });
        else change('북마크 · ' + secTitle(se || page), function (d) { d.bm.unshift({ id: 'b' + uid(), doc: doc, sec: sec, title: secTitle(se || page), at: kst() }); });
    }
    function goHl(h) {
        var ms = page.querySelectorAll('mark[data-h="' + (window.CSS && CSS.escape ? CSS.escape(h.id) : h.id) + '"]'), t = ms[0] || secEl(h.sec);
        if (page.__show) page.__show(t);   // 포켓북: 숨은 PART 안이면 먼저 펴기
        if (t) t.scrollIntoView({ block: t === ms[0] ? 'center' : 'start', behavior: 'smooth' });
        ms.forEach(function (e) { e.classList.remove('slt-flash'); void e.offsetWidth; e.classList.add('slt-flash'); });
    }

    /* ---------------- 드래그 바 · 동그란 버튼 · 메뉴 ---------------- */
    function popShow(on) { if (!pop) return; pop.hidden = !on; box.classList.toggle('cv-popon', !!on); }
    function popDone() { try { window.getSelection().removeAllRanges(); } catch (e) {} sel = null; popShow(false); }
    function menuHtml() {   // bang 글 화면 ✎ 메뉴와 같은 모양 (이름 + 작은 설명)
        var h = bmHere(), n = data().hl.concat(data().notes, data().bm).filter(function (x) { return x.doc === doc && !(x.f || x.fg || x.bg); }).length;
        var bt = function (m, t, d) { return '<button type="button" data-m="' + m + '"><b>' + t + '</b><span>' + esc(d) + '</span></button>'; };
        return bt('style', '꾸미기', '드래그 → 굵게 · 형광 · 색') + bt('note', '주석 넣기', sel ? '고른 글에 메모' : '드래그한 글에 메모') + bt('bm', '페이지 북마크 ' + (h.has ? '빼기' : '넣기'), secTitle(h.se || page)) +
            bt('hl', '모아 보기', '형광펜 · 주석 · 북마크' + (n ? ' ' + n : '')) + (page.closest('.bk') || page.querySelector('[data-part]') ? bt('view', '보기 설정', '영어 · 한국어 글자 · 간격') : '');
    }
    function live() { return page && page.isConnected && box && box.isConnected; }
    var fabOn = false;
    function fabScroll() {   // 아래로 내리면 ✎ 숨고 위로 올리면 다시 (언제 숨을지는 bang 공통 엔진 scroll-hide.js · 드래그 바 · 꾸미기 중엔 그대로)
        if (fabOn) return; fabOn = true;
        document.addEventListener('sc-hide', function (e) {
            if (!live()) return; if (menu && !menu.hidden) menu.hidden = true;
            box.classList.toggle('cv-sdown', e.detail.off && !(box.classList.contains('cv-popon') || !!sheet || !!styling || noting));
        });
    }

    /* ---------------- 모아 보기 (케덕 형광펜 상자 모양 · Log 모음 창 틀) ---------------- */
    function openSheet() {
        if (sheet) return closeSheet();
        menu.hidden = true; popDone();
        sheet = document.createElement('div'); sheet.className = 'slt-sheet';
        sheet.innerHTML = '<div class="slt-sh" role="dialog" aria-label="모아 보기"><header><b>모아 보기</b><button type="button" class="ic" data-s="x" aria-label="닫기">' + XS + '</button></header><div class="cv slt-cv"></div></div>';
        box.appendChild(sheet);
        sheet.addEventListener('click', function (e) {
            if (e.target === sheet || e.target.closest('[data-s="x"]')) return closeSheet();
            var r = K.rowTap(sheet, e); if (r) { rowOpen = r.on ? r.id : null; return; }
            var b = e.target.closest('[data-act]'); if (!b) return;
            e.preventDefault();
            var a = b.dataset.act, id = b.dataset.v;
            if (a === 'hlf') { hlF = id; return drawSheet(); }
            var h = data().hl.concat(data().notes, data().bm).find(function (y) { return y.id === id; });
            if (a === 'hl-go') { closeSheet(); if (h) goHl(h); return; }
            if (a === 'note-ed') { closeSheet(); return openNote(id); }
            if (a === 'note-del') { rowOpen = null; return delNote(id); }
            if (a === 'bm-del') { rowOpen = null; return change('북마크 뺌', function (d) { d.bm = d.bm.filter(function (y) { return y.id !== id; }); }); }
            if (a === 'hl-swap') return swapHl(id);
            if (a === 'hl-del') { rowOpen = null; return delHl(id); }
        });
        drawSheet();
    }
    function closeSheet() { if (sheet) { sheet.remove(); sheet = null; } }
    function drawSheet() {
        if (!sheet || !K) return;
        var mine = function (k) { return data()[k].filter(function (h) { return h.doc === doc && !(h.f || h.fg || h.bg); }).map(function (h) { return [k, h]; }); };
        var kind = function (x) { return x[0] === 'hl' ? x[1].c : x[0]; }, all = mine('hl').concat(mine('notes'), mine('bm')).sort(function (a, b) { return (b[1].at || '') < (a[1].at || '') ? -1 : 1; });
        var hs = hlF ? all.filter(function (x) { return kind(x) === hlF; }) : all;
        var cut = function (s, k) { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > k ? s.slice(0, k) + '…' : s; };
        var secName = function (h) { var el = page.querySelector('[data-sec="' + (window.CSS && CSS.escape ? CSS.escape(h.sec) : h.sec) + '"]'); return el ? secTitle(el) : ''; };
        sheet.querySelector('.slt-cv').innerHTML = '<div class="cv-pills">' + [['', '전체'], ['b', '블루'], ['y', '노랑'], ['notes', '주석'], ['bm', '북마크']].map(function (p) {
                return '<button class="' + (p[0] === 'b' ? 'bl' : p[0] === 'y' ? 'yl' : '') + (hlF === p[0] ? ' on' : '') + '" data-act="hlf" data-v="' + p[0] + '">' + p[1] + ' ' + (p[0] ? all.filter(function (x) { return kind(x) === p[0]; }).length : all.length) + '</button>'; }).join('') + '</div>' +
            (hs.length ? hs.map(function (x) {
                var k = x[0], h = x[1], sub = secName(h), go = K.ICB('hl-go', h.id, K.KSVG.go, '그 자리로'), id = 'hl:' + h.id, sm = sub ? '<br><small>' + esc(sub) + '</small>' : '';
                if (k === 'bm') return K.rowHtml(id, '<p>' + esc(h.title) + '<br><small>북마크</small></p>', go + K.ICB('bm-del', h.id, K.KSVG.trash, '빼기', 'del'), '', rowOpen === id);
                if (k === 'notes') return K.rowHtml(id, '<p>' + esc(cut(h.t, 200)) + '<br><small>“' + esc(cut(h.text, 60)) + '”' + (sub ? ' · ' + esc(sub) : '') + '</small></p>', go + K.ICB('note-ed', h.id, PEN, '고치기') + K.ICB('note-del', h.id, K.KSVG.trash, '삭제', 'del'), '', rowOpen === id);
                return K.rowHtml(id, '<p><span class="cv-hlx ' + (h.c === 'y' ? 'hy' : 'hb') + '">' + esc(cut(h.text, 140)) + '</span>' + sm + '</p>',
                    go + K.ICB('hl-swap', h.id, K.KSVG.swap, h.c === 'y' ? '블루로' : '노랑으로') + K.ICB('hl-del', h.id, K.KSVG.trash, '삭제', 'del'), '', rowOpen === id);
            }).join('') : '<p class="cv-hint">글을 드래그해서 칠하거나 주석 · 북마크를 넣으면 여기 모여요</p>');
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
        document.addEventListener('selectionchange', function () {   // 글자 고르면 드래그 바 (칠하는 건 눌러야)
            clearTimeout(stT);
            stT = setTimeout(function () {
                if (!live() || !pop) return;
                var s = selInfo();
                if (!s && bar && bar.contains(document.activeElement)) return;   // 색 고르는 중엔 고른 글 그대로
                if (styling) { var had = !!sel; sel = s; if (had !== !!s) barDraw(); return; }
                if (s && noting) { sel = s; return; }   // 손을 떼면 주석 칸 (pointerup)
                if (s) { sel = s; popShow(true); menu.hidden = true; } else if (menu.hidden) { sel = null; popShow(false); }
            }, 200);
        });
        ['pointerup', 'touchend'].forEach(function (n) { document.addEventListener(n, function () { setTimeout(function () { if (live() && noting && sel) addNote(); }, 260); }); });
        document.addEventListener('click', function (e) {   // 칠한 곳 누르면 지우기 · 메뉴 밖 누르면 닫기
            if (!live()) return;
            if (menu && !menu.hidden && !e.target.closest('.st-cv .cv-menu, .st-cv .cv-fab')) menu.hidden = true;
            var m = e.target.closest('mark.st-hl[data-h]'); if (!m || !page.contains(m) || !window.getSelection().isCollapsed) return;
            if (styling || noting) return;
            var nt = m.closest('mark.st-note'); if (nt) { e.stopPropagation(); return openNote(nt.dataset.h); }
            e.stopPropagation();
            kit().then(function (k) { return k.ask(m.classList.contains('cv-hlx') ? '이 형광펜을 지울까요?' : '이 꾸밈을 지울까요?'); }).then(function (ok) { if (ok) delHl(m.dataset.h); });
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
            '<button class="cv-fabx" type="button" aria-label="꾸미기 취소" hidden>' + XS + '</button>' +
            '<button class="cv-fab" type="button" aria-label="공부 도구">' + PEN.replace('<svg', '<svg class="pen"') + '<svg class="ok" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></button>' +
            '<div class="cv-sb st-bar" hidden></div>' +
            '<div class="cv-sb cv-pop" hidden><div class="cv-sbr">' + k.G(undoBtns()) + k.G(fmtBtns()) + k.G(k.B('act', 'erase', IC.erase, '', ' aria-label="지우개"')) + '<b class="cv-br"></b>' +
            k.G(k.B('act', 'hlb', IC.hlb, 'bl', ' aria-label="블루 형광"') + k.B('act', 'hly', IC.hly, 'yl', ' aria-label="노랑 형광"')) + k.G(k.B('act', 'note', IC.note, '', ' aria-label="주석"') + k.B('act', 'word', IC.word, '', ' aria-label="모르는 단어"') + k.B('act', 'copy', k.KSVG.copy, '', ' aria-label="복사"')) + '</div></div>';
        page.appendChild(box);
        fab = box.querySelector('.cv-fab'); fabx = box.querySelector('.cv-fabx'); menu = box.querySelector('.cv-menu'); pop = box.querySelector('.cv-pop'); bar = box.querySelector('.st-bar'); k.glassBar(pop); k.glassBar(bar);
        if (window.ResizeObserver) { var b0 = box, r0 = bar; new ResizeObserver(function () { b0.style.setProperty('--cv-sbh', (r0.hidden ? 0 : r0.offsetHeight) + 'px'); }).observe(bar); }
        box.addEventListener('pointerdown', function (e) { if (e.target.closest('.cv-sb button, .cv-fab, .cv-menu')) e.preventDefault(); });   // 고른 글자 안 풀리게
        box.addEventListener('mousedown', function (e) { if (e.target.closest('.cv-sb button, .cv-fab, .cv-menu')) e.preventDefault(); });
        box.addEventListener('change', function (e) { var c = e.target.dataset.col; if (!c) return; var o = {}; o[c] = e.target.value; e.target.blur(); deco(o, c === 'fg' ? '글자색' : '배경색'); barDraw(); });
        box.addEventListener('click', function (e) {
            if (e.target.closest('.cv-fabx')) { var ch = styling && JSON.stringify(styling.was.hl) !== JSON.stringify(data().hl); return ch ? K.ask('꾸민 것을 버릴까요?').then(function (ok) { if (ok) endStyle(true); }) : endStyle(); }
            if (e.target.closest('.cv-fab')) { if (styling) return endStyle(); if (noting) { noting = false; barDraw(); } if (menu.hidden) menu.innerHTML = menuHtml(); menu.hidden = !menu.hidden; return; }
            var mb = e.target.closest('.cv-menu [data-m]');
            if (mb) {
                var m = mb.dataset.m; menu.hidden = true;
                if (m === 'style') return startStyle();
                if (m === 'note') return addNote();
                if (m === 'bm') return toggleBm();
                if (m === 'hl') return openSheet();
                if (m === 'view') return viewOpen();
                return;
            }
            var b = e.target.closest('[data-act]'); if (!b || (sheet && sheet.contains(b))) return;
            var a = b.dataset.act, F = { fb: '굵게', fi: '기울임', fu: '밑줄', fs: '취소선' };
            if (a === 'undo-x') { b.closest('#cv-undo').hidden = true; return; }
            if (a === 'pundo' || a === 'predo') return step(a === 'predo');
            if (a === 'hlb' || a === 'hly') { addHl(a === 'hly' ? 'y' : 'b'); return barDraw(); }
            if (F[a]) { deco({ f: a.slice(1) }, F[a]); return barDraw(); }
            if (a === 'erase') { erase(); return barDraw(); }
            if (a === 'note') return addNote();
            if (a === 'note-x') { noting = false; return barDraw(); }
            if (a === 'word') return addWord();
            if (a === 'copy') return copySel();
        });
    }

    function mount(el) {
        if (!el || !inB() || (el === page && live())) return;
        page = el; doc = (location.hash.replace('#', '').split('/')[0]) || 'english';
        box = null; bar = null; sheet = null; sel = null; rowOpen = null; hlF = ''; styling = null; noting = false;
        bind();
        kit().then(function (k) {
            if (page !== el || !el.isConnected || live()) return;   // 겹쳐 불러도 툴바 하나
            build(k); paint(); viewApply();
            sync().then(function () { if (page === el) paint(); });
        }).catch(function (e) { console.warn('[study] kit', e); });
    }
    window.StudyTool = { mount: mount, data: data, sync: sync, rec: rec, view: function () { if (K) viewOpen(); else kit().then(viewOpen); } };
    auto();
})();
