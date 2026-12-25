var __kstAt = function (t) { var d = new Date(t == null ? Date.now() : t); return isNaN(d) ? '' : new Date(d.getTime() + 324e5).toISOString().slice(0, 23) + '+09:00'; };   // 저장 시각은 한국 시간 (세계 표준시 'Z' 쓰지 않음)
/* Log 툴바 (편지 팝업도 같은 것 · 김민정 letter-pop.js 가 따로 mount) — 떠 있는 버튼(펜 모드 · 형광펜 모음 · 되돌리기 · 다시 · 위로)은 Log 모양 그대로
   안쪽 기능 · 모양은 bang 케덕 엔진 공통 조각 그대로 (뱅.love/caveduck/kit.js · caveduck.css — 케덕 백업이랑 같이 바뀜)
   - 글 드래그 → 아래 드래그 바 [되돌리기 · 다시] [B I U S] [민트 형광] [핑크 형광] [지우개] (버튼은 kit.js fmtBtns · eraseBtn 공통) · 칠한 곳 누르면 '지울까요?'
   - 되돌리기/다시 = 바로 저장한 걸 반대로 한 번 더 저장 (아래 검은 줄 · 툴바 버튼)
   - 형광펜 모음 = 케덕 백업 형광펜 상자 (전체 · 민트 · 핑크 · 줄 누르면 [그 날로] [색 바꾸기] [삭제])
   데이터 minjung/loghl.json (잠김): { hl:[{ id, room:'log', tid:'YYYY-MM-DD', d, text, vis, pre, suf, c:'m'|'p' (형광) | 'b'|'i'|'u'|'s' (굵게 · 기울임 · 밑줄 · 취소선), at }] } · 자리 = 글 + 앞뒤 24자 */
const ENG = 'https://xn--oi3b.love/caveduck/';
const PATH = 'minjung/loghl.json';
const IC = {
    pen: '<path d="M14.5 5.5l4 4L9 19H5v-4z"/><path d="M12.5 7.5l4 4"/>',
    list: '<path d="M8 6.5h11M8 12h11M8 17.5h11"/><circle cx="4.5" cy="6.5" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="17.5" r="1"/>',
    undo: '<path d="M9 7L5 11l4 4"/><path d="M5 11h9a5 5 0 0 1 0 10h-2"/>',
    redo: '<path d="M15 7l4 4-4 4"/><path d="M19 11h-9a5 5 0 0 0 0 10h2"/>',
    top: '<path d="M6 14l6-6 6 6"/><path d="M6 5h12"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>'
};
const svg = n => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n]}</svg>`;
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let K = null, HIST = null;   // kit.js · 되돌리기 기록
let H = [], O, root, main, tools, kitEl, pop, sheet = null, sel = null;
let pen = false, hlF = '', rowOpen = null;
try { pen = localStorage.getItem('slt_pen') === '1'; } catch (e) {}

/* ---------- bang 공통 조각 불러오기 (모양 css 도) ---------- */
async function kit() {
    if (K) return K;
    const day = Math.floor(Date.now() / 864e5);   // 하루 한 번 새로 (bang 고친 게 넘어오게)
    ['base.css', 'caveduck.css'].forEach(f => { if (!document.querySelector(`link[data-cvk="${f}"]`)) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = ENG + f + '?v=41&d=' + day; l.dataset.cvk = f; document.head.appendChild(l); } });
    K = await import(ENG + 'kit.js?v=12&d=' + day);
    HIST = K.makeHist({ note: t => { if (/없어요/.test(t)) toast(t); }, toast: l => { K.undoBar(kitEl, HIST, l); sync(); } });
    return K;
}

/* ---------- 저장 (바로 · 같은 파일 다른 기기 것은 그대로 합침) ---------- */
const can = () => window.ghdb && window.ghdb.hasToken && window.ghdb.hasToken();
async function save(msg, fn) {
    if (!can()) throw new Error('GitHub 토큰이 있어야 저장돼요');
    const out = await window.ghdb.repo().commit(msg, {}, { [PATH]: { fallback: {}, mutate: cur => { cur = cur && typeof cur === 'object' ? cur : {}; cur.hl = fn(Array.isArray(cur.hl) ? cur.hl : []); return cur; } } });
    return out && out[PATH] && out[PATH].hl;
}
const NM = { m: '민트 형광', p: '핑크 형광', b: '굵게', i: '기울임', u: '밑줄', s: '취소선' }, isPen = h => h.c === 'm' || h.c === 'p' || !NM[h.c];
const addHls = hs => save('Log ' + (NM[hs[0].c] || '형광펜'), l => l.filter(y => !hs.some(h => h.id === y.id)).concat(hs));
const delHls = ids => save('Log 서식 지움', l => l.filter(y => !ids.includes(y.id)));
const setC = (id, c) => save('Log 형광펜 색', l => l.map(y => y.id === id ? Object.assign({}, y, { c }) : y));
// 화면 먼저 · 저장은 뒤에서 차례로 (kit later: 위 유리 알약 '저장 중…' → ✓ · 못 하면 '다시')
let chain = Promise.resolve(), waits = 0;
function work(local, remote) {
    local(); O.rerender(); drawSheet(); waits++;
    const job = () => (chain = chain.catch(() => {}).then(remote).then(hl => { waits = Math.max(0, waits - 1); if (!waits && Array.isArray(hl)) { H = hl; O.rerender(); drawSheet(); } }));   // 남은 저장이 없을 때만 저장소 것으로 (다른 기기 것 합쳐짐)
    if (K.later) K.later(job); else job().catch(e => toast('저장하지 못했어요 · ' + (e.message || e)));
}
const put = (a, b) => () => { work(...a); return Promise.resolve(); };
function delMany(hs, label) {
    const ids = hs.map(h => h.id), on = [() => { H = H.filter(y => !ids.includes(y.id)).concat(hs); }, () => addHls(hs)], off = [() => { H = H.filter(y => !ids.includes(y.id)); }, () => delHls(ids)];
    work(...off); HIST.rec(label, put(on), put(off));
}
const hits = f => { const { text } = flat(); return H.filter(x => x.tid === O.day() && x.text).filter(x => { const r = locate(text, x); return r && f(r[0], r[1], x); }); };
function erase() {   // 고른 곳에 걸친 형광 · 서식 전부
    if (!sel) return;
    if (!can()) return toast('GitHub 토큰이 있어야 저장돼요');
    const s = sel, hs = hits((a, b) => a < s.b && b > s.a); popDone();
    if (hs.length) delMany(hs, '지우개'); else toast('지울 서식이 없어요');
}
function addHl(c) {
    if (!sel) return;
    if (!can()) return toast('GitHub 토큰이 있어야 저장돼요');
    const s = sel, old = 'bius'.includes(c) ? hits((a, b, x) => x.c === c && a <= s.a && b >= s.b) : [];
    if (old.length) { popDone(); return delMany(old, NM[c] + ' 풀기'); }   // 같은 서식을 또 누르면 풀림
    const { text } = flat(), now = Date.now();
    const h = { id: 'h' + now.toString(36), room: 'log', tid: O.day(), d: O.day(), text: sel.q, vis: sel.q, pre: text.slice(Math.max(0, sel.a - 24), sel.a), suf: text.slice(sel.b, sel.b + 24), c, at: __kstAt() };
    popDone();
    const on = [() => { H = H.filter(y => y.id !== h.id).concat(h); }, () => addHls([h])], off = [() => { H = H.filter(y => y.id !== h.id); }, () => delHls([h.id])];
    work(...on); HIST.rec(NM[c], put(off), put(on));
}
function delHl(id) {
    const h = H.find(y => y.id === id); if (!h) return;
    const on = [() => { H = H.filter(y => y.id !== id).concat(h); }, () => addHls([h])], off = [() => { H = H.filter(y => y.id !== id); }, () => delHls([id])];
    work(...off); HIST.rec('형광펜 지움', put(on), put(off));
}
function swapHl(id) {
    const h = H.find(y => y.id === id); if (!h) return;
    const to = c => [() => { H = H.map(y => y.id === id ? Object.assign({}, y, { c }) : y); }, () => setC(id, c)], a = h.c, b = a === 'p' ? 'm' : 'p';
    work(...to(b)); HIST.rec('형광펜 색', put(to(a)), put(to(b)));
}

/* ---------- 화면 글자 ↔ 자리 ---------- */
function flat() {
    const w = document.createTreeWalker(main, NodeFilter.SHOW_TEXT), nodes = []; let text = '', n;
    while ((n = w.nextNode())) { nodes.push([n, text.length]); text += n.data; }
    return { nodes, text };
}
function locate(text, x) {
    let best = null, bs = -1, i = text.indexOf(x.text);
    const pre = x.pre || '', suf = x.suf || '';
    while (i >= 0) {
        let s = 0; const a = text.slice(Math.max(0, i - pre.length), i), b = text.slice(i + x.text.length, i + x.text.length + suf.length);
        while (s < a.length && a[a.length - 1 - s] === pre[pre.length - 1 - s]) s++;
        let t = 0; while (t < b.length && b[t] === suf[t]) t++;
        if (s + t > bs) { bs = s + t; best = i; }
        i = text.indexOf(x.text, i + 1);
    }
    return best == null ? null : [best, best + x.text.length];
}
function wrap(nodes, s, e, x) {
    nodes.forEach(([n, off]) => {
        const a = Math.max(s, off) - off, b = Math.min(e, off + n.data.length) - off;
        if (a >= b || !n.data.slice(a, b).trim() || n.parentNode.closest('button.sl-back')) return;
        let t = n; if (b < t.data.length) t.splitText(b); if (a > 0) t = t.splitText(a);
        const m = document.createElement('mark'); m.className = isPen(x) ? 'cv-hlx ' + (x.c === 'p' ? 'hp' : 'hm') : 'slt-f f' + x.c; m.dataset.h = x.id;
        t.parentNode.replaceChild(m, t); m.appendChild(t);
    });
}
export function paint() {
    if (!main) return;
    const k = O.day();
    if (k) H.filter(x => x.tid === k && x.text).forEach(x => { const f = flat(), r = locate(f.text, x); if (r) wrap(f.nodes, r[0], r[1], x); });
    sync();
}

/* ---------- 드래그 바 (케덕 백업 드래그 바 그대로) ---------- */
function popShow(on) { if (!pop) return; pop.hidden = !on; root.classList.toggle('slt-popon', !!on); }
function popDone() { try { getSelection().removeAllRanges(); } catch (e) {} sel = null; popShow(false); }
function selInfo() {
    const s = getSelection(); if (!s.rangeCount || s.isCollapsed || !O.day()) return null;
    const r = s.getRangeAt(0); if (!main.contains(r.commonAncestorContainer)) return null;
    const pre = document.createRange(); pre.setStart(main, 0); pre.setEnd(r.startContainer, r.startOffset);
    let q = r.toString(), a = pre.toString().length;
    const lead = q.length - q.trimStart().length; q = q.trim(); a += lead;
    return q ? { a, b: a + q.length, q } : null;
}

/* ---------- 형광펜 모음 (케덕 백업 형광펜 상자 그대로) ---------- */
function openSheet() {
    if (sheet) return closeSheet();
    sheet = document.createElement('div'); sheet.className = 'slt-sheet';
    sheet.innerHTML = `<div class="slt-sh" role="dialog" aria-label="형광펜 모음"><header><b>형광펜 모음</b><button type="button" class="ic" data-s="x" aria-label="닫기">${svg('x')}</button></header><div class="cv slt-cv"></div></div>`;
    root.appendChild(sheet);
    sheet.addEventListener('click', async e => {
        if (e.target === sheet || e.target.closest('[data-s="x"]')) return closeSheet();
        const r = K.rowTap(sheet, e); if (r) { rowOpen = r.on ? r.id : null; return; }
        const b = e.target.closest('[data-act]'); if (!b) return;
        e.preventDefault();
        const a = b.dataset.act, id = b.dataset.v;
        if (a === 'hlf') { hlF = id; return drawSheet(); }
        if (a === 'hl-go') { const h = H.find(y => y.id === id); closeSheet(); if (h) goTo(h); return; }
        if (a === 'hl-swap') return swapHl(id);
        if (a === 'hl-del') { rowOpen = null; return delHl(id); }
    });
    drawSheet();
}
function closeSheet() { if (sheet) { sheet.remove(); sheet = null; } }
function drawSheet() {
    if (!sheet || !K) return;
    const box = sheet.querySelector('.slt-cv');
    box.innerHTML = K.hlBox({ all: H.filter(isPen), f: hlF, open: true, rowOpen, go: '그 날로', hint: 'Log 글을 드래그해서 칠한 부분', empty: '하루 화면에서 글을 드래그 → 민트/핑크 형광',
        sub: h => esc(String(h.d || '').replace(/^(\d{4})-0?(\d+)-0?(\d+)$/, '$1. $2. $3')) });
}
function goTo(x) {
    if (O.day() !== x.tid) O.open(x.tid);
    requestAnimationFrame(() => {
        const ms = main.querySelectorAll(`mark[data-h="${CSS.escape(x.id)}"]`); if (!ms.length) return;
        const f = ms[0].closest('.sl-fold.shut'); if (f) f.classList.remove('shut');
        ms[0].scrollIntoView({ block: 'center', behavior: 'smooth' });
        ms.forEach(e => { e.classList.remove('slt-flash'); void e.offsetWidth; e.classList.add('slt-flash'); });
    });
}

/* ---------- 떠 있는 버튼 ---------- */
function sync() {
    if (!tools) return;
    const on = !!O.day();
    tools.hidden = !on;
    root.classList.toggle('slt-pen', on && pen);
    tools.querySelector('[data-t=pen]').setAttribute('aria-pressed', pen);
    tools.querySelector('[data-t=undo]').disabled = !HIST || !HIST.back.length;
    tools.querySelector('[data-t=redo]').disabled = !HIST || !HIST.fwd.length;
    const n = on ? H.filter(x => x.tid === O.day() && isPen(x)).length : 0;
    tools.querySelector('[data-t=list] small').textContent = n || '';
    if (!on) { popDone(); closeSheet(); }
}
// 다른 저장도 같은 유리 알약으로 (sionlog.js 케덕 장면 · 하루 결산 고치기)
export const later = job => K && K.later ? K.later(job) : job().catch(e => toast('저장하지 못했어요 · ' + (e.message || e)));
let toastT = 0;
export function toast(t) {
    let el = root.querySelector('.slt-toast');
    if (!el) { el = document.createElement('div'); el.className = 'slt-toast'; root.appendChild(el); }
    el.textContent = t; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 1800);
}
const step = dir => HIST && HIST.step(dir).catch(() => {});
export const penOn = () => pen && !!O && !!O.day();

// 뱅.love 형광펜 모음에서 옴 (script.js 가 적어 둔 '날짜~형광펜 id') → 그 날이 준비되면 그 자리로
function fromAll() {
    let g = ''; try { g = sessionStorage.getItem('slt_go') || ''; sessionStorage.removeItem('slt_go'); } catch (e) {}
    const i = g.indexOf('~'), tid = g.slice(0, i), h = H.find(x => x.id === g.slice(i + 1) && x.tid === tid), t0 = Date.now(); if (i < 1) return;
    (function go() { if (!root.isConnected) return; O.open(tid); if (O.day() === tid) return h ? goTo(h) : 0; if (Date.now() - t0 < 9000) setTimeout(go, 250); })();
}
export function mount(o) {
    O = o; root = o.root; main = o.main;
    root.classList.add('slt-root');   // 공통 모양 sltool.css (Log · 편지 팝업 같이)
    if (!document.querySelector('link[data-slt-css]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('./sltool.css?v=4', import.meta.url).href; l.dataset.sltCss = '1'; document.head.appendChild(l); }
    tools = document.createElement('div'); tools.className = 'slt'; tools.hidden = true;
    tools.innerHTML = `<button type="button" data-t="pen" aria-label="펜 모드 (말풍선 글자도 고르기)">${svg('pen')}</button>
        <button type="button" data-t="list" aria-label="형광펜 모음">${svg('list')}<small></small></button>
        <button type="button" data-t="undo" aria-label="되돌리기" disabled>${svg('undo')}</button>
        <button type="button" data-t="redo" aria-label="다시" disabled>${svg('redo')}</button>
        <button type="button" data-t="top" aria-label="맨 위로">${svg('top')}</button>`;
    root.appendChild(tools);
    // bang 조각이 놓일 자리 (.cv 안이어야 모양이 맞음 · 자리는 안 차지)
    kitEl = document.createElement('div'); kitEl.className = 'cv slt-kit'; root.appendChild(kitEl);
    tools.addEventListener('click', e => {
        const b = e.target.closest('[data-t]'); if (!b) return;
        const t = b.dataset.t;
        if (t === 'pen') { pen = !pen; try { localStorage.setItem('slt_pen', pen ? '1' : '0'); } catch (er) {} sync(); toast(pen ? '펜 모드: 말풍선 글자도 드래그로 칠해요' : '펜 모드 끔'); }
        else if (t === 'list') kit().then(openSheet);
        else if (t === 'undo') step(false);
        else if (t === 'redo') step(true);
        else if (t === 'top') O.top();
    });
    kitEl.addEventListener('pointerdown', e => { if (e.target.closest('.cv-sb button')) e.preventDefault(); });   // 고른 글자 안 풀리게
    kitEl.addEventListener('click', e => {
        const b = e.target.closest('[data-act]'); if (!b) return;
        const a = b.dataset.act;
        if (a === 'undo-x') { b.closest('#cv-undo').hidden = true; return; }
        if (a === 'pundo' || a === 'predo') return step(a === 'predo');
        if (a === 'hlm' || a === 'hlp') return addHl(a === 'hlm' ? 'm' : 'p');
        if (/^f[bius]$/.test(a)) return addHl(a[1]);
        if (a === 'erase') return erase();
    });
    // 글자 고르면 드래그 바
    let st = 0;
    document.addEventListener('selectionchange', () => {
        clearTimeout(st);
        st = setTimeout(() => {
            if (!main.isConnected || !pop) return;
            const s = selInfo();
            if (s) { sel = s; popShow(true); } else { sel = null; popShow(false); }
        }, 200);
    });
    // 칠한 곳 누르면 지우기 (케덕 백업처럼)
    main.addEventListener('click', async e => {
        const m = e.target.closest('mark.cv-hlx[data-h]'); if (!m || !getSelection().isCollapsed) return;
        e.stopPropagation();
        if (await K.ask('이 형광펜을 지울까요?')) delHl(m.dataset.h);
    }, true);
    document.addEventListener('keydown', e => {
        if (!O.day() || /input|textarea/i.test((document.activeElement || {}).tagName || '') || (document.activeElement || {}).isContentEditable) return;
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); step(e.shiftKey); }
    });
    kit().then(k => {
        kitEl.innerHTML = `<div class="cv-sb cv-pop" hidden><div class="cv-sbr">${k.G(k.B('act', 'pundo', k.IC_UNDO, '', ' aria-label="되돌리기"') + k.B('act', 'predo', k.IC_REDO, '', ' aria-label="다시하기"'))}${k.G(k.fmtBtns())}${k.G(k.hlBtn('act', 'hlm', '민트', 'mi', 'hm') + k.hlBtn('act', 'hlp', '핑크', 'pk', 'hp') + k.eraseBtn())}</div></div>`;
        pop = kitEl.querySelector('.cv-pop'); k.glassBar(pop);
        if (window.ResizeObserver) new ResizeObserver(() => { if (!pop.hidden) root.style.setProperty('--cv-pbh', pop.offsetHeight + 'px'); }).observe(pop);
        return window.ghdb.repo().readJSON(PATH, {});
    }).then(j => { H = Array.isArray(j && j.hl) ? j.hl : []; O.rerender(); if (root.id === 'sl') fromAll(); }).catch(() => { O.rerender(); });
}
