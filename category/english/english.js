/* English (B) 화면 공통: 리퀴드글라스 붙이기 · 시계토끼 세부 칸(주소로) · 안쪽 링크 (english/index.html · book.html) */
(function () {
    var page = document.getElementById('en-page'); if (!page) return;
    function glass() { if (window.siteDual && window.siteDual.lg) window.siteDual.lg().then(function (LG) { if (LG && LG.ok && page.isConnected) LG.scan(page); }).catch(function () {}); }
    // 시계토끼 (book.html): 주소로 칸 고름 · #clockbook = 세 갈래 링크 · #cb-words · #cb-pocket · #cb-main = 그 칸 하나
    var NAMES = { 'cb-words': '영어단어', 'cb-pocket': '포켓북', 'cb-main': '메인 책', 'cb-learn': '학습', 'cb-log': '학습 기록' };
    function part() {
        var parts = page.querySelectorAll('[data-part]'); if (!parts.length) return false;
        var h = location.hash.replace('#', '').split('/')[0]; if (!NAMES[h]) h = 'clockbook';
        parts.forEach(function (p) {
            if (p.dataset.part === h) p.hidden = false; else p.remove();   // 안 쓰는 칸은 뺌 (공부 툴바가 지금 칸 [data-study] 에 붙게)
        });
        if (NAMES[h]) {   // 책 화면: 머리말 없이 화면 가득 (book-ui.js 가 그리고 툴바도 붙임)
            var hd = page.querySelector('.en-head'); if (hd) hd.remove();
            page.classList.add('bk'); if (h !== 'cb-words') page.classList.add({ 'cb-main': 'bk-main', 'cb-learn': 'bk-learn', 'cb-log': 'bk-learn' }[h] || 'bk-pocket'); window.EnUI.open(page.querySelector('[data-study]'), h); return true;
        }
        var t = page.querySelector('#en-book-title'); if (t) t.textContent = '시계토끼 올인원 기본서';
        return true;
    }
    page.addEventListener('click', function (e) {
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

    part(); glass();
    if (window.StudyTool && !page.classList.contains('bk')) StudyTool.mount(page);   // B 공부 툴바 (형광펜 · 북마크 · 모르는 단어)
})();
