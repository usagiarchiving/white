/* ==========================================================================
   케덕 백업 — 케이브덕 대화 보관함
   - 받기: 케이브덕 화면의 북마클릿(grab.js)이 이 화면을 열고 postMessage 로 턴들을 보냄 (또는 붙여넣기)
   - 저장: 턴 id 로 합침 (같은 건 그대로 · 케덕에서 고친 건 새 것으로, 예전 것은 prev 에)
           글은 케이브덕이 준 content.data 원본 그대로 (여기서 고치지 않음)
   - 보기: 방 → 날짜별
   ========================================================================== */
import { esc, KDOW } from '../common.js?v=1';

const CAVE = /^https:\/\/([a-z0-9-]+\.)?caveduck\.io$/;
const IDX = 'minjung/caveduck/index.json';
const roomPath = uuid => `minjung/caveduck/${uuid}.json`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
let root, main, st = { room: null, data: null, idx: null };

// 저장소: 사이트 저장소(white)의 minjung/caveduck/ 폴더 (잠금 대상 · 암호화)
const R = async () => window.ghdb.repo();

/* ---------------- 턴 → 글 (grab.js 와 같게) ---------------- */
function pick(obj, prefer) {
    if (!obj) return '';
    if (typeof obj === 'string') return obj;
    for (const l of prefer) if (l && typeof obj[l] === 'string' && obj[l].trim()) return obj[l];
    return Object.values(obj).find(v => typeof v === 'string' && v.trim()) || '';
}
function textOf(d) {
    d = d || {};
    const sp = (d.structured_answer || []).find(s => s && s.speaker && s.speaker.type === 'char');
    return {
        q: d.greeting ? '' : pick(d.query, [d.lang_llm_in, d.user_lang, d.lang_llm_out, 'ko']),
        a: pick(d.answer, [d.fixed_by_user && d.fixed_lang, d.lang_llm_out, d.user_lang, d.lang_llm_in, 'ko']),
        name: (sp && sp.speaker && sp.speaker.name) || '',
        greeting: !!d.greeting
    };
}
function kst(t) {
    if (!t) return '';
    const n = typeof t === 'number' ? (t < 1e12 ? t * 1000 : t) : Date.parse(/Z|[+-]\d\d:?\d\d$/.test(t) ? t : t + 'Z');
    return isFinite(n) ? new Date(n + 9 * 3600e3).toISOString() : '';
}
const dayOf = t => kst(t).slice(0, 10);
const hm = t => kst(t).slice(11, 16);
const kDate = k => { const [y, m, d] = k.split('-').map(Number); return `${y}. ${m}. ${d} (${KDOW[new Date(y, m - 1, d).getDay()]})`; };
// 이야기 속 날짜 (grab.js 와 같게): 상태창 '날짜' → 장면 date → 앞 턴 이어받기 → 맨 앞은 실제 저장 날짜
function pickDate(x) {
    const m = /(\d{4})\s*[-.\/년]\s*(\d{1,2})\s*[-.\/월]\s*(\d{1,2})/.exec(String(x || ''));
    return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : '';
}
function storyDate(t) {
    const d = t.data || {}, w = Object.assign({}, d.player_widget_template_value || {}, (t.edit && t.edit.st) || {});
    return pickDate(w['날짜'] || w.date) || pickDate((d.inline_scene_context || {}).date) || pickDate((d.environment_state || {}).time);
}
function storyDays(turns) {
    let last = '';
    const out = turns.map(t => { const d = storyDate(t); if (d) last = d; return d || last; });
    const first = out.find(Boolean) || '';
    return out.map((d, i) => d || first || dayOf(turns[i].at));
}
const storyTime = t => { const w = (t.data && t.data.player_widget_template_value) || {}; const m = /(\d{1,2}):(\d{2})/.exec(String(w['시간'] || (t.data && t.data.inline_scene_context || {}).time || '')); return m ? m[1].padStart(2, '0') + ':' + m[2] : ''; };
const tKey = t => { const s = kst(t.at); return (s || '9999') + '|' + String(t.id).padStart(16, '0'); };

/* ---------------- 저장 (합치기) ----------------
   방 파일(minjung/caveduck/<방>.json): 이름 · 상태창 틀 · 달별 턴 수만
   턴은 달별 파일(minjung/caveduck/<방>/<YYYY-MM>.json · 케덕에 저장된 실제 날짜 기준) → 백업할 때 바뀐 달만 다시 저장
   글(내 말 · 답 · 상태창 값)은 그대로, 매 턴 반복되는 글 아닌 것만 덜어 냄 (slim) · 케덕 장기기억 요약은 바뀔 때만 */
const monthOf = t => (kst(t.at) || '').slice(0, 7) || 'none';
const monthPath = (uuid, m) => `minjung/caveduck/${uuid}/${m}.json`;
const DROP = ['stream_request_id', 'client_request_id', 'original_answer_length', 'original_ltm_length', 'original_stm_length', 'player_widget_template_original_lengths', 'post_process_completed', 'dice_rolled', 'ltm_cadence', 'player_widget_template', 'player_widget_template_labels'];
function slim(d) {
    if (!d || typeof d !== 'object') return d;
    d = Object.assign({}, d);
    DROP.forEach(k => { delete d[k]; });
    if (d.media && !(d.media.files || []).length) delete d.media;
    return d;
}
// 케덕 장기기억 요약 · 장면 인물 기억 목록은 앞 턴과 같으면 빼 둠 (바뀔 때만 남음) → 비교할 때는 그 칸들 빼고
const noLtm = d => {
    const x = Object.assign({}, d || {}); delete x.inline_long_term_memory;
    const es = x.environment_state;
    if (es && Array.isArray(es.characters)) x.environment_state = Object.assign({}, es, { characters: es.characters.map(c => { if (!c || typeof c !== 'object') return c; c = Object.assign({}, c); delete c.memories; return c; }) });
    return JSON.stringify(x);
};
function dedupeLtm(turns) {
    let last = null; const mem = {};
    for (const t of turns) {
        const v = t.data && t.data.inline_long_term_memory;
        if (v != null) { if (v === last) delete t.data.inline_long_term_memory; else last = v; }
        const cs = t.data && t.data.environment_state && t.data.environment_state.characters;
        if (Array.isArray(cs)) cs.forEach(c => {
            if (!c || !c.name || c.memories == null) return;
            const k = JSON.stringify(c.memories);
            if (mem[c.name] === k) delete c.memories; else mem[c.name] = k;
        });
    }
}
// 한 달 파일에 턴들 합치기 → { added, changed, same }
function mergeInto(cur, list, now, res) {
    const byId = new Map(cur.turns.map(t => [String(t.id), t]));
    for (const n of list) {
        const o = byId.get(String(n.id));
        if (!o) { byId.set(String(n.id), Object.assign({ got: now }, n, { data: n.data })); if (res) res.added++; continue; }
        o.data = slim(o.data);
        if (noLtm(o.data) === noLtm(n.data)) { o.data = n.data; if (res) res.same++; if (!o.at && n.at) o.at = n.at; continue; }   // 같은 턴 · 빠졌던 기억 칸은 다시 채움(아래에서 다시 덜어 냄)
        // 케덕에서 고치거나 다시 뽑은 턴 → 새 것으로, 예전 것은 남겨 둠 (최근 3개)
        o.prev = [{ data: o.data, got: o.got }].concat(o.prev || []).slice(0, 3);
        o.data = n.data; o.got = now; if (n.at) o.at = n.at; if (res) res.changed++;
    }
    cur.turns = [...byId.values()].sort((a, b) => tKey(a) < tKey(b) ? -1 : 1);
    dedupeLtm(cur.turns);
    return cur;
}
async function save(pk) {
    if (!pk || pk.type !== 'cvd-data' || !UUID.test(pk.uuid || '') || !Array.isArray(pk.turns)) throw new Error('케덕 백업 내용이 아니에요');
    if (!window.ghdb || !window.ghdb.hasToken()) throw new Error('이 기기에 GitHub 토큰이 없어요');
    const repo = (await R()), now = new Date().toISOString(), uuid = pk.uuid;
    const resM = {};   // 달별로 따로 셈 (커밋이 다시 시도돼도 두 번 안 셈)
    // 받은 턴 다듬기 (상태창 틀은 방에 하나만)
    const inc = [];
    for (const n of pk.turns) {
        if (n == null || n.id == null || !n.data) continue;
        if (n.data.player_widget_template && !pk.widget) pk.widget = { template: n.data.player_widget_template, labels: n.data.player_widget_template_labels || null };
        inc.push({ id: n.id, at: n.at || '', data: slim(n.data) });
    }
    // 예전 형식(방 파일 하나에 턴 전부)이면 이번에 달별로 옮김
    const old = await repo.readJSON(roomPath(uuid), null).catch(() => null);
    const legacy = old && Array.isArray(old.turns) ? old.turns : [];
    const byMonth = {};
    const add = (m, k, t) => { (byMonth[m] = byMonth[m] || { legacy: [], inc: [] })[k].push(t); };
    legacy.forEach(t => add(monthOf(t), 'legacy', Object.assign({}, t, { data: slim(t.data) })));
    inc.forEach(t => add(monthOf(t), 'inc', t));
    const sums = {}, j = {};
    for (const m of Object.keys(byMonth)) {
        j[monthPath(uuid, m)] = { fallback: null, mutate(cur) {
            cur = cur && Array.isArray(cur.turns) ? cur : { turns: [] };
            if (byMonth[m].legacy.length) mergeInto(cur, byMonth[m].legacy, now, null);
            mergeInto(cur, byMonth[m].inc, now, resM[m] = { added: 0, changed: 0, same: 0 });
            const days = storyDays(cur.turns).filter(Boolean).sort();
            sums[m] = { count: cur.turns.length, first: days[0] || '', last: days[days.length - 1] || '' };
            return cur;
        } };
    }
    let total = {};
    j[roomPath(uuid)] = { fallback: null, mutate(cur) {
        cur = Object.assign({ uuid }, cur || {});
        delete cur.turns;
        cur.months = Object.assign({}, cur.months || {}, sums);
        if (pk.charName) cur.char = pk.charName;
        if (pk.userName) cur.user = pk.userName;
        if (pk.url) cur.url = pk.url;
        if (pk.widget && pk.widget.template) cur.widget = pk.widget;
        cur.updated_at = now;
        const ms = Object.values(cur.months), f = ms.map(x => x.first).filter(Boolean).sort(), l = ms.map(x => x.last).filter(Boolean).sort();
        total = { count: ms.reduce((a, x) => a + (x.count || 0), 0), first: f[0] || '', last: l[l.length - 1] || '' };
        return cur;
    } };
    j[IDX] = { fallback: { rooms: {} }, mutate(cur) {
        cur = cur || {}; cur.rooms = cur.rooms || {};
        const r = cur.rooms[uuid] = Object.assign({}, cur.rooms[uuid] || {});
        if (pk.charName) r.char = pk.charName;
        if (pk.url) r.url = pk.url;
        Object.assign(r, total, { at: now });   // 달 파일 → 방 파일 순서로 합친 뒤라 턴 수 · 날짜 범위가 들어 있음
        return cur;
    } };
    await repo.commit('케덕 백업 ' + (pk.charName || uuid.slice(0, 8)), {}, j);
    const res = { added: 0, changed: 0, same: 0 };
    Object.values(resM).forEach(r => { res.added += r.added; res.changed += r.changed; res.same += r.same; });
    return res;
}

/* ---------------- 북마클릿에서 받기 ---------------- */
function listen() {
    if (window.__cvdListen) return;
    window.__cvdListen = true;
    window.addEventListener('message', async e => {
        if (!CAVE.test(e.origin) || !e.data || typeof e.data !== 'object') return;
        const reply = m => { try { e.source.postMessage(m, e.origin); } catch (er) {} };
        if (e.data.type === 'cvd-hello') return reply({ type: 'cvd-ready' });
        if (e.data.type !== 'cvd-data' || window.__cvdBusy) return;
        window.__cvdBusy = true;
        note('케덕에서 ' + e.data.turns.length + '턴 받는 중…');
        const ld = root.querySelector('#cv-load'); ld.querySelector('span').textContent = '케덕 백업 저장 중…'; ld.hidden = false;
        try {
            const r = await save(e.data);
            reply(Object.assign({ type: 'cvd-saved' }, r));
            note(`저장했어요 · 새로 ${r.added}턴${r.changed ? ` · 바뀐 ${r.changed}턴` : ''} · 중복 ${r.same}턴`);
            st.room = e.data.uuid; st.data = null; render();
        } catch (er) {
            reply({ type: 'cvd-error', msg: er.message || String(er) });
            note('저장 실패: ' + (er.message || er));
        } finally { window.__cvdBusy = false; ld.hidden = true; }
    });
    // 북마클릿이 연 창이면 먼저 '준비됐어요'
    try { if (window.opener) window.opener.postMessage({ type: 'cvd-ready' }, 'https://caveduck.io'); } catch (e) {}
}
function note(t) { const m = root.querySelector('#cv-msg'); m.hidden = !t; m.textContent = t || ''; }
// 한 번에 하나만: 요청이 끝날 때까지 다른 버튼은 안 먹고, 위에 '저장 중' 동그라미 · 누른 버튼에도 동그라미
let BUSY = false;
async function work(btn, label, fn) {
    if (BUSY) { note('앞에 누른 게 아직 처리 중이에요 · 잠깐만요'); return; }
    BUSY = true;
    const ld = root.querySelector('#cv-load');
    ld.querySelector('span').textContent = label || '저장 중…'; ld.hidden = false;
    root.classList.add('cv-busy');
    if (btn) btn.classList.add('busy');
    try { return await fn(); }
    catch (er) { note('실패: ' + (er && er.message || er)); }
    finally { BUSY = false; ld.hidden = true; root.classList.remove('cv-busy'); if (btn && btn.isConnected) btn.classList.remove('busy'); }
}

/* ---------------- 북마클릿 코드 ---------------- */
function grabUrl() { return location.origin + location.pathname.replace(/[^/]*$/, '') + 'category/caveduck/grab.js'; }
function loaderCode() {
    return "javascript:(function(){var s=document.createElement('script');s.src='" + grabUrl() + "?'+Date.now();s.onerror=function(){alert('케덕이 바깥 코드를 막았어요. 갠홈 케덕 백업에서 [전체 코드]로 북마크를 다시 만들어 주세요.')};document.body.appendChild(s)})()";
}
let FULL = '';   // 전체 코드는 미리 받아 둠 (아이폰은 버튼 누른 뒤 기다렸다 복사하면 막힘)
async function fullCode() {
    const src = await (await fetch(grabUrl() + '?t=' + Date.now(), { cache: 'no-store' })).text();
    const slim = src.replace(/^\/\*[\s\S]*?\*\/\s*/, '').split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('//')).join('\n');
    return 'javascript:' + encodeURIComponent(slim);
}
async function copy(t) {
    try { await navigator.clipboard.writeText(t); return true; } catch (e) {}
    const ta = document.createElement('textarea'); ta.value = t; ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
    document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, t.length);
    let ok = false; try { ok = document.execCommand('copy'); } catch (e) {}
    ta.remove(); return ok;
}

/* ---------------- 화면 ---------------- */
async function render() {
    const back = root.querySelector('#cv-back'), title = root.querySelector('#cv-title');
    back.hidden = !st.room;
    root.querySelector('#cv-fab').hidden = !st.room;
    if (st.editing) endEdit();
    if (!st.room) {
        title.textContent = '케덕 백업';
        main.innerHTML = '<p class="cv-empty">불러오는 중…</p>';
        st.idx = await (await R()).readJSON(IDX, { rooms: {} }).catch(() => ({ rooms: {} }));
        if (st.room) return;
        const rooms = Object.entries(st.idx.rooms || {}).sort((a, b) => (b[1].at || '') < (a[1].at || '') ? -1 : 1);
        main.innerHTML = `
            <section class="cv-list">${rooms.length ? rooms.map(([id, r]) => `
                <button class="cv-room" data-room="${esc(id)}"><b>${esc(r.char || '이름 없음')}</b>
                <span>${r.count || 0}턴 · ${esc(r.first ? (r.first === r.last ? r.first : r.first + ' ~ ' + r.last) : '날짜 없음')}</span></button>`).join('')
                : '<p class="cv-empty">아직 백업이 없어요.<br>아래 [북마크 만들기]부터 해 주세요.</p>'}</section>
            <details class="cv-box"><summary>북마크 만들기 (아이폰 · 아이패드 사파리)</summary>
                <ol>
                    <li>아래 <b>[북마크 코드 복사]</b></li>
                    <li>사파리에서 아무 페이지나 <b>공유 → 북마크 추가</b> (이름: 케덕 백업)</li>
                    <li>책갈피 목록에서 그 북마크를 <b>꾹 → 편집</b> → 주소를 다 지우고 <b>붙여넣기</b></li>
                    <li>케이브덕 대화방에서 위로 원하는 만큼 <b>더보기</b> → 주소창 → 북마크 <b>케덕 백업</b></li>
                </ol>
                <div class="cv-btns"><button data-act="loader">북마크 코드 복사</button><button data-act="full" class="sub">전체 코드 복사 (안 될 때)</button></div>
                <p class="cv-hint">북마크 코드는 늘 최신 버전을 불러와요. 케덕이 막으면 전체 코드로 (고칠 때마다 다시 붙여넣기).</p>
            </details>
            <details class="cv-box"><summary>붙여넣기로 넣기</summary>
                <p class="cv-hint">자동으로 못 보냈을 때 북마클릿의 [백업 내용 복사]를 여기에</p>
                <textarea id="cv-paste" rows="4" placeholder="여기에 붙여넣기"></textarea>
                <div class="cv-btns"><button data-act="paste">저장</button></div>
            </details>`;
        return;
    }
    if (!st.idx) st.idx = await (await R()).readJSON(IDX, { rooms: {} }).catch(() => ({ rooms: {} }));
    title.textContent = (st.idx.rooms && st.idx.rooms[st.room] && st.idx.rooms[st.room].char) || '케덕 백업';
    if (!st.data) {
        main.innerHTML = '<p class="cv-empty">불러오는 중…</p>';
        const want = st.room;
        const d = await (await R()).readJSON(roomPath(want), null).catch(() => null);
        if (st.room !== want) return;
        st.data = d || {};
        st.mt = {};   // 불러온 달 → 턴들
        if (Array.isArray(st.data.turns)) st.legacy = true;   // 예전 형식 (다음 백업 때 달별로 옮겨짐)
        else { st.legacy = false; st.data.turns = []; await loadMonth(); if (st.room !== want) return; }
        if (d && d.char) title.textContent = d.char;
    }
    const user = st.data.user || '나', char = st.data.char || '캐릭터';
    const groups = new Map();
    const sd = storyDays(st.data.turns);
    st.data.turns.forEach((t, i) => { const k = sd[i] || '날짜 없음'; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(t); });
    const keys = [...groups.keys()].sort().reverse();   // 이야기 속 날짜 · 최근 날짜가 위
    st.groups = groups;
    if (!st.open) st.open = new Set(keys.slice(0, 1));
    unmountSkins();
    main.innerHTML = memBox() + skinBar() + (keys.map(k => `
        <details class="cv-day" data-day="${esc(k)}"${st.open.has(k) ? ' open' : ''}><summary><b>${esc(k === '날짜 없음' ? k : kDate(k))}</b><span>${groups.get(k).length}턴</span><button class="cv-del" data-act="del-day" data-v="${esc(k)}">이 날 지우기</button></summary>
        ${groups.get(k).map(t => { const x = view(t); return `
            ${x.q && x.q.trim() !== '...' ? `<div class="cv-t me" data-tid="${esc(t.id)}" data-part="q"><i>${esc(user)} · ${storyTime(t) || hm(t.at)}${t.edit && t.edit.q != null ? ' · 고침' : ''}<button class="cv-del" data-act="del-turn" data-v="${esc(t.id)}">이 턴 지우기</button></i><p>${esc(x.q)}</p></div>` : ''}
            ${x.a ? `<div class="cv-t" data-tid="${esc(t.id)}" data-part="a"><i>${esc(x.name || char)}${x.greeting ? ' · 첫 인사' : ''}${t.edit && t.edit.a != null ? ' · 고침' : ''}${t.prev ? ' · 케덕에서 바뀐 적 있음' : ''}${x.q && x.q.trim() !== '...' ? '' : `<button class="cv-del" data-act="del-turn" data-v="${esc(t.id)}">이 턴 지우기</button>`}</i><p>${esc(x.a)}</p></div>` : ''}
            ${statusHtml(t)}`; }).join('')}
        </details>`).join('') || '<p class="cv-empty">턴이 없어요</p>') +
        (moreMonths().length ? `<div class="cv-btns cv-more"><button class="sub" data-act="month">이전 달 불러오기 · ${esc(moreMonths()[0])}</button></div>` : '') +
        `<div class="cv-btns cv-roomdel"><button class="sub" data-act="del-room">이 방 백업 전부 지우기</button></div>`;
    watchStatus();
}
// 달별 파일: 최근 달부터 하나씩
const moreMonths = () => st.legacy || !st.data ? [] : Object.keys(st.data.months || {}).filter(m => !(m in st.mt)).sort().reverse();
async function loadMonth() {
    const m = moreMonths()[0]; if (!m) return;
    const d = await (await R()).readJSON(monthPath(st.room, m), { turns: [] }).catch(() => ({ turns: [] }));
    st.mt[m] = d.turns || [];
    st.data.turns = Object.values(st.mt).flat().sort((a, b) => tKey(a) < tKey(b) ? -1 : 1);
}
// 내가 고친 글(edit)이 있으면 그걸로 · 케덕 원본(data)은 그대로 둠
function view(t) {
    const x = textOf(t.data);
    if (t.edit) { if (t.edit.q != null) x.q = t.edit.q; if (t.edit.a != null) x.a = t.edit.a; }
    return x;
}

/* ---------------- 상태창 ----------------
   값: 케덕이 따로 준 player_widget_template_value (+ 내가 고친 edit.st)
   모양은 자동: 내가 넣은 상태창(HTML {{키}} / JSX props ← 키)과 케덕 원본 중, 그 턴 값에 쓰는 칸이 다 있는 첫 번째로 그림
                  맞는 게 없으면 기본 목록 (항목 : 값 전부)
   화면 가까이 올 때만 그림 (턴이 많아도 가볍게) · 그림은 shadow 안이라 사이트 모양과 안 섞임 */
const stVal = t => Object.assign({}, (t.data && t.data.player_widget_template_value) || {}, (t.edit && t.edit.st) || {});
function statusHtml(t) {
    if (!Object.keys(stVal(t)).length) return '';
    return `<div class="cv-st" data-st="${esc(t.id)}"><div class="cv-skin"></div></div>`;
}
const skins = () => (st.idx && st.idx.skins) || [];
// 내가 넣은 것(나중에 넣은 게 먼저) + 케덕 원본(방에 저장된 틀 · 지우지 않았고 고친 게 없을 때)
function allSkins() {
    const out = skins().slice().reverse();
    const w = st.data && st.data.widget;
    if (w && w.template && !(st.idx && st.idx.caveOff) && !out.some(x => x.id === 'cave')) out.push({ id: 'cave', name: '케덕 원본', kind: 'html', code: w.template, auto: true });
    return out;
}
// 이 상태창이 쓰는 칸들
function skinKeys(sk) {
    if (sk._keys) return sk._keys;
    let ks;
    if (sk.kind === 'html') ks = [...new Set([...sk.code.matchAll(/\{\{\s*([^{}]+?)\s*\}\}/g)].map(m => m[1]))];
    else ks = [...new Set(jsxProps(sk.code).map(p => { const m = sk.map && sk.map[p]; return m && m[0] === '=' ? '' : (m || p); }).filter(Boolean))];
    Object.defineProperty(sk, '_keys', { value: ks });
    return ks;
}
const fits = (sk, v) => { const ks = skinKeys(sk); return ks.length > 0 && ks.every(k => k in v); };
function skinBar() {
    const list = allSkins();
    return `<details class="cv-box cv-skins"${st.skinOpen ? ' open' : ''}><summary>상태창 <span class="cv-hint">· 칸이 맞으면 자동으로 그 모양 · 아니면 기본 목록</span></summary>
        <div class="cv-sks">${list.map(x => `<div class="cv-skrow"><div class="cv-sk"><b>${esc(x.name)}</b><span>${x.kind.toUpperCase()} · 칸 ${skinKeys(x).length}개</span></div>
            <button class="cv-skx" data-act="skin-edit" data-v="${esc(x.id)}" aria-label="고치기">✎</button><button class="cv-skx" data-act="skin-del" data-v="${esc(x.id)}" aria-label="지우기">✕</button></div>`).join('')
            || '<p class="cv-hint">아직 없어요 · 없으면 기본 목록으로 보여요</p>'}</div>
        <div class="cv-btns"><button data-act="skin-new">＋ 상태창 추가</button></div>
        <div id="cv-skform"></div></details>`;
}
const mounted = [];
let io = null;
function unmountSkins() { while (mounted.length) { try { mounted.pop().unmount(); } catch (e) {} } if (io) io.disconnect(); }
function watchStatus() {
    io = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { io.unobserve(e.target); drawStatus(e.target); } }), { rootMargin: '600px 0px' }) : null;
    root.querySelectorAll('.cv-day[open] .cv-st').forEach(el => io ? io.observe(el) : drawStatus(el));
}
async function drawStatus(det) {
    const box = det.querySelector('.cv-skin');
    if (box.dataset.drawn) return;
    box.dataset.drawn = '1';
    const t = st.data.turns.find(x => String(x.id) === det.dataset.st); if (!t) return;
    const v = stVal(t), sk = allSkins().find(x => fits(x, v));
    // 맞는 모양이 없으면 기본 목록 · 접어 둠 (누르면 펼침)
    if (!sk) { box.innerHTML = `<details><summary>상태창</summary><dl>${Object.entries(v).map(([k, x]) => `<dt>${esc(k)}</dt><dd>${esc(typeof x === 'string' ? x : JSON.stringify(x))}</dd>`).join('')}</dl></details>`; return; }
    const sh = box.attachShadow ? box.attachShadow({ mode: 'open' }) : box;
    try {
        if (sk.kind === 'html') { sh.innerHTML = fillHtml(sk.code, v); return; }
        const R = await loadReact();
        const Comp = compileJsx(sk.code, R);
        const host = document.createElement('div'); sh.appendChild(host);
        const props = {}; for (const p of jsxProps(sk.code)) props[p] = propVal(sk.map && sk.map[p], v, p);
        const r = R.ReactDOM.createRoot(host); r.render(R.React.createElement(Comp, props)); mounted.push(r);
    } catch (e) { sh.innerHTML = `<p style="color:#c33;font-size:12px">상태창을 못 그렸어요: ${esc(e.message || e)}</p>`; }
}
// HTML: {{키}} → 값 (글자로만 넣음)
const fillHtml = (code, v) => code.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (m, k) => v[k] == null ? '' : esc(typeof v[k] === 'string' ? v[k] : JSON.stringify(v[k])).replace(/\n/g, '<br>'));
// JSX: React · Babel 은 처음 쓸 때 한 번만 받음
let reactP = null;
function loadJs(src) { return new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('불러오기 실패 ' + src)); document.head.appendChild(s); }); }
function loadReact() {
    if (!reactP) reactP = (async () => {
        if (!window.React) await loadJs('https://cdn.jsdelivr.net/npm/react@18.3.1/umd/react.production.min.js');
        if (!window.ReactDOM) await loadJs('https://cdn.jsdelivr.net/npm/react-dom@18.3.1/umd/react-dom.production.min.js');
        if (!window.Babel) await loadJs('https://cdn.jsdelivr.net/npm/@babel/standalone@7.26.4/babel.min.js');
        return { React: window.React, ReactDOM: window.ReactDOM, Babel: window.Babel };
    })().catch(e => { reactP = null; throw e; });
    return reactP;
}
const compiled = new Map();
function compileJsx(code, R) {
    if (compiled.has(code)) return compiled.get(code);
    const name = jsxName(code);
    if (!name) throw new Error('컴포넌트 함수를 못 찾았어요');
    const js = R.Babel.transform(code, { presets: ['react'] }).code;
    const Comp = new Function('React', js + '\n;return ' + name + ';')(R.React);
    compiled.set(code, Comp); return Comp;
}
function jsxName(code) {
    const m = /function\s+([A-Za-z_$][\w$]*)\s*\(/.exec(code) || /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/.exec(code);
    return m && m[1];
}
function jsxProps(code) {
    const m = /function\s+[\w$]+\s*\(\s*\{([^}]*)\}/.exec(code) || /=\s*\(\s*\{([^}]*)\}\s*\)\s*=>/.exec(code);
    return m ? m[1].split(',').map(x => x.trim().split(/[=:]/)[0].trim()).filter(x => /^[A-Za-z_$][\w$]*$/.test(x)) : [];
}
const isJsx = code => /<\/?[A-Za-z][^>]*>/.test(code) && /(function\s+\w+\s*\(|=>)/.test(code) && /return\s*\(?\s*</.test(code);
// 연결: '키' = 상태창 값 · '=글자' = 그대로 (사진 주소 등) · 없으면 같은 이름의 키
const propVal = (m, v, p) => m == null || m === '' ? (v[p] != null ? v[p] : '') : m[0] === '=' ? m.slice(1) : (v[m] != null ? v[m] : '');
// 자주 쓰는 이름 → 케덕 상태창 키 (처음 연결할 때 자동으로 채움 · 고칠 수 있음)
const GUESS = { date: '날짜', time: '시간', location: '장소', place: '장소', relation: '관계', dday: '디데이', npc: 'C', char: 'C', npcKaomoji: 'C카오모지', npcThought: 'C생각', npcMind: '속마음', mind: '속마음', pcKaomoji: 'U카오모지', pcThought: 'U생각', npcCall: 'C의호칭', pcCall: 'U의호칭', npcOutfit: 'C복장', npcPose: 'C자세', pcOutfit: 'U복장', pcPose: 'U자세', interviewQ: '질문', interviewA: '답변', scheduleNow: '일정', scheduleNext: '다음일정', promises: '약속', plan: '계획', genreTags: '현재장르', genre: '현재장르', memo: '메모', diary: '일기', tmi: 'TMI', gift: '선물', weather: '날씨', season: '계절', mood: '기분', npcText: 'C문자', pcText: 'U문자', unsent: '미전송', contact: '연락처명' };
function lastVals() { const t = [...(st.data.turns || [])].reverse().find(x => Object.keys(stVal(x)).length); return t ? stVal(t) : {}; }
function skinForm(sk) {
    sk = sk || { id: '', name: '', kind: 'html', code: '', map: {} };
    const box = root.querySelector('#cv-skform');
    box.innerHTML = `<div class="cv-skf" data-id="${esc(sk.id)}">
        <label>이름<input id="cv-skname" value="${esc(sk.name)}" placeholder="예: Petalglass"></label>
        <textarea id="cv-skcode" rows="8" placeholder="HTML ({{키}}) 이나 JSX (function 이름({props}){ return <div>… })">${esc(sk.code)}</textarea>
        <div id="cv-skmap"></div>
        <div class="cv-btns"><button data-act="skin-save">저장</button><button class="sub" data-act="skin-cancel">취소</button></div></div>`;
    const ta = box.querySelector('#cv-skcode'), mapBox = box.querySelector('#cv-skmap');
    const keys = Object.keys(lastVals());
    const drawMap = () => {
        const code = ta.value, jsx = isJsx(code), props = jsx ? jsxProps(code) : [];
        if (!jsx) { const used = [...new Set([...code.matchAll(/\{\{\s*([^{}]+?)\s*\}\}/g)].map(m => m[1]))]; mapBox.innerHTML = code.trim() ? `<p class="cv-hint">HTML · 쓰는 칸 ${used.length}개${used.filter(k => keys.length && !keys.includes(k)).length ? ' · 케덕에 없는 칸: ' + esc(used.filter(k => !keys.includes(k)).join(', ')) : ''}</p>` : ''; return; }
        const cur = {}; mapBox.querySelectorAll('[data-p]').forEach(el => { cur[el.dataset.p] = el.value; });
        mapBox.innerHTML = `<p class="cv-hint">JSX · props 연결 (오른쪽: 케덕 칸 이름, 또는 =글자/주소)</p>` + props.map(p => {
            const v = cur[p] != null ? cur[p] : sk.map && sk.map[p] != null ? sk.map[p] : keys.includes(p) ? p : GUESS[p] && (!keys.length || keys.includes(GUESS[p])) ? GUESS[p] : '';
            return `<label class="cv-pm"><code>${esc(p)}</code><input data-p="${esc(p)}" list="cv-keys" value="${esc(v)}" placeholder="${/img|avatar|photo|pic/i.test(p) ? '=사진 주소' : '칸 이름'}"></label>`;
        }).join('') + `<datalist id="cv-keys">${keys.map(k => `<option value="${esc(k)}">`).join('')}</datalist>`;
    };
    ta.addEventListener('input', drawMap); drawMap();
}
async function skinSave(form) {
    const code = form.querySelector('#cv-skcode').value.trim(), name = form.querySelector('#cv-skname').value.trim() || '상태창';
    if (!code) return note('코드를 넣어 주세요');
    const kind = isJsx(code) ? 'jsx' : 'html';
    if (kind === 'jsx' && !jsxName(code)) return note('JSX 에서 컴포넌트 함수를 못 찾았어요');
    const map = {}; form.querySelectorAll('[data-p]').forEach(el => { if (el.value.trim()) map[el.dataset.p] = el.value.trim(); });
    const id = form.dataset.id || 'sk' + Date.now().toString(36);
    await saveIdx(cur => { cur.skins = (cur.skins || []).filter(x => x.id !== id).concat([{ id, name, kind, code, map }]); return cur; }, '케덕 백업: 상태창 ' + name);
    note('상태창을 저장했어요 · ' + name);
}
async function saveIdx(fn, msg) {
    if (!window.ghdb.hasToken()) throw new Error('이 기기에 GitHub 토큰이 없어요');
    const out = await (await R()).commit(msg, {}, { [IDX]: { fallback: { rooms: {} }, mutate: cur => fn(cur || { rooms: {} }) } });
    st.idx = out[IDX];
}

/* ---------------- 케덕 메모리 → 시온 기억 ----------------
   케덕 '대화 메모리'(자동요약 · inline_long_term_memory) 최신본을 [날짜] · [이름] 칸으로 나눠 보여 줌
   고른 칸만 갠홈 시온 기억(사이트 저장소 minjung/letters.json cave_mem)에 그대로 넣음 (AI 안 씀 · 글 안 바꿈)
   letter.py memory() 가 '# 케덕에서 있었던 일' 로 시온한테 붙여 줌 */
const LETTERS = 'minjung/letters.json';
function latestLtm() {
    const t = [...(st.data.turns || [])].reverse().find(x => x.data && typeof x.data.inline_long_term_memory === 'string' && x.data.inline_long_term_memory.trim());
    return t ? t.data.inline_long_term_memory : '';
}
function parseLtm(text) {
    const out = []; let cur = null;
    const push = (key, title, d) => { cur = { key, title, d, lines: [] }; out.push(cur); };
    for (const line of String(text || '').split('\n')) {
        const dm = /^\s*\[(\d{4})[.\-\/](\d{1,2})[.\-\/](\d{1,2})\]\s*$/.exec(line);
        if (dm) { const d = `${dm[1]}-${dm[2].padStart(2, '0')}-${dm[3].padStart(2, '0')}`; push(d, d, d); continue; }
        const nm = /^\s*\[([^\]]+)\]\s*(.*)$/.exec(line);
        if (nm && !/^\d{1,2}:\d{2}$/.test(nm[1].trim())) { push('#' + nm[1].trim(), nm[1].trim(), ''); if (nm[2].trim()) cur.lines.push(line); continue; }
        if (!cur) push('#앞', '앞부분', '');
        cur.lines.push(line);
    }
    return out.map(x => Object.assign(x, { text: x.lines.join('\n').trim() })).filter(x => x.text);
}
function memBox() {
    const secs = parseLtm(latestLtm());
    if (!secs.length) return '';
    const had = st.cm || null;   // 넣어 둔 것 (펼칠 때 불러옴)
    const row = x => {
        const h = had && had.find(y => y.key === x.key);
        const state = !had ? '' : !h ? '' : h.text === x.text ? 'on' : 'diff';
        const lbl = state === 'on' ? '넣음 ✓' : state === 'diff' ? '바뀜 · 다시 넣기' : '넣기';
        return `<details class="cv-mem"><summary><b>${esc(x.d ? kDate(x.d) : x.title)}</b><span>${x.lines.length}줄</span>
            ${had ? `<button class="cv-mb ${state}" data-act="mem" data-v="${esc(x.key)}">${lbl}</button>` : ''}</summary><p>${esc(x.text)}</p></details>`;
    };
    return `<details class="cv-box cv-mems"${st.memOpen ? ' open' : ''}><summary>케덕 메모리 → 시온 기억 <span class="cv-hint">· 고른 칸만 갠홈 시온이가 기억해요</span></summary>
        ${had ? '' : '<p class="cv-hint">불러오는 중…</p>'}${secs.map(row).join('')}
        ${had && had.length ? `<p class="cv-hint">이 방에서 넣은 것 ${had.length}개 · 넣음 ✓ 을 누르면 빼요</p>` : ''}</details>`;
}
async function loadCm() {
    const L = await window.ghdb.repo().readJSON(LETTERS, {}).catch(() => ({}));
    st.cm = (L.cave_mem || []).filter(x => x && x.room === st.room);
}
async function toggleMem(key) {
    if (!window.ghdb.hasToken()) return note('이 기기에 GitHub 토큰이 없어요');
    const sec = parseLtm(latestLtm()).find(x => x.key === key); if (!sec) return;
    const h = st.cm.find(y => y.key === key), off = h && h.text === sec.text;
    note('저장 중…');
    const room = st.room, char = st.data.char || '';
    const out = await window.ghdb.repo().commit(`케덕 기억 ${off ? '뺌' : '넣음'} ${sec.title}`, {}, { [LETTERS]: { fallback: {}, mutate: cur => {
        cur = cur || {};
        const list = (cur.cave_mem || []).filter(x => !(x && x.room === room && x.key === key));
        if (!off) list.push({ room, char, key, d: sec.d, title: sec.title, text: sec.text, at: new Date().toISOString() });
        cur.cave_mem = list.sort((a, b) => (a.d || '9') < (b.d || '9') ? -1 : 1);
        return cur;
    } } });
    st.cm = (out[LETTERS].cave_mem || []).filter(x => x && x.room === room);
    note(off ? `뺐어요 · ${sec.title}` : `시온 기억에 넣었어요 · ${sec.title}`);
    redrawMem();
}
function redrawMem() {
    const old = root.querySelector('.cv-mems'); if (!old) return;
    const tmp = document.createElement('div'); tmp.innerHTML = memBox();
    if (tmp.firstElementChild) old.replaceWith(tmp.firstElementChild);
}

/* ---------------- 지우기 (테스트용 · 케덕에서 다시 받으면 다시 생김) ---------------- */
async function delTurns(ids) {
    ids = ids.map(String);
    const repo = await R(), uuid = st.room, now = new Date().toISOString();
    const byPath = {};
    for (const t of st.data.turns) if (ids.includes(String(t.id))) { const m = st.legacy ? '' : monthOf(t); (byPath[m] = byPath[m] || []).push(String(t.id)); }
    const j = {}, sums = {};
    let total = {};
    if (st.legacy) {
        j[roomPath(uuid)] = { fallback: null, mutate: cur => { cur.turns = (cur.turns || []).filter(t => !ids.includes(String(t.id))); const d = storyDays(cur.turns).filter(Boolean).sort(); total = { count: cur.turns.length, first: d[0] || '', last: d[d.length - 1] || '' }; return cur; } };
    } else {
        for (const m in byPath) j[monthPath(uuid, m)] = { fallback: null, mutate: cur => {
            cur = cur || { turns: [] }; cur.turns = (cur.turns || []).filter(t => !byPath[m].includes(String(t.id)));
            const d = storyDays(cur.turns).filter(Boolean).sort(); sums[m] = { count: cur.turns.length, first: d[0] || '', last: d[d.length - 1] || '' };
            return cur;
        } };
        j[roomPath(uuid)] = { fallback: null, mutate: cur => {
            cur = cur || { uuid }; cur.months = Object.assign({}, cur.months || {}, sums);
            const ms = Object.values(cur.months), f = ms.map(x => x.first).filter(Boolean).sort(), l = ms.map(x => x.last).filter(Boolean).sort();
            total = { count: ms.reduce((a, x) => a + (x.count || 0), 0), first: f[0] || '', last: l[l.length - 1] || '' };
            cur.updated_at = now; return cur;
        } };
    }
    j[IDX] = { fallback: { rooms: {} }, mutate: cur => { cur = cur || { rooms: {} }; if (cur.rooms && cur.rooms[uuid]) Object.assign(cur.rooms[uuid], total); return cur; } };
    const out = await repo.commit(`케덕 백업: ${ids.length}턴 지움`, {}, j);
    st.idx = out[IDX];
    st.data.turns = st.data.turns.filter(t => !ids.includes(String(t.id)));
    if (!st.legacy) { for (const m in byPath) st.mt[m] = out[monthPath(uuid, m)].turns; st.data.months = out[roomPath(uuid)].months; }
    note(`${ids.length}턴 지웠어요 · 케덕에서 다시 보내면 다시 들어와요`);
}
async function delRoom() {
    const repo = await R(), uuid = st.room;
    const files = { [roomPath(uuid)]: null };
    if (!st.legacy) Object.keys(st.data.months || {}).forEach(m => { files[monthPath(uuid, m)] = null; });
    await repo.commit('케덕 백업: 방 지움 ' + (st.data.char || uuid.slice(0, 8)), files, { [IDX]: { fallback: { rooms: {} }, mutate: cur => { cur = cur || { rooms: {} }; if (cur.rooms) delete cur.rooms[uuid]; return cur; } } });
    st.room = null; st.data = null; st.open = null; st.idx = null;
    note('방 백업을 지웠어요');
}

/* ---------------- 바로 고치기 ----------------
   떠 있는 ✎ → 지금 화면 가운데 있는 글을 그 자리에서 고침 → ✓ 저장 (스크롤 그대로)
   고친 글은 turn.edit 에 (케덕 원본 data 는 그대로 · 케덕에서 다시 받아도 내 고침 유지) */
function startEdit() {
    const ps = [...root.querySelectorAll('.cv-day[open] .cv-t p')];
    if (!ps.length) return note('고칠 글이 없어요 · 날짜를 펼쳐 주세요');
    ps.forEach(p => { p.dataset.orig = p.textContent; try { p.contentEditable = 'plaintext-only'; } catch (e) {} if (p.contentEditable !== 'plaintext-only') p.contentEditable = 'true'; p.spellcheck = false; });
    root.classList.add('cv-editing');
    st.editing = true;
    root.querySelector('#cv-fab').classList.add('on');
    root.querySelector('#cv-fabx').hidden = false;
    note('글을 눌러서 바로 고치고 ✓');
}
function endEdit(keep) {
    if (!st.editing) return;
    root.querySelectorAll('.cv-t p[contenteditable]').forEach(p => { if (!keep && p.dataset.orig != null) p.textContent = p.dataset.orig; p.removeAttribute('contenteditable'); delete p.dataset.orig; });
    root.classList.remove('cv-editing');
    st.editing = false;
    root.querySelector('#cv-fab').classList.remove('on');
    root.querySelector('#cv-fabx').hidden = true;
}
async function saveEdit() {
    if (!st.editing) return;
    const ch = [];
    root.querySelectorAll('.cv-t p[contenteditable]').forEach(p => {
        const val = p.innerText.replace(/\u00a0/g, ' ').replace(/\n$/, '');
        if (val !== p.dataset.orig) { const el = p.closest('.cv-t'); ch.push({ id: el.dataset.tid, part: el.dataset.part, val }); }
    });
    if (!ch.length) { endEdit(); return note(''); }
    if (!window.ghdb.hasToken()) return note('이 기기에 GitHub 토큰이 없어요');
    const y = window.scrollY;
    note('저장 중…');
    try {
        const byPath = {};
        for (const c of ch) {
            const t = st.data.turns.find(x => String(x.id) === c.id); if (!t) continue;
            const path = st.legacy ? roomPath(st.room) : monthPath(st.room, monthOf(t));
            (byPath[path] = byPath[path] || []).push(c);
        }
        const j = {};
        for (const path in byPath) j[path] = { fallback: null, mutate: cur => {
            for (const c of byPath[path]) {
                const t = cur && cur.turns.find(x => String(x.id) === c.id);
                if (!t) continue;
                const orig = textOf(t.data)[c.part], ed = Object.assign({}, t.edit || {});
                if (c.val === orig) delete ed[c.part]; else ed[c.part] = c.val;
                ed.at = new Date().toISOString();
                if (ed.q == null && ed.a == null && !ed.st) delete t.edit; else t.edit = ed;
            }
            return cur;
        } };
        const out = await (await R()).commit('케덕 백업: 글 고침 ' + ch.length + '곳', {}, j);
        endEdit(true);
        if (st.legacy) st.data = out[roomPath(st.room)];
        else {
            for (const path in out) { const m = path.split('/').pop().replace('.json', ''); st.mt[m] = out[path].turns; }
            st.data.turns = Object.values(st.mt).flat().sort((a, b) => tKey(a) < tKey(b) ? -1 : 1);
        }
        await render();
        window.scrollTo(0, y);
        note('고쳤어요 · ' + ch.length + '곳');
    } catch (er) { note('저장 실패: ' + (er.message || er)); }
}

export function init() {
    root = document.getElementById('cv'); main = root.querySelector('#cv-main');
    listen();
    fullCode().then(c => { FULL = c; }, () => {});
    root.querySelector('#cv-back').addEventListener('click', () => { st.room = null; st.data = null; st.open = null; render(); });
    root.querySelector('#cv-fab').addEventListener('click', e => { if (st.editing) work(e.currentTarget, '고친 글 저장 중…', saveEdit); else startEdit(); });
    root.querySelector('#cv-fabx').addEventListener('click', () => endEdit());
    root.addEventListener('toggle', e => {
        const d = e.target;
        if (d.classList.contains('cv-day')) { if (d.open) st.open.add(d.dataset.day); else st.open.delete(d.dataset.day); }
        if (d.classList.contains('cv-day') && d.open) {
            d.querySelectorAll('.cv-st').forEach(el => io ? io.observe(el) : drawStatus(el));
            if (st.editing) d.querySelectorAll('.cv-t p:not([contenteditable])').forEach(p => { p.dataset.orig = p.textContent; try { p.contentEditable = 'plaintext-only'; } catch (er) {} if (p.contentEditable !== 'plaintext-only') p.contentEditable = 'true'; });
        }
        if (d.classList.contains('cv-skins')) st.skinOpen = d.open;
        if (d.classList.contains('cv-mems')) { st.memOpen = d.open; if (d.open && !st.cm) loadCm().then(redrawMem, er => note('시온 기억을 못 불러왔어요: ' + (er.message || er))); }
    }, true);
    root.addEventListener('click', async e => {
        const room = e.target.closest('[data-room]');
        if (room) { st.room = room.dataset.room; st.data = null; st.open = null; st.cm = null; render(); window.scrollTo(0, 0); return; }
        const b = e.target.closest('[data-act]'); if (!b) return;
        const a = b.dataset.act;
        const again = async () => { const y = window.scrollY; await render(); window.scrollTo(0, y); };
        if (['mem', 'del-day'].includes(a)) e.preventDefault();   // 접는 줄 안 버튼: 펼치고 접히지 않게
        if (a === 'mem') return work(b, '시온 기억 저장 중…', () => toggleMem(b.dataset.v));
        if (a === 'month') return work(b, '불러오는 중…', async () => { await loadMonth(); await again(); });
        if (a === 'del-turn') { if (!confirm('이 턴(내 말 + 답 + 상태창)을 지울까요?')) return; return work(b, '지우는 중…', async () => { endEdit(true); await delTurns([b.dataset.v]); await again(); }); }
        if (a === 'del-day') { const ts = (st.groups && st.groups.get(b.dataset.v)) || []; if (!ts.length || !confirm(`${b.dataset.v} 의 ${ts.length}턴을 지울까요?`)) return; return work(b, '지우는 중…', async () => { endEdit(true); await delTurns(ts.map(t => t.id)); await again(); }); }
        if (a === 'del-room') { if (!confirm('이 방 백업을 전부 지울까요? (케덕에서 다시 보내면 다시 생겨요)')) return; return work(b, '지우는 중…', async () => { endEdit(true); await delRoom(); await render(); }); }
        try {
            if (a === 'skin-new') return skinForm();
            if (a === 'skin-edit') { const sk = allSkins().find(x => x.id === b.dataset.v); return skinForm(sk && { id: sk.id, name: sk.name, kind: sk.kind, code: sk.code, map: sk.map || {} }); }
            if (a === 'skin-cancel') { root.querySelector('#cv-skform').innerHTML = ''; return; }
            if (a === 'skin-save') return work(b, '상태창 저장 중…', async () => { await skinSave(b.closest('.cv-skf')); await again(); });
            if (a === 'skin-del') {
                const id = b.dataset.v, sk = allSkins().find(x => x.id === id);
                if (!confirm(`상태창 '${sk ? sk.name : ''}'을 지울까요?`)) return;
                return work(b, '지우는 중…', async () => { await saveIdx(cur => { cur.skins = (cur.skins || []).filter(x => x.id !== id); if (id === 'cave') cur.caveOff = true; return cur; }, '케덕 백업: 상태창 지움'); await again(); });
            }
        } catch (er) { return note('저장 실패: ' + (er.message || er)); }
        if (a === 'loader') note((await copy(loaderCode())) ? '복사했어요 · 북마크 주소에 붙여넣기' : '복사가 안 됐어요');
        if (a === 'full') { if (!FULL) return note('코드를 받는 중이에요 · 잠깐 뒤에 다시'); note((await copy(FULL)) ? '전체 코드를 복사했어요' : '복사가 안 됐어요'); }
        if (a === 'paste') {
            const ta = root.querySelector('#cv-paste');
            let pk; try { pk = JSON.parse(ta.value.trim()); } catch (er) { return note('케덕 백업 내용이 아니에요'); }
            return work(b, '케덕 백업 저장 중…', async () => { const r = await save(pk); ta.value = ''; note(`저장했어요 · 새로 ${r.added}턴${r.changed ? ` · 바뀐 ${r.changed}턴` : ''} · 중복 ${r.same}턴`); st.room = pk.uuid; st.data = null; st.open = null; await render(); });
        }
    });
    render();
}
