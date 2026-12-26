/* AI 카테고리: 사용량 · 비용 + BANG (캐릭터 · 모델 설정)
   - 사용량: data/ai/usage.json 요약 + data/ai/usage/날짜.json 기록 (letter.yml · insta.yml 이 AI 를 부를 때마다 한 줄씩 · usage.py)
     아직 파일이 없으면 .github/ai-usage-backfill.json (12월 초 Actions 실행 기록에서 되살린 것) 을 대신 보여 줌
   - 단가: data/ai/prices.json — 모델별 $/100만 토큰 · 사진 1장 · 환율 · 요금 안 나오는 키
   - Prompt (예전 BANG): 김민정 화면 코드를 그대로 불러서 BANG 창만 이 페이지 안에 (window.__mjOnly = 'bang') */
(function () {
var __kstAt = function (t) { var d = new Date(t == null ? Date.now() : t); return isNaN(d) ? '' : new Date(d.getTime() + 324e5).toISOString().slice(0, 23) + '+09:00'; };   // 저장 시각은 한국 시간 (세계 표준시 'Z' 쓰지 않음)
    const page = document.getElementById('ai-page');
    if (!page || !window.ghdb) return;
    const repo = window.ghdb.repo();
    const USAGE = 'data/ai/usage.json', PRICES = 'data/ai/prices.json', BACKFILL = '.github/ai-usage-backfill.json';
    const $u = document.getElementById('ai-usage'), $b = document.getElementById('ai-bang');

    /* ---------------- 탭 ---------------- */
    const TAB_KEY = 'ai_tab';
    let bangLoaded = false, curTab = 'usage';
    function setTab(t) {
        page.querySelectorAll('[data-ai-tab]').forEach(b => { const on = b.dataset.aiTab === t; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
        const pane = t === 'usage' ? 'usage' : 'bang';   // Prompt · Log · Setting 은 같은 BANG 화면에서 탭 묶음만 다르게
        page.querySelectorAll('[data-panel]').forEach(p => { p.hidden = p.dataset.panel !== pane; });
        if (pane === 'bang') { window.__bangGroupInit = t; if (window.__bangGroup) window.__bangGroup(t); }
        try { sessionStorage.setItem(TAB_KEY, t); } catch (e) {}
        curTab = t; if (typeof runFind === 'function') runFind();
        if (pane === 'bang' && !bangLoaded) {
            bangLoaded = true;
            window.__mjOnly = 'bang';
            window.__mjCat = 'ai';
            window.__mjEmbedClose = null;
            $b.innerHTML = '<div class="ai-empty">불러오는 중…</div>';
            $($b).load('category/minjung/index.html?v=207');
        }
    }
    page.addEventListener('click', e => { const b = e.target.closest('[data-ai-tab]'); if (b) setTab(b.dataset.aiTab); });
    let first = 'usage';
    try { first = sessionStorage.getItem(TAB_KEY) || 'usage'; } catch (e) {}
    if (sessionStorage.getItem('ai_open') === 'bang') { first = 'prompt'; sessionStorage.removeItem('ai_open'); }
    if (!['usage', 'prompt', 'log', 'setting'].includes(first)) first = first === 'bang' ? 'prompt' : 'usage';   // 예전 탭 이름

    /* ---------------- 값 다루기 ---------------- */
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const num = n => Math.round(n || 0).toLocaleString('ko-KR');
    const big = n => { n = n || 0; if (n >= 1e8) return (n / 1e8).toFixed(n >= 1e9 ? 0 : 1).replace(/\.0$/, '') + '억'; if (n >= 1e4) return (n / 1e4).toFixed(n >= 1e5 ? 0 : 1).replace(/\.0$/, '') + '만'; return num(n); };
    const usd = v => v == null ? '' : '$' + (v < 0.01 && v > 0 ? v.toFixed(4) : v < 10 ? v.toFixed(2) : v.toFixed(1));
    const krw = v => v == null ? '' : '₩' + num(v);
    const CAT = { chat: '대화', status: 'Status', proactive: '먼저 연락', letter: '편지', reply: '편지 답장', call: '전화', insta: '인스타 글', insta_img: '인스타 사진', etc: '정리 · 기타', emo: '이모티콘', tr: '번역', digest: '하루 결산', view: '시온의 민정', caveep: '케덕 에피소드', suggest: '기록 제안', '': '기타' };
    const catName = c => CAT[c || ''] || c;
    const shortModel = m => String(m || '?').replace(/^models\//, '');
    const when = at => { const d = new Date(at); if (isNaN(d)) return at || ''; const p = x => String(x).padStart(2, '0'); return `${p(d.getMonth() + 1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
    const monthName = k => { const [y, m] = k.split('-'); return `${y}년 ${+m}월`; };

    // 브라우저에서도 usage.py 의 merge 와 같은 모양으로 (백필 파일만 있을 때)
    function monthsOf(items) {
        const months = {};
        items.forEach(r => {
            const m = (months[(r.at || '').slice(0, 7)] = months[(r.at || '').slice(0, 7)] || {});
            const x = (m[r.model || '?'] = m[r.model || '?'] || { n: 0, fail: 0, in: 0, out: 0, think: 0, img: 0, unk: 0, keys: {} });
            if (r.ok) x.n++; else x.fail++;
            if (r.in == null && r.ok) x.unk++;
            ['in', 'out', 'think', 'img'].forEach(k => { x[k] += +r[k] || 0; });
            if (r.ok) {
                const kk = (x.keys[r.key || '?'] = x.keys[r.key || '?'] || { n: 0, in: 0, out: 0, think: 0, img: 0 });
                kk.n++; ['in', 'out', 'think', 'img'].forEach(k => { kk[k] += +r[k] || 0; });
            }
        });
        return months;
    }

    /* ---------------- 단가 ---------------- */
    // 기본값은 아는 모델만 (구글 공개 가격 · 바뀔 수 있음) — 모르는 모델은 '단가 모름', 아래에서 직접 적으면 됨
    const DEF_PRICES = {
        usd_krw: 1450,
        // Vertex 크레딧 (Google Cloud 결제 → 크레딧에서 본 값 · 고치기로 새로 적으면 돼요)
        credit: { total: 403070, left: 383376.56, at: '2026-12-10T04:10:00+09:00', key: '버텍스' },
        free_keys: [],
        models: {
            'gemini-2.5-pro': { in: 1.25, out: 10 },
            'gemini-2.5-flash': { in: 0.3, out: 2.5 },
            'gemini-2.5-flash-lite': { in: 0.1, out: 0.4 },
            'gemini-2.5-flash-image': { in: 0.3, img: 0.039 },
            'gemini-3-pro-preview': { in: 2, out: 12 },
            'gemini-3-pro-image-preview': { in: 2, img: 0.134 }
        }
    };
    let prices = JSON.parse(JSON.stringify(DEF_PRICES));
    const priceOf = m => (prices.models || {})[m] || null;
    const hasPrice = p => p && ['in', 'out', 'img'].some(k => p[k] !== '' && p[k] != null && !isNaN(+p[k]));
    // 한 모델 합계의 비용 (무료 키 몫은 빼고) — 단가가 없으면 null
    function costOf(model, x) {
        const p = priceOf(model);
        if (!hasPrice(p)) return null;
        const free = prices.free_keys || [];
        const keys = x.keys && Object.keys(x.keys).length ? x.keys : { '?': x };
        let c = 0;
        Object.keys(keys).forEach(k => {
            if (free.includes(k)) return;
            const v = keys[k];
            c += (+v.in || 0) * (+p.in || 0) / 1e6 + ((+v.out || 0) + (+v.think || 0)) * (+p.out || 0) / 1e6 + (+v.img || 0) * (+p.img || 0);
        });
        return c;
    }

    /* ---------------- 불러오기 ----------------
       v2 (usage.py): usage.json 은 요약(months · days · packs)만 · 기록은 data/ai/usage/날짜.json · 지난 달은 data/ai/usage/달.json
       처음엔 최근 두 달만 받고, 더 옛 달은 그 달을 누를 때 받음 (지난 날 파일은 안 바뀌니 기억해 둠) */
    const UDIR = 'data/ai/usage/', partCache = {}, loadedM = new Set();
    const kstDay = t => new Date(t + 324e5).toISOString().slice(0, 10);
    function pickMonths(u) {
        const ms = new Set(Object.keys(u.months || {}).concat(Object.keys(u.days || {}).map(d => d.slice(0, 7)), Object.keys(u.packs || {})));
        const top = [...ms].sort().reverse().slice(0, 2);
        if (ui.month !== 'all' && !top.includes(ui.month)) top.push(ui.month);
        return top;
    }
    async function readPart(k) {
        if (partCache[k]) return partCache[k];
        const v = await repo.readJSON(UDIR + k + '.json', []).catch(() => []);
        const rows = Array.isArray(v) ? v : [];
        if (k.length === 7 || k < kstDay(Date.now() - 864e5)) partCache[k] = rows;   // 그제 이전 · 달 묶음은 안 바뀜
        return rows;
    }
    async function itemsFor(u, months) {
        const keys = Object.keys(u.days || {}).filter(d => months.includes(d.slice(0, 7))).concat(Object.keys(u.packs || {}).filter(m => months.includes(m)));
        const parts = await Promise.all(keys.map(readPart));
        months.forEach(m => loadedM.add(m));
        const seen = new Set(), out = [];
        parts.forEach(rs => rs.forEach(r => { if (r && !seen.has(r.id)) { seen.add(r.id); out.push(r); } }));
        return out.sort((a, b) => (a.at || '') < (b.at || '') ? -1 : 1);
    }
    async function ensureMonth(m) {   // 옛 달을 누르면 그 달 기록 받기
        if (!usage || !usage.v2 || m === 'all' || loadedM.has(m)) return;
        const more = await itemsFor(usage.v2, [m]);
        const seen = new Set((usage.items || []).map(r => r.id));
        usage.items = (usage.items || []).concat(more.filter(r => !seen.has(r.id))).sort((a, b) => (a.at || '') < (b.at || '') ? -1 : 1);
    }
    let usage = null, fromBackfill = false, loadErr = '';
    const ui = { month: 'all', only: 'all', cat: null, shown: 40, editing: false };
    async function load() {
        loadErr = '';
        try {
            const [u, p] = await Promise.all([repo.readJSON(USAGE, null).catch(e => { loadErr = e.message || String(e); return null; }), repo.readJSON(PRICES, null).catch(() => null)]);
            if (p && typeof p === 'object') prices = Object.assign({}, DEF_PRICES, p, { models: Object.assign({}, DEF_PRICES.models, p.models || {}) });
            fromBackfill = false;
            if (u && u.v === 2) { usage = { months: u.months || {}, items: await itemsFor(u, pickMonths(u)), v2: u }; loadErr = ''; }
            else if (u && u.items) { usage = u; loadErr = ''; }
            else {
                const bf = await repo.readJSON(BACKFILL, null).catch(() => null);
                if (Array.isArray(bf)) { fromBackfill = true; loadErr = ''; usage = { items: bf.slice().sort((a, b) => (a.at || '') < (b.at || '') ? -1 : 1), months: monthsOf(bf) }; }
                else usage = { items: [], months: {} };
            }
        } catch (e) { loadErr = e.message || String(e); if (!usage) usage = { items: [], months: {} }; }
        draw();
    }

    /* ---------------- 그리기 ---------------- */
    function totals() {
        const months = usage.months || {};
        const keys = ui.month === 'all' ? Object.keys(months) : [ui.month];
        const per = {};
        keys.forEach(k => Object.entries(months[k] || {}).forEach(([m, x]) => {
            const t = (per[m] = per[m] || { n: 0, fail: 0, in: 0, out: 0, think: 0, img: 0, unk: 0, keys: {} });
            ['n', 'fail', 'in', 'out', 'think', 'img', 'unk'].forEach(f => { t[f] += +x[f] || 0; });
            Object.entries(x.keys || {}).forEach(([kn, v]) => {
                const kk = (t.keys[kn] = t.keys[kn] || { n: 0, in: 0, out: 0, think: 0, img: 0 });
                ['n', 'in', 'out', 'think', 'img'].forEach(f => { kk[f] += +v[f] || 0; });
            });
        }));
        return per;
    }

    function draw() {
        if (!usage) { $u.innerHTML = '<div class="ai-empty">불러오는 중…</div>'; return; }
        const months = Object.keys(usage.months || {}).sort().reverse();
        if (ui.month !== 'all' && !months.includes(ui.month)) ui.month = 'all';
        const per = totals();
        const models = Object.keys(per).sort((a, b) => (per[b].n + per[b].fail) - (per[a].n + per[a].fail));
        let calls = 0, fails = 0, imgs = 0, cost = 0, unknownCost = 0, unk = 0;
        models.forEach(m => {
            const x = per[m]; calls += x.n; fails += x.fail; imgs += x.img; unk += x.unk;
            const c = costOf(m, x);
            if (c == null) { if (x.n) unknownCost++; } else cost += c;
        });
        const rate = +prices.usd_krw || 0;

        const head = `
            <div class="ai-bar">
                <div class="ai-chips" role="group" aria-label="기간">
                    <button type="button" class="ai-chip${ui.month === 'all' ? ' on' : ''}" data-month="all">전체</button>
                    ${months.map(k => `<button type="button" class="ai-chip${ui.month === k ? ' on' : ''}" data-month="${k}">${monthName(k)}</button>`).join('')}
                </div>
                <button type="button" class="ai-link" data-act="claude" title="최근 3일 기능별 사용량 + 기록 보는 범위 설정을 글로 복사 (Claude 에게 붙여 넣고 조정 추천받기)">Claude 요약 복사</button>
                <button type="button" class="ai-link" data-act="reload">새로고침</button>
            </div>
            ${fromBackfill ? '<p class="ai-note">아직 새 사용량 기록이 없어서, 12월부터 Actions 실행 기록에서 되살린 기록만 보여요. 다음 AI 호출부터 토큰 수까지 쌓여요.</p>' : ''}
            ${loadErr ? `<p class="ai-note bad">불러오지 못했어요 · ${esc(loadErr)}</p>` : ''}`;

        const sum = creditView() + `
            <div class="ai-stats">
                <div class="ai-stat"><span class="k">호출</span><b>${num(calls)}</b><span class="s">${fails ? `실패 <em class="bad">${num(fails)}</em>` : '실패 0'}</span></div>
                <div class="ai-stat"><span class="k">사진</span><b>${num(imgs)}</b><span class="s">장 만듦</span></div>
                <div class="ai-stat"><span class="k">예상 비용</span><b>${usd(cost)}</b><span class="s">${rate ? krw(cost * rate) : '환율 없음'}</span></div>
            </div>
            ${unknownCost || unk ? `<p class="ai-note">${unknownCost ? `단가를 모르는 모델 ${unknownCost}개는 비용에서 빠졌어요 (아래 '단가'에서 적으면 더해져요). ` : ''}${unk ? `토큰 수를 모르는 호출 ${num(unk)}번 (기록 시작 전)은 비용을 셀 수 없어요.` : ''}</p>` : ''}`;

        const list = models.length ? `<div class="ai-models">${models.map(m => {
            const x = per[m], c = costOf(m, x), tok = x.in + x.out + x.think;
            const free = (prices.free_keys || []).filter(k => x.keys && x.keys[k]).length;
            return `<article class="ai-model">
                <div class="ai-model-top">
                    <h3>${esc(shortModel(m))}</h3>
                    <div class="ai-cost">${c == null ? '<span class="unk">단가 모름</span>' : `<b>${usd(c)}</b>${rate ? `<span>${krw(c * rate)}</span>` : ''}`}</div>
                </div>
                <dl class="ai-nums">
                    <div><dt>호출</dt><dd>${num(x.n)}${x.fail ? ` <em class="bad">· 실패 ${num(x.fail)}</em>` : ''}</dd></div>
                    ${x.img ? `<div><dt>사진</dt><dd>${num(x.img)}장</dd></div>` : ''}
                    <div><dt>입력</dt><dd>${tok || !x.unk ? big(x.in) : '—'}</dd></div>
                    <div><dt>출력</dt><dd>${tok || !x.unk ? big(x.out + x.think) : '—'}${x.think ? ` <span class="sub">(생각 ${big(x.think)})</span>` : ''}</dd></div>
                </dl>
                ${x.unk ? `<p class="ai-mini">토큰 모름 ${num(x.unk)}회 (기록 시작 전)</p>` : ''}
                ${x.keys && Object.keys(x.keys).length ? `<p class="ai-mini">${Object.entries(x.keys).sort((a, b) => b[1].n - a[1].n).map(([k, v]) => `${esc(k)} ${num(v.n)}${(prices.free_keys || []).includes(k) ? ' (무료)' : ''}`).join(' · ')}</p>` : ''}
            </article>`;
        }).join('')}</div>` : '<div class="ai-empty">아직 기록이 없어요.</div>';

        // 최근 기록
        let items = (usage.items || []).slice().reverse();
        if (ui.month !== 'all') items = items.filter(r => (r.at || '').startsWith(ui.month));
        const q = (ui.q || '').trim().toLowerCase();
        if (q) items = items.filter(r => [when(r.at), shortModel(r.model), catName(r.cat), r.cat, r.key, r.ok ? '성공' : '실패', r.err, r.ask, r.why, r.text].join(' ').toLowerCase().includes(q));
        const catN = {};   // 기능 태그 칩: 지금 보이는 기록에 있는 기능만 · 많은 순
        items.forEach(r => { const c = r.cat || ''; catN[c] = (catN[c] || 0) + 1; });
        if (ui.cat != null && !catN[ui.cat]) ui.cat = null;
        if (ui.cat != null) items = items.filter(r => (r.cat || '') === ui.cat);
        const failN = items.filter(r => !r.ok).length;
        if (ui.only === 'fail') items = items.filter(r => !r.ok);
        const rows = items.slice(0, ui.shown).map(r => {
            const t = r.in == null ? (r.ok ? '<span class="sub">토큰 모름</span>' : '') :
                `입력 ${num(r.in)} · 출력 ${num((r.out || 0) + (r.think || 0))}${r.think ? ` <span class="sub">(생각 ${num(r.think)})</span>` : ''}`;
            return `<li class="ai-row${r.ok ? '' : ' fail'}" data-rid="${esc(r.id)}" tabindex="0">
                <div class="ai-row-a"><time>${esc(when(r.at))}</time><b>${esc(shortModel(r.model))}</b><span class="tag">${esc(catName(r.cat))}</span>${r.key ? `<span class="sub">${esc(r.key)}</span>` : ''}</div>
                <div class="ai-row-b">${r.ok ? t + (r.img ? ` · 사진 ${num(r.img)}장` : '') + (r.ms ? ` <span class="sub">· ${(r.ms / 1000).toFixed(1)}초</span>` : '') : `실패 · ${esc(r.err || '이유 모름')}`}</div>
            </li>`;
        }).join('');
        const log = `
            <div class="ai-sec-head"><h2>최근 기록</h2>
                <div class="ai-chips sm">
                    <button type="button" class="ai-chip${ui.only === 'all' ? ' on' : ''}" data-only="all">전체</button>
                    <button type="button" class="ai-chip${ui.only === 'fail' ? ' on' : ''}" data-only="fail">실패 ${num(failN)}</button>
                </div></div>
            ${Object.keys(catN).length > 1 ? `<div class="ai-chips ai-cats">${Object.entries(catN).sort((a, b) => b[1] - a[1]).map(([c, n]) => `<button type="button" class="ai-chip${ui.cat === c ? ' on' : ''}" data-cat="${esc(c || '-')}">${esc(catName(c))} <span class="n">${num(n)}</span></button>`).join('')}</div>` : ''}
            ${rows ? `<ul class="ai-log">${rows}</ul>` : '<div class="ai-empty">기록이 없어요.</div>'}
            ${items.length > ui.shown ? `<button type="button" class="ai-more" data-act="more">더 보기 (${num(items.length - ui.shown)})</button>` : ''}
            ${rows ? '<p class="ai-mini">기록을 누르면 (꾹 눌러도) 그 호출로 쓴 글 · 사진이 보여요.</p>' : ''}
            ${usage.v2 ? (ui.month === 'all' && Object.keys(usage.months || {}).length > 2 ? '<p class="ai-mini">여기엔 최근 두 달만 하나하나 보여요. 위에서 달을 누르면 그 달 기록이 나와요.</p>' : '') : (usage.items || []).length >= 3000 ? '<p class="ai-mini">최근 3,000번만 하나하나 남겨요. 위 합계는 처음부터 전부예요.</p>' : ''}`;

        if (q) { $u.innerHTML = head + `<p class="ai-note">'${esc(ui.q.trim())}' 기록 ${num(items.length)}개 · 모델 · 기능 · 키 · 실패 이유 · 쓴 글에서 찾았어요</p>` + log; return; }
        $u.innerHTML = head + sum + `<div class="ai-sec-head"><h2>모델별</h2></div>` + list + log + priceView(Object.keys(usage.months || {}).length ? allModels() : models);
    }
    /* ---------------- 검색 ---------------- */
    // 사용량: 최근 기록을 모델 · 기능 · 키 · 실패 이유 · 쓴 글로 거르기 / Prompt: BANG 탭 전부에서 칸 이름 · 내용 찾기 → 누르면 그 칸으로
    const $fb = document.getElementById('ai-find-btn'), $f = document.getElementById('ai-find'), $q = document.getElementById('ai-q'), $fr = document.getElementById('ai-find-res');
    const hl = (t, q) => { const i = t.toLowerCase().indexOf(q.toLowerCase()); return i < 0 ? esc(t) : esc(t.slice(0, i)) + '<mark>' + esc(t.slice(i, i + q.length)) + '</mark>' + esc(t.slice(i + q.length)); };
    let found = [], findT = 0;
    function runFind() {
        if (!$f) return;
        const q = $f.hidden ? '' : $q.value.trim();
        $q.placeholder = curTab !== 'usage' ? '칸 이름 · 내용 찾기' : '기록 찾기 (모델 · 기능 · 키 · 실패 이유 · 글)';
        if (curTab === 'usage') { $fr.hidden = true; if ((ui.q || '') !== q) { ui.q = q; ui.shown = 40; if (usage) draw(); } return; }
        if (ui.q) { ui.q = ''; if (usage) draw(); }
        if (!q) { $fr.hidden = true; $fr.innerHTML = ''; return; }
        const r = window.__bangFind ? window.__bangFind(q) : null;
        found = r || [];
        $fr.hidden = false;
        $fr.innerHTML = r == null ? '<p class="ai-find-none">불러오는 중이에요…</p>' : !found.length ? '<p class="ai-find-none">찾는 게 없어요.</p>'
            : `<p class="ai-find-n">${num(found.length)}개</p><ul>${found.slice(0, 60).map((x, i) => `<li><button type="button" data-fi="${i}"><span class="t">${esc(x.tab)}</span><span class="b"><b>${x.label ? hl(x.label, q) : '안내'}</b>${x.snip ? `<span class="s">${hl(x.snip, q)}</span>` : ''}</span></button></li>`).join('')}</ul>`;
    }
    function openFind(on) {
        $f.hidden = !on; $fb.setAttribute('aria-expanded', on); $fb.classList.toggle('on', on);
        if (on) { $q.focus(); $q.select(); } else { $q.value = ''; }
        runFind();
    }
    if ($fb) {
        $fb.addEventListener('click', () => openFind($f.hidden));
        document.getElementById('ai-find-x').addEventListener('click', () => openFind(false));
        $q.addEventListener('input', () => { clearTimeout(findT); findT = setTimeout(runFind, 140); });
        $q.addEventListener('keydown', e => { if (e.key === 'Escape') openFind(false); else if (e.key === 'Enter') { e.preventDefault(); const b = $fr.querySelector('[data-fi]'); if (b && !$fr.hidden) b.click(); else $q.blur(); } });
        $fr.addEventListener('click', e => {
            const b = e.target.closest('[data-fi]'); if (!b) return;
            const r = found[+b.dataset.fi]; if (!r || !window.__bangGo) return;
            const g = window.__bangGroupOf && window.__bangGroupOf(r.tab); if (g && g !== curTab) setTab(g);   // 그 칸이 있는 탭으로
            $fr.hidden = true; $q.blur();
            window.__bangGo(r, $q.value.trim());
        });
        $q.addEventListener('focus', () => { if (curTab !== 'usage' && $q.value.trim()) runFind(); });
    }

    /* ---------------- 크레딧 (Vertex) ---------------- */
    // 쓴 돈 ÷ 그때까지 Vertex 호출 수 = 한 번에 대략 얼마 → 적은 뒤 호출 수만큼 빼서 지금쯤 남은 것 · 최근 7일 속도로 며칠 남았는지
    function creditView() {
        const c = prices.credit || {};
        if (ui.creditEdit) return `<section class="ai-credit edit">
            <div class="ai-credit-h"><h2>크레딧</h2></div>
            <div class="ai-credit-form">
                <label>원래 값 <input inputmode="decimal" data-cr="total" value="${esc(c.total || '')}" placeholder="403070"> 원</label>
                <label>잔액 <input inputmode="decimal" data-cr="left" value="${esc(c.left || '')}" placeholder="383376.56"> 원</label>
                <label>쓰는 키 <input data-cr="key" value="${esc(c.key || '버텍스')}"></label>
            </div>
            <p class="ai-mini">Google Cloud → 결제 → 크레딧에 보이는 '원래 값' · '잔액'. 저장한 때를 기준으로 그 뒤 호출만큼 줄여서 보여요.</p>
            <div class="ai-btns"><button type="button" class="ai-btn ghost" data-act="cr-cancel">취소</button><button type="button" class="ai-btn" data-act="cr-save">저장</button></div>
        </section>`;
        const total = +c.total || 0, left = +c.left || 0;
        if (!total) return `<section class="ai-credit"><div class="ai-credit-h"><h2>크레딧</h2><button type="button" class="ai-link" data-act="cr-edit">적기</button></div><p class="ai-mini">Vertex 크레딧 잔액을 적으면 얼마나 남았는지 보여요.</p></section>`;
        const key = c.key || '버텍스', at = Date.parse(c.at) || Date.now();
        const vx = (usage.items || []).filter(r => r.ok && r.key === key);
        const before = vx.filter(r => Date.parse(r.at) <= at).length, after = vx.filter(r => Date.parse(r.at) > at).length;
        const spent = Math.max(0, total - left), per = before ? spent / before : 0;
        const nowLeft = Math.max(0, left - after * per);
        const week = vx.filter(r => Date.parse(r.at) > Date.now() - 7 * 86400000);
        const days = Math.min(7, Math.max(1, (Date.now() - Math.min(...week.map(r => Date.parse(r.at)), Date.now())) / 86400000));
        const perDay = week.length && per ? week.length / days * per : 0;
        const pct = Math.min(100, Math.max(0, nowLeft / total * 100));
        const d = new Date(at), when2 = `${d.getMonth() + 1}.${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
        return `<section class="ai-credit">
            <div class="ai-credit-h"><h2>크레딧</h2><span class="sub">${esc(key)}</span><button type="button" class="ai-link" data-act="cr-edit">잔액 고치기</button></div>
            <div class="ai-credit-n"><b>${krw(nowLeft)}</b><span class="sub">/ ${krw(total)}${after ? ' · 지금쯤 (대략)' : ''}</span></div>
            <div class="ai-meter" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct.toFixed(0)}" aria-label="남은 크레딧"><i style="width:${pct.toFixed(1)}%"></i></div>
            <dl class="ai-nums ai-credit-d">
                <div><dt>쓴 돈</dt><dd>${krw(total - nowLeft)} <span class="sub">(${(100 - pct).toFixed(1)}%)</span></dd></div>
                <div><dt>한 번에 대략</dt><dd>${per ? krw(per) : '—'} <span class="sub">${before ? `(${num(before)}번 기준)` : ''}</span></dd></div>
                <div><dt>하루에 대략</dt><dd>${perDay ? krw(perDay) : '—'} <span class="sub">${week.length ? `(최근 ${num(week.length)}번)` : ''}</span></dd></div>
                <div><dt>이 속도면</dt><dd>${perDay ? `약 ${num(nowLeft / perDay)}일` : '—'}</dd></div>
            </dl>
            <p class="ai-mini">잔액 ${krw(left)} 은 ${esc(when2)} 에 적은 값${after ? ` · 그 뒤 ${esc(key)} 호출 ${num(after)}번만큼 뺐어요` : ''}. 사진 · 긴 답은 더 들어서 실제와 조금 달라요.</p>
        </section>`;
    }

    function allModels() {
        const s = new Set();
        Object.values(usage.months || {}).forEach(m => Object.keys(m).forEach(k => s.add(k)));
        Object.keys(prices.models || {}).forEach(k => s.add(k));
        return [...s].sort();
    }
    function allKeys() {
        const s = new Set();
        (usage.items || []).forEach(r => r.key && s.add(r.key));
        Object.values(usage.months || {}).forEach(m => Object.values(m).forEach(x => Object.keys(x.keys || {}).forEach(k => s.add(k))));
        return [...s].sort();
    }

    /* ---------------- 단가 고치기 ---------------- */
    function priceView(models) {
        const v = (m, k) => { const p = priceOf(m); return p && p[k] != null && p[k] !== '' ? p[k] : ''; };
        return `<details class="ai-price"${ui.editing ? ' open' : ''}>
            <summary><h2>단가</h2><span class="sub">모델별 가격 · 환율 · 무료 키</span></summary>
            <p class="ai-note">달러 기준 · 입력 / 출력은 100만 토큰당 (출력에 생각 토큰도 들어가요) · 사진은 1장당. 비워 두면 '단가 모름'.</p>
            <div class="ai-ptable">
                <div class="ai-prow h"><span>모델</span><span>입력</span><span>출력</span><span>사진</span></div>
                ${models.map(m => `<div class="ai-prow" data-pm="${esc(m)}"><span class="m">${esc(shortModel(m))}</span>
                    <input inputmode="decimal" data-pk="in" value="${esc(v(m, 'in'))}" placeholder="—" aria-label="${esc(m)} 입력 단가">
                    <input inputmode="decimal" data-pk="out" value="${esc(v(m, 'out'))}" placeholder="—" aria-label="${esc(m)} 출력 단가">
                    <input inputmode="decimal" data-pk="img" value="${esc(v(m, 'img'))}" placeholder="—" aria-label="${esc(m)} 사진 단가"></div>`).join('')}
            </div>
            <label class="ai-rate">환율 <input inputmode="decimal" data-rate value="${esc(prices.usd_krw || '')}"> 원 / $</label>
            <div class="ai-free"><span>요금 안 나오는 키</span>${allKeys().map(k => `<label class="ai-check"><input type="checkbox" data-free="${esc(k)}"${(prices.free_keys || []).includes(k) ? ' checked' : ''}><span>${esc(k)}</span></label>`).join('') || '<span class="sub">아직 없음</span>'}</div>
            <div class="ai-btns"><button type="button" class="ai-btn ghost" data-act="price-reset">처음 값</button><button type="button" class="ai-btn" data-act="price-save">저장</button></div>
        </details>`;
    }
    function readPriceForm() {
        const box = $u.querySelector('.ai-price');
        const out = { usd_krw: +(box.querySelector('[data-rate]').value || 0) || 0, free_keys: [], models: {}, credit: prices.credit };
        box.querySelectorAll('[data-free]').forEach(c => { if (c.checked) out.free_keys.push(c.dataset.free); });
        box.querySelectorAll('[data-pm]').forEach(row => {
            const p = {};
            row.querySelectorAll('[data-pk]').forEach(i => { const t = i.value.trim().replace(/[$,]/g, ''); if (t !== '' && !isNaN(+t)) p[i.dataset.pk] = +t; });
            if (Object.keys(p).length) out.models[row.dataset.pm] = p;
        });
        return out;
    }
    async function savePrices(next, btn, msg) {
        if (btn) { btn.disabled = true; btn.textContent = '저장 중…'; }
        try {
            await repo.commit(msg || 'AI: 단가', {}, { [PRICES]: { fallback: {}, mutate: () => next } });
            prices = Object.assign({}, DEF_PRICES, next, { models: Object.assign({}, next.models) });
            if (!msg) ui.editing = true;
            draw();
        } catch (e) {
            bangAsk.say('저장하지 못했어요. (자물쇠 아이콘으로 글쓰기를 켰는지 확인)\n' + (e.message || e));
            if (btn) { btn.disabled = false; btn.textContent = '저장'; }
        }
    }

    // Claude 요약 복사: 최근 3일 · 날짜 × 기능 × 실행 종류별 호출 수 · 평균 토큰 · 넣은 기록 글자 수 + 지금 설정 (기록 보는 범위 · 쿨다운 · 모델 · 생각)
    async function claudeCopy(btn) {
        const was = btn.textContent; btn.textContent = '만드는 중…';
        try {
            const kday = at => __kstAt(new Date(at).getTime()).slice(0, 10);
            const days = [...new Set(((usage && usage.items) || []).map(r => kday(r.at)))].filter(Boolean).sort().slice(-3);
            const avg = (xs, f) => { const v = xs.map(f).filter(x => x != null && !isNaN(x)); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : '-'; };
            const out = ['# white AI 사용량 요약 (최근 ' + days.length + '일 · 한국 시각)', '형식: 기능(실행) 호출 수 · 실패 · 평균 입력 / 출력(생각 포함) 토큰 · 평균 넣은 기록 글자 수(ctx) · 모델'];
            days.forEach(d => {
                const rows = usage.items.filter(r => kday(r.at) === d);
                const g = {};
                rows.forEach(r => { const k = catName(r.cat) + (r.mode ? ' (' + r.mode + ')' : ''); (g[k] = g[k] || []).push(r); });
                const tin = rows.reduce((a, r) => a + (+r.in || 0), 0), tout = rows.reduce((a, r) => a + (+r.out || 0) + (+r.think || 0), 0);
                out.push('', `## ${d} · 호출 ${rows.length} · 입력 ${num(tin)} · 출력 ${num(tout)}`);
                Object.entries(g).sort((a, b) => b[1].length - a[1].length).forEach(([k, xs]) => {
                    const ok = xs.filter(r => r.ok), fail = xs.length - ok.length;
                    out.push(`- ${k}: ${xs.length}회${fail ? ' · 실패 ' + fail : ''} · 입력 ${avg(ok, r => r.in)} / 출력 ${avg(ok, r => (+r.out || 0) + (+r.think || 0))}${ok.some(r => r.ctx) ? ' · ctx ' + avg(ok.filter(r => r.ctx), r => r.ctx) + '자' : ''} · 모델 ${[...new Set(ok.map(r => shortModel(r.model)))].join(', ') || '-'}`);
                });
            });
            const cfg = await repo.readJSON('minjung/sion.json', {}).catch(() => ({}));
            const ai = (cfg && cfg.ai) || {};
            const pick = Object.keys(ai).filter(k => /^(ctx_|talk_gap|think_|key_|slot_|miss_|dawn_chance|remind_min)/.test(k)).sort();
            out.push('', '## 지금 설정 (AI 설정에서 바꾼 값만 · 없으면 기본값)', pick.length ? pick.map(k => `${k}=${ai[k]}`).join(' · ') : '(기본값 그대로)');
            const m = (cfg && cfg.models) || {};
            const by = Object.keys(m).filter(k => k.startsWith('by_') && (m[k] || []).length).map(k => `${k.slice(3)}=${m[k][0]}`);
            if (by.length) out.push('모델: ' + by.join(' · '));
            const text = out.join('\n');
            try { await navigator.clipboard.writeText(text); btn.textContent = '복사했어요'; }
            catch (e) { bangAsk.get('복사해서 Claude 에게 붙여 넣어요', text, { area: 8 }); setTimeout(() => { const x = document.querySelector('.cv-ask textarea'); if (x) x.select(); }, 90); btn.textContent = was; }
        } catch (e) { bangAsk.say('요약을 만들지 못했어요.\n' + (e.message || e)); btn.textContent = was; }
        setTimeout(() => { btn.textContent = was; }, 2200);
    }

    $u.addEventListener('click', e => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.month) { ui.month = b.dataset.month; ui.shown = 40; draw(); ensureMonth(ui.month).then(draw, e => console.warn('[ai] usage', e)); return; }
        if (b.dataset.only) { ui.only = b.dataset.only; ui.shown = 40; draw(); return; }
        if (b.dataset.cat) { const c = b.dataset.cat === '-' ? '' : b.dataset.cat; ui.cat = ui.cat === c ? null : c; ui.shown = 40; draw(); return; }   // 기능 태그: 다시 누르면 풀림
        const act = b.dataset.act;
        if (act === 'claude') { claudeCopy(b); return; }
        if (act === 'more') { ui.shown += 60; draw(); }
        else if (act === 'cr-edit') { ui.creditEdit = true; draw(); const i = $u.querySelector('[data-cr=left]'); if (i) i.focus(); }
        else if (act === 'cr-cancel') { ui.creditEdit = false; draw(); }
        else if (act === 'cr-save') {
            const f = k => ($u.querySelector(`[data-cr=${k}]`).value || '').trim().replace(/[₩,\s원]/g, '');
            const credit = { total: +f('total') || 0, left: +f('left') || 0, at: __kstAt(), key: ($u.querySelector('[data-cr=key]').value || '').trim() || '버텍스' };
            ui.creditEdit = false;
            savePrices(Object.assign({}, prices, { credit }), b, 'AI: 크레딧 잔액');
        }
        else if (act === 'reload') { b.textContent = '불러오는 중…'; load(); }
        else if (act === 'price-save') savePrices(readPriceForm(), b);
        else if (act === 'price-reset') { bangAsk.yes('단가를 처음 값으로 되돌릴까요?', { ok: '되돌리기' }).then(y => { if (y) savePrices(Object.assign(JSON.parse(JSON.stringify(DEF_PRICES)), { credit: prices.credit }), b); }); }
    });
    $u.addEventListener('toggle', e => { if (e.target.matches('.ai-price')) ui.editing = e.target.open; }, true);

    /* ---------------- 꾹 누르면: 이 호출로 쓴 글 · 사진 ---------------- */
    // 새 기록은 text(쓴 글 앞부분) · ref(만든 사진) 를 들고 있고, 그 전 기록은 시간 · 모델이 맞는 메시지 · 인스타를 찾아서 보여 줌
    let srcP = null;
    function sources() {
        if (!srcP) srcP = Promise.all([repo.readJSON('minjung/letters.json', {}).catch(() => ({})), repo.readJSON('minjung/insta.json', {}).catch(() => ({}))]).then(([L, I]) => {
            const t = x => +new Date(x.at);
            const msgs = [];
            (L.chat || []).forEach(x => { if (x && x.from === 'ai' && x.at) msgs.push({ t: t(x), at: x.at, model: x.model, text: x.text, where: '메시지' }); });
            ((L.status || {}).talk || []).forEach(x => { if (x && x.from === 'ai' && x.at) msgs.push({ t: t(x), at: x.at, model: x.model, text: x.text, where: 'Status 대화' }); });
            const ig = [];
            ((I && I.posts) || []).forEach(p => {
                if (p.by === 'sion' && p.at) ig.push({ t: t(p), at: p.at, text: p.text, img: p.img, pic: p.pic, where: '인스타 게시물' });
                const who = b => b === 'sion' ? '시온' : b === 'minjung' ? '민정' : (b || '누군가');
                (p.comments || []).forEach(c => { if (c.by === 'sion' && c.at) {   // 누구한테 단 댓글인지: 답한 댓글(to) → 없으면 그 게시물 글
                    const to = c.to && (p.comments || []).find(x => x.id === c.to);
                    const re = to ? who(to.by) + ' 댓글: ' + (to.text || '') : who(p.by) + ' 게시물' + (p.text ? ': ' + p.text : '');
                    ig.push({ t: t(c), at: c.at, text: c.text, re: re.length > 140 ? re.slice(0, 140) + '…' : re, where: '인스타 댓글' + (p.by === 'sion' ? '' : ' (민정 글)') }); } });
            });
            return { msgs, ig };
        });
        return srcP;
    }
    function matchOut(r, src) {
        const t = +new Date(r.at);
        const insta = /^insta/.test(r.cat || '') || r.wf === 'insta';
        let pool = insta ? src.ig : src.msgs;
        if (r.cat === 'insta_img') pool = pool.filter(x => x.img || x.pic);
        pool = pool.filter(x => (!x.model || !r.model || x.model === r.model) && x.t - t <= 3 * 60000 && t - x.t <= 10 * 60000);
        if (!pool.length) return [];
        const best = pool.reduce((a, b) => Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a);
        return pool.filter(x => x.where === best.where && Math.abs(x.t - best.t) < 3000).sort((a, b) => a.t - b.t);
    }
    function imgHtml(path, cls) {
        const id = 'aim' + Math.random().toString(36).slice(2, 8);
        const set = u => { const el = document.getElementById(id); if (el) { el.src = u; el.classList.add('on'); } };
        setTimeout(() => {
            if (/^https?:/.test(path)) return set(path);
            if (window.vault && window.vault.pageUrl && window.vault.unlocked()) window.vault.pageUrl(path).then(set, () => set(repo.url(path)));
            else set(repo.url(path));
        });
        return `<img id="${id}" class="${cls || 'ai-pimg'}" alt="">`;
    }
    function callCost(r) {
        const p = priceOf(r.model);
        if (!hasPrice(p) || r.in == null || (prices.free_keys || []).includes(r.key)) return null;
        return (r.in || 0) * (+p.in || 0) / 1e6 + ((r.out || 0) + (r.think || 0)) * (+p.out || 0) / 1e6 + (r.img || 0) * (+p.img || 0);
    }
    function textOf(raw) {   // JSON 으로 답한 것(Status 등)은 말한 부분만
        try { const j = JSON.parse(raw); const pick = v => typeof v === 'string' ? v : Array.isArray(v) ? v.map(pick).filter(Boolean).join('\n') : v && typeof v === 'object' ? (v.say || v.text || v.reply || v.line || '') : ''; return pick(j.say || j.text || j.reply || j.chat || j.lines || j) || raw; } catch (e) { return raw; }
    }
    let pop = null;
    function closePop() { if (!pop) return; const el = pop; pop = null; el.classList.add('out'); setTimeout(() => el.remove(), 160); document.removeEventListener('keydown', popKey, true); }
    function popKey(e) { if (e.key === 'Escape') { e.preventDefault(); closePop(); } }
    async function openPop(r) {
        closePop();
        const c = r.ok ? callCost(r) : null, rate = +prices.usd_krw || 0;
        const el = document.createElement('div');
        el.className = 'ai-pop-bg';
        el.innerHTML = `<div class="ai-pop" role="dialog" aria-label="이 호출 자세히">
            <button type="button" class="ai-pop-x" aria-label="닫기"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
            <div class="ai-pop-meta"><time>${esc(when(r.at))}</time><span class="tag">${esc(catName(r.cat))}</span>${r.key ? `<span class="sub">${esc(r.key)}</span>` : ''}</div>
            <h3 class="${r.ok ? '' : 'bad'}">${esc(shortModel(r.model))}</h3>
            ${(n => n.trim() ? `<dl class="ai-pop-nums">${n}</dl>` : '')(`
                ${r.in != null ? `<div><dt>입력</dt><dd>${num(r.in)}</dd></div><div><dt>출력</dt><dd>${num((r.out || 0) + (r.think || 0))}${r.think ? ` <span class="sub">(생각 ${num(r.think)})</span>` : ''}</dd></div>` : (r.ok ? '<div><dt>토큰</dt><dd class="sub">모름 (기록 시작 전)</dd></div>' : '')}
                ${r.img ? `<div><dt>사진</dt><dd>${num(r.img)}장</dd></div>` : ''}
                ${r.ok ? `<div><dt>비용</dt><dd>${c == null ? '<span class="sub">' + (priceOf(r.model) && hasPrice(priceOf(r.model)) ? (prices.free_keys || []).includes(r.key) ? '무료 키' : '토큰 모름' : '단가 모름') + '</span>' : usd(c) + (rate ? ` <span class="sub">${krw(c * rate)}</span>` : '')}</dd></div>` : ''}
                ${r.ms ? `<div><dt>걸린 시간</dt><dd>${(r.ms / 1000).toFixed(1)}초</dd></div>` : ''}`)}
            <div class="ai-pop-out">${r.ok ? '<div class="ai-empty sm">찾는 중…</div>' : `<p class="ai-pop-err">실패 · ${esc(r.err || '이유 모름')}</p>${r.why ? `<p class="ai-pop-why">${esc(r.why)}</p>` : ''}<div class="ai-pop-ask"><span class="sub">하려던 일</span><p>${esc(r.ask || [r.wf, r.mode].filter(Boolean).join(' · ') || '기록 없음 (예전 기록)')}</p></div>`}</div>
        </div>`;
        page.appendChild(el);
        pop = el;
        el.addEventListener('click', e => { if (e.target === el || e.target.closest('.ai-pop-x')) closePop(); });
        document.addEventListener('keydown', popKey, true);
        el.querySelector('.ai-pop-x').focus({ preventScroll: true });
        if (!r.ok) return;
        const box = el.querySelector('.ai-pop-out');
        let found = [];
        try { found = matchOut(r, await sources()); } catch (e) {}
        if (pop !== el) return;
        const img = r.ref || (found.find(x => x.img) || {}).img;
        const where = found.length ? found[0].where : '';
        const lines = found.length ? found.map(x => x.text).filter(Boolean) : (r.text ? [textOf(r.text)] : []);
        const pic = (found.find(x => x.pic) || {}).pic || (r.cat === 'insta_img' && r.text ? r.text : '');
        box.innerHTML = (where ? `<div class="ai-pop-where">${esc(where)}${found.length ? ' · ' + esc(when(found[0].at)) : ''}</div>` : '')
            + (found.length && found[0].re ? `<p class="ai-mini" style="margin:2px 0 6px">↳ ${esc(found[0].re)}</p>` : '')
            + (img ? imgHtml(img) : '')
            + (pic && r.cat === 'insta_img' ? `<p class="ai-pop-pic">${esc(pic)}</p>` : '')
            + (r.cat !== 'insta_img' && lines.length ? `<div class="ai-pop-chat">${lines.map(t => `<p class="ai-bub">${esc(t).replace(/\n/g, '<br>')}</p>`).join('')}</div>` : '')
            + (!img && !lines.length ? '<p class="ai-mini">이 호출로 쓴 글을 찾지 못했어요. (정리 · 기억 같은 안 보이는 일에 썼거나, 그 글이 지워졌어요)</p>' : '')
            + (!found.length && r.text && r.cat !== 'insta_img' ? '<p class="ai-mini">AI 가 답한 그대로예요 (화면에 보낼 때 나뉘거나 다듬어졌을 수 있어요).</p>' : '');
    }
    // 꾹 누르기 (휴대폰) · 누르기 (PC · 휴대폰 둘 다 됨)
    (function () {
        let tm = null, sx = 0, sy = 0, fired = false;
        const rowOf = e => e.target.closest('.ai-row[data-rid]');
        const open = li => { const r = (usage.items || []).find(x => x.id === li.dataset.rid); if (r) openPop(r); };
        $u.addEventListener('pointerdown', e => {
            const li = rowOf(e); if (!li) return;
            sx = e.clientX; sy = e.clientY; fired = false; li.classList.add('press');
            clearTimeout(tm); tm = setTimeout(() => { tm = null; fired = true; li.classList.remove('press'); if (navigator.vibrate) try { navigator.vibrate(12); } catch (er) {} open(li); }, 450);
        });
        const stop = () => { clearTimeout(tm); tm = null; $u.querySelectorAll('.ai-row.press').forEach(x => x.classList.remove('press')); };
        $u.addEventListener('pointermove', e => { if (tm && Math.hypot(e.clientX - sx, e.clientY - sy) > 10) stop(); });
        $u.addEventListener('pointerup', stop); $u.addEventListener('pointercancel', stop);
        $u.addEventListener('contextmenu', e => { if (rowOf(e)) e.preventDefault(); });
        $u.addEventListener('click', e => { const li = rowOf(e); if (!li) return; if (fired) { fired = false; return; } open(li); });
        $u.addEventListener('keydown', e => { const li = rowOf(e); if (li && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); open(li); } });
    })();

    setTab(first);
    draw();
    load();
    // 다른 곳(Actions)에서 새 기록이 쌓이면 다시 (이 페이지가 열려 있을 때만)
    if (window.ghdb.live) window.ghdb.live.on([USAGE, PRICES], () => { if (!$u.contains(document.activeElement) || document.activeElement.tagName === 'BUTTON') load(); }, $u);
})();
