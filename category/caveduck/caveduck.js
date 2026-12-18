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
function rawDate(t) {
    const d = t.data || {}, w = Object.assign({}, d.player_widget_template_value || {}, (t.edit && t.edit.st) || {});
    return pickDate(w['날짜'] || w.date) || pickDate((d.inline_scene_context || {}).date) || pickDate((d.environment_state || {}).time) || pickDate(emoDate(t));
}
// 이야기 속 날짜: 케덕 메모리 줄 맞추기에만 씀 (나누기 · 달 카드는 실제로 채팅한 날)
function storyDate(t) {
    if (t.edit && t.edit.d) return t.edit.d;   // 예전에 고쳐 둔 날짜
    return rawDate(t);
}
// 실제로 채팅한 날 (케덕 저장 시각 · 한국 시간) · 없으면 이야기 날짜
function chatDays(turns) {
    let s = null;
    return turns.map((t, i) => dayOf(t.at) || (s = s || storyDays(turns))[i]);
}
// 턴 수 · 날짜 범위 · 채팅한 달별 턴 수 (홈에서 달 버튼으로 바로 가기)
function sumOf(turns) {
    const d = chatDays(turns), sm = {};
    d.forEach(k => { const m = k ? k.slice(0, 7) : '날짜 없음'; sm[m] = (sm[m] || 0) + 1; });
    const s = d.filter(Boolean).sort();
    return { count: turns.length, first: s[0] || '', last: s[s.length - 1] || '', sm };
}
function totOf(months) {
    const ms = Object.values(months || {}), f = ms.map(x => x.first).filter(Boolean).sort(), l = ms.map(x => x.last).filter(Boolean).sort(), sm = {};
    Object.entries(months || {}).forEach(([m, x]) => { if (x.count) sm[m === 'none' ? '날짜 없음' : m] = x.count; });   // 달 파일 = 채팅한 달
    return { count: ms.reduce((a, x) => a + (x.count || 0), 0), first: f[0] || '', last: l[l.length - 1] || '', sm };
}
// 방의 이야기 달들 (색인 sm · 예전 색인은 날짜 범위로)
function roomMons(r) {
    let sm = r && r.sm;
    if (!sm || !Object.keys(sm).length) {
        sm = {};
        if (r && r.first && r.last) for (let y = +r.first.slice(0, 4), m = +r.first.slice(5, 7); y * 12 + m <= +r.last.slice(0, 4) * 12 + +r.last.slice(5, 7); m === 12 ? (y++, m = 1) : m++) sm[y + '-' + String(m).padStart(2, '0')] = 0;
    }
    return sm;
}
const monName = m => m === '날짜 없음' ? m : `${+m.slice(0, 4)}년 ${+m.slice(5, 7)}월`;
// 홈: 달마다 카드 하나 (누르면 그 달 메모리 · 턴)
function monCards(id, r) {
    const sm = roomMons(r), ms = Object.keys(sm).sort().reverse();
    if (!ms.length) return `<button class="cv-room" data-room="${esc(id)}"><b>${esc(r.char || '이름 없음')}</b><span>${r.count || 0}턴</span></button>`;
    return ms.map(m => `<button class="cv-room" data-room="${esc(id)}" data-mon="${esc(m)}"><b>${monName(m)}</b><span>${esc(r.char || '이름 없음')}${sm[m] ? ` · ${sm[m]}턴` : ''}</span></button>`).join('');
}
// 홈: 방 가리지 않고 달(채팅한 날) 순서로 한 줄 (최근 달이 위)
function homeCards(rooms) {
    const all = [];
    rooms.forEach(([id, r]) => { const sm = roomMons(r), ms = Object.keys(sm); if (!ms.length) all.push(['', monCards(id, r)]); ms.forEach(m => all.push([m === '날짜 없음' ? '0' : m, `<button class="cv-room" data-room="${esc(id)}" data-mon="${esc(m)}"><b>${monName(m)}</b><span>${esc(r.char || '이름 없음')}${sm[m] ? ` · ${sm[m]}턴` : ''}</span></button>`])); });
    return all.sort((a, b) => a[0] < b[0] ? 1 : a[0] > b[0] ? -1 : 0).map(x => x[1]).join('');
}
function storyDays(turns) {
    let last = '';
    const out = turns.map(t => { const d = storyDate(t); if (d) last = d; return d || last; });
    const first = out.find(Boolean) || '';
    return out.map((d, i) => d || first || dayOf(turns[i].at));
}
const storyTime = t => { const w = (t.data && t.data.player_widget_template_value) || {}; const m = /(\d{1,2}):(\d{2})/.exec(String(w['시간'] || (t.data && t.data.inline_scene_context || {}).time || emoDate(t) || (t.data && t.data.environment_state || {}).time || '')); return m ? m[1].padStart(2, '0') + ':' + m[2] : ''; };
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
const msOf = v => { const x = typeof v === 'number' ? (v < 1e12 ? v * 1000 : v) : Date.parse(/Z|[+-]\d\d:?\d\d$/.test(String(v)) ? v : v + 'Z'); return isFinite(x) ? x : 0; };
function mergeInto(cur, list, now, res) {
    const byId = new Map(cur.turns.map(t => [String(t.id), t]));
    for (const n of list) {
        const o = byId.get(String(n.id));
        if (!o) { byId.set(String(n.id), Object.assign({ got: now }, n, { data: n.data })); if (res) res.added++; continue; }
        o.data = slim(o.data);
        if (n.up && o.up && msOf(n.up) < msOf(o.up)) { if (res) res.same++; continue; }   // 받은 게 더 옛날 것 → 지금 것 그대로
        if (noLtm(o.data) === noLtm(n.data)) { o.data = n.data; if (res) res.same++; if (!o.at && n.at) o.at = n.at; continue; }   // 같은 턴 · 빠졌던 기억 칸은 다시 채움(아래에서 다시 덜어 냄)
        // 케덕에서 고치거나 다시 뽑은 턴 → 새 것으로, 예전 것은 남겨 둠 (최근 3개)
        o.prev = [{ data: o.data, got: o.got }].concat(o.prev || []).slice(0, 3);
        // 내가 갠홈에서 고친 글: 그 뒤 케덕에서 그 글이 또 바뀌었으면 새 케덕 글이 보이게 (내 고침은 prev 에 남김)
        if (o.edit) {
            const a0 = textOf(o.data), a1 = textOf(n.data), ed = Object.assign({}, o.edit), gone = {};
            for (const part of ['q', 'a']) {
                if (ed[part] == null || a0[part] === a1[part]) continue;
                const newer = n.up && ed.at ? msOf(n.up) > msOf(ed.at) : !ed.at || !o.got || msOf(ed.at) < msOf(o.got);
                if (newer) { gone[part] = ed[part]; delete ed[part]; }
            }
            if (Object.keys(gone).length) { o.prev[0].edit = Object.assign({ at: o.edit.at }, gone); if (ed.q == null && ed.a == null && !ed.st && !ed.d) delete o.edit; else o.edit = ed; }
        }
        o.data = n.data; o.got = now; if (n.at) o.at = n.at; if (n.up) o.up = n.up; if (res) res.changed++;
    }
    cur.turns = [...byId.values()].sort((a, b) => tKey(a) < tKey(b) ? -1 : 1);
    dedupeLtm(cur.turns);
    return cur;
}
const save = (pk, onProg) => saveIn(pk, onProg);
// 글이 똑같은 턴 (이어하기 방에 예전 대화가 또 들어온 것 등) → 하나만
const sigOf = t => { const x = textOf(t.data || {}), s = ((x.q || '') + '\u0001' + (x.a || '')).replace(/\s+/g, ' ').trim(); return s.length >= 20 ? s : ''; };
async function saveIn(pk, onProg) {
    if (!pk || pk.type !== 'cvd-data' || !UUID.test(pk.uuid || '') || !Array.isArray(pk.turns)) throw new Error('케덕 백업 내용이 아니에요');
    if (!window.ghdb || !window.ghdb.hasToken()) throw new Error('이 기기에 GitHub 토큰이 없어요');
    const repo = (await R()), now = new Date().toISOString(), uuid = pk.uuid;
    const resM = {};   // 달별로 따로 셈 (커밋이 다시 시도돼도 두 번 안 셈)
    // 받은 턴 다듬기 (상태창 틀은 방에 하나만)
    const inc = []; let dupN = 0;
    for (const n of pk.turns) {
        if (n == null || n.id == null || !n.data) continue;
        if (n.data.player_widget_template && !pk.widget) pk.widget = { template: n.data.player_widget_template, labels: n.data.player_widget_template_labels || null };
        inc.push(Object.assign({ id: n.id, at: n.at || '', data: slim(n.data) }, n.up ? { up: n.up } : {}));
    }
    // 예전 형식(방 파일 하나에 턴 전부)이면 이번에 달별로 옮김
    const old = await repo.readJSON(roomPath(uuid), null).catch(() => null);
    // 받은 것 안에서 글이 똑같은 턴은 먼저 하나만 (오래된 것 남김)
    { const seen = new Set(), keep = []; inc.sort((a, b) => tKey(a) < tKey(b) ? -1 : 1).forEach(t => { const g = sigOf(t); if (g && seen.has(g)) { dupN++; return; } if (g) seen.add(g); keep.push(t); }); inc.length = 0; inc.push(...keep); }
    const mSig = {}, mDup = {};   // 달 파일 사이 중복 (오래된 달 것 남김 · 커밋 다시 해도 같게 달마다 따로 셈)
    const legacy = old && Array.isArray(old.turns) ? old.turns : [];
    const byMonth = {};
    const add = (m, k, t) => { (byMonth[m] = byMonth[m] || { legacy: [], inc: [] })[k].push(t); };
    legacy.forEach(t => add(monthOf(t), 'legacy', Object.assign({}, t, { data: slim(t.data) })));
    inc.forEach(t => add(monthOf(t), 'inc', t));
    const sums = {};
    // 턴이 많으면 달 파일들을 나눠서 저장 (한 번에 1500턴 안팎) → 마지막에 방 파일 · 색인
    const batches = []; let bt = [], bn = 0;
    for (const m of Object.keys(byMonth).sort()) {
        const c = byMonth[m].legacy.length + byMonth[m].inc.length;
        if (bt.length && bn + c > 1500) { batches.push(bt); bt = []; bn = 0; }
        bt.push(m); bn += c;
    }
    if (bt.length) batches.push(bt);
    for (let bi = 0; bi < batches.length; bi++) {
      const j = {};
      for (const m of batches[bi]) j[monthPath(uuid, m)] = { fallback: null, mutate(cur) {
            cur = cur && Array.isArray(cur.turns) ? cur : { turns: [] };
            if (byMonth[m].legacy.length) mergeInto(cur, byMonth[m].legacy, now, null);
            mergeInto(cur, byMonth[m].inc, now, resM[m] = { added: 0, changed: 0, same: 0 });
            const prior = new Set(); Object.keys(mSig).forEach(k => { if (k < m) mSig[k].forEach(g => prior.add(g)); });
            const mine = new Set(); mDup[m] = 0;
            cur.turns = cur.turns.filter(t => { const g = sigOf(t); if (!g) return true; if ((prior.has(g) || mine.has(g)) && !t.edit) { mDup[m]++; return false; } mine.add(g); return true; });
            mSig[m] = mine;
            sums[m] = sumOf(cur.turns);
            return cur;
        } };
      if (batches.length > 1 && onProg) onProg(`저장 중 ${bi + 1}/${batches.length} · ${batches[bi][0]}${batches[bi].length > 1 ? ' ~ ' + batches[bi][batches[bi].length - 1] : ''}`);
      await repo.commit('케덕 백업 ' + (pk.charName || uuid.slice(0, 8)) + (batches.length > 1 ? ` (${bi + 1}/${batches.length})` : ''), {}, j);
    }
    if (onProg) onProg('방 정보 · 메모리 저장 중…');
    const j = {};
    let total = {};
    j[roomPath(uuid)] = { fallback: null, mutate(cur) {
        cur = Object.assign({ uuid }, cur || {});
        delete cur.turns;
        cur.months = Object.assign({}, cur.months || {}, sums);
        cur.ltmAcc = accLtm(cur.ltmAcc, legacy.concat(inc));   // 케덕 메모리 예전 버전도 다 남김
        if (pk.charName) cur.char = pk.charName;
        if (pk.userName) cur.user = pk.userName;
        if (pk.url) cur.url = pk.url;
        if (pk.widget && pk.widget.template) cur.widget = pk.widget;
        cur.updated_at = now;
        total = totOf(cur.months);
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
    await repo.commit('케덕 백업 ' + (pk.charName || uuid.slice(0, 8)) + ' · 방 정보', {}, j);
    const res = { added: 0, changed: 0, same: 0 };
    Object.values(resM).forEach(r => { res.added += r.added; res.changed += r.changed; res.same += r.same; });
    res.dup = dupN + Object.values(mDup).reduce((a, n) => a + n, 0);
    return res;
}

/* ---------------- 분기 (케덕에서 갈래를 판 방들) ----------------
   처음 보는 방이면 기존 방에 합칠지 물어봄 → 색인 alias {갈래 uuid: 합칠 방} · 같은 글은 저장할 때 하나로 */
// 분기 방(케덕 uuid 가 달라도) → 같은 캐릭터 메인 방 하나로 자동 합침 (같은 글은 저장할 때 하나로 · 분기 정리는 드림홈에서)
async function branchOf(pk) {
    const idx = await (await R()).readJSON(IDX, { rooms: {} }).catch(() => ({ rooms: {} }));
    const rooms = idx.rooms || {};
    let to = (idx.alias || {})[pk.uuid];
    if (!to && !rooms[pk.uuid]) {
        const list = Object.entries(rooms).sort((a, b) => (b[1].count || 0) - (a[1].count || 0));   // 턴 제일 많은 방 = 메인
        const same = list.filter(([, r]) => r.char && pk.charName && r.char === pk.charName), cand = (same.length ? same : list.filter(([, r]) => !r.char || !pk.charName))[0];
        if (cand) {
            to = cand[0];
            await saveIdx(cur => { cur.alias = Object.assign({}, cur.alias || {}, { [pk.uuid]: to }); return cur; }, '케덕 백업: 분기 방 → 메인 방');
        }
    }
    return to && to !== pk.uuid ? Object.assign({}, pk, { uuid: to, from: pk.uuid }) : pk;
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
            const pk = await branchOf(e.data);
            const r = await save(pk, msg => { reply({ type: 'cvd-progress', msg }); note(msg); ld.querySelector('span').textContent = msg; });
            reply(Object.assign({ type: 'cvd-saved' }, r));
            note(`저장했어요 · 새로 ${r.added}턴${r.changed ? ` · 바뀐 ${r.changed}턴` : ''} · 중복 ${r.same}턴${r.dup ? ` · 글이 같은 ${r.dup}턴은 하나로` : ''}`);
            st.room = pk.uuid; st.data = null; render();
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
// mode 'all' = 북마크 2 (대화 전부) · 없으면 북마크 1 (최근 턴)
function loaderCode(mode) {
    return "javascript:(function(){" + (mode === 'all' || mode === 'new' ? "window.__cvdMode='" + mode + "';" : '') + "var s=document.createElement('script');s.src='" + grabUrl() + "?'+Date.now();s.onerror=function(){alert('케덕이 바깥 코드를 막았어요. 갠홈 케덕 백업에서 [전체 코드]로 북마크를 다시 만들어 주세요.')};document.body.appendChild(s)})()";
}
let FULL = '';   // 전체 코드는 미리 받아 둠 (아이폰은 버튼 누른 뒤 기다렸다 복사하면 막힘)
let PROBE = '';   // 옛날 구조 테스트 (1회용) 코드
async function fullCode(u) {
    const src = await (await fetch((u || grabUrl()) + '?t=' + Date.now(), { cache: 'no-store' })).text();
    const slim = src.replace(/^\/\*[\s\S]*?\*\/\s*/, '').split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('//')).join('\n');
    return slim;
}
const fullOf = mode => 'javascript:' + encodeURIComponent((mode === 'all' || mode === 'new' ? "window.__cvdMode='" + mode + "';" : '') + FULL);
// 복사 버튼: 눌린 표시 (✓ 복사됨 · 안 됨) → 잠깐 뒤 원래대로 · ok=null 이면 코드 받는 중 표시
function flashBtn(b, ok) {
    if (!b) return;
    if (b.dataset.lbl == null) b.dataset.lbl = b.textContent;
    clearTimeout(b._ft); b.classList.remove('cv-ok', 'cv-no', 'cv-wait');
    if (ok === null) {
        b.classList.add('cv-wait'); b.textContent = '받는 중…';
        const p = !FULL ? fullCode().then(c => { FULL = c; }) : Promise.resolve();
        const q = !PROBE ? fullCode(grabUrl().replace('grab.js', 'probe-old.js')).then(c => { PROBE = 'javascript:' + encodeURIComponent(c); }) : Promise.resolve();
        Promise.all([p, q]).catch(() => {}).then(() => { b.classList.remove('cv-wait'); b.classList.add('cv-ok'); b.textContent = '준비됐어요 · 다시 눌러요'; b._ft = setTimeout(() => { b.classList.remove('cv-ok'); b.textContent = b.dataset.lbl; }, 2500); });
        return;
    }
    b.classList.add(ok ? 'cv-ok' : 'cv-no'); b.textContent = ok ? '✓ 복사됨' : '✕ 안 됐어요';
    b._ft = setTimeout(() => { b.classList.remove('cv-ok', 'cv-no'); b.textContent = b.dataset.lbl; }, 2000);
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
    if (st.styling) endStyle();
    root.querySelector('#cv-menu').hidden = true;
    if (!st.room) {
        title.textContent = '케덕 백업';
        main.innerHTML = '<p class="cv-empty">불러오는 중…</p>';
        st.idx = await (await R()).readJSON(IDX, { rooms: {} }).catch(() => ({ rooms: {} }));
        if (st.room) return;
        const rooms = Object.entries(st.idx.rooms || {}).sort((a, b) => (b[1].at || '') < (a[1].at || '') ? -1 : 1);
        main.innerHTML = `
            <section class="cv-list">${rooms.length ? homeCards(rooms)
                : '<p class="cv-empty">아직 백업이 없어요.<br>아래 [북마크 만들기]부터 해 주세요.</p>'}</section>
            ${homeHl()}${homeClips()}<button type="button" class="cv-box cv-vbtn" data-act="view"><b>보기 설정</b><span>글자 크기 · 행간 · 자간 · 대사 모양 · 간격</span><i>›</i></button>${skinBar()}
            <details class="cv-box cv-bm"><summary>북마크 만들기 (아이폰 · 아이패드 사파리)</summary>
                <ol>
                    <li>아래 <b>[북마크 1 복사]</b> (또는 2)</li>
                    <li>사파리에서 아무 페이지나 <b>공유 → 북마크 추가</b> (이름: 케덕 백업 1)</li>
                    <li>책갈피 목록에서 그 북마크를 <b>꾹 → 편집</b> → 주소를 다 지우고 <b>붙여넣기</b></li>
                    <li>케이브덕 대화방에서 주소창 → 북마크 <b>케덕 백업 1</b> (이미 있는 턴은 하나로 합쳐져요 · 내가 고친 건 안 덮어요)</li>
                </ol>
                <div class="cv-bmv"><b>1 · 최근 턴</b><span>기본 10턴 · 케덕에서 위로 올려 불러온 만큼 · +10 더보기 (평소엔 이걸로)</span><div class="cv-btns"><button data-act="loader" data-v="">북마크 1 복사</button><button data-act="full" data-v="" class="sub">전체 코드 1</button></div></div>
                <div class="cv-bmv"><b>2 · 대화 전부</b><span>처음 백업 · 빠진 거 채울 때 (턴이 많으면 나눠서 저장 · 몇 분)</span><div class="cv-btns"><button data-act="loader" data-v="all">북마크 2 복사</button><button data-act="full" data-v="all" class="sub">전체 코드 2</button></div></div>
                <div class="cv-bmv"><b>3 · 새 턴만</b><span>이 기기에서 보낸 적 있는 글이 5턴 연속 나오면 그 위는 안 읽어요 · 분기 방도 같은 글에서 멈춤 (처음엔 2로 한 번 보내 두기)</span><div class="cv-btns"><button data-act="loader" data-v="new">북마크 3 복사</button><button data-act="full" data-v="new" class="sub">전체 코드 3</button></div></div>
                <div class="cv-bmv"><b>옛날 구조 테스트 (1회용)</b><span>대화 전부를 훑어서 시기별 메모리 · 상태창 · 날짜 모양만 요약 (저장 · 전송 안 함) → 결과 복사해서 Claude 한테</span><div class="cv-btns"><button data-act="probe-old" class="sub">테스트 코드 복사</button></div></div>
                <p class="cv-hint">북마크 코드는 늘 최신 버전을 불러와요. 케덕이 막으면 전체 코드로 (고칠 때마다 다시 붙여넣기). 둘 다 만들어 두고 이름을 '케덕 백업 1' · '2' · '3'으로.</p>
            </details>
            <details class="cv-box"><summary>붙여넣기로 넣기</summary>
                <p class="cv-hint">자동으로 못 보냈을 때 북마클릿의 [백업 내용 복사]를 여기에</p>
                <textarea id="cv-paste" rows="4" placeholder="여기에 붙여넣기"></textarea>
                <div class="cv-btns"><button data-act="paste">저장</button></div>
            </details>`;
        if (st.clipOpen && !st.clips) loadClips().then(() => { if (!st.room) redrawHome('cv-clips', homeClips()); });
        const tc = +(localStorage.getItem('cvd_aiclip') || 0);
        if (Date.now() - tc < 5 * 60e3 && !st.aiClip) { st.aiClip = tc; loadClips().then(() => clipPoll((st.clips && st.clips.cls_at) || '')); }
        applyCols(); applyView();
        return;
    }
    if (!st.idx) st.idx = await (await R()).readJSON(IDX, { rooms: {} }).catch(() => ({ rooms: {} }));
    const rIdx = (st.idx.rooms && st.idx.rooms[st.room]) || {};
    if (!st.onlyM) st.onlyM = Object.keys(roomMons(rIdx)).sort().reverse()[0] || '';
    title.textContent = st.onlyM ? monName(st.onlyM) : (rIdx.char || '케덕 백업');
    if (!st.data) {
        main.innerHTML = '<p class="cv-empty">불러오는 중…</p>';
        const want = st.room;
        const d = await (await R()).readJSON(roomPath(want), null).catch(() => null);
        if (st.room !== want) return;
        st.data = d || {};
        st.mt = {};   // 불러온 달 → 턴들
        if (Array.isArray(st.data.turns)) st.legacy = true;   // 예전 형식 (다음 백업 때 달별로 옮겨짐)
        else { st.legacy = false; st.data.turns = []; await loadMonth(); if (st.room !== want) return; }   // 최근 달 파일은 늘 (케덕 메모리 최신본이 맨 끝 턴에 있어서) · 고른 달은 아래에서
        if (d && d.char && !st.onlyM) title.textContent = d.char;
        const t0 = +(localStorage.getItem('cvd_aiep_' + want) || 0);   // AI 에피소드 묶는 중에 나갔다 왔으면 계속 기다림
        if (Date.now() - t0 < 6 * 60e3 && !st.aiEp) { st.aiEp = t0; aiEpPoll(want, st.data.ep_ai_at || ''); }
    }
    const fileM = st.legacy ? [] : Object.keys(st.data.months || {}).map(m => m === 'none' ? '날짜 없음' : m);   // 달 파일 = 채팅한 달
    if (fileM.length && !fileM.includes(st.onlyM)) { st.onlyM = fileM.sort().reverse()[0]; title.textContent = monName(st.onlyM); }   // 예전 색인(이야기 달)으로 들어왔을 때
    if (st.onlyM && needFor(st.onlyM).length) {   // 고른 달이 든 파일만 더 불러옴
        main.innerHTML = '<p class="cv-empty">불러오는 중…</p>';
        const want = st.room; await loadFor(st.onlyM); if (st.room !== want) return;
    }
    const user = st.data.user || '나', char = st.data.char || '캐릭터';
    const groups = new Map();
    const sd = chatDays(st.data.turns), story = storyDays(st.data.turns);
    st.data.turns.forEach((t, i) => { if (st.epOnly && !epIn(t)) return; const k = sd[i] || '날짜 없음'; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(t); });
    const keys = [...groups.keys()].sort().reverse();   // 채팅한 날짜 · 최근 날짜가 위
    st.groups = groups;
    st.sdMap = new Map(st.data.turns.map((t, i) => [String(t.id), sd[i] || '날짜 없음']));
    st.stMap = new Map(st.data.turns.map((t, i) => [String(t.id), story[i] || '']));   // 이야기 날짜 (케덕 메모리 맞추기)
    const mOf = k => k === '날짜 없음' ? k : k.slice(0, 7);
    if (!st.onlyM && keys.length) st.onlyM = mOf(keys[0]);
    if (st.openFor !== st.onlyM) { const k = keys.find(k => mOf(k) === st.onlyM); st.open = new Set(k ? [k] : []); st.openFor = st.onlyM; }   // 그 달 마지막 날만 펼침
    if (!st.open) st.open = new Set(keys.slice(0, 1));
    if (st.epOnly) st.open = new Set(keys);   // 에피소드만: 다 펼침
    unmountSkins();
    const hearts = st.data.hearts || {};
    // 몇 번째 턴인지 (방 전체 · 앞 달 턴 수 + 이 달 안 순서) · 누르면 그 턴 원문(JSON) 복사
    const tno = new Map();
    if (st.legacy) st.data.turns.forEach((t, i) => tno.set(String(t.id), i + 1));
    else { let base = 0; Object.keys(st.data.months || {}).sort().forEach(m => { const ts = st.mt[m]; if (ts) ts.slice().sort((a, b) => tKey(a) < tKey(b) ? -1 : 1).forEach((t, i) => tno.set(String(t.id), base + i + 1)); base += ts ? ts.length : ((st.data.months[m] || {}).count || 0); }); }
    const noB = t => tno.has(String(t.id)) ? `<button class="cv-tno" data-act="tno" data-v="${esc(t.id)}" aria-label="${tno.get(String(t.id))}번째 턴 · 원문 복사">#${tno.get(String(t.id))}</button>` : '';
    const tools = (t, hasA) => `<button class="cv-plc" data-act="plain-t" data-v="${esc(t.id)}" aria-label="따옴표 없는 줄 대사로 바꾸기 (이 턴 · 그 날 · 그 달 · 에피소드)">따옴표 없어도 대사</button>`
        + `<button class="cv-ic cv-tmem${tmemOn(t.id) ? ' on' : ''}" data-act="tmem" data-v="${esc(t.id)}" aria-label="이 턴 시온 기억에">${SVG.mem}</button>`
        + `<button class="cv-ic cv-heart${hearts[t.id] ? ' on' : ''}" data-act="heart" data-v="${esc(t.id)}" aria-label="하트">${SVG.heart}</button>`
        + `<button class="cv-ic cv-del" data-act="del-turn" data-v="${esc(t.id)}" aria-label="이 턴 지우기">${SVG.trash}</button>`;
    const months = [...new Set(keys.map(mOf))];
    const epD = k => k !== '날짜 없음' ? k.replace(/-0?/g, '. ') + ' ' : '';   // 턴 정보에 날짜
    const dayHtml = k => `
        <details class="cv-day" data-day="${esc(k)}"${st.open.has(k) ? ' open' : ''}><summary><b>${esc(k === '날짜 없음' ? k : kDate(k))}</b><span>${groups.get(k).length}턴</span><button class="cv-ic cv-del" data-act="del-day" data-v="${esc(k)}" aria-label="이 날 지우기">${SVG.trash}</button></summary>
        ${groups.get(k).map(t => { const x = view(t), hasQ = x.q && x.q.trim() !== '...'; return `
            ${hasQ ? `<div class="cv-t me" data-tid="${esc(t.id)}" data-part="q" style="--hm:'${hm(t.at)}'"><i><span>${esc(user)} · ${epD(k)}${hm(t.at) || storyTime(t)}${noB(t)}${t.edit && t.edit.q != null ? ' · 고침' : ''}</span>${tools(t)}</i><div class="cv-x">${fmt(x.q, marksFor(t, 'q', x.q))}</div></div>` : ''}
            ${x.a ? `<div class="cv-t" data-tid="${esc(t.id)}" data-part="a" style="--hm:'${hm(t.at)}'"><i><span>${esc(x.name || char)}${x.greeting ? ' · 첫 인사' : ''}${t.edit && t.edit.a != null ? ' · 고침' : ''}${t.prev ? ' · 케덕에서 바뀐 적 있음' : ''}${!hasQ ? ' · ' + epD(k) + (hm(t.at) || storyTime(t)) : ''}${hasQ ? '' : noB(t)}</span>${hasQ ? '' : tools(t)}</i><div class="cv-x">${fmt(x.a, marksFor(t, 'a', x.a))}</div></div>` : ''}
            ${statusHtml(t) || emoHtml(x)}`; }).join('')}
        </details>`;
    const allM = [...new Set([...(fileM.length ? fileM : Object.keys(roomMons(rIdx))), ...months, st.onlyM].filter(Boolean))].sort().reverse(), mk = st.epOnly ? keys : keys.filter(k => mOf(k) === st.onlyM);
    const bar = !st.epOnly && allM.length > 1 ? `<div class="cv-mons cv-mbar">${allM.map(m => `<button data-mon="${esc(m)}"${m === st.onlyM ? ' class="on"' : ''}>${m === '날짜 없음' ? m : `${m.slice(2, 4)}.${+m.slice(5, 7)}월`}</button>`).join('')}</div>` : '';
    main.innerHTML = toolsHtml() + memBox() + bar + epHead() + dupBar() + `<div class="cv-mhead"><span>${esc(char)} · ${mk.length}일 · ${mk.reduce((a, k) => a + groups.get(k).length, 0)}턴</span><button class="cv-sort" data-act="sort" aria-label="정렬 바꾸기">${SVG.sort}<b>${sortOld() ? '오래된순' : '최신순'}</b></button></div>` +
        ((sortOld() ? mk.slice().reverse() : mk).map(dayHtml).join('') || '<p class="cv-empty">이 달엔 턴이 없어요</p>') +
        `<div class="cv-btns cv-roomdel"><button class="sub" data-act="del-room">이 방 백업 전부 지우기</button></div>`;
    if (st.pick) markPick();
    if (st.msel) markSel();
    applyCols(); applyView();
    findMark();
    watchStatus();
}
// 달별 파일: 최근 달부터 하나씩
const moreMonths = () => st.legacy || !st.data ? [] : Object.keys(st.data.months || {}).filter(m => !(m in st.mt)).sort().reverse();
// 채팅한 달 m 의 달 파일
const needFor = m => st.legacy || !st.data ? [] : Object.keys(st.data.months || {}).filter(f => !(f in st.mt) && f === (m === '날짜 없음' ? 'none' : m));
async function loadFor(m) {
    const fs = needFor(m), repo = await R();
    const ds = await Promise.all(fs.map(f => repo.readJSON(monthPath(st.room, f), { turns: [] }).catch(() => ({ turns: [] }))));
    fs.forEach((f, i) => { st.mt[f] = ds[i].turns || []; });
    st.data.turns = Object.values(st.mt).flat().sort((a, b) => tKey(a) < tKey(b) ? -1 : 1);
}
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
// ``` 울타리 안 줄(HTML 상태창)은 빼고 — 거긴 그대로 그려지니까 (두 번 나오던 것)
const emoLines = (s, all) => { let f = false; return clean(s).split('\n').filter(l => { if (FENCE.test(l)) { f = !f; return false; } return (all || !f) && EMO.test(l); }).map(l => l.trim().replace(/<[^>]+>/g, '')); };
function emoDate(t) { const x = view(t); return emoLines(x.a, 1).find(l => /^\s*🗓/.test(l)) || ''; }
function emoHtml(x) {
    const ls = emoLines(x.q).concat(emoLines(x.a));
    return ls.length ? `<details class="cv-emo"><summary>상태창</summary><div>${ls.map(l => `<p>${esc(l)}</p>`).join('')}</div></details>` : '';
}
const PLAIN = 'cvd_plain_talk';   // 따옴표 없는 줄도 대사로 볼지 (이 기기만)
let plainTalk = (() => { try { return localStorage.getItem(PLAIN) === '1'; } catch (e) { return false; } })();
// 따옴표 없는 줄 → 대사 ("…" 붙임 · 원본은 그대로 · 고친 글로 저장 · 되돌리기 됨) · 이 턴 / 그 날 / 그 달 / 에피소드
const plainLine = l => { if (!l.trim() || msgOf(l) != null || EMO.test(l)) return false; const x = lineSplit(l); return !x.role && !isNarr(x.body) && !/^([#>|<`~=+-]|\d+\.\s|```)/.test(x.body) && !/[*"“”「」『』[\]]/.test(x.body); };
const toTalk = s => s.split('\n').map(l => plainLine(l) ? setRole(l, 'talk', true) : l).join('\n');
async function plainConv(tid, btn) {
    if (String(tid) === 'post') return note('글에선 줄을 누르고 대사 버튼을 써요');
    if (st.editing || (st.styling && st.dirty.size)) return note('고친 것 먼저 ✓ 저장하고 눌러요');
    if (st.styling) endStyle();
    let t = st.data.turns.find(x => String(x.id) === String(tid)); if (!t) return;
    const d = st.sdMap.get(String(t.id)) || '', eps = (st.data.eps || []).concat(memEps()).filter(e => e.n && tKey(t) >= e.k1 && tKey(t) <= e.k2);
    const scope = await ask({ title: '따옴표 없는 줄 → 대사', msg: '어디까지 바꿀까요? (원본은 그대로 · 되돌리기 됨)', choices: [['t', '이 턴']].concat(d && d !== '날짜 없음' ? [['d', '그 날'], ['m', '그 달']] : [], eps.map(e => ['e' + e.id, '에피소드 · ' + e.title])) });
    if (!scope) return;
    const ep = scope[0] === 'e' && eps.find(e => 'e' + e.id === scope);
    if (ep && moreMonths().length) await work(btn, '불러오는 중…', async () => { await loadAll(); await render(); });
    t = st.data.turns.find(x => String(x.id) === String(tid)) || t;
    const dOf = x => st.sdMap.get(String(x.id)) || '';
    const ts = st.data.turns.filter(x => scope === 't' ? x === t : scope === 'd' ? dOf(x) === d : scope === 'm' ? dOf(x).slice(0, 7) === d.slice(0, 7) : ep && tKey(x) >= ep.k1 && tKey(x) <= ep.k2);
    const ch = [], old = [];
    ts.forEach(x => { const v = view(x); ['q', 'a'].forEach(part => { const s = v[part]; if (!s || s.trim() === '...') return; const nv = toTalk(s); if (nv !== s) { ch.push({ id: String(x.id), part, val: nv }); old.push({ id: String(x.id), part, val: s }); } }); });
    if (!ch.length) return note('바꿀 줄이 없어요 (따옴표 없는 줄 없음)');
    const put = async (c, msg) => { await saveTexts(c, msg); const y = window.scrollY; await render(); window.scrollTo(0, y); };
    await work(btn, '대사로 바꾸는 중…', async () => {
        await put(ch, '케덕 백업: 대사로');
        popRec(`대사로 · ${ch.length}곳`, () => put(old, '케덕 백업: 대사로 되돌림'), () => put(ch, '케덕 백업: 대사로'));
        note(`따옴표 없는 줄을 대사로 바꿨어요 · ${ch.length}곳`);
    });
}
// 한 일 → 아래 잠깐 '되돌리기 · 다시하기' (드래그 바 · 툴바와 같은 기록)
function undoToast(label) {
    if (!root || !root.isConnected) return;
    let u = root.querySelector('#cv-undo'); if (!u) { u = document.createElement('div'); u.id = 'cv-undo'; root.appendChild(u); }
    u.innerHTML = `<span>${esc(label)}</span><button type="button" data-act="pundo"${POPH.back.length ? '' : ' disabled'}>${IC_UNDO}되돌리기</button><button type="button" data-act="predo"${POPH.fwd.length ? '' : ' disabled'}>${IC_REDO}다시하기</button><button type="button" class="x" data-act="undo-x" aria-label="닫기">✕</button>`;
    u.hidden = false; clearTimeout(undoToast.t); undoToast.t = setTimeout(() => { u.hidden = true; }, 8000);
}
// 글이 똑같은 턴 (불러온 것 중) · 있으면 방 위에 '정리' 줄 (가져올 땐 늘 자동으로 걸러짐 · 예전에 들어온 것만)
function dupCount() {
    const ts = st.data.turns, c = st._dup; if (c && c[0] === ts && c[1] === ts.length) return c[2];
    const hearts = st.data.hearts || {}, seen = new Set(); let n = 0;
    for (const t of ts) { const g = sigOf(t); if (!g) continue; if (!seen.has(g)) seen.add(g); else if (!t.edit && !hearts[t.id]) n++; }
    st._dup = [ts, ts.length, n]; return n;
}
const dupBar = () => { const n = dupCount(); return n ? `<div class="cv-dupbar"><span>글이 똑같은 턴 ${n}개</span><button type="button" data-act="dup">정리</button></div>` : ''; };
const QO = '"“「『', QC = '"”」』';
const ROLE = /^(민트|핑크|모브)\s*[:：]\s*/, ROLE_CLS = { 민트: 't-m', 핑크: 't-p', 모브: 't-o' };
// 줄 전체가 나레이션인지: **굵게** 를 빼고 보면 *…* 하나
const isNarr = b => /^\*[^*]+\*$/.test(String(b).replace(/\*\*([^*]*)\*\*/g, '$1'));
const OK_CSS = /^(color|background-color|background|font-size|font-weight|padding|border-radius)$/;
function safeStyle(st) {
    return String(st || '').split(';').map(x => x.split(':')).filter(x => x.length === 2 && OK_CSS.test(x[0].trim()) && /^[#\w\s.,()%-]+$/.test(x[1].trim())).map(x => x[0].trim() + ':' + x[1].trim()).join(';');
}
// 줄 앞 숨는 부분(제목 # · 목록 * · 민트: · 나레이션 별표)과 보이는 범위 — 꾸미기에서 글 위치 셀 때도 씀
function lineParts(s, ls, le) {
    let i = ls, e = le, m;
    while (i < e && /\s/.test(s[i])) i++;
    while (e > i && /\s/.test(s[e - 1])) e--;
    const body = s.slice(i, e), out = { ls, le, i, e, kind: '', role: '', h: 0, narr: false };
    if (!body) return out;
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(body)) { out.kind = 'hr'; return out; }
    if ((m = /^#{1,3}\s+/.exec(body))) { out.h = m[0].trim().length; i += m[0].length; }
    else if ((m = /^[*\-•]\s+/.exec(body)) && !isNarr(body)) { out.kind = 'li'; i += m[0].length; }
    if ((m = ROLE.exec(s.slice(i, e)))) { out.role = m[1]; i += m[0].length; }
    if (isNarr(s.slice(i, e))) { out.narr = true; i++; e--; }
    out.i = i; out.e = e;
    return out;
}
// 글 한 줄 → 보이는 조각들 (숨는 기호는 빼고, 조각마다 원문 위치 data-o)
function runs(s, i, e, marks) {
    const out = []; let st = { b: 0, i: 0, u: 0, s: 0, hl: 0, q: '' }, spans = [], buf = '', at = i, mk = null;
    const flush = () => {
        if (buf) {
            const cls = ['r', st.b ? 'b' : '', st.q ? 'q' : '', st.i ? 'i' : '', st.u ? 'u' : '', st.s ? 's' : '', st.hl ? 'hl' : '', mk ? mk.c : ''].filter(Boolean).join(' ');
            const css = spans.filter(Boolean).join(';');
            out.push(`<span class="${cls}"${css ? ` style="${esc(css)}"` : ''}${mk ? ` data-h="${esc(mk.id)}"` : ''} data-o="${at}">${esc(buf)}</span>`);
        }
        buf = '';
    };
    let k = i;
    while (k < e) {
        const m0 = marks && marks.find(x => k >= x.a && k < x.b) || null;   // 형광펜 (보이는 것만)
        if (m0 !== mk) { flush(); mk = m0; at = k; }
        const r = s.slice(k, Math.min(e, k + 300));
        let m;
        const hid = (n, fn) => { flush(); if (fn) fn(); k += n; at = k; };
        if (r.startsWith('<!--')) { const j = s.indexOf('-->', k); hid(j < 0 || j + 3 > e ? e - k : j + 3 - k); continue; }
        if ((m = /^\{\{\s*img::[^}]*\}\}/i.exec(r))) { hid(m[0].length); continue; }
        if (r.startsWith('**')) { hid(2, () => { st.b ^= 1; }); continue; }
        if (r.startsWith('++')) { hid(2, () => { st.u ^= 1; }); continue; }
        if (r.startsWith('~~')) { hid(2, () => { st.s ^= 1; }); continue; }
        if (r.startsWith('==')) { hid(2, () => { st.hl ^= 1; }); continue; }
        if (r[0] === '*') { hid(1); continue; }   // 안쪽 나레이션 별표: 숨기기만
        if (r[0] === '\r') { hid(1); continue; }
        if ((m = /^<span\s+style\s*=\s*["']([^"']*)["']\s*>/i.exec(r))) { hid(m[0].length, () => spans.push(safeStyle(m[1]))); continue; }
        if ((m = /^<\/span\s*>/i.exec(r))) { hid(m[0].length, () => spans.pop()); continue; }
        if ((m = /^<(\/?)(b|i|u|s|strong|em)\s*>/i.exec(r))) { const t = { strong: 'b', em: 'i' }[m[2].toLowerCase()] || m[2].toLowerCase(); hid(m[0].length, () => { st[t] = m[1] ? 0 : 1; }); continue; }
        const c = r[0];
        if (!st.q && QO.includes(c)) { flush(); at = k; st.q = QC[QO.indexOf(c)]; buf = c; k++; continue; }
        if (st.q && c === st.q) { buf += c; k++; flush(); st.q = ''; at = k; continue; }
        buf += c; k++;
    }
    flush();
    return out.join('');
}
/* 메시지 (editor/iMessage.html 형식 · 아이메시지 모양 · 프사 없이 옆에 시간)
   [이름: 내용] (] 나올 때까지 여러 줄) · [이름] 내용 · ✉️ 내용 · [14:30] 내용 · (14:30) 내용 → 시간 없으면 그 턴 실제 시간
   이름: 민정(핑크 이름 · 내 이름) → 오른쪽 · 시온(민트 이름 · 캐릭터) → 왼쪽 · 모르는 이름은 메시지 아님
   ✉️ · (시간) 내용 은 답이면 왼쪽 · 내 말이면 오른쪽 (내 말 안 메시지는 다 오른쪽)
   [내용] · [시간] · (시간) 만 혼자 있는 줄은 다른 데서도 써서 메시지로 안 봄 · 날짜도 안 붙임 (날짜로 나눠 보니까) */
const IM_TM = '((?:오전|오후|AM|PM)?\\s*(?:0?\\d|1\\d|2[0-3]):[0-5]\\d)';
const IM_DIARY = new RegExp('^(\\s*[\\[(]\\s*' + IM_TM + '\\s*[\\])]\\s*)(\\S.*)$', 'i');
const IM_TWHO = new RegExp('^(\\s*[\\[(]\\s*' + IM_TM + '\\s*[\\])]\\s*)(?=\\[)', 'i');   // (14:30) [김민정: 내용] · [14:30] [김민정: 내용] = 시간 붙은 이름 메시지   // [14:30] 내용 · (14:30) 내용 (시간만 혼자 있는 줄은 메시지 아님)
function imWho(n) {
    const k = x => String(x || '').replace(/\s/g, '');
    const v = k(n); if (!v) return null;
    if ([chOf('p').name, '민정', '김민정', st.data && st.data.user].some(x => x && k(x) === v)) return 'me';
    if ([chOf('m').name, '시온', '하시온', st.data && st.data.char].some(x => x && k(x) === v)) return 'pt';
    return null;
}
// 한 줄 → 메시지 조각 { who, a, b(줄 안 글자 위치), t, cont } · 아니면 null
function imParse(line, cont) {
    let m;
    if (!cont && (m = IM_TWHO.exec(line))) { const r = imParse(' '.repeat(m[1].length) + line.slice(m[1].length), null); if (r && r.who) return Object.assign(r, { t: m[2].replace(/\s+/g, ' ').trim() }); }
    if (cont) {   // [이름: 로 열린 메시지 · ] 나올 때까지
        let a = 0, b = line.length; while (a < b && /\s/.test(line[a])) a++; while (b > a && /\s/.test(line[b - 1])) b--;
        const closed = line[b - 1] === ']'; if (closed) { b--; while (b > a && /\s/.test(line[b - 1])) b--; }
        return { who: cont, a, b, t: '', cont: closed ? null : cont, c: 1 };
    }
    if ((m = /^(\s*\[([^:\]\n]{1,20}):\s*)(.*)$/.exec(line))) {
        const who = imWho(m[2]); if (!who) return null;
        let a = m[1].length, b = line.length; while (b > a && /\s/.test(line[b - 1])) b--;
        const closed = line[b - 1] === ']'; if (closed) b--;
        while (b > a && /\s/.test(line[b - 1])) b--;
        return { who, a, b, t: '', cont: closed ? null : who };
    }
    if ((m = /^(\s*\[([^\]\n]{1,20})\]\s+)(\S.*)$/.exec(line))) { const who = imWho(m[2]); if (!who) return null; return { who, a: m[1].length, b: line.replace(/\s+$/, '').length, t: '', cont: null }; }
    if ((m = /^(\s*\u2709\uFE0F?\s*)(\S.*)$/.exec(line))) return { who: '', a: m[1].length, b: line.replace(/\s+$/, '').length, t: '', cont: null };
    if ((m = IM_DIARY.exec(line))) return { who: '', a: m[1].length, b: line.replace(/\s+$/, '').length, t: m[2].replace(/\s+/g, ' ').trim(), cont: null };
    return null;
}
/* ``` 로 감싼 칸 (예전 로그의 ```markdown 상태창 등): 울타리 줄은 숨기고 안쪽만 칸으로
   안에 HTML 이 있으면 그대로 그려 줌 (그림자 DOM · script · on* · javascript: 는 뺌) · 아니면 줄 그대로 */
const FENCE = /^\s*(`{3,}|~{3,})\s*([\w-]*)\s*$/;
const isHtml = t => /<\s*(div|span|table|tr|td|p|br|b|i|u|strong|em|img|ul|ol|li|h[1-6]|section|style|font|hr|details|summary)\b[^>]*>/i.test(t);
function cleanHtml(t) {
    const d = new DOMParser().parseFromString('<body>' + t + '</body>', 'text/html');
    d.querySelectorAll('script, iframe, object, embed, link, meta, base, form').forEach(x => x.remove());
    d.querySelectorAll('*').forEach(el => [...el.attributes].forEach(a => { if (/^on/i.test(a.name) || (/^(href|src|xlink:href|action)$/i.test(a.name) && /^\s*javascript:/i.test(a.value))) el.removeAttribute(a.name); }));
    return d.body.innerHTML;
}
if (window.customElements && !customElements.get('cv-html')) customElements.define('cv-html', class extends HTMLElement {
    connectedCallback() { if (this.shadowRoot) return; const sh = this.attachShadow({ mode: 'open' }); sh.innerHTML = '<style>:host{display:block;max-width:100%;overflow-x:auto}img{max-width:100%}</style>' + cleanHtml(this.getAttribute('data-src') || ''); }
});
// 상태창 값: ``` 울타리 줄 빼고 · HTML 이면 그려 줌
const valHtml = x => { const t = String(x).split('\n').filter(l => !FENCE.test(l)).join('\n').trim(); return isHtml(t) ? `<cv-html data-src="${esc(t)}"></cv-html>` : esc(t); };
/* HTML 상태창도 형광펜 · 하트 되게: 글자 조각마다 원문 위치(data-o) 붙여서 페이지에 바로 그림 (<style> 있으면 예전처럼 따로 그림) */
function htmlRuns(t, base, marks) {
    let out = '', k = 0;
    const mkAt = q => marks && marks.find(x => base + q >= x.a && base + q < x.b) || null;
    while (k < t.length) {
        if (t[k] === '<') {
            if (t.startsWith('<!--', k)) { const j = t.indexOf('-->', k); k = j < 0 ? t.length : j + 3; continue; }
            const m = /^<\/?[a-zA-Z][^>]*>/.exec(t.slice(k, k + 4000));
            if (m) { out += m[0]; k += m[0].length; continue; }
        }
        let j = t.indexOf('<', k + 1); if (j < 0) j = t.length;
        if (!t.slice(k, j).trim()) { out += t.slice(k, j); k = j; continue; }
        let a = k;
        while (a < j) {
            const mk = mkAt(a); let b = a + 1;
            while (b < j && mkAt(b) === mk) b++;
            out += `<span class="r${mk ? ' ' + mk.c : ''}"${mk ? ` data-h="${esc(mk.id)}"` : ''} data-o="${base + a}">${t.slice(a, b)}</span>`;
            a = b;
        }
        k = j;
    }
    return out;
}
function fenceHtml(body, at, base, marks) {
    const lead = (/^\n*/.exec(body) || [''])[0].length;
    const t = body.replace(/^\n+|\n+$/g, '');
    if (!t.trim()) return '';
    if (!isHtml(t)) return `<div class="cv-fence"${at}>${esc(t)}</div>`;
    if (base == null || /<style\b/i.test(t)) return `<div class="cv-fence html"${at}><cv-html data-src="${esc(t)}"></cv-html></div>`;
    return `<div class="cv-fence html lt"${at}>${cleanHtml(htmlRuns(t, base + lead, marks))}</div>`;
}
// 한 줄 → 나레이션 · 대사 조각 [시작, 끝] (줄 안 위치) · 섞여 있지 않으면 null
const SEG_RE = /(?<!\*)\*(?!\*)[^*\n]+?(?<!\*)\*(?!\*)|"[^"\n]*"|“[^”\n]*”/g;
function mixSplit(line) {
    if (/[<\[]/.test(line) || /^\s*([#>-]\s|\*\s|[^\s:：*"“]{1,12}\s*[:：])/.test(line) || EMO.test(line)) return null;
    const ms = [...line.matchAll(SEG_RE)].map(m => ({ a: m.index, t: m[0][0] === '*' ? 'n' : 'd' }));
    if (ms.length < 2 || ms.every(m => m.t === ms[0].t)) return null;
    const cuts = [0];
    for (let i = 1; i < ms.length; i++) if (ms[i].t !== ms[i - 1].t) cuts.push(ms[i].a);
    const out = [];
    cuts.forEach((c, i) => {
        let a = c, b = i + 1 < cuts.length ? cuts[i + 1] : line.length;
        while (a < b && /\s/.test(line[a])) a++; while (b > a && /\s/.test(line[b - 1])) b--;
        if (b > a) out.push([a, b]);
    });
    return out.length > 1 ? out : null;
}
function fmt(s, marks) {
    s = String(s || '');
    const out = []; let ul = null, pos = 0, prevK = null, blank = false;   // blank: 바로 앞이 빈 줄 → 문단 사이 (pb)
    const bub = bubMode();
    const flushUl = () => { if (ul) { out.push(`<ul>${ul.join('')}</ul>`); ul = null; prevK = null; } };
    let im = null, imT = '', imCont = null;   // 메시지 묶음
    const flushIm = () => {
        if (im && im.length) {
            const rows = im.map((r, j) => { const nx = im[j + 1], end = !nx || nx.who !== r.who || (nx.t || '') !== (r.t || ''); return `<div class="imr${r.who ? ' w-' + r.who : ''}${end ? ' end' : ''}"><p class="imb" data-l="${r.at}">${r.html}</p>${end ? `<span class="tm">${esc(r.t)}</span>` : ''}</div>`; }).join('');
            out.push(`<div class="cv-im${blank ? ' pb' : ''}">${rows}</div>`); prevK = null; blank = false;
        }
        im = null; imT = ''; imCont = null;
    };
    const LS = s.split('\n');
    // 케덕 턴: *나레이션* "대사" 가 한 줄에 붙어 있으면 따로 줄로 (글 화면 · 울타리 안은 그대로)
    const IT = []; { let p0 = 0, inF = false; for (const l of LS) {
        const sp = !inF && !FENCE.test(l) ? mixSplit(l) : null;
        if (FENCE.test(l)) inF = !inF;
        if (sp) sp.forEach(([a, b]) => IT.push({ line: l.slice(a, b), ls: p0 + a, sub: true, nx: p0 + l.length + 1 }));
        else IT.push({ line: l, ls: p0, nx: p0 + l.length + 1 });
        p0 += l.length + 1;
    } }
    let fence = null;   // { at, lines }
    for (let li = 0; li < IT.length; li++) {
        const line = IT[li].line, sub = IT[li].sub;
        const ls = IT[li].ls, le = ls + line.length; pos = IT[li].nx;
        if (fence) { if (FENCE.test(line)) { out.push(fenceHtml(fence.lines.join('\n'), ` data-l="${fence.at}"`, fence.b0, marks)); fence = null; } else fence.lines.push(line); continue; }
        if (FENCE.test(line)) { flushIm(); flushUl(); fence = { at: ls, b0: pos, lines: [] }; prevK = null; blank = false; continue; }
        if (/^\s*(document|markdown|html|code|css)\s*[:：]\s*$/i.test(line) && FENCE.test(IT.slice(li + 1).map(x => x.line).find(x => x.trim()) || '')) continue;   // 울타리 바로 위 'document:' 같은 이름표 줄은 숨김
        if (!line.trim()) { imCont = null; if (im) continue; if (out.length || ul) blank = true; continue; }
        { const r = imParse(line, imCont);
          if (r) { flushUl(); im = im || []; imCont = r.cont; const h = r.b > r.a ? runs(s, ls + r.a, ls + r.b, marks) : ''; if (h) im.push({ who: r.who, html: h, t: r.t || (r.c && im.length ? im[im.length - 1].t : imT), at: ls }); continue; }
          if (im) flushIm(); }
        if (EMO.test(line) || /^\s*(<!--[\s\S]*?-->|\{\{\s*img::[^}]*\}\})\s*$/i.test(line)) continue;
        const p = lineParts(s, ls, le);
        if (p.kind === 'hr') { flushUl(); out.push('<hr>'); blank = false; continue; }
        const html = runs(s, p.i, p.e, marks);
        if (!html) continue;
        const body = s.slice(p.i, p.e).trim();
        const cls = p.role ? ROLE_CLS[p.role] : p.narr ? 't-n' : QO.includes(body[0]) ? 't-d' : plainTalk && !/[*"“「『]/.test(body) ? 't-d t-pl' : 't-x';
        const at = ` data-l="${ls}"` + (sub ? ` data-e="${le}"` : '');   // 나눠 보인 줄: 줄 끝 (꾸미기 줄 종류 바꾸기가 그 조각만)
        if (p.kind === 'li') { (ul = ul || []).push(`<li class="${cls}"${at}>${html}</li>`); blank = false; continue; }
        flushUl();
        const pb = blank ? ' pb' : ''; blank = false;
        const ln = `<p class="${cls}${p.h ? ' h' + p.h : ''}${pb}"${at}>${html}</p>`;
        if (bub && !p.h && /^t-[dmp]\b/.test(cls)) {
            const k = cls === 't-m' ? 'm' : cls === 't-p' ? 'p' : '';
            let i2 = p.i, e2 = p.e, h2 = html; while (i2 < e2 && /\s/.test(s[i2])) i2++; while (e2 > i2 && /\s/.test(s[e2 - 1])) e2--;
            const qi = QO.indexOf(s[i2]);
            if (qi >= 0 && e2 - i2 > 2 && s[e2 - 1] === QC[qi]) h2 = runs(s, i2 + 1, e2 - 1, marks) || html;   // 말풍선엔 큰따옴표 빼고 (원문 위치는 그대로)
            out.push(bubWrap(`<p class="${cls}"${at}>${h2}</p>`, k, prevK === k, pb)); prevK = k;
        }
        else { out.push(ln); prevK = null; }
    }
    if (fence) out.push(fenceHtml(fence.lines.join('\n'), ` data-l="${fence.at}"`, fence.b0, marks));
    flushIm(); flushUl();
    return out.join('');
}
// 화면 위치(꾸미기에서 드래그한 곳) → 원문 글자 위치
function rawPoint(node, off) {
    if (node.nodeType === 3) { const r = node.parentElement && node.parentElement.closest('.r'); return r ? +r.dataset.o + Math.min(off, node.data.length) : null; }
    const kids = node.childNodes;
    const firstRun = el => el && (el.classList && el.classList.contains('r') ? el : el.querySelector && el.querySelector('.r'));
    for (let j = off; j < kids.length; j++) { const r = firstRun(kids[j]); if (r) return +r.dataset.o; }
    for (let j = Math.min(off, kids.length) - 1; j >= 0; j--) { const rs = kids[j].querySelectorAll ? kids[j].querySelectorAll('.r') : []; const r = rs.length ? rs[rs.length - 1] : (kids[j].classList && kids[j].classList.contains('r') ? kids[j] : null); if (r) return +r.dataset.o + r.textContent.length; }
    return null;
}
// 줄 종류 바꾸기 (나레이션 · 민트 · 핑크 · 모브 · 대사 · 메시지 · 보통) — 키보드 툴바 · 꾸미기 같이 씀
const NAME = { mint: '민트', pink: '핑크', mob: '모브' };
function lineSplit(l) {
    const lead = (/^\s*/.exec(l) || [''])[0];
    let body = l.trim().replace(/^#{1,3}\s+/, '').replace(/^[\-•]\s+/, '');
    if (/^\*\s+/.test(body) && !isNarr(body)) body = body.replace(/^\*\s+/, '');
    const r = ROLE.exec(body);
    return { lead, role: r ? r[1] : '', body: r ? body.slice(r[0].length) : body };
}
const unNarr = b => isNarr(b) ? b.slice(1, -1).trim() : b;
const unQuote = b => { const m = /^["“「『]([\s\S]*)["”」』]$/.exec(b); return m ? m[1].trim() : b; };
// 메시지 줄: [이름: 내용] (내 말이면 핑크 이름 · 답이면 민트 이름) · 다른 종류로 바꾸면 안쪽 글만 남김
const msgOf = l => { const r = imParse(l, null); return r && r.b > r.a ? l.slice(r.a, r.b) : null; };
function hasRole(l, k) {
    if (k === 'msg') return msgOf(l) != null;
    { const m = msgOf(l); if (m != null) l = (/^\s*/.exec(l) || [''])[0] + m; }
    const x = lineSplit(l);
    if (k === 'nar') return !x.role && isNarr(x.body);
    if (NAME[k]) return x.role === NAME[k];
    if (k === 'talk') return QO.includes(x.body[0]);
    return false;
}
function setRole(l, k, on, part) {
    if (!l.trim()) return l;
    { const m = msgOf(l); if (m != null) { l = (/^\s*/.exec(l) || [''])[0] + m; if (k === 'msg') return on ? l.replace(/^(\s*)(.*)$/, (z, a, b) => `${a}[${chOf(part === 'q' ? 'p' : 'm').name}: ${b}]`) : l; } }
    const x = lineSplit(l), pre = x.role ? x.role + ': ' : '';
    if (k === 'msg') return on ? x.lead + `[${chOf(part === 'q' ? 'p' : 'm').name}: ${unQuote(unNarr(x.body))}]` : l;
    if (k === 'plain') return x.lead + unQuote(unNarr(x.body));
    if (k === 'nar') return x.lead + (on ? `*${unQuote(unNarr(x.body))}*` : unNarr(x.body));
    if (NAME[k]) { const b = unNarr(x.body); return x.lead + (on ? `${NAME[k]}: ${k !== 'mob' && !QO.includes(b[0]) ? `"${b}"` : b}` : x.body); }   // 민트 · 핑크 = 그 사람 대사 (큰따옴표 같이)
    if (k === 'talk') { const b = unNarr(x.body); return x.lead + pre + (on ? (QO.includes(b[0]) ? b : `"${b}"`) : unQuote(b)); }
    return l;
}
function roleLines(text, k, part) {
    const has = text.split('\n').filter(l => l.trim());
    const all = k !== 'plain' && has.length && has.every(l => hasRole(l, k));
    return text.split('\n').map(l => l.trim() ? setRole(l, k, !all, part) : l).join('\n');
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
const snip = (s, n) => clean(s).split('\n').filter(l => !EMO.test(l)).join(' ').replace(/<[^>]+>/g, '').replace(/\*+|\+\+|~~|==/g, '').replace(/^\s*(민트|핑크|모브)\s*[:：]\s*/, '').replace(/\s+/g, ' ').trim().slice(0, n || 70);
// 턴 제목 기본값: 그 턴 이야기 시간에 맞는 케덕 메모리 한 줄 → 없으면 본문 앞부분
function ltmLine(t) {
    if (!st.data || !st.stMap) return '';
    const d = st.stMap.get(String(t.id)), tm = storyTime(t);
    const xs = ltmItems(true).filter(x => x.d && x.d === d); if (!xs.length) return '';
    const timeOf = x => (/ (\d{1,2}:\d{2})$/.exec(x.key) || [])[1] || '', pad = v => v.padStart(5, '0');
    const fit = tm ? xs.filter(x => timeOf(x) && pad(timeOf(x)) <= pad(tm)).pop() : null;
    const x = fit || xs[0];
    const line = x.text.split('\n').map(l => l.replace(/^\s*\[\d{1,2}:\d{2}\]\s*/, '').replace(/^\s*[-*•#>]+\s*/, '').trim()).find(Boolean) || '';
    const m = /^(.{2,30}?)\s*[:：]\s/.exec(line);   // '[HH:MM] 제목: 행동→…' 이면 제목만
    return snip(m ? m[1] : line, 40);
}
const turnTitle = t => { const x = view(t); return ltmLine(t) || snip(x.a || x.q, 24); };
// 형광펜 (첫 화면 모음 · index.json hl) → 이 턴 글에서 위치 찾기 (저장한 자리에서 가장 가까운 같은 글)
function marksFor(t, part, raw) {
    const hs = ((st.idx && st.idx.hl) || []).filter(h => h.room === st.room && h.tid === String(t.id) && h.part === part && h.text);
    const out = [];
    for (const h of hs) {
        let best = -1, j = raw.indexOf(h.text);
        while (j >= 0) { if (best < 0 || Math.abs(j - (h.a || 0)) < Math.abs(best - (h.a || 0))) best = j; j = raw.indexOf(h.text, j + 1); }
        if (best >= 0) out.push({ a: best, b: best + h.text.length, c: h.c === 'p' ? 'hp' : 'hm', id: h.id });
    }
    return out;
}
const tmemOn = id => !!(st.cm && st.cm.some(x => x.type === 'turns' && (x.ids || []).includes(String(id))));
const SVG = {
    mem: '<svg viewBox="0 0 24 24"><path d="M7 4.5h10v15l-5-3.6-5 3.6z"/><path d="M12 8.2v5M9.5 10.7h5"/></svg>',
    go: '<svg viewBox="0 0 24 24"><path d="M5 12h13M13 7l5 5-5 5"/></svg>',
    pen: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>',
    plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
    check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    swap: '<svg viewBox="0 0 24 24"><path d="M7 7h11l-3-3M17 17H6l3 3"/></svg>',
    undo: '<svg viewBox="0 0 24 24"><path d="M9 7L5 11l4 4"/><path d="M5 11h9a5 5 0 0 1 0 10h-2"/></svg>',
    sort: '<svg viewBox="0 0 24 24"><path d="M8 5v14M4.5 15.5 8 19l3.5-3.5"/><path d="M16 19V5M12.5 8.5 16 5l3.5 3.5"/></svg>',
    x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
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
        const eps = st.data.eps || [], me = memEps();
        const mem = id => { const h = st.cm && st.cm.find(y => y.key === 'ep:' + id); return h ? 'on' : ''; };
        return `<div class="cv-ph"><b>에피소드 ${eps.length}개</b><button data-act="pane" data-v="">닫기</button></div>
            <div class="cv-btns"><button data-act="ep-new">${st.pick ? '만들기 취소' : '+ 턴 골라서 만들기'}</button><button class="sub${st.aiEp ? ' busy' : ''}" data-act="ep-ai">AI로 묶기</button></div>
            ${st.aiEp ? '<p class="cv-hint cv-aiing">AI가 묶는 중… (1~3분 · 다른 거 해도 돼요)</p>' : ''}
            ${me.length ? `<div class="cv-mh"><b>케덕 메모리 에피소드 ${me.length}개</b><span>메모리의 [EP] 줄로 자동 · AI 안 씀</span></div>` + me.map(ep => `<div class="cv-ep">
                <button class="cv-hit" data-act="jump" data-v="${esc(ep.from)}" data-ep="${esc(ep.id)}"${ep.n ? '' : ' disabled'}><i>${esc(ep.d1 === ep.d2 ? kDate(ep.d1) : kDate(ep.d1) + ' ~ ' + kDate(ep.d2))} · ${ep.n}턴</i><span>${ep.kind === 'info' ? '<em class="cv-tag">정보 · OOC</em> ' : '<em class="cv-tag">메모리</em> '}<b>${esc(ep.title)}</b></span></button>
                ${ep.n ? `<div class="cv-epb"><button data-act="ep-copy" data-v="${esc(ep.id)}">글 복사</button><button data-act="ep-send" data-v="${esc(ep.id)}">${sendLbl(ep)}</button><button class="${mem(ep.id)}" data-act="ep-mem" data-v="${esc(ep.id)}">${mem(ep.id) ? '시온 기억 ✓' : '시온 기억에 넣기'}</button></div>` : ''}
            </div>`).join('') + (eps.length ? '<div class="cv-mh"><b>직접 · AI로 만든 에피소드</b></div>' : '') : ''}
            ${eps.map(ep => `<div class="cv-ep">
                <button class="cv-hit" data-act="jump" data-v="${esc(ep.from)}" data-ep="${esc(ep.id)}"><i>${esc(ep.d1 === ep.d2 ? kDate(ep.d1) : kDate(ep.d1) + ' ~ ' + kDate(ep.d2))} · ${ep.n}턴</i><span>${ep.kind === 'info' ? '<em class="cv-tag">정보 · OOC</em> ' : ''}${ep.auto ? '<em class="cv-tag">AI</em> ' : ''}<b>${esc(ep.title)}</b>${ep.memo ? `<br><small>${esc(ep.memo)}</small>` : ''}</span></button>
                <div class="cv-epb"><button data-act="ep-copy" data-v="${esc(ep.id)}">글 복사</button><button data-act="ep-send" data-v="${esc(ep.id)}">${sendLbl(ep)}</button><button data-act="ep-memo" data-v="${esc(ep.id)}">메모 · 이름</button><button class="${mem(ep.id)}" data-act="ep-mem" data-v="${esc(ep.id)}">${mem(ep.id) ? '시온 기억 ✓' : '시온 기억에 넣기'}</button><button class="cv-ic" data-act="ep-del" data-v="${esc(ep.id)}" aria-label="에피소드 지우기">${SVG.trash}</button></div>
            </div>`).join('')}
            ${st.copyBox ? `<textarea class="cv-copybox" readonly rows="6">${esc(st.copyBox)}</textarea>` : ''}
            <p class="cv-hint">에피소드는 턴 범위에 붙인 이름표예요 · 글은 그대로 · 꾹 누르면 그 턴만 보기</p>`;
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
async function jump(id, q) {
    id = String(id);
    if (st.epOnly) { const tt = st.data.turns.find(x => String(x.id) === id); if (!tt || !epIn(tt)) { st.epOnly = null; await render(); } }
    if (q) { findClear(); st.sfind = { id, q }; }
    let el = root.querySelector(`.cv-t[data-tid="${CSS.escape(id)}"]`);
    if (!el && moreMonths().length && !(st.sdMap && st.sdMap.has(id))) { await work(null, '불러오는 중…', async () => { await loadAll(); await render(); }); el = root.querySelector(`.cv-t[data-tid="${CSS.escape(id)}"]`); }
    if (!el && st.sdMap && st.sdMap.has(id)) { const k = st.sdMap.get(id); st.onlyM = k === '날짜 없음' ? k : k.slice(0, 7); await render(); el = root.querySelector(`.cv-t[data-tid="${CSS.escape(id)}"]`); }   // 다른 달이면 그 달로
    if (!el) return note('그 턴을 못 찾았어요 (지워졌을 수 있어요)');
    const day = el.closest('.cv-day'); if (day && !day.open) day.open = true;
    requestAnimationFrame(() => {
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        root.querySelectorAll(`.cv-t[data-tid="${CSS.escape(id)}"]`).forEach(x => { x.classList.remove('flash'); void x.offsetWidth; x.classList.add('flash'); });
        if (q) findMark();
    });
}
// 검색 결과로 간 턴: 찾은 글자에 형광 (화면에만 · 글자 누르면 · 꾸미기 · 고치기 · 다음 검색 때 지움)
function findClear() {
    st.sfind = null;
    root.querySelectorAll('mark.cv-sfind').forEach(m => { const p = m.parentNode; p.replaceChild(document.createTextNode(m.textContent), m); p.normalize(); });
}
function findMark() {
    const f = st.sfind; if (!f || !f.q) return;
    root.querySelectorAll('mark.cv-sfind').forEach(m => { const p = m.parentNode; p.replaceChild(document.createTextNode(m.textContent), m); p.normalize(); });
    const q = f.q.toLowerCase();
    root.querySelectorAll(`.cv-t[data-tid="${CSS.escape(f.id)}"] .cv-x`).forEach(x => {
        const tw = document.createTreeWalker(x, NodeFilter.SHOW_TEXT), list = [];
        for (let n = tw.nextNode(); n; n = tw.nextNode()) if (n.nodeValue.toLowerCase().includes(q)) list.push(n);
        list.forEach(n => {
            let i, t = n;
            while (t && (i = t.nodeValue.toLowerCase().indexOf(q)) >= 0) {
                const hit = t.splitText(i), rest = hit.splitText(q.length), m = document.createElement('mark');
                m.className = 'cv-sfind'; m.title = '누르면 형광 지움'; hit.parentNode.replaceChild(m, hit); m.appendChild(hit);
                m.addEventListener('click', e => { e.stopPropagation(); findClear(); });
                t = rest;
            }
        });
    });
}
async function saveRoom(fn, msg) {
    if (!window.ghdb.hasToken()) throw new Error('이 기기에 GitHub 토큰이 없어요');
    const p = roomPath(st.room), uuid = st.room;
    const out = await (await R()).commit(msg, {}, { [p]: { fallback: null, mutate: cur => { cur = cur || { uuid }; fn(cur); return cur; } } });
    ['hearts', 'eps', 'ltmEdit', 'ltmHide'].forEach(k => { st.data[k] = out[p][k]; });
}
async function toggleHeart(id) {
    id = String(id);
    const t = st.data.turns.find(x => String(x.id) === id); if (!t) return;
    const on = !(st.data.hearts || {})[id], x = view(t);
    await saveRoom(cur => { cur.hearts = cur.hearts || {}; if (on) cur.hearts[id] = { k: tKey(t), d: st.sdMap.get(id) || '', x: snip(x.a || x.q) }; else delete cur.hearts[id]; }, `케덕 백업: 하트 ${on ? '♥' : '뺌'}`);
    root.querySelectorAll(`.cv-heart[data-v="${CSS.escape(id)}"]`).forEach(b => b.classList.toggle('on', on));
    redrawTools();
}
// 턴 범위 고르기 (에피소드 · 미분류함 화): 시작 턴 → 끝 턴 (다시 누르면 끝만 바뀜) → 아래 바 '날짜 ~ 날짜 · n턴 선택' 누르면 이름
function pickRange() {
    const p = st.pick; if (!p || !p.from || !st.data) return null;
    const byId = i => st.data.turns.find(x => String(x.id) === String(i));
    let a = byId(p.from), b = byId(p.to || p.from); if (!a || !b) return null;
    if (tKey(b) < tKey(a)) [a, b] = [b, a];
    const k1 = tKey(a), k2 = tKey(b);
    return { a, b, k1, k2, ts: st.data.turns.filter(t => { const k = tKey(t); return k >= k1 && k <= k2; }) };
}
function markPick() {
    root.querySelectorAll('.cv-t.pk').forEach(x => x.classList.remove('pk'));
    const r = pickRange();
    if (r) r.ts.forEach(t => root.querySelectorAll(`.cv-t[data-tid="${CSS.escape(String(t.id))}"]`).forEach(x => x.classList.add('pk')));
    root.classList.toggle('cv-picking', !!st.pick);
    let bar = root.querySelector('#cv-pickbar');
    if (!st.pick) { if (bar) bar.remove(); return; }
    if (!bar) { bar = document.createElement('div'); bar.id = 'cv-pickbar'; root.appendChild(bar); }
    const dd = t => { const d = st.sdMap && st.sdMap.get(String(t.id)); return d && d !== '날짜 없음' ? kDate(d) : ''; }, x = '<button type="button" class="x" data-act="pick-x" aria-label="고르기 취소">✕</button>';
    bar.innerHTML = r ? `<button type="button" class="go" data-act="pick-go"><b>${esc([dd(r.a), dd(r.b)].filter((v, i, l) => v && l.indexOf(v) === i).join(' ~ '))}${dd(r.a) ? ' · ' : ''}${r.ts.length}턴 선택</b><small>${st.pick.to ? '누르면 이름 정하기 · 끝 턴 다시 누르면 바뀜' : '끝 턴을 눌러요 · 한 턴이면 여기 누르기'}</small></button>${x}`
        : `<span>시작 턴을 눌러요</span>${x}`;
}
function pickTurn(id) { if (!st.pick.from) st.pick.from = String(id); else st.pick.to = String(id); markPick(); }
async function pickGo(btn) {
    const r = pickRange(); if (!r) return;
    if (pickHook(r.a, r.b)) return;
    const ex = (st.data.eps || []).find(x => x.k1 === r.k1 && x.k2 === r.k2);
    if (ex) return note(`같은 범위 에피소드가 벌써 있어요 · '${ex.title}'`);   // 중복 막기
    const res = await ask({ title: '에피소드 이름', fields: [{ value: turnTitle(r.a), ph: '예: 바다 데이트' }], ok: '만들기' }), title = res && res[0];
    if (title == null || !title.trim()) return;   // 취소: 고른 범위는 그대로
    const ep = { id: Date.now().toString(36), title: title.trim(), from: String(r.a.id), to: String(r.b.id), k1: r.k1, k2: r.k2, d1: st.sdMap.get(String(r.a.id)) || '', d2: st.sdMap.get(String(r.b.id)) || '', n: r.ts.length, at: new Date().toISOString() };
    await work(btn, '저장 중…', async () => {
        await saveRoom(cur => { cur.eps = (cur.eps || []).filter(x => !(x.k1 === ep.k1 && x.k2 === ep.k2)).concat(ep).sort((x, y) => x.k1 < y.k1 ? 1 : -1); }, '케덕 백업: 에피소드');
        st.pick = null; markPick(); st.pane = 'ep'; redrawTools();
        const del = async () => { await saveRoom(cur => { cur.eps = (cur.eps || []).filter(x => x.id !== ep.id); }, '케덕 백업: 에피소드 지움'); redrawTools(); }, add = async () => { await saveRoom(cur => { cur.eps = (cur.eps || []).filter(x => !(x.k1 === ep.k1 && x.k2 === ep.k2)).concat(ep).sort((x, y) => x.k1 < y.k1 ? 1 : -1); }, '케덕 백업: 에피소드'); redrawTools(); };
        popRec('에피소드 만듦', del, add);
        note(`에피소드 '${ep.title}' · ${ep.n}턴 · 꾹 누르면 그 턴만 보여요`);
    });
}
// 에피소드 꾹 → 그 턴만 보기 (위에 제목 · 전체 보기) · 뒤로 = 케덕 백업 첫 화면
const epIn = t => { const k = tKey(t); return k >= st.epOnly.k1 && k <= st.epOnly.k2; };
async function epShow(ep) {
    if (!ep || !ep.n) return;
    histPush();
    st.epOnly = { id: ep.id, title: ep.title, k1: ep.k1, k2: ep.k2 }; st.pane = null;
    await work(null, '불러오는 중…', async () => { if (moreMonths().length) await loadAll(); await render(); window.scrollTo(0, 0); });
}
const epHead = () => st.epOnly ? `<div class="cv-eponly"><b>${esc(st.epOnly.title)}</b><span>에피소드만 보는 중</span><button type="button" data-act="ep-all">전체 보기</button></div>` : '';
function epLong() {
    let tm = 0, fired = false, x0 = 0, y0 = 0;
    const stop = () => { clearTimeout(tm); tm = 0; };
    root.addEventListener('pointerdown', e => {
        const h = e.target.closest('.cv-ep .cv-hit[data-ep]'); if (!h) return;
        fired = false; x0 = e.clientX; y0 = e.clientY; stop();
        tm = setTimeout(() => { tm = 0; fired = true; if (navigator.vibrate) navigator.vibrate(15); epShow(epOf(h.dataset.ep)); }, 520);
    });
    root.addEventListener('pointermove', e => { if (tm && Math.hypot(e.clientX - x0, e.clientY - y0) > 10) stop(); });
    ['pointerup', 'pointercancel'].forEach(k => root.addEventListener(k, stop));
    root.addEventListener('click', e => { if (fired && e.target.closest('.cv-ep .cv-hit')) { fired = false; e.preventDefault(); e.stopImmediatePropagation(); } }, true);
    root.addEventListener('contextmenu', e => { if (e.target.closest('.cv-ep .cv-hit')) e.preventDefault(); });
}
// 브라우저 뒤로: 방 · 에피소드만 보기 → 케덕 백업 첫 화면 (사이트 밖으로 안 나감)
function histPush() { try { if (!(history.state && history.state.cv)) history.pushState({ cv: 1 }, '', location.href); } catch (e) {} }
function histInit() {
    if (histInit.on) return; histInit.on = true;
    window.addEventListener('popstate', () => { if (root && root.isConnected && (st.room || st.epOnly)) goBack(); });
}
const pickHook = () => false;   // (bang 미분류함은 화로 묶기)
function goBack() {   // 뒤로 (버튼 · 브라우저) → 케덕 백업 첫 화면
    Object.assign(st, { room: null, data: null, open: null, onlyM: null, openFor: null, pane: null, q: '', res: null, pick: null, msel: null, aiEp: 0, epOnly: null }); markPick(); markSel(); render();
}
// 드림홈(뱅.love)으로: 주소에 방 · 에피소드 id 만 (제목 · 글은 안 실음) → 거기서 카테고리 · 시리즈 골라 화로 (글 복사 없이 턴 범위만)
const sendLbl = () => '드림홈으로';
function sendEp(ep) { if (!ep || !ep.n) return; window.open('https://xn--oi3b.love/bunny/#sendep=' + encodeURIComponent(st.room + '/' + ep.id), '_blank', 'noopener'); note('드림홈에서 카테고리 · 시리즈 고르면 화로 들어가요'); }
const epOf = id => st.data ? (st.data.eps || []).concat(memEps()).find(x => x.id === id) : null;
// 케덕 메모리의 [EP] 이름 줄 → 에피소드 (AI 없이 · 그 시간부터 다음 [EP] 전까지의 턴)
function memEps() {
    if (!st.data || !st.stMap) return [];
    const gs = [];
    for (const x of ltmItems(true)) { if (!x.d || !x.ep) continue; const g = gs[gs.length - 1]; if (g && g.title === x.ep) g.items.push(x); else gs.push({ title: x.ep, items: [x] }); }
    const nk = k => { const m = /^(\d{4}-\d{2}-\d{2})(?: (\d{1,2}:\d{2}))?/.exec(k) || []; return (m[1] || '') + ' ' + (m[2] || '00:00').padStart(5, '0'); };
    const tk = t => (st.stMap.get(String(t.id)) || '') + ' ' + (storyTime(t) || '00:00').padStart(5, '0');
    return gs.map((g, i) => {
        const k1 = nk(g.items[0].key), k2 = gs[i + 1] ? nk(gs[i + 1].items[0].key) : '9999';
        const ts = st.data.turns.filter(t => { const k = tk(t); return k >= k1 && k < k2; });
        const a = ts[0], b = ts[ts.length - 1];
        return { id: 'm' + k1.replace(/\D/g, ''), title: g.title, mem: true, kind: /^\s*ooc\s*$/i.test(g.title) ? 'info' : 'ep', d1: (a && st.sdMap.get(String(a.id))) || g.items[0].d, d2: (b && st.sdMap.get(String(b.id))) || g.items[g.items.length - 1].d, n: ts.length,
            from: a ? String(a.id) : '', to: b ? String(b.id) : '', k1: a ? tKey(a) : '~', k2: b ? tKey(b) : '' };
    });
}
async function epTurns(ep) {
    const first = st.data.turns[0];
    if (moreMonths().length && (!first || tKey(first) > ep.k1)) await loadAll();
    return st.data.turns.filter(t => tKey(t) >= ep.k1 && tKey(t) <= ep.k2);
}
async function epText(ep) {
    const ts = await epTurns(ep);
    const days = chatDays(st.data.turns), dm = new Map(st.data.turns.map((t, i) => [t, days[i]]));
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
async function aiEpPoll(room, prev) {
    const t0 = Date.now();
    while (st.room === room && Date.now() - t0 < 6 * 60e3) {
        await new Promise(r => setTimeout(r, 12000));
        if (st.room !== room) break;
        const d = await (await R()).readJSON(roomPath(room), null).catch(() => null);
        if (d && d.ep_ai_at && d.ep_ai_at !== prev) {
            st.data.eps = d.eps; st.data.ep_ai_at = d.ep_ai_at; st.aiEp = 0;
            try { localStorage.removeItem('cvd_aiep_' + room); } catch (e) {}
            st.pane = 'ep'; redrawTools();
            return note(`AI가 에피소드 ${(d.eps || []).filter(e => e.auto).length}개로 묶었어요`);
        }
    }
    st.aiEp = 0;
    if (st.room === room) { redrawTools(); note('AI 묶기가 아직 안 끝났어요 · 조금 뒤 다시 들어와 보세요'); }
}
async function epMem(ep) {
    if (!st.cm) await loadCm();
    const key = 'ep:' + ep.id;
    if (st.cm.find(y => y.key === key)) { await memPut(key, null, ep.title); return redrawTools(); }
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
    const w = (st.data && st.data.widget) || (!st.room && st.hw);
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
    if (!sk) { box.innerHTML = `<details><summary>상태창</summary><dl>${Object.entries(v).map(([k, x]) => `<dt>${esc(k)}</dt><dd>${valHtml(typeof x === 'string' ? x : JSON.stringify(x))}</dd>`).join('')}</dl></details>`; return; }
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
function lastVals() { if (!st.data) return {}; const t = [...(st.data.turns || [])].reverse().find(x => Object.keys(stVal(x)).length); return t ? stVal(t) : {}; }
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
// 날 · 메모리 정렬 (이 기기 기억): 최신순(기본) / 오래된순
const sortOld = () => { try { return localStorage.getItem('cvd_sort') === 'old'; } catch (e) { return false; } };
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
// 에피소드 줄: [EP] 이름 · [에피소드] 이름 · [에피소드: 이름]
const EPL = /^\s*\[(?:EP|에피소드|에피)\s*(?:[:：]\s*([^\]]*))?\]\s*(.*)$/i;
// 케덕 메모리 → 날짜·시간 조각들 (에피소드 이름 같이)
function ltmDated(text) {
    const out = []; let d = '', ep = '', cur = null;
    for (const line of String(text || '').split('\n')) {
        const dm = /^\s*\[(\d{4})[.\-\/](\d{1,2})[.\-\/](\d{1,2})\]\s*$/.exec(line);
        if (dm) { d = `${dm[1]}-${dm[2].padStart(2, '0')}-${dm[3].padStart(2, '0')}`; cur = null; continue; }
        const em = EPL.exec(line); if (em) { ep = (em[1] || em[2] || '').trim(); cur = null; continue; }
        const nm = /^\s*\[([^\]]+)\]/.exec(line);
        if (nm && !/^\d{1,2}:\d{2}$/.test(nm[1].trim())) { d = ''; cur = null; continue; }   // [관계] 같은 이름 칸
        if (!d) continue;
        const tm = /^\s*\[(\d{1,2}:\d{2})\]/.exec(line);
        if (tm || !cur) { cur = { d, time: tm ? tm[1] : '', ep, lines: [] }; out.push(cur); }
        cur.lines.push(line);
    }
    const seen = {};
    return out.map(x => { let key = x.d + (x.time ? ' ' + x.time : ''); seen[key] = (seen[key] || 0) + 1; if (seen[key] > 1) key += ' #' + seen[key]; return { key, d: x.d, time: x.time, ep: x.ep, text: x.lines.join('\n').trim() }; }).filter(x => x.text);
}
// 메모리 버전 모으기: 케덕이 나중에 줄이거나 다시 써도 예전 조각은 남김 (같은 날짜·시간은 더 나중 것으로)
function accLtm(acc, turns) {
    acc = Object.assign({}, acc || {});
    turns.slice().sort((a, b) => tKey(a) < tKey(b) ? -1 : 1).forEach(t => {
        const v = t.data && t.data.inline_long_term_memory; if (typeof v !== 'string' || !v.trim()) return;
        for (const x of ltmDated(v)) { const o = acc[x.key]; if (!o || msOf(o.at) <= msOf(t.at)) acc[x.key] = { d: x.d, ep: x.ep || '', text: x.text, at: t.at || '' }; }
    });
    return acc;
}
function parseLtm(text) {
    const out = []; let cur = null;
    const push = (key, title, d) => { cur = { key, title, d, lines: [] }; out.push(cur); };
    for (const line of String(text || '').split('\n')) {
        const dm = /^\s*\[(\d{4})[.\-\/](\d{1,2})[.\-\/](\d{1,2})\]\s*$/.exec(line);
        if (dm) { const d = `${dm[1]}-${dm[2].padStart(2, '0')}-${dm[3].padStart(2, '0')}`; push(d, d, d); continue; }
        const nm = !EPL.test(line) && /^\s*\[([^\]]+)\]\s*(.*)$/.exec(line);
        if (nm && !/^\d{1,2}:\d{2}$/.test(nm[1].trim())) { push('#' + nm[1].trim(), nm[1].trim(), ''); if (nm[2].trim()) cur.lines.push(line); continue; }
        if (!cur) push('#앞', '앞부분', '');
        cur.lines.push(line);
    }
    return out.map(x => Object.assign(x, { text: x.lines.join('\n').trim() })).filter(x => x.text);
}
// 케덕 메모리 칸 → 넣을 수 있는 조각: 날짜 칸은 [시간] 줄마다 하나 · 이름 칸(관계 등)은 통째로 · [🔞]:3 같은 짧은 표시는 숨김
// 내가 고친 글(ltmEdit) · 지운 것(ltmHide)은 방 파일에 따로 (케덕 원본은 그대로)
function ltmItems(all) {
    const out = [], ed = st.data.ltmEdit || {}, hide = st.data.ltmHide || [];
    const last = latestLtm(), now = new Set(ltmDated(last).map(x => x.key));
    const acc = accLtm(st.data.ltmAcc, st.data.turns || []);   // 저장해 둔 모든 버전 + 불러온 턴들
    Object.keys(acc).sort().forEach(k => { const x = acc[k]; out.push({ key: k, d: x.d, sec: x.d, title: k, text: x.text, ep: x.ep || '', kept: !now.has(k) }); });
    for (const s of parseLtm(last)) {
        if (s.d) continue;
        if (/^\s*\[[^\]]*\]\s*[:：]?\s*\S{0,8}\s*$/.test(s.text)) continue;
        out.push({ key: s.key, d: '', sec: s.title, title: s.title, text: s.text, whole: true });
    }
    out.forEach(x => { x.orig = x.text; if (ed[x.key] != null) { x.text = ed[x.key]; x.edited = true; } });
    return all ? out : out.filter(x => !hide.includes(x.key));
}
const ICB = (act, v, svg, lbl, cls) => `<button class="cv-ab${cls ? ' ' + cls : ''}" data-act="${act}" data-v="${esc(v)}">${svg}<span>${lbl}</span></button>`;
function rowHtml(id, body, menu, badge) {
    const open = st.rowOpen === id;
    return `<div class="cv-row${open ? ' open' : ''}" data-row="${esc(id)}"><div class="cv-rb">${body}${badge || ''}</div><div class="cv-rm">${menu}</div></div>`;
}
function memBox() {
    const items = ltmItems(), had = st.cm || null;   // 넣어 둔 것 (펼칠 때 불러옴)
    const stOf = x => { const h = had && had.find(y => y.key === x.key); return !h ? '' : h.text === x.text ? 'on' : 'diff'; };
    const ltmRow = x => {
        const s = stOf(x), id = 'ltm:' + x.key, ed = st.rowEdit === id;
        return rowHtml(id, `<p${ed ? ' contenteditable="plaintext-only" class="ed"' : ''}>${esc(x.text)}</p>`,
            ed ? ICB('ltm-save', x.key, SVG.check, '저장') + ICB('ltm-cancel', x.key, SVG.x, '취소')
               : (had ? ICB('mem', x.key, s === 'on' ? SVG.check : SVG.plus, s === 'on' ? '빼기' : s === 'diff' ? '다시 넣기' : '넣기', s === 'on' ? 'on' : '') : '')
                 + ICB('ltm-go', x.key, SVG.go, '턴으로') + ICB('ltm-edit', x.key, SVG.pen, '수정') + ICB('ltm-hide', x.key, SVG.trash, '삭제', 'del'),
            (s ? `<em class="cv-badge ${s}">${s === 'on' ? '넣음' : '바뀜'}</em>` : '') + (x.edited ? '<em class="cv-badge">고침</em>' : '') + (x.kept ? '<em class="cv-badge">예전 메모리</em>' : ''));
    };
    // 이 달(채팅한 달) 턴들의 이야기 날짜에 해당하는 메모리만 · 맞는 턴이 없는 날은 날짜의 달로
    const inM = new Set(), anyD = new Set();
    if (st.sdMap && st.stMap) st.data.turns.forEach(t => { const id = String(t.id), sd = st.stMap.get(id); if (!sd) return; anyD.add(sd); if ((st.sdMap.get(id) || '').slice(0, 7) === st.onlyM) inM.add(sd); });
    const days = [...new Set(items.filter(x => x.d).map(x => x.d))].filter(d => !st.onlyM || inM.has(d) || (!anyD.has(d) && d.slice(0, 7) === st.onlyM)).sort();
    if (!sortOld()) days.reverse();
    const ltm = days.map(d => { const xs = items.filter(x => x.d === d); return `<details class="cv-mem" data-sec="${esc(d)}" data-d="${esc(d)}"${st.memDay && st.memDay.has(d) ? ' open' : ''}><summary><b>${esc(kDate(d))}</b><span>${xs.length}개</span></summary>${xs.map(ltmRow).join('')}</details>`; }).join('')
        + items.filter(x => x.whole).map(x => `<details class="cv-mem" data-sec="${esc(x.title)}"${st.memDay && st.memDay.has(x.title) ? ' open' : ''}><summary><b>${esc(x.title)}</b><span>${x.text.split('\n').length}줄</span></summary>${ltmRow(x)}</details>`).join('');
    const kind = x => x.type === 'turns' ? `턴 ${x.n || ''}개 · 얘기 나오면 원문` : String(x.key).startsWith('sel:') ? '고른 부분' : '케덕 메모리';
    const list = (had || []).slice().sort((a, b) => (b.at || '') < (a.at || '') ? -1 : 1);
    const hadRow = x => { const id = 'had:' + x.key, ed = st.rowEdit === id;
        return rowHtml(id, `<p${ed ? ' contenteditable="plaintext-only" class="ed"' : ''}>${ed ? esc(x.text || '') : `<b>${esc(x.title || '')}</b> <small>${esc(kind(x))}${x.kw && x.kw.length ? ' · ' + esc(x.kw.join(', ')) : ''}</small><br>${esc(snip(x.memo || x.text || '', 90))}`}</p>`,
            ed ? ICB('had-save', x.key, SVG.check, '저장') + ICB('ltm-cancel', x.key, SVG.x, '취소')
               : ICB('had-go', x.key, SVG.go, '턴으로') + ICB('had-edit', x.key, SVG.pen, '수정') + ICB('mem-del', x.key, SVG.trash, '빼기', 'del')); };
    const hid = (st.data.ltmHide || []).length, last = (st.memHist || [])[st.memHist ? st.memHist.length - 1 : 0];
    return `<details class="cv-box cv-mems"${st.memOpen ? ' open' : ''}><summary>시온 기억 <span class="cv-hint">· 고른 것만 갠홈 시온이가 기억해요</span></summary>
        <div class="cv-mtop">${last ? `<button class="cv-undo" data-act="mem-undo">${SVG.undo}<span>실행취소 · ${esc(last.label)}</span></button>` : '<span class="cv-hint">줄을 누르면 메뉴가 나와요</span>'}</div>
        ${had ? '' : '<p class="cv-hint">불러오는 중…</p>'}
        ${items.length || hid ? `<div class="cv-mh"><b>케덕 메모리</b><span>시간마다 · 글을 꾹 눌러 드래그하면 고른 부분만${hid ? ` · 지운 것 ${hid}개 <a href="#" data-act="ltm-unhide">다시 보기</a>` : ''}</span></div>${ltm}` : ''}
        <div class="cv-mh"><b>턴 고르기</b><span>턴을 골라 넣으면 시온이는 제목만 늘 알고, 그 얘기가 나올 때만 원문을 읽어요</span></div>
        <div class="cv-btns"><button class="sub" data-act="msel">${st.msel ? '턴 고르기 그만' : '+ 턴 골라서 넣기'}</button></div>
        ${list.length ? `<div class="cv-mh"><b>넣은 기억 ${list.length}개</b></div>` + list.map(hadRow).join('') : ''}
    </details>`;
}
async function loadCm() {
    const L = await window.ghdb.repo().readJSON(LETTERS, {}).catch(() => ({}));
    st.cm = (L.cave_mem || []).filter(x => x && x.room === st.room);
}
const bare = x => { const o = Object.assign({}, x); ['room', 'char', 'key', 'at'].forEach(k => delete o[k]); return o; };
function pushUndo(label, fn) { (st.memHist = st.memHist || []).push({ label, fn }); if (st.memHist.length > 30) st.memHist.shift(); }
// 넣기 · 바꿔 넣기 (되돌리기 기억)
async function memPut(key, entry, title, full) {
    const before = (st.cm || []).find(y => y.key === key);
    const p = memPlan(st.cm || [], st.room, key, entry);
    if (p.skip) return note(`이미 시온 기억에 들어 있어요 · ${p.skip.title || ''}`);
    let bfull = null;
    if (before && before.type === 'turns' && full == null) bfull = await memFull(key);
    const dfull = {};   // 겹쳐서 빠지는 턴 기억 원문 (되돌릴 때)
    for (const d of p.drop) if (d.type === 'turns') dfull[d.key] = await memFull(d.key);
    await putMem(key, entry, title, full);
    if (p.drop.length) note(`시온 기억에 넣었어요 · ${title} (겹치던 ${p.drop.length}개는 이걸로 합침)`);
    pushUndo((entry ? '넣음 ' : '뺌 ') + title, async () => {
        if (before) await putMem(key, bare(before), before.title, before.type === 'turns' ? (bfull != null ? bfull : await memFull(key)) : undefined); else await putMem(key, null, title);
        for (const d of p.drop) await putMem(d.key, bare(d), d.title, d.type === 'turns' ? dfull[d.key] : undefined);
    });
}
// 넣을 때 겹침 정리: 이미 더 큰 기억 안에 있으면 안 넣음(skip) · 새 것 안에 들어가는 예전 것들은 빼고 새 것 하나로(drop)
const nrm = v => String(v || '').replace(/\s+/g, ' ').trim();
function memPlan(list, room, key, entry) {
    const mine = list.filter(x => x && x.room === room && x.key !== key);
    if (!entry) return { skip: null, drop: [] };
    if (entry.type === 'turns') {
        const ids = (entry.ids || []).map(String), has = x => (x.ids || []).map(String);
        const sub = x => x.type === 'turns' && has(x).length && has(x).every(i => ids.includes(i));
        return { skip: mine.find(x => x.type === 'turns' && !sub(x) && ids.every(i => has(x).includes(i))) || null, drop: mine.filter(sub) };
    }
    const t = nrm(entry.text);
    const sub = x => x.type !== 'turns' && nrm(x.text) && t.includes(nrm(x.text));
    return { skip: mine.find(x => x.type !== 'turns' && !sub(x) && nrm(x.text).includes(t)) || null, drop: mine.filter(sub) };
}
async function memFull(key) { const m = await window.ghdb.repo().readJSON(MEMF, { items: {} }).catch(() => ({ items: {} })); const x = (m.items || {})[st.room + '|' + key]; return x ? x.text : null; }
async function toggleMem(key) {
    const sec = ltmItems().find(x => x.key === key); if (!sec) return;
    const h = st.cm.find(y => y.key === key), off = h && h.text === sec.text;
    await memPut(key, off ? null : { type: 'ltm', d: sec.d, title: sec.title, text: sec.text }, sec.title);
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
    const gone = memPlan(st.cm || [], room, key, entry).drop.filter(x => x.type === 'turns').map(x => x.key);   // 합쳐져 빠지는 턴 기억 원문도 지움
    if (full != null || gone.length || (!entry && old && old.type === 'turns')) j[MEMF] = { fallback: { items: {} }, mutate: cur => {
        cur = cur && cur.items ? cur : { items: {} };
        if (full != null && entry) cur.items[room + '|' + key] = { text: full, at }; else if (full != null || !entry) delete cur.items[room + '|' + key];
        gone.forEach(k => { delete cur.items[room + '|' + k]; });
        return cur;
    } };
    j[LETTERS] = { fallback: {}, mutate: cur => {
        cur = cur || {};
        const drop = new Set(memPlan(cur.cave_mem || [], room, key, entry).drop);
        const list = (cur.cave_mem || []).filter(x => !(x && x.room === room && x.key === key) && !drop.has(x));   // 같은 · 안에 들어가는 기억은 새 것 하나로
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
    st.memDay = new Set([...old.querySelectorAll('.cv-mem[open]')].map(d => d.dataset.sec));
    const tmp = document.createElement('div'); tmp.innerHTML = memBox();
    const nw = tmp.firstElementChild; if (!nw) return;
    old.replaceWith(nw);
    root.querySelectorAll('.cv-tmem').forEach(b => b.classList.toggle('on', tmemOn(b.dataset.v)));
}
// 케덕 메모리 글이 처음 나온 턴 (턴으로 가기)
async function ltmTurn(text) {
    const t1 = String(text || '').split('\n')[0].trim(); if (!t1) return null;
    const find = () => st.data.turns.find(t => t.data && String(t.data.inline_long_term_memory || '').includes(t1));
    let t = find();
    if (!t && moreMonths().length) { await loadAll(); await render(); t = find(); }
    return t;
}
async function memAct(a, b) {
    const key = b.dataset.v;
    if (a === 'mem') return work(b, '시온 기억 저장 중…', () => toggleMem(key));
    if (a === 'mem-undo') { const h = st.memHist.pop(); if (!h) return; return work(b, '되돌리는 중…', async () => { await h.fn(); redrawMem(); note('되돌렸어요 · ' + h.label); }); }
    if (a === 'ltm-go' || a === 'had-go') {
        const x = a === 'ltm-go' ? ltmItems(true).find(y => y.key === key) : (st.cm || []).find(y => y.key === key);
        if (!x) return;
        if (x.type === 'turns' && x.ids && x.ids.length) return jump(x.ids[0]);
        const t = await ltmTurn(x.orig || x.text);
        return t ? jump(t.id) : note('이 메모리가 처음 나온 턴을 못 찾았어요');
    }
    if (a === 'ltm-edit' || a === 'had-edit') {
        const x = (st.cm || []).find(y => y.key === key);
        if (a === 'had-edit' && x && x.type === 'turns') {
            const r = await ask({ title: '시온 기억 고치기', fields: [{ label: '제목', value: x.title || '', hint: '시온이가 늘 아는 한 줄' }, { label: '떠올릴 단어', value: (x.kw || []).join(', '), hint: '쉼표로' }, { label: '메모', value: x.memo || '', hint: '제목 옆에 늘 붙는 한 줄 · 비워도 돼요' }], ok: '저장' });
            if (!r) return; const [title, kw, memo] = r;
            return work(b, '저장 중…', async () => { await memPut(key, Object.assign(bare(x), { title: title.trim() || x.title, kw: kwOf(kw), memo: memo.trim() }), title.trim() || x.title); redrawMem(); });
        }
        st.rowEdit = (a === 'ltm-edit' ? 'ltm:' : 'had:') + key; st.rowOpen = st.rowEdit; redrawMem();
        const p = root.querySelector('.cv-mems .cv-row.open p.ed'); if (p) { if (p.contentEditable !== 'plaintext-only') p.contentEditable = 'true'; p.focus(); }
        return;
    }
    if (a === 'ltm-cancel') { st.rowEdit = null; return redrawMem(); }
    if (a === 'ltm-save') {
        const p = b.closest('.cv-row').querySelector('p.ed'), val = p.innerText.replace(/\u00a0/g, ' ').trim();
        const x = ltmItems(true).find(y => y.key === key); if (!x) return;
        const prev = (st.data.ltmEdit || {})[key];
        return work(b, '저장 중…', async () => {
            await saveRoom(cur => { cur.ltmEdit = cur.ltmEdit || {}; if (val === x.orig) delete cur.ltmEdit[key]; else cur.ltmEdit[key] = val; }, '케덕 메모리 고침');
            pushUndo('고침 ' + x.title, () => saveRoom(cur => { cur.ltmEdit = cur.ltmEdit || {}; if (prev == null) delete cur.ltmEdit[key]; else cur.ltmEdit[key] = prev; }, '케덕 메모리 고침 되돌림'));
            const h = (st.cm || []).find(y => y.key === key);
            if (h) await putMem(key, Object.assign(bare(h), { text: val }), x.title);   // 이미 넣은 거면 시온 기억도 같이
            st.rowEdit = null; redrawMem(); note('고쳤어요 (케덕 원본은 그대로)');
        });
    }
    if (a === 'had-save') {
        const p = b.closest('.cv-row').querySelector('p.ed'), val = p.innerText.replace(/\u00a0/g, ' ').trim();
        const x = (st.cm || []).find(y => y.key === key); if (!x || !val) return;
        return work(b, '저장 중…', async () => { await memPut(key, Object.assign(bare(x), { text: val }), x.title); st.rowEdit = null; redrawMem(); });
    }
    if (a === 'ltm-hide') {
        const x = ltmItems(true).find(y => y.key === key); if (!x) return;
        return work(b, '지우는 중…', async () => {
            await saveRoom(cur => { cur.ltmHide = [...new Set((cur.ltmHide || []).concat(key))]; }, '케덕 메모리 숨김');
            pushUndo('삭제 ' + x.title, () => saveRoom(cur => { cur.ltmHide = (cur.ltmHide || []).filter(k => k !== key); }, '케덕 메모리 다시 보임'));
            st.rowOpen = null; redrawMem();
        });
    }
    if (a === 'ltm-unhide') return work(b, '저장 중…', async () => { const prev = st.data.ltmHide || []; await saveRoom(cur => { cur.ltmHide = []; }, '케덕 메모리 다시 보임'); pushUndo('다시 보기', () => saveRoom(cur => { cur.ltmHide = prev; }, '케덕 메모리 숨김')); redrawMem(); });
    if (a === 'mem-del') { const x = (st.cm || []).find(y => y.key === key); if (!x) return; return work(b, '빼는 중…', async () => { await memPut(x.key, null, x.title); st.rowOpen = null; redrawMem(); redrawTools(); }); }
}
// 드래그 팝업: 시온 기억 칸 글 → [시온 기억에 넣기] · 턴 글 → [기억 상자] [대사 예시] [민트 형광] [핑크 형광]
let memSel = null;
// 드래그 팝업 되돌리기 · 다시하기 (형광 · ♥ · M P · 상자) — 바로 저장되는 것들이라 반대로 한 번 더 저장
const POPH = { back: [], fwd: [] };
function popRec(label, undo, redo) { POPH.back.push({ label, undo, redo }); if (POPH.back.length > 30) POPH.back.shift(); POPH.fwd = []; undoToast(label); }
async function popHist(dir) {
    const from = dir ? POPH.fwd : POPH.back, to = dir ? POPH.back : POPH.fwd, h = from.pop();
    if (!h) return note(dir ? '다시 할 게 없어요' : '되돌릴 게 없어요');
    try { await (dir ? h.redo : h.undo)(); } catch (e) { from.push(h); throw e; }
    to.push(h); note((dir ? '다시 했어요 · ' : '되돌렸어요 · ') + h.label); undoToast((dir ? '다시 함 · ' : '되돌림 · ') + h.label);
}
// 드래그 팝업 M · P: 고른 글에 색 (글이 바뀌니까 바로 저장 · 되돌리기 됨)
async function popMP(k) {
    const x = st.tsel; if (!x) return;
    const [id, part] = x.key.split('|'), before = rawKey(x.key), after = wrapSel(before, x.a, x.b, k);
    if (after === before) return popDone();
    const put = async v => { await saveTexts([{ id, part, val: v }], '케덕 백업: 글 꾸밈'); redrawX(x.key); };
    await put(after);
    popRec(k.toUpperCase(), () => put(before), () => put(after));
    popDone();
}
function popShow(ctx) {
    const pop = root.querySelector('#cv-pop'); if (!pop) return;
    pop.hidden = !ctx; root.classList.toggle('cv-popon', !!ctx);
    pop.querySelectorAll('[data-ctx]').forEach(g => { g.hidden = g.dataset.ctx !== ctx; });
}
function memSelWatch() {
    if (!root || !root.querySelector('#cv-pop')) return;
    if (st.styling || st.editing) return popShow('');
    const s = getSelection(), t = s.rangeCount ? s.toString().trim() : '';
    if (!t) { memSel = null; st.tsel = null; return popShow(''); }
    const an = s.anchorNode && (s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement);
    const sec = an && an.closest && an.closest('.cv-mems [data-sec]');
    if (sec && st.cm) { memSel = { text: t, sec: sec.dataset.sec, d: sec.dataset.d || '' }; st.tsel = null; return popShow('mem'); }
    const x = an && an.closest && an.closest('.cv-t .cv-x');
    if (x && st.room) {
        const r = s.getRangeAt(0), key = xKey(x), raw = rawKey(key);
        let a = rawPoint(r.startContainer, r.startOffset), b = x.contains(r.endContainer) ? rawPoint(r.endContainer, r.endOffset) : raw.length;
        if (a == null || b == null || b <= a) return;
        while (a < b && /\s/.test(raw[a])) a++;
        while (b > a && /\s/.test(raw[b - 1])) b--;
        st.tsel = { key, a, b, vis: t }; memSel = null;
        return popShow('turn');
    }
}
function popDone() { try { getSelection().removeAllRanges(); } catch (e) {} memSel = null; st.tsel = null; popShow(''); }
async function memSelPut() {
    if (!memSel) return;
    const x = memSel, title = (x.d ? x.d : x.sec) + ' 일부';
    await memPut('sel:' + Date.now().toString(36), { type: 'ltm', d: x.d, title, text: x.text }, title);
    popDone();
    redrawMem();
}
// 모은 글 상자 (minjung/caveduck/clips.json): 기억 · 대사 예시 → 첫 화면에서 AI(무료 키)가 분류 → letter.py 가 시온한테
const CLIPS = 'minjung/caveduck/clips.json';
async function addClip(want) {
    const x = st.tsel; if (!x) return;
    if (!window.ghdb.hasToken()) throw new Error('이 기기에 GitHub 토큰이 없어요');
    const [tid, part] = x.key.split('|'), room = st.room, char = st.data.char || '';
    if (want === 'mem') {   // 이미 시온 기억(케덕 메모리 · 고른 부분)에 있는 글이면 또 안 넣음
        if (!st.cm) await loadCm().catch(() => {});
        const hit = (st.cm || []).find(y => y.type !== 'turns' && nrm(y.text).includes(nrm(x.vis)));
        if (hit) { popDone(); return note(`이미 시온 기억에 들어 있어요 · ${hit.title || ''}`); }
    }
    const it = { id: 'c' + Date.now().toString(36), room, char, tid, part, d: st.sdMap.get(tid) || '', text: x.vis, want, at: new Date().toISOString() };
    const out = await (await R()).commit('케덕 모은 글 ' + (want === 'ex' ? '대사 예시' : '기억'), {}, { [CLIPS]: { fallback: { items: [] }, mutate: cur => {
        cur = cur && Array.isArray(cur.items) ? cur : { items: [] };
        cur.items = cur.items.filter(y => !(y.room === room && y.tid === tid && y.text === it.text)).concat(it);   // 같은 글은 하나만
        return cur;
    } } });
    st.clips = out[CLIPS];
    popDone();
    note(`${want === 'ex' ? '대사 예시' : '기억'} 상자에 넣었어요 · 첫 화면 '모은 글 상자'에서 AI가 분류해요`);
}
// 형광펜 (index.json hl · 보이는 것만 · 글은 안 바뀜)
async function addHl(c) {
    const x = st.tsel; if (!x) return [];
    const hs = await addHls([x], c);
    popDone();
    note((c === 'p' ? '핑크' : '민트') + ' 형광펜 · 첫 화면 형광펜 모음에 있어요');
    return hs;
}
async function addHls(sels, c, given) {
    const room = st.room, now = Date.now();
    const hs = given || sels.map((x, i) => {
        const [tid, part] = x.key.split('|');
        return { id: 'h' + (now + i).toString(36), room, char: st.data.char || '', tid, part, a: x.a, text: rawKey(x.key).slice(x.a, x.b), vis: x.vis, c, d: st.sdMap.get(tid) || '', at: new Date().toISOString() };
    }).filter(h => h.text.trim());
    if (!hs.length) return [];
    const same = (y, h) => y.room === h.room && y.tid === h.tid && y.part === h.part && y.text === h.text;
    await saveIdx(cur => { cur.hl = (cur.hl || []).filter(y => !hs.some(h => same(y, h))).concat(hs); return cur; }, '케덕 형광펜 ' + (hs[0].c === 'p' ? '핑크' : '민트'));
    new Set(hs.map(h => h.tid + '|' + h.part)).forEach(redrawX);
    return hs;
}
async function delHls(ids) {
    const hs = ((st.idx && st.idx.hl) || []).filter(y => ids.includes(y.id));
    await saveIdx(cur => { cur.hl = (cur.hl || []).filter(y => !ids.includes(y.id)); return cur; }, '케덕 형광펜 지움');
    new Set(hs.filter(h => h.room === st.room).map(h => h.tid + '|' + h.part)).forEach(redrawX);
}
function redrawX(key) {
    const el = xEl(key); if (!el) return;
    const [tid, part] = key.split('|'), t = st.data.turns.find(y => String(y.id) === tid);
    const txt = st.styling ? rawKey(key) : (t ? view(t)[part] || '' : '');
    if (t) paint(el, fmt(txt, marksFor(t, part, txt)));
}
async function delHl(id) {
    const h = ((st.idx && st.idx.hl) || []).find(y => y.id === id);
    await saveIdx(cur => { cur.hl = (cur.hl || []).filter(y => y.id !== id); return cur; }, '케덕 형광펜 지움');
    if (h && st.room === h.room) redrawX(h.tid + '|' + h.part);
}
// 첫 화면: 형광펜 모음 · 모은 글 상자 → 누르면 메뉴 (턴으로 · 바꾸기 · 삭제)
function homeHl() {
    const all = ((st.idx && st.idx.hl) || []).slice().sort((a, b) => (b.at || '') < (a.at || '') ? -1 : 1);
    const f = st.hlF || '', hs = f ? all.filter(h => h.c === f) : all;
    const n = c => all.filter(h => h.c === c).length;
    return `<details class="cv-box cv-hls"${st.hlOpen ? ' open' : ''}><summary>형광펜 <span class="cv-hint">· 턴 글을 드래그해서 칠한 좋았던 부분</span></summary>
        <div class="cv-pills"><button class="${!f ? 'on' : ''}" data-act="hlf" data-v="">전체 ${all.length}</button><button class="${f === 'm' ? 'on' : ''} mi" data-act="hlf" data-v="m">민트 ${n('m')}</button><button class="${f === 'p' ? 'on' : ''} pk" data-act="hlf" data-v="p">핑크 ${n('p')}</button></div>
        ${hs.length ? hs.map(h => rowHtml('hl:' + h.id, `<p><span class="cv-hlx ${h.c === 'p' ? 'hp' : 'hm'}">${esc(snip(h.vis || h.text, 140))}</span><br><small>${esc(h.char || '')}${h.d && h.d !== '날짜 없음' ? ' · ' + esc(kDate(h.d)) : ''}</small></p>`,
            ICB('hl-go', h.id, SVG.go, '턴으로') + ICB('hl-swap', h.id, SVG.swap, h.c === 'p' ? '민트로' : '핑크로') + ICB('hl-del', h.id, SVG.trash, '삭제', 'del'))).join('') : '<p class="cv-hint">방에 들어가서 글을 꾹 눌러 드래그 → 민트/핑크 형광</p>'}
    </details>`;
}
function homeClips() {
    const c = st.clips, items = c ? (c.items || []).slice().sort((a, b) => (b.at || '') < (a.at || '') ? -1 : 1) : null;
    const kindL = x => (x.kind || x.want) === 'ex' ? '대사 예시' : '기억';
    const left = items ? items.filter(x => !x.kind).length : 0, ai = st.aiClip;
    return `<details class="cv-box cv-clips"${st.clipOpen ? ' open' : ''}><summary>모은 글 상자 <span class="cv-hint">· 드래그로 넣은 기억 · 대사 예시 → 시온이가 참고</span></summary>
        ${!items ? '<p class="cv-hint">불러오는 중…</p>' : `
        <div class="cv-btns"><button class="sub${ai ? ' busy' : ''}" data-act="clip-ai">AI로 분류${left ? ` · 새로 ${left}개` : ''}</button></div>
        ${ai ? '<p class="cv-hint cv-aiing">AI가 분류하는 중… (1~2분 · 다른 거 해도 돼요)</p>' : ''}
        ${items.length ? items.map(x => rowHtml('clip:' + x.id, `<p>${esc(snip(x.text, 160))}<br><small>${esc(x.char || '')}${x.d && x.d !== '날짜 없음' ? ' · ' + esc(kDate(x.d)) : ''}${x.tag ? ' · ' + esc(x.tag) : ''}</small></p>`,
            ICB('clip-go', x.id, SVG.go, '턴으로') + ICB('clip-swap', x.id, SVG.swap, (x.kind || x.want) === 'ex' ? '기억으로' : '대사 예시로') + ICB('clip-del', x.id, SVG.trash, '삭제', 'del'),
            `<em class="cv-badge${x.kind ? ' on' : ''}">${kindL(x)}${x.kind ? '' : ' ?'}</em>`)).join('') : '<p class="cv-hint">방에 들어가서 글을 꾹 눌러 드래그 → 기억 상자 · 대사 예시</p>'}`}
    </details>`;
}
function redrawHome(cls, html) { const old = root.querySelector('.' + cls); if (!old) return; const tmp = document.createElement('div'); tmp.innerHTML = html; old.replaceWith(tmp.firstElementChild); }
async function loadClips() { st.clips = await (await R()).readJSON(CLIPS, { items: [] }).catch(() => ({ items: [] })); }
async function openTurn(room, tid) {
    st.room = room; st.data = null; st.open = null; st.onlyM = null; st.openFor = null; st.cm = null; st.pane = null; st.q = ''; st.res = null; st.pick = null; st.msel = null; st.aiEp = 0;
    await render(); window.scrollTo(0, 0);
    if (st.room === room) await jump(tid);
}
async function clipPoll(prev) {
    const t0 = Date.now();
    while (Date.now() - t0 < 5 * 60e3) {
        await new Promise(r => setTimeout(r, 12000));
        const c = await (await R()).readJSON(CLIPS, null).catch(() => null);
        if (c && c.cls_at && c.cls_at !== prev) {
            st.clips = c; st.aiClip = 0; try { localStorage.removeItem('cvd_aiclip'); } catch (e) {}
            if (!st.room) redrawHome('cv-clips', homeClips());
            return note('AI가 모은 글을 분류했어요');
        }
    }
    st.aiClip = 0; if (!st.room) redrawHome('cv-clips', homeClips());
}
async function homeAct(a, b) {
    const id = b.dataset.v;
    if (a === 'hlf') { st.hlF = id; return redrawHome('cv-hls', homeHl()); }
    const h = ((st.idx && st.idx.hl) || []).find(y => y.id === id), c = st.clips && (st.clips.items || []).find(y => y.id === id);
    if (a === 'hl-go' && h) return openTurn(h.room, h.tid);
    if (a === 'clip-go' && c) return openTurn(c.room, c.tid);
    if (a === 'hl-del' && h) return work(b, '지우는 중…', async () => { await delHl(id); st.rowOpen = null; redrawHome('cv-hls', homeHl()); });
    if (a === 'hl-swap' && h) return work(b, '저장 중…', async () => { await saveIdx(cur => { const y = (cur.hl || []).find(z => z.id === id); if (y) y.c = y.c === 'p' ? 'm' : 'p'; return cur; }, '케덕 형광펜 색'); redrawHome('cv-hls', homeHl()); });
    if ((a === 'clip-del' || a === 'clip-swap') && c) return work(b, '저장 중…', async () => {
        const out = await (await R()).commit('케덕 모은 글 ' + (a === 'clip-del' ? '지움' : '바꿈'), {}, { [CLIPS]: { fallback: { items: [] }, mutate: cur => {
            cur = cur && Array.isArray(cur.items) ? cur : { items: [] };
            if (a === 'clip-del') cur.items = cur.items.filter(y => y.id !== id);
            else { const y = cur.items.find(z => z.id === id); if (y) { y.kind = (y.kind || y.want) === 'ex' ? 'mem' : 'ex'; y.me = 1; } }   // 내가 바꾼 건 AI가 다시 안 건드림
            return cur;
        } } });
        st.clips = out[CLIPS]; if (a === 'clip-del') st.rowOpen = null; redrawHome('cv-clips', homeClips());
    });
    if (a === 'clip-ai') {
        const t0 = +(localStorage.getItem('cvd_aiclip') || 0);
        if (st.aiClip || Date.now() - t0 < 5 * 60e3) return note('AI가 이미 분류하는 중이에요');
        if (!(st.clips && (st.clips.items || []).length)) return note('상자가 비어 있어요');
        return work(b, 'AI에게 부탁하는 중…', async () => {
            await (await R()).api('/actions/workflows/letter.yml/dispatches', { method: 'POST', body: { ref: 'main', inputs: { mode: 'caveclip', date: '', id: '' } } });
            try { localStorage.setItem('cvd_aiclip', String(Date.now())); } catch (er) {}
            st.aiClip = Date.now(); redrawHome('cv-clips', homeClips());
            clipPoll(st.clips.cls_at || '');
            note('AI가 분류하는 중이에요 · 1~2분');
        });
    }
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
    const days = chatDays(st.data.turns), dm = new Map(st.data.turns.map((t, i) => [t, days[i]]));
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
// 예쁜 확인 · 입력 창 (기본 confirm/prompt 대신) → 확인 true / 입력칸 있으면 [값…] · 취소 null
function ask(o, msg) {
    if (typeof o === 'string') o = { msg: o };
    if (msg) o = Object.assign({}, o, { msg });
    if (document.querySelector('.cv-ask:not(.out)')) return Promise.resolve(null);   // 여러 번 눌러도 창 하나
    const f = o.fields || [], m = /(지울|뺄|버릴)까요/.exec(o.msg || ''), danger = o.danger != null ? o.danger : !!m;
    const ok = o.ok || (m ? { 지울: '지우기', 뺄: '빼기', 버릴: '버리기' }[m[1]] : '확인');
    return new Promise(res => {
        const w = document.createElement('div'); w.className = 'cv-ask' + (isDark() ? ' dark' : '');
        w.innerHTML = `<div class="cv-askc" role="dialog" aria-modal="true">${o.title ? `<b>${esc(o.title)}</b>` : ''}${o.msg ? `<p>${esc(o.msg)}</p>` : ''}`
            + f.map(x => `<label>${x.label ? `<span>${esc(x.label)}</span>` : ''}<input value="${esc(x.value || '')}" placeholder="${esc(x.ph || '')}">${x.hint ? `<small>${esc(x.hint)}</small>` : ''}</label>`).join('')
            + (o.choices ? `<div class="cv-askch">${o.choices.map(([v, l]) => `<button type="button" data-ch="${esc(v)}">${esc(l)}</button>`).join('')}</div>` : '')   // 고르기: 누른 것의 값으로 끝
            + `<div class="cv-askb"><button type="button" class="no">${esc(o.no || '취소')}</button>${o.choices ? '' : `<button type="button" class="ok${danger ? ' danger' : ''}">${esc(ok)}</button>`}</div></div>`;
        document.body.appendChild(w);
        const val = () => f.length ? [...w.querySelectorAll('input')].map(i => i.value) : true;
        const key = e => { if (e.key === 'Escape') { e.preventDefault(); done(null); } else if (e.key === 'Enter' && !e.isComposing && !o.choices) { e.preventDefault(); done(val()); } };
        const done = v => { document.removeEventListener('keydown', key, true); w.classList.add('out'); setTimeout(() => w.remove(), 180); res(v); };
        document.addEventListener('keydown', key, true);
        w.addEventListener('click', e => { const c = e.target.closest('[data-ch]'); if (c) done(c.dataset.ch); else if (e.target === w || e.target.closest('.no')) done(null); else if (e.target.closest('.ok')) done(val()); });
        const first = w.querySelector('input'); if (first) setTimeout(() => { first.focus(); first.select(); }, 60);
    });
}
const kwOf = s => [...new Set(String(s || '').split(/[,\s·/]+/).map(w => w.trim()).filter(w => w.length >= 2))].slice(0, 12);
// 제목(늘 아는 한 줄) · 떠올릴 단어(대화에 나오면 원문 읽음) 묻고 넣기
async function putTurns(key, ts, defTitle, memo) {
    if (!ts.length) return;
    const r = await ask({ title: '시온 기억에 넣기', fields: [{ label: '제목', value: defTitle || '', hint: '시온이가 늘 아는 한 줄' }, { label: '떠올릴 단어', value: kwOf(defTitle).join(', '), hint: '쉼표로 · 대화에 이 단어나 그 날짜가 나오면 이 턴들 원문을 읽어요' }], ok: '넣기' });
    if (!r || !r[0].trim()) return; const [title, kw] = r;
    const days = chatDays(st.data.turns), dm = new Map(st.data.turns.map((t, i) => [t, days[i]]));
    const ds = ts.map(t => dm.get(t)).filter(d => d && d !== '날짜 없음').sort();
    await memPut(key, { type: 'turns', d: ds[0] || '', d2: ds[ds.length - 1] || '', title: title.trim(), memo: memo || '', kw: kwOf(kw), n: ts.length, ids: ts.map(t => String(t.id)) }, title.trim(), turnsText(ts));
}
async function mselPut() {
    const ts = st.data.turns.filter(t => st.msel.has(String(t.id)));
    if (!ts.length) return note('넣을 턴을 먼저 눌러 주세요');
    if (!st.cm) await loadCm();
    const before = st.cm.length;
    await putTurns('t:' + Date.now().toString(36), ts, turnTitle(ts[0]));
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
        j[roomPath(uuid)] = { fallback: null, mutate: cur => { cur.turns = (cur.turns || []).filter(t => !ids.includes(String(t.id))); if (cur.hearts) ids.forEach(i => delete cur.hearts[i]); total = sumOf(cur.turns); return cur; } };
    } else {
        for (const m in byPath) j[monthPath(uuid, m)] = { fallback: null, mutate: cur => {
            cur = cur || { turns: [] }; cur.turns = (cur.turns || []).filter(t => !byPath[m].includes(String(t.id)));
            sums[m] = sumOf(cur.turns);
            return cur;
        } };
        j[roomPath(uuid)] = { fallback: null, mutate: cur => {
            cur = cur || { uuid }; cur.months = Object.assign({}, cur.months || {}, sums); if (cur.hearts) ids.forEach(i => delete cur.hearts[i]);
            total = totOf(cur.months);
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
    st.room = null; st.data = null; st.open = null; st.onlyM = null; st.openFor = null; st.idx = null;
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
    findClear();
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
// 중복 턴 정리: 글이 똑같은 턴 → 오래된 것 하나만 (고친 글 · 하트 있는 건 남김)
async function dupClean() {
    await work(null, '전부 불러오는 중…', async () => { if (moreMonths().length) await loadAll(); });
    const hearts = st.data.hearts || {}, seen = new Map(), drop = [];
    st.data.turns.slice().sort((a, b) => tKey(a) < tKey(b) ? -1 : 1).forEach(t => {
        const g = sigOf(t); if (!g) return;
        if (seen.has(g) && !t.edit && !hearts[t.id]) drop.push(String(t.id)); else if (!seen.has(g)) seen.set(g, t);
    });
    if (!drop.length) return note('글이 똑같은 턴이 없어요');
    if (!await ask({ title: '중복 턴 정리', msg: `글이 똑같은 턴 ${drop.length}개를 지우고 오래된 것 하나씩만 남겨요.\n(내가 고친 턴 · 하트 턴은 그대로)`, ok: `${drop.length}턴 지우기`, danger: true })) return;
    await work(null, `중복 ${drop.length}턴 지우는 중…`, async () => { endEdit(true); await delTurns(drop); st.onlyM = null; st.openFor = null; await render(); });
}
// 고친 글 저장: 턴마다 edit 에 (케덕 원본은 그대로) → 화면 데이터도 바꿈
async function saveTexts(ch, msg) {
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
            if (ed.q == null && ed.a == null && !ed.st && !ed.d) delete t.edit; else t.edit = ed;
        }
        return cur;
    } };
    const out = await (await R()).commit(msg, {}, j);
    if (st.legacy) st.data = out[roomPath(st.room)];
    else {
        for (const path in out) { const m = path.split('/').pop().replace('.json', ''); st.mt[m] = out[path].turns; }
        st.data.turns = Object.values(st.mt).flat().sort((a, b) => tKey(a) < tKey(b) ? -1 : 1);
    }
}
async function saveEdit() {
    if (!st.editing && !st.styling) return;
    const ch = [];
    if (st.styling) st.dirty.forEach((val, key) => { const [id, part] = key.split('|'); if (val !== origOf(key)) ch.push({ id, part, val }); });
    else root.querySelectorAll('.cv-t .cv-x[contenteditable]').forEach(el => {
        const val = valOf(el);
        if (val !== el.dataset.orig) { const w = el.closest('.cv-t'); ch.push({ id: w.dataset.tid, part: w.dataset.part, val }); }
    });
    if (!ch.length) { endEdit(); endStyle(); return note(''); }
    if (!window.ghdb.hasToken()) return note('이 기기에 GitHub 토큰이 없어요');
    const y = window.scrollY;
    note('저장 중…');
    try {
        await saveTexts(ch, '케덕 백업: 글 고침 ' + ch.length + '곳');
        endEdit(true); endStyle(true);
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
    if (k === 'h' || k === 'l') {
        const lines = full.slice(ls, le).split('\n'), has = lines.filter(l => l.trim());
        let f;
        if (k === 'h') { const lv = (/^(#{1,3})\s/.exec((has[0] || '').trim()) || ['', ''])[1].length; f = l => { const r = l.trim().replace(/^#{1,3}\s+/, ''); return lv >= 3 ? r : '#'.repeat(lv + 1) + ' ' + r; }; }
        else f = has.every(l => /^[*\-•]\s+/.test(l.trim())) ? l => l.trim().replace(/^[*\-•]\s+/, '') : l => '* ' + l.trim().replace(/^#{1,3}\s+/, '');
        const nt = lines.map(l => l.trim() ? f(l) : l).join('\n');
        if (nt !== full.slice(ls, le)) { putText(el, ls, le, nt); setSel(el, ls, ls + nt.length); }
        return;
    }
    const nt = roleLines(full.slice(ls, le), k, ((el.closest('.cv-t') || {}).dataset || {}).part);   // nar · mint · pink · mob · talk · msg · plain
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
    const sm = root.querySelector('#cv-pop'); ['pointerdown', 'mousedown'].forEach(ev => sm.addEventListener(ev, e => { if (e.target.closest('button')) e.preventDefault(); }));
    root.addEventListener('focusin', e => { const el = e.target.closest && e.target.closest('.cv-x[contenteditable]'); if (el) { kbEl = el; kbShow(true); } });
    root.addEventListener('focusout', () => setTimeout(() => { const a = document.activeElement; if (!(a && a.closest && a.closest('.cv-x[contenteditable]'))) kbShow(false); }, 120));
    if (kbInit.once) return; kbInit.once = true;   // 문서 · 화면 크기 듣기는 한 번만 (메뉴 다시 들어와도)
    document.addEventListener('selectionchange', () => { if (root && root.isConnected) { memSelWatch(); styleSel(); } });
    document.addEventListener('selectionchange', () => {
        const s = getSelection(); if (!s.rangeCount || !kbEl) return;
        const r = s.getRangeAt(0); if (kbEl.contains(r.startContainer)) kbRange = r.cloneRange();
    });
    if (window.visualViewport) { visualViewport.addEventListener('resize', kbPlace); visualViewport.addEventListener('scroll', kbPlace); }
}

/* ---- 꾸미기 (키보드 없이) ----
   글을 꾹 눌러 드래그 → 아래 툴바: B I U S · M P(민트/핑크 글자) · 형광 · 글자색 · 배경색 · 지우개
   줄을 탭 → 아래 툴바: 나레 · 민트 · 핑크 · 모브 · 대사 · 보통 · 이 턴 대사 전부 민트/핑크 · 줄 지우기
   전부 글자 기호로 들어감 (**, ++, ~~, ==, <i>, <span style>, 민트: …) — 원본은 그대로, 고친 글만 edit 에 */
const xKey = el => { const w = el.closest('.cv-t'); return w ? w.dataset.tid + '|' + w.dataset.part : ''; };
function paint(el, html) { el.innerHTML = html; }
const xEl = key => { const [tid, part] = key.split('|'); return root.querySelector(`.cv-t[data-tid="${CSS.escape(tid)}"][data-part="${part}"] .cv-x`); };
function origOf(key) { const [tid, part] = key.split('|'); const t = st.data.turns.find(x => String(x.id) === tid); return t ? (view(t)[part] || '') : ''; }
const rawKey = key => st.dirty && st.dirty.has(key) ? st.dirty.get(key) : origOf(key);
function startStyle() {
    findClear();
    if (!root.querySelector('.cv-day[open] .cv-t .cv-x')) return note('꾸밀 글이 없어요 · 날짜를 펼쳐 주세요');
    if (st.pick) { st.pick = null; markPick(); }
    if (st.msel) { st.msel = null; markSel(); }
    st.styling = true; st.dirty = new Map(); st.hist = []; st.fut = []; st.sr = null; st.sl = null;
    root.classList.add('cv-styling');
    root.querySelector('#cv-fab').classList.add('on');
    root.querySelector('#cv-fabx').hidden = false;
    sbMode('none');
    note('글을 꾹 눌러 드래그하면 글자 서식 · 줄을 누르면 민트/핑크 · 다 하면 ✓');
}
function endStyle(keep) {
    if (!st.styling) return;
    if (!keep) st.dirty.forEach((raw, key) => { const el = xEl(key); if (el) el.innerHTML = fmt(origOf(key)); });
    st.styling = false; st.sr = null; st.sl = null;
    root.classList.remove('cv-styling');
    root.querySelectorAll('.cv-x .on-l').forEach(x => x.classList.remove('on-l'));
    root.querySelector('#cv-sb').hidden = true;
    root.querySelector('#cv-fab').classList.remove('on');
    root.querySelector('#cv-fabx').hidden = true;
}
function sbMode(m) {
    const sb = root.querySelector('#cv-sb'); sb.hidden = false;
    sb.querySelectorAll('.cv-sbr').forEach(r => { r.hidden = r.dataset.for !== m; });
}
function markLine() {
    root.querySelectorAll('.cv-x .on-l').forEach(x => x.classList.remove('on-l'));
    if (!st.sl) return;
    const el = xEl(st.sl.key), ln = el && el.querySelector(`[data-l="${st.sl.ls}"]`);
    if (ln) ln.classList.add('on-l'); else { st.sl = null; sbMode('none'); }
}
function setRaw(key, raw) {
    const prev = rawKey(key); if (prev === raw) return;
    st.hist.push([key, prev]); st.fut = [];
    st.dirty.set(key, raw);
    const el = xEl(key); if (el) paint(el, fmt(raw));
}
function styleSel() {
    if (!st.styling) return;
    const s = getSelection(); if (!s.rangeCount || s.isCollapsed) return;
    const r = s.getRangeAt(0), x1 = r.startContainer.parentElement && r.startContainer.parentElement.closest('.cv-x');
    const n1 = r.startContainer.nodeType === 1 ? r.startContainer.closest && r.startContainer.closest('.cv-x') : x1;
    if (!n1 || !root.contains(n1)) return;
    const key = xKey(n1); if (!key) return;
    let a = rawPoint(r.startContainer, r.startOffset), b = n1.contains(r.endContainer) ? rawPoint(r.endContainer, r.endOffset) : rawKey(key).length;
    if (a == null || b == null || b <= a) return;
    st.sr = { key, a, b, vis: s.toString().trim() }; st.sl = null; markLine(); sbMode('sel');
}
const MP = { m: 'color:#1d6f60;background-color:#eef8f3;padding:0 2px;border-radius:3px', p: 'color:#9b3e61;background-color:#fdf2f6;padding:0 2px;border-radius:3px' };
const WRAP = { b: ['**', '**'], i: ['<i>', '</i>'], u: ['++', '++'], s: ['~~', '~~'], hl: ['==', '=='], m: [`<span style="${MP.m}">`, '</span>'], p: [`<span style="${MP.p}">`, '</span>'] };
const MARKUP = /\*\*|\+\+|~~|==|<span\b[^>]*>|<\/span\s*>|<\/?(?:b|i|u|s|strong|em)\s*>/gi;
/* 색 바꾸기: M P 형광 · 민트/핑크 형광 버튼을 꾹 → 색 고르기 (색인 colors · 이 기기에도 기억)
   M P 형광 → 앞으로 칠하는 글에 (이미 칠한 건 그대로) · 민트/핑크 형광(표시만) → 칠해 둔 것도 다 바뀜 */
const COLDEF = { m: { fg: '#1d6f60', bg: '#eef8f3' }, p: { fg: '#9b3e61', bg: '#fdf2f6' }, hl: { bg: '#C4F0E9' }, hm: { bg: '#E1F9F1' }, hp: { bg: '#FDEDF4' } };
const COLNAME = { m: '민트 (M)', p: '핑크 (P)', hl: '형광', hm: '민트 형광', hp: '핑크 형광' };
const SW = { bg: ['#E1F9F1', '#eef8f3', '#C4F0E9', '#FDEDF4', '#fdf2f6', '#FFF3A8', '#DDEEFF', '#EEE6FF'], fg: ['#0E865E', '#1d6f60', '#D04978', '#9b3e61', '#c2410c', '#3b6fd4', '#7a52c7', '#111111'] };
let COLS = (() => { try { return JSON.parse(localStorage.getItem('cvd_colors') || '{}'); } catch (e) { return {}; } })();
const colOf = k => Object.assign({}, COLDEF[k], COLS[k] || {});
function applyCols() {
    if (st.idx && st.idx.colors && !applyCols.mine) COLS = st.idx.colors;
    const m = colOf('m'), p = colOf('p'), h = colOf('hl');
    MP.m = `color:${m.fg};background-color:${m.bg};padding:0 2px;border-radius:3px`; MP.p = `color:${p.fg};background-color:${p.bg};padding:0 2px;border-radius:3px`;
    WRAP.m = [`<span style="${MP.m}">`, '</span>']; WRAP.p = [`<span style="${MP.p}">`, '</span>'];
    WRAP.hl = h.bg.toLowerCase() === COLDEF.hl.bg.toLowerCase() ? ['==', '=='] : [`<span style="background-color:${h.bg};padding:0 2px;border-radius:2px">`, '</span>'];
    if (!root) return;
    root.style.setProperty('--cv-hm', colOf('hm').bg); root.style.setProperty('--cv-hp', colOf('hp').bg);
    root.querySelectorAll('[data-col]').forEach(b => { const c = colOf(b.dataset.col); b.style.background = c.bg; if (c.fg) b.style.color = c.fg; });
}
function colorSheet(k) {
    document.querySelectorAll('.cv-cs').forEach(x => x.remove());
    const before = JSON.stringify(COLS[k] || null), dark = isDark();
    const w = document.createElement('div'); w.className = 'cv-cs' + (dark ? ' dark' : '');
    const row = (part, lbl) => `<div class="cv-csr" data-part="${part}"><span>${lbl}</span>${SW[part].map(c => `<button type="button" class="cv-csw" data-c="${c}" style="background:${c}"></button>`).join('')}<label class="cv-csw add"><input type="color"></label></div>`;
    const draw = () => {
        const c = colOf(k);
        w.innerHTML = `<b><span>${COLNAME[k]} 색</span><span class="cv-csp" style="background:${c.bg};${c.fg ? 'color:' + c.fg : ''}">가나다 Aa</span></b>${COLDEF[k].fg ? row('fg', '글자') : ''}${row('bg', '배경')}
            <p class="cv-hint" style="margin:0 2px 8px;font-size:10.5px">${k === 'hm' || k === 'hp' ? '칠해 둔 형광펜도 다 이 색으로 보여요' : '앞으로 칠하는 글부터 (칠한 건 그대로)'}</p>
            <div class="cv-csb"><button type="button" class="reset">기본 색</button><button type="button" class="ok">완료</button></div>`;
        w.querySelectorAll('.cv-csr').forEach(r => { const v = (c[r.dataset.part] || '').toLowerCase(); r.querySelectorAll('[data-c]').forEach(b => b.classList.toggle('on', b.dataset.c.toLowerCase() === v)); const inp = r.querySelector('input'); if (inp) inp.value = /^#[0-9a-f]{6}$/i.test(v) ? v : '#ffffff'; });
    };
    const set = (part, c) => { COLS = Object.assign({}, COLS, { [k]: Object.assign({}, COLS[k] || {}, { [part]: c }) }); applyCols.mine = true; applyCols(); draw(); };
    const close = async () => {
        w.classList.add('out'); setTimeout(() => w.remove(), 170); document.removeEventListener('pointerdown', away, true);
        if (JSON.stringify(COLS[k] || null) === before) return;
        try { localStorage.setItem('cvd_colors', JSON.stringify(COLS)); } catch (e) {}
        if (window.ghdb.hasToken()) { const cols = COLS; await saveIdx(cur => { cur.colors = cols; return cur; }, '케덕 백업: 색 바꿈').catch(() => {}); }
        note(`${COLNAME[k]} 색 바꿨어요`);
    };
    const away = e => { if (!w.contains(e.target)) close(); };
    ['pointerdown', 'mousedown'].forEach(ev => w.addEventListener(ev, e => { if (e.target.closest('button')) e.preventDefault(); }));   // 드래그한 글 안 풀리게
    w.addEventListener('click', e => {
        const sw = e.target.closest('[data-c]'); if (sw) return set(sw.closest('.cv-csr').dataset.part, sw.dataset.c);
        if (e.target.closest('.reset')) { COLS = Object.assign({}, COLS); delete COLS[k]; applyCols.mine = true; applyCols(); return draw(); }
        if (e.target.closest('.ok')) close();
    });
    w.addEventListener('input', e => { if (e.target.type === 'color') { const part = e.target.closest('.cv-csr').dataset.part, c = e.target.value; COLS = Object.assign({}, COLS, { [k]: Object.assign({}, COLS[k] || {}, { [part]: c }) }); applyCols.mine = true; applyCols(); } });
    w.addEventListener('change', e => { if (e.target.type === 'color') draw(); });
    draw(); document.body.appendChild(w);
    setTimeout(() => document.addEventListener('pointerdown', away, true), 0);
}
/* ---------------- 보기 설정 (글자 · 간격 · 대사 모양 · 캐릭터) ----------------
   CSS 변수 · 클래스로만 바꿈 (글 · 원본은 그대로) · 색인 view + 이 기기 localStorage cvd_view
   캐릭터는 에디터(editor/github)와 같게: 민트 = 하시온 · 핑크 = 김민정 · 말풍선 1(동그란 프사) · 2(네모 프사 + 이름 + 꼬리)
   대사 주인: 민트:/핑크: 줄은 그대로 · 아니면 케덕 답(시온) = 민트 · 내 말 = 핑크
   프사: 기본 · 일상 두 벌 · 내가 올린 사진(minjung/caveduck/img/ · 1:1 로 잘라서) 중에서 고름 */
const IBB = { m: 'https://i.ibb.co/VYrHdHd8/IMG-6825.jpg', p: 'https://i.ibb.co/Rkb6NzhF/IMG-0550.jpg' };
const VDEF = { fs: 15, lh: 1.6, ls: 0, g1: .8, gn: .8, gd: .8, gp: .8, g2: 1.15, nc: '', ni: 0, ds: 'bold', ff: 'sans', ta: 'left', pre: 'base' };
const CHDEF = { m: { name: '하시온', nc: '#237768', bt: '#1d6f60', bb: '#eef8f3' }, p: { name: '김민정', nc: '#f5bdcc', bt: '#9b3e61', bb: '#fdf2f6' } };
const PRES = [['base', '기본'], ['daily', '일상']];
const VNC = ['#6b6b70', '#8a7a6a', '#5b6b82', '#6f7f6a', '#8a6a7c'];
let VIEW = (() => { try { return JSON.parse(localStorage.getItem('cvd_view') || '{}'); } catch (e) { return {}; } })();
const vOf = k => { const v = VIEW[k] != null ? VIEW[k] : VDEF[k]; return k === 'ds' && v === 'bubble' ? 'b1' : v; };
const chOf = w => Object.assign({}, CHDEF[w], (VIEW.ch || {})[w] || {});
const avOf = (w, pre) => (((VIEW.av || {})[pre || vOf('pre')] || {})[w]) || IBB[w];
const LOCALIMG = {};   // 방금 올린 사진 (사이트에 올라가기 전까지 이 기기 blob 으로)
const imgSrc = p => LOCALIMG[p] || p;
const bubMode = () => /^b[12]$/.test(vOf('ds'));
// 대사 줄 → 말풍선 틀 (말풍선 모드일 때만) · same: 바로 앞 줄도 같은 사람 대사면 프사 · 이름 생략
function bubWrap(line, k, same, pb) {
    const av = same ? '' : `<i class="av"><img class="am" src="${esc(imgSrc(avOf('m')))}" alt="" loading="lazy"><img class="ap" src="${esc(imgSrc(avOf('p')))}" alt="" loading="lazy"></i><span class="nm"><span class="nm-m">${esc(chOf('m').name)}</span><span class="nm-p">${esc(chOf('p').name)}</span></span>`;
    return `<div class="cv-bb${k ? ' w-' + k : ''}${same ? ' same' : ''}${pb || ''}">${av}${line}</div>`;
}
// 말풍선 색 → 글자 색 (옅은 색이면 같은 계열 진한 색 · 진하면 흰색)
function inkOn(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return '#fff';
    const n = parseInt(m[1], 16), r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
    let h = 0; if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h = Math.round(h * 60 + 360) % 360;
    const sat = d ? d / (1 - Math.abs(2 * l - 1)) : 0, lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    return lum > 0.6 ? `hsl(${h}, ${Math.round(Math.min(1, Math.max(.35, sat)) * 55)}%, 30%)` : '#fff';
}
function applyView(el) {
    el = el || root; if (!el) return;
    if (el === root && st.idx && st.idx.view && !applyView.mine) VIEW = st.idx.view;
    const set = (v, x) => x == null ? el.style.removeProperty(v) : el.style.setProperty(v, x);
    set('--cv-fs', VIEW.fs != null ? VIEW.fs + 'px' : null); set('--cv-lh', VIEW.lh != null ? String(VIEW.lh) : null);
    set('--cv-ls', VIEW.ls ? VIEW.ls + 'em' : null); ['g1', 'gn', 'gd', 'gp', 'g2'].forEach(k => set('--cv-' + k, VIEW[k] != null ? VIEW[k] + 'em' : null)); el.classList.toggle('cv-vgp', VIEW.gp != null);
    set('--cv-nc', VIEW.nc || null); set('--cv-imc', VIEW.imc || null); set('--cv-imt', VIEW.imc ? inkOn(VIEW.imc) : null);
    ['m', 'p'].forEach(w => { const c = chOf(w); set(`--cv-${w}-nc`, c.nc); set(`--cv-${w}-bt`, c.bt); set(`--cv-${w}-bb`, c.bb); });
    ['plain', 'color', 'b1', 'b2'].forEach(d => el.classList.toggle('cv-vd-' + d, vOf('ds') === d));
    el.classList.toggle('cv-vn-i', !!VIEW.ni); el.classList.toggle('cv-vf-serif', vOf('ff') === 'serif'); el.classList.toggle('cv-vt-j', vOf('ta') === 'justify');
}
const VSAMPLE_Q = '[김민정: 거의 다 왔어!\n5분만]\n*문을 열고 들어오며 숨을 고른다.*\n"늦어서 미안. 길이 막혀서."';
const VSAMPLE = '*시온이 커피잔을 내려놓고 창밖을 본다. 햇살이 테이블 위로 길게 늘어진다.*\n*잠깐 말이 없다가, 민정 쪽으로 고개를 돌린다.*\n\n"오늘은 좀 늦었네."\n"기다렸어. 많이."\n*그가 웃으며 의자를 빼 준다.*\n[하시온: 천천히 와. 안 가]';
const vprevIn = () => `<div class="cv-t me" style="--hm:'21:04'"><div class="cv-x">${fmt(VSAMPLE_Q)}</div></div><div class="cv-t" style="--hm:'21:05'"><div class="cv-x">${fmt(VSAMPLE)}</div></div>`;
// 저장한 보기 설정: 색인 viewSets [{id, name, v, at}] · v = 그때 VIEW (올린 사진 목록 · 고른 세트 표시는 빼고)
const vSets = () => (st.idx && st.idx.viewSets) || [];
const vSnap = () => { const v = JSON.parse(JSON.stringify(VIEW)); delete v.imgs; delete v.set; return v; };
async function setAct(act, id, redraw) {
    if (!window.ghdb || !window.ghdb.hasToken()) return note('이 기기에 GitHub 토큰이 없어요');
    if (!st.idx) st.idx = await (await R()).readJSON(IDX, { rooms: {} }).catch(() => ({ rooms: {} }));
    const x = vSets().find(s => s.id === id), at = new Date().toISOString();
    if (act === 'use' && x) { VIEW = Object.assign({}, x.v, { imgs: VIEW.imgs, set: x.id }); if (!VIEW.imgs) delete VIEW.imgs; redraw(); return note(`'${x.name}' 불러왔어요 · 저장 눌러야 반영`); }
    let msg = '', fn = null;
    if (act === 'add') {
        const r = await ask({ title: '지금 설정 저장', fields: [{ label: '이름', value: '설정 ' + (vSets().length + 1), ph: '예: 말풍선 · 명조' }], ok: '저장' }); if (!r || !r[0].trim()) return;
        const n = { id: 's' + Date.now().toString(36), name: r[0].trim().slice(0, 30), v: vSnap(), at };
        fn = list => list.concat(n); msg = '저장'; VIEW = Object.assign({}, VIEW, { set: n.id });
    } else if (!x) return;
    else if (act === 'over') { if (!await ask(`'${x.name}'을 지금 설정으로 덮어쓸까요?`)) return; const v = vSnap(); fn = list => list.map(s => s.id === id ? Object.assign({}, s, { v, at }) : s); msg = '덮어씀'; VIEW = Object.assign({}, VIEW, { set: id }); }
    else if (act === 'ren') { const r = await ask({ title: '이름 바꾸기', fields: [{ label: '이름', value: x.name }], ok: '저장' }); if (!r || !r[0].trim()) return; const nm = r[0].trim().slice(0, 30); fn = list => list.map(s => s.id === id ? Object.assign({}, s, { name: nm }) : s); msg = '이름 바꿈'; }
    else if (act === 'del') { if (!await ask(`저장한 설정 '${x.name}'을 지울까요? (지금 보이는 모양은 그대로)`)) return; fn = list => list.filter(s => s.id !== id); msg = '지움'; if (VIEW.set === id) { VIEW = Object.assign({}, VIEW); delete VIEW.set; } }
    applyView.mine = true;
    await work(null, '설정 저장 중…', async () => { await saveIdx(cur => { cur.viewSets = fn(cur.viewSets || []); return cur; }, '케덕 백업: 보기 설정 ' + msg); redraw(); note('설정 ' + msg + '했어요'); });
}
function isDark() { return document.documentElement.classList.contains('theme-dark') || document.body.classList.contains('theme-dark'); }
const FONT_OPTS = [['sans', '고딕'], ['serif', '명조']];
const vsRows = () => '';   // 보기 설정: 이 사이트만 있는 줄 (bang: 내 입력 배경 · 턴 정보)
function viewSheet(o = {}) {
    document.querySelectorAll('.cv-vw').forEach(x => x.remove());
    let before = JSON.stringify(VIEW);
    const w = document.createElement('div'); w.className = 'cv-vw' + (isDark() ? ' dark' : '') + (o.page ? ' page' : '');
    const num = (k, v) => { const sp = { fs: .5, lh: .05, ls: .01 }[k] || .05; return (+v).toFixed(sp < 1 ? (sp < .1 ? 2 : 1) : 0) + (k === 'fs' ? 'px' : k === 'lh' ? '' : 'em'); };
    const rng = (k, lbl, min, max, step) => `<label class="cv-vr"><span>${lbl}</span><input type="range" data-k="${k}" min="${min}" max="${max}" step="${step}" value="${vOf(k)}"><em data-o="${k}">${num(k, vOf(k))}</em></label>`;
    const seg = (k, lbl, opts) => `<div class="cv-vr"><span>${lbl}</span><div class="cv-vseg">${opts.map(([v, t]) => `<button type="button" data-k="${k}" data-v="${v}"${String(vOf(k)) === String(v) ? ' class="on"' : ''}>${t}</button>`).join('')}</div></div>`;
    const sw = (k, lbl, list) => `<div class="cv-vr"><span>${lbl}</span><div class="cv-vsw"><button type="button" class="cv-csw none${!VIEW[k] ? ' on' : ''}" data-k="${k}" data-v="" aria-label="기본"></button>${list.map(c => `<button type="button" class="cv-csw${String(VIEW[k] || '').toLowerCase() === c.toLowerCase() ? ' on' : ''}" data-k="${k}" data-v="${c}" style="background:${c}"></button>`).join('')}<label class="cv-csw add"><input type="color" data-k="${k}" value="${/^#[0-9a-f]{6}$/i.test(VIEW[k] || '') ? VIEW[k] : '#6b6b70'}"></label></div></div>`;
    const col = (who, f, lbl) => `<label class="cv-vcol" title="${lbl}"><input type="color" data-ch="${who}" data-f="${f}" value="${chOf(who)[f]}"><i style="background:${chOf(who)[f]}"></i><small>${lbl}</small></label>`;
    const chRow = (who, lbl) => { const c = chOf(who); return `<div class="cv-vch"><button type="button" class="cv-vav" data-pick="${who}" aria-label="${lbl} 프사 고르기"><img src="${esc(imgSrc(avOf(who)))}" alt=""></button>
        <div class="cv-vchb"><div class="cv-vchn"><em>${lbl}</em><input type="text" data-ch="${who}" data-f="name" value="${esc(c.name)}" maxlength="20"></div>
        <div class="cv-vcols">${col(who, 'nc', '소설 색')}${col(who, 'bt', '말풍선 글자')}${col(who, 'bb', '말풍선 배경')}</div></div></div>`; };
    const draw = () => {
        const y = (w.querySelector('.cv-vbody') || {}).scrollTop || 0;
        w.innerHTML = `<div class="cv-vwh"><b>${esc(o.title || '보기 설정')}</b><span>${esc(o.sub || '원본은 그대로 · 보이는 모양만 · 저장 눌러야 반영')}</span></div>
            <div class="cv-vprev cv">${vprevIn()}</div>
            <div class="cv-vbody">
                <h4>대사</h4>
                ${seg('ds', '모양', [['bold', '굵게'], ['plain', '보통'], ['color', '소설 색'], ['b1', '말풍선1'], ['b2', '말풍선2']])}
                ${vsRows(seg)}
                ${sw('imc', '내 메시지', ['#007aff', '#34c759', '#ffd3df', '#ffe1cc', '#fff1b8', '#d3f1e3', '#d6e8ff', '#e5dcff'])}
                <h4>캐릭터 <small>답은 민트 · 내 말은 핑크 (민트:/핑크: 줄은 그대로)</small></h4>
                ${seg('pre', '프사', PRES)}
                ${chRow('m', '민트')}${chRow('p', '핑크')}
                <h4>글자</h4>
                ${rng('fs', '크기', 12, 21, 0.5)}
                ${seg('ff', '글꼴', FONT_OPTS)}
                ${seg('ta', '정렬', [['left', '왼쪽'], ['justify', '양쪽']])}
                ${rng('lh', '행간', 1.2, 2.4, 0.05)}
                ${rng('ls', '자간', -0.08, 0.12, 0.01)}
                <h4>나레이션</h4>
                ${sw('nc', '색', VNC)}
                ${seg('ni', '기울임', [[0, '안 함'], [1, '기울임']])}
                <h4>간격</h4>
                ${rng('gn', '나레↔나레', 0, 2.5, 0.05)}
                ${rng('gd', '대사↔대사', 0, 2.5, 0.05)}
                ${rng('g2', '나레↔대사', 0, 2.5, 0.05)}
                ${rng('gp', '문단 사이', 0, 3, 0.05)}
                <p class="cv-hint" style="margin:2px 2px 0;font-size:10.5px">행간 = 한 줄 안에서 넘어간 줄 사이 · 문단 사이 = 원문에 빈 줄이 있던 곳</p>
                <h4>저장한 설정 <small>서버에 저장 · 어느 기기에서나 같이</small></h4>
                <div class="cv-vsets">${vSets().map(x => `<div class="cv-vset${x.id === VIEW.set ? ' on' : ''}"><button type="button" data-set="use" data-id="${esc(x.id)}">${esc(x.name)}</button><button type="button" data-set="over" data-id="${esc(x.id)}">덮어쓰기</button><button type="button" data-set="ren" data-id="${esc(x.id)}" aria-label="이름 바꾸기">✎</button><button type="button" data-set="del" data-id="${esc(x.id)}" aria-label="지우기">✕</button></div>`).join('')}
                    <button type="button" class="cv-vsadd" data-set="add">＋ 지금 설정 저장</button></div>
            </div>
            <div class="cv-csb"><button type="button" class="cancel">취소</button><button type="button" class="reset">기본으로</button><button type="button" class="ok">저장</button></div>`;
        applyView(w.querySelector('.cv-vprev'));
        w.querySelector('.cv-vbody').scrollTop = y;
    };
    const prev = () => applyView(w.querySelector('.cv-vprev'));
    const put = (k, v) => { VIEW = Object.assign({}, VIEW, { [k]: v }); if (v === '' || v == null) delete VIEW[k]; prev(); };
    const putCh = (who, f, v) => { const ch = Object.assign({}, VIEW.ch || {}); ch[who] = Object.assign({}, ch[who] || {}, { [f]: v }); VIEW = Object.assign({}, VIEW, { ch }); prev(); };
    const undo = () => { const im = VIEW.imgs; VIEW = JSON.parse(before); if (im) VIEW.imgs = im; else delete VIEW.imgs; };   // 올린 사진 목록은 남김
    const shut = () => { if (o.page) return; w.classList.add('out'); setTimeout(() => w.remove(), 170); document.removeEventListener('pointerdown', away, true); };
    const close = async (save, btn) => {
        if (document.querySelector('.cv-crop, .cv-ipk')) return;
        if (!save) { undo(); if (o.page) return draw(); shut(); return o.cancel && o.cancel(); }
        if (o.done) { shut(); const v = VIEW; return work(btn || null, '저장 중…', () => o.done(v)); }
        if (JSON.stringify(VIEW) === before) { shut(); return note('바뀐 게 없어요'); }
        const ov = JSON.parse(before || '{}'); before = JSON.stringify(VIEW); shut();
        applyView.mine = true; applyView();
        try { localStorage.setItem('cvd_view', JSON.stringify(VIEW)); } catch (e) {}
        await work(o.page ? btn : null, '저장 중…', async () => {
            if (st.room && st.data && ['ds', 'ch', 'av', 'pre'].some(k => JSON.stringify(ov[k]) !== JSON.stringify(VIEW[k]))) { const y = window.scrollY; await render(); window.scrollTo(0, y); }   // 말풍선 · 프사 · 이름은 다시 그림
            if (window.ghdb && window.ghdb.hasToken()) { const v = VIEW; await saveIdx(cur => { cur.view = v; return cur; }, '케덕 백업: 보기 설정', 1).catch(() => {}); }
            note('보기 설정 저장했어요');
        });
    };
    const away = e => { if (!w.contains(e.target) && !e.target.closest('.cv-crop, .cv-ipk, .cv-ask')) close(false); };
    w.addEventListener('click', e => {
        const sb = e.target.closest('[data-set]'); if (sb) return setAct(sb.dataset.set, sb.dataset.id, draw);
        const pk = e.target.closest('[data-pick]'); if (pk) return imgPicker(pk.dataset.pick, vOf('pre'), src => { const av = Object.assign({}, VIEW.av || {}); av[vOf('pre')] = Object.assign({}, av[vOf('pre')] || {}, { [pk.dataset.pick]: src }); put('av', av); draw(); });
        const b = e.target.closest('button[data-k]');
        if (b) { const k = b.dataset.k, v = b.dataset.v; put(k, k === 'ni' ? +v : v); return draw(); }
        const cb = e.target.closest('.cancel, .ok'); if (cb) return close(cb.classList.contains('ok'), cb);
        if (e.target.closest('.reset')) {   // 글 하나: 모든 글 기본으로 · 아니면 기본값 (캐릭터 · 프사 · 올린 사진은 남김)
            const keep = o.reset ? JSON.parse(JSON.stringify(o.reset)) : { ch: VIEW.ch, av: VIEW.av };
            keep.imgs = VIEW.imgs; VIEW = {}; Object.keys(keep).forEach(k => { if (keep[k]) VIEW[k] = keep[k]; }); return draw();
        }
    });
    w.addEventListener('input', e => {
        const t = e.target;
        if (t.dataset.ch) { putCh(t.dataset.ch, t.dataset.f, t.value); if (t.type === 'color') { const i = t.parentNode.querySelector('i'); if (i) i.style.background = t.value; } else if (bubMode()) { w.querySelector('.cv-vprev').innerHTML = vprevIn(); } return; }
        const k = t.dataset.k; if (!k) return;
        if (t.type === 'color') return put(k, t.value);
        put(k, +t.value);
        const o = w.querySelector(`[data-o="${k}"]`); if (o) o.textContent = num(k, t.value);
    });
    w.addEventListener('change', e => { if (e.target.type === 'color' && e.target.dataset.k) draw(); });
    draw(); (o.page || document.body).appendChild(w);
    if (!o.page) setTimeout(() => document.addEventListener('pointerdown', away, true), 0);
}
// 프사 고르기: 에디터 기본 사진 + 내가 올린 사진 (＋ 올리기 → 1:1 자르기)
function imgPicker(who, pre, done) {
    document.querySelectorAll('.cv-ipk').forEach(x => x.remove());
    const dark = isDark();
    const p = document.createElement('div'); p.className = 'cv-ipk' + (dark ? ' dark' : '');
    const cur = avOf(who, pre), name = chOf(who).name, preName = (PRES.find(x => x[0] === pre) || [, ''])[1];
    const draw = () => {
        const list = [IBB.m, IBB.p].concat(VIEW.imgs || []);
        p.innerHTML = `<div class="cv-ipkc"><b>${esc(name)} 프사 · ${esc(preName)}</b>
            <div class="cv-ipkg"><label class="cv-ipkt add"><input type="file" accept="image/*"><span>＋<small>올리기</small></span></label>
            ${list.map(src => `<div class="cv-ipkt${src === cur ? ' on' : ''}"><button type="button" data-src="${esc(src)}"><img src="${esc(imgSrc(src))}" alt="" loading="lazy"></button>${(VIEW.imgs || []).includes(src) ? `<button type="button" class="x" data-del="${esc(src)}" aria-label="사진 지우기">✕</button>` : ''}</div>`).join('')}</div>
            <div class="cv-csb"><button type="button" class="cancel">닫기</button></div></div>`;
    };
    const shut = () => { p.classList.add('out'); setTimeout(() => p.remove(), 170); };
    p.addEventListener('click', async e => {
        if (e.target === p || e.target.closest('.cancel')) return shut();
        const d = e.target.closest('[data-del]');
        if (d) {
            if (!await ask('이 사진을 지울까요? (이 사진을 쓰던 프사는 기본으로)')) return;
            const src = d.dataset.del;
            VIEW = Object.assign({}, VIEW, { imgs: (VIEW.imgs || []).filter(x => x !== src) });
            if (VIEW.av) { const av = JSON.parse(JSON.stringify(VIEW.av)); Object.values(av).forEach(o => Object.keys(o).forEach(k => { if (o[k] === src) delete o[k]; })); VIEW.av = av; }
            applyView.mine = true; draw();
            if (window.ghdb.hasToken() && !/^https?:/.test(src)) {   // 저장소에서도 파일 지우고 색인 view 도 바로 저장
                const v = VIEW; try { localStorage.setItem('cvd_view', JSON.stringify(v)); } catch (er) {}
                await work(null, '사진 지우는 중…', () => (async () => { const repo = await R(); await repo.commit('케덕 백업: 프사 사진 지움', { [src]: null }, { [IDX]: { fallback: { rooms: {} }, mutate: cur => { cur = cur || { rooms: {} }; cur.view = v; return cur; } } }); })()).catch(() => note('저장소에서 못 지웠어요'));
                if (LOCALIMG[src]) { URL.revokeObjectURL(LOCALIMG[src]); delete LOCALIMG[src]; }
            }
            return;
        }
        const b = e.target.closest('[data-src]'); if (b) { shut(); return done(b.dataset.src); }
    });
    p.addEventListener('change', e => {
        const f = e.target.files && e.target.files[0]; if (!f) return; e.target.value = '';
        cropSquare(f, async blob => {
            if (!window.ghdb || !window.ghdb.hasToken()) return note('이 기기에 GitHub 토큰이 없어요');
            await work(null, '사진 올리는 중…', async () => {
                const path = 'minjung/caveduck/img/' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5) + '.jpg';
                LOCALIMG[path] = URL.createObjectURL(blob);
                const repo = await R(), sha = await repo.putBlob(new Uint8Array(await blob.arrayBuffer()));
                await repo.commit('케덕 백업: 프사 사진 올림', { [path]: sha }, {});
                VIEW = Object.assign({}, VIEW, { imgs: (VIEW.imgs || []).concat(path) }); applyView.mine = true;
                shut(); done(path);
            });
        });
    });
    draw(); document.body.appendChild(p);
}
// 1:1 정사각형 자르기: 끌어서 옮기기 · 두 손가락 / 막대로 확대 축소 → 480px JPEG
function cropSquare(file, done) {
    const url = URL.createObjectURL(file), img = new Image();
    img.onerror = () => note('사진을 못 열었어요');
    img.onload = () => {
        const c = document.createElement('div'); c.className = 'cv-crop';
        c.innerHTML = `<div class="cv-cropb"><b>1:1 로 자르기</b><span>끌어서 옮기기 · 두 손가락으로 확대</span></div>
            <div class="cv-cropf"><img src="${url}" alt="" draggable="false"></div>
            <input type="range" class="cv-cropz" min="1" max="4" step="0.01" value="1">
            <div class="cv-csb"><button type="button" class="cancel">취소</button><button type="button" class="ok">자르기</button></div>`;
        document.body.appendChild(c);
        const fr = c.querySelector('.cv-cropf'), im = fr.querySelector('img'), zr = c.querySelector('.cv-cropz');
        const F = () => fr.clientWidth, base = () => F() / Math.min(img.naturalWidth, img.naturalHeight);
        let z = 1, x = 0, y = 0;   // x,y: 사진 왼쪽 위 (틀 기준 px)
        const fit = () => { const s = base() * z, w = img.naturalWidth * s, h = img.naturalHeight * s; x = Math.min(0, Math.max(F() - w, x)); y = Math.min(0, Math.max(F() - h, y)); im.style.width = w + 'px'; im.style.height = h + 'px'; im.style.transform = `translate(${x}px,${y}px)`; };
        const zoomTo = (nz, cx, cy) => { nz = Math.min(4, Math.max(1, nz)); const r = nz / z; x = cx - (cx - x) * r; y = cy - (cy - y) * r; z = nz; zr.value = z; fit(); };
        { const s = base(); x = (F() - img.naturalWidth * s) / 2; y = (F() - img.naturalHeight * s) / 2; fit(); }
        const pts = new Map(); let last = null;
        fr.addEventListener('pointerdown', e => { fr.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); last = null; e.preventDefault(); });
        fr.addEventListener('pointermove', e => {
            if (!pts.has(e.pointerId)) return;
            const old = pts.get(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]);
            if (pts.size === 1) { x += e.clientX - old[0]; y += e.clientY - old[1]; fit(); return; }
            const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), r = fr.getBoundingClientRect();
            if (last) zoomTo(z * d / last, (a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top);
            last = d;
        });
        const up = e => { pts.delete(e.pointerId); last = null; };
        fr.addEventListener('pointerup', up); fr.addEventListener('pointercancel', up);
        fr.addEventListener('wheel', e => { e.preventDefault(); const r = fr.getBoundingClientRect(); zoomTo(z * (e.deltaY < 0 ? 1.08 : 1 / 1.08), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
        zr.addEventListener('input', () => zoomTo(+zr.value, F() / 2, F() / 2));
        const end = () => { c.remove(); URL.revokeObjectURL(url); };
        c.querySelector('.cancel').onclick = end;
        c.querySelector('.ok').onclick = () => {
            const s = base() * z, N = 480, cv = document.createElement('canvas'); cv.width = cv.height = N;
            cv.getContext('2d').drawImage(img, -x / s, -y / s, F() / s, F() / s, 0, 0, N, N);
            cv.toBlob(b => { end(); if (b) done(b); else note('자르기가 안 됐어요'); }, 'image/jpeg', 0.88);
        };
    };
    img.src = url;
}
// 꾹 누르기 (0.45초) → 색 고르기 · 그때는 눌림(click) 안 함
// 스크롤 내리면 떠 있는 ✎ 가 스르르 숨고 올리면 다시 (고치는 중 · 드래그 바 떠 있을 땐 그대로) — 케덕 백업 · MAIN · 글 본문 같이
let fabY = null;
function fabScroll() {
    if (fabY != null) return;   // 한 번만 (화면을 다시 그려도 root 만 바뀜)
    fabY = window.scrollY;
    let touched = 0;   // 내가 직접 스크롤할 때만 (턴으로 가기 같은 자동 스크롤엔 안 숨김)
    ['touchmove', 'wheel', 'keydown'].forEach(ev => window.addEventListener(ev, () => { touched = Date.now(); }, { passive: true }));
    window.addEventListener('scroll', () => {
        const y = window.scrollY;
        if (!root || !root.isConnected) { fabY = y; return; }
        const keep = st.styling || st.editing || root.classList.contains('cv-popon');
        if (keep || y < 60 || y < fabY - 6) root.classList.remove('cv-sdown');
        else if (y > fabY + 6 && Date.now() - touched < 1500) root.classList.add('cv-sdown');
        if (Math.abs(y - fabY) > 6 || y < 60) fabY = y;
    }, { passive: true });
}
function colInit() {
    let tm = null, x0 = 0, y0 = 0, fired = false;
    root.addEventListener('pointerdown', e => {
        const b = e.target.closest('[data-col]'); if (!b) return;
        fired = false; x0 = e.clientX; y0 = e.clientY; clearTimeout(tm);
        tm = setTimeout(() => { fired = true; try { navigator.vibrate && navigator.vibrate(8); } catch (er) {} colorSheet(b.dataset.col); }, 450);
    });
    const stop = () => clearTimeout(tm);
    root.addEventListener('pointermove', e => { if (Math.abs(e.clientX - x0) + Math.abs(e.clientY - y0) > 10) stop(); });
    root.addEventListener('pointerup', stop); root.addEventListener('pointercancel', stop);
    root.addEventListener('contextmenu', e => { if (e.target.closest('[data-col]')) e.preventDefault(); });
    root.addEventListener('click', e => { if (fired && e.target.closest('[data-col]')) { e.preventDefault(); e.stopImmediatePropagation(); fired = false; } }, true);
}
function eachLine(raw, fn) {   // 줄마다 (뒤에서부터 · 위치 안 꼬이게)
    const ls = []; let pos = 0;
    for (const line of raw.split('\n')) { ls.push([pos, pos + line.length]); pos += line.length + 1; }
    for (let j = ls.length - 1; j >= 0; j--) raw = fn(raw, ls[j][0], ls[j][1]);
    return raw;
}
// 마지막에 고른 서식만 남김 (겹겹이 안 쌓이게): 안쪽 같은 종류는 풀고, 바로 바깥 같은 종류는 새 것으로 바꿈 · 똑같은 걸 또 누르면 풂
function wrapOnce(raw, ls, x, y, w) {
    const span = w[0].startsWith('<span'), loop = (s, re) => { let o; do { o = s; s = s.replace(re, '$1'); } while (o !== s); return s; };
    let inner = raw.slice(x, y);
    if (span) inner = loop(inner, /<span\b[^>]*>((?:(?!<\/?span\b)[\s\S])*?)<\/span\s*>/gi);
    else if (w[0] === w[1]) { const ps = inner.split(w[0]); if (ps.length % 2) inner = ps.join(''); }
    else inner = loop(inner, /<i>((?:(?!<\/?i>)[\s\S])*?)<\/i>/gi);
    let X = x, Y = y, same = false, m, c;
    for (;;) {
        if (span) { m = /<span\b[^>]*>$/i.exec(raw.slice(ls, X)); c = /^<\/span\s*>/i.exec(raw.slice(Y)); if (!m || !c) break; if (m[0] === w[0]) same = true; X -= m[0].length; Y += c[0].length; }
        else { if (raw.slice(X - w[0].length, X) !== w[0] || raw.slice(Y, Y + w[1].length) !== w[1] || X - w[0].length < ls) break; same = true; X -= w[0].length; Y += w[1].length; }
    }
    return raw.slice(0, X) + (same ? inner : w[0] + inner + w[1]) + raw.slice(Y);
}
// 꾸미기 범위: 이 줄(보이는 글 · 큰따옴표 안) · 이 턴 대사 줄 전부
function lineEnd(raw, ls) { const e = raw.indexOf('\n', ls); return e < 0 ? raw.length : e; }
function lineSpan(raw, ls, le) {
    const p = lineParts(raw, ls, le); let x = p.i, y = p.e;
    if (y - x > 1 && QO.includes(raw[x]) && QC.includes(raw[y - 1])) { x++; y--; }
    return x < y ? [x, y] : null;
}
function talkSpans(raw) {
    const out = []; let pos = 0;
    for (const l of raw.split('\n')) {
        const x = lineSplit(l);
        if (l.trim() && (x.role || QO.includes(x.body[0]))) { const s = lineSpan(raw, pos, pos + l.length); if (s) out.push(s); }
        pos += l.length + 1;
    }
    return out;
}
function wrapSpans(raw, spans, w) {   // 뒤에서부터 (위치 안 꼬이게)
    for (const [x, y] of spans.slice().sort((a, b) => b[0] - a[0])) raw = wrapOnce(raw, raw.lastIndexOf('\n', x - 1) + 1, x, y, w);
    return raw;
}
// 드래그한 범위에 서식 (줄마다 · 숨는 기호 밖으로 안 나감) — 꾸미기 · 드래그 팝업 같이 씀
function wrapSel(before, a, b, k, val) {
    const w = k === 'fg' ? [`<span style="color:${val}">`, '</span>'] : k === 'bg' ? [`<span style="background-color:${val};padding:0 2px;border-radius:2px">`, '</span>'] : WRAP[k];
    return eachLine(before, (raw, ls, le) => {
        const p = lineParts(raw, ls, le);
        let x = Math.max(a, p.i), y = Math.min(b, p.e);
        while (x < y && /\s/.test(raw[x])) x++;
        while (y > x && /\s/.test(raw[y - 1])) y--;
        if (x >= y) return raw;
        if (k === 'clear') { const L = lineParts(raw, ls, le); return raw.slice(0, L.i) + raw.slice(L.i, L.e).replace(MARKUP, '') + raw.slice(L.e); }
        return wrapOnce(raw, ls, x, y, w);
    });
}
// 꾸미기 중 형광: 드래그한 글 / 이 줄 / 이 턴 대사 전부 (t…)
async function styleHl(k) {
    const c = k.endsWith('m') ? 'm' : 'p';
    let sels = [];
    if (st.sr) sels = [{ key: st.sr.key, a: st.sr.a, b: st.sr.b, vis: st.sr.vis }];
    else if (st.sl) {
        const { key } = st.sl, raw = rawKey(key);
        const sp = k[0] === 't' ? talkSpans(raw) : [lineSpan(raw, st.sl.ls, st.sl.le != null ? st.sl.le : lineEnd(raw, st.sl.ls))].filter(Boolean);
        sels = sp.map(([a, b]) => ({ key, a, b, vis: raw.slice(a, b).replace(MARKUP, '') }));
    }
    if (!sels.length) return note('글을 드래그하거나 줄을 먼저 눌러 주세요');
    await addHls(sels, c);
    if (st.sr) { st.sr = null; try { getSelection().removeAllRanges(); } catch (e) {} sbMode('none'); } else markLine();
    note((c === 'p' ? '핑크' : '민트') + ' 형광펜 · 첫 화면 형광펜 모음에 있어요');
}
function styleOp(k, val) {
    if (k === 'undo' || k === 'redo') {   // 되돌리기 · 다시하기 (앞으로)
        const from = k === 'undo' ? st.hist : st.fut, to = k === 'undo' ? st.fut : st.hist;
        const h = from.pop(); if (!h) return note(k === 'undo' ? '되돌릴 게 없어요' : '다시 할 게 없어요');
        const [key, prev] = h; to.push([key, rawKey(key)]);
        if (prev === origOf(key)) st.dirty.delete(key); else st.dirty.set(key, prev);
        const el = xEl(key); if (el) paint(el, fmt(prev));
        markLine(); return;
    }
    if (/^t?hl[mp]$/.test(k)) return work(null, '형광펜 칠하는 중…', () => styleHl(k));   // 민트 · 핑크 형광 (표시만 · 글은 그대로)
    const LW = /^([lt])(b|i|u|s|m|p)$/.exec(k);   // l = 이 줄 · t = 이 턴 대사 전부 → B I U S M P
    if (LW && st.sl) {
        const { key } = st.sl, raw = rawKey(key);
        const sp = LW[1] === 'l' ? [lineSpan(raw, st.sl.ls, st.sl.le != null ? st.sl.le : lineEnd(raw, st.sl.ls))].filter(Boolean) : talkSpans(raw);
        if (!sp.length) return note(LW[1] === 'l' ? '이 줄엔 글이 없어요' : '이 턴엔 대사 줄이 없어요');
        setRaw(key, wrapSpans(raw, sp, WRAP[LW[2]]));
        return markLine();
    }
    if (st.sr && (WRAP[k] || k === 'fg' || k === 'bg' || k === 'clear')) {
        const { key, a, b } = st.sr;
        setRaw(key, wrapSel(rawKey(key), a, b, k, val));
        st.sr = null; try { getSelection().removeAllRanges(); } catch (e) {}
        return sbMode('none');
    }
    if (st.sl) {
        const { key } = st.sl, raw = rawKey(key), ls = st.sl.ls;
        let le = st.sl.le != null ? st.sl.le : raw.indexOf('\n', ls); if (le < 0) le = raw.length;
        if (k === 'del' && st.sl.le != null) { let y = le; while (y < raw.length && raw[y] === ' ') y++; setRaw(key, raw.slice(0, ls) + raw.slice(y)); st.sl = null; markLine(); return sbMode('none'); }
        if (k === 'del') {
            const [x, y] = le < raw.length ? [ls, le + 1] : ls > 0 ? [ls - 1, le] : [ls, le];
            setRaw(key, raw.slice(0, x) + raw.slice(y)); st.sl = null; markLine(); return sbMode('none');
        }
        if (k === 'allmint' || k === 'allpink') {
            const rk = k === 'allmint' ? 'mint' : 'pink';
            setRaw(key, raw.split('\n').map(l => { const x = lineSplit(l); return l.trim() && (x.role || QO.includes(x.body[0])) ? setRole(l, rk, true) : l; }).join('\n'));
            return markLine();
        }
        if (['nar', 'mint', 'pink', 'mob', 'talk', 'msg', 'plain'].includes(k) && st.sl.le != null) {   // 나눠 보인 조각: 그 조각을 제 줄로 꺼내서 바꿈
            const pre = raw.slice(0, ls).replace(/[ \t]+$/, ''), post = raw.slice(le).replace(/^[ \t]+/, '');
            const nl = pre && !pre.endsWith('\n') ? '\n' : '';
            setRaw(key, pre + nl + roleLines(raw.slice(ls, le), k, key.split('|')[1]) + (post && !post.startsWith('\n') ? '\n' : '') + post);
            st.sl = { key, ls: pre.length + nl.length }; return markLine();   // 꺼낸 줄을 계속 고른 채로 (이어서 서식)
        }
        if (['nar', 'mint', 'pink', 'mob', 'talk', 'msg', 'plain'].includes(k)) { setRaw(key, raw.slice(0, ls) + roleLines(raw.slice(ls, le), k, key.split('|')[1]) + raw.slice(le)); return markLine(); }
    }
    note('글을 드래그하거나 줄을 먼저 눌러 주세요');
}
const BAR = { clip: true, mem: true };   // 이 사이트 툴바에 있는 것: 모은 글 상자 · 시온 기억
/* ---------------- 툴바 (드래그 바 · 꾸미기) ----------------
   한 곳에서 만듦 → 케덕 백업 · MAIN · 글 본문 어디든 같은 툴바 (하나 고치면 다 바뀜)
   white 와 bang 은 이 함수가 똑같음 · 다른 건 위 BAR 값만 (bang 은 모은 글 상자 · 시온 기억 없음) */
const IC_UNDO = '<svg viewBox="0 0 24 24"><path d="M9 7L5 11l4 4"/><path d="M5 11h9a5 5 0 0 1 0 10h-2"/></svg>';
const IC_REDO = '<svg viewBox="0 0 24 24"><path d="M15 7l4 4-4 4"/><path d="M19 11h-9a5 5 0 0 0 0 10h2"/></svg>';
const IC_DEL = '<svg viewBox="0 0 24 24"><path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 12.5h9l1-12.5M10.2 10.5v6M13.8 10.5v6"/></svg>';
function barsHtml() {
    // a: 'act' (드래그 바 · 바로 저장) / 's' (꾸미기 · ✓ 로 저장) · pre: 키 앞에 붙는 글자 (l = 이 줄 · t = 이 턴 대사 전부)
    const B = (a, k, lbl, cls, extra) => `<button type="button" data-${a}="${k}"${cls ? ` class="${cls}"` : ''}${extra || ''}>${lbl}</button>`;
    const undo = a => B(a, a === 's' ? 'undo' : 'pundo', IC_UNDO, '', ' aria-label="되돌리기"') + B(a, a === 's' ? 'redo' : 'predo', IC_REDO, '', ' aria-label="다시하기"');
    const fmt = (pre, hl) => B('s', pre + 'b', '<b>B</b>') + B('s', pre + 'i', '<em>I</em>') + B('s', pre + 'u', '<u>U</u>') + B('s', pre + 's', '<s>S</s>') + '<i></i>' +
        B('s', pre + 'm', 'M', 'mi', ' data-col="m"') + B('s', pre + 'p', 'P', 'pk', ' data-col="p"') + '<i></i>' +
        B('s', hl + 'm', '민트 형광', 'mi', ' data-col="hm"') + B('s', hl + 'p', '핑크 형광', 'pk', ' data-col="hp"');
    const pop = (BAR.mem ? `<div class="cv-sbr" data-ctx="mem">${B('act', 'selmem', '고른 글 시온 기억에 넣기')}</div>` : '') +
        `<div class="cv-sbr" data-ctx="turn">${undo('act')}<i></i>` +
        (BAR.clip ? B('act', 'clip', '기억 상자', '', ' data-v="mem"') + B('act', 'clip', '대사 예시', '', ' data-v="ex"') + '<i></i>' : '') +
        B('act', 'pm', 'M', 'mi', ' data-col="m"') + B('act', 'pp', 'P', 'pk', ' data-col="p"') + '<i></i>' +
        B('act', 'hlm', '민트 형광', 'mi', ' data-col="hm"') + B('act', 'hlp', '핑크 형광', 'pk', ' data-col="hp"') + '<i></i>' +
        B('act', 'tplain', '따옴표 없어도 대사', 'plc') + B('act', 'theart', '♥', 'hh', ' aria-label="이 턴 하트"') + '</div>';
    const sb = `<div class="cv-sbr" data-for="none">${undo('s')}<span>글을 드래그하거나 줄을 눌러요 · M P · 형광은 꾹 누르면 색 바꾸기</span></div>
        <div class="cv-sbr" data-for="sel">${undo('s')}<i></i>
            ${B('s', 'b', '<b>B</b>')}${B('s', 'i', '<em>I</em>')}${B('s', 'u', '<u>U</u>')}${B('s', 's', '<s>S</s>')}<i></i>
            ${B('s', 'm', 'M', 'mi', ' data-col="m"')}${B('s', 'p', 'P', 'pk', ' data-col="p"')}${B('s', 'hl', '형광', 'hlb', ' data-col="hl"')}${B('s', 'hlm', '민트 형광', 'mi', ' data-col="hm"')}${B('s', 'hlp', '핑크 형광', 'pk', ' data-col="hp"')}<b class="cv-br"></b>
            <span class="cv-sbt">색</span><label class="cv-col"><span class="a">A</span><input type="color" data-s="fg" value="#d04978"></label>
            <label class="cv-col"><span class="bgc"></span><input type="color" data-s="bg" value="#fff3a8"></label><i></i>${B('s', 'clear', '지우개')}
            ${BAR.clip ? `<b class="cv-br"></b><span class="cv-sbt">넣기</span>${B('s', 'clipmem', '기억 상자')}${B('s', 'clipex', '대사 예시')}` : ''}
        </div>
        <div class="cv-sbr" data-for="line">${undo('s')}<i></i>
            ${B('s', 'nar', '나레')}${B('s', 'mint', '민트', 'mi')}${B('s', 'pink', '핑크', 'pk')}${B('s', 'mob', '모브')}${B('s', 'talk', '대사')}${B('s', 'msg', '메시지')}${B('s', 'plain', '보통')}
            ${B('s', 'del', IC_DEL, 'del', ' aria-label="이 줄 지우기"')}
            <b class="cv-br"></b><span class="cv-sbt">이 줄</span>${fmt('l', 'hl')}
            <b class="cv-br"></b><span class="cv-sbt">이 턴 대사 전부</span>${B('s', 'allmint', '민트로', 'mi')}${B('s', 'allpink', '핑크로', 'pk')}<i></i>${fmt('t', 'thl')}<i></i>${B('act', 'tplain', '따옴표 없어도 대사', 'plc')}
        </div>`;
    return { pop, sb };
}
function barsMount() {
    const h = barsHtml(), p = root.querySelector('#cv-pop'), s = root.querySelector('#cv-sb');
    if (p) p.innerHTML = h.pop;
    if (s) s.innerHTML = h.sb;
}
function sbInit() {
    barsMount();
    const sb = root.querySelector('#cv-sb');
    if (window.ResizeObserver) { const r0 = root; new ResizeObserver(() => r0.style.setProperty('--cv-sbh', (sb.hidden ? 0 : sb.offsetHeight) + 'px')).observe(sb); }
    ['pointerdown', 'mousedown'].forEach(ev => sb.addEventListener(ev, e => { if (e.target.closest('button')) e.preventDefault(); }));   // 드래그한 글 안 풀리게 (색 고르기 칸은 그대로)
    sb.addEventListener('click', e => {
        const b = e.target.closest('button[data-s]'); if (!b) return;
        const k = b.dataset.s;
        if (k === 'clipmem' || k === 'clipex') {   // 꾸미기 중 드래그한 글 → 모은 글 상자
            if (!st.sr || !st.sr.vis) return note('글을 먼저 드래그해 주세요');
            st.tsel = { key: st.sr.key, a: st.sr.a, b: st.sr.b, vis: st.sr.vis };
            return work(b, '상자에 넣는 중…', async () => { await addClip(k === 'clipex' ? 'ex' : 'mem'); st.sr = null; sbMode('none'); });
        }
        styleOp(k);
    });
    sb.addEventListener('change', e => { const t = e.target; if (t.dataset && t.dataset.s) styleOp(t.dataset.s, t.value); });
    // ✎ 메뉴
    const menu = root.querySelector('#cv-menu');
    menu.addEventListener('click', e => {
        const b = e.target.closest('[data-mode]'); if (!b) return;
        menu.hidden = true;
        const m = b.dataset.mode;
        if (m === 'style') return startStyle();
        if (m === 'edit') return startEdit();
        if (m === 'msel') { root.querySelector('.cv-mems') && (root.querySelector('.cv-mems').open = true); if (st.pick) { st.pick = null; markPick(); } st.msel = new Set(); markSel(); redrawMem(); return note('넣을 턴을 하나씩 눌러요 (여러 개 가능 · 날짜 펼쳐서)'); }
        if (m === 'view') return viewSheet();
        if (m === 'ep') { if (st.msel) { st.msel = null; markSel(); } st.pane = 'ep'; st.pick = {}; markPick(); redrawTools(); return note('에피소드 시작 턴을 눌러요'); }
    });
    document.addEventListener('click', e => { if (!menu.hidden && !e.target.closest('#cv-menu, #cv-fab')) menu.hidden = true; }, true);
}

export function init() {
    root = document.getElementById('cv'); main = root.querySelector('#cv-main');
    listen();
    kbInit();
    sbInit();
    colInit(); applyCols(); applyView(); fabScroll(); epLong(); histInit();
    root.querySelector('#cv-back').addEventListener('click', () => { if (history.state && history.state.cv) return history.back(); goBack(); });   // 방 열 때 쌓은 기록 하나 → 브라우저 뒤로와 같게
    root.querySelector('#cv-fab').addEventListener('click', e => {
        if (st.editing || st.styling) return work(e.currentTarget, '고친 글 저장 중…', saveEdit);
        const m = root.querySelector('#cv-menu'); m.hidden = !m.hidden;
    });
    root.querySelector('#cv-fabx').addEventListener('click', async () => { if (st.styling && st.dirty.size && !await ask('꾸민 것을 버릴까요?')) return; endEdit(); endStyle(); note(''); });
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
        if (d.classList.contains('cv-bm') && d.open && !FULL) fullCode().then(c => { FULL = c; }, () => {});
        if (d.classList.contains('cv-bm') && d.open && !PROBE) fullCode(grabUrl().replace('grab.js', 'probe-old.js')).then(c => { PROBE = 'javascript:' + encodeURIComponent(c); }, () => {});   // 전체 코드는 이 칸 열 때 미리 받아 둠
        if (d.classList.contains('cv-skins')) {
            st.skinOpen = d.open;
            if (d.open && !st.room && st.hw === undefined) {   // 첫 화면: 최근 방의 케덕 원본 상태창 틀
                const r = Object.entries((st.idx && st.idx.rooms) || {}).sort((a, b) => (b[1].at || '') < (a[1].at || '') ? -1 : 1)[0];
                st.hw = null;
                if (r) R().then(repo => repo.readJSON(roomPath(r[0]), null)).then(x => { st.hw = (x && x.widget) || null; if (st.hw && !st.room) redrawHome('cv-skins', skinBar()); }).catch(() => {});
            }
        }
        if (d.classList.contains('cv-hls')) st.hlOpen = d.open;
        if (d.classList.contains('cv-clips')) { st.clipOpen = d.open; if (d.open && !st.clips) loadClips().then(() => { if (!st.room) redrawHome('cv-clips', homeClips()); }); }
        if (d.classList.contains('cv-mems')) { st.memOpen = d.open; if (d.open && !st.cm) loadCm().then(redrawMem, er => note('시온 기억을 못 불러왔어요: ' + (er.message || er))); }
    }, true);
    root.addEventListener('click', async e => {
        const room = e.target.closest('[data-room]');
        if (room) {
            st.room = room.dataset.room; st.data = null; st.open = null; st.onlyM = null; st.openFor = null; st.cm = null; st.pane = null; st.q = ''; st.res = null; st.pick = null; st.msel = null; st.aiEp = 0; st.epOnly = null; markSel();
            histPush();
            st.onlyM = room.dataset.mon || null; st.openFor = null;
            window.scrollTo(0, 0); render();
            return;
        }
        const mb = e.target.closest('.cv-mbar [data-mon]');
        if (mb) { if (mb.dataset.mon === st.onlyM) return; st.onlyM = mb.dataset.mon; endEdit(true); render(); return; }
        const b = e.target.closest('[data-act]');
        if (st.styling && !b) {   // 꾸미기: 줄 탭 → 줄 종류 툴바
            const x = e.target.closest('.cv-x'), ln = e.target.closest('.cv-x [data-l]');
            if (x && ln && getSelection().isCollapsed) { st.sl = { key: xKey(x), ls: +ln.dataset.l, le: ln.dataset.e != null ? +ln.dataset.e : null }; st.sr = null; markLine(); sbMode('line'); }
            return;
        }
        if (!b) {   // 줄 누르면 아래 메뉴 · 다시 누르면 닫힘
            const row = e.target.closest('[data-row]');
            if (row && !e.target.closest('p.ed')) { const id = row.dataset.row, on = !row.classList.contains('open'); root.querySelectorAll('.cv-row.open').forEach(r => r.classList.remove('open')); if (on) row.classList.add('open'); st.rowOpen = on ? id : null; return; }
        }
        if (st.msel && !b) { const tEl = e.target.closest('.cv-t'); if (tEl) { const id = tEl.dataset.tid; st.msel.has(id) ? st.msel.delete(id) : st.msel.add(id); markSel(); } return; }
        if (!b && !st.pick && !st.editing) { const hEl = e.target.closest('.cv-x [data-h]'); if (hEl && getSelection().isCollapsed) { if (await ask('이 형광펜을 지울까요?')) { const id = hEl.dataset.h, hs = ((st.idx && st.idx.hl) || []).filter(y => y.id === id); work(null, '지우는 중…', async () => { await delHls([id]); popRec('형광펜 지움', () => addHls(null, null, hs), () => delHls([id])); }); } return; } }
        if (st.pick && !b) { const tEl = e.target.closest('.cv-t'); if (tEl) return pickTurn(tEl.dataset.tid); return; }
        if (!b) return;
        const a = b.dataset.act;
        const again = async () => { const y = window.scrollY; await render(); window.scrollTo(0, y); };
        if (['mem', 'del-day'].includes(a)) e.preventDefault();   // 접는 줄 안 버튼: 펼치고 접히지 않게
        if ((st.editing || st.styling) && ['tmem', 'msel', 'heart', 'pane', 'plain', 'jump', 'ep-new', 'ep-copy', 'ep-memo', 'ep-mem', 'ep-del'].includes(a)) return note('고치는 중이에요 · ✓ 저장이나 ✕ 하고 눌러 주세요');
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
        if (a === 'clip') return work(b, '상자에 넣는 중…', () => addClip(b.dataset.v));
        if (a === 'theart') { const x = st.tsel; if (!x) return; const tid = x.key.split('|')[0]; return work(b, '저장 중…', async () => { await toggleHeart(tid); popRec('♥', () => toggleHeart(tid), () => toggleHeart(tid)); popDone(); note((st.data.hearts || {})[tid] ? '이 턴에 ♥ · 위 ♥ 칸에 모여요' : '♥ 뺐어요'); }); }
        if (a === 'hlm' || a === 'hlp') return work(b, '형광펜 칠하는 중…', async () => { const hs = await addHl(a === 'hlm' ? 'm' : 'p'); if (hs.length) popRec(a === 'hlm' ? '민트 형광' : '핑크 형광', () => delHls(hs.map(h => h.id)), () => addHls(null, null, hs)); });
        if (a === 'undo-x') { b.closest('#cv-undo').hidden = true; return; }
        if (a === 'pundo' || a === 'predo') return work(b, a === 'pundo' ? '되돌리는 중…' : '다시 하는 중…', () => popHist(a === 'predo'));
        if (a === 'pm' || a === 'pp') return work(b, '저장 중…', () => popMP(a === 'pm' ? 'm' : 'p'));
        if (['hlf', 'hl-go', 'clip-go', 'hl-del', 'hl-swap', 'clip-del', 'clip-swap', 'clip-ai'].includes(a)) return homeAct(a, b);
        if (a === 'tmem') return work(b, '시온 기억 저장 중…', async () => {
            if (!st.cm) await loadCm();
            const id = String(b.dataset.v), t = st.data.turns.find(x => String(x.id) === id); if (!t) return;
            const h = st.cm.find(x => x.type === 'turns' && (x.ids || []).length === 1 && x.ids[0] === id);
            if (h) { if (!await ask(`'${h.title}' 을 시온 기억에서 뺄까요?`)) return; await memPut(h.key, null, h.title); }
            else await putTurns('t:' + Date.now().toString(36), [t], turnTitle(t));
            redrawMem();
        });
        if (a === 'tno') { const t = st.data.turns.find(x => String(x.id) === b.dataset.v); if (!t) return; const no = (b.dataset.lbl || b.textContent).replace(/\D/g, ''), ok = await copy(JSON.stringify({ id: t.id, at: t.at, edit: t.edit, data: t.data }, null, 1)); flashBtn(b, ok); return note(ok ? `${no}번째 턴 원문 복사했어요 · Claude 한테 붙여넣기` : '복사가 안 됐어요'); }
        if (a === 'heart') { const id = b.dataset.v; return work(b, '저장 중…', async () => { await toggleHeart(id); popRec('하트', () => toggleHeart(id), () => toggleHeart(id)); }); }
        if (a === 'plain-t') return plainConv(b.dataset.v, b);
        if (a === 'tplain') { const x = st.tsel || st.sl; if (!x) return note('턴 안의 글을 고르거나 줄을 눌러요'); popDone && st.tsel && popDone(); return plainConv(x.key.split('|')[0], b); }
        if (a === 'dup') return dupClean();
        if (a === 'pane') {
            st.pane = st.pane === b.dataset.v ? null : (b.dataset.v || null); st.copyBox = null;
            if (!st.pane && st.pick) { st.pick = null; markPick(); }
            if (st.pane === 'ep' && (!st.cm || moreMonths().length)) return work(b, '불러오는 중…', async () => {   // 에피소드는 전 달에 걸쳐 있어서 다 불러옴
                if (!st.cm) await loadCm().catch(() => { st.cm = []; });
                if (moreMonths().length) { await loadAll(); await again(); } else redrawTools();
            });
            return redrawTools();
        }
        if (a === 'plain') { plainTalk = !plainTalk; try { localStorage.setItem(PLAIN, plainTalk ? '1' : '0'); } catch (er) {} return again(); }
        if (a === 'jump') return jump(b.dataset.v, st.pane === 'search' ? st.q : '');
        if (a === 'ep-new') {
            if (st.pick) { st.pick = null; markPick(); redrawTools(); return note(''); }
            st.pick = {}; markPick(); redrawTools(); return note('에피소드 시작 턴을 눌러요 (아무 데나)');
        }
        if (a === 'pick-go') return pickGo(b);
        if (a === 'pick-x') { st.pick = null; markPick(); redrawTools(); return note(''); }
        if (a === 'ep-all') { st.epOnly = null; return render(); }
        const ep = b.dataset.v && epOf(b.dataset.v);
        if (a === 'ep-send' && ep) return sendEp(ep, b);
        if (a === 'ep-copy' && ep) return work(b, '글 모으는 중…', async () => {
            const n0 = st.data.turns.length, t = await epText(ep), ok = await copy(t);
            st.copyBox = ok ? null : t;
            if (st.data.turns.length !== n0) await again(); else redrawTools();
            note(ok ? `복사했어요 · ${ep.title} (${ep.n}턴)` : '자동 복사가 막혔어요 · 아래 칸을 꾹 눌러 전체 선택 → 복사');
        });
        if (a === 'ep-memo' && ep) {
            const r = await ask({ title: '에피소드 고치기', fields: [{ label: '이름', value: ep.title }, { label: '메모', value: ep.memo || '', hint: '시온 기억에 넣으면 제목 옆에 늘 붙는 한 줄' }], ok: '저장' });
            if (!r) return; const [title, memo] = r;
            return work(b, '저장 중…', async () => { await saveRoom(cur => { const e = (cur.eps || []).find(x => x.id === ep.id); if (e) { e.title = title.trim() || e.title; e.memo = memo.trim(); } }, '케덕 백업: 에피소드 고침'); redrawTools(); });
        }
        if (a === 'ep-ai') {
            const lk = 'cvd_aiep_' + st.room, t0 = +(localStorage.getItem(lk) || 0);
            if (st.aiEp || Date.now() - t0 < 6 * 60e3) return note('AI가 이미 묶는 중이에요 · 1~3분');
            if (!await ask({ title: 'AI로 에피소드 묶기', ok: '부탁하기' }, 'AI(무료 키)가 이 방 턴들을 시간대 · 내용 · 내 입력(새 에피소드 · OOC)을 보고 에피소드로 묶어요.\n글은 안 바꾸고 범위 · 제목만 정해요. OOC 는 "정보"로 따로.\n예전에 AI가 묶은 건 새로 바뀌고, 내가 만든 건 그대로예요.')) return;
            return work(b, 'AI에게 부탁하는 중…', async () => {
                await (await R()).api('/actions/workflows/letter.yml/dispatches', { method: 'POST', body: { ref: 'main', inputs: { mode: 'caveep', date: '', id: st.room } } });
                try { localStorage.setItem(lk, String(Date.now())); } catch (er) {}
                st.aiEp = Date.now(); redrawTools();
                aiEpPoll(st.room, st.data.ep_ai_at || '');
                note('AI가 묶는 중이에요 · 1~3분 (끝나면 여기 나와요)');
            });
        }
        if (a === 'ep-mem' && ep) return work(b, '시온 기억 저장 중…', () => epMem(ep));
        if (a === 'ep-del' && ep) { if (!await ask(`에피소드 '${ep.title}'을 지울까요? (턴은 그대로)`)) return; return work(b, '지우는 중…', async () => { const epDel = async () => { await saveRoom(cur => { cur.eps = (cur.eps || []).filter(x => x.id !== ep.id); }, '케덕 백업: 에피소드 지움'); redrawTools(); }, epAdd = async () => { await saveRoom(cur => { cur.eps = (cur.eps || []).filter(x => x.id !== ep.id).concat(ep).sort((x, y) => x.k1 < y.k1 ? 1 : -1); }, '케덕 백업: 에피소드'); redrawTools(); }; await epDel(); popRec('에피소드 지움', epAdd, epDel); }); }
        if (['mem', 'mem-undo', 'ltm-go', 'had-go', 'ltm-edit', 'had-edit', 'ltm-cancel', 'ltm-save', 'had-save', 'ltm-hide', 'ltm-unhide', 'mem-del'].includes(a)) { e.preventDefault(); return memAct(a, b); }
        if (a === 'del-turn') { if (!await ask('이 턴(내 말 + 답 + 상태창)을 지울까요?')) return; return work(b, '지우는 중…', async () => { endEdit(true); await delTurns([b.dataset.v]); await again(); }); }
        if (a === 'sort') { try { localStorage.setItem('cvd_sort', sortOld() ? 'new' : 'old'); } catch (er) {} return again(); }
        if (a === 'del-day') { const ts = (st.groups && st.groups.get(b.dataset.v)) || []; if (!ts.length || !await ask(`${b.dataset.v} 의 ${ts.length}턴을 지울까요?`)) return; return work(b, '지우는 중…', async () => { endEdit(true); await delTurns(ts.map(t => t.id)); await again(); }); }
        if (a === 'del-room') { if (!await ask('이 방 백업을 전부 지울까요? (케덕에서 다시 보내면 다시 생겨요)')) return; return work(b, '지우는 중…', async () => { endEdit(true); await delRoom(); await render(); }); }
        try {
            if (a === 'view') return viewSheet();
            if (a === 'skin-new') return skinForm();
            if (a === 'skin-edit') { const sk = allSkins().find(x => x.id === b.dataset.v); return skinForm(sk && { id: sk.id, name: sk.name, kind: sk.kind, code: sk.code, map: sk.map || {} }); }
            if (a === 'skin-cancel') { root.querySelector('#cv-skform').innerHTML = ''; return; }
            if (a === 'skin-save') return work(b, '상태창 저장 중…', async () => { await skinSave(b.closest('.cv-skf')); await again(); });
            if (a === 'skin-del') {
                const id = b.dataset.v, sk = allSkins().find(x => x.id === id);
                if (!await ask(`상태창 '${sk ? sk.name : ''}'을 지울까요?`)) return;
                return work(b, '지우는 중…', async () => { await saveIdx(cur => { cur.skins = (cur.skins || []).filter(x => x.id !== id); if (id === 'cave') cur.caveOff = true; return cur; }, '케덕 백업: 상태창 지움'); await again(); });
            }
        } catch (er) { return note('저장 실패: ' + (er.message || er)); }
        if (a === 'loader') { const ok = await copy(loaderCode(b.dataset.v)); flashBtn(b, ok); return note(ok ? `북마크 ${{ all: 2, new: 3 }[b.dataset.v] || 1} 복사했어요 · 북마크 주소에 붙여넣기` : '복사가 안 됐어요'); }
        if (a === 'probe-old' || a === 'full') {
            const code = a === 'full' ? FULL && fullOf(b.dataset.v) : PROBE;
            if (!code) { flashBtn(b, null); return; }   // 아직 코드 받는 중 → 받으면 다시 누르기 (아이폰은 기다렸다 복사하면 막혀서)
            const ok = await copy(code); flashBtn(b, ok);
            return note(ok ? (a === 'full' ? `전체 코드 ${{ all: 2, new: 3 }[b.dataset.v] || 1} 복사했어요` : '테스트 코드 복사했어요 · 북마크 주소에 붙여넣고 케덕 대화방에서 한 번 누르기') : '복사가 안 됐어요');
        }
        if (a === 'paste') {
            const ta = root.querySelector('#cv-paste');
            let pk; try { pk = JSON.parse(ta.value.trim()); } catch (er) { return note('케덕 백업 내용이 아니에요'); }
            return work(b, '케덕 백업 저장 중…', async () => { pk = await branchOf(pk); const r = await save(pk); ta.value = ''; note(`저장했어요 · 새로 ${r.added}턴${r.changed ? ` · 바뀐 ${r.changed}턴` : ''} · 중복 ${r.same}턴`); st.room = pk.uuid; st.data = null; st.open = null; st.onlyM = null; st.openFor = null; await render(); });
        }
    });
    render();
}
