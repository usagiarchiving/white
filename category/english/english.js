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
    // 구글 드라이브 카드 (English 화면): 설정 → 연결 → English 폴더 안 목록 (진도 · 책은 여기서 읽고 씀 · gdrive.js)
    var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
    function drive(msg) {
        var box = page.querySelector('#en-drive .en-drive-body'); if (!box || !window.GDrive) return;
        if (!GDrive.connected()) {
            box.innerHTML = '<p class="en-empty">English 기록은 구글 드라이브에 둬요. 이 기기에서 한 번 연결해 주세요.</p><div class="en-row"><button type="button" class="en-btn" data-d="connect">구글로 연결</button><span class="en-msg">' + esc(msg || '') + '</span></div>';
            return;
        }
        box.innerHTML = '<p class="en-empty">English 폴더 읽는 중…</p>';
        GDrive.folder().then(function (fo) { return GDrive.list(fo); }).then(function (fs) {
            if (!page.isConnected) return;
            box.innerHTML = '<p class="en-empty">연결됨 · English 폴더 안 ' + fs.length + '개</p><ul class="en-files">' + fs.slice(0, 12).map(function (f) { return '<li>' + (/folder$/.test(f.mimeType) ? '📁 ' : '') + esc(f.name) + '</li>'; }).join('') + '</ul>' +
                '<div class="en-row"><button type="button" class="en-btn q" data-d="off">이 기기 연결 끊기</button></div>';
        }, function (e) { if (page.isConnected) { if (e.status === 401 || e.status === 403) GDrive.forget(); drive(e.message); } });
    }
    page.addEventListener('click', function (e) {
        var b = e.target.closest('[data-d]'); if (!b || !window.GDrive) return;
        var a = b.dataset.d;
        if (a === 'connect') GDrive.connect(true).then(function () { drive(); if (window.StudyTool) StudyTool.sync(); }, function (er) { drive(er.message); });
        if (a === 'off') { GDrive.forget(); drive('이 기기 연결을 끊었어요'); }
    });
    if (page.querySelector('#en-drive')) drive();

    window.__enTab = tab;   // 공부 툴바가 북마크 · 형광펜 자리로 갈 때 그 탭을 엶
    if (window.StudyTool) StudyTool.mount(page);   // B 공부 툴바 (형광펜 · 북마크 · 모르는 단어)

    var saved = ''; try { saved = localStorage.getItem(TAB_KEY) || ''; } catch (e) {}
    if (page.querySelector('.en-tab')) tab(saved || 'words'); else glass();
})();
