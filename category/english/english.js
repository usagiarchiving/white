/* English (B) 화면 공통: 리퀴드글라스 붙이기 · 탭 · 안쪽 링크 (english/index.html · book.html) */
(function () {
    var page = document.getElementById('en-page'); if (!page) return;
    var TAB_KEY = 'en_book_tab';
    function glass() { if (window.siteDual && window.siteDual.lg) window.siteDual.lg().then(function (LG) { if (LG && LG.ok && page.isConnected) LG.scan(page); }).catch(function () {}); }
    // 탭: 고른 탭만 보이고 그 칸에 유리 (보이지 않는 칸엔 안 붙임)
    function tab(id) {
        var tabs = page.querySelectorAll('.en-tab'); if (!tabs.length) return;
        if (!page.querySelector('.en-tab[data-tab="' + id + '"]')) id = tabs[0].dataset.tab;
        tabs.forEach(function (t) { t.setAttribute('aria-selected', t.dataset.tab === id ? 'true' : 'false'); });
        page.querySelectorAll('.en-panel').forEach(function (p) {
            var on = p.dataset.panel === id; p.hidden = !on;
            if (on) p.setAttribute('data-lg', 'card');
            else if (p.hasAttribute('data-lg')) { if (window.LiquidGlass) window.LiquidGlass.unmount(p); p.removeAttribute('data-lg'); }
        });
        try { localStorage.setItem(TAB_KEY, id); } catch (e) {}
        glass();
    }
    page.addEventListener('click', function (e) {
        var t = e.target.closest('.en-tab'); if (t) { tab(t.dataset.tab); return; }
        var g = e.target.closest('[data-go]'); if (g && window.loadPageByHash) { e.preventDefault(); window.loadPageByHash(g.dataset.go); }
    });
    var saved = ''; try { saved = localStorage.getItem(TAB_KEY) || ''; } catch (e) {}
    if (page.querySelector('.en-tab')) tab(saved || 'words'); else glass();
})();
