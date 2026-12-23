/* ==========================================================================
   site-dual.js — 듀얼 모드: 사이드바 카테고리 목록 A ↔ B (밤 · 낮 스위치처럼)
   --------------------------------------------------------------------------
   · 버튼: 사이드바 CATEGORY 줄 오른쪽 알약 [A | B] (index.html #dual-sw)
     누르면 메뉴가 통째로 그 모드 것으로 바뀌고 그 모드 첫 화면이 열림 · 고른 모드는 기기마다 (localStorage dual_mode)
   · 이름: 편집 모드(연필)에서 버튼 글자를 바로 고침 → data/content.json dual.a · dual.b (모든 기기 같이 · site-edit.js)
   · 저장: data/site.json  dual: { b: [B 카테고리 hash …], start: 'B 처음 화면', seeded: 1 }
     A = B 목록에 없는 전부 (원래 카테고리 그대로) · 숨김 줄(카테고리 편집 · 휴지통 · 보기 설정)은 두 모드 같이
   · 카테고리 편집(#cats · bang 엔진): 지금 모드 것만 보임 (frame.html BANG_SITE.pages · other) · B 에서 새로 만든 카테고리 = B
   · 테마: 아직 두 모드 같음 → 나중에 <html data-mode="a|b"> 에 맞춰 CSS · site.json dual.theme 자리 (비워 둠)
   · B 처음 구성(한 번만 · 토큰 있는 기기에서 B 처음 열 때): English(글 카테고리) › 시계토끼 올인원 기본서(하위) · 책 본문 · MP3 는 아직 (나중에 맞춰 넣음)
   ========================================================================== */
(function () {
    var LS = 'dual_mode';
    var mode = 'a';
    try { if (localStorage.getItem(LS) === 'b') mode = 'b'; } catch (e) {}
    document.documentElement.setAttribute('data-mode', mode);

    function cfg() { return (window.siteSettings && window.siteSettings.cfg && window.siteSettings.cfg()) || {}; }
    function dual() { var d = cfg().dual; return d && typeof d === 'object' ? d : {}; }
    function bList() { return Array.isArray(dual().b) ? dual().b : []; }
    function modeOf(hash) { return bList().indexOf(String(hash || '').split('/')[0]) >= 0 ? 'b' : 'a'; }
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
        document.documentElement.setAttribute('data-mode', m);
        var list = document.getElementById('dropdown-menu');
        if (list && go) { list.classList.remove('dual-fade'); void list.offsetWidth; list.classList.add('dual-fade'); }
        if (window.renderMenu) window.renderMenu(); else { draw(); glass(); }
        if (!go) return;
        if (m === 'b' && !dual().seeded) seed();
        var h = start(m);
        if (h && window.loadPageByHash) window.loadPageByHash(h);
    }
    // 다른 모드 카테고리 화면이 열리면 (주소로 · 뒤로가기 · 링크) 메뉴도 그 모드로
    function follow(hash) {
        var c = hash && cats().find(function (x) { return x.hash === String(hash).split('/')[0]; });
        if (!c || c.hidden) return;
        if (modeOf(c.hash) !== mode) set(modeOf(c.hash), false);
    }

    /* ---------------- B 처음 구성 (한 번만) ---------------- */
    var seeding = false;
    function seed() {
        if (seeding || !window.ghdb || !window.ghdb.hasToken || !window.ghdb.hasToken()) return;
        seeding = true;
        var BID = 'english', CID = 'clock';
        var files = {}, j = {};
        j['data/posts.json'] = { fallback: { boards: [], posts: [] }, mutate: function (db) {
            db = db && typeof db === 'object' ? db : { boards: [], posts: [] };
            db.boards = db.boards || []; db.posts = db.posts || [];
            var b = db.boards.find(function (x) { return x.id === BID; });
            if (!b) { b = { id: BID, name: 'English', cats: {} }; db.boards.push(b); }
            b.cats = b.cats || {};
            if (!b.cats[CID]) b.cats[CID] = '시계토끼 올인원 기본서';
            return db;
        } };
        j['data/site.json'] = { fallback: {}, mutate: function (cur) {
            var out = Object.assign({}, cur && typeof cur === 'object' ? cur : {});
            var list = Array.isArray(out.categories) ? out.categories.slice() : [];
            if (!list.some(function (c) { return c.hash === BID; })) list.push({ hash: BID, active: true, board: true, name: 'English' });
            out.categories = list;
            var du = Object.assign({}, out.dual || {});
            du.b = Array.isArray(du.b) ? du.b.slice() : [];
            if (du.b.indexOf(BID) < 0) du.b.push(BID);
            du.seeded = 1;
            out.dual = du;
            out.version = out.version || 1;
            return out;
        } };
        window.ghdb.repo().commit('듀얼: B 카테고리 (English)', files, j).then(function (res) {
            var c = res && res['data/site.json'];
            if (c && window.siteSettings && window.siteSettings.use) window.siteSettings.use(c);
            if (mode === 'b' && window.loadPageByHash) window.loadPageByHash(start('b') || BID);
        }).catch(function (e) { console.warn('[dual] seed', e); }).then(function () { seeding = false; });
    }

    document.addEventListener('click', function (e) {
        var b = e.target.closest && e.target.closest('#dual-sw [data-m]');
        if (!b) return;
        if (window.siteEdit && window.siteEdit.isOn()) return;   // 편집 모드: 글자 고치기만
        e.preventDefault();
        if (b.dataset.m === mode) { if (window.loadPageByHash && start()) window.loadPageByHash(start()); return; }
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
    var LG_SRC = 'vendor/liquid-glass/liquid-glass.js?v=1', lgLoad = null, glassed = [];
    function lib() {
        if (window.LiquidGlass) return Promise.resolve(window.LiquidGlass);
        if (!lgLoad) lgLoad = new Promise(function (ok, no) { var s = document.createElement('script'); s.src = LG_SRC; s.onload = function () { ok(window.LiquidGlass); }; s.onerror = no; document.head.appendChild(s); });
        return lgLoad;
    }
    function glass() {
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

    window.siteDual = { glass: glass, mode: function () { return mode; }, set: set, shows: shows, other: other, modeOf: modeOf, start: start, follow: follow, draw: draw, seed: seed };
})();
