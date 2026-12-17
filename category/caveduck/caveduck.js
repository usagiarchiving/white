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
    return pickDate(w['날짜'] || w.date) || pickDate((d.inline_scene_context || {}).date) || pickDate((d.environment_state || {}).time) || pickDate(emoDate(t));
}
function storyDays(turns) {
    let last = '';
    const out = turns.map(t => { const d = storyDate(t); if (d) last = d; return d || last; });
    const first = out.find(Boolean) || '';
    return out.map((d, i) => d || first || dayOf(turns[i].at));
}
const storyTime = t => { const w = (t.data && t.data.player_widget_template_value) || {}; const m = /(\d{1,2}):(\d{2})/.exec(String(w['시간'] || (t.data && t.data.inline_scene_context || {}).time || emoDate(t))); return m ? m[1].padStart(2, '0') + ':' + m[2] : ''; };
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
const DONE = {};   // 방금 끝난 버튼: 1.5초 안에 또 눌린 건 무시 (끝나자마자 한 번 더 눌러 두 번 저장되는 것 막기)
async function work(btn, label, fn) {
    if (BUSY) { note('앞에 누른 게 아직 처리 중이에요 · 잠깐만요'); return; }
    const key = btn && btn.dataset ? (btn.dataset.act || btn.id || '') + '|' + (btn.dataset.v || '') : '';
    if (key && Date.now() - (DONE[key] || 0) < 1500) return;
    BUSY = true;
    const ld = root.querySelector('#cv-load');
    ld.querySelector('span').textContent = label || '저장 중…'; ld.hidden = false;
    root.classList.add('cv-busy');
    if (btn) btn.classList.add('busy');
    try { return await fn(); }
    catch (er) { note('실패: ' + (er && er.message || er)); }
    finally { BUSY = false; if (key) DONE[key] = Date.now(); ld.hidden = true; root.classList.remove('cv-busy'); if (btn && btn.isConnected) btn.classList.remove('busy'); }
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
    st.sdMap = new Map(st.data.turns.map((t, i) => [String(t.id), sd[i] || '날짜 없음']));
    if (!st.open) st.open = new Set(keys.slice(0, 1));
    unmountSkins();
    const hearts = st.data.hearts || {};
    const tools = (t, hasA) => `<button class="cv-ic cv-heart${hearts[t.id] ? ' on' : ''}" data-act="heart" data-v="${esc(t.id)}" aria-label="하트">${SVG.heart}</button>`
        + `<button class="cv-ic cv-del" data-act="del-turn" data-v="${esc(t.id)}" aria-label="이 턴 지우기">${SVG.trash}</button>`;
    main.innerHTML = toolsHtml() + memBox() + skinBar() + (keys.map(k => `
        <details class="cv-day" data-day="${esc(k)}"${st.open.has(k) ? ' open' : ''}><summary><b>${esc(k === '날짜 없음' ? k : kDate(k))}</b><span>${groups.get(k).length}턴</span><button class="cv-ic cv-del" data-act="del-day" data-v="${esc(k)}" aria-label="이 날 지우기">${SVG.trash}</button></summary>
        ${groups.get(k).map(t => { const x = view(t), hasQ = x.q && x.q.trim() !== '...'; return `
            ${hasQ ? `<div class="cv-t me" data-tid="${esc(t.id)}" data-part="q"><i><span>${esc(user)} · ${storyTime(t) || hm(t.at)}${t.edit && t.edit.q != null ? ' · 고침' : ''}</span>${tools(t)}</i><div class="cv-x">${fmt(x.q)}</div></div>` : ''}
            ${x.a ? `<div class="cv-t" data-tid="${esc(t.id)}" data-part="a"><i><span>${esc(x.name || char)}${x.greeting ? ' · 첫 인사' : ''}${t.edit && t.edit.a != null ? ' · 고침' : ''}${t.prev ? ' · 케덕에서 바뀐 적 있음' : ''}</span>${hasQ ? '' : tools(t)}</i><div class="cv-x">${fmt(x.a)}</div></div>` : ''}
            ${statusHtml(t) || emoHtml(x)}`; }).join('')}
        </details>`).join('') || '<p class="cv-empty">턴이 없어요</p>') +
        (moreMonths().length ? `<div class="cv-btns cv-more"><button class="sub" data-act="month">이전 달 불러오기 · ${esc(moreMonths()[0])}</button></div>` : '') +
        `<div class="cv-btns cv-roomdel"><button class="sub" data-act="del-room">이 방 백업 전부 지우기</button></div>`;
    if (st.pick) markPick();
    if (st.msel) markSel();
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

/* ---------------- 글 보기 서식 (보이는 것만 · 저장된 글은 그대로) ----------------
   *나레이션* → 별표 숨김 · "대사" → 굵게 · **굵게** · # 제목 · * 목록 · 줄마다 한 칸 띄움
   🗓 📍 … 로 시작하는 줄(케덕 상태창 쓰기 전 이모지 상태창) → 본문에서 빼고 접힌 상태창 칸으로 */
const EMO = /^\s*(🗓|💍|📍|👕|👥|💭|🔔|🚨|💕|❤|🔥|🔫|✏|📰|💘)/;
const clean = s => String(s || '').replace(/<!--[\s\S]*?-->/g, '').replace(/\{\{\s*img::[^}]*\}\}/gi, '').replace(/\r/g, '');
const emoLines = s => clean(s).split('\n').filter(l => EMO.test(l)).map(l => l.trim());
function emoDate(t) { const x = view(t); return emoLines(x.a).find(l => /^\s*🗓/.test(l)) || ''; }
function emoHtml(x) {
    const ls = emoLines(x.q).concat(emoLines(x.a));
    return ls.length ? `<details class="cv-emo"><summary>상태창</summary><div>${ls.map(l => `<p>${esc(l)}</p>`).join('')}</div></details>` : '';
}
const PLAIN = 'cvd_plain_talk';   // 따옴표 없는 줄도 대사로 볼지 (이 기기만)
let plainTalk = (() => { try { return localStorage.getItem(PLAIN) === '1'; } catch (e) { return false; } })();
const QO = '"“「『';
function inl(s) {
    return esc(s)
        .replace(/\*\*([^*\n]+?)\*\*/g, '<b>$1</b>')
        .replace(/\*([^*\n]+?)\*/g, '<span class="n">$1</span>')
        .replace(/(&quot;|“|「|『)(.*?)(&quot;|”|」|』)/g, '<b class="q">$1$2$3</b>');
}
function fmt(s) {
    const out = []; let ul = null, m;
    const flush = () => { if (ul) { out.push(`<ul>${ul.join('')}</ul>`); ul = null; } };
    for (let l of clean(s).split('\n')) {
        l = l.trim();
        if (!l || EMO.test(l)) continue;
        if (/^(-{3,}|\*{3,}|_{3,})$/.test(l)) { flush(); out.push('<hr>'); continue; }
        if ((m = /^[*\-•]\s+(.+)$/.exec(l))) { (ul = ul || []).push(`<li>${inl(m[1])}</li>`); continue; }
        flush();
        if ((m = /^(#{1,3})\s+(.+)$/.exec(l))) out.push(`<p class="h${m[1].length}">${inl(m[2])}</p>`);
        else if ((m = /^\*([^*]+)\*$/.exec(l))) out.push(`<p class="n">${inl(m[1])}</p>`);
        else if (QO.includes(l[0])) out.push(`<p class="d">${inl(l)}</p>`);
        else if (plainTalk && !/[*"“「『]/.test(l)) out.push(`<p class="d"><b class="q">${inl(l)}</b></p>`);
        else out.push(`<p>${inl(l)}</p>`);
    }
    flush();
    return out.join('');
}
// 내보내기 글: 원문 그대로 + 줄마다 한 칸 띄움 (이모지 상태창 줄은 붙여 둠)
function spaced(s) {
    const out = [];
    clean(s).split('\n').map(l => l.trim()).filter(Boolean).forEach(l => {
        if (EMO.test(l) && out.length && EMO.test(out[out.length - 1].split('\n').pop())) out[out.length - 1] += '\n' + l;
        else out.push(l);
    });
    return out.join('\n\n');
}
const snip = (s, n) => clean(s).replace(/\*+/g, '').replace(/\s+/g, ' ').trim().slice(0, n || 70);
const SVG = {
    trash: '<svg viewBox="0 0 24 24"><path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 12.5h9l1-12.5M10.2 10.5v6M13.8 10.5v6"/></svg>',
    heart: '<svg viewBox="0 0 24 24"><path d="M12 19.5s-7-4.3-7-9.6A3.9 3.9 0 0 1 12 7.6a3.9 3.9 0 0 1 7 2.3c0 5.3-7 9.6-7 9.6z"/></svg>'
};

/* ---------------- 찾기 · ♥ · 에피소드 ----------------
   찾기: 이 방 모든 달을 불러와 글 · 상태창 값에서 찾음 → 누르면 그 턴으로
   ♥ / 에피소드: 방 파일(minjung/caveduck/<uuid>.json)의 hearts {턴id:{k,d,x}} · eps [{id,title,from,to,k1,k2,d1,d2,n,memo}] */
function toolsHtml() {
    const h = Object.keys(st.data.hearts || {}).length, e = (st.data.eps || []).length;
    return `<div class="cv-tools">
        <form class="cv-search" data-form="search"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/></svg><input id="cv-q" type="search" enterkeyhint="search" autocomplete="off" placeholder="이 방 전체에서 찾기" value="${esc(st.q || '')}"></form>
        <div class="cv-pills">
            <button class="${st.pane === 'heart' ? 'on' : ''}" data-act="pane" data-v="heart"><span class="cv-hp">${SVG.heart}</span>${h}</button>
            <button class="${st.pane === 'ep' ? 'on' : ''}" data-act="pane" data-v="ep">에피소드 ${e}</button>
            <button class="${plainTalk ? 'on' : ''}" data-act="plain">따옴표 없는 줄도 대사</button>
        </div>
        <div class="cv-pane">${paneHtml()}</div></div>`;
}
function hitHtml(id, d, body) { return `<button class="cv-hit" data-act="jump" data-v="${esc(id)}"><i>${esc(d && d !== '날짜 없음' ? kDate(d) : '')}</i><span>${body}</span></button>`; }
function paneHtml() {
    if (st.pane === 'search') {
        const r = st.res || [];
        return `<div class="cv-ph"><b>‘${esc(st.q)}’ ${r.length}곳</b><button data-act="pane" data-v="">닫기</button></div>` + (r.length ? r.slice(0, 200).map(x => {
            const a = Math.max(0, x.i - 28), s = String(x.s);
            const cut = v => esc(v.replace(/\*+/g, '').replace(/\s+/g, ' '));
            return hitHtml(x.id, x.d, (a ? '…' : '') + cut(s.slice(a, x.i)) + '<mark>' + cut(s.slice(x.i, x.i + st.q.length)) + '</mark>' + cut(s.slice(x.i + st.q.length, x.i + st.q.length + 60)) + (x.part === 'st' ? ' <em>상태창</em>' : ''));
        }).join('') : '<p class="cv-hint">없어요</p>');
    }
    if (st.pane === 'heart') {
        const hs = Object.entries(st.data.hearts || {}).sort((a, b) => (b[1].k || '') < (a[1].k || '') ? -1 : 1);
        return `<div class="cv-ph"><b>하트 ${hs.length}개</b><button data-act="pane" data-v="">닫기</button></div>` + (hs.length ? hs.map(([id, h]) => hitHtml(id, h.d, esc(h.x || ''))).join('') : '<p class="cv-hint">턴 옆 하트를 누르면 여기 모여요</p>');
    }
    if (st.pane === 'ep') {
        const eps = st.data.eps || [];
        const mem = id => { const h = st.cm && st.cm.find(y => y.key === 'ep:' + id); return h ? 'on' : ''; };
        return `<div class="cv-ph"><b>에피소드 ${eps.length}개</b><button data-act="pane" data-v="">닫기</button></div>
            <div class="cv-btns"><button data-act="ep-new">${st.pick ? '만들기 취소' : '+ 턴 골라서 만들기'}</button></div>
            ${eps.map(ep => `<div class="cv-ep">
                <button class="cv-hit" data-act="jump" data-v="${esc(ep.from)}"><i>${esc(ep.d1 === ep.d2 ? kDate(ep.d1) : kDate(ep.d1) + ' ~ ' + kDate(ep.d2))} · ${ep.n}턴</i><span><b>${esc(ep.title)}</b>${ep.memo ? `<br><small>${esc(ep.memo)}</small>` : ''}</span></button>
                <div class="cv-epb"><button data-act="ep-copy" data-v="${esc(ep.id)}">글 복사</button><button data-act="ep-memo" data-v="${esc(ep.id)}">메모 · 이름</button><button class="${mem(ep.id)}" data-act="ep-mem" data-v="${esc(ep.id)}">${mem(ep.id) ? '시온 기억 ✓' : '시온 기억에 넣기'}</button><button class="cv-ic" data-act="ep-del" data-v="${esc(ep.id)}" aria-label="에피소드 지우기">${SVG.trash}</button></div>
            </div>`).join('')}
            ${st.copyBox ? `<textarea class="cv-copybox" readonly rows="6">${esc(st.copyBox)}</textarea>` : ''}
            <p class="cv-hint">에피소드는 턴 범위에 붙인 이름표예요 · 글은 그대로</p>`;
    }
    return '';
}
function redrawTools() {
    const old = root.querySelector('.cv-tools'); if (!old) return;
    const tmp = document.createElement('div'); tmp.innerHTML = toolsHtml();
    old.replaceWith(tmp.firstElementChild);
}
async function loadAll() { while (moreMonths().length) await loadMonth(); }
async function search(q) {
    st.q = q = q.trim();
    if (!q) { st.pane = null; return redrawTools(); }
    if (moreMonths().length) { await loadAll(); await render(); }
    const ql = q.toLowerCase(), res = [];
    for (const t of st.data.turns) {
        const x = view(t), v = stVal(t);
        const sv = Object.keys(v).map(k => k + ': ' + (typeof v[k] === 'object' ? JSON.stringify(v[k]) : v[k])).join(' · ');
        for (const [part, s] of [['a', x.a], ['q', x.q], ['st', sv]]) {
            const i = String(s || '').toLowerCase().indexOf(ql);
            if (i >= 0) { res.push({ id: t.id, part, d: st.sdMap.get(String(t.id)), s, i }); break; }
        }
    }
    st.res = res.reverse(); st.pane = 'search';
    redrawTools();
}
async function jump(id) {
    id = String(id);
    let el = root.querySelector(`.cv-t[data-tid="${CSS.escape(id)}"]`);
    if (!el && moreMonths().length) { await work(null, '불러오는 중…', async () => { await loadAll(); await render(); }); el = root.querySelector(`.cv-t[data-tid="${CSS.escape(id)}"]`); }
    if (!el) return note('그 턴을 못 찾았어요 (지워졌을 수 있어요)');
    const day = el.closest('.cv-day'); if (day && !day.open) day.open = true;
    requestAnimationFrame(() => {
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        root.querySelectorAll(`.cv-t[data-tid="${CSS.escape(id)}"]`).forEach(x => { x.classList.remove('flash'); void x.offsetWidth; x.classList.add('flash'); });
    });
}
async function saveRoom(fn, msg) {
    if (!window.ghdb.hasToken()) throw new Error('이 기기에 GitHub 토큰이 없어요');
    const p = roomPath(st.room), uuid = st.room;
    const out = await (await R()).commit(msg, {}, { [p]: { fallback: null, mutate: cur => { cur = cur || { uuid }; fn(cur); return cur; } } });
    st.data.hearts = out[p].hearts; st.data.eps = out[p].eps;
}
async function toggleHeart(id) {
    id = String(id);
    const t = st.data.turns.find(x => String(x.id) === id); if (!t) return;
    const on = !(st.data.hearts || {})[id], x = view(t);
    await saveRoom(cur => { cur.hearts = cur.hearts || {}; if (on) cur.hearts[id] = { k: tKey(t), d: st.sdMap.get(id) || '', x: snip(x.a || x.q) }; else delete cur.hearts[id]; }, `케덕 백업: 하트 ${on ? '♥' : '뺌'}`);
    root.querySelectorAll(`.cv-heart[data-v="${CSS.escape(id)}"]`).forEach(b => b.classList.toggle('on', on));
    redrawTools();
}
// 에피소드 만들기: 시작 턴 → 끝 턴 누르기 → 이름
function markPick() {
    root.querySelectorAll('.cv-t.pk').forEach(x => x.classList.remove('pk'));
    if (st.pick && st.pick.from) root.querySelectorAll(`.cv-t[data-tid="${CSS.escape(st.pick.from)}"]`).forEach(x => x.classList.add('pk'));
    root.classList.toggle('cv-picking', !!st.pick);
}
async function pickTurn(id) {
    if (!st.pick.from) { st.pick.from = id; markPick(); return note('이제 끝 턴을 눌러요'); }
    const byId = i => st.data.turns.find(x => String(x.id) === String(i));
    let a = byId(st.pick.from), b = byId(id);
    if (!a || !b) return;
    if (tKey(b) < tKey(a)) [a, b] = [b, a];
    const title = prompt('에피소드 이름', '');
    if (title == null || !title.trim()) { st.pick = null; markPick(); redrawTools(); return note(''); }
    const k1 = tKey(a), k2 = tKey(b), n = st.data.turns.filter(t => tKey(t) >= k1 && tKey(t) <= k2).length;
    const ep = { id: Date.now().toString(36), title: title.trim(), from: String(a.id), to: String(b.id), k1, k2, d1: st.sdMap.get(String(a.id)) || '', d2: st.sdMap.get(String(b.id)) || '', n, at: new Date().toISOString() };
    st.pick = null; markPick();
    await saveRoom(cur => { cur.eps = (cur.eps || []).filter(x => !(x.from === ep.from && x.to === ep.to)).concat(ep).sort((x, y) => x.k1 < y.k1 ? 1 : -1); }, '케덕 백업: 에피소드 ' + ep.title);
    st.pane = 'ep'; redrawTools();
    note(`에피소드 '${ep.title}' · ${n}턴`);
}
const epOf = id => (st.data.eps || []).find(x => x.id === id);
async function epTurns(ep) {
    const first = st.data.turns[0];
    if (moreMonths().length && (!first || tKey(first) > ep.k1)) await loadAll();
    return st.data.turns.filter(t => tKey(t) >= ep.k1 && tKey(t) <= ep.k2);
}
async function epText(ep) {
    const ts = await epTurns(ep);
    const days = storyDays(st.data.turns), dm = new Map(st.data.turns.map((t, i) => [t, days[i]]));
    const user = st.data.user || '나', char = st.data.char || '캐릭터', out = [`# ${ep.title}`, ''];
    let day = '';
    for (const t of ts) {
        const x = view(t), d = dm.get(t);
        if (d && d !== day) { day = d; out.push(`=== ${d} ===`, ''); }
        if (x.q && x.q.trim() !== '...') out.push(`[${user}]`, '', spaced(x.q), '');
        if (x.a) out.push(`[${x.name || char}]`, '', spaced(x.a), '');
        const v = stVal(t), ks = Object.keys(v).filter(k => v[k] != null && v[k] !== '');
        if (ks.length) out.push('[상태창]', ks.map(k => `${k}: ${typeof v[k] === 'object' ? JSON.stringify(v[k]) : v[k]}`).join('\n'), '');
    }
    return out.join('\n').trim() + '\n';
}
async function epMem(ep) {
    if (!st.cm) await loadCm();
    const key = 'ep:' + ep.id;
    if (st.cm.find(y => y.key === key)) { await putMem(key, null, ep.title); return redrawTools(); }
    // 턴 원문은 따로 두고, 시온이는 제목(+메모)만 늘 앎 → 얘기 나오면 원문 읽음
    await putTurns(key, await epTurns(ep), ep.title, ep.memo || '');
    redrawTools();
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
// 케덕 메모리 칸 → 넣을 수 있는 조각: 날짜 칸은 [시간] 줄마다 하나 · 이름 칸(관계 등)은 통째로 · [🔞]:3 같은 짧은 표시는 숨김
function ltmItems() {
    const out = [];
    for (const s of parseLtm(latestLtm())) {
        if (!s.d) { if (/^\s*\[[^\]]*\]\s*[:：]?\s*\S{0,8}\s*$/.test(s.text)) continue; out.push({ key: s.key, d: '', sec: s.title, title: s.title, text: s.text, whole: true }); continue; }
        let cur = null; const items = [];
        for (const l of s.lines) { const m = /^\s*\[(\d{1,2}:\d{2})\]/.exec(l); if (m || !cur) { cur = { time: m ? m[1] : '', lines: [] }; items.push(cur); } cur.lines.push(l); }
        items.forEach(it => { const text = it.lines.join('\n').trim(); if (text) out.push({ key: s.d + (it.time ? ' ' + it.time : ''), d: s.d, sec: s.d, title: s.d + (it.time ? ' ' + it.time : ''), text }); });
    }
    return out;
}
function memBox() {
    const items = ltmItems(), had = st.cm || null;   // 넣어 둔 것 (펼칠 때 불러옴)
    const btn = x => {
        if (!had) return '';
        const h = had.find(y => y.key === x.key), state = !h ? '' : h.text === x.text ? 'on' : 'diff';
        return `<button class="cv-mb ${state}" data-act="mem" data-v="${esc(x.key)}">${state === 'on' ? '넣음 ✓' : state === 'diff' ? '바뀜 · 다시' : '넣기'}</button>`;
    };
    const days = [...new Set(items.filter(x => x.d).map(x => x.d))].sort().reverse();
    const ltm = days.map(d => { const xs = items.filter(x => x.d === d); return `<details class="cv-mem" data-sec="${esc(d)}" data-d="${esc(d)}"><summary><b>${esc(kDate(d))}</b><span>${xs.length}개</span></summary>
            ${xs.map(x => `<div class="cv-mi"><p>${esc(x.text)}</p>${btn(x)}</div>`).join('')}</details>`; }).join('')
        + items.filter(x => x.whole).map(x => `<details class="cv-mem" data-sec="${esc(x.title)}"><summary><b>${esc(x.title)}</b><span>${x.text.split('\n').length}줄</span>${btn(x)}</summary><p>${esc(x.text)}</p></details>`).join('');
    const kind = x => x.type === 'turns' ? `턴 ${x.n || ''}개 · 얘기 나오면 원문 읽음` : String(x.key).startsWith('sel:') ? '고른 부분' : '케덕 메모리';
    const list = (had || []).slice().sort((a, b) => (b.at || '') < (a.at || '') ? -1 : 1);
    return `<details class="cv-box cv-mems"${st.memOpen ? ' open' : ''}><summary>시온 기억 <span class="cv-hint">· 고른 것만 갠홈 시온이가 기억해요</span></summary>
        ${had ? '' : '<p class="cv-hint">불러오는 중…</p>'}
        ${items.length ? `<div class="cv-mh"><b>케덕 메모리</b><span>시간마다 넣기 · 글을 꾹 눌러 드래그하면 고른 부분만</span></div>${ltm}` : ''}
        <div class="cv-mh"><b>턴 고르기</b><span>턴을 골라 넣으면 시온이는 제목만 늘 알고, 그 얘기가 나올 때만 원문을 읽어요</span></div>
        <div class="cv-btns"><button class="sub" data-act="msel">${st.msel ? '턴 고르기 그만' : '+ 턴 골라서 넣기'}</button></div>
        ${list.length ? `<div class="cv-mh"><b>넣은 기억 ${list.length}개</b></div>` + list.map(x => `<div class="cv-mi cv-had"><p><b>${esc(x.title || '')}</b> <small>${esc(kind(x))}${x.kw && x.kw.length ? ' · ' + esc(x.kw.join(', ')) : ''}</small><br>${esc(snip(x.memo || x.text || '', 90))}</p><button class="cv-ic" data-act="mem-del" data-v="${esc(x.key)}" aria-label="빼기">${SVG.trash}</button></div>`).join('') : ''}
    </details>`;
}
async function loadCm() {
    const L = await window.ghdb.repo().readJSON(LETTERS, {}).catch(() => ({}));
    st.cm = (L.cave_mem || []).filter(x => x && x.room === st.room);
}
async function toggleMem(key) {
    const sec = ltmItems().find(x => x.key === key); if (!sec) return;
    const h = st.cm.find(y => y.key === key), off = h && h.text === sec.text;
    await putMem(key, off ? null : { type: 'ltm', d: sec.d, title: sec.title, text: sec.text }, sec.title);
    redrawMem();
}
// 시온 기억(letters.json cave_mem)에 넣기/빼기 · entry 가 null 이면 뺌
// 턴 기억(type turns)은 원문을 mem.json 에 따로 (letters.json 은 가볍게 · letter.py 가 얘기 나올 때만 읽음)
const MEMF = 'minjung/caveduck/mem.json';
async function putMem(key, entry, title, full) {
    if (!window.ghdb.hasToken()) throw new Error('이 기기에 GitHub 토큰이 없어요');
    const room = st.room, char = st.data.char || '', at = new Date().toISOString();
    const old = (st.cm || []).find(y => y.key === key);
    const j = {};
    if (full != null || (old && old.type === 'turns')) j[MEMF] = { fallback: { items: {} }, mutate: cur => {
        cur = cur && cur.items ? cur : { items: {} };
        if (full != null && entry) cur.items[room + '|' + key] = { text: full, at }; else delete cur.items[room + '|' + key];
        return cur;
    } };
    j[LETTERS] = { fallback: {}, mutate: cur => {
        cur = cur || {};
        const same = x => x && x.room === room && (x.key === key || (entry && (entry.type === 'turns'
            ? x.type === 'turns' && (x.ids || []).join(',') === (entry.ids || []).join(',')
            : x.type !== 'turns' && String(x.text || '').trim() === String(entry.text || '').trim())));
        const list = (cur.cave_mem || []).filter(x => !same(x));   // 같은 글 · 같은 턴들이면 새로 쌓지 않고 바꿔 넣음
        if (entry) list.push(Object.assign({ room, char, key, at }, entry));
        cur.cave_mem = list.sort((a, b) => (a.d || '9') < (b.d || '9') ? -1 : 1);
        return cur;
    } };
    const out = await window.ghdb.repo().commit(`케덕 기억 ${entry ? '넣음' : '뺌'} ${title}`, {}, j);
    st.cm = (out[LETTERS].cave_mem || []).filter(x => x && x.room === room);
    note(entry ? `시온 기억에 넣었어요 · ${title}` : `뺐어요 · ${title}`);
}
function redrawMem() {
    const old = root.querySelector('.cv-mems'); if (!old) return;
    const opened = [...old.querySelectorAll('.cv-mem[open]')].map(d => d.dataset.sec);
    const tmp = document.createElement('div'); tmp.innerHTML = memBox();
    const nw = tmp.firstElementChild; if (!nw) return;
    nw.querySelectorAll('.cv-mem').forEach(d => { if (opened.includes(d.dataset.sec)) d.open = true; });
    old.replaceWith(nw);
}
// 드래그로 고른 케덕 메모리 글 → 그 부분만
let memSel = null;
function memSelWatch() {
    const s = getSelection(), b = root && root.querySelector('#cv-selmem'); if (!b) return;
    const t = s.rangeCount ? s.toString().trim() : '';
    const sec = t && s.anchorNode && s.anchorNode.parentElement && s.anchorNode.parentElement.closest('.cv-mems [data-sec]');
    if (t && sec && st.cm) { memSel = { text: t, sec: sec.dataset.sec, d: sec.dataset.d || '' }; b.hidden = false; }
    else if (!t) { memSel = null; b.hidden = true; }
}
async function memSelPut() {
    if (!memSel) return;
    const x = memSel, title = (x.d ? x.d : x.sec) + ' 일부';
    await putMem('sel:' + Date.now().toString(36), { type: 'ltm', d: x.d, title, text: x.text }, title);
    getSelection().removeAllRanges(); memSel = null; root.querySelector('#cv-selmem').hidden = true;
    redrawMem();
}
// 턴 골라 넣기: 누를 때마다 골라짐/빠짐 → 아래 막대에서 넣기
function markSel() {
    root.querySelectorAll('.cv-t.sel').forEach(x => x.classList.remove('sel'));
    if (st.msel) st.msel.forEach(id => root.querySelectorAll(`.cv-t[data-tid="${CSS.escape(id)}"]`).forEach(x => x.classList.add('sel')));
    root.classList.toggle('cv-msel', !!st.msel);
    const bar = root.querySelector('#cv-selbar');
    bar.hidden = !st.msel;
    if (st.msel) bar.querySelector('span').textContent = st.msel.size ? `${st.msel.size}턴 골랐어요` : '넣을 턴을 눌러요';
}
function turnsText(ts) {
    const days = storyDays(st.data.turns), dm = new Map(st.data.turns.map((t, i) => [t, days[i]]));
    const user = st.data.user || '나', char = st.data.char || '캐릭터', out = [];
    let day = '';
    for (const t of ts) {
        const x = view(t), d = dm.get(t);
        if (d && d !== day) { day = d; out.push(`=== ${d} ===`, ''); }
        if (x.q && x.q.trim() !== '...') out.push(`[${user}]`, '', spaced(x.q), '');
        if (x.a) out.push(`[${x.name || char}]`, '', spaced(x.a), '');
        const v = stVal(t), ks = Object.keys(v).filter(k => v[k] != null && v[k] !== '');
        if (ks.length) out.push('[상태창]', ks.map(k => `${k}: ${typeof v[k] === 'object' ? JSON.stringify(v[k]) : v[k]}`).join('\n'), '');
    }
    return out.join('\n').trim() + '\n';
}
const kwOf = s => [...new Set(String(s || '').split(/[,\s·/]+/).map(w => w.trim()).filter(w => w.length >= 2))].slice(0, 12);
// 제목(늘 아는 한 줄) · 떠올릴 단어(대화에 나오면 원문 읽음) 묻고 넣기
async function putTurns(key, ts, defTitle, memo) {
    if (!ts.length) return;
    const title = prompt('기억 제목 (시온이가 늘 아는 한 줄)', defTitle || ''); if (title == null || !title.trim()) return;
    const kw = prompt('떠올릴 단어 (쉼표로 · 대화에 이 단어나 그 날짜가 나오면 시온이가 이 턴들 원문을 읽어요)', kwOf(title).join(', ')); if (kw == null) return;
    const days = storyDays(st.data.turns), dm = new Map(st.data.turns.map((t, i) => [t, days[i]]));
    const ds = ts.map(t => dm.get(t)).filter(d => d && d !== '날짜 없음').sort();
    await putMem(key, { type: 'turns', d: ds[0] || '', d2: ds[ds.length - 1] || '', title: title.trim(), memo: memo || '', kw: kwOf(kw), n: ts.length, ids: ts.map(t => String(t.id)) }, title.trim(), turnsText(ts));
}
async function mselPut() {
    const ts = st.data.turns.filter(t => st.msel.has(String(t.id)));
    if (!ts.length) return note('넣을 턴을 먼저 눌러 주세요');
    if (!st.cm) await loadCm();
    const before = st.cm.length;
    await putTurns('t:' + Date.now().toString(36), ts, snip(view(ts[0]).a || view(ts[0]).q, 24));
    if (st.cm.length !== before) { st.msel = null; markSel(); redrawMem(); }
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
        j[roomPath(uuid)] = { fallback: null, mutate: cur => { cur.turns = (cur.turns || []).filter(t => !ids.includes(String(t.id))); if (cur.hearts) ids.forEach(i => delete cur.hearts[i]); const d = storyDays(cur.turns).filter(Boolean).sort(); total = { count: cur.turns.length, first: d[0] || '', last: d[d.length - 1] || '' }; return cur; } };
    } else {
        for (const m in byPath) j[monthPath(uuid, m)] = { fallback: null, mutate: cur => {
            cur = cur || { turns: [] }; cur.turns = (cur.turns || []).filter(t => !byPath[m].includes(String(t.id)));
            const d = storyDays(cur.turns).filter(Boolean).sort(); sums[m] = { count: cur.turns.length, first: d[0] || '', last: d[d.length - 1] || '' };
            return cur;
        } };
        j[roomPath(uuid)] = { fallback: null, mutate: cur => {
            cur = cur || { uuid }; cur.months = Object.assign({}, cur.months || {}, sums); if (cur.hearts) ids.forEach(i => delete cur.hearts[i]);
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
    st.data.hearts = out[roomPath(uuid)].hearts;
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
   떠 있는 ✎ → 펼친 날의 글이 그 자리에서 원문(별표 · 따옴표 보임)으로 바뀜 → 고치고 ✓ 저장 (스크롤 그대로)
   키보드 위 툴바: 되돌리기 · 굵게(**) · 나레이션(*) · 대사("") · 보통 · 제목(#) · 목록(*) · 줄 지우기 — 글자 기호로만 넣음 (드림홈에 글로 넘기기 좋게)
   고친 글은 turn.edit 에 (케덕 원본 data 는 그대로 · 케덕에서 다시 받아도 내 고침 유지) */
function rawOf(el) {
    const w = el.closest('.cv-t'), t = w && st.data.turns.find(x => String(x.id) === w.dataset.tid);
    return t ? (view(t)[w.dataset.part] || '') : '';
}
function editable(el) {
    const raw = rawOf(el);
    el.dataset.orig = raw; el.textContent = raw;
    try { el.contentEditable = 'plaintext-only'; } catch (e) {}
    if (el.contentEditable !== 'plaintext-only') el.contentEditable = 'true';
    el.spellcheck = false;
}
function startEdit() {
    const xs = [...root.querySelectorAll('.cv-day[open] .cv-t .cv-x')];
    if (!xs.length) return note('고칠 글이 없어요 · 날짜를 펼쳐 주세요');
    if (st.pick) { st.pick = null; markPick(); }
    if (st.msel) { st.msel = null; markSel(); }
    xs.forEach(editable);
    root.classList.add('cv-editing');
    st.editing = true;
    root.querySelector('#cv-fab').classList.add('on');
    root.querySelector('#cv-fabx').hidden = false;
    note('글을 눌러서 바로 고치고 ✓');
}
function endEdit(keep) {
    if (!st.editing) return;
    root.querySelectorAll('.cv-t .cv-x[contenteditable]').forEach(el => { el.innerHTML = fmt(keep ? el.innerText : el.dataset.orig); el.removeAttribute('contenteditable'); delete el.dataset.orig; });
    root.classList.remove('cv-editing');
    st.editing = false;
    root.querySelector('#cv-fab').classList.remove('on');
    root.querySelector('#cv-fabx').hidden = true;
    kbShow(false);
}
const valOf = el => flat(el).replace(/\u00a0/g, ' ').replace(/\n$/, '');
async function saveEdit() {
    if (!st.editing) return;
    const ch = [];
    root.querySelectorAll('.cv-t .cv-x[contenteditable]').forEach(el => {
        const val = valOf(el);
        if (val !== el.dataset.orig) { const w = el.closest('.cv-t'); ch.push({ id: w.dataset.tid, part: w.dataset.part, val }); }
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

/* ---- 키보드 위 툴바 ----
   글 위치는 글자 수로 셈 (줄바꿈이 <br> 이든 \n 이든 같게) · 바꿀 때는 insertText 로 넣어 되돌리기가 먹게 */
function segs(el) {
    const out = [];
    (function walk(n) {
        for (const c of n.childNodes) {
            if (c.nodeType === 3) out.push({ n: c, len: c.data.length });
            else if (c.nodeName === 'BR') out.push({ n: c, len: 1, br: 1 });
            else if (c.nodeType === 1) { if (/^(DIV|P)$/.test(c.nodeName) && out.length) out.push({ n: c, len: 1, blk: 1 }); walk(c); }
        }
    })(el);
    return out;
}
const flat = el => segs(el).map(x => x.br || x.blk ? '\n' : x.n.data).join('');
function offOf(el, node, off) {
    const r = document.createRange(); r.selectNodeContents(el); r.setEnd(node, off);
    const d = document.createElement('div'); d.appendChild(r.cloneContents());
    return flat(d).length;
}
function pointAt(el, off) {
    for (const x of segs(el)) {
        if (x.br || x.blk) { if (off === 0) return x.blk ? [x.n, 0] : [x.n.parentNode, [...x.n.parentNode.childNodes].indexOf(x.n)]; off -= 1; continue; }
        if (off <= x.len) return [x.n, off];
        off -= x.len;
    }
    return [el, el.childNodes.length];
}
function setSel(el, a, b) {
    const r = document.createRange(), p = pointAt(el, a), q = pointAt(el, b);
    r.setStart(p[0], p[1]); r.setEnd(q[0], q[1]);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
}
function getSel(el) {
    const s = getSelection(); if (!s.rangeCount) return null;
    const r = s.getRangeAt(0); if (!el.contains(r.startContainer) || !el.contains(r.endContainer)) return null;
    return [offOf(el, r.startContainer, r.startOffset), offOf(el, r.endContainer, r.endOffset)];
}
function putText(el, a, b, txt) {
    const before = flat(el);
    setSel(el, a, b);
    let ok = false;
    try { ok = txt ? document.execCommand('insertText', false, txt) : document.execCommand('delete'); } catch (e) {}
    if (!ok || flat(el) === before && before.slice(a, b) !== txt) el.textContent = before.slice(0, a) + txt + before.slice(b);
}
const NARR = /^\*[^*].*\*$|^\*\*$/, TALK = /^["“「『].*["”」』]$/;
function core(l) {
    let m; l = l.trim().replace(/^#{1,3}\s+/, '').replace(/^[\-•]\s+/, '').replace(/^\*\s+/, '');
    if ((m = /^\*([^*]+)\*$/.exec(l))) return m[1].trim();
    if ((m = /^["“「『](.*)["”」』]$/.exec(l))) return m[1].trim();
    return l;
}
let kbEl = null, kbRange = null;
function kbDo(k) {
    const el = kbEl; if (!el || !el.isConnected) return;
    if (document.activeElement !== el) { el.focus(); if (kbRange) { const s = getSelection(); s.removeAllRanges(); s.addRange(kbRange); } }
    if (k === 'undo' || k === 'redo') { try { document.execCommand(k); } catch (e) {} return; }
    const full = flat(el), sel = getSel(el) || [full.length, full.length];
    let [a, b] = sel;
    if (k === 'b') {
        if (a === b) return note('굵게 할 글을 먼저 골라 주세요');
        while (a < b && /\s/.test(full[a])) a++;
        while (b > a && /\s/.test(full[b - 1])) b--;
        const t = full.slice(a, b), m = /^\*\*([\s\S]+)\*\*$/.exec(t), nt = m ? m[1] : `**${t}**`;
        putText(el, a, b, nt); setSel(el, a, a + nt.length); return;
    }
    // 줄 단위: 커서가 있는 줄 (여러 줄 골랐으면 그 줄들)
    const ls = full.lastIndexOf('\n', a - 1) + 1;
    let le = full.indexOf('\n', b > a && full[b - 1] === '\n' ? b - 1 : b); if (le < 0) le = full.length;
    if (k === 'del') {
        const [x, y] = le < full.length ? [ls, le + 1] : ls > 0 ? [ls - 1, le] : [ls, le];
        putText(el, x, y, ''); setSel(el, Math.min(x, flat(el).length), Math.min(x, flat(el).length)); return;
    }
    const lines = full.slice(ls, le).split('\n'), has = lines.filter(l => l.trim());
    let f;
    if (k === 'n') f = has.every(l => NARR.test(l.trim())) ? core : l => `*${core(l)}*`;
    else if (k === 'd') f = has.every(l => TALK.test(l.trim())) ? core : l => `"${core(l)}"`;
    else if (k === 'p') f = core;
    else if (k === 'h') { const lv = (/^(#{1,3})\s/.exec(has[0] || '') || ['', ''])[1].length; f = l => { const r = l.trim().replace(/^#{1,3}\s+/, ''); return lv >= 3 ? r : '#'.repeat(lv + 1) + ' ' + r; }; }
    else if (k === 'l') f = has.every(l => /^[*\-•]\s+/.test(l.trim())) ? l => l.trim().replace(/^[*\-•]\s+/, '') : l => '* ' + l.trim().replace(/^#{1,3}\s+/, '');
    if (!f) return;
    const nt = lines.map(l => l.trim() ? f(l) : l).join('\n');
    if (nt === full.slice(ls, le)) return;
    putText(el, ls, le, nt); setSel(el, ls, ls + nt.length);
}
function kbPlace() {
    const kb = root && root.querySelector('#cv-kb'); if (!kb || kb.hidden) return;
    const vv = window.visualViewport;
    if (!vv) { kb.style.top = ''; kb.style.bottom = '0px'; return; }
    kb.style.bottom = 'auto';
    kb.style.top = Math.round(vv.offsetTop + vv.height - kb.offsetHeight) + 'px';
}
function kbShow(on) {
    const kb = root && root.querySelector('#cv-kb'); if (!kb) return;
    kb.hidden = !on; root.classList.toggle('cv-kbon', on);
    if (on) kbPlace();
}
function kbInit() {
    const kb = root.querySelector('#cv-kb');
    ['pointerdown', 'mousedown'].forEach(ev => kb.addEventListener(ev, e => e.preventDefault()));   // 누를 때 글에서 커서 안 빠지게
    kb.addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) kbDo(b.dataset.k); });
    const sm = root.querySelector('#cv-selmem'); ['pointerdown', 'mousedown'].forEach(ev => sm.addEventListener(ev, e => e.preventDefault()));
    root.addEventListener('focusin', e => { const el = e.target.closest && e.target.closest('.cv-x[contenteditable]'); if (el) { kbEl = el; kbShow(true); } });
    root.addEventListener('focusout', () => setTimeout(() => { const a = document.activeElement; if (!(a && a.closest && a.closest('.cv-x[contenteditable]'))) kbShow(false); }, 120));
    if (kbInit.once) return; kbInit.once = true;   // 문서 · 화면 크기 듣기는 한 번만 (메뉴 다시 들어와도)
    document.addEventListener('selectionchange', () => { if (root && root.isConnected) memSelWatch(); });
    document.addEventListener('selectionchange', () => {
        const s = getSelection(); if (!s.rangeCount || !kbEl) return;
        const r = s.getRangeAt(0); if (kbEl.contains(r.startContainer)) kbRange = r.cloneRange();
    });
    if (window.visualViewport) { visualViewport.addEventListener('resize', kbPlace); visualViewport.addEventListener('scroll', kbPlace); }
}

export function init() {
    root = document.getElementById('cv'); main = root.querySelector('#cv-main');
    listen();
    kbInit();
    fullCode().then(c => { FULL = c; }, () => {});
    root.querySelector('#cv-back').addEventListener('click', () => { st.room = null; st.data = null; st.open = null; st.pane = null; st.q = ''; st.res = null; st.pick = null; st.msel = null; markPick(); markSel(); render(); });
    root.querySelector('#cv-fab').addEventListener('click', e => { if (st.editing) work(e.currentTarget, '고친 글 저장 중…', saveEdit); else startEdit(); });
    root.querySelector('#cv-fabx').addEventListener('click', () => endEdit());
    root.addEventListener('submit', e => {
        if (!e.target.matches('[data-form="search"]')) return;
        e.preventDefault();
        if (st.editing) return note('고치는 중이에요 · ✓ 저장이나 ✕ 하고 찾아 주세요');
        const q = e.target.querySelector('input').value;
        document.activeElement && document.activeElement.blur();
        work(null, '찾는 중…', () => search(q));
    });
    root.addEventListener('toggle', e => {
        const d = e.target;
        if (d.classList.contains('cv-day')) { if (d.open) st.open.add(d.dataset.day); else st.open.delete(d.dataset.day); }
        if (d.classList.contains('cv-day') && d.open) {
            d.querySelectorAll('.cv-st').forEach(el => io ? io.observe(el) : drawStatus(el));
            if (st.editing) d.querySelectorAll('.cv-t .cv-x:not([contenteditable])').forEach(editable);
        }
        if (d.classList.contains('cv-skins')) st.skinOpen = d.open;
        if (d.classList.contains('cv-mems')) { st.memOpen = d.open; if (d.open && !st.cm) loadCm().then(redrawMem, er => note('시온 기억을 못 불러왔어요: ' + (er.message || er))); }
    }, true);
    root.addEventListener('click', async e => {
        const room = e.target.closest('[data-room]');
        if (room) { st.room = room.dataset.room; st.data = null; st.open = null; st.cm = null; st.pane = null; st.q = ''; st.res = null; st.pick = null; st.msel = null; markSel(); render(); window.scrollTo(0, 0); return; }
        const b = e.target.closest('[data-act]');
        if (st.msel && !b) { const tEl = e.target.closest('.cv-t'); if (tEl) { const id = tEl.dataset.tid; st.msel.has(id) ? st.msel.delete(id) : st.msel.add(id); markSel(); } return; }
        if (st.pick && !b) { const tEl = e.target.closest('.cv-t'); if (tEl) return work(null, '저장 중…', () => pickTurn(tEl.dataset.tid)); return; }
        if (!b) return;
        const a = b.dataset.act;
        const again = async () => { const y = window.scrollY; await render(); window.scrollTo(0, y); };
        if (['mem', 'del-day'].includes(a)) e.preventDefault();   // 접는 줄 안 버튼: 펼치고 접히지 않게
        if (st.editing && ['msel', 'heart', 'pane', 'plain', 'jump', 'ep-new', 'ep-copy', 'ep-memo', 'ep-mem', 'ep-del'].includes(a)) return note('고치는 중이에요 · ✓ 저장이나 ✕ 하고 눌러 주세요');
        if (a === 'msel') {
            if (st.msel) { st.msel = null; markSel(); return redrawMem(); }
            if (st.pick) { st.pick = null; markPick(); }
            st.msel = new Set(); markSel(); redrawMem();
            const first = root.querySelector('.cv-day[open] .cv-t'); if (first) first.scrollIntoView({ block: 'center', behavior: 'smooth' });
            return note('넣을 턴을 하나씩 눌러요 (여러 개 가능 · 날짜 펼쳐서)');
        }
        if (a === 'msel-put') return work(b, '시온 기억 저장 중…', mselPut);
        if (a === 'msel-off') { st.msel = null; markSel(); redrawMem(); return note(''); }
        if (a === 'selmem') return work(b, '시온 기억 저장 중…', memSelPut);
        if (a === 'mem-del') { const x = (st.cm || []).find(y => y.key === b.dataset.v); if (!x || !confirm(`'${x.title}' 을 시온 기억에서 뺄까요?`)) return; return work(b, '빼는 중…', async () => { await putMem(x.key, null, x.title); redrawMem(); redrawTools(); }); }
        if (a === 'heart') return work(b, '저장 중…', () => toggleHeart(b.dataset.v));
        if (a === 'pane') {
            st.pane = st.pane === b.dataset.v ? null : (b.dataset.v || null); st.copyBox = null;
            if (!st.pane && st.pick) { st.pick = null; markPick(); }
            if (st.pane === 'ep' && !st.cm) return work(b, '불러오는 중…', async () => { await loadCm().catch(() => { st.cm = []; }); redrawTools(); });
            return redrawTools();
        }
        if (a === 'plain') { plainTalk = !plainTalk; try { localStorage.setItem(PLAIN, plainTalk ? '1' : '0'); } catch (er) {} return again(); }
        if (a === 'jump') return jump(b.dataset.v);
        if (a === 'ep-new') {
            if (st.pick) { st.pick = null; markPick(); redrawTools(); return note(''); }
            st.pick = {}; markPick(); redrawTools(); return note('에피소드 시작 턴을 눌러요 (아무 데나)');
        }
        const ep = b.dataset.v && epOf(b.dataset.v);
        if (a === 'ep-copy' && ep) return work(b, '글 모으는 중…', async () => {
            const n0 = st.data.turns.length, t = await epText(ep), ok = await copy(t);
            st.copyBox = ok ? null : t;
            if (st.data.turns.length !== n0) await again(); else redrawTools();
            note(ok ? `복사했어요 · ${ep.title} (${ep.n}턴)` : '자동 복사가 막혔어요 · 아래 칸을 꾹 눌러 전체 선택 → 복사');
        });
        if (a === 'ep-memo' && ep) {
            const title = prompt('에피소드 이름', ep.title); if (title == null) return;
            const memo = prompt('메모 (시온 기억에 넣으면 제목 옆에 늘 붙는 한 줄)', ep.memo || ''); if (memo == null) return;
            return work(b, '저장 중…', async () => { await saveRoom(cur => { const e = (cur.eps || []).find(x => x.id === ep.id); if (e) { e.title = title.trim() || e.title; e.memo = memo.trim(); } }, '케덕 백업: 에피소드 고침'); redrawTools(); });
        }
        if (a === 'ep-mem' && ep) return work(b, '시온 기억 저장 중…', () => epMem(ep));
        if (a === 'ep-del' && ep) { if (!confirm(`에피소드 '${ep.title}'을 지울까요? (턴은 그대로)`)) return; return work(b, '지우는 중…', async () => { await saveRoom(cur => { cur.eps = (cur.eps || []).filter(x => x.id !== ep.id); }, '케덕 백업: 에피소드 지움'); redrawTools(); }); }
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
