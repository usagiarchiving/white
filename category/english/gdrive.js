/* ==========================================================================
   gdrive.js — English(B) 저장소 = 구글 드라이브 (사이트에서 바로 읽고 씀 · 구글 로그인)
   --------------------------------------------------------------------------
   · 설정: 클라이언트 = 아래 CLIENT (Google Cloud hasion-english · 웹 · https://hasion.love · 테스트 중) · English 폴더 = 처음 연결 때 이름으로 찾아 이 기기에 기억 (site.json english.client / folder 가 있으면 그걸 먼저)
     클라이언트 ID 는 비밀이 아님 (구글 로그인 창을 여는 이름표) · 비밀번호 · 비밀 키는 어디에도 안 둠
   · 권한: drive.readonly (내가 올린 책 · MP3 · 기록 읽기) + drive.file (사이트가 만든 진도 파일만 쓰기) + 구글 문서 · 시트 · Tasks · 캘린더 일정 · 메일 읽기 (documents · spreadsheets · tasks · calendar.events · gmail.readonly)
     → GDrive.api(GDrive.URL.docs|sheets|tasks|calendar + 경로, { method, body }) · 권한 바뀌면 예전 토큰 버리고 다시 허락 창
   · 토큰: 구글이 주는 1시간짜리 → 이 기기 localStorage en_gtoken (끝나면 다시 연결 · 한 번 허락했으면 창이 잠깐 떴다 닫힘)
   · window.GDrive = { ready, cfg, save(cfg), connect(), connected(), list(folderId), text(id), json(id), exportAs(id, mime), blobUrl(id), putJSON(folderId, name, data, id?) }
   ========================================================================== */
(function () {
    if (window.GDrive) return;
    var G = 'https://www.googleapis.com/auth/';
    // 드라이브(읽기 + 사이트가 만든 파일 쓰기) · 문서 · 시트 · Tasks · 캘린더 일정 · 메일(읽기만, 연결만 해 둠) — 구글 로그인 한 번에 같이
    var SCOPE = ['drive.readonly', 'drive.file', 'documents', 'spreadsheets', 'tasks', 'calendar.events', 'gmail.readonly'].map(function (x) { return G + x; }).join(' ');
    var TK = 'en_gtoken', API = 'https://www.googleapis.com/drive/v3/', UP = 'https://www.googleapis.com/upload/drive/v3/';
    var gsiLoad = null, client = null, waiting = null;

    // Google Cloud 프로젝트 hasion-english 의 웹 클라이언트 (https://hasion.love 에서만 · 테스트 사용자만) — 비밀 아님
    var CLIENT = '82095382445-3da1l87no8fbg1qsjjhmt9mhdr2mu5k2.apps.googleusercontent.com';
    var FK = 'en_gfolder';
    function cfg() {
        var c = window.siteSettings && window.siteSettings.cfg && window.siteSettings.cfg(), e = Object.assign({}, (c && c.english) || {});
        if (!e.client) e.client = CLIENT;
        if (!e.folder) try { e.folder = localStorage.getItem(FK) || ''; } catch (er) {}
        return e;
    }
    // English 폴더 찾기 (설정에 없을 때): 이름 'English' 폴더 · 여럿이면 'hasion' 안의 것 → 이 기기에 기억
    function findFolder() {
        var q = encodeURIComponent("mimeType = 'application/vnd.google-apps.folder' and name = 'English' and trashed = false");
        return call(API + 'files?q=' + q + '&fields=files(id,name,parents)&pageSize=20').then(function (r) { return r.json(); }).then(function (j) {
            var fs = j.files || []; if (!fs.length) throw new Error('드라이브에서 English 폴더를 못 찾았어요');
            if (fs.length === 1) return fs[0].id;
            return Promise.all(fs.map(function (f) { return f.parents && f.parents[0] ? call(API + 'files/' + f.parents[0] + '?fields=name').then(function (r) { return r.json(); }).then(function (p) { return p.name; }, function () { return ''; }) : ''; }))
                .then(function (names) { var i = names.indexOf('hasion'); return fs[i >= 0 ? i : 0].id; });
        }).then(function (id) { try { localStorage.setItem(FK, id); } catch (e) {} return id; });
    }
    function folder() { var f = cfg().folder; return f ? Promise.resolve(f) : findFolder(); }
    function save(next) {
        if (!window.ghdb || !window.ghdb.hasToken()) return Promise.reject(new Error('저장하려면 자물쇠에 GitHub 토큰을 넣어 주세요'));
        var j = { 'data/site.json': { fallback: {}, mutate: function (cur) {
            var out = Object.assign({}, cur && typeof cur === 'object' ? cur : {});
            out.english = Object.assign({}, out.english || {}, next);
            return out;
        } } };
        return window.ghdb.repo().commit('English: 드라이브 연결 설정', {}, j).then(function (res) {
            var c = res && res['data/site.json']; if (c && window.siteSettings && window.siteSettings.use) window.siteSettings.use(c);
        });
    }
    // 드라이브 폴더 주소를 붙여 넣어도 id 만
    function folderId(s) { s = String(s || '').trim(); var m = /folders\/([\w-]{10,})/.exec(s) || /[?&]id=([\w-]{10,})/.exec(s); return m ? m[1] : s; }

    function token() { try { var t = JSON.parse(localStorage.getItem(TK) || 'null'); return t && t.exp > Date.now() + 60e3 && t.sc === SCOPE ? t.v : ''; } catch (e) { return ''; } }   // 권한이 늘었으면 다시 연결
    function gsi() {
        if (window.google && google.accounts && google.accounts.oauth2) return Promise.resolve();
        if (!gsiLoad) gsiLoad = new Promise(function (ok, no) { var s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.onload = ok; s.onerror = function () { gsiLoad = null; no(new Error('구글 로그인을 불러오지 못했어요')); }; document.head.appendChild(s); });
        return gsiLoad;
    }
    // 연결: 버튼을 누를 때 부름 (처음엔 구글 허락 창) · 이미 허락했으면 prompt 없이
    function connect(again) {
        var id = cfg().client; if (!id) return Promise.reject(new Error('먼저 클라이언트 ID 를 넣어 주세요'));
        if (!again && token()) return Promise.resolve(token());
        return gsi().then(function () {
            return new Promise(function (ok, no) {
                if (!client || client._id !== id) {
                    client = google.accounts.oauth2.initTokenClient({ client_id: id, scope: SCOPE, callback: function (r) {
                        var w = waiting; waiting = null; if (!w) return;
                        if (r && r.access_token) {
                            try { localStorage.setItem(TK, JSON.stringify({ v: r.access_token, exp: Date.now() + (r.expires_in || 3600) * 1000, sc: SCOPE })); } catch (e) {}
                            w.ok(r.access_token);
                        } else w.no(new Error((r && (r.error_description || r.error)) || '연결하지 못했어요'));
                    }, error_callback: function (e) { var w = waiting; waiting = null; if (w) w.no(new Error(e && e.type === 'popup_closed' ? '창을 닫았어요' : '연결하지 못했어요')); } });
                    client._id = id;
                }
                waiting = { ok: ok, no: no };
                var old = null; try { old = JSON.parse(localStorage.getItem(TK) || 'null'); } catch (e) {}
                client.requestAccessToken({ prompt: old && old.sc === SCOPE ? '' : 'consent' });
            });
        });
    }
    function forget() { try { localStorage.removeItem(TK); } catch (e) {} }
    function call(url, opt, retry) {
        var t = token();
        var go = t ? Promise.resolve(t) : connect();
        return go.then(function (tk) {
            opt = Object.assign({}, opt || {}); opt.headers = Object.assign({ Authorization: 'Bearer ' + tk }, opt.headers || {});
            return fetch(url, opt).then(function (r) {
                if (r.status === 401 && !retry) { forget(); return call(url, opt, true); }
                if (!r.ok) return r.text().then(function (x) { var e = new Error('구글 ' + r.status + (x ? ' · ' + x.slice(0, 160) : '')); e.status = r.status; throw e; });
                return r;
            });
        });
    }
    function list(folder) {
        var q = encodeURIComponent("'" + folderId(folder) + "' in parents and trashed = false"), out = [];
        var page = function (tokenP) {
            return call(API + 'files?q=' + q + '&pageSize=1000&orderBy=folder,name&fields=nextPageToken,files(id,name,mimeType,size,modifiedTime)&supportsAllDrives=true&includeItemsFromAllDrives=true' + (tokenP ? '&pageToken=' + tokenP : ''))
                .then(function (r) { return r.json(); }).then(function (j) { out = out.concat(j.files || []); return j.nextPageToken ? page(j.nextPageToken) : out; });
        };
        return page('');
    }
    function media(id) { return call(API + 'files/' + encodeURIComponent(id) + '?alt=media&supportsAllDrives=true'); }
    function text(id) { return media(id).then(function (r) { return r.text(); }); }
    function json(id) { return text(id).then(function (t) { return JSON.parse(t); }); }
    function exportAs(id, mime) { return call(API + 'files/' + encodeURIComponent(id) + '/export?mimeType=' + encodeURIComponent(mime)).then(function (r) { return r.text(); }); }   // 구글 문서 → 글 (책 원문 · book-data.js)
    function blobUrl(id) { return media(id).then(function (r) { return r.blob(); }).then(function (b) { return URL.createObjectURL(b); }); }   // MP3 · 사진 (재생할 때 받음)
    // 진도 같은 JSON 쓰기: id 있으면 고침 · 없으면 folder 안에 새로 (사이트가 만든 파일 = drive.file 로 씀)
    function putJSON(folder, name, data, id) {
        var meta = id ? {} : { name: name, parents: [folderId(folder)], mimeType: 'application/json' };
        var b = '-------en' + Date.now(), body = '--' + b + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify(meta) + '\r\n--' + b + '\r\nContent-Type: application/json\r\n\r\n' + JSON.stringify(data) + '\r\n--' + b + '--';
        return call(UP + 'files' + (id ? '/' + encodeURIComponent(id) : '') + '?uploadType=multipart&fields=id,name,modifiedTime', { method: id ? 'PATCH' : 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + b }, body: body }).then(function (r) { return r.json(); });
    }
    function exportBlob(id, mime) { return call(API + 'files/' + encodeURIComponent(id) + '/export?mimeType=' + encodeURIComponent(mime)).then(function (r) { return r.blob(); }); }   // 시트 → xlsx (10MB 까지 · category/nai/sheet.js)
    // 파일 그대로 올리기 (사이트가 만든 폴더 folderName 안에 · 없으면 만듦) → { id, webViewLink }
    function putFile(folderName, name, blob) {
        var q = encodeURIComponent("mimeType = 'application/vnd.google-apps.folder' and name = '" + folderName.replace(/['\\]/g, '\\$&') + "' and trashed = false and 'me' in owners");
        return api(API + 'files?q=' + q + '&fields=files(id)&pageSize=1').then(function (j) {
            return j.files && j.files[0] || api(API + 'files?fields=id', { method: 'POST', body: { name: folderName, mimeType: 'application/vnd.google-apps.folder' } });
        }).then(function (f) {
            var b = '-------nai' + Date.now() + Math.random().toString(36).slice(2);
            var body = new Blob(['--' + b + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify({ name: name, parents: [f.id] }) + '\r\n--' + b + '\r\nContent-Type: ' + (blob.type || 'application/octet-stream') + '\r\n\r\n', blob, '\r\n--' + b + '--']);
            return call(UP + 'files?uploadType=multipart&fields=id,webViewLink', { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + b }, body: body }).then(function (r) { return r.json(); });
        });
    }
    // 문서 · 시트 · Tasks · 캘린더 = 같은 로그인으로 아무 구글 API 주소나 (JSON) · 예) GDrive.api(GDrive.URL.tasks + 'users/@me/lists')
    var URL_ = { docs: 'https://docs.googleapis.com/v1/', sheets: 'https://sheets.googleapis.com/v4/', tasks: 'https://tasks.googleapis.com/tasks/v1/', calendar: 'https://www.googleapis.com/calendar/v3/', gmail: 'https://gmail.googleapis.com/gmail/v1/', drive: API };
    function api(url, opt) {
        opt = Object.assign({}, opt || {});
        if (opt.body && typeof opt.body !== 'string') { opt.body = JSON.stringify(opt.body); opt.headers = Object.assign({ 'Content-Type': 'application/json' }, opt.headers || {}); }
        return call(url, opt).then(function (r) { return r.status === 204 ? null : r.json(); });
    }
    window.GDrive = { warm: gsi, exportBlob: exportBlob, putFile: putFile, api: api, URL: URL_, folder: folder, cfg: cfg, save: save, folderId: folderId, connect: connect, connected: function () { return !!token(); }, forget: forget, list: list, text: text, json: json, exportAs: exportAs, blobUrl: blobUrl, putJSON: putJSON };
})();
