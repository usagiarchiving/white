/* 편지 팝업 — 시온 편지를 글처럼 읽기 (프리텐다드) · 툴바는 Log 툴바(category/sionlog/sltool.js) 그대로
   - 여는 곳: 메시지 · 대화 ☰ '편지' · 채팅 '편지가 도착했어요' 줄 · 위 알림 띠
   - 형광펜 · 되돌리기 · 형광펜 모음 = Log 와 같은 것 · 저장도 같은 minjung/loghl.json (그 날짜) → Log 그날 편지에도 칠해져 보임
   - 글은 Log 처럼 줄바꿈 그대로 (white-space: pre-line) — 같은 글자로 찾아 칠하니까 Log 와 모양을 맞춤
   - 오늘 편지가 없으면 '오늘 편지 받기' (= 편지함 '내 토끼에게' 와 같은 것 · 자동 편지는 AI 설정 '밤 편지 자동')
   김민정(minjung.js)이 setCtx 로 데이터 · 함수를 넘김 (Status 대화는 __mjStatus.letter 로 부름) */
let ctx = null, host = null, main = null, head = null, foot = null, cur = '', tool = null, mounted = false, asked = false, canReply = true, card = null;   // card: 채팅에서 보낸 편지 카드 { body, at, me }

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const FONT = "'Pretendard Variable', Pretendard, -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', sans-serif";
const CSS = `
#lp-host { position: fixed; inset: 0; z-index: 2147481000; display: flex; align-items: center; justify-content: center; padding: max(16px, env(safe-area-inset-top)) 14px max(16px, env(safe-area-inset-bottom));
  background: rgba(20, 18, 19, .34); -webkit-tap-highlight-color: transparent; opacity: 0; transition: opacity .22s ease; }
#lp-host[hidden] { display: none; }
#lp-host.on { opacity: 1; }
#lp-host, #lp-host * { font-family: ${FONT}; box-sizing: border-box; }
#lp-host .lp { width: min(440px, 100%); max-height: 100%; display: flex; flex-direction: column; background: #fffdfa; color: #3d3539; border-radius: 20px;
  box-shadow: 0 18px 50px rgba(0, 0, 0, .2); overflow: hidden; transform: translateY(10px) scale(.98); transition: transform .32s cubic-bezier(.22, 1, .36, 1); }
#lp-host.on .lp { transform: none; }
#lp-host button { font: inherit; color: inherit; background: none; border: 0; padding: 0; cursor: pointer; -webkit-tap-highlight-color: transparent; }
#lp-host .lp-head { display: flex; align-items: center; gap: 2px; padding: 10px 8px 6px 10px; }
#lp-host .lp-head .d { flex: 1; text-align: center; font-size: 13px; font-weight: 600; letter-spacing: -.01em; color: #6a6265; }
#lp-host .lp-head button { width: 34px; height: 34px; border-radius: 99px; display: inline-flex; align-items: center; justify-content: center; color: #8c8186; }
#lp-host .lp-head button:disabled { opacity: .28; cursor: default; }
#lp-host .lp-head button.on { color: #e4799b; }
#lp-host .lp-head svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
#lp-host .lp-head button.on svg path { fill: currentColor; }
#lp-host .lp-main { flex: 1; min-height: 0; overflow-y: auto; -webkit-overflow-scrolling: touch; padding: 6px 22px 22px; overscroll-behavior: contain; }
#lp-host .lp-body { margin: 0; font-size: 15px; line-height: 1.85; letter-spacing: -.005em; white-space: pre-line; word-break: keep-all; overflow-wrap: anywhere;
  -webkit-user-select: text; user-select: text; -webkit-touch-callout: default; }
#lp-host .lp-from { margin: 18px 0 0; text-align: right; font-size: 13px; color: #8c8186; }
#lp-host .lp-reps { margin-top: 22px; padding-top: 14px; border-top: 1px solid #efe6e9; display: flex; flex-direction: column; gap: 8px; }
#lp-host .lp-rep { margin: 0; max-width: 88%; padding: 8px 12px; border-radius: 14px; background: #f6f0f2; font-size: 13.5px; line-height: 1.6; white-space: pre-line; -webkit-user-select: text; user-select: text; }
#lp-host .lp-rep.me { align-self: flex-end; background: #fbe3ea; }
#lp-host .lp-rep b { display: block; font-size: 11px; font-weight: 500; color: #9a8f94; margin-bottom: 2px; }
#lp-host .lp-empty { padding: 40px 6px 30px; text-align: center; font-size: 14px; line-height: 1.7; color: #8c8186; }
#lp-host .lp-foot { display: flex; align-items: center; gap: 8px; padding: 10px 16px max(12px, env(safe-area-inset-bottom)); border-top: 1px solid #f1e9ec; }
#lp-host .lp-foot:empty { display: none; }
#lp-host .lp-btn { height: 34px; padding: 0 14px; border-radius: 99px; font-size: 13px; font-weight: 600; background: #f6f0f2; color: #6a6265; }
#lp-host .lp-btn.pri { background: #ec9cb4; color: #fff; }
#lp-host .lp-btn:disabled { opacity: .5; cursor: default; }
#lp-host .lp-empty .lp-btn { margin-top: 16px; }
#lp-host .lp-sp { flex: 1; }
#lp-host .slt { z-index: 5; }
@media (max-width: 540px) { #lp-host .lp-main { padding-right: 52px; } #lp-host .lp-foot { padding-right: 60px; } }   /* 오른쪽 아래 떠 있는 툴바 자리 */
#lp-host.slt-popon:not(:has(.cv-near)) .lp { margin-bottom: 52px; }
.theme-dark #lp-host .lp { background: #2b2528; color: #f3e7ec; }
.theme-dark #lp-host .lp-rep { background: #383034; } .theme-dark #lp-host .lp-rep.me { background: #4a3540; }
.theme-dark #lp-host .lp-foot, .theme-dark #lp-host .lp-reps { border-color: #42383c; }
.theme-dark #lp-host .lp-btn { background: #383034; color: #e9dce1; }
`;
const IC = {
    prev: '<path d="M15 6l-6 6 6 6"/>', next: '<path d="M9 6l6 6-6 6"/>',
    fav: '<path d="M12 19.5s-7-4.3-7-9.4A3.9 3.9 0 0 1 12 7.8a3.9 3.9 0 0 1 7 2.3c0 5.1-7 9.4-7 9.4z"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>'
};
const svg = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${IC[n]}</svg>`;

export function setCtx(c) { ctx = c; }
const L = () => ((ctx && ctx.data && ctx.data()) || {}).letters || {};
const has = k => { const x = L()[k]; return !!(x && x.body); };
function days() { const t = ctx.today(), ks = Object.keys(L()).filter(has); if (!ks.includes(t)) ks.push(t); return ks.sort(); }
function latest() { const t = ctx.today(); if (has(t)) return t; const ks = Object.keys(L()).filter(has).sort(); return ks.length ? ks[ks.length - 1] : t; }
const isOpen = () => !!host && !host.hidden;
// 하루 = 새벽 4시부터 (사이트 공통) — 편지 카드 형광펜 날짜 (Log 그날)
const dayOf = at => { const t = Date.parse(at || ''); return isNaN(t) ? '' : new Date(t + (9 - 4) * 3600000).toISOString().slice(0, 10); };
const toolDay = () => !isOpen() ? '' : card ? dayOf(card.at) : has(cur) ? cur : '';

function build() {
    if (!document.getElementById('lp-css')) { const st = document.createElement('style'); st.id = 'lp-css'; st.textContent = CSS; document.head.appendChild(st); }
    host = document.getElementById('lp-host');
    if (!host) {
        host = document.createElement('div'); host.id = 'lp-host'; host.hidden = true;
        host.innerHTML = '<div class="lp" role="dialog" aria-label="편지"><header class="lp-head"></header><div class="lp-main"></div><footer class="lp-foot"></footer></div>';
        document.body.appendChild(host);
        host.addEventListener('click', onClick);
        document.addEventListener('keydown', e => { if (e.key === 'Escape' && isOpen() && !host.querySelector('.slt-sheet')) close(); });
    }
    head = host.querySelector('.lp-head'); main = host.querySelector('.lp-main'); foot = host.querySelector('.lp-foot');
}
function onClick(e) {
    if (e.target === host) return close();
    const b = e.target.closest('[data-lp]'); if (!b || b.disabled) return;
    const a = b.dataset.lp, ks = days(), i = ks.indexOf(cur);
    if (a === 'x') close();
    else if (a === 'prev' && i > 0) go(ks[i - 1]);
    else if (a === 'next' && i < ks.length - 1) go(ks[i + 1]);
    else if (a === 'fav' && ctx.fav) { ctx.fav(cur); setTimeout(draw, 0); }
    else if (a === 'ask') { asked = true; go(ctx.today()); Promise.resolve(ctx.ask()).finally(() => setTimeout(refresh, 0)); setTimeout(draw, 0); }
    else if (a === 'box') { const k = cur; close(); ctx.archive(k); }
}

function drawCard() {
    const name = ctx.name(), d = dayOf(card.at);
    head.innerHTML = `<span class="d">${esc(card.me ? '내 편지' : name + '의 편지')}${d ? ' · ' + esc(ctx.title(d)) : ''}</span><button data-lp="x" aria-label="닫기">${svg('x')}</button>`;
    main.innerHTML = `<p class="lp-body">${esc(card.body)}</p>`;
    foot.innerHTML = '';
    if (tool) tool.paint();
}
function draw() {
    if (!host) return;
    if (card) return drawCard();
    const ks = days(), i = ks.indexOf(cur), lt = L()[cur], ok = has(cur), today = ctx.today(), wait = ctx.waiting();
    head.innerHTML = `<button data-lp="prev" aria-label="이전 편지" ${i > 0 ? '' : 'disabled'}>${svg('prev')}</button>
        <span class="d">${esc(ctx.title(cur))}</span>
        <button data-lp="next" aria-label="다음 편지" ${i >= 0 && i < ks.length - 1 ? '' : 'disabled'}>${svg('next')}</button>
        ${ok ? `<button data-lp="fav" class="${lt.fav ? 'on' : ''}" aria-label="하트">${svg('fav')}</button>` : ''}
        <button data-lp="x" aria-label="닫기">${svg('x')}</button>`;
    const name = ctx.name(), me = ctx.me ? ctx.me() : 'Me';
    if (ok) {
        const reps = (lt.replies || []).filter(r => r && r.text);
        main.innerHTML = `<p class="lp-body">${esc(lt.body)}</p><p class="lp-from">${esc(name)}</p>`
            + (reps.length ? `<div class="lp-reps">${reps.map(r => `<p class="lp-rep ${r.from === 'me' ? 'me' : 'you'}"><b>${esc(r.from === 'me' ? me : name)} · ${esc(String(r.at || '').slice(11, 16))}</b>${esc(r.text)}</p>`).join('')}</div>` : '');
    } else if (cur === today) {
        main.innerHTML = `<div class="lp-empty">${wait ? `${esc(name)}이 편지 쓰는 중…` : '오늘 편지는 아직 없어요.'}<br>
            <button class="lp-btn pri" data-lp="ask" ${wait ? 'disabled' : ''}>${wait ? '쓰는 중…' : '오늘 편지 받기'}</button></div>`;
    } else main.innerHTML = '<div class="lp-empty">이 날은 편지가 없어요.</div>';
    const askBtn = !has(today) && cur !== today ? `<button class="lp-btn pri" data-lp="ask" ${wait ? 'disabled' : ''}>${wait ? '쓰는 중…' : '오늘 편지 받기'}</button>` : '';
    foot.innerHTML = (ok && canReply ? '<button class="lp-btn" data-lp="box">답장 쓰기</button>' : '') + (askBtn ? '<span class="lp-sp"></span>' + askBtn : '');
    if (tool) tool.paint();   // 형광펜 다시 칠하기 · 툴바 보이기 (Log 와 같은 것)
}
function go(k) { card = null; cur = k; draw(); if (main) main.scrollTop = 0; }

// 툴바: Log 와 같은 sltool.js (이 팝업 전용으로 따로 불러 한 번만 붙임 — Log 화면 것과 안 섞이게)
async function mountTool() {
    if (mounted) return; mounted = true;
    try {
        tool = await import('../sionlog/sltool.js?v=12&at=letter');
        tool.mount({ root: host, main, day: toolDay, rerender: draw, open: k => go(k),
            top: () => main.scrollTo({ top: 0, behavior: 'smooth' }) });
    } catch (e) { console.warn('letter toolbar', e); tool = null; mounted = false; }
}

// o.reply: '답장 쓰기' (편지함으로) 보이기 — 대화(Status) 화면에서 열면 편지함이 뒤에 가려서 뺌
export function open(k, o) {
    if (!ctx) return;
    build();
    canReply = !(o && o.reply === false);
    card = o && o.card ? o.card : null;
    cur = k && (has(k) || k === ctx.today()) ? k : latest();
    host.hidden = false; void host.offsetWidth; host.classList.add('on');
    draw(); main.scrollTop = 0;
    mountTool();
}
export function close() {
    if (!isOpen()) return;
    try { getSelection().removeAllRanges(); } catch (e) {}
    host.classList.remove('on'); host.hidden = true;
    if (tool) tool.paint();   // 툴바 숨기기
}
// 시온 데이터가 새로 오면 (minjung.js loadSion · sionRefresh): 열려 있으면 다시 그림 · '오늘 편지 받기' 누른 뒤 오면 그 편지로
export function refresh() {
    if (!isOpen()) return;
    if (asked && has(ctx.today()) && !ctx.waiting()) { asked = false; card = null; cur = ctx.today(); }
    const sl = getSelection(); if (sl && !sl.isCollapsed && sl.rangeCount && main.contains(sl.getRangeAt(0).commonAncestorContainer)) return;   // 글자 고르는 중엔 그대로
    draw();
}
