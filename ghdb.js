/* ==========================================================================
   ghdb.js — white 만의 저장 기능 (bang 공통 엔진 ghdb.js 가 만든 window.ghdb 위에 얹음 · 읽기 · 쓰기 · 잠금 · 커밋은 전부 그쪽)
   - createClient : 예전 Supabase 문법(from().select().eq()...) 그대로 쓰는 화면용 · 글: data/<카테고리>.json · 이미지: data/images/<폴더>/<파일>
   - live : 다른 기기 · 봇이 저장하면 화면에 바로 알림   - 자물쇠 : 다른 기기로 토큰 보내기 (QR)
   - trash · storeNotice · sionRecord (기록 → 시온)
   ========================================================================== */
(function () {
    // 예전 index.html 이 브라우저에 남아 있으면(배포 직후 몇 분) 엔진 줄이 없음 → 새로 한 번만 받아서 다시 염
    if (!window.ghdb || !window.GHDB_SITE) {
        try { if (!sessionStorage.getItem('gh_fresh')) { sessionStorage.setItem('gh_fresh', '1'); fetch(location.pathname + location.search, { cache: 'reload' }).finally(function () { location.reload(); }); } } catch (e) {}
        return;
    }
    var __kstAt = function (t) { var d = new Date(t == null ? Date.now() : t); return isNaN(d) ? '' : new Date(d.getTime() + 324e5).toISOString().slice(0, 23) + '+09:00'; };   // 저장 시각은 한국 시간 (세계 표준시 'Z' 쓰지 않음)
    var G = window.ghdb, OWNER = G.owner, REPO = G.repoName, BRANCH = 'main', nfetch = G.nfetch, getToken = G.getToken;
    var RAW = 'https://raw.githubusercontent.com/' + OWNER + '/' + REPO + '/' + BRANCH + '/';
    function repo() { return G.repo(); }

    // 예전 Supabase 프로젝트 주소 → 이 저장소 안의 파일 구성
    //  files : 이 클라이언트가 다루는 카테고리 파일들 (posts 테이블은 category 값으로 나뉨)
    //  images: 업로드 이미지 폴더
    var PROJECTS = {
        'pqqvmppgpqmtyttfjyve': { files: ['memo', 'txt'], images: 'daily' },
        'dvalxqujceuhfshatilq': { files: ['hasion'], images: 'hasion' },
        'ofhadtlrsccipnvdohqh': { files: ['todos'], images: 'todos' }
    };
    // posts 이외의 테이블은 테이블 이름이 곧 파일 이름
    var TABLE_FILE = { todos: 'todos' };

    /* ---------------- 토큰 ---------------- */
    // QR로 넘어온 토큰 받기: 주소 끝 #gh=토큰 → 이 기기에 저장하고 주소에서 바로 지움
    (function () {
        var m = /^#gh=([A-Za-z0-9_]+)/.exec(location.hash);
        if (!m) return;
        try { localStorage.setItem('gh_token', m[1]); } catch (e) {}
        history.replaceState(null, '', location.pathname + location.search);
        window.__ghTokenReceived = true;
    })();

    /* ---------------- 표 읽기 · 고치기 (data/<이름>.json = 줄 배열) ---------------- */
    function rowsOf(v) { return Array.isArray(v) ? v : []; }
    async function readFile(name) { return rowsOf(await repo().readJSON('data/' + name + '.json', [])); }
    // 최신으로 읽고 → mutate(rows) → 저장 (겹치면 엔진이 최신으로 다시)
    async function modifyFile(name, mutate, message) {
        var res, j = {};
        j['data/' + name + '.json'] = { fallback: [], mutate: function (v) { var rows = rowsOf(v); res = mutate(rows); return rows; } };
        await repo().commit(message, {}, j);
        return res;
    }

    /* ---------------- 조건 처리 ---------------- */
    function matches(row, filters) {
        return filters.every(function (f) { return String(row[f.col]) === String(f.val); });
    }

    function sortRows(rows, orders) {
        if (!orders.length) return rows;
        return rows.sort(function (a, b) {
            for (var i = 0; i < orders.length; i++) {
                var o = orders[i], x = a[o.col], y = b[o.col];
                if (x == null && y == null) continue;
                if (x == null) return 1;
                if (y == null) return -1;
                if (o.col.indexOf('_at') > -1 || o.col.indexOf('date') > -1) { x = new Date(x).getTime() || x; y = new Date(y).getTime() || y; }
                if (x < y) return o.asc ? -1 : 1;
                if (x > y) return o.asc ? 1 : -1;
            }
            return 0;
        });
    }

    // 편집 중에 임시 주소(GitHub 원본)로 바뀐 이미지를 저장 전에 원래 경로로 되돌림
    var RAW_RE = new RegExp(RAW.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(data/images/[^"\'?\\s]+)(\\?t=\\d+)?', 'g');
    function normalize(obj) {
        var o = Object.assign({}, obj);
        for (var k in o) if (typeof o[k] === 'string') o[k] = o[k].replace(RAW_RE, '$1').replace(/ data-gh-fallback="1"/g, '');
        return o;
    }

    function nextId(allRows) {
        var max = 0;
        allRows.forEach(function (r) { var n = Number(r.id); if (n > max) max = n; });
        return max + 1;
    }

    /* ---------------- 쿼리 빌더 (Supabase 문법 흉내) ---------------- */
    function Query(client, table) {
        this.client = client; this.table = table;
        this.op = 'select'; this.filters = []; this.orders = [];
        this.payload = null; this.wantSingle = false; this.returning = false;
    }
    Query.prototype.select = function () { if (this.op !== 'select') this.returning = true; return this; };
    Query.prototype.eq = function (col, val) { this.filters.push({ col: col, val: val }); return this; };
    Query.prototype.order = function (col, opts) { this.orders.push({ col: col, asc: !opts || opts.ascending !== false }); return this; };
    Query.prototype.limit = function (n) { this.lim = n; return this; };
    Query.prototype.single = function () { this.wantSingle = true; return this; };
    Query.prototype.insert = function (rows) { this.op = 'insert'; this.payload = Array.isArray(rows) ? rows : [rows]; return this; };
    Query.prototype.update = function (patch) { this.op = 'update'; this.payload = patch; return this; };
    Query.prototype.delete = function () { this.op = 'delete'; return this; };
    Query.prototype.then = function (ok, fail) {
        return this.run().then(function (data) { return { data: data, error: null }; },
            function (err) { console.error('[ghdb]', err); return { data: null, error: err }; }).then(ok, fail);
    };

    // 이 쿼리가 대상으로 할 파일들
    Query.prototype.files = function (rowForInsert) {
        if (TABLE_FILE[this.table]) return [TABLE_FILE[this.table]];
        var cat = (rowForInsert && rowForInsert.category) ||
            (this.filters.find(function (f) { return f.col === 'category'; }) || {}).val;
        if (cat) return [cat];
        return this.client.files;
    };

    Query.prototype.run = async function () {
        var self = this;
        if (this.op === 'select') {
            var out = [];
            for (var name of this.files()) out = out.concat(await readFile(name));
            out = sortRows(out.filter(function (r) { return matches(r, self.filters); }), this.orders);
            if (this.lim) out = out.slice(0, this.lim);
            if (this.wantSingle) { if (!out.length) throw new Error('결과 없음'); return out[0]; }
            return out;
        }

        if (this.op === 'insert') {
            var inserted = [];
            // 같은 Supabase 테이블을 쓰던 파일들끼리 id가 겹치지 않도록 전체에서 최대값을 찾음
            var all = [];
            for (var n of this.client.files) all = all.concat(await readFile(n));
            var id = nextId(all);
            var groups = {};
            this.payload.forEach(function (row) {
                var r = normalize(row);
                if (r.id == null) r.id = id++;
                if (!r.created_at) r.created_at = __kstAt();
                var file = self.files(r)[0];
                (groups[file] = groups[file] || []).push(r);
                inserted.push(r);
            });
            for (var file in groups) {
                await modifyFile(file, function (rows) { groups[file].forEach(function (r) { rows.push(r); }); },
                    file + ': 추가 #' + groups[file].map(function (r) { return r.id; }).join(', #'));
            }
            return this.wantSingle ? inserted[0] : inserted;
        }

        // update / delete : 조건에 맞는 행이 있는 파일을 찾아서 수정
        var changed = [];
        for (var name2 of this.files()) {
            var f = await readFile(name2);
            if (!f.some(function (r) { return matches(r, self.filters); })) continue;
            var ids = f.filter(function (r) { return matches(r, self.filters); }).map(function (r) { return r.id; });
            await modifyFile(name2, function (rows) {
                for (var i = rows.length - 1; i >= 0; i--) {
                    if (!matches(rows[i], self.filters)) continue;
                    if (self.op === 'delete') { changed.push(rows[i]); rows.splice(i, 1); }
                    else { Object.assign(rows[i], normalize(self.payload)); changed.push(rows[i]); }
                }
            }, name2 + ': ' + (self.op === 'delete' ? '삭제' : '수정') + ' #' + ids.join(', #'));
        }
        return this.wantSingle ? changed[0] : changed;
    };

    /* ---------------- 이미지 저장소 ---------------- */
    function imagePath(folder, name) {
        var base = String(name).split('?')[0].split('/').pop();
        return 'data/images/' + folder + '/' + base;
    }

    function Storage(client) { this.client = client; }
    Storage.prototype.from = function () { return this; };
    Storage.prototype.getPublicUrl = function (name) {
        return { data: { publicUrl: imagePath(this.client.images, name) } };
    };
    Storage.prototype.upload = async function (name, file) {
        try {
            // 원본 파일 바이트 그대로 저장 (메타데이터 포함)
            var path = imagePath(this.client.images, name), files = {};
            files[path] = await repo().putBlob(new Uint8Array(await file.arrayBuffer()), null, path);
            await repo().commit('image: 자동 추가', files);
            return { data: { path: path }, error: null };
        } catch (e) { console.error('[ghdb]', e); return { data: null, error: e }; }
    };
    Storage.prototype.remove = async function (names) {
        try {
            var files = {}, any = false;
            for (var n of names || []) {   // 이미 없는 파일은 빼고 (없는 걸 지우면 커밋이 거절됨)
                var p = imagePath(this.client.images, n);
                if (await G.rawUrlOf(p) || await repo().api('/contents/' + p.split('/').map(encodeURIComponent).join('/') + '?ref=' + BRANCH, { allow404: true })) { files[p] = null; any = true; }
            }
            if (any) await repo().commit('image: 자동 삭제', files);
            return { data: names, error: null };
        } catch (e) { console.error('[ghdb]', e); return { data: null, error: e }; }
    };

    function Client(url) {
        var ref = (String(url).match(/https:\/\/([a-z0-9]+)\.supabase\.co/) || [])[1];
        var p = PROJECTS[ref] || { files: [], images: 'misc' };
        this.files = p.files; this.images = p.images;
        this.storage = new Storage(this);
    }
    Client.prototype.from = function (table) { return new Query(this, table); };

    /* ---------------- 방금 올린 이미지 표시 ----------------
       새 이미지는 사이트에 반영되기까지 1~2분 걸리므로, 그 사이엔 GitHub 원본 주소로 대신 보여줌 */
    window.addEventListener('error', function (e) {
        var el = e.target;
        if (!el || el.tagName !== 'IMG' || el.dataset.ghFallback) return;
        var src = el.getAttribute('src') || '';
        var i = src.indexOf('data/images/');
        if (i < 0) return;
        el.dataset.ghFallback = '1';
        el.src = RAW + src.slice(i) + '?t=' + Date.now();
    }, true);

    /* ---------------- 다른 기기로 보내기 (QR) ---------------- */
    function loadQrLib(cb) {
        if (window.qrcode) return cb();
        var sc = document.createElement('script');
        sc.src = 'vendor/qrcode.js';
        sc.onload = cb; document.head.appendChild(sc);
    }
    function keyPanel() {
        var old = document.getElementById('gh-key-panel'); if (old) old.remove();
        var bg = document.createElement('div');
        bg.id = 'gh-key-panel';
        bg.style.cssText = 'position:fixed;inset:0;z-index:30000;background:rgba(255,240,244,.35);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);display:flex;align-items:center;justify-content:center;padding:20px;font-family:"Noto Serif KR",serif;';
        bg.innerHTML =
            '<div style="background:#fffcfb;border:1px solid #f6e6ea;border-radius:12px;padding:22px 20px 16px;max-width:300px;width:100%;box-shadow:0 14px 40px rgba(220,150,170,.16);color:#5f5357;text-align:center">' +
              '<div style="font-size:12.5px;font-weight:600;margin-bottom:12px">다른 기기</div>' +
              '<div id="gh-qr" style="display:flex;justify-content:center;min-height:200px;align-items:center"></div>' +
              '<div style="display:flex;justify-content:space-between;margin-top:16px;padding-top:12px;border-top:1px solid #f6e9ec">' +
                '<button data-k="off" style="background:none;border:none;color:#b3a2a7;font-family:inherit;font-size:11px;cursor:pointer">해제</button>' +
                '<button data-k="close" style="background:none;border:none;color:#d4728c;font-weight:600;font-family:inherit;font-size:11.5px;cursor:pointer">닫기</button>' +
              '</div>' +
            '</div>';
        document.body.appendChild(bg);
        bg.addEventListener('click', async function (e) {
            var k = e.target.getAttribute && e.target.getAttribute('data-k');
            if (e.target === bg || k === 'close') bg.remove();
            if (k === 'off' && await bangAsk.yes('이 기기에서 글쓰기를 해제할까요?\n저장된 토큰을 지웁니다', { ok: '해제' })) { G.setToken(''); bg.remove(); }
        });
        loadQrLib(function () {
            var url = location.origin + location.pathname + '#gh=' + getToken();
            var qr = window.qrcode(0, 'M'); qr.addData(url); qr.make();
            var box = document.getElementById('gh-qr');
            if (box) box.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true }).replace('<svg ', '<svg style="width:200px;height:200px" ');
        });
    }

    window.GHDB_SITE.onKey = function () { if (getToken()) keyPanel(); else G.askToken(); };
    document.addEventListener('DOMContentLoaded', function () {
        if (window.__ghTokenReceived) setTimeout(function () { bangAsk.say('이 기기에서도 글쓰기가 켜졌어요. 🔓'); }, 300);
    });

    /* ---------------- 실시간 (모든 카테고리가 같이 씀) ----------------
       저장소 최신 커밋을 몇 초마다 확인 → 바뀌었으면 어떤 파일이 바뀌었는지(compare) 보고 그 파일을 쓰는 화면에만 알림.
       - 바뀐 게 없으면 GitHub이 304(그대로)로 답함: 사용 한도에 안 셈 → 자주 물어봐도 괜찮음
       - 화면이 안 보이면 쉼, 다시 보이면 바로 확인
       - 내가 저장한 커밋은 알림 안 함(화면이 이미 바뀌어 있음). 같은 기기의 다른 탭에는 바로 알려 줌(BroadcastChannel)
       - 토큰이 없는 기기(방문자): 30초마다 '바뀌었을지도'로 알림 → 화면이 사이트 배포본을 다시 읽음
       쓰는 법: ghdb.live.on(['minjung/minjung.json', 'diary/'], function (files, from) { ... }, 화면요소)
                (경로가 / 로 끝나면 그 폴더 전체 · 화면요소가 사라지면 저절로 그만 받음) */
    var live = (function () {
        var subs = [], head = null, etag = null, timer = null, busy = false, bc = null, started = false;
        var FAST = 4000, SLOW = 30000;
        function match(s, f) { return s.paths.some(function (p) { return p.slice(-1) === '/' ? f.indexOf(p) === 0 : f === p; }); }
        function emit(files, from) {
            G.saved();   // 바뀐 파일은 꼭 새로 받게
            subs.slice().forEach(function (s) {
                if (s.el && !s.el.isConnected) return off(s);
                var hit = files.filter(function (f) { return match(s, f); });
                if (!hit.length) return;
                // 같은 화면에 짧은 시간에 여러 번 오면 한 번으로 모아서
                s.files = (s.files || []).concat(hit.filter(function (f) { return (s.files || []).indexOf(f) < 0; }));
                clearTimeout(s.t);
                s.t = setTimeout(function () { var fs = s.files; s.files = []; try { s.fn(fs, from); } catch (e) { console.error('[ghdb.live]', e); } }, 120);
            });
        }
        function off(s) { var i = subs.indexOf(s); if (i > -1) subs.splice(i, 1); clearTimeout(s.t); }
        async function headSha() {
            var h = { 'Accept': 'application/vnd.github.sha', 'X-GitHub-Api-Version': '2022-11-28' };
            var t = getToken(); if (t) h['Authorization'] = 'Bearer ' + t;
            if (etag) h['If-None-Match'] = etag;
            var r = await fetch('https://api.github.com/repos/' + OWNER + '/' + REPO + '/commits/' + BRANCH, { headers: h, cache: 'no-store' });
            if (r.status === 304) return head;
            if (r.status === 401) G.setToken('');
            if (!r.ok) throw new Error('head ' + r.status);
            etag = r.headers.get('ETag');
            return (await r.text()).trim();
        }
        async function check() {
            if (busy || document.hidden || !subs.length) return;
            busy = true;
            try {
                if (!getToken()) { emit(allPaths(), 'poll'); return; }
                var sha = await headSha();
                if (!sha || sha === head) return;
                var old = head; head = sha;
                if (!old) return;                     // 처음 한 번은 기준만 잡음
                var files = null;
                try {
                    var cmp = await nfetch('https://api.github.com/repos/' + OWNER + '/' + REPO + '/compare/' + old + '...' + sha, { headers: repo().hdr() });
                    if (cmp.ok) { var j = await cmp.json(); if ((j.files || []).length < 300) files = (j.files || []).map(function (f) { return f.filename; }); }
                } catch (e) {}
                emit(files || allPaths(), 'remote');
            } catch (e) { console.warn('[ghdb.live]', e.message || e); }
            finally { busy = false; }
        }
        // 데이터 저장소(옮긴 기록)도 같은 식으로 보고, 바뀐 파일은 옛 경로로 바꿔서 알림
        // 열린 화면이 보는 파일이 들어 있는 저장소만 (케덕 · 사진처럼 보는 화면이 없는 저장소는 안 물어봄) · 여럿이면 한꺼번에
        var dh = {};
        function wanted(s) {
            var S = s.S || {}, rs = (S.paths || []).concat(S.paths2 || []).filter(function (r) { return r.on !== false; }), ks = {};
            allPaths().forEach(function (p) {
                if (p.slice(-1) === '/') rs.forEach(function (r) { if (r.from.indexOf(p) === 0 || p.indexOf(r.from) === 0) ks[r.kind] = 1; });
                else { var rt = s.route(p); if (rt) ks[rt.kind] = 1; }
            });
            return s.liveRepos().filter(function (d) { return ks[d.kind]; });
        }
        async function checkOne(s, d) {
            var st = dh[d.name] || (dh[d.name] = { head: null, etag: null });
            try {
                var h = { 'Accept': 'application/vnd.github.sha', 'X-GitHub-Api-Version': '2022-11-28', 'Authorization': 'Bearer ' + getToken() };
                if (st.etag) h['If-None-Match'] = st.etag;
                var r = await fetch('https://api.github.com/repos/' + OWNER + '/' + d.name + '/commits/' + BRANCH, { headers: h, cache: 'no-store' });
                if (r.status === 304 || !r.ok) return;
                st.etag = r.headers.get('ETag');
                var sha = (await r.text()).trim(), old = st.head;
                st.head = sha;
                if (!old || old === sha) return;
                var files = null;
                var cmp = await nfetch('https://api.github.com/repos/' + OWNER + '/' + d.name + '/compare/' + old + '...' + sha, { headers: repo().hdr() });
                if (cmp.ok) { var j = await cmp.json(); if ((j.files || []).length < 300) files = (j.files || []).map(function (f) { return s.unroute(d.kind, f.filename); }).filter(Boolean); }
                emit(files || allPaths(), 'remote');
            } catch (e) { console.warn('[ghdb.live]', d.name, e.message || e); }
        }
        async function checkData() {
            if (document.hidden || !subs.length || !getToken() || !repo()._sp) return;
            var s = null; try { s = await repo()._sp; } catch (e) {}
            if (!s || !s.enabled) return;
            await Promise.all(wanted(s).map(function (d) { return checkOne(s, d); }));
        }
        function allPaths() { var a = []; subs.forEach(function (s) { s.paths.forEach(function (p) { if (a.indexOf(p) < 0) a.push(p); }); }); return a; }
        // 한 번 확인 (코드 저장소 → 데이터 저장소) · 겹쳐 돌지 않게
        var ticking = null;
        function tick() {
            if (!ticking) ticking = check().then(checkData).finally(function () { ticking = null; });
            return ticking;
        }
        function loop() {
            clearTimeout(timer);
            if (!subs.length) return;
            timer = setTimeout(function () { tick().then(loop, loop); }, getToken() ? FAST : SLOW);
        }
        function start() {
            if (started) return;
            started = true;
            try {
                bc = new BroadcastChannel('ghdb-live');
                bc.onmessage = function (e) {
                    var m = e.data || {};
                    if (m.parent && head === m.parent) head = m.sha;   // 그 커밋은 다시 알리지 않게
                    if (m.files && m.files.length) emit(m.files, 'tab');
                };
            } catch (e) { bc = null; }
            // 돌아오면 바로 확인: 데이터 저장소(시온 메시지 letters.json 등)도 4초 기다리지 않고 같이
            var wake = function () { if (!document.hidden) { clearTimeout(timer); tick().then(loop, loop); } };
            document.addEventListener('visibilitychange', wake);
            window.addEventListener('focus', wake);
            window.addEventListener('online', wake);
        }
        return {
            on: function (paths, fn, el) {
                start();
                var s = { paths: [].concat(paths), fn: fn, el: el || null };
                subs.push(s);
                if (!timer) { check(); loop(); }
                return function () { off(s); };
            },
            // 내가 만든 커밋: 기준을 옮기고 다른 탭에 알림
            own: function (commit, files) {
                if (!commit || !commit.sha) return;
                var parent = commit.parents && commit.parents[0] && commit.parents[0].sha;
                if (!head || head === parent) head = commit.sha;
                if (bc) try { bc.postMessage({ sha: commit.sha, parent: parent, files: files || [] }); } catch (e) {}
            },
            // 되돌리기(undo.js): 이 파일들을 보는 화면한테 바로 다시 읽으라고 → 보는 화면이 있었으면 true
            poke: function (files) { var on = subs.some(function (s) { return !(s.el && !s.el.isConnected) && files.some(function (f) { return match(s, f); }); }); if (on) emit(files, 'undo'); return on; },
            check: function () { check(); },
            head: function () { return head; }
        };
    })();
    // 이 창이 이 저장소에 커밋을 만들 때마다 (엔진이 알림)
    window.addEventListener('ghdb-commit', function (e) {
        var d = e.detail || {};
        if (d.sha && d.base === repo().base) live.own({ sha: d.sha, parents: [{ sha: d.head }] }, (d.raw || []).concat(Object.keys(d.after || {})));
    });

    Object.assign(G, {
        createClient: function (url) { return new Client(url); },
        live: live,
        // 공통 휴지통 (bang 엔진 trash.js · data/trash.json · 사이드 도구 휴지통에서 30일 동안 되살리기)
        // list = [{ kind: '메시지' · '메모' · '장보기', title, text, path(되살릴 파일), key(배열 'chat' · 'a.b'), item(지운 줄 그대로) }]
        trash: function (list) { return import('https://xn--oi3b.love/trash.js?v=3').then(function (T) { return T.keep(list); }).catch(function (e) { console.warn('[trash]', e); }); },
        // 데이터 저장소 공지 (새 저장소가 생기면 토큰에 추가해 달라는 알림 · 브라우저마다 한 번)
        storeNotice: function () { return repo().store().then(function (s) { return s && s.notice(); }).catch(function (e) { console.warn('[store]', e); }); }
    });

    /* Record (AI → Log → Record): 기록을 남기면 시온한테 바로 알릴지 — cfg.ai.rec_<키> 가 now 일 때만
       Status 대화에 🐰 줄 { src: 'record', rk } 을 남기고 letter.yml status 를 돌림 (letter.py rec_key · REC_NOW 와 같게) */
    var REC_NOW = ['cond', 'line', 'sess', 'chore', 'cook'], recCfg = null, recAt = 0;
    function recLevel(rk) {
        var r = repo();
        var p = recCfg && Date.now() - recAt < 30000 ? Promise.resolve(recCfg) : r.readJSON('minjung/sion.json', {}).then(function (c) { recCfg = c || {}; recAt = Date.now(); return recCfg; });
        return p.then(function (c) {
            var v = ((c && c.ai) || {})['rec_' + rk];
            return ['now', 'mem', 'know', 'off'].indexOf(v) > -1 ? v : REC_NOW.indexOf(rk) > -1 ? 'now' : 'mem';
        }).catch(function () { return REC_NOW.indexOf(rk) > -1 ? 'now' : 'mem'; });
    }
    window.sionRecLevel = recLevel;
    // 식사를 늦게 몰아서 적었는지: 날짜가 오늘이 아님 · 지금이 그 끼니 시간대 밖 (예: 저녁에 아침·점심) · 적은 먹은 시각이 지금보다 1시간 반 넘게 전
    //   → 바로 반응 안 함 (하루 기록에만 '먹음'으로 · 시온은 그 끼니를 먹었냐고 안 물음)
    var MEAL_WIN = { breakfast: [4, 12], lunch: [10, 16], dinner: [16, 24], night: [20, 28] };   // 밤은 하루 시작(새벽 4시)까지
    window.sionMealLate = function (slot, date, time) {
        var d = new Date(), today = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
        if (date && date !== today) return true;
        var h = d.getHours() + d.getMinutes() / 60, w = MEAL_WIN[slot];
        if (w) { var hh = h < 4 && w[1] > 24 ? h + 24 : h; if (hh < w[0] || hh >= w[1]) return true; }
        var m = /^(\d{1,2}):(\d{2})/.exec(time || '');
        if (m) { var t = +m[1] + m[2] / 60; if (h - t > 1.5) return true; }
        return false;
    };
    // text: 🐰 줄 글 (짧게) · opts.cid: 지울 때 찾을 id · opts.date: 기록 날짜 (오늘이 아니면 안 알림)
    window.sionRecord = function (rk, text, opts) {
        opts = opts || {};
        text = String(text || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        if (!text || !getToken()) return Promise.resolve(false);
        if (opts.meal && window.sionMealLate(opts.meal.slot, opts.date, opts.meal.time)) return Promise.resolve(false);
        if (opts.date) { var d = new Date(), t = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); if (opts.date !== t) return Promise.resolve(false); }
        return recLevel(rk).then(function (lv) {
            if (lv !== 'now') return false;
            var r = repo(), at = __kstAt();
            var row = { id: 'h' + Date.now().toString(36), from: 'me', kind: 'act', src: 'record', rk: rk, text: text.length > 200 ? text.slice(0, 200) + '…' : text, at: at };
            if (opts.cid) row.cid = opts.cid;
            var j = {}; j['minjung/letters.json'] = { fallback: {}, mutate: function (cur) { cur = cur || {}; var st = cur.status = cur.status || {}; st.talk = (st.talk || []).concat([row]).slice(-3000); return cur; } };
            return r.commit('Status 기록 ' + text.slice(0, 40), {}, j).then(function () {
                return r.api('/actions/workflows/letter.yml/dispatches', { method: 'POST', body: { ref: 'main', inputs: { mode: 'status', date: '' } } });
            }).then(function () { return true; }, function (e) { console.warn('sionRecord', e); return false; });
        });
    };
})();
