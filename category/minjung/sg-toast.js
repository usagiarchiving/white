/* ==========================================================================
   기록 제안 알림 (white 전용) — bang 공통 엔진 glass-toast.js 를 바탕으로 한 같은 모양 · 같은 움직임
   (bang 저장소에 올릴 수 없어서 white 안에 둠 · 나중에 glass-toast.js 에 mount · onTap · hold · lean · bare 를 넣으면 이 파일은 지워도 됨)
   유리 알림 (공통 엔진 · bang · white 같이) — 화면 위에 뜨는 배너
   - toast(제목, { description, action: { label, onClick }, ms }) → id · dismiss(id 없으면 전부)
   - 여러 개면 최신 뒤로 겹쳐 쌓임 → 누르면 펼쳐서 목록 (머리: 알림 · 접기 · × → 한 번 더 = 모두 지우기)
   - 위/아래로 밀기 · 모서리 × = 닫기 · 5초 뒤 저절로 (펼쳐 있거나 손/마우스 올려 있으면 멈춤)
   - 글자 12px · 울렁거림(물결) 없음 · 색은 화면 바탕 밝기 따라 (밝음/어두움)
   - 더 붙일 때 (white 기록 제안): mount(el, api) 로 알림 안에 칸 넣기 · onTap(api) 한 개일 때 / 펼친 목록에서 톡 ·
     api = { id, el, close, layout, hold(true면 시간 멈춤), set(제목, 설명) } · onClose(why: 'x'|'swipe'|'time'|'action'|'all'|'api') ·
     link(api): 알림 전체가 누르는 것 (누르면 닫히고 실행 · 쌓여 뒤에 있으면 먼저 펼침 · 가려진 동안은 시간 멈춤) · icon: 왼쪽 그림 html · time: 오른쪽 작은 글자 · noX: 모서리 × 없음 → 시온 메시지 · 대화 · 편지 알림 (minjung.js sionBanner)
     lean: 화면 요소(또는 셀렉터) → 올라올 때 그 화면이 살짝 안으로 기울었다 놓임 · bare: 펼친 머리의 '알림' 글자 숨김
   ========================================================================== */
const EASE = 'cubic-bezier(.22,1,.36,1)';
const CSS = `
.sgt{position:fixed;z-index:2147483000;top:calc(env(safe-area-inset-top,0px) + 10px);left:50%;transform:translateX(-50%);width:min(380px,calc(100vw - 20px));font-size:12px;line-height:1.45;pointer-events:none;-webkit-tap-highlight-color:transparent}
@media (min-width:900px){.sgt{left:auto;right:16px;transform:none}}
.sgt-hd{position:absolute;left:0;right:0;top:0;height:30px;display:flex;align-items:center;gap:6px;padding:0 4px 0 8px;opacity:0;transform:translateY(-6px);transition:opacity .3s ${EASE},transform .4s ${EASE};pointer-events:none}
.sgt.exp .sgt-hd{opacity:1;transform:none;pointer-events:auto}
.sgt-hd b{height:26px;line-height:26px;padding:0 11px;border-radius:13px;font-weight:600;font-size:12px;margin-right:auto}
.sgt-hd button{height:26px;border:0;border-radius:13px;padding:0 10px;font:inherit;font-size:12px;color:inherit;cursor:pointer}
.sgt-x2{display:inline-flex;align-items:center;justify-content:center;min-width:26px;padding:0!important;overflow:hidden;white-space:nowrap;transition:min-width .35s ${EASE},padding .35s ${EASE}}
.sgt-x2.on{min-width:84px;padding:0 10px!important;color:#d0567a!important}
.sgt-x2 span{display:none}.sgt-x2.on span{display:inline}.sgt-x2.on svg{display:none}
.sgt-t{position:absolute;left:0;right:0;top:0;box-sizing:border-box;display:flex;align-items:center;gap:10px;padding:11px 14px;border-radius:18px;pointer-events:auto;touch-action:none;cursor:default;user-select:none;-webkit-user-select:none;
 transition:transform .5s ${EASE},opacity .35s ${EASE};will-change:transform}
.sgt-t,.sgt-hd button,.sgt-hd b{background:rgba(255,255,255,.58);-webkit-backdrop-filter:blur(20px) saturate(180%);backdrop-filter:blur(20px) saturate(180%);border:1px solid rgba(255,255,255,.7);
 box-shadow:0 12px 32px -10px rgba(0,0,0,.22),0 2px 6px rgba(0,0,0,.06),inset 0 1px 0 rgba(255,255,255,.85),inset 0 -1px 0 rgba(255,255,255,.25);color:#1d1d1f}
.sgt.dk .sgt-t,.sgt.dk .sgt-hd button,.sgt.dk .sgt-hd b{background:rgba(40,40,46,.55);border-color:rgba(255,255,255,.14);box-shadow:0 12px 32px -10px rgba(0,0,0,.6),inset 0 1px 0 rgba(255,255,255,.12);color:#f2f2f5}
.sgt.dk .sgt-hd{color:#f2f2f5}
.sgt-t.drag{transition:none}
.sgt-tx{flex:1;min-width:0;transition:opacity .25s ${EASE}}
.sgt-tx b{display:block;font-weight:600;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sgt-tx p{margin:1px 0 0;font-size:12px;opacity:.62;overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.sgt-t.back .sgt-tx,.sgt-t.back .sgt-ac,.sgt-t.back .sgt-x{opacity:0}
.sgt-ac{flex:none;height:26px;padding:0 11px;border:0;border-radius:13px;font:inherit;font-size:12px;font-weight:600;color:inherit;background:rgba(0,0,0,.07);cursor:pointer;transition:opacity .25s ${EASE}}
.sgt.dk .sgt-ac{background:rgba(255,255,255,.12)}
.sgt-x{position:absolute;top:-6px;right:-6px;width:20px;height:20px;padding:0;border-radius:50%;border:1px solid rgba(0,0,0,.08);background:rgba(255,255,255,.9);color:#666;display:flex;align-items:center;justify-content:center;cursor:pointer;opacity:0;transition:opacity .2s ease}
.sgt.dk .sgt-x{background:rgba(50,50,56,.95);color:#ccc;border-color:rgba(255,255,255,.12)}
.sgt-t:hover .sgt-x,.sgt.exp .sgt-x{opacity:1}
@media (hover:none){.sgt-t:not(.back) .sgt-x{opacity:1}}
.sgt svg{width:11px;height:11px;stroke:currentColor;stroke-width:2.2;fill:none;stroke-linecap:round}
.sgt-t{flex-wrap:wrap}.sgt-dt{flex:0 0 100%;min-width:0;transition:opacity .25s ${EASE}}.sgt-t.back .sgt-dt{opacity:0;pointer-events:none}
.sgt-lk{cursor:pointer}.sgt-lk:focus-visible{outline:2px solid currentColor;outline-offset:2px}
.sgt-lk .sgt-tx,.sgt-lk .sgt-tx p{line-height:1.45}.sgt-lk .sgt-tx b{line-height:1.45}
.sgt-ic{flex:none;width:34px;height:34px;box-sizing:border-box;border-radius:11px;overflow:hidden;display:inline-flex;align-items:center;justify-content:center;background:#f3b3c5;color:#fff;transition:opacity .25s ${EASE}}
.sgt-ic svg{width:20px;height:20px;stroke-width:1.8}.sgt-ic img{width:100%;height:100%;object-fit:cover;display:block;pointer-events:none;-webkit-user-drag:none}
.sgt-tm{flex:none;align-self:flex-start;font-size:11px;line-height:1.55;opacity:.5;transition:opacity .25s ${EASE}}
.sgt-t.back .sgt-ic,.sgt-t.back .sgt-tm{opacity:0}
.sgt.bare .sgt-hd b{visibility:hidden}
.sgt-leanA{animation:sgtLeanA .7s ${EASE}}.sgt-leanB{animation:sgtLeanB .7s ${EASE}}
@keyframes sgtLeanA{35%{transform:scale(.985) translateY(3px)}}@keyframes sgtLeanB{35%{transform:scale(.985) translateY(3px)}}
@media (prefers-reduced-motion:reduce){.sgt-t{transition:none}.sgt-leanA,.sgt-leanB{animation:none}}
`;
const X = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>';
let box, list = [], exp = false, hover = false, seq = 0;
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function dark() {
    let el = document.body, c;
    for (; el; el = el.parentElement) { c = getComputedStyle(el).backgroundColor; if (c && !/rgba\(.*,\s*0\)|transparent/.test(c)) break; }
    if (!el) c = getComputedStyle(document.documentElement).backgroundColor;
    const m = (c || '').match(/\d+(\.\d+)?/g); if (!m) return matchMedia('(prefers-color-scheme: dark)').matches;
    return (0.299 * m[0] + 0.587 * m[1] + 0.114 * m[2]) < 110;
}
function init() {
    if (box && box.isConnected) return;
    if (!document.getElementById('sgt-css')) { const s = document.createElement('style'); s.id = 'sgt-css'; s.textContent = CSS; document.head.appendChild(s); }
    box = document.createElement('div'); box.className = 'sgt'; box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'polite');
    box.innerHTML = `<div class="sgt-hd"><b>알림</b><button type="button" class="sgt-less">접기</button><button type="button" class="sgt-x2" aria-label="모두 지우기">${X}<span>모두 지우기</span></button></div>`;
    document.body.appendChild(box);
    box.addEventListener('pointerenter', () => { hover = true; }); box.addEventListener('pointerleave', () => { hover = false; tick(); });
    box.querySelector('.sgt-less').onclick = () => setExp(false);
    const x2 = box.querySelector('.sgt-x2');
    x2.onclick = e => { e.stopPropagation(); if (x2.classList.contains('on')) { x2.classList.remove('on'); dismiss(); } else x2.classList.add('on'); };
    document.addEventListener('pointerdown', e => { if (!x2.contains(e.target)) x2.classList.remove('on'); }, true);
}
function setExp(v) { exp = v && list.length > 1; box.classList.toggle('exp', exp); if (!exp) box.querySelector('.sgt-x2').classList.remove('on'); layout(); tick(); }
function layout() {
    if (!box) return;
    box.classList.toggle('dk', dark());
    box.classList.toggle('bare', list.some(t => t.bare));
    let y = exp ? 36 : 0;
    list.forEach((t, i) => {
        const el = t.el; if (t.dy != null) return;
        el.style.zIndex = String(100 - i);
        el.classList.toggle('back', !exp && i > 0);
        if (exp) { el.dataset.y = y; el.style.transform = `translateY(${y}px)`; el.style.opacity = '1'; y += el.offsetHeight + 8; }
        else {
            const h0 = list[0].el.offsetHeight, s = 1 - i * 0.05;
            el.style.transform = `translateY(${h0 + i * 9 - el.offsetHeight}px) scale(${s})`;
            el.style.transformOrigin = '50% 100%';
            el.style.opacity = i > 2 ? '0' : String(1 - i * 0.12);
        }
    });
    box.style.height = (exp ? y : (list[0] ? list[0].el.offsetHeight + Math.min(list.length - 1, 2) * 9 : 0)) + 'px';
}
// 시간: 펼쳐 있거나 올려 있으면 멈춤
// 메시지 알림(link)이 낀 채로 겹치면 뒤에 가린 것도 멈춤 → 앞의 것이 사라진 뒤 제 시간만큼 보임 · keep: 이미 가고 있는 시간은 그대로
function tick(keep) {
    const now = Date.now();
    list.forEach((t, i) => {
        const under = i > 0 && list.slice(0, i + 1).some(x => x.link), stop = exp || hover || t.hold || t.ms <= 0 || under;
        if (keep && !stop && t.st) return;
        clearTimeout(t.tm);
        if (stop) { if (t.st) t.left -= now - t.st; t.st = 0; return; }
        t.st = now; t.tm = setTimeout(() => close(t.id), Math.max(600, t.left));
    });
}
export function toast(title, o) {
    o = o || {}; init();
    const id = ++seq, el = document.createElement('div');
    el.className = 'sgt-t' + (o.link ? ' sgt-lk' : '');
    if (o.link) { el.setAttribute('role', 'button'); el.tabIndex = 0; }
    el.innerHTML = (o.icon ? `<span class="sgt-ic">${o.icon}</span>` : '') + `<div class="sgt-tx"><b>${esc(title)}</b>${o.description ? `<p>${esc(o.description)}</p>` : ''}</div>` +
        (o.action ? `<button type="button" class="sgt-ac">${esc(o.action.label)}</button>` : '') + (o.time ? `<span class="sgt-tm">${esc(o.time)}</span>` : '') + (o.noX ? '' : `<button type="button" class="sgt-x" aria-label="닫기">${X}</button>`);
    const t = { id, el, ms: o.ms == null ? 5000 : o.ms, left: o.ms == null ? 5000 : o.ms, st: 0, bare: !!o.bare, link: o.link, onTap: o.onTap, onClose: o.onClose };
    t.api = { id, el, close: () => close(id, 0, 'api'), layout, hold: v => { t.hold = !!v; tick(); },
        set: (title, desc) => { const b = el.querySelector('.sgt-tx b'); if (b && title != null) b.textContent = title; let p = el.querySelector('.sgt-tx p'); if (desc != null) { if (!p) { p = document.createElement('p'); el.querySelector('.sgt-tx').appendChild(p); } p.textContent = desc; } } };
    el.style.transform = 'translateY(-130%) scale(.92)'; el.style.opacity = '0';
    box.appendChild(el); list.unshift(t);
    if (o.action) el.querySelector('.sgt-ac').onclick = e => { e.stopPropagation(); try { o.action.onClick && o.action.onClick(t.api); } finally { close(id, 0, 'action'); } };
    const xb = el.querySelector('.sgt-x'); if (xb) xb.onclick = e => { e.stopPropagation(); close(id, 0, 'x'); };
    if (o.mount) try { o.mount(el, t.api); } catch (er) { console.warn('[toast]', er); }
    swipe(t);
    if (o.lean) lean(o.lean);
    el.getBoundingClientRect(); requestAnimationFrame(layout);
    tick(); return id;
}
// 올라올 때 화면이 살짝 안으로 기울었다 놓임 (물결 없음)
let leanN = 0;
function lean(target) {
    const el = typeof target === 'string' ? document.querySelector(target) : target;
    if (!el || !el.classList) return;
    el.classList.remove('sgt-leanA', 'sgt-leanB'); el.classList.add(++leanN % 2 ? 'sgt-leanA' : 'sgt-leanB');
    clearTimeout(el.__sgtLean); el.__sgtLean = setTimeout(() => el.classList.remove('sgt-leanA', 'sgt-leanB'), 800);   // 끝나면 빼기 (다시 보일 때 또 움직이지 않게)
}
// 밀어서 닫기 (위 · 아래) · 그냥 톡 = 겹친 것 펼치기
function swipe(t) {
    const el = t.el; let y0 = 0, x0 = 0, on = false, moved = false, back = false, t0 = 0;
    // 메시지 알림: 손을 뗀 뒤 오는 click 에서 열기 (pointerup 에 닫으면 아이폰이 그 밑 화면을 누름)
    const go = () => { close(t.id, 0, 'link'); try { t.link(t.api); } catch (er) { console.warn('[toast]', er); } };
    if (t.link) {
        el.addEventListener('click', () => { if (!moved && !back) go(); });
        el.addEventListener('keydown', e => { if (e.target === el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); go(); } });
    }
    el.addEventListener('pointerdown', e => { if (e.target.closest('button, input, select, textarea, label, [data-sgt-free]')) return; on = true; moved = false; back = !exp && list[0] !== t; y0 = e.clientY; x0 = e.clientX; t0 = Date.now(); el.setPointerCapture(e.pointerId); });
    el.addEventListener('pointermove', e => {
        if (!on) return; const dy = e.clientY - y0;
        if (!moved && Math.abs(dy) < 5 && Math.abs(e.clientX - x0) < 5) return;
        moved = true; t.dy = dy; el.classList.add('drag');
        el.style.transform = `translateY(${(exp ? parseFloat(el.dataset.y || 0) : 0) + dy * (dy < 0 ? 1 : .5)}px)`; el.style.opacity = String(Math.max(.2, 1 - Math.abs(dy) / 160));
    });
    const up = e => {
        if (!on) return; on = false; el.classList.remove('drag');
        const dy = t.dy || 0; t.dy = null;
        if (!moved) { if (t.link && !back) return; if (!exp && list.length > 1) setExp(true); else if (t.onTap) try { t.onTap(t.api); } catch (er) { console.warn('[toast]', er); } return; }
        const v = Math.abs(dy) / Math.max(1, Date.now() - t0);
        if (Math.abs(dy) > 45 || v > .5) close(t.id, dy < 0 ? -1 : 1, 'swipe'); else layout();
    };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
}
function close(id, dir, why) {
    const i = list.findIndex(t => t.id === id); if (i < 0) return;
    const [t] = list.splice(i, 1); clearTimeout(t.tm);
    if (t.onClose) try { t.onClose(why || 'time'); } catch (er) { console.warn('[toast]', er); }
    t.el.style.pointerEvents = 'none';
    t.el.style.transform = dir > 0 ? 'translateY(60px) scale(.96)' : 'translateY(-130%) scale(.92)'; t.el.style.opacity = '0';
    setTimeout(() => t.el.remove(), 450);
    if (list.length < 2) setExp(false); else { layout(); tick(true); }
}
export function dismiss(id) { if (id != null) return close(id, 0, 'api'); list.slice().forEach(t => close(t.id, 0, 'all')); }
