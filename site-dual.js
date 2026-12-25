/* ==========================================================================
   site-dual.js — 듀얼 모드: 사이드바 카테고리 목록 A ↔ B (밤 · 낮 스위치처럼)
   --------------------------------------------------------------------------
   · 버튼: 사이드바 CATEGORY 줄 오른쪽 알약 [A | B] (index.html #dual-sw)
     누르면 카테고리 목록만 그 모드 것으로 바뀜 (보던 화면 · 색은 그대로 → 목록에서 누르면 그 화면이 열리면서 색도 바뀜) · 고른 모드는 기기마다 (localStorage dual_mode)
   · 이름: 편집 모드(연필)에서 버튼 글자를 바로 고침 → data/content.json dual.a · dual.b (모든 기기 같이 · site-edit.js)
   · 저장: data/site.json  dual: { b: [B 카테고리 hash …], start: 'B 처음 화면', seeded: 1, both: [A · B 둘 다 나오는 hash …] }
     A = B 목록에 없는 전부 (원래 카테고리 그대로) · 숨김 줄(카테고리 편집 · 휴지통 · 보기 설정)은 두 모드 같이
   · 카테고리 편집(#cats · bang 엔진): 지금 모드 것만 보임 (frame.html BANG_SITE.pages · other) · B 에서 새로 만든 카테고리 = B
   · 테마: 아직 두 모드 같음 → 나중에 <html data-mode="a|b"> 에 맞춰 CSS · site.json dual.theme 자리 (비워 둠)
   · B 화면: English(category/english/ · 진도 정리 · 진도표 · 타임라인) › 시계토끼 올인원 기본서(book.html · 영어단어 · 포켓북 · 메인 책) — 아직 빈 칸
   ========================================================================== */
(function () {
    var LS = 'dual_mode';
    var mode = 'a';
    try { if (localStorage.getItem(LS) === 'b') mode = 'b'; } catch (e) {}
    // data-mode = 지금 열린 화면의 모드 (화면 색 · 글자 크기 · mode-b.css) · data-list = 사이드바 목록 모드 — 스위치는 목록만 바꿈
    var root = document.documentElement;
    root.setAttribute('data-mode', mode); root.setAttribute('data-list', mode);

    function cfg() { return (window.siteSettings && window.siteSettings.cfg && window.siteSettings.cfg()) || {}; }
    function dual() { var d = cfg().dual; return d && typeof d === 'object' ? d : {}; }
    var DEFAULT_B = ['english', 'clockbook', 'cb-learn', 'cb-words', 'cb-pocket', 'cb-main', 'cb-log'];   // index.html 의 English 화면들 = 처음부터 B
    function bList() { var b = Array.isArray(dual().b) ? dual().b : []; return b.concat(DEFAULT_B.filter(function (h) { return b.indexOf(h) < 0; })); }
    // 두 모드에 다 나오는 카테고리 (site.json dual.both) = 지금 목록 모드 것으로 침 → 색도 보던 모드 그대로
    function base(hash) { var h = String(hash || '').split('/')[0]; return /^au(-|$)/.test(h) ? 'caveduck' : h; }   // 케덕 AU 는 케덕 백업과 같은 모드에
    function both(hash) { var l = dual().both; return Array.isArray(l) && l.indexOf(base(hash)) >= 0; }
    function modeOf(hash) { return both(hash) ? mode : bList().indexOf(base(hash)) >= 0 ? 'b' : 'a'; }
    function cats() { return typeof CATEGORIES !== 'undefined' ? CATEGORIES : []; }
    function shows(cat) { return !!cat && (cat.hidden || modeOf(cat.hash) === mode); }
    // 다른 모드 카테고리인지 (카테고리 편집에서 안 보이고 저장해도 그대로)
    function other(hash) {
        var c = cats().find(function (x) { return x.hash === hash; });
        if (c && c.hidden) return false;
        return modeOf(hash) !== mode;
    }
    function start(m) {
        m = m || mode;
        var ok = function (h) { var c = h && cats().find(function (x) { return x.hash === h && x.active && !x.hidden; }); return c && modeOf(c.hash) === m ? c.hash : ''; };
        if (m === 'a') return ok(window.SITE_START) || 'home';
        var first = cats().find(function (c) { return c.active && !c.hidden && modeOf(c.hash) === 'b'; });
        return ok(dual().start) || (first && first.hash) || '';
    }

    function draw() {
        var sw = document.getElementById('dual-sw'); if (!sw) return;
        sw.classList.toggle('is-b', mode === 'b');
        sw.querySelectorAll('[data-m]').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.m === mode ? 'true' : 'false'); });
    }
    function set(m, go) {
        m = m === 'b' ? 'b' : 'a';
        if (m === mode) return;
        mode = m;
        try { localStorage.setItem(LS, m); } catch (e) {}
        root.setAttribute('data-list', m);
        var list = document.getElementById('dropdown-menu');
        if (list && go) { list.classList.remove('dual-fade'); void list.offsetWidth; list.classList.add('dual-fade'); }
        if (window.renderMenu) window.renderMenu(); else { draw(); glass(); }
        if (!go) return;
        if (m === 'b' && !(dual().seeded >= 2)) seed();
        if (location.hash === '#cats' && window.loadPageByHash) window.loadPageByHash('cats');   // 카테고리 편집은 지금 목록 것을 고치는 화면이라 다시 엶
    }
    // 다른 모드 카테고리 화면이 열리면 (주소로 · 뒤로가기 · 링크) 메뉴도 그 모드로
    function follow(hash) {
        var c = hash && cats().find(function (x) { return x.hash === String(hash).split('/')[0]; });
        root.toggleAttribute('data-lab', !!c && c.hash === 'lab');   // 클린룸 노트 화면 = 옅은 민트 (mode-b.css 맨 아래 · 안쪽 화면은 bang lab.css)
        if (!c || c.hidden) return;
        root.setAttribute('data-mode', modeOf(c.hash));
        if (modeOf(c.hash) !== mode) set(modeOf(c.hash), false);
    }

    /* ---------------- B 정리 (한 번만 · seeded 2) ----------------
       English · 시계토끼는 index.html 고정 화면 (category/english/) — 예전에 만든 글 카테고리 english(하위 clock)가 있으면
       글이 없을 때 posts.json 에서 빼고 site.json 메뉴 줄도 고정 화면 줄로 · B 목록 = english · clockbook */
    var seeding = false;
    function seed() {
        if (seeding || !window.ghdb || !window.ghdb.hasToken || !window.ghdb.hasToken()) return;
        seeding = true;
        var j = {};
        j['data/posts.json'] = { fallback: { boards: [], posts: [] }, mutate: function (db) {
            if (!db || !Array.isArray(db.boards)) return db;
            var used = (db.posts || []).some(function (p) { return p.board === 'english'; });
            if (used) db.boards.forEach(function (b) { if (b.id === 'english' && b.name === 'English') b.name = 'English 글'; });   // 글이 있으면 남기고 이름만 (겹침 방지)
            else db.boards = db.boards.filter(function (b) { return b.id !== 'english'; });
            return db;
        } };
        j['data/site.json'] = { fallback: {}, mutate: function (cur) {
            var out = Object.assign({}, cur && typeof cur === 'object' ? cur : {});
            if (Array.isArray(out.categories)) out.categories = out.categories.filter(function (c) { return !(c.hash === 'english' && c.board); });
            var du = Object.assign({}, out.dual || {});
            du.b = Array.isArray(du.b) ? du.b.slice() : [];
            DEFAULT_B.forEach(function (h) { if (du.b.indexOf(h) < 0) du.b.push(h); });
            du.seeded = 2;
            out.dual = du;
            out.version = out.version || 1;
            return out;
        } };
        window.ghdb.repo().commit('듀얼: B 정리 (English 화면)', {}, j).then(function (res) {
            var c = res && res['data/site.json'];
            if (c && window.siteSettings && window.siteSettings.use) window.siteSettings.use(c);
        }).catch(function (e) { console.warn('[dual] seed', e); }).then(function () { seeding = false; });
    }

    /* ---------------- 클린룸 노트 카테고리 (한 번만 · dual.lab) ----------------
       글 카테고리 'lab' (목록 모양 lab = bang 엔진 lab.js) 을 만들고 A · B 둘 다 보이게 · 나중에 지우면 다시 안 만듦 */
    async function seedLab() {
        if (!window.ghdb || !window.ghdb.hasToken || !window.ghdb.hasToken()) return;
        if (window.vault && window.vault.enabled && window.vault.enabled() && !window.vault.unlocked()) return;
        var repo = window.ghdb.repo(), now = await repo.readJSON('data/site.json', null);
        if (!now || !Array.isArray(now.categories) || (now.dual && now.dual.lab)) return;   // 메뉴 설정을 못 읽으면 건드리지 않음
        var j = {};
        j['data/posts.json'] = { fallback: { boards: [], posts: [] }, mutate: function (db) {
            db.boards = db.boards || [];
            if (!db.boards.some(function (b) { return b.id === 'lab'; })) db.boards.push({ id: 'lab', name: '클린룸 노트', style: 'lab' });
            return db;
        } };
        j['data/site.json'] = { fallback: {}, mutate: function (out) {
            var du = Object.assign({}, out.dual || {});
            if (du.lab) return out;
            if (!out.categories.some(function (c) { return c.hash === 'lab'; })) out.categories.push({ hash: 'lab', active: true, board: true, name: '클린룸 노트' });
            du.both = (du.both || []).filter(function (h) { return h !== 'lab'; }).concat('lab');
            du.lab = 1; out.dual = du;
            return out;
        } };
        var res = await repo.commit('카테고리: 클린룸 노트', {}, j), c = res && res['data/site.json'];
        if (c && window.siteSettings && window.siteSettings.use) window.siteSettings.use(c);
    }
    window.addEventListener('load', function () {
        (window.vault ? window.vault.ready : Promise.resolve()).then(function () { setTimeout(function () { seedLab().catch(function (e) { console.warn('[dual] lab', e); }); }, 3000); });
    });

    document.addEventListener('click', function (e) {
        var b = e.target.closest && e.target.closest('#dual-sw [data-m]');
        if (!b) return;
        if (window.siteEdit && window.siteEdit.isOn()) return;   // 편집 모드: 글자 고치기만
        e.preventDefault();
        if (b.dataset.m === mode) return;
        set(b.dataset.m, true);
    });
    document.addEventListener('keydown', function (e) {
        var b = e.target.closest && e.target.closest('#dual-sw [data-m]');
        if (!b || (e.key !== 'Enter' && e.key !== ' ')) return;
        if (window.siteEdit && window.siteEdit.isOn()) return;
        e.preventDefault(); b.click();
    });
    document.addEventListener('DOMContentLoaded', draw);

    /* ---------------- B 디자인: 리퀴드글라스 (vendor/liquid-glass · B 에서만 불러옴) ---------------- */
    var LG_SRC = 'vendor/liquid-glass/liquid-glass.js?v=2', lgLoad = null, glassed = [];
    function lib() {
        if (window.LiquidGlass) return Promise.resolve(window.LiquidGlass);
        if (!lgLoad) lgLoad = new Promise(function (ok, no) { var s = document.createElement('script'); s.src = LG_SRC; s.onload = function () { ok(window.LiquidGlass); }; s.onerror = no; document.head.appendChild(s); });
        return lgLoad;
    }
    var glassT = 0;
    function glass() {
        clearTimeout(glassT); if (document.querySelector('#page-veil.on')) { glassT = setTimeout(glass, 250); return; }   // 로딩 막이 덮여 있는 동안엔 안 만듦 (토끼가 멈춤)
        var want = mode === 'b' ? Array.prototype.slice.call(document.querySelectorAll('#dropdown-menu .cate-item.on, #dual-sw')) : [];
        glassed = glassed.filter(function (el) {
            if (want.indexOf(el) >= 0 && el.isConnected) return true;
            if (window.LiquidGlass) window.LiquidGlass.unmount(el);
            return false;
        });
        if (!want.length) return;
        lib().then(function (LG) {
            if (!LG || !LG.ok || mode !== 'b') return;   // WebGL2 없으면 CSS 유리 그대로
            want.forEach(function (el) { if (el.isConnected && glassed.indexOf(el) < 0) { LG.mount(el, 'pill', { pull: false }); glassed.push(el); } });
        }).catch(function (e) { console.warn('[dual] glass', e); });
    }

    window.siteDual = { lg: lib, glass: glass, mode: function () { return mode; }, set: set, shows: shows, other: other, modeOf: modeOf, start: start, follow: follow, draw: draw, seed: seed };
})();
