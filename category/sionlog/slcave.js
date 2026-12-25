/* Log 의 케덕 장면 — 케덕 백업에서 '시온 기억에 넣기' 한 턴 · 메모리를 그날 Log 에 보이고 그 자리에서 고침 (복사본 없음)
   - 턴(type turns): 줄 = letters.json cave_mem · 글 = minjung/caveduck/mem.json items['<방>|<key>'].text (bang caveduck.js turnsText 모양:
     '=== 날짜 ===' · '[이름]' · '[상태창]') → 말풍선으로 · 고치면 이 글만 바뀜 (케덕 백업의 턴 원본은 그대로)
   - 케덕 메모리(type ltm): cave_mem 의 text
   - 요약 = 하루 결산 최종본 (days[날짜].final · letter.py cavemerge) → sionlog.js */
import { esc } from '../common.js?v=3';

export const MEMF = 'minjung/caveduck/mem.json', LETTERS = 'minjung/letters.json';
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const nk = s => String(s || '').replace(/\s+/g, '').toLowerCase();

/* 글 → 조각 [{ k:'me'|'ai'|'st'|'', name, day, head, lead, body, tail }] · head + lead + body + tail 을 이으면 원래 글 그대로 */
export function parse(text, user, char, day0) {
    const out = [], u = nk(user), c = nk(char);
    let day = day0, cur = { k: '', name: '', day, head: '', raw: '' }, open = true;   // open = 바로 다음 [이름] 은 말한 사람 (글 속 [ ] 줄과 안 헷갈리게)
    const push = () => { if (cur.head || cur.raw) out.push(cur); };
    String(text || '').split(/(?<=\n)/).forEach(l => {
        const t = l.trimEnd(), d = /^=== (\S.*?) ===$/.exec(t), h = !d && /^\[([^\]]+)\]$/.exec(t);
        if (d) { push(); day = ISO.test(d[1]) ? d[1] : day0; cur = { k: '', name: '', day, head: l, raw: '' }; open = true; return; }
        if (h) {
            const n = nk(h[1]), k = h[1] === '상태창' ? 'st' : u && n === u ? 'me' : c && (n === c || c.includes(n) || n.includes(c)) ? 'ai' : open || cur.k === 'st' ? (u ? 'ai' : 'me') : '';   // 내 이름을 모르면 캐릭터가 아닌 쪽 = 나
            if (k) { push(); cur = { k, name: h[1], day, head: l, raw: '' }; open = false; return; }
        }
        cur.raw += l;
    });
    push();
    return out.map(p => { const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(p.raw); return { k: p.k, name: p.name, day: p.day, head: p.head, lead: m[1], body: m[2], tail: m[3] }; });
}
// 고친 조각 → 글 (다 지운 말은 이름 줄까지 빠짐)
export const build = ps => ps.map(p => p.cut ? '' : p.head + p.lead + p.body + p.tail).join('');

/* 그날그날 장면: { '날짜': [{ id, x, turns, title, memo, au, pieces|text }] } */
export function scenes(L, mem, users, dayOf) {
    const by = {}, items = (mem && mem.items) || {}, put = (d, s) => (by[d] || (by[d] = [])).push(s);
    (L.cave_mem || []).forEach(x => {
        if (!x || !x.key) return;
        const id = x.room + '|' + x.key, d0 = ISO.test(x.d || '') ? x.d : dayOf(x.at), base = { id, x, title: x.title || '', memo: x.memo || '', au: x.au || '' };
        if (x.type !== 'turns') { if (ISO.test(x.d || '') && x.text) put(x.d, Object.assign(base, { text: x.text })); return; }
        const raw = (items[id] || {}).text || '', ps = parse(raw, users[x.room], x.char, d0), days = [...new Set(ps.filter(p => p.k && p.body).map(p => p.day))];
        (days.length ? days : [d0]).forEach(d => put(d, Object.assign({}, base, { turns: true, day: d, raw, pieces: ps.filter(p => p.day === d && p.k && p.body), all: ps })));
    });
    return by;
}
export const plain = s => s.turns ? s.pieces.map(p => p.body).join('\n') : s.text || '';

/* ---------------- 그리기 ---------------- */
const PEN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>';
export const penBtn = (id, name) => `<button type="button" class="sl-ed" data-ed="${esc(id)}" aria-label="${esc(name)} 고치기">${PEN}</button>`;
export const editBar = '<div class="sl-edb"><button type="button" data-ed-no>취소</button><button type="button" class="ok" data-ed-ok>저장</button></div>';
export const field = (i, t, cls, ph) => `<p class="${cls || ''} sl-in" contenteditable="plaintext-only" role="textbox" aria-multiline="true" data-f="${i}"${ph ? ` data-ph="${esc(ph)}"` : ''}>${esc(t)}</p>`;
// 보이는 글: 케덕 글 기호는 숨기고 *나레이션* 은 옅게
const look = (t, hl) => String(t || '').replace(/```\w*\n?/g, '').replace(/<[^>\n]+>/g, '').split(/\*{1,3}([^*]+)\*{1,3}/g)
    .map((s, i) => { const v = hl(s.replace(/\+\+|~~|==/g, '')); return i % 2 ? `<em>${v}</em>` : v; }).join('').replace(/\n{3,}/g, '\n\n').trim();

export function html(s, i, o) {   // o = { hl, ed(고치는 중), can }
    const id = 'cv' + i, ed = o.ed === id, sub = [s.turns ? '케덕' : '케덕 메모리', s.au].filter(Boolean).join(' · ');
    const body = s.turns
        ? s.pieces.map((p, n) => {
            const me = p.k === 'me', f = s.all.indexOf(p);
            if (p.k === 'st') return ed ? `<div class="sl-cst">${field(f, p.body)}</div>` : `<details class="sl-cst"><summary>상태창</summary><p>${o.hl(p.body)}</p></details>`;
            return `<div class="sl-b sl-cv ${me ? 'me' : 'ai'} last">${ed ? field(f, p.body) : `<p>${look(p.body, o.hl)}</p>`}</div>`;
        }).join('') || '<p class="sl-none">원문이 없어요 · 케덕 백업에서 다시 넣으면 보여요</p>'
        : `<section class="sl-card sl-dg">${ed ? field('text', s.text) : o.hl(s.text)}</section>`;
    return `<div class="sl-fold sl-cave${ed ? ' editing' : ''}"><div class="sl-sech">${ed
        ? `<div class="sl-sec"><small>${esc(sub)}</small>${field('title', s.title, '', '제목')}${s.turns ? field('memo', s.memo, 'memo', '메모 (비워도 돼요)') : ''}</div>`
        : `<button class="sl-sec" data-tg aria-expanded="true"><small>${esc(sub)}</small>${o.hl(s.title)}${s.memo ? `<span class="memo">${o.hl(s.memo)}</span>` : ''}</button>${o.can ? penBtn(id, '케덕 장면') : ''}`}</div>
        <div class="sl-fb${s.turns ? ' sl-rows' : ''}">${body}</div>${ed ? editBar : ''}</div>`;
}

/* ---------------- 고친 것 → 저장할 것 ----------------
   v = { title, memo, text, <조각 번호>: 글 } → { any, turns(원문이 바뀜 → 요약도 다시), json } · 못 하면 { err } */
export function change(s, v, at) {
    const set = {}, title = (v.title || '').replace(/\s*\n\s*/g, ' ').trim(), memo = v.memo == null ? null : v.memo.replace(/\s*\n\s*/g, ' ').trim(), json = {};
    if (title && title !== s.title) set.title = title;
    if (memo != null && memo !== s.memo) set.memo = memo;
    let text = null, next = null; const raw0 = s.raw;
    if (s.turns) {
        next = s.all.map((p, i) => { if (v[i] == null || v[i] === p.body) return p; return v[i] ? Object.assign({}, p, { body: v[i] }) : Object.assign({}, p, { cut: true }); });
        if (s.pieces.length && !next.some(p => p.day === s.day && p.k && p.body && !p.cut)) return { err: '전부 지우려면 케덕 백업 → 시온 기억에서 빼 주세요.' };
        const t = build(next); if (t !== s.raw) text = t;
    } else if (v.text && v.text !== s.text) set.text = v.text;
    if (Object.keys(set).length) json[LETTERS] = { fallback: {}, mutate: cur => { const x = ((cur || {}).cave_mem || []).find(y => y && y.room === s.x.room && y.key === s.x.key); if (!x) throw new Error('이 기억이 다른 곳에서 빠졌어요'); Object.assign(x, set, { edited: at }); return cur; } };
    if (text != null) json[MEMF] = { fallback: { items: {} }, mutate: cur => { const x = ((cur || {}).items || {})[s.id]; if (!x || (x.text !== raw0 && x.text !== text)) throw new Error('다른 곳에서 먼저 바뀌었어요 · 새로고침해 주세요'); x.text = text; x.edited = at; return cur; } };
    return { any: !!Object.keys(json).length, turns: s.turns, set, text, next: next && next.filter(p => !p.cut), json };
}
