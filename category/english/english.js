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
        var c = GDrive.cfg();
        if (!c.client || !c.folder) {
            box.innerHTML = '<p class="en-empty">English 공부 기록은 구글 드라이브에 둬요. 처음 한 번 연결 정보를 넣어 주세요.</p>' +
                '<div class="en-f"><input id="en-gc" placeholder="OAuth 클라이언트 ID (….apps.googleusercontent.com)" value="' + esc(c.client || '') + '" autocomplete="off">' +
                '<input id="en-gf" placeholder="드라이브 English 폴더 주소" value="' + esc(c.folder || '') + '" autocomplete="off"></div>' +
                '<div class="en-row"><button type="button" class="en-btn" data-d="save">저장</button><span class="en-msg">' + esc(msg || '') + '</span></div>';
            return;
        }
        if (!GDrive.connected()) {
            box.innerHTML = '<p class="en-empty">이 기기에서 구글 드라이브를 아직 연결하지 않았어요.</p><div class="en-row"><button type="button" class="en-btn" data-d="connect">구글로 연결</button><button type="button" class="en-btn q" data-d="edit">설정 고치기</button><span class="en-msg">' + esc(msg || '') + '</span></div>';
            return;
        }
        box.innerHTML = '<p class="en-empty">English 폴더 읽는 중…</p>';
        GDrive.list(c.folder).then(function (fs) {
            if (!page.isConnected) return;
            box.innerHTML = '<p class="en-empty">연결됨 · English 폴더 안 ' + fs.length + '개</p><ul class="en-files">' + fs.slice(0, 12).map(function (f) { return '<li>' + (/folder$/.test(f.mimeType) ? '📁 ' : '') + esc(f.name) + '</li>'; }).join('') + '</ul>' +
                '<div class="en-row"><button type="button" class="en-btn q" data-d="off">이 기기 연결 끊기</button><button type="button" class="en-btn q" data-d="edit">설정 고치기</button></div>';
        }, function (e) { if (page.isConnected) { GDrive.forget(); drive(e.message); } });
    }
    page.addEventListener('click', function (e) {
        var b = e.target.closest('[data-d]'); if (!b || !window.GDrive) return;
        var a = b.dataset.d;
        if (a === 'save') {
            var cl = (page.querySelector('#en-gc').value || '').trim(), fo = GDrive.folderId(page.querySelector('#en-gf').value);
            if (!/\.apps\.googleusercontent\.com$/.test(cl)) return drive('클라이언트 ID 모양이 아니에요');
            if (!fo) return drive('폴더 주소를 넣어 주세요');
            b.disabled = true; GDrive.save({ client: cl, folder: fo }).then(function () { drive('저장했어요'); }, function (er) { drive(er.message); });
        }
        if (a === 'connect') GDrive.connect(true).then(function () { drive(); }, function (er) { drive(er.message); });
        if (a === 'off') { GDrive.forget(); drive('이 기기 연결을 끊었어요'); }
        if (a === 'edit') { var cur = GDrive.cfg(); GDrive.save({ client: '', folder: '' }).then(function () { drive(); }, function (er) { drive(er.message); }); }
    });
    if (page.querySelector('#en-drive')) drive();

    var saved = ''; try { saved = localStorage.getItem(TAB_KEY) || ''; } catch (e) {}
    if (page.querySelector('.en-tab')) tab(saved || 'words'); else glass();
})();
