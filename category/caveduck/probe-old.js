/* 케덕 옛날 구조 테스트 (1회용 북마클릿)
   대화 전부를 받아서 시기별로 어떤 칸이 있었는지 · 메모리 · 상태창 · 날짜가 어떤 모양이었는지 요약 → [복사] → Claude 한테
   글은 앞부분만 (길면 잘라서) · 저장 · 전송 없음 */
(function () {
    'use strict';
    if (!/(^|\.)caveduck\.io$/.test(location.hostname)) { alert('케이브덕 대화방에서 눌러 주세요.'); return; }
    var API = location.origin + '/api/', UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
    var old = document.getElementById('cvd-probe'); if (old) old.remove();
    var box = document.createElement('div'); box.id = 'cvd-probe';
    box.style.cssText = 'position:fixed;right:10px;top:10px;z-index:2147483647;width:min(340px,calc(100vw - 20px));padding:12px;border-radius:16px;background:rgba(255,255,255,.94);box-shadow:0 0 0 1px rgba(0,0,0,.08),0 10px 30px rgba(0,0,0,.18);font:13px/1.45 -apple-system,sans-serif;color:#111;-webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px)';
    box.innerHTML = '<b style="font-size:14px">옛날 구조 테스트</b><div id="pm" style="color:#6b6b70;font-size:12px;margin:4px 0 8px">대화방 확인 중…</div><div id="pb" style="display:flex;gap:6px"></div>';
    document.body.appendChild(box);
    var $ = function (id) { return box.querySelector('#' + id); };
    function say(t) { $('pm').textContent = t; }
    function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
    async function getJson(url) {
        for (var i = 0; ; i++) {
            var res = await fetch(url, { credentials: 'include' });
            if (res.status === 429 && i < 5) { await sleep(Math.pow(2, i) * 1000); continue; }
            if (!res.ok) throw new Error('HTTP ' + res.status);
            return res.json();
        }
    }
    function url(uuid, size, p) { return API + 'chat/sessions/' + uuid + '/chats?' + new URLSearchParams(Object.assign({ page_size: String(size) }, p || {})); }
    function timeOf(c) { var d = (c && c.content && c.content.data) || {}; return c.created_at || c.createdAt || d.created_at || c.updated_at || ''; }
    function day(t) { var n = Date.parse(/Z|[+-]\d\d:?\d\d$/.test(String(t)) ? t : t + 'Z'); return isFinite(n) ? new Date(n + 9 * 3600e3).toISOString().slice(0, 10) : '?'; }
    function cut(s, n) { s = String(s == null ? '' : s); return s.length > n ? s.slice(0, n) + '…(' + s.length + '자)' : s; }
    function shape(v, dep) {
        if (dep > 5) return '…';
        if (typeof v === 'string') return cut(v, 120);
        if (Array.isArray(v)) return v.slice(0, 2).map(function (x) { return shape(x, dep + 1); }).concat(v.length > 2 ? ['…(' + v.length + '개)'] : []);
        if (v && typeof v === 'object') { var o = {}; for (var k in v) o[k] = shape(v[k], dep + 1); return o; }
        return v;
    }
    function txt(v) { if (!v) return ''; if (typeof v === 'string') return v; for (var k in v) if (typeof v[k] === 'string' && v[k].trim()) return v[k]; return ''; }
    async function run() {
        var ids = (location.href.match(UUID_RE) || []).map(function (s) { return s.toLowerCase(); }), uuid = '', page = null, size = 100;
        for (var i = 0; i < ids.length && !page; i++) {
            try { page = await getJson(url(ids[i], size)); uuid = ids[i]; } catch (e) { try { size = 20; page = await getJson(url(ids[i], size)); uuid = ids[i]; } catch (e2) { page = null; } }
            if (page && !Array.isArray(page.chats)) page = null;
        }
        if (!page) throw new Error('대화방을 못 찾았어요. 케이브덕 대화방 화면에서 눌러 주세요.');
        var all = [], seen = {};
        function put(p) { (p.chats || []).forEach(function (c) { if (!seen[c.id]) { seen[c.id] = 1; all.push(c); } }); }
        put(page);
        while (page.has_next && page.chats.length && all.length < 30000) {
            say('받는 중… ' + all.length + '턴 (끝까지 받아요)');
            await sleep(150);
            page = await getJson(url(uuid, size, { chat_id: String(page.chats[page.chats.length - 1].id), direction: 'older' }));
            put(page);
        }
        all.reverse();   // 오래된 순
        say('정리 중… ' + all.length + '턴');
        var keys = {}, top = {}, ltm = [], lastL = null, st = { first: '', n: 0, keys: {} }, emo = { first: '', n: 0 }, scene = { first: '', n: 0 }, env = { first: '', n: 0 }, noDate = 0, months = {};
        all.forEach(function (c, i) {
            var d = (c.content && c.content.data) || {}, t = day(timeOf(c)), m = t.slice(0, 7);
            months[m] = (months[m] || 0) + 1;
            Object.keys(c).forEach(function (k) { top[k] = (top[k] || 0) + 1; });
            Object.keys(d).forEach(function (k) { var x = keys[k] = keys[k] || { n: 0, first: t, last: t }; x.n++; x.last = t; });
            var L = d.inline_long_term_memory;
            if (typeof L === 'string' && L.trim() && L !== lastL) { ltm.push({ i: i, day: t, len: L.length, text: L }); lastL = L; }
            var w = d.player_widget_template_value;
            if (w && Object.keys(w).length) { st.n++; if (!st.first) st.first = t; Object.keys(w).forEach(function (k) { st.keys[k] = (st.keys[k] || 0) + 1; }); }
            var a = txt(d.answer);
            if (/(^|\n)\s*🗓/.test(a)) { emo.n++; if (!emo.first) emo.first = t; }
            if (d.inline_scene_context) { scene.n++; if (!scene.first) scene.first = t; }
            if (d.environment_state) { env.n++; if (!env.first) env.first = t; }
            var has = (w && (w['날짜'] || w.date)) || (d.inline_scene_context || {}).date || /(^|\n)\s*🗓/.test(a) || (d.environment_state || {}).time;
            if (!has) noDate++;
        });
        // 메모리: 버전 수 · 첫 버전 · 형식 바뀌는 곳(앞 줄 모양) · 최근 버전
        var form = function (s) { return s.split('\n').slice(0, 4).map(function (l) { return l.replace(/[0-9]/g, '9').replace(/[가-힣]+/g, '가').slice(0, 30); }).join(' / '); };
        var forms = [], lastF = '';
        ltm.forEach(function (x) { var f = form(x.text); if (f !== lastF) { forms.push({ turn: x.i, day: x.day, len: x.len, head: cut(x.text, 500) }); lastF = f; } });
        var pickT = function (i) { var c = all[i]; return c ? { idx: i, day: day(timeOf(c)), shape: shape(c, 0) } : null; };
        var out = {
            turns: all.length, first: day(timeOf(all[0] || {})), last: day(timeOf(all[all.length - 1] || {})), months: months,
            chat_keys: top,
            data_keys: keys,
            no_date_turns: noDate,
            status_window: { turns: st.n, first: st.first, keys: st.keys },
            emoji_status: emo, scene_context: scene, environment_state: env,
            ltm: { versions: ltm.length, first_turn: ltm[0] ? ltm[0].i : null, first_day: ltm[0] ? ltm[0].day : '', format_changes: forms.slice(0, 12), latest: ltm.length ? cut(ltm[ltm.length - 1].text, 800) : '' },
            oldest: [pickT(0), pickT(1), pickT(2)],
            middle: pickT(Math.floor(all.length / 2)),
            before_ltm: ltm[0] && ltm[0].i > 0 ? pickT(ltm[0].i - 1) : null
        };
        var json = JSON.stringify(out, null, 1);
        say(all.length + '턴 · 결과 ' + json.length + '자 · 복사해서 Claude 한테 보내 주세요');
        $('pb').innerHTML = '<button id="pc" style="flex:1;padding:9px;border:0;border-radius:11px;background:#111;color:#fff;font-weight:600;font-size:13px">결과 복사</button><button id="px" style="padding:9px 12px;border:0;border-radius:11px;background:rgba(127,127,127,.15);font-size:13px">닫기</button>';
        $('px').onclick = function () { box.remove(); };
        $('pc').onclick = function () {
            var ta = document.createElement('textarea'); ta.value = json; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px';
            document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, json.length);
            var ok = false; try { ok = document.execCommand('copy'); } catch (e) {}
            ta.remove();
            if (!ok && navigator.clipboard) navigator.clipboard.writeText(json).then(function () { say('복사했어요'); }, function () { say('복사가 막혔어요'); });
            else say(ok ? '복사했어요 · Claude 한테 붙여넣기' : '복사가 막혔어요');
        };
    }
    run().catch(function (e) { say('실패: ' + (e.message || e)); $('pb').innerHTML = '<button onclick="this.closest(\'#cvd-probe\').remove()" style="padding:8px 12px;border:0;border-radius:10px;background:rgba(127,127,127,.15)">닫기</button>'; });
})();
