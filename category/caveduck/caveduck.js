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
const tKey = t => { const s = kst(t.at); return (s || '9999') + '|' + String(t.id).padStart(16, '0'); };

/* ---------------- 저장 (합치기) ---------------- */
async function save(pk) {
    if (!pk || pk.type !== 'cvd-data' || !UUID.test(pk.uuid || '') || !Array.isArray(pk.turns)) throw new Error('케덕 백업 내용이 아니에요');
    if (!window.ghdb || !window.ghdb.hasToken()) throw new Error('이 기기에 GitHub 토큰이 없어요');
    const now = new Date().toISOString();
    let res = { added: 0, changed: 0, same: 0 }, sum = {};
    const j = {};
    j[roomPath(pk.uuid)] = {
        fallback: null,
        mutate(cur) {
            cur = cur || { uuid: pk.uuid, turns: [] };
            res = { added: 0, changed: 0, same: 0 };
            const byId = new Map(cur.turns.map(t => [String(t.id), t]));
            for (const n of pk.turns) {
                if (n == null || n.id == null || !n.data) continue;
                if (n.data.player_widget_template) {   // 상태창 틀(HTML)은 방에 하나만 (예전 북마클릿이 보낸 것 대비)
                    if (!pk.widget) pk.widget = { template: n.data.player_widget_template, labels: n.data.player_widget_template_labels || null };
                    n.data = Object.assign({}, n.data); delete n.data.player_widget_template; delete n.data.player_widget_template_labels;
                }
                const o = byId.get(String(n.id));
                if (o && o.data && o.data.player_widget_template) { delete o.data.player_widget_template; delete o.data.player_widget_template_labels; }   // 예전에 틀째 저장한 턴
                if (!o) { byId.set(String(n.id), { id: n.id, at: n.at || '', data: n.data, got: now }); res.added++; continue; }
                if (JSON.stringify(o.data) === JSON.stringify(n.data)) { res.same++; if (!o.at && n.at) o.at = n.at; continue; }
                // 케덕에서 고치거나 다시 뽑은 턴 → 새 것으로, 예전 것은 남겨 둠 (최근 3개)
                o.prev = [{ data: o.data, got: o.got }].concat(o.prev || []).slice(0, 3);
                o.data = n.data; o.got = now; if (n.at) o.at = n.at; res.changed++;
            }
            cur.turns = [...byId.values()].sort((a, b) => tKey(a) < tKey(b) ? -1 : 1);
            if (pk.charName) cur.char = pk.charName;
            if (pk.userName) cur.user = pk.userName;
            if (pk.url) cur.url = pk.url;
            if (pk.widget && pk.widget.template) cur.widget = pk.widget;
            cur.updated_at = now;
            const days = cur.turns.map(t => dayOf(t.at)).filter(Boolean);
            sum = { count: cur.turns.length, first: days[0] || '', last: days[days.length - 1] || '' };
            return cur;
        }
    };
    j[IDX] = {
        fallback: { rooms: {} },
        mutate(cur) {
            cur = cur || {}; cur.rooms = cur.rooms || {};
            const r = cur.rooms[pk.uuid] = Object.assign({}, cur.rooms[pk.uuid] || {});
            if (pk.charName) r.char = pk.charName;
            if (pk.url) r.url = pk.url;
            Object.assign(r, sum, { at: now });   // 방 파일을 먼저 합친 뒤라 턴 수 · 날짜 범위가 들어 있음
            return cur;
        }
    };
    await window.ghdb.repo().commit('케덕 백업 ' + (pk.charName || pk.uuid.slice(0, 8)), {}, j);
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
        try {
            const r = await save(e.data);
            reply(Object.assign({ type: 'cvd-saved' }, r));
            note(`저장했어요 · 새로 ${r.added}턴${r.changed ? ` · 바뀐 ${r.changed}턴` : ''} · 중복 ${r.same}턴`);
            st.room = e.data.uuid; st.data = null; render();
        } catch (er) {
            reply({ type: 'cvd-error', msg: er.message || String(er) });
            note('저장 실패: ' + (er.message || er));
        } finally { window.__cvdBusy = false; }
    });
    // 북마클릿이 연 창이면 먼저 '준비됐어요'
    try { if (window.opener) window.opener.postMessage({ type: 'cvd-ready' }, 'https://caveduck.io'); } catch (e) {}
}
function note(t) { const m = root.querySelector('#cv-msg'); m.hidden = !t; m.textContent = t || ''; }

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
    if (!st.room) {
        title.textContent = '케덕 백업';
        main.innerHTML = '<p class="cv-empty">불러오는 중…</p>';
        st.idx = await window.ghdb.repo().readJSON(IDX, { rooms: {} }).catch(() => ({ rooms: {} }));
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
    title.textContent = (st.idx && st.idx.rooms[st.room] && st.idx.rooms[st.room].char) || '케덕 백업';
    if (!st.data) {
        main.innerHTML = '<p class="cv-empty">불러오는 중…</p>';
        const want = st.room;
        const d = await window.ghdb.repo().readJSON(roomPath(want), null).catch(() => null);
        if (st.room !== want) return;
        st.data = d || { turns: [] };
        if (d && d.char) title.textContent = d.char;
    }
    const user = st.data.user || '나', char = st.data.char || '캐릭터';
    const groups = new Map();
    for (const t of st.data.turns) { const k = dayOf(t.at) || '날짜 없음'; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(t); }
    const keys = [...groups.keys()].reverse();   // 최근 날짜가 위
    main.innerHTML = keys.map((k, i) => `
        <details class="cv-day"${i === 0 ? ' open' : ''}><summary><b>${esc(k === '날짜 없음' ? k : kDate(k))}</b><span>${groups.get(k).length}턴</span></summary>
        ${groups.get(k).map(t => { const x = textOf(t.data); return `
            ${x.q && x.q.trim() !== '...' ? `<div class="cv-t me"><i>${esc(user)} · ${hm(t.at)}</i><p>${esc(x.q)}</p></div>` : ''}
            ${x.a ? `<div class="cv-t"><i>${esc(x.name || char)}${x.greeting ? ' · 첫 인사' : ''}${t.prev ? ' · 고친 적 있음' : ''}</i><p>${esc(x.a)}</p></div>` : ''}
            ${statusHtml(t.data)}`; }).join('')}
        </details>`).join('') || '<p class="cv-empty">턴이 없어요</p>';
}

// 상태창: 케덕이 따로 준 값(player_widget_template_value) 그대로 · 접어서
function statusHtml(d) {
    const v = d && d.player_widget_template_value;
    if (!v || typeof v !== 'object' || !Object.keys(v).length) return '';
    return `<details class="cv-st"><summary>상태창</summary><dl>${Object.entries(v).map(([k, x]) => `<dt>${esc(k)}</dt><dd>${esc(typeof x === 'string' ? x : JSON.stringify(x))}</dd>`).join('')}</dl></details>`;
}

export function init() {
    root = document.getElementById('cv'); main = root.querySelector('#cv-main');
    listen();
    fullCode().then(c => { FULL = c; }, () => {});
    root.querySelector('#cv-back').addEventListener('click', () => { st.room = null; st.data = null; render(); });
    root.addEventListener('click', async e => {
        const room = e.target.closest('[data-room]');
        if (room) { st.room = room.dataset.room; st.data = null; render(); window.scrollTo(0, 0); return; }
        const b = e.target.closest('[data-act]'); if (!b) return;
        const a = b.dataset.act;
        if (a === 'loader') note((await copy(loaderCode())) ? '복사했어요 · 북마크 주소에 붙여넣기' : '복사가 안 됐어요');
        if (a === 'full') { if (!FULL) return note('코드를 받는 중이에요 · 잠깐 뒤에 다시'); note((await copy(FULL)) ? '전체 코드를 복사했어요' : '복사가 안 됐어요'); }
        if (a === 'paste') {
            const ta = root.querySelector('#cv-paste');
            let pk; try { pk = JSON.parse(ta.value.trim()); } catch (er) { return note('케덕 백업 내용이 아니에요'); }
            note('저장 중…');
            try { const r = await save(pk); ta.value = ''; note(`저장했어요 · 새로 ${r.added}턴${r.changed ? ` · 바뀐 ${r.changed}턴` : ''} · 중복 ${r.same}턴`); st.room = pk.uuid; st.data = null; render(); }
            catch (er) { note('저장 실패: ' + (er.message || er)); }
        }
    });
    render();
}
