/* X 카테고리 (#x) — 여기서 쓴 글을 '올리기'를 누를 때만 내 X 계정에 (AI 안 씀)
 *   기록: data/x.json (잠금) { posts: [{ id, text, imgs, at, status: draft|sending|posted|error, ids, posted_at, err }], account, client_id }
 *   사진: data/images/x/ (잠금) · 올리기: .github/workflows/x.yml (x.py) — 토큰에 Actions 읽기·쓰기 권한 필요
 *   길면 X 무료 글자 수(280, 한글 2)에 맞춰 문단 → 줄 → 문장 → 단어 순으로 자연스럽게 나눠 타래로 (x.py split_text 와 같은 규칙)
 *   X 연결: 'X 연결' → X 로그인 → 사이트 첫 주소로 돌아옴 → script.js(xReturn)가 코드를 바로 Actions(auth)에 넘김 → 여기서 끝날 때까지 기다림
 */
(function () {
    'use strict';
var __kstAt = function (t) { var d = new Date(t == null ? Date.now() : t); return isNaN(d) ? '' : new Date(d.getTime() + 324e5).toISOString().slice(0, 23) + '+09:00'; };   // 저장 시각은 한국 시간 (세계 표준시 'Z' 쓰지 않음)
    var PATH = 'data/x.json', IMG = 'data/images/x/', WF = '/actions/workflows/x.yml', LIMIT = 280, CACHE = 'x_cache';
    var SCOPE = 'tweet.read tweet.write users.read media.write offline.access';
    var app = document.getElementById('x-app');
    if (!app || !window.ghdb) return;
    var repo = window.ghdb.repo();
    var $ = function (id) { return document.getElementById(id); };
    var ta = $('x-ta'), tl = $('x-tl'), acc = $('x-acc'), split = $('x-split'), thumbs = $('x-thumbs'), saveBtn = $('x-save'), count = $('x-count');

    var data = null, loadErr = null, editing = null, picks = [], opened = {}, waiting = {}, connecting = '';

    /* ---------- 글 나누기 (x.py 와 같은 규칙) ---------- */
    function toks(s) { return String(s || '').match(/https?:\/\/\S+|[\s\S]/gu) || []; }
    function w(t) {
        if (t.length > 1 && /^https?:\/\//.test(t)) return 23;
        var c = t.codePointAt(0);
        return (c <= 4351 || (c >= 8192 && c <= 8205) || (c >= 8208 && c <= 8223) || (c >= 8242 && c <= 8247)) ? 1 : 2;
    }
    function weight(s) { return toks(s).reduce(function (a, t) { return a + w(t); }, 0); }
    function sp(t) { return /^\s$/.test(t); }
    function splitText(text) {
        var t = toks(String(text || '').trim()), parts = [];
        while (t.length) {
            var ws = t.map(w), total = ws.reduce(function (a, b) { return a + b; }, 0);
            if (total <= LIMIT) { parts.push(t.join('').trim()); break; }
            var pre = [0], m = 0;
            for (var k = 0; k < ws.length; k++) { if (pre[pre.length - 1] + ws[k] > LIMIT) break; pre.push(pre[pre.length - 1] + ws[k]); m++; }
            var top = m < t.length && sp(t[m]) ? m + 1 : m;
            if (top > m) pre.push(pre[pre.length - 1]);
            var END = '.!?。…~';
            var rules = [
                [function (i) { return i >= 2 && t[i - 1] === '\n' && t[i - 2] === '\n'; }, 0.5],
                [function (i) { return t[i - 1] === '\n'; }, 0.6],
                [function (i) { return i >= 2 && sp(t[i - 1]) && END.indexOf(t[i - 2]) > -1; }, 0.6],
                [function (i) { return sp(t[i - 1]); }, 0.3]
            ];
            var cut = 0;
            for (var r = 0; r < rules.length && !cut; r++) {
                for (var i = top; i > 0; i--) {
                    if (pre[i] < LIMIT * rules[r][1]) break;
                    if (rules[r][0](i)) { cut = i; break; }
                }
            }
            cut = cut || Math.max(m, 1);
            var part = t.slice(0, cut).join('').trim();
            if (part) parts.push(part);
            t = t.slice(cut);
            while (t.length && sp(t[0])) t.shift();
        }
        return parts.filter(Boolean);
    }

    /* ---------- 작은 도구 ---------- */
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
    function linkify(s) { return esc(s).replace(/https?:\/\/[^\s<]+/g, function (u) { return '<a href="' + u + '" target="_blank" rel="noopener">' + u + '</a>'; }); }
    var toastEl = null, toastT = 0;
    function toast(msg) {
        if (!toastEl) { toastEl = document.createElement('div'); toastEl.className = 'x-toast'; toastEl.setAttribute('role', 'status'); document.body.appendChild(toastEl); }
        toastEl.textContent = msg; toastEl.classList.add('on');
        clearTimeout(toastT); toastT = setTimeout(function () { toastEl.classList.remove('on'); }, 2600);
    }
    function when(iso) {
        if (!iso) return '';
        var d = new Date(iso), s = (Date.now() - d.getTime()) / 1000;
        if (s < 60) return '방금';
        if (s < 3600) return Math.floor(s / 60) + '분 전';
        if (s < 86400) return Math.floor(s / 3600) + '시간 전';
        var y = d.getFullYear() !== new Date().getFullYear() ? d.getFullYear() + '년 ' : '';
        return y + (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    }
    function norm(d) { d = d && typeof d === 'object' ? d : {}; if (!Array.isArray(d.posts)) d.posts = []; return d; }
    function needToken() { toast('저장하려면 사이드바 자물쇠에 GitHub 토큰을 넣어 주세요'); }
    var I = {
        send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M6 11l6-6 6 6"/></svg>',
        open: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 5h5v5M19 5l-8 8M17 14v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h4"/></svg>',
        edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>',
        del: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 7h14M10 11v6M14 11v6M6 7l1 12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-12M9 7V4h6v3"/></svg>',
        x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
        copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5"/></svg>',
        ok: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>'
    };
    // API 로 바로 올리기 (x.yml 봇 · 크레딧 씀)는 꺼 두는 게 기본: 머리 오른쪽 'API' 로 켜면 연결 · 올리기 · 사용량이 나옴
    var api = false;
    try { api = localStorage.getItem('x_api') === '1'; } catch (e) {}

    /* ---------- 복사 (X 앱에 붙여 넣기) ---------- */
    var copied = {};   // { 글id: { 조각번호: 1, img0: 1 } } — 이 기기에만
    try { copied = JSON.parse(localStorage.getItem('x_copied') || '{}') || {}; } catch (e) {}
    function markCopied(id, k) { (copied[id] = copied[id] || {})[k] = 1; try { localStorage.setItem('x_copied', JSON.stringify(copied)); } catch (e) {} }
    function copyText(t) {
        if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(t);
        return new Promise(function (ok, no) {
            var el = document.createElement('textarea'); el.value = t; el.setAttribute('readonly', ''); el.style.cssText = 'position:fixed;opacity:0;top:0';
            document.body.appendChild(el); el.select(); el.setSelectionRange(0, t.length);
            var r = false; try { r = document.execCommand('copy'); } catch (e) {}
            el.remove(); r ? ok() : no(new Error('copy'));
        });
    }
    // 사진은 png 로 (아이폰 · 크롬이 클립보드에 받는 형식) — 누른 순간 바로 write 해야 해서 Promise 를 넘김
    function pngOf(path) {
        return openImg(path).then(function (u) {
            return new Promise(function (ok, no) {
                var im = new Image(); im.crossOrigin = 'anonymous';
                im.onload = function () { var c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; c.getContext('2d').drawImage(im, 0, 0); c.toBlob(function (b) { b ? ok(b) : no(new Error('png')); }, 'image/png'); };
                im.onerror = function () { no(new Error('img')); };
                im.src = u;
            });
        });
    }
    function copyImg(path) {
        if (!navigator.clipboard || !navigator.clipboard.write || !window.ClipboardItem) return Promise.reject(new Error('noimg'));
        return navigator.clipboard.write([new ClipboardItem({ 'image/png': pngOf(path) })]);
    }
    function doCopy(id, k, btn) {
        var p = find(id); if (!p) return;
        var job, img = /^img/.test(k);
        if (img) job = copyImg(p.imgs[+k.slice(3)]);
        else if (k === 'all') job = copyText(String(p.text || '').trim());
        else job = copyText(splitText(p.text)[+k] || '');
        job.then(function () {
            if (k === 'all') splitText(p.text).forEach(function (_, i) { markCopied(id, i); }); else markCopied(id, k);
            toast(img ? '사진 복사했어요 · X에서 붙여 넣기' : '복사했어요');
            if (btn) { btn.classList.add('ok'); btn.innerHTML = I.ok + (btn.querySelector('.gl-word') ? '<span class="gl-word">복사함</span>' : ''); }
            setTimeout(draw, 900);
        }, function (e) { console.error(e); toast(img ? '이 브라우저는 사진 복사가 안 돼요 · 사진을 꾹 눌러 저장해 주세요' : '복사하지 못했어요'); });
    }

    /* ---------- 꾹 눌러 여러 개 선택 → 글만 한 번에 복사 ---------- */
    var sel = null;   // null = 선택 안 하는 중 · {} = 고른 글 id
    function selDraw() {
        var bar = $('x-selbar'); bar.hidden = !sel;
        app.classList.toggle('selecting', !!sel);
        if (!sel) return;
        $('x-seln').textContent = Object.keys(sel).length + '개 선택';
        tl.querySelectorAll('.x-post').forEach(function (el) { el.classList.toggle('picked', !!sel[el.getAttribute('data-id')]); });
    }
    function selToggle(id) { if (sel[id]) delete sel[id]; else sel[id] = 1; selDraw(); }
    function selCopy() {
        var ids = Object.keys(sel); if (!ids.length) return toast('글을 눌러 골라 주세요');
        var list = data.posts.filter(function (p) { return sel[p.id]; }).sort(function (a, b) { return String(a.at).localeCompare(String(b.at)); });   // 쓴 순서대로
        copyText(list.map(function (p) { return String(p.text || '').trim(); }).filter(Boolean).join('\n\n')).then(function () {
            list.forEach(function (p) { splitText(p.text).forEach(function (_, i) { markCopied(p.id, i); }); });
            toast(list.length + '개 글 복사했어요'); sel = null; selDraw(); draw();
        }, function () { toast('복사하지 못했어요'); });
    }
    (function longPress() {
        var t = 0, sx = 0, sy = 0, fired = false;
        tl.addEventListener('pointerdown', function (e) {
            var post = e.target.closest('.x-post'); if (!post || e.target.closest('button, a, input')) return;
            fired = false; sx = e.clientX; sy = e.clientY;
            clearTimeout(t);
            t = setTimeout(function () {
                fired = true;
                if (!sel) sel = {};
                sel[post.getAttribute('data-id')] = 1;
                if (navigator.vibrate) try { navigator.vibrate(12); } catch (er) {}
                selDraw();
            }, 450);
        });
        tl.addEventListener('pointermove', function (e) { if (Math.abs(e.clientX - sx) > 8 || Math.abs(e.clientY - sy) > 8) clearTimeout(t); });
        ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (n) { tl.addEventListener(n, function () { clearTimeout(t); }); });
        tl.addEventListener('contextmenu', function (e) { if (e.target.closest('.x-post') && !e.target.closest('img')) e.preventDefault(); });
        tl.addEventListener('click', function (e) {
            if (fired) { fired = false; e.preventDefault(); e.stopPropagation(); return; }
            if (!sel || e.target.closest('button, a')) return;
            var post = e.target.closest('.x-post'); if (post) { e.preventDefault(); selToggle(post.getAttribute('data-id')); }
        }, true);
    })();

    /* ---------- 사진 ---------- */
    function openImg(p) {
        if (opened[p]) return Promise.resolve(opened[p]);
        if (window.vault && window.vault.pageUrl && window.vault.unlocked()) return window.vault.pageUrl(p).then(function (u) { return (opened[p] = u); });
        return fetch(repo.url ? repo.url(p) : p, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(function (buf) {
            var b = new Uint8Array(buf), v = window.vault;
            return v ? v.open(b) : b;
        }).then(function (out) { return (opened[p] = URL.createObjectURL(new Blob([out], { type: 'image/jpeg' }))); });
    }
    function shrink(file, max) {
        return new Promise(function (ok, no) {
            var im = new Image(), u = URL.createObjectURL(file);
            im.onload = function () {
                var s = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
                c.width = Math.round(im.naturalWidth * s); c.height = Math.round(im.naturalHeight * s);
                var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
                URL.revokeObjectURL(u);
                c.toBlob(function (b) { b ? ok(b) : no(new Error('사진')); }, 'image/jpeg', 0.88);
            };
            im.onerror = function () { URL.revokeObjectURL(u); no(new Error('사진을 못 읽었어요')); };
            im.src = u;
        });
    }
    function drawThumbs() {
        thumbs.innerHTML = picks.map(function (p, i) {
            return '<div class="x-thumb"><img src="' + p.url + '" alt=""><button type="button" data-act="unpick" data-i="' + i + '" aria-label="사진 빼기">' + I.x + '</button></div>';
        }).join('');
        $('x-pick').disabled = picks.length >= 4 || !!editing;
        drawCount();
    }

    /* ---------- 글쓰기 칸 ---------- */
    function grow() { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight + 2, window.innerHeight * 0.6) + 'px'; }
    function drawCount() {
        var text = ta.value, parts = splitText(text), last = parts.length ? weight(parts[parts.length - 1]) : 0;
        var r = 9, c = 2 * Math.PI * r, f = Math.min(1, last / LIMIT);
        count.innerHTML = (parts.length > 1 ? '<span>' + parts.length + '개로 나눠 올라가요</span>' : (last ? '<span>' + (LIMIT - last) + '</span>' : '')) +
            '<svg class="x-ring' + (f > 0.9 ? ' near' : '') + '" viewBox="0 0 22 22" aria-hidden="true"><circle class="bg" cx="11" cy="11" r="' + r + '"/><circle class="fg" cx="11" cy="11" r="' + r + '" stroke-dasharray="' + c + '" stroke-dashoffset="' + (c * (1 - f)) + '"/></svg>';
        saveBtn.disabled = !text.trim() && !picks.length;
        saveBtn.textContent = editing ? '고치기' : '남기기';
        if (parts.length > 1) {
            split.hidden = false;
            split.innerHTML = '<p class="x-split-h">이렇게 나눠서 타래로 올라가요</p><ol>' + parts.map(function (p, i) { return '<li data-n="' + (i + 1) + '">' + esc(p) + '</li>'; }).join('') + '</ol>';
        } else { split.hidden = true; split.innerHTML = ''; }
    }
    ta.addEventListener('input', function () { grow(); drawCount(); try { if (!editing) localStorage.setItem('x_draft', ta.value); } catch (e) {} });
    $('x-pick').addEventListener('click', function () { $('x-file').click(); });
    $('x-file').addEventListener('change', function (e) {
        Array.prototype.slice.call(e.target.files || [], 0, 4 - picks.length).forEach(function (f) { picks.push({ file: f, url: URL.createObjectURL(f) }); });
        e.target.value = '';
        drawThumbs();
    });

    /* ---------- 불러오기 · 저장 ---------- */
    function load() {
        try { var c = JSON.parse(localStorage.getItem(CACHE) || 'null'); if (c && !data) { data = norm(c); draw(); } } catch (e) {}
        return repo.readJSON(PATH, {}).then(function (d) {
            data = norm(d); loadErr = null;
            try { localStorage.setItem(CACHE, JSON.stringify(data)); } catch (e) {}
            draw();
            data.posts.forEach(function (p) { if (p.status === 'sending' && !waiting[p.id]) watch(p.id); });
        }, function (e) { console.error(e); if (!data) { loadErr = e; draw(); } });
    }
    function save(msg, mutate, files) {
        if (!window.ghdb.hasToken()) { needToken(); return Promise.reject(new Error('token')); }
        mutate(data); draw();
        var json = {};
        json[PATH] = { fallback: {}, mutate: function (cur) { cur = norm(cur); mutate(cur); cur.updated_at = __kstAt(); return cur; } };
        return repo.commit(msg, files || {}, json).then(function (res) {
            if (res && res[PATH]) { data = norm(res[PATH]); try { localStorage.setItem(CACHE, JSON.stringify(data)); } catch (e) {} draw(); }
        }, function (e) { console.error(e); toast('저장하지 못했어요'); load(); throw e; });
    }
    function find(id) { return data && data.posts.filter(function (p) { return p.id === id; })[0]; }

    $('x-compose').addEventListener('submit', async function (e) {
        e.preventDefault();
        var text = ta.value.replace(/\s+$/, '');
        if (!text.trim() && !picks.length) return;
        if (!window.ghdb.hasToken()) return needToken();
        saveBtn.disabled = true;
        try {
            if (editing) {
                var id = editing;
                await save('X: 글 고침', function (d) { d.posts.forEach(function (p) { if (p.id === id) { p.text = text; p.edited = __kstAt(); } }); });
                endEdit();
            } else {
                var files = {}, imgs = [];
                for (var i = 0; i < picks.length; i++) {
                    var blob = await shrink(picks[i].file, 2048);
                    var path = IMG + __kstAt().slice(0, 10).replace(/-/g, '') + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) + '.jpg';
                    files[path] = await repo.putBlob(new Uint8Array(await blob.arrayBuffer()));
                    opened[path] = picks[i].url;
                    imgs.push(path);
                }
                var post = { id: 'x' + Date.now().toString(36), text: text, at: __kstAt(), status: 'draft' };
                if (imgs.length) post.imgs = imgs;
                ta.value = ''; picks = []; drawThumbs(); grow();
                try { localStorage.removeItem('x_draft'); } catch (er) {}
                await save('X: 글 남김', function (d) { if (!d.posts.some(function (p) { return p.id === post.id; })) d.posts.unshift(JSON.parse(JSON.stringify(post))); }, files);
                toast('남겼어요 · 복사해서 X에 붙여 넣으면 돼요');
            }
        } catch (er) { console.error(er); } finally { drawCount(); }
    });
    function startEdit(id) {
        var p = find(id); if (!p) return;
        editing = id; ta.value = p.text || ''; picks = [];
        $('x-editing').hidden = false; drawThumbs(); grow(); ta.focus();
        app.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    function endEdit() {
        editing = null; $('x-editing').hidden = true;
        try { ta.value = localStorage.getItem('x_draft') || ''; } catch (e) { ta.value = ''; }
        drawThumbs(); grow();
    }

    /* ---------- Actions 실행하고 끝날 때까지 ---------- */
    async function runWF(inputs, since) {
        since = since || Date.now() - 5000;
        if (inputs) await repo.api(WF + '/dispatches', { method: 'POST', body: { ref: 'main', inputs: inputs } });
        for (var i = 0; i < 100; i++) {          // 4초마다 (6분 남짓)
            await new Promise(function (r) { setTimeout(r, 4000); });
            if (!app.isConnected) return 'gone';
            var run = null;
            try { var j = await repo.api(WF + '/runs?event=workflow_dispatch&per_page=5'); run = (j.workflow_runs || []).filter(function (x) { return new Date(x.created_at).getTime() >= since; }).pop(); } catch (e) {}
            if (run && run.status === 'completed') return run.conclusion;
        }
        return 'timeout';
    }
    async function send(id) {
        if (!window.ghdb.hasToken()) return needToken();
        if (!data.account || !data.account.username) return toast('먼저 위에서 X를 연결해 주세요');
        var p = find(id); if (!p) return;
        var n = splitText(p.text).length;
        if (n > 1 && !confirm(n + '개로 나눠 타래로 올라가요. 올릴까요?')) return;
        try {
            await save('X: 올리기', function (d) { d.posts.forEach(function (q) { if (q.id === id) { q.status = 'sending'; delete q.err; } }); });
        } catch (e) { return; }
        watch(id, true);
    }
    async function watch(id, dispatch) {
        waiting[id] = 1;
        try {
            var res = await runWF(dispatch ? { task: 'post' } : null, dispatch ? null : Date.now() - 10 * 60000);
            if (res === 'gone') return;
            await load();
            var p = find(id);
            if (p && p.status === 'posted') toast('X에 올렸어요');
            else if (p && p.status === 'error') toast('올리지 못했어요 · 글 아래 이유를 봐 주세요');
            else if (res !== 'success' && res !== 'timeout') toast('올리기가 멈췄어요 · GitHub → Actions → x 기록 확인');
        } catch (e) {
            console.error(e);
            toast(e.status === 403 || e.status === 404 ? '토큰에 Actions 읽기·쓰기 권한을 켜 주세요' : '올리기를 부르지 못했어요');
            if (dispatch) save('X: 올리기 취소', function (d) { d.posts.forEach(function (q) { if (q.id === id && q.status === 'sending') q.status = 'draft'; }); }).catch(function () {});
        } finally { delete waiting[id]; draw(); }
    }
    function remove(id) {
        var p = find(id); if (!p) return;
        var msg = api && p.status === 'posted' ? '사이트에서만 지워요. X에 올라간 글은 그대로 있어요. 지울까요?' : '이 글을 지울까요?';
        if (!confirm(msg)) return;
        var files = {};
        (p.imgs || []).forEach(function (x) { files[x] = null; });
        save('X: 글 지움', function (d) { d.posts = d.posts.filter(function (q) { return q.id !== id; }); }, files).catch(function () {});
    }

    /* ---------- X 연결 (OAuth 2.0 PKCE) ---------- */
    function b64url(bytes) { return btoa(String.fromCharCode.apply(null, bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
    function home() {   // X 앱 설정의 콜백 주소 = 사이트 첫 주소
        var m = /^([a-z0-9-]+)\.github\.io$/i.test(location.hostname);
        return location.origin + (m && window.ghdb.repoName !== location.hostname ? '/' + window.ghdb.repoName + '/' : location.pathname.replace(/[^/]*$/, ''));
    }
    async function connect() {
        if (!window.ghdb.hasToken()) return needToken();
        try {
            // 매번 Secret 의 Client ID 를 새로 받아 옴 (Secret 을 고쳤으면 바로 반영)
            connecting = 'X 연결하는 중… (30초쯤)'; draw();
            var old = data.client_id;
            await runWF({ task: 'hello' });
            await load();
            if (!data.client_id || (data.auth_err && /X_CLIENT_ID/.test(data.auth_err) && data.client_id === old)) { connecting = ''; draw(); return toast(data.auth_err || 'X_CLIENT_ID Secret 을 넣어 주세요'); }
            connecting = ''; draw();
            toast(data.account && data.account.username && !data.auth_err ? '@' + data.account.username + ' 연결됐어요' : (data.auth_err || '연결하지 못했어요'));
        } catch (e) { console.error(e); connecting = ''; draw(); toast('연결을 시작하지 못했어요'); }
    }
    // X 에서 돌아온 직후 (script.js 가 이미 Actions 에 넘김): 끝날 때까지 기다렸다가 결과
    async function finishConnect() {
        var r = null;
        for (var i = 0; i < 20; i++) {            // script.js 가 아직 보내는 중이면 잠깐
            try { r = JSON.parse(localStorage.getItem('x_oauth_res') || 'null'); } catch (e) { r = null; }
            if (!r || !r.pending) break;
            if (!i) { connecting = 'X 연결하는 중…'; draw(); }
            await new Promise(function (ok) { setTimeout(ok, 700); });
        }
        if (!r || r.pending || Date.now() - r.at > 3 * 60000) { if (connecting) { connecting = ''; draw(); } return; }
        localStorage.removeItem('x_oauth_res');
        if (r.err) { toast(r.err); return; }
        connecting = 'X 연결하는 중…'; draw();
        var res = await runWF(null, r.at - 5000);
        connecting = '';
        await load();
        toast(data.account && data.account.username && !data.auth_err ? '@' + data.account.username + ' 연결됐어요' : (data.auth_err || '연결하지 못했어요 · 다시 눌러 주세요'));
        if (res === 'gone') return;
    }

    /* ---------- 그리기 ---------- */
    function drawAcc() {
        var tabs = $('x-tabs'); if (tabs) tabs.hidden = !api;
        var tg = $('x-api'); if (tg) { tg.textContent = api ? 'API 켬' : 'API'; tg.classList.toggle('on', api); }
        acc.hidden = !api;
        if (!api) { acc.innerHTML = ''; return; }
        var a = data && data.account, on = a && a.username && !(data.auth_err && data.auth_at > a.at);
        var h = '<span class="x-dot' + (on ? ' on' : '') + '"></span>';
        if (connecting) h += '<span>' + esc(connecting) + '</span>';
        else if (on) h += '<b>@' + esc(a.username) + '</b><span>연결됨 · 타임라인 안 보고 올리기만</span>' +
            '<span class="gl-group"><span class="gl-body"><button type="button" class="gl-item reveal icon-first" data-act="connect" aria-label="다시 연결">' + I.edit + '<span class="gl-word">다시 연결</span></button></span></span>';
        else h += '<span>연결 안 됨</span><span class="gl-group"><span class="gl-body ink"><button type="button" class="gl-item" data-act="connect">X 연결</button></span></span>';
        if (data && data.auth_err && !connecting && !on) h += '<span class="x-err">' + esc(data.auth_err) + '</span>';
        acc.innerHTML = h;
    }
    function chip(p) {
        if (p.status === 'sending') return '<span class="x-chip sending"><i class="x-spin"></i>올리는 중</span>';
        if (p.status === 'posted') return '<span class="x-chip posted">올림 · ' + esc(when(p.posted_at)) + '</span>';
        if (p.status === 'error') return '<span class="x-chip error">못 올림</span>';
        return '<span class="x-chip">안 올림</span>';
    }
    function postHTML(p) {
        var parts = splitText(p.text), done = (p.ids || []).length, imgs = (p.imgs || []).slice(0, 4), cp = copied[p.id] || {};
        var multi = parts.length > 1, allCopied = parts.length && parts.every(function (_, i) { return cp[i]; });
        var body = '<div class="x-body' + (multi ? ' thread' : '') + '">' + parts.map(function (t, i) {
            return '<div class="x-part' + (i < done || cp[i] ? ' done' : '') + '"><div class="x-ptext">' + linkify(t) + '</div>' +
                (multi ? '<button type="button" class="x-cbtn' + (cp[i] ? ' ok' : '') + '" data-act="copy" data-id="' + p.id + '" data-k="' + i + '" aria-label="' + (i + 1) + '번째 복사">' + (cp[i] ? I.ok : I.copy) + '</button>' : '') + '</div>';
        }).join('') + '</div>';
        var pics = imgs.length ? '<div class="x-imgs n' + imgs.length + '">' + imgs.map(function (x, i) {
            return '<div><img alt="" data-img="' + esc(x) + '"' + (opened[x] ? ' src="' + opened[x] + '"' : '') + '>' +
                '<button type="button" class="x-cbtn on-img' + (cp['img' + i] ? ' ok' : '') + '" data-act="copy" data-id="' + p.id + '" data-k="img' + i + '" aria-label="사진 ' + (i + 1) + ' 복사">' + (cp['img' + i] ? I.ok : I.copy) + '</button></div>';
        }).join('') + '</div>' : '';
        var acts = '';
        if (!multi && parts.length) acts += '<button type="button" class="x-act main' + (cp[0] ? ' ok' : '') + '" data-act="copy" data-id="' + p.id + '" data-k="0">' + (cp[0] ? I.ok : I.copy) + '<span class="gl-word">' + (cp[0] ? '복사함' : '복사') + '</span></button>';
        if (api && p.status === 'posted' && done && data.account) acts += '<a class="x-act" href="https://x.com/' + encodeURIComponent(data.account.username || 'i') + '/status/' + p.ids[0] + '" target="_blank" rel="noopener" aria-label="X에서 보기">' + I.open + '</a>';
        else if (api) {
            var busy = p.status === 'sending' && !!waiting[p.id];
            acts += '<button type="button" class="x-act" data-act="send" data-id="' + p.id + '"' + (busy ? ' disabled' : '') + '>' + I.send + '<span class="gl-word">' + (p.status === 'error' ? (done ? '이어서' : '다시 올리기') : '올리기') + '</span></button>';
        }
        if (!done) acts += '<button type="button" class="x-act" data-act="edit" data-id="' + p.id + '" aria-label="고치기">' + I.edit + '</button>';
        acts += '<button type="button" class="x-act danger" data-act="del" data-id="' + p.id + '" aria-label="지우기">' + I.del + '</button>';
        return '<article class="x-post" data-id="' + p.id + '"><i class="x-check" aria-hidden="true">' + I.ok + '</i><div class="x-meta"><time datetime="' + esc(p.at) + '">' + esc(when(p.at)) + '</time>' +
            (multi ? '<span>타래 ' + parts.length + '</span>' : '') + (allCopied ? '<span class="x-chip posted">복사함</span>' : '') +
            (api && p.status && p.status !== 'draft' ? chip(p) : '') + (api && p.use ? '<span>' + esc(useText(p.use)) + '</span>' : '') + '</div>' + body + pics +
            (api && p.status === 'error' && p.err ? '<p class="x-errmsg">' + esc(p.err) + '</p>' : '') +
            '<div class="x-acts">' + acts + '</div></article>';
    }
    /* ---------- 사용량: 봇이 X 에 보낸 요청 수 × 콘솔 Billing 의 단가 (X 는 금액을 바로 알려 주는 API 가 없음) ---------- */
    var KINDS = [['post', '글 올리기 (타래 조각마다)'], ['media', '사진 올리기'], ['read', '읽기 (계정 확인)']];
    var view = 'tl';
    function price(k) { var v = Number(((data && data.prices) || {})[k]); return isFinite(v) && v > 0 ? v : 0; }
    function cost(u) { return KINDS.reduce(function (a, k) { return a + (u[k[0]] || 0) * price(k[0]); }, 0); }
    function usd(v) { return '$' + (v >= 1 ? v.toFixed(2) : v.toFixed(v ? 3 : 2)); }
    function useText(u) {
        var t = KINDS.filter(function (k) { return u[k[0]]; }).map(function (k) { return k[1].split(' ')[0] + ' ' + u[k[0]]; }).join(' · ');
        var c = cost(u);
        return t ? '요청 ' + t + (c ? ' · 약 ' + usd(c) : '') : '';
    }
    function drawUse() {
        var box = $('x-use'), list = (data && data.usage) || [];
        var ym = __kstAt().slice(0, 7), lm = new Date(new Date().getFullYear(), new Date().getMonth() - 1, 15).toISOString().slice(0, 7);
        function sum(f) { var o = {}; list.filter(f).forEach(function (u) { KINDS.forEach(function (k) { o[k[0]] = (o[k[0]] || 0) + (u[k[0]] || 0); }); }); return o; }
        var mon = sum(function (u) { return String(u.at || '').slice(0, 7) === ym; }), last = sum(function (u) { return String(u.at || '').slice(0, 7) === lm; }), all = sum(function () { return true; });
        var noPrice = !KINDS.some(function (k) { return price(k[0]); });
        var rows = KINDS.map(function (k) {
            return '<tr><td>' + k[1] + '</td><td>' + (mon[k[0]] || 0) + '</td><td><input type="number" inputmode="decimal" step="any" min="0" placeholder="0" data-price="' + k[0] + '" value="' + (price(k[0]) || '') + '" aria-label="' + k[1] + ' 단가 (달러)"></td><td>' + usd((mon[k[0]] || 0) * price(k[0])) + '</td></tr>';
        }).join('');
        var recent = list.slice(-15).reverse().map(function (u) {
            return '<tr><td>' + esc(when(u.at)) + '</td><td>' + KINDS.map(function (k) { return u[k[0]] || 0; }).join(' / ') + '</td><td>' + (noPrice ? '-' : usd(cost(u))) + '</td></tr>';
        }).join('');
        box.innerHTML = '<div class="x-use-sum"><div class="x-stat"><span>이번 달 (예상)</span><b>' + (noPrice ? '단가 필요' : usd(cost(mon))) + '</b></div>' +
            '<div class="x-stat"><span>지금까지 전체' + (noPrice ? '' : ' · 지난달 ' + usd(cost(last))) + '</span><b>' + (noPrice ? '-' : usd(cost(all))) + '</b></div></div>' +
            '<h2>이번 달</h2><table class="x-utab"><thead><tr><th>종류</th><th>횟수</th><th>단가 ($)</th><th>금액</th></tr></thead><tbody>' + rows +
            '</tbody><tfoot><tr><td>합계</td><td></td><td></td><td>' + usd(cost(mon)) + '</td></tr></tfoot></table>' +
            '<p class="x-note">X는 금액을 바로 알려 주지 않아서, 봇이 보낸 요청 횟수에 단가를 곱해 계산해요. 단가는 console.x.com → Billing 에 나온 값(요청 1번당 달러)을 넣어 주세요. 실제 청구 금액과 남은 크레딧은 콘솔에서 확인해요. 토큰 갱신은 횟수에 안 넣어요.</p>' +
            '<h2>최근 실행</h2>' + (recent ? '<table class="x-utab"><thead><tr><th>언제</th><th>글 / 사진 / 읽기</th><th>금액</th></tr></thead><tbody>' + recent + '</tbody></table>' : '<p class="x-use-empty">아직 X에 보낸 요청이 없어요</p>');
    }
    function setView(v) {
        view = v;
        app.querySelectorAll('.x-tab').forEach(function (t) { var on = t.getAttribute('data-v') === v; t.classList.toggle('on', on); t.setAttribute('aria-selected', on); });
        $('x-use').hidden = v !== 'use';
        [$('x-compose'), tl].forEach(function (el) { el.hidden = v === 'use'; });
        if (v === 'use') { split.hidden = true; drawUse(); } else drawCount();
    }
    app.addEventListener('change', function (e) {
        var k = e.target.getAttribute && e.target.getAttribute('data-price'); if (!k) return;
        var v = Math.max(0, Number(e.target.value) || 0);
        save('X: 단가', function (d) { d.prices = Object.assign({}, d.prices || {}); d.prices[k] = v; }).catch(function () {});
    });

    function draw() {
        drawAcc();
        if (view === 'use' && data) drawUse();
        if (!data) {
            tl.innerHTML = loadErr ? '<div class="x-empty"><b>글을 불러오지 못했어요</b>인터넷이나 잠금을 확인해 주세요<br><span class="gl-group"><span class="gl-body"><button type="button" class="gl-item" data-act="reload">다시 불러오기</button></span></span></div>'
                : '<div class="x-skel"><i></i><i></i><i></i></div><div class="x-skel"><i></i><i></i><i></i></div>';
            return;
        }
        tl.innerHTML = data.posts.length ? data.posts.map(postHTML).join('')
            : '<div class="x-empty"><b>아직 쓴 글이 없어요</b>위에 쓰고 ‘남기기’ → 복사해서 X에 붙여 넣기</div>';
        if (sel) selDraw();
        tl.querySelectorAll('img[data-img]:not([src])').forEach(function (img) {
            openImg(img.getAttribute('data-img')).then(function (u) { img.src = u; }).catch(function () {});
        });
    }

    app.addEventListener('click', function (e) {
        var b = e.target.closest('[data-act]'); if (!b) return;
        var id = b.getAttribute('data-id'), act = b.getAttribute('data-act');
        if (act === 'copy') doCopy(id, b.getAttribute('data-k'), b);
        else if (act === 'sel-copy') selCopy();
        else if (act === 'sel-all') { sel = {}; data.posts.forEach(function (p) { sel[p.id] = 1; }); selDraw(); }
        else if (act === 'sel-cancel') { sel = null; selDraw(); }
        else if (act === 'api') {
            api = !api; try { localStorage.setItem('x_api', api ? '1' : '0'); } catch (er) {}
            if (!api && view === 'use') setView('tl');
            toast(api ? 'API 올리기를 켰어요 · 크레딧이 들어요' : 'API 올리기를 껐어요'); draw();
        }
        else if (act === 'send') send(id);
        else if (act === 'del') remove(id);
        else if (act === 'edit') startEdit(id);
        else if (act === 'cancel-edit') endEdit();
        else if (act === 'connect') connect();
        else if (act === 'view') setView(b.getAttribute('data-v'));
        else if (act === 'reload') { loadErr = null; draw(); load(); }
        else if (act === 'unpick') { var i = +b.getAttribute('data-i'); URL.revokeObjectURL(picks[i].url); picks.splice(i, 1); drawThumbs(); }
    });
    if (window.ghdb.live) window.ghdb.live.on([PATH], function () { load(); }, app);

    try { ta.value = localStorage.getItem('x_draft') || ''; } catch (e) {}
    grow(); drawThumbs(); draw();
    load().then(finishConnect);
})();
