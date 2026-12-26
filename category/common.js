/* ==========================================================================
   여러 화면이 같이 쓰는 작은 도우미 (김민정 · 다이어리 · simple)
   - ES 모듈: import { pad, esc } from '../common.js?v=2';
   - Status(iframe, 일반 스크립트)는 따로 들고 있음 — 여기 고치면 status.js 도 같이 맞추기
   ========================================================================== */

/* ---------------- 날짜 ---------------- */
export const pad = n => String(n).padStart(2, '0');
export const keyOf = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());   // 'YYYY-MM-DD' (이 기기 시간)
export const hmOf = d => pad(d.getHours()) + ':' + pad(d.getMinutes());
export const todayKey = () => keyOf(new Date());
export const parseKey = k => { const [y, m, d] = String(k).split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (k, n) => { const d = parseKey(k); d.setDate(d.getDate() + n); return keyOf(d); };
export const DOW = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
export const KDOW = '일월화수목금토';
// 저장용 시각: '2026-12-10T21:40:02+09:00' (시간대 포함)
export function stamp() { const d = new Date(), o = -d.getTimezoneOffset(); return new Date(d.getTime() + o * 60000).toISOString().slice(0, 19) + (o >= 0 ? '+' : '-') + pad(Math.floor(Math.abs(o) / 60)) + ':' + pad(Math.abs(o) % 60); }

/* ---------------- 글 ---------------- */
export const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// AI 답의 *OOC: …* 지우기
export const OOC_RE = /\*\s*OOC\s*[:：][\s\S]*?\*/gi;
export const noOoc = t => String(t || '').replace(OOC_RE, ' ').replace(/[ \t]{2,}/g, ' ').trim();

/* ---------------- 그 밖 ---------------- */
export const uid = (p = '') => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export const clone = o => o == null ? o : JSON.parse(JSON.stringify(o));

// 잠깐 뜨는 알림 = 시온 알림과 같은 유리 알림 (bang glass-toast.js · × 없음 · 저절로 사라짐) · ' · ' 뒤는 설명 줄 · 떠 있으면 글만 바뀜
let glassMod = null, glassId = 0;
export async function glass(msg) {
    try {
        glassMod = glassMod || await import('https://xn--oi3b.love/glass-toast.js?v=3');
        const [title, ...rest] = String(msg).split(' · ');
        glassId = glassMod.update(glassId, title, { description: rest.join(' · '), ms: rest.length ? 5000 : 3200, noX: true, bare: true });
    } catch (e) { console.warn('[toast]', e); window.bangAsk.say(msg); }
}

/* ---------------- 투두 (Todo 카테고리 data/todos.json 과 같은 기준) ---------------- */
export const TODO_COLORS = { gray: '#bdb7b9', red: '#f08a8a', orange: '#f5b17a', yellow: '#f0cf62', green: '#b7dc8a', mint: '#6fbf8e', blue: '#8cc8ec', navy: '#6b7fb8', purple: '#b79be0', pink: '#f4a3b8' };
export const TODO_CAT = { gray: '기본', red: '공부', orange: '', yellow: '일상', green: '기록', mint: '자기돌봄', blue: '운동', navy: '작업', purple: '학업', pink: '취미' };
export const QUAD_OPT = [[0, '미지정'], [1, '실행'], [2, '계획'], [3, '위임'], [4, '제거']];
// 할 일 한 줄 저장 이름 (2026-12-20부터 · 예전 Supabase 이름으로 적힌 건 읽을 때 바꿔 줌 · letter.py todo_norm 과 같은 표)
//   { id, createdAt, content, category, quad, done, date, doneDate, doneAt, parent, subtasks, repeat, repeatDays, order }
export const TODO_OLD = { is_completed: 'done', target_date: 'date', completed_date: 'doneDate', completed_at: 'doneAt', created_at: 'createdAt',
    matrix_quadrant: 'quad', parent_id: 'parent', sort_order: 'order', repeat_type: 'repeat', repeat_days: 'repeatDays' };
export function todoNorm(t) {
    if (!t || typeof t !== 'object') return t;
    for (const k in TODO_OLD) if (k in t) { if (!(TODO_OLD[k] in t)) t[TODO_OLD[k]] = t[k]; delete t[k]; }
    if (Array.isArray(t.subtasks)) t.subtasks.forEach(todoNorm);
    return t;
}
export const todoRows = L => { L = Array.isArray(L) ? L : []; L.forEach(todoNorm); return L; };

/* ---------------- 같이 하기 타이머 (sess-bar.js · Status 와 같은 것) — 같이 하기 할 때만 불러옴 ---------------- */
export function withSessBar(fn) { if (window.SessBar) return fn(); const sc = document.createElement('script'); sc.src = 'category/minjung/status/sess-bar.js?v=8'; sc.onload = fn; document.head.appendChild(sc); }
