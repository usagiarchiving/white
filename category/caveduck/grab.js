/* 케이브덕 → 갠홈 백업 (북마클릿)
   케이브덕 대화방에서 북마크를 누르면 오른쪽 위에 패널이 뜸.
   - 범위: 북마크 1 = 최근 턴 (기본 10턴 · 케덕 화면에서 위로 올려 불러온 만큼은 그만큼 · [+10 더보기] 누를 때마다 더) / 북마크 2 = 대화 전부 (window.__cvdMode='all')
     / 북마크 3 = 새 턴만 (window.__cvdMode='new'): 이 기기에서 갠홈에 보낸 적 있거나 이미 있는 글(지문 · 보낼 때 사이트가 그 방 것 전부 알려 줌, 방마다 한 번)이 5턴 연속 나오면 그 위(옛날)는 안 읽음 · 분기 방도 같은 글이면 멈춤
   - 복사 · 갠홈 보내기 · 파일 내보내기 · 구조 확인
   - 글은 고치지 않음: 갠홈으로는 케이브덕이 준 원본(content.data)을 그대로 보냄
   대화 API 참고: AI 채팅 txt 추출기 https://github.com/e-e1ght/text-extraction */
(function () {
    'use strict';
    var SITE = 'https://hasion.love';
    var API = location.origin + '/api/';
    var UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
    var OPT_KEY = 'cvd_grab_opts';
    if (!/(^|\.)caveduck\.io$/.test(location.hostname)) { alert('케이브덕 대화방에서 눌러 주세요.'); return; }
    var old = document.getElementById('cvd-grab'); if (old) old.remove();
    // 북마크 1: 최근 턴만 (기본 10턴 · 화면에 불러온 만큼 · 더보기) / 북마크 2: 대화 전부
    var MODE = window.__cvdMode === 'all' ? 'all' : window.__cvdMode === 'new' ? 'new' : 'recent'; window.__cvdMode = undefined;
    // 보낸 턴 기억 (케이브덕 이 기기 localStorage · 글 지문 = 내 말 + 답 · 방(uuid)이 달라도 글이 같으면 같은 턴)
    var SIG_KEY = 'cvd_sent_sigs', STOP_RUN = 5;
    function hash(str) {
        var h1 = 0x811c9dc5, h2 = 5381;
        for (var i = 0; i < str.length; i++) { var c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619); h2 = (Math.imul(h2, 33) + c) | 0; }
        return (h1 >>> 0).toString(36) + (h2 >>> 0).toString(36);
    }
    function sigOf(c) { var x = textOf(c), t = ((x.q || '') + '\u0001' + (x.a || '')).replace(/\s+/g, ' ').trim(); return t.length >= 20 ? hash(t) : ''; }
    var SENT = (function () { try { return new Set(JSON.parse(localStorage.getItem(SIG_KEY) || '[]')); } catch (e) { return new Set(); } })();
    // 사이트에게 이 방 '이미 있는 턴' 지문을 받은 적 있나 (방마다 한 번 · 그 뒤론 보낸 것만 더함)
    function learned(set) {
        var k = SIG_KEY + '_rooms', r; try { r = JSON.parse(localStorage.getItem(k) || '{}'); } catch (e) { r = {}; }
        if (!set) return !!r[S.uuid];
        r[S.uuid] = 1; try { localStorage.setItem(k, JSON.stringify(r)); } catch (e) {}
    }
    function remember(chats) {
        chats.forEach(function (c) { var g = c.sig || sigOf(c); if (g) SENT.add(g); });   // sig = 사이트가 알려 준 '이미 있는 턴'
        try { localStorage.setItem(SIG_KEY, JSON.stringify(Array.from(SENT))); } catch (e) {}
    }

    /* ---------- 받아오기 ---------- */
    function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
    async function getJson(url, tries) {
        tries = tries == null ? 4 : tries;
        for (var i = 0; ; i++) {
            var res = await fetch(url, { credentials: 'include' });
            if (res.status === 429 && i < tries) { await sleep(Math.pow(2, i) * 1000); continue; }
            if (!res.ok) { var e = new Error('HTTP ' + res.status); e.status = res.status; throw e; }
            return res.json();
        }
    }
    function chatsUrl(uuid, size, params) {
        var q = new URLSearchParams(Object.assign({ page_size: String(size) }, params || {}));
        return API + 'chat/sessions/' + uuid + '/chats?' + q;
    }
    // 화면이 지금까지 받아 간 대화 요청들 (page_size · 위로 더 불러온 횟수)
    function screenRequests(uuid) {
        var list = (performance.getEntriesByType('resource') || []).map(function (e) { return e.name; })
            .filter(function (n) { return n.indexOf('/chat/sessions/' + uuid + '/chats') > -1; });
        var size = 0, older = {};
        list.forEach(function (n) {
            try {
                var u = new URL(n, location.href), s = +u.searchParams.get('page_size');
                if (s > size) size = s;
                if (u.searchParams.get('direction') === 'older' && u.searchParams.get('chat_id')) older[u.searchParams.get('chat_id')] = 1;
            } catch (e) {}
        });
        return { seen: list.length > 0, size: size, older: Object.keys(older).length };
    }
    async function findSession() {
        var c = (location.href.match(UUID_RE) || []).map(function (s) { return s.toLowerCase(); });
        c = c.filter(function (s, i) { return c.indexOf(s) === i; });
        for (var i = 0; i < c.length; i++) {
            var req = screenRequests(c[i]);
            try {
                var first = await getJson(chatsUrl(c[i], req.size || 20));
                if (first && Array.isArray(first.chats)) return { uuid: c[i], first: first, req: req, others: c.filter(function (x) { return x !== c[i]; }) };
            } catch (e) {}
        }
        throw new Error('대화방을 못 찾았어요. 케이브덕 대화방 화면에서 눌러 주세요.');
    }
    /* ---------- 턴 → 글 ---------- */
    function pick(obj, prefer) {
        if (!obj) return '';
        if (typeof obj === 'string') return obj;
        for (var i = 0; i < prefer.length; i++) { var l = prefer[i]; if (l && typeof obj[l] === 'string' && obj[l].trim()) return obj[l]; }
        for (var k in obj) if (typeof obj[k] === 'string' && obj[k].trim()) return obj[k];
        return '';
    }
    function textOf(chat) {
        var d = (chat && chat.content && chat.content.data) || {};
        var sp = (d.structured_answer || []).find(function (s) { return s && s.speaker && s.speaker.type === 'char'; });
        return {
            q: d.greeting ? '' : pick(d.query, [d.lang_llm_in, d.user_lang, d.lang_llm_out, 'ko']),
            a: pick(d.answer, [d.fixed_by_user && d.fixed_lang, d.lang_llm_out, d.user_lang, d.lang_llm_in, 'ko']),
            name: sp && sp.speaker && sp.speaker.name || '',
            cuuid: sp && sp.speaker && sp.speaker.character_uuid || '',
            greeting: !!d.greeting
        };
    }
    function timeOf(chat) {
        var d = (chat && chat.content && chat.content.data) || {};
        return chat.created_at || chat.createdAt || chat.created || d.created_at || d.createdAt || chat.updated_at || '';
    }
    function kstDate(t) {
        if (!t) return '';
        var n = typeof t === 'number' ? (t < 1e12 ? t * 1000 : t) : Date.parse(/Z|[+-]\d\d:?\d\d$/.test(t) ? t : t + 'Z');
        if (!isFinite(n)) return '';
        return new Date(n + 9 * 3600e3).toISOString().slice(0, 10);
    }

    /* ---------- 상태 ---------- */
    var S = { uuid: '', chats: [], oldest: null, size: 20, how: '', userName: '', charName: '', others: [] };
    var opts = Object.assign({ userName: '', charName: '', greeting: true, holder: true, comments: false, sep: false, status: true }, (function () { try { return JSON.parse(localStorage.getItem(OPT_KEY)) || {}; } catch (e) { return {}; } })());
    function saveOpts() { try { localStorage.setItem(OPT_KEY, JSON.stringify(Object.assign({}, opts, { charName: '' }))); } catch (e) {} }

    async function load() {
        say('대화방 확인 중…');
        var f = await findSession();
        S.uuid = f.uuid; S.others = f.others; S.size = f.req.size || 20;
        // 케덕 화면에서 위로 올려 더 불러왔으면 화면에 나온 만큼 (첫 묶음 + 위로 불러온 묶음들) · 아니면 10턴
        S.screen = f.req.older ? (f.req.size || 20) * (1 + f.req.older) : 0;
        // 같은 턴은 갠홈에서 하나로 합쳐지니까 겹쳐 받아도 괜찮음
        S.page = f.first; S.pool = []; S.seen = {};
        poolPut(f.first);
        if (MODE === 'all') await fillAll(); else if (MODE === 'new') await fillNew(); else await fillN(S.want = Math.max(10, S.screen || 0));
        if (!S.userName) try { S.userName = ((await getJson(API + 'chat/chat-session/asker-info/' + S.uuid, 1)) || {}).asker_name || ''; } catch (e) {}
        if (!S.charName) S.charName = findChar();
        render();
    }
    // 캐릭터 이름: 대화 속 화자 → 상태창 'C' 칸 → 장면 인물 중 유저 아닌 가장 비중 큰 사람
    function findChar() {
        var d = S.chats.map(function (c) { return (c.content && c.content.data) || {}; }).reverse();
        var n = S.chats.map(function (c) { return textOf(c).name; }).find(Boolean);
        if (n) return n;
        for (var i = 0; i < d.length; i++) { var w = d[i].player_widget_template_value; if (w && typeof w.C === 'string' && w.C.trim() && w.C.trim().length < 20) return w.C.trim(); }
        var u = (opts.userName.trim() || S.userName || '').replace(/\s/g, ''), cnt = {};
        d.forEach(function (x) {
            var cs = ((x.environment_state || {}).characters || []).filter(function (c) {
                var nm = (c && c.name || '').replace(/\s/g, '');
                return nm && c.role !== 'protagonist' && !(u && (nm.indexOf(u) > -1 || u.indexOf(nm) > -1));
            }).sort(function (a, b) { return (b.importance || 0) - (a.importance || 0); });
            if (cs[0]) cnt[cs[0].name] = (cnt[cs[0].name] || 0) + 1;
        });
        return Object.keys(cnt).sort(function (a, b) { return cnt[b] - cnt[a]; })[0] || '';
    }
    // 받은 턴 모아 두기 (최근 → 옛날 순 · 끝까지)
    function poolPut(p) { (p.chats || []).forEach(function (c) { if (!S.seen[c.id]) { S.seen[c.id] = 1; S.pool.push(c); } }); }
    async function older() {
        await sleep(200);
        S.page = await getJson(chatsUrl(S.uuid, S.size, { chat_id: String(S.page.chats[S.page.chats.length - 1].id), direction: 'older' }));
        poolPut(S.page);
    }
    async function fillN(n) {   // 최근 n턴
        while (S.pool.length < n && S.page.has_next && S.page.chats.length) { say('최근 ' + n + '턴 받는 중… ' + S.pool.length + '턴'); await older(); }
        S.chats = S.pool.slice(0, n).reverse();
        S.how = '최근 ' + S.chats.length + '턴';
        S.end = !S.page.has_next && S.pool.length <= n;
    }
    // 새 턴만: 최근부터 읽다가 보낸 적 있는 글이 STOP_RUN 턴 연속이면 멈춤 (그 위는 이미 갠홈에 있음)
    async function fillNew() {
        var run = 0, i = 0, stop = false, out = [];
        if (!learned()) say('이 방은 이 기기에서 아직 기억이 없어요 · 이번만 끝까지 읽어요');
        for (;;) {
            for (; i < S.pool.length; i++) {
                var c = S.pool[i], g = sigOf(c);
                if (g && SENT.has(g)) { if (++run >= STOP_RUN) { stop = true; break; } }
                else { run = 0; out.push(c); }
            }
            if (stop || !S.page.has_next || !S.page.chats.length || S.pool.length >= 20000) break;
            say('새 턴 찾는 중… ' + out.length + '턴 (읽은 ' + S.pool.length + ')');
            await older();
        }
        S.chats = out.reverse();
        S.how = stop ? '새 턴만 (보낸 적 있는 데서 멈춤)' : '새 턴만 (끝까지 읽음)'; S.end = true;
    }
    async function fillAll() {
        while (S.page.has_next && S.page.chats.length && S.pool.length < 20000) {
            say('전부 받는 중… ' + S.pool.length + '턴');
            await older();
        }
        S.chats = S.pool.slice().reverse();   // 오래된 순
        S.how = '대화 전부'; S.end = true;
    }

    /* ---------- 글로 만들기 (복사 · 파일) ---------- */
    // 이야기 속 날짜: 상태창 '날짜' → 장면 정보 date → (없으면) 앞 턴의 날짜 이어받기 → 맨 앞은 실제 저장 날짜
    function pickDate(x) {
        var m = /(\d{4})\s*[-.\/년]\s*(\d{1,2})\s*[-.\/월]\s*(\d{1,2})/.exec(String(x || ''));
        return m ? m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2) : '';
    }
    function storyDate(c) {
        var d = (c.content && c.content.data) || {}, w = d.player_widget_template_value || {};
        return pickDate(w['날짜'] || w.date || w.Date) || pickDate((d.inline_scene_context || {}).date) || pickDate((d.environment_state || {}).time);
    }
    function storyDates() {
        var out = [], last = '';
        S.chats.forEach(function (c) { var d = storyDate(c); if (d) last = d; out.push(d || last); });
        var first = out.find(Boolean) || '';   // 앞쪽에 날짜 없는 턴은 처음 나온 날짜로
        return out.map(function (d, i) { return d || first || kstDate(timeOf(S.chats[i])); });
    }
    // 상태창 → 글 (키: 값 · 여러 줄 값은 그대로)
    function statusText(c) {
        var w = c.content && c.content.data && c.content.data.player_widget_template_value;
        if (!w || typeof w !== 'object') return '';
        var ks = Object.keys(w).filter(function (k) { return w[k] != null && String(w[k]).trim() !== ''; });
        return ks.length ? ks.map(function (k) { var v = typeof w[k] === 'string' ? w[k] : JSON.stringify(w[k]); return k + ': ' + v; }).join('\n') : '';
    }
    function transcript() {
        var user = opts.userName.trim() || S.userName || '나', char = opts.charName.trim() || S.charName || '캐릭터';
        var fix = function (t) {
            if (!opts.comments) t = t.replace(/<!--[\s\S]*?-->/g, '');
            t = t.replace(/^[ \t]*\{\{img::[^}]*\}\}[ \t]*(\r?\n|$)/gm, '').replace(/\{\{img::[^}]*\}\}/g, '').replace(/\n{3,}/g, '\n\n').trim();
            if (opts.holder) t = t.replace(/\{\{\s*user\s*\}\}/gi, user).replace(/\{\{\s*char\s*\}\}/gi, char);
            return t;
        };
        var out = [], day = '', days = storyDates();
        S.chats.forEach(function (c, i) {
            var t = textOf(c), d = days[i];
            if (t.greeting && !opts.greeting) return;
            var q = fix(t.q), a = fix(t.a);
            if (!q && !a) return;
            if (d && d !== day) { day = d; out.push('=== ' + d + ' ===', ''); }
            if (q && q !== '...') { out.push('[' + user + ']', q, ''); if (opts.sep) out.push('-----', ''); }
            if (a) { out.push('[' + (opts.charName.trim() || t.name || char) + ']', a, ''); }
            var stx = opts.status ? statusText(c) : '';
            if (stx) out.push('[상태창]', stx, '');
            if (a && opts.sep) out.push('-----', '');
        });
        return out.join('\n').trim() + '\n';
    }
    function fname() {
        var dates = storyDates().filter(Boolean).sort();
        var n = (opts.charName.trim() || S.charName || 'caveduck').replace(/[\\/:*?"<>|\r\n]+/g, '_');
        return n + '_' + (dates.length ? dates[0] + '~' + dates[dates.length - 1] : kstDate(new Date().toISOString())) + '.txt';
    }
    async function copyText(t) {
        try { await navigator.clipboard.writeText(t); return true; } catch (e) {}
        var ta = document.createElement('textarea'); ta.value = t; ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
        document.body.appendChild(ta); ta.focus(); ta.select(); ta.setSelectionRange(0, t.length);
        var ok = false; try { ok = document.execCommand('copy'); } catch (e) {}
        ta.remove(); return ok;
    }
    async function exportFile() {
        var t = transcript(), name = fname();
        var file = new File([t], name, { type: 'text/plain' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
            try { await navigator.share({ files: [file], title: name }); return say('내보냈어요'); }
            catch (e) { if (e && e.name === 'AbortError') return say(''); }
        }
        var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + t], { type: 'text/plain;charset=utf-8' }));
        a.download = name; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
        say('파일로 저장했어요');
    }
    // 구조 확인: 가장 최근 턴의 원본 모양 (긴 글은 앞부분만) → Claude 한테 붙여넣기용
    function shape(v, depth) {
        if (depth > 6) return '…';
        if (typeof v === 'string') return v.length > 80 ? v.slice(0, 80) + '…(' + v.length + '자)' : v;
        if (Array.isArray(v)) return v.slice(0, 3).map(function (x) { return shape(x, depth + 1); }).concat(v.length > 3 ? ['…(' + v.length + '개)'] : []);
        if (v && typeof v === 'object') { var o = {}; for (var k in v) o[k] = shape(v[k], depth + 1); return o; }
        return v;
    }
    function probe() {
        var c = S.chats[S.chats.length - 1], g = S.chats.find(function (x) { return textOf(x).greeting; });
        return JSON.stringify({ url: location.pathname, turns: S.chats.length, how: S.how, latest: shape(c, 0), greeting: g ? shape(g, 0) : null }, null, 1);
    }

    /* ---------- 갠홈으로 보내기 ---------- */
    // 글 아닌 반복 데이터 덜어 내기 (갠홈 caveduck.js 의 slim 과 같게) · 글 · 상태창 값은 그대로
    var DROP = ['stream_request_id', 'client_request_id', 'original_answer_length', 'original_ltm_length', 'original_stm_length', 'player_widget_template_original_lengths', 'post_process_completed', 'dice_rolled', 'ltm_cadence', 'player_widget_template', 'player_widget_template_labels'];
    function slim(d) {
        if (!d || typeof d !== 'object') return d;
        d = Object.assign({}, d);
        DROP.forEach(function (k) { delete d[k]; });
        if (d.media && !(d.media.files || []).length) delete d.media;
        return d;
    }
    function packet() {
        return {
            type: 'cvd-data', v: 1, uuid: S.uuid, url: location.href, mode: MODE, want: learned() ? 0 : 1,
            charName: opts.charName.trim() || S.charName, userName: opts.userName.trim() || S.userName,
            grabbed_at: new Date().toISOString(),
            // 상태창 틀(HTML 2만 자 · 매 턴 같음)은 턴마다 넣지 않고 가장 최근 것 하나만 따로 · 상태창 값은 턴에 그대로
            widget: S.chats.reduce(function (w, c) { var d = c.content && c.content.data; return d && d.player_widget_template ? { template: d.player_widget_template, labels: d.player_widget_template_labels || null } : w; }, null),
            turns: S.chats.map(function (c) {
                var d = c.content && c.content.data;
                var up = c.updated_at || (c.content && c.content.updated_at) || '';
                return up ? { id: c.id, at: timeOf(c), up: up, data: slim(d) } : { id: c.id, at: timeOf(c), data: slim(d) };
            })
        };
    }
    function send() {
        if (!S.chats.length) { unbusy(); say(MODE === 'new' ? '보낼 새 턴이 없어요 · 이미 다 갠홈에 있어요' : ''); return; }
        var pk = packet(), done = false, tries = 0, sent = false;
        var w = window.open(SITE + '/#caveduck', 'cvd_home');
        if (!w) { unbusy(); say('새 창이 막혔어요. 다시 눌러 주세요.'); return; }
        say('갠홈 여는 중… (잠금이 있으면 풀어 주세요) · 저장될 때까지 기다려 주세요');
        function onMsg(e) {
            if (e.origin !== SITE || !e.data || typeof e.data !== 'object') return;
            if (e.data.type === 'cvd-ready' && !done && !sent) { sent = true; e.source.postMessage(pk, SITE); say('갠홈에 보내는 중… 저장될 때까지 기다려 주세요'); }
            if (e.data.type === 'cvd-progress') { tries = 0; say(e.data.msg); }
            if (e.data.type === 'cvd-saved') { done = true; cleanup(); remember(S.chats.concat((e.data.known || []).map(function (g) { return { sig: g }; }))); if (e.data.known) learned(1); say('갠홈에 저장했어요 · 새로 ' + e.data.added + '턴' + (e.data.changed ? ' · 바뀐 ' + e.data.changed + '턴' : '') + ' · 중복 ' + e.data.same + '턴' + (e.data.dup ? ' · 글이 같은 ' + e.data.dup + '턴은 하나로' : '')); }
            if (e.data.type === 'cvd-error') { done = true; cleanup(); say('저장 실패: ' + e.data.msg); }
        }
        var iv = setInterval(function () {
            if (done) return;
            if (w.closed) { cleanup(); if (!done) sent ? say('갠홈 창이 닫혔어요 · 저장이 끝났는지 갠홈에서 확인해 주세요') : fallback(); return; }
            if (sent) return;   // 보낸 뒤엔 저장 끝날 때까지 기다림 (턴이 많으면 몇 분)
            if (++tries > 400) { cleanup(); fallback(); return; }
            try { w.postMessage({ type: 'cvd-hello' }, SITE); } catch (e) {}
        }, 700);
        function cleanup() { clearInterval(iv); window.removeEventListener('message', onMsg); unbusy(); }
        window.addEventListener('message', onMsg);
        function fallback() {
            // 자동 전달이 안 됐을 때: 백업 내용을 복사해서 갠홈 → 케덕 백업 → 붙여넣기 (복사는 버튼을 눌러야 됨)
            S.pk = pk;
            $('msg').innerHTML = '자동으로 못 보냈어요. <button class="m" data-a="pk">백업 내용 복사</button> 눌러서 갠홈 → 케덕 백업 → 붙여넣기에 넣어 주세요.';
        }
    }

    /* ---------- 패널 ---------- */
    var host = document.createElement('div'); host.id = 'cvd-grab';
    host.style.cssText = 'position:fixed;top:10px;right:10px;z-index:2147483647;';
    var root = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
    var I = {
        copy: '<svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>',
        send: '<svg viewBox="0 0 24 24"><path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M12 19v-7M9 15l3-3 3 3"/></svg>',
        file: '<svg viewBox="0 0 24 24"><path d="M12 3v12M7 10l5 5 5-5"/><path d="M5 19h14"/></svg>',
        probe: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/></svg>',
        fold: '<svg viewBox="0 0 24 24"><path d="M6 12h12"/></svg>',
        x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>'
    };
    // 브금 창처럼: 하얀 카드 · 검은 알약 버튼 · 접으면 동그라미 (누르면 다시 펼침)
    root.innerHTML = '<style>' +
        ':host{all:initial}*{box-sizing:border-box;font-family:Pretendard,-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo",sans-serif;letter-spacing:-.01em}' +
        'button{appearance:none;border:0;background:none;color:inherit;padding:0;margin:0;cursor:pointer;-webkit-tap-highlight-color:transparent;transition:transform .14s cubic-bezier(.23,1,.32,1)}button:active{transform:scale(.92)}' +
        '.p{width:min(288px,calc(100vw - 20px));background:#fff;color:#111;border-radius:22px;box-shadow:0 0 0 1px rgba(0,0,0,.06),0 6px 20px rgba(0,0,0,.10);padding:14px;font-size:13px;line-height:1.4;animation:in .26s cubic-bezier(.23,1,.32,1)}' +
        '@keyframes in{from{opacity:.4;transform:scale(.94)}}' +
        '.h{display:flex;align-items:center;gap:6px;margin-bottom:10px}.h b{flex:1;font-size:14px;font-weight:700}' +
        '.r{width:26px;height:26px;padding:5px;border-radius:50%;color:#8a8a8e}.r:active{background:rgba(127,127,127,.12)}' +
        '.st{padding:0 2px 10px}.st b{font-size:20px;font-weight:700;letter-spacing:-.02em}.st small{display:block;color:#8a8a8e;font-size:11px;margin-top:1px}' +
        '.ch{display:flex;flex-wrap:wrap;align-items:center;gap:4px;margin:-4px 0 10px}.ch button{padding:4px 10px;border-radius:99px;background:rgba(127,127,127,.12);color:#111;font-size:11.5px;font-weight:600}.ch button.on{background:#111;color:#fff}.ch[hidden]{display:none}.ch span{font-size:11px;color:#8a8a8e;padding-left:4px}.ch button.busy{opacity:.5}' +
        '.ic{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-bottom:6px}.ic button{display:flex;flex-direction:column;align-items:center;gap:5px;font-size:10.5px;color:#111}' +
        '.ic i{display:flex;align-items:center;justify-content:center;width:44px;height:44px;border-radius:50%;background:rgba(127,127,127,.12)}.ic .main i{background:#111;color:#fff}' +
        'svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;display:block}' +
        '.m{display:inline-block;background:#111;color:#fff;border-radius:999px;padding:6px 12px;font-size:11.5px;font-weight:600;margin-top:8px}' +
        '.msg{font-size:11.5px;color:#8a8a8e;min-height:16px;padding:4px 2px;word-break:keep-all}.msg .m{margin:4px 0}' +
        'details{border-top:1px solid rgba(0,0,0,.06);margin-top:4px;padding-top:6px}details summary{font-size:12px;color:#8a8a8e;padding:4px 2px;list-style:none;cursor:pointer}details summary::-webkit-details-marker{display:none}details[open] summary{color:#111}' +
        'label{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 2px;font-size:12.5px}' +
        'input[type=text]{width:56%;border:0;border-radius:10px;background:rgba(127,127,127,.12);padding:7px 9px;font-size:16px;color:#111;outline:none}' +
        'input[type=checkbox]{appearance:none;-webkit-appearance:none;flex:none;width:36px;height:22px;border-radius:99px;background:rgba(127,127,127,.25);position:relative;transition:background .2s;margin:0}' +
        'input[type=checkbox]::after{content:"";position:absolute;top:2px;left:2px;width:18px;height:18px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.2);transition:transform .2s cubic-bezier(.23,1,.32,1)}' +
        'input[type=checkbox]:checked{background:#111}input[type=checkbox]:checked::after{transform:translateX(14px)}' +
        'code{background:rgba(127,127,127,.12);border-radius:5px;padding:0 4px;font-size:11px;font-family:ui-monospace,monospace}' +
        '.dot{display:none;position:relative;width:52px;height:52px;border-radius:50%;background:#111;color:#fff;box-shadow:0 0 0 1px rgba(0,0,0,.06),0 6px 20px rgba(0,0,0,.18);align-items:center;justify-content:center;animation:in .26s cubic-bezier(.23,1,.32,1)}' +
        '.dot svg{width:22px;height:22px}.dot em{position:absolute;right:-4px;top:-4px;min-width:20px;height:20px;padding:0 5px;border-radius:99px;background:#fff;color:#111;font:700 10.5px/20px Pretendard,-apple-system,sans-serif;font-style:normal;box-shadow:0 0 0 1px rgba(0,0,0,.08)}' +
        '.fold .p{display:none}.fold .dot{display:flex}' +
        '.busy button:not(.busy):not(.r):not(.dot){opacity:.45}.ic button.busy i{position:relative}.ic button.busy i svg{opacity:0}' +
        '.ic button.busy i::after,.m.busy::after,.dot::before{content:"";position:absolute;width:18px;height:18px;border-radius:50%;border:2px solid rgba(127,127,127,.3);border-top-color:currentColor;animation:sp .7s linear infinite}' +
        '.dot::before{display:none;width:58px;height:58px;left:-3px;top:-3px;border-color:transparent;border-top-color:#111}.busy .dot::before{display:block}' +
        '.m.busy{position:relative;color:transparent}.m.busy::after{left:50%;top:50%;margin:-9px 0 0 -9px;border-top-color:#fff}' +
        '@keyframes sp{to{transform:rotate(360deg)}}' +
        '</style><div class="w" id="w"><button class="dot" data-a="unfold" aria-label="케덕 백업 펼치기">' + I.send + '<em id="cnt">…</em></button><div class="p">' +
        '<div class="h"><b>케덕 백업</b><button class="r" data-a="fold" aria-label="접기">' + I.fold + '</button><button class="r" data-a="x" aria-label="닫기">' + I.x + '</button></div>' +
        '<div class="st" id="st">준비 중…</div><div class="ch" id="ch" hidden></div>' +
        '<div class="ic"><button data-a="copy"><i>' + I.copy + '</i>복사</button><button data-a="send" class="main"><i>' + I.send + '</i>갠홈 보내기</button><button data-a="file"><i>' + I.file + '</i>파일</button><button data-a="probe"><i>' + I.probe + '</i>구조 확인</button></div>' +
        '<div class="msg" id="msg"></div>' +
        '<details><summary>옵션 ›</summary>' +
        '<label>유저 이름<input type="text" data-o="userName" placeholder="비우면 페르소나"></label>' +
        '<label>캐릭터 이름<input type="text" data-o="charName" placeholder="비우면 자동"></label>' +
        '<label>첫 인사말 포함<input type="checkbox" data-o="greeting"></label>' +
        '<label><span><code>{{user}}</code> <code>{{char}}</code> 이름으로</span><input type="checkbox" data-o="holder"></label>' +
        '<label><span>주석 <code>&lt;!-- --&gt;</code> 포함</span><input type="checkbox" data-o="comments"></label>' +
        '<label><span>상태창 포함</span><input type="checkbox" data-o="status"></label>' +
        '<label><span>구분선 <code>-----</code></span><input type="checkbox" data-o="sep"></label>' +
        '<small style="display:block;color:#8a8a8e;font-size:10.5px;padding:2px">옵션은 복사·파일에만 · 갠홈에는 원본 그대로</small>' +
        '</details></div></div>';
    document.body.appendChild(host);
    try { if (localStorage.getItem('cvd_grab_fold')) root.querySelector('#w').classList.add('fold'); } catch (e) {}
    var $ = function (id) { return root.querySelector('#' + id); };
    function say(t) { $('msg').textContent = t || ''; }
    function render() {
        var dates = storyDates().filter(Boolean).sort();
        var range = dates.length ? (dates[0] === dates[dates.length - 1] ? dates[0] : dates[0] + ' ~ ' + dates[dates.length - 1]) : '날짜 정보 없음';
        $('cnt').textContent = S.chats.length;
        $('st').innerHTML = '<b>' + S.chats.length + '턴</b>' + (S.charName ? ' <span style="color:#8a8a8e">· ' + esc(S.charName) + '</span>' : '') + '<small>' + esc(range) + ' · ' + S.how + ' · 날짜는 상태창 기준</small>' +
            '';
        var ch = $('ch'); ch.hidden = MODE !== 'recent';
        if (MODE === 'recent') ch.innerHTML = '<span>' + (S.screen && S.want === Math.max(10, S.screen) ? '화면에 불러온 만큼' : '최근') + ' ' + S.chats.length + '턴</span>' +
            (S.chats.length > 10 ? '<button data-a="less">−10</button>' : '') +
            (S.end ? '<span>끝까지 받았어요</span>' : '<button data-a="more" class="on">+10 더보기</button>');
        say('');
    }
    function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    root.querySelectorAll('[data-o]').forEach(function (el) {
        var k = el.dataset.o;
        if (el.type === 'checkbox') el.checked = !!opts[k]; else el.value = opts[k] || '';
        el.addEventListener(el.type === 'checkbox' ? 'change' : 'input', function () { opts[k] = el.type === 'checkbox' ? el.checked : el.value; saveOpts(); });
    });
    root.addEventListener('click', async function (e) {
        var b = e.target.closest('[data-a]'); if (!b) return;
        var a = b.dataset.a;
        if (a === 'x') return host.remove();
        if (S.busy && a !== 'fold' && a !== 'unfold') return say('앞에 누른 게 아직 처리 중이에요 · 잠깐만요');
        var long = a === 'n' || a === 'more' || a === 'less' || a === 'send' || a === 'copy' || a === 'file' || a === 'pk' || a === 'probe';
        if (long) { S.busy = true; S.busyBtn = b; b.classList.add('busy'); $('w').classList.add('busy'); }
        try {
            if (a === 'fold' || a === 'unfold') { var f = a === 'fold'; $('w').classList.toggle('fold', f); try { localStorage.setItem('cvd_grab_fold', f ? '1' : ''); } catch (er) {} return; }
            if (a === 'n') { await fillN(S.want = +b.dataset.n); return render(); }
            if (a === 'more') { await fillN(S.want = S.chats.length + 10); return render(); }
            if (a === 'less') { await fillN(S.want = Math.max(10, S.chats.length - 10)); return render(); }
            if (a === 'pk') return say((await copyText(JSON.stringify(S.pk))) ? '복사했어요 · 갠홈 → 케덕 백업 → 붙여넣기' : '복사가 안 됐어요');
            if (!S.chats.length) return say('받은 대화가 없어요');
            if (a === 'copy') say((await copyText(transcript())) ? '복사했어요 · ' + S.chats.length + '턴' : '복사가 안 됐어요');
            if (a === 'file') await exportFile();
            if (a === 'send') send();
            if (a === 'probe') say((await copyText(probe())) ? '구조를 복사했어요 · Claude 한테 붙여넣어 주세요' : '복사가 안 됐어요');
        } catch (err) { say('오류: ' + (err && err.message || err)); }
        finally { if (long && a !== 'send') unbusy(); }   // 갠홈 보내기는 저장이 끝날 때까지
    });
    function unbusy() { S.busy = false; if (S.busyBtn) S.busyBtn.classList.remove('busy'); S.busyBtn = null; $('w').classList.remove('busy'); }
    load().catch(function (err) { $('st').textContent = err.message || String(err); say(''); });
})();
