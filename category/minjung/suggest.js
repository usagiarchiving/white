/* ==========================================================================
   기록 제안 (하시온과 메시지 · 대화 · 통화 끝난 뒤) — white 전용
   - 봇(letter.py make_suggest · 무료 키)이 letters.json suggest 에 제안만 넣음 → 여기서 하나당 유리 알림 하나 (bang 유리 알림과 같은 모양 · glass-toast.js)
   - 알림 톡 = 상세 옵션 (여러 개면 쌓인 걸 눌러 펼친 뒤 항목 톡 · 펼친 동안은 안 사라짐)
   - '추가' 를 눌러야만 저장 · 바로 '되돌리기' (누르면 그 기록을 빼고 제안이 맨 위로 다시)
   - 띄우기 직전에 지금 기록과 한 번 더 비교 (이미 있으면 안 띄움) · 한 기기에 한 번만 (localStorage)
   - 식사 중 집에서 해 먹은 것(cook) = 요리 → 마이홈 요리 칸 + 김민정 Meal(Cooked 켜짐) 같은 커밋 · 밖 · 배달 · 간식은 그냥 식사
   - 저장 자리: 식사 · 약 · Planned · Library = minjung.json · 집안일 · 장바구니 · 현관 메모 = myhome.json · 할 일 = data/todos.json · 일정 = diary/calendar.json local
     버킷 · 목표 = diary/diary.json · 메모 = diary/memos.json (첫 탭)
   - 완료 처리 (새로 안 만듦): 할 일 완료(말한 날짜로) · 장바구니 완료 · Planned 완료(= 식사 · 약 기록 + Planned 에서 빼기, 한 커밋)
   - 어디로 넣을지는 AI 설정 유저노트 (봇 프롬프트) · 여기선 고른 대로 저장만
   ========================================================================== */
import { pad, keyOf, hmOf, addDays, parseKey, uid, stamp, todoRows, TODO_CAT } from '../common.js?v=3';
import { toast } from 'https://xn--oi3b.love/glass-toast.js?v=3';

const SEEN = 'sg_seen', FRESH = 3 * 3600000, MS = 8000;
const MH = 'myhome/myhome.json', TODOS = 'data/todos.json', CAL = 'diary/calendar.json', DY = 'diary/diary.json', MEMOS = 'diary/memos.json';
const SLOTS = [['breakfast', '아침'], ['lunch', '점심'], ['dinner', '저녁'], ['snack', '간식'], ['night', '야식']];
const REPEAT = [['', '안 함'], ['daily', '매일'], ['weekly', '매주'], ['monthly', '매달'], ['yearly', '매년']];
const COOK_SLOTS = ['breakfast', 'lunch', 'dinner', 'night'];
const KIND = { meal: '식사', chore: '집안일', med: '약', shop: '장보기', todo: '할 일', cal: '일정', task: '할 일', did: '오늘 한 일', plan: 'Planned',
    entr: '현관 메모', bucket: '버킷', goal: '목표', memo: '메모', lib: 'Library', shop_done: '장바구니', plan_done: 'Planned' };
const CATS = Object.keys(TODO_CAT).filter(k => TODO_CAT[k]).map(k => [k, TODO_CAT[k]]);
const PLAN = [['cook', '요리'], ['out', '외식'], ['delivery', '배달'], ['snack', '간식'], ['med', '약']];
const LIB = [['book', 'Book'], ['youtube', 'YouTube'], ['movie', 'Movie'], ['drama', 'Drama'], ['anime', 'Anime'], ['webtoon', 'Webtoon'], ['game', 'Game'], ['song', 'Song'], ['show', 'Show'], ['etc', 'etc.']];
const NOTE3 = [['bucket', '버킷'], ['goal', '목표'], ['memo', '메모']];
const lab = (L, k) => (L.find(x => x[0] === k) || [k, k])[1];
const plainOf = h => String(h || '').replace(/<[^>]+>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const escH = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])).replace(/\n/g, '<br>');
const SKIP_OBJ = ['cook', 'notes', 'shop', 'curtain'];
const CSS = `
.sg-dt{display:none;flex-direction:column;gap:8px;padding-top:10px}.sg-dt.on{display:flex}
.sg-row{display:flex;align-items:center;gap:6px;min-width:0}
.sg-lb{flex:none;width:30px;font-size:11px;opacity:.62}
.sg-chs{display:flex;gap:6px;flex:1;min-width:0;overflow-x:auto;scrollbar-width:none}.sg-chs::-webkit-scrollbar{display:none}
.sg-ch{flex:none;height:26px;padding:0 10px;border-radius:13px;border:1px solid rgba(0,0,0,.07);background:rgba(255,255,255,.5);font:inherit;font-size:12px;color:inherit;cursor:pointer}
.sg-ch.on{background:#2b2229;border-color:#2b2229;color:#fff}
.gt.dk .sg-ch{background:rgba(255,255,255,.1);border-color:rgba(255,255,255,.14)}.gt.dk .sg-ch.on{background:#f2f2f5;color:#1d1d1f}
.sg-in{height:28px;box-sizing:border-box;padding:0 9px;border-radius:9px;border:1px solid rgba(0,0,0,.08);background:rgba(255,255,255,.6);font:inherit;font-size:12px;color:inherit;min-width:0}
.gt.dk .sg-in{background:rgba(255,255,255,.08);border-color:rgba(255,255,255,.14)}
.sg-n{min-width:28px;text-align:center;font-weight:600}`;

const seen = () => { try { return JSON.parse(localStorage.getItem(SEEN) || '[]'); } catch (e) { return []; } };
const markSeen = id => { try { const l = seen().filter(x => x !== id).concat([id]).slice(-200); localStorage.setItem(SEEN, JSON.stringify(l)); } catch (e) {} };
const norm = s => String(s || '').replace(/[\s·,.~!?()[\]「」"'-]+/g, '').toLowerCase();
const same = (a, b) => { a = norm(a); b = norm(b); return !!a && !!b && (a.includes(b) || b.includes(a)); };
const at2 = (s, fb) => { const d = new Date(s); return isNaN(d) ? fb : d; };
const slotKo = k => (SLOTS.find(x => x[0] === k) || [k, k])[1];
let ctx = null, shown = new Set(), busy = false, css = false, waitVis = false;

// minjung.js loadSion 이 부름: o = { list, repo, root, mjSave(msg, fn) → Promise, mj() → 김민정 기록 }
export async function check(o) {
    ctx = o;
    if (busy || !window.ghdb || !window.ghdb.hasToken()) return;
    if (document.visibilityState === 'hidden') {   // 다른 앱 보다 돌아오면 그때
        if (!waitVis) { waitVis = true; document.addEventListener('visibilitychange', function f() { if (document.visibilityState === 'visible') { document.removeEventListener('visibilitychange', f); waitVis = false; check(ctx); } }); }
        return;
    }
    const old = new Set(seen()), now = Date.now();
    const todo = (o.list || []).filter(s => s && s.id && KIND[s.type] && !old.has(s.id) && !shown.has(s.id) && now - at2(s.at, new Date(0)).getTime() < FRESH);
    if (!todo.length) return;
    busy = true;
    try {
        const have = await loadHave();
        todo.forEach(s => shown.add(s.id));
        const keep = todo.filter(s => { const dup = already(s, have); if (dup) markSeen(s.id); return !dup; });
        keep.forEach((s, i) => setTimeout(() => { markSeen(s.id); show(draft(s, have), have); }, i * 450));
    } catch (e) { console.warn('[suggest]', e); }
    finally { busy = false; }
}

async function loadHave() {
    const r = ctx.repo;
    const [mh, todos, cal, dy, memos] = await Promise.all([r.readJSON(MH, {}), r.readJSON(TODOS, []), r.readJSON(CAL, {}), r.readJSON(DY, {}), r.readJSON(MEMOS, {})]);
    return { mj: (ctx.mj && ctx.mj()) || {}, mh: mh || {}, todos: todoRows(todos), cal: cal || {}, dy: dy || {}, memos: memos || {} };
}
const libTypes = have => { const L = ((have.mj.settings || {}).lib_types || []).filter(x => x && x.key).map(x => [x.key, x.label || x.key]); return L.length ? L : LIB; };
const objs = have => { const o = have.mh.objects || {}; return Object.keys(o).filter(k => !SKIP_OBJ.includes(k) && o[k]).map(k => [k, o[k]]); };

// 이미 있으면 안 띄움 (봇이 거른 뒤 그 사이 생긴 것까지)
function already(s, have) {
    const day = keyOf(at2(s.at, new Date())), cond = (have.mj.condition || []).filter(x => x.date === day);
    if (s.type === 'meal') return cond.some(x => x.type === 'meal' && x.slot === s.slot && (!x.memo || same(x.memo, s.memo)));
    if (s.type === 'med') return cond.some(x => x.type === 'medicine' && same(x.name || (x.meds || []).join(' '), s.name));
    if (s.type === 'chore') { const r = ((have.mh.log || {})[s.obj] || {})[day]; return !!(r && r.at && r.at > s.at) || !(have.mh.objects || {})[s.obj]; }
    if (s.type === 'shop') return (have.mh.shopping || []).some(x => !x.done && same(x.name, s.name));
    if (s.type === 'todo') { const t = have.todos.find(x => String(x.id) === String(s.tid)); return !t || !!t.done; }
    if (s.type === 'cal') return (have.cal.local || []).concat(have.cal.events || []).some(e => e.date === s.date && same(e.title, s.title));
    if (s.type === 'task') return have.todos.some(t => !t.done && same(t.content, s.content));
    if (s.type === 'did') return have.todos.some(t => t.done && t.doneDate === day && same(t.content, s.content));
    if (s.type === 'plan') return (have.mj.planned || []).some(p => same(p.name, s.name));
    if (s.type === 'entr') return (have.mh.notes || []).some(n => same((n.title || '') + ' ' + (n.body || ''), s.body));
    if (s.type === 'bucket') return (have.dy.bucket || []).some(x => same(x.text, s.text));
    if (s.type === 'goal') return ((have.dy.goals || {})[day.slice(0, 7)] || []).some(x => same(x.text, s.text));
    if (s.type === 'memo') return (have.memos.items || []).slice(0, 40).some(m => same(plainOf(m.html || m.body), s.text));
    if (s.type === 'lib') return (have.mj.library || []).some(x => same(x.title, s.title));
    if (s.type === 'shop_done') return !(have.mh.shopping || []).some(x => x.id === s.sid && !x.done);
    if (s.type === 'plan_done') return !(have.mj.planned || []).some(p => p.id === s.pid);
    return true;
}

// 고칠 수 있는 값 (상세 옵션)
function draft(s, have) {
    const d = Object.assign({}, s), at = at2(s.at, new Date());
    d.date = s.type === 'cal' ? s.date : keyOf(at);
    if ((s.type === 'meal' || s.type === 'med') && !d.time) d.time = hmOf(at);
    if (s.type === 'todo') { const t = have.todos.find(x => String(x.id) === String(s.tid)); d.title = t ? t.content : s.title; d.date = s.date || keyOf(at); }
    if (s.type === 'task') d.date = s.nodate ? '' : s.date || keyOf(at);   // nodate = 기한 없는 할 일 ('언젠가 ~ 할 때')
    if (s.type === 'plan_done') { d.date = s.date || keyOf(at); if (!d.time) d.time = hmOf(at); }
    return d;
}
function words(d, have) {
    if (d.type === 'meal') return [slotKo(d.slot) + ' · ' + d.memo, (d.cook ? '요리 · 집에서 해 먹음 · ' : '식사 · ') + (d.time || '')];
    if (d.type === 'chore') { const o = (have.mh.objects || {})[d.obj] || {}; return [(o.act || o.name || d.obj) + ' ' + d.count + '번', '집안일 · ' + (o.name || d.obj)]; }
    if (d.type === 'med') return [d.name + (d.time ? ' · ' + d.time : ''), '약'];
    if (d.type === 'shop') return [d.name, '장보기 · ' + (d.tag || '장보기')];
    const dayW = k => { const t = keyOf(new Date()); return k === t ? '오늘' : k === addDays(t, -1) ? '어제' : k === addDays(t, 1) ? '내일' : (+k.slice(5, 7)) + '/' + (+k.slice(8)); };
    if (d.type === 'todo') return ['「' + d.title + '」 끝', '할 일 완료' + (d.date && d.date !== keyOf(new Date()) ? ' · ' + dayW(d.date) : '')];
    if (d.type === 'task') return [d.content, '할 일 · ' + lab(CATS, d.cat) + (!d.date ? ' · 기한 없음' : d.date !== keyOf(new Date()) ? ' · ' + dayW(d.date) : '')];
    if (d.type === 'did') return [d.content, '오늘 한 일 · ' + lab(CATS, d.cat)];
    if (d.type === 'plan') return [d.name + (d.memo ? ' · ' + d.memo : ''), 'Planned · ' + lab(PLAN, d.kind)];
    if (d.type === 'entr') return [d.body, '현관 메모'];
    if (d.type === 'bucket' || d.type === 'goal' || d.type === 'memo') return [d.text, KIND[d.type]];
    if (d.type === 'lib') return [d.title, 'Library · 본 작품 · ' + lab(libTypes(have), d.kind)];
    if (d.type === 'shop_done') return [d.name + ' 샀음', '장바구니 완료'];
    if (d.type === 'plan_done') return [d.name + ' 먹음', 'Planned 완료 · ' + (d.kind === 'med' ? '약 기록' : lab(PLAN, d.kind) + ' 식사 기록') + ' · ' + (d.date !== keyOf(new Date()) ? dayW(d.date) + ' ' : '') + (d.time || '')];
    const today = keyOf(new Date()), dl = d.date === today ? '오늘' : d.date === addDays(today, 1) ? '내일' : d.date === addDays(today, 2) ? '모레' : (+d.date.slice(5, 7)) + '/' + (+d.date.slice(8));
    return [dl + ' ' + (d.time || '종일') + ' ' + d.title, '일정' + (d.repeat ? ' · ' + (REPEAT.find(x => x[0] === d.repeat) || ['', ''])[1] : '')];
}

function show(d, have) {
    if (!css) { css = true; const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st); }
    const [title, desc] = words(d, have);
    let dt = null;
    toast(title, {
        description: desc, ms: MS, bare: true, lean: ctx.root,
        action: { label: '추가', onClick: () => add(d, have) },
        mount: (el, api) => { dt = detail(d, have, () => { const w = words(d, have); api.set(w[0], w[1]); api.layout(); }); el.appendChild(dt); },
        onTap: api => { if (!dt) return; const on = !dt.classList.contains('on'); dt.classList.toggle('on', on); api.hold(on); api.layout(); }
    });
}

// 상세 옵션 칸 (DOM 으로 · 값은 d 를 바로 고침)
function detail(d, have, changed) {
    const box = document.createElement('div'); box.className = 'sg-dt gt-dt'; box.dataset.gtFree = '1';
    const row = (label, ...kids) => { const r = document.createElement('div'); r.className = 'sg-row'; const l = document.createElement('span'); l.className = 'sg-lb'; l.textContent = label; r.append(l, ...kids); box.appendChild(r); return r; };
    const chips = (opts, get, set) => {
        const w = document.createElement('div'); w.className = 'sg-chs'; w.dataset.gtFree = '1';
        const draw = () => { w.innerHTML = ''; opts.forEach(([v, l]) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'sg-ch' + (String(get()) === String(v) ? ' on' : ''); b.textContent = l; b.onclick = e => { e.stopPropagation(); set(v); draw(); changed(); }; w.appendChild(b); }); };
        draw(); w.redraw = draw; return w;
    };
    const input = (type, get, set, width, label) => {
        const i = document.createElement('input'); i.type = type; i.className = 'sg-in'; i.value = get() || ''; i.setAttribute('aria-label', label);
        if (width) i.style.width = width; else i.style.flex = '1';
        i.oninput = () => { set(i.value); changed(); }; i.onclick = e => e.stopPropagation();
        return i;
    };
    const stepper = () => {
        const w = document.createElement('div'); w.className = 'sg-row'; const n = document.createElement('span'); n.className = 'sg-n';
        const draw = () => { n.textContent = d.count + '번'; };
        const btn = (t, lab, f) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'sg-ch'; b.textContent = t; b.setAttribute('aria-label', lab); b.onclick = e => { e.stopPropagation(); f(); draw(); changed(); }; return b; };
        w.append(btn('−', '한 번 빼기', () => { d.count = Math.max(1, d.count - 1); }), n, btn('+', '한 번 더하기', () => { d.count = Math.min(9, d.count + 1); })); draw(); return w;
    };
    if (d.type === 'meal') {
        // 요리 = 마이홈 요리 칸에도 (간식은 칸이 없어서 식사만)
        const kind = chips([['meal', '식사'], ['cook', '요리']], () => d.cook ? 'cook' : 'meal', v => {
            d.cook = v === 'cook';
            if (d.cook && !COOK_SLOTS.includes(d.slot)) { d.slot = slotAt(d.time); slot.redraw(); }
        });
        const slot = chips(SLOTS, () => d.slot, v => { d.slot = v; if (d.cook && !COOK_SLOTS.includes(v)) { d.cook = false; kind.redraw(); } });
        row('종류', kind);
        row('끼니', slot);
        row('메뉴', input('text', () => d.memo, v => { d.memo = v; }, '', '메뉴'), input('time', () => d.time, v => { d.time = v; }, '86px', '먹은 시각'));
    } else if (d.type === 'chore') {
        row('종류', chips(objs(have).map(([k, o]) => [k, o.act && o.act !== '정리' ? o.act : o.name]), () => d.obj, v => { d.obj = v; }));
        row('횟수', stepper());
    } else if (d.type === 'med') {
        const meds = ((have.mj.settings || {}).med_list || []).map(x => x.label).filter(Boolean);
        if (!meds.some(m => m === d.name)) meds.unshift(d.name);
        row('약', chips(meds.map(m => [m, m]), () => d.name, v => { d.name = v; }));
        row('시각', input('time', () => d.time, v => { d.time = v; }, '86px', '먹은 시각'));
    } else if (d.type === 'shop') {
        const tags = have.mh.shop_tags && have.mh.shop_tags.length ? have.mh.shop_tags : ['장보기', '마트', '다이소', '쿠팡', 'etc.'];
        row('이름', input('text', () => d.name, v => { d.name = v; }, '', '살 것'));
        row('태그', chips(tags.map(t => [t, t]), () => d.tag, v => { d.tag = v; }));
    } else if (d.type === 'todo') {
        const open = have.todos.filter(t => !t.parent && !t.done && t.content);
        const list = open.filter(t => String(t.id) === String(d.tid)).concat(open.filter(t => String(t.id) !== String(d.tid)).slice(0, 12));
        row('할 일', chips(list.map(t => [t.id, t.content]), () => d.tid, v => { d.tid = v; const t = open.find(x => String(x.id) === String(v)); if (t) d.title = t.content; }));
    } else if (d.type === 'cal') {
        row('제목', input('text', () => d.title, v => { d.title = v; }, '', '일정 제목'));
        row('날짜', input('date', () => d.date, v => { if (v) d.date = v; }, '', '날짜'), input('time', () => d.time, v => { d.time = v; }, '86px', '시각 (비우면 종일)'));
        row('반복', chips(REPEAT, () => d.repeat || '', v => { d.repeat = v; }));
    } else if (d.type === 'task' || d.type === 'did') {
        row('내용', input('text', () => d.content, v => { d.content = v; }, '', '할 일'));
        row('색', chips(CATS, () => d.cat || 'gray', v => { d.cat = v; }));
        if (d.type === 'task') {   // 날짜 · 기한 없음 (누르면 오고 감)
            const w = document.createElement('div'); w.style.cssText = 'display:flex;gap:6px;align-items:center;flex:1;min-width:0'; w.dataset.gtFree = '1';
            const drawD = () => {
                w.innerHTML = ''; if (d.date) w.append(input('date', () => d.date, v => { if (v) d.date = v; }, '', '할 날'));
                const b = document.createElement('button'); b.type = 'button'; b.className = 'sg-ch' + (d.date ? '' : ' on'); b.textContent = '기한 없음';
                b.onclick = e => { e.stopPropagation(); d.date = d.date ? '' : keyOf(new Date()); drawD(); changed(); }; w.append(b);
            };
            drawD(); row('날짜', w);
        }
    } else if (d.type === 'plan') {
        row('종류', chips(PLAN, () => d.kind, v => { d.kind = v; }));
        row('이름', input('text', () => d.name, v => { d.name = v; }, '', '이름'));
        row('메모', input('text', () => d.memo, v => { d.memo = v; }, '', '메모'));
    } else if (d.type === 'entr') {
        row('내용', input('text', () => d.body, v => { d.body = v; }, '', '챙길 것'));
    } else if (d.type === 'bucket' || d.type === 'goal' || d.type === 'memo') {
        row('어디', chips(NOTE3, () => d.type, v => { d.type = v; }));   // 버킷 · 목표 · 메모가 애매하면 여기서 바꿈
        row('내용', input('text', () => d.text, v => { d.text = v; }, '', '내용'));
    } else if (d.type === 'lib') {
        row('제목', input('text', () => d.title, v => { d.title = v; }, '', '작품 제목'));
        row('종류', chips(libTypes(have), () => d.kind, v => { d.kind = v; }));
    } else if (d.type === 'shop_done') {
        const open = (have.mh.shopping || []).filter(x => !x.done && x.name);
        const list = open.filter(x => x.id === d.sid).concat(open.filter(x => x.id !== d.sid).slice(0, 12));
        row('산 것', chips(list.map(x => [x.id, x.name]), () => d.sid, v => { d.sid = v; const x = open.find(y => y.id === v); if (x) d.name = x.name; }));
    } else if (d.type === 'plan_done') {
        const open = (have.mj.planned || []).filter(x => x.name);
        const list = open.filter(x => x.id === d.pid).concat(open.filter(x => x.id !== d.pid).slice(0, 12));
        row('항목', chips(list.map(x => [x.id, x.name]), () => d.pid, v => { d.pid = v; const x = open.find(y => y.id === v); if (x) { d.name = x.name; d.kind = x.kind; } }));
        row('언제', input('date', () => d.date, v => { if (v) d.date = v; }, '', '먹은 날'), input('time', () => d.time, v => { d.time = v; }, '86px', '먹은 시각'));
    }
    if (d.type === 'todo') row('끝낸 날', input('date', () => d.date, v => { if (v) d.date = v; }, '', '끝낸 날'));
    return box;
}

const guessSlot = t => { const h = +String(t || hmOf(new Date())).slice(0, 2); return h < 11 ? 'breakfast' : h < 16 ? 'lunch' : h < 21 ? 'dinner' : 'night'; };   // minjung.js guessSlot 과 같음 (Planned Done)
const slotAt = t => { const [h, m] = String(t || hmOf(new Date())).split(':').map(Number), x = h * 60 + (m || 0); return x < 630 ? 'breakfast' : x < 900 ? 'lunch' : x < 1260 ? 'dinner' : 'night'; };

// 저장 → 바로 '되돌리기' 알림 · 되돌리면 그 기록을 빼고 제안을 다시
async function add(d0, have) {
    const d = Object.assign({}, d0), w = words(d, have);
    try {
        const undo = await save(d, have);
        const fin = d.type === 'todo' || d.type === 'shop_done' || d.type === 'plan_done';
        toast((d.type === 'meal' && d.cook ? '요리' : KIND[d.type]) + (fin ? ' 완료했어요' : ' 추가했어요'), { description: w[0], action: { label: '되돌리기', onClick: () => revert(undo, d, have) } });
    } catch (e) {
        console.warn('[suggest] save', e);
        toast('저장하지 못했어요', { description: (e && e.message) || String(e) });
        setTimeout(() => show(d, have), 600);
    }
}
async function revert(undo, d, have) {
    try { await undo(); }
    catch (e) { console.warn('[suggest] undo', e); toast('되돌리지 못했어요', { description: (e && e.message) || String(e) }); return; }
    setTimeout(() => show(d, have), 350);   // 그 제안이 맨 위로 다시
}

const commit = (msg, path, fallback, fn) => ctx.repo.commit(msg, {}, { [path]: { fallback, mutate: cur => { cur = cur || fallback; fn(cur); return cur; } } });
const hmAdd = (t, m) => { const [h, mi] = String(t).split(':').map(Number); const x = (h * 60 + mi + m) % 1440; return pad(Math.floor(x / 60)) + ':' + pad(x % 60); };

// 기록 하나 저장 → 되돌리는 함수
async function save(d, have, plan) {
    const w = words(d, have)[0], from = 'sion-' + (d.src || 'chat'), today = keyOf(new Date());
    // Planned 완료 = 사이트 Done 과 같은 변환 (요리 = 식사 + 마이홈 요리 · 외식 · 배달 = 식사 · 간식 = Snack · 약 = Medicine) + Planned 에서 빼기 (한 커밋)
    if (d.type === 'plan_done') {
        const p = (have.mj.planned || []).find(x => x.id === d.pid);
        if (!p) throw new Error('Planned 에 그 항목이 없어요');
        const m = { src: d.src, date: d.date || today, time: d.time || hmOf(new Date()) };
        if (p.kind === 'med') Object.assign(m, { type: 'med', name: p.name });
        else { const slot = p.kind === 'snack' ? 'snack' : guessSlot(m.time); Object.assign(m, { type: 'meal', slot, memo: [p.name, p.memo].filter(Boolean).join(' · '), cook: p.kind === 'cook' && COOK_SLOTS.includes(slot) }); }
        return save(m, have, p);
    }
    const unplan = db => { if (plan) db.planned = (db.planned || []).filter(x => x.id !== plan.id); };
    const replan = db => { if (plan && !(db.planned || []).some(x => x.id === plan.id)) db.planned = (db.planned || []).concat([plan]); };
    const pTag = plan ? ' · Planned에서' : '';
    if (d.type === 'meal' && d.cook && COOK_SLOTS.includes(d.slot)) return saveCook(d, w, plan);
    if (d.type === 'meal' || d.type === 'med') {
        const id = uid('cd'), base = { id, date: d.date, time: d.time || hmOf(new Date()), at: stamp(), from };
        let item;
        if (d.type === 'meal') item = Object.assign(base, { type: 'meal', slot: d.slot, memo: String(d.memo || '').trim() });
        else {
            const inList = ((have.mj.settings || {}).med_list || []).some(x => x.label === d.name);
            item = Object.assign(base, { type: 'medicine', meds: inList ? [d.name] : [], other: inList ? undefined : d.name, name: d.name });
            if (!item.other) delete item.other;
        }
        await ctx.mjSave((d.type === 'meal' ? 'Meal ' : 'Medicine ') + w + pTag + ' (대화에서)', db => { db.condition = (db.condition || []).filter(x => x.id !== id).concat([item]); unplan(db); });
        return () => ctx.mjSave('되돌리기 · ' + w, db => { db.condition = (db.condition || []).filter(x => x.id !== id); replan(db); });
    }
    if (d.type === 'chore') {
        const k = d.date, n = d.count, at = stamp();
        await commit('myhome: ' + w + ' (대화에서)', MH, {}, cur => {
            const lg = cur.log = cur.log || {}, day = lg[d.obj] = lg[d.obj] || {}, r = Object.assign({}, day[k] || {});
            r.count = (r.count || (r.done ? 1 : 0)) + n; r.done = true; r.at = at; day[k] = r; cur.updated_at = at;
        });
        return () => commit('되돌리기 · ' + w, MH, {}, cur => {
            const day = ((cur.log || {})[d.obj] || {}), r = day[k]; if (!r) return;
            const c = Math.max(0, (r.count || (r.done ? 1 : 0)) - n);
            if (c) r.count = c; else { delete r.count; delete r.done; }
            if (!r.count && !r.memo && !r.items) delete day[k];
            cur.updated_at = stamp();
        });
    }
    if (d.type === 'shop') {
        const id = uid('sm'), item = { id, name: String(d.name || '').trim(), done: false, at: stamp() };
        if (d.tag && d.tag !== '장보기') item.tag = d.tag;
        await commit('myhome: 장보기 ' + item.name + ' (대화에서)', MH, {}, cur => { cur.shopping = (cur.shopping || []).filter(x => x.id !== id).concat([item]); cur.updated_at = stamp(); });
        return () => commit('되돌리기 · 장보기 ' + item.name, MH, {}, cur => { cur.shopping = (cur.shopping || []).filter(x => x.id !== id); cur.updated_at = stamp(); });
    }
    if (d.type === 'todo') {
        let before = null;
        await commit('할 일 완료 ' + d.title + ' (대화에서)', TODOS, [], L => {
            todoRows(L); const x = L.find(t => String(t.id) === String(d.tid)); if (!x) return;
            before = JSON.parse(JSON.stringify(x));
            x.done = true; x.doneDate = d.date && d.date <= today ? d.date : today; x.doneAt = stamp();
            if (Array.isArray(x.subtasks)) x.subtasks.forEach(st => { st.done = true; });
        });
        return () => commit('되돌리기 · 할 일 ' + d.title, TODOS, [], L => {
            todoRows(L); const i = L.findIndex(t => String(t.id) === String(d.tid)); if (i < 0 || !before) return;
            L[i] = Object.assign({}, L[i], { done: before.done, doneDate: before.doneDate || null, subtasks: before.subtasks });
            if (before.doneAt) L[i].doneAt = before.doneAt; else delete L[i].doneAt;
        });
    }
    if (d.type === 'task' || d.type === 'did') {   // 새 할 일 (did = 오늘 한 일 → 끝난 할 일로) · diary.js t-add 와 같은 모양
        const n = Date.now(), did = d.type === 'did', content = String(d.content || '').trim();
        const row = { id: n, createdAt: stamp(), content, category: d.cat || 'gray', quad: 0, done: did, date: did ? today : (d.date || null),
            parent: null, subtasks: [], repeat: null, repeatDays: null, order: n, doneDate: did ? today : null };
        if (did) row.doneAt = stamp();
        await commit((did ? '오늘 한 일 ' : '할 일 추가 ') + content + ' (대화에서)', TODOS, [], L => { todoRows(L); L.push(row); });
        return () => commit('되돌리기 · 할 일 ' + content, TODOS, [], L => { todoRows(L); const i = L.findIndex(t => String(t.id) === String(n)); if (i >= 0) L.splice(i, 1); });
    }
    if (d.type === 'plan') {   // minjung.json planned (Meal · Medicine 창 Planned 탭)
        const id = uid('pl'), item = { id, kind: d.kind, name: String(d.name || '').trim(), at: stamp(), from };
        if (String(d.memo || '').trim()) item.memo = String(d.memo).trim();
        await ctx.mjSave('Planned ' + lab(PLAN, d.kind) + ' ' + item.name + ' (대화에서)', db => { db.planned = (db.planned || []).filter(x => x.id !== id).concat([item]); });
        return () => ctx.mjSave('되돌리기 · Planned ' + item.name, db => { db.planned = (db.planned || []).filter(x => x.id !== id); });
    }
    if (d.type === 'lib') {   // minjung.json library · 본 작품
        const id = uid('lb'), now = new Date(), item = { id, type: d.kind || 'etc', title: String(d.title || '').trim(), status: 'done', date: today, time: hmOf(now), at: stamp(), from };
        await ctx.mjSave('Library ' + item.title + ' (대화에서)', db => { db.library = (db.library || []).filter(x => x.id !== id).concat([item]); });
        return () => ctx.mjSave('되돌리기 · Library ' + item.title, db => { db.library = (db.library || []).filter(x => x.id !== id); });
    }
    if (d.type === 'entr') {   // myhome.json notes (현관 메모 · myhome.js notesClick 과 같은 모양)
        const id = 'n' + Date.now().toString(36), item = { id, title: '', date: today, body: String(d.body || '').trim(), at: stamp(), from };
        await commit('myhome: 현관 메모 ' + item.body + ' (대화에서)', MH, {}, cur => { cur.notes = (cur.notes || []).filter(x => x.id !== id).concat([item]); cur.updated_at = stamp(); });
        return () => commit('되돌리기 · 현관 메모 ' + item.body, MH, {}, cur => { cur.notes = (cur.notes || []).filter(x => x.id !== id); cur.updated_at = stamp(); });
    }
    if (d.type === 'bucket' || d.type === 'goal') {   // diary.json bucket · goals[YYYY-MM] (diary.js listAct 와 같은 모양)
        const id = uid(), item = { id, text: String(d.text || '').trim(), done: false }, mk = today.slice(0, 7), lab2 = d.type === 'goal' ? '목표' : '버킷';
        const list = (cur, mk2) => d.type === 'goal' ? ((cur.goals = cur.goals && typeof cur.goals === 'object' ? cur.goals : {})[mk2] = cur.goals[mk2] || []) : (cur.bucket = cur.bucket || []);
        await commit('다이어리: ' + lab2 + ' 추가 ' + item.text + ' (대화에서)', DY, {}, cur => { list(cur, mk).push(Object.assign({}, item)); });
        return () => commit('되돌리기 · ' + lab2 + ' ' + item.text, DY, {}, cur => { const L = list(cur, mk), i = L.findIndex(x => x.id === id); if (i >= 0) L.splice(i, 1); });
    }
    if (d.type === 'memo') {   // diary/memos.json 첫 탭 맨 위 (diary.js 메모와 같은 모양)
        const id = 'm' + uid(), now = new Date(), text = String(d.text || '').trim();
        await commit('메모 추가 (대화에서)', MEMOS, { tabs: [], items: [] }, cur => {
            if (!Array.isArray(cur.items)) cur.items = [];
            const item = { id, title: '', html: escH(text), tags: [], date: today, time: hmOf(now), at: stamp(), from };
            const tab = ((cur.tabs || [])[0] || {}).id; if (tab) item.tab = tab;
            cur.items.unshift(item);
        });
        return () => commit('되돌리기 · 메모', MEMOS, { tabs: [], items: [] }, cur => { cur.items = (cur.items || []).filter(x => x.id !== id); });
    }
    if (d.type === 'shop_done') {   // 장바구니 산 것 = done + done_at (myhome.js 와 같음)
        let before = null;
        await commit('myhome: 장바구니 ' + d.name + ' 샀음 (대화에서)', MH, {}, cur => {
            const x = (cur.shopping || []).find(y => y.id === d.sid); if (!x) return;
            before = { done: !!x.done, done_at: x.done_at, at: x.at };
            x.done = true; x.done_at = stamp(); x.at = stamp(); cur.updated_at = stamp();
        });
        return () => commit('되돌리기 · 장바구니 ' + d.name, MH, {}, cur => {
            const x = (cur.shopping || []).find(y => y.id === d.sid); if (!x || !before) return;
            x.done = before.done; if (before.done_at) x.done_at = before.done_at; else delete x.done_at; if (before.at) x.at = before.at; else delete x.at; cur.updated_at = stamp();
        });
    }
    // 일정: local 에 넣고 events 에도 펼침 (simple.js expandLocal 과 같은 규칙)
    const id = 'l' + Date.now().toString(36), item = { id, cal: '직접 기록', title: String(d.title || '').trim(), date: d.date, endDate: d.date, at: stamp(), from };
    if (d.time) { item.start = d.time; item.end = hmAdd(d.time, 60); } else item.allDay = true;
    if (d.repeat) item.repeat = d.repeat;
    await commit('일정 ' + w + ' (대화에서)', CAL, { events: [], local: [] }, cur => {
        cur.local = (cur.local || []).filter(x => x.id !== id).concat([item]);
        cur.events = (cur.events || []).filter(e => e.lid !== id).concat(expandOne(item))
            .sort((a, b) => (a.date + (a.start || '') + a.title).localeCompare(b.date + (b.start || '') + b.title));
        cur.updated_at = stamp();
    });
    return () => commit('되돌리기 · 일정 ' + item.title, CAL, { events: [], local: [] }, cur => {
        cur.local = (cur.local || []).filter(x => x.id !== id);
        cur.events = (cur.events || []).filter(e => e.lid !== id);
        cur.updated_at = stamp();
    });
}
// 요리: 마이홈 요리 칸(log.cook[날짜].meals[끼니]) + 김민정 Meal (cd_cook_<날짜>_<끼니> · from myhome-cook = Cooked 켜짐) 한 커밋으로
async function saveCook(d, w, plan) {
    const k = d.date, slot = d.slot, memo = String(d.memo || '').trim(), time = d.time || hmOf(new Date());
    const id = 'cd_cook_' + k + '_' + slot, at = stamp();
    let before;   // 마이홈 칸에 원래 있던 것 (되돌릴 때 그대로)
    const mh = put => ({ [MH]: { fallback: { log: {} }, mutate: cur => {
        cur = cur && typeof cur === 'object' ? cur : {}; cur.log = cur.log || {};
        const L = cur.log.cook = cur.log.cook || {}, r = Object.assign({}, L[k] || {}), meals = Object.assign({}, r.meals || {});
        if (put) { if (before === undefined) before = meals[slot] ? JSON.parse(JSON.stringify(meals[slot])) : null; meals[slot] = { memo, time, from: 'sion-' + (d.src || 'chat') }; }
        else if (before) meals[slot] = before; else delete meals[slot];
        if (Object.keys(meals).length) r.meals = meals; else delete r.meals;
        r.at = stamp();
        if (!r.count && !r.memo && !r.meals && !r.done) delete L[k]; else L[k] = r;
        cur.updated_at = stamp(); return cur; } } });
    const item = { id, date: k, time, at, type: 'meal', slot, memo, from: 'myhome-cook' };
    const unplan = db => { if (plan) db.planned = (db.planned || []).filter(x => x.id !== plan.id); };
    const replan = db => { if (plan && !(db.planned || []).some(x => x.id === plan.id)) db.planned = (db.planned || []).concat([plan]); };
    await ctx.mjSave('Meal ' + w + ' · 요리' + (plan ? ' · Planned에서' : '') + ' (대화에서)', db => { db.condition = (db.condition || []).filter(x => x.id !== id).concat([item]); unplan(db); }, mh(true));
    return () => ctx.mjSave('되돌리기 · 요리 ' + w, db => { db.condition = (db.condition || []).filter(x => x.id !== id); replan(db); }, mh(false));
}
function expandOne(x) {
    const t = keyOf(new Date()), from = addDays(t, -60), to = addDays(t, 120), out = [];
    const push = d => {
        if (d < from || d > to) return;
        const row = { id: x.repeat ? x.id + '-' + d : x.id, lid: x.id, local: true, cal: x.cal, title: x.title, date: d, endDate: d };
        if (x.allDay) row.allDay = true; else { row.start = x.start; row.end = x.end; }
        if (x.repeat) row.repeat = x.repeat;
        out.push(row);
    };
    if (!x.repeat) { push(x.date); return out; }
    const base = parseKey(x.date);
    for (let i = 0; i < 800; i++) {
        let d;
        if (x.repeat === 'daily') d = addDays(x.date, i);
        else if (x.repeat === 'weekly') d = addDays(x.date, i * 7);
        else if (x.repeat === 'monthly') { const n = new Date(base.getFullYear(), base.getMonth() + i, base.getDate()); if (n.getDate() !== base.getDate()) continue; d = keyOf(n); }
        else if (x.repeat === 'yearly') { const n = new Date(base.getFullYear() + i, base.getMonth(), base.getDate()); if (n.getMonth() !== base.getMonth()) continue; d = keyOf(n); }
        else break;
        if (d > to) break;
        push(d);
    }
    return out;
}
