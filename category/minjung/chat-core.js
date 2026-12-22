/* ==========================================================================
   채팅 공통 함수 (메시지 #message = minjung.js sn-* · 대화 #talk = status/status.js st-talk-*)
   → 두 화면이 이 파일 하나를 씀: 여기 고치면 둘 다 똑같이 바뀜 (모양은 chat-ui.css 의 ch-*)
   window.ChatCore
     시간      parts(at) · hm(at) 오후 3:20 · day(at) 2026년 12월 6일 일요일 · when(at) 12월 6일 오후 3:20
     검색      dateQ(q) · find(list, { q, fav, who }) · mark(text, q)
     공감      REACT_DEF · mine(r) · setReact(x, e) · emoImg(e) · firstEmo(t) · pill(r, 시온 이름)
     말        noOoc(t) · quoteOf(r) · lastMine(list) · editCmd(text) · moveAt(list, i) · cardSys(이름, card, take) · voteSys(이름, card, i) · dupes(list)
     화면      morph(el, html) · kbHold(scope) · kbBack(t) · copy(t) · stagger(S, list, o) · goAsk(row, o) · goClear(root) · flash(el)
     메뉴      menu({ anchor, items, react, font, right }) — 말풍선 메뉴(공감 줄 + 답장 · 복사 · 수정 · 선택 · 삭제)와 ☰ 메뉴 같은 모양
               bubbleItems(r, o) · headItems(o) · ICON
   ========================================================================== */
(function () {
    if (window.ChatCore) return;
    const D = document;
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const pad = n => String(n).padStart(2, '0');
    const KDOW = ['일', '월', '화', '수', '목', '금', '토'];

    /* ---------------- 시간: 메시지는 '…+09:00'(기록한 그 시각 그대로) · 대화는 '…Z'(이 기기 시각으로) ---------------- */
    function parts(at) {
        const s = String(at || '');
        if (/Z$/.test(s)) { const d = new Date(s); if (isNaN(d)) return null; return [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()]; }
        const n = (s.match(/\d+/g) || []).map(Number); return n.length >= 5 ? n.slice(0, 5) : null;
    }
    const hm = at => { const p = parts(at); if (!p) return ''; const h = p[3]; return `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${pad(p[4])}`; };
    const day = at => { const p = parts(at); return p ? `${p[0]}년 ${p[1]}월 ${p[2]}일 ${KDOW[new Date(p[0], p[1] - 1, p[2]).getDay()]}요일` : ''; };
    const dayKey = at => { const p = parts(at); return p ? p[0] * 10000 + p[1] * 100 + p[2] : 0; };
    const minKey = at => { const p = parts(at); return p ? p.join('-') : ''; };
    const when = at => { const p = parts(at); return p ? `${p[1]}월 ${p[2]}일 ${hm(at)}` : ''; };

    /* ---------------- 검색 ---------------- */
    const OOC_RE = /\*\s*OOC\s*[:：][\s\S]*?\*/gi;
    const noOoc = t => String(t || '').replace(OOC_RE, ' ').replace(/[ \t]{2,}/g, ' ').trim();
    // 날짜로 찾기: '12/6' · '12.6' · '12월 6일' · '2026-12-06' · '2026년 12월' · '12월' → 그날(그달) 말 전부
    function dateQ(q) {
        let m = /^(?:(\d{4})\s*[-./년]\s*)?(\d{1,2})\s*[-./월]\s*(\d{1,2})\s*일?$/.exec(q), y, mo, d;
        if (m) { y = +m[1] || 0; mo = +m[2]; d = +m[3]; }
        else if ((m = /^(?:(\d{4})\s*[-./년]\s*)?(\d{1,2})\s*월$/.exec(q)) || (m = /^(\d{4})\s*[-./]\s*(\d{1,2})$/.exec(q))) { y = +m[1] || 0; mo = +m[2]; d = 0; }
        else return null;
        if (mo < 1 || mo > 12 || d > 31) return null;
        return at => { const p = parts(at); return !!p && (!y || p[0] === y) && p[1] === mo && (!d || p[2] === d); };
    }
    // 찾기: q(글자 · 날짜) · fav(하트만) · who(찾기 물방울 fav · si · me)
    function find(list, o) {   // o.txt(r) = 검색할 글 (없으면 r.text) — 비번 쪽지는 계정 @아이디도
        const q = String(o.q || '').trim().toLowerCase(), dq = q && dateQ(q), who = o.who, tx = o.txt || (r => r.text);
        return (list || []).filter(r => (!o.fav || r.fav) && (!q || (dq ? dq(r.at) : noOoc(tx(r)).toLowerCase().includes(q)))
            && (!who || (who === 'fav' ? r.fav : who === 'me' ? r.from === 'me' : r.from !== 'me')));
    }
    const mark = (s, q) => { const t = esc(s); q = String(q || '').trim(); if (!q || dateQ(q.toLowerCase())) return t; const qq = esc(q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); return t.replace(new RegExp(qq, 'gi'), x => `<mark>${x}</mark>`); };

    /* ---------------- 공감(반응): 민정 = fav(❤️) 또는 rm · 시온 = rs ---------------- */
    const REACT_DEF = ['❤️', '👍', '😆', '😮', '😢', '🥺'];
    const mine = r => (r && (r.rm || (r.fav ? '❤️' : ''))) || '';
    function setReact(x, e) {   // 같은 걸 다시 누르면 빼기
        const cur = mine(x);
        delete x.rm; delete x.fav;
        if (!e || e === cur) return;
        if (e === '❤️') x.fav = true; else x.rm = e;
    }
    // 이모티콘은 어느 기기에서든 아이폰(애플) 그림으로 · 못 불러오면 그 기기 글자 이모티콘
    const EMO_CDN = 'https://cdn.jsdelivr.net/npm/emoji-datasource-apple@15.1.2/img/apple/64/';
    const emoCode = (e, fe) => [...e].map(c => c.codePointAt(0).toString(16)).filter(h => fe || h !== 'fe0f').join('-');
    const emoImg = e => `<img class="emo" src="${EMO_CDN + emoCode(e, true)}.png" data-n="${EMO_CDN + emoCode(e, false)}.png" alt="${esc(e)}" draggable="false" onerror="var n=this.dataset.n;if(n&&n!==this.src){this.dataset.n='';this.src=n}else this.replaceWith(this.alt)">`;
    // 내 폰 이모티콘(키보드)으로 고른 것: 첫 글자 하나 (합친 이모티콘도 한 글자로)
    const firstEmo = t => { t = String(t || '').trim(); if (!t) return ''; try { return [...new Intl.Segmenter('ko', { granularity: 'grapheme' }).segment(t)][0].segment; } catch (e) { return [...t][0]; } };
    // 카톡처럼: 말풍선 밑 회색 알약 [이모티콘 숫자] (메시지 .mj-re · 대화 .st-re 둘 다 ch-re)
    function pill(r, sname) {
        const m = mine(r), s = r.rs || '';
        if (!m && !s) return '';
        const who = [m && '나 ' + m, s && (sname || '시온') + ' ' + s].filter(Boolean).join(' · ');
        const list = [...new Set([s, m].filter(Boolean))];
        return `<i class="ch-re mj-re st-re" title="${esc(who)}" aria-label="${esc(who)}">${list.map(emoImg).join('')}<small>${(m ? 1 : 0) + (s ? 1 : 0)}</small></i>`;
    }

    /* ---------------- 말 ---------------- */
    const quoteOf = r => ({ id: r.id, from: r.from === 'me' ? 'me' : 'ai', t: r.stk ? '이모티콘' : r.vid ? '동영상' : r.file ? '파일 ' + (r.name || '') : r.imgs && r.imgs.length > 1 ? `사진 ${r.imgs.length}장` : r.img && !r.text ? '사진' : noOoc(r.text || '').replace(/\s+/g, ' ').slice(0, 60) || '사진' });
    // /수정 · /삭제 가 고칠 내 마지막 말 (글만 · 행동 · 카드 · 사진 · 안내 줄은 빼고)
    const lastMine = list => (list || []).filter(r => r.from === 'me' && !r.kind && !r.src && !r.del && !r.card && !r.img && !r.vid && !r.file && !r.sys).pop() || null;
    // '/수정 새 글' · '/수정' · '/삭제' → { k, t } (아니면 null)
    const editCmd = text => { const m = /^\s*\/(수정|삭제)(?:\s+([\s\S]*))?$/.exec(text || ''); return m ? { k: m[1], t: (m[2] || '').trim() } : null; };
    // list[i] 를 그 시간 자리로 옮김 (시간을 고쳤을 때)
    function moveAt(list, i) {
        if (i < 0 || i >= list.length) return;
        const [x] = list.splice(i, 1), t = Date.parse(x.at);
        let j = list.findIndex(y => Date.parse(y.at) > t); if (j < 0) j = list.length;
        list.splice(j, 0, x);
    }
    const josa = w => { const c = String(w).trim().slice(-1).charCodeAt(0); return c >= 0xAC00 && c <= 0xD7A3 ? ((c - 0xAC00) % 28 ? '을' : '를') : '을(를)'; };
    // 송금 · 선물 받기/거절 → 내 쪽 안내 한 줄 (카톡처럼 존댓말)
    const cardSys = (name, c, take) => { const what = (c.k === 'money' ? '송금 ' : '선물 ') + c.t; return `(${name} 님이 보낸 ${what}${josa(what)} ${take === 'ok' ? '받았습니다' : '거절했습니다'}.)`; };
    const cardWhat = c => (c.k === 'money' ? '송금 ' : '선물 ') + c.t;
    const voteSys = (name, c, i) => `(${name} 님의 투표 '${c.t}'에서 '${(c.o || [])[i] || ''}'을(를) 골랐습니다.)`;
    // 같은 말이 연달아 두 번 (튕겨서 다시 보낸 것 · 10분 안) → 뒤엣것 id
    function dupes(list) {
        const out = new Set(); let prev = null;
        (list || []).forEach(r => {
            const same = prev && r && prev.from === 'me' && r.from === 'me' && !r.kind && !prev.kind && !r.src && !prev.src && r.text && r.text === prev.text && (r.img || '') === (prev.img || '') && Math.abs(Date.parse(r.at) - Date.parse(prev.at)) < 600000;
            if (same) out.add(r.id); else prev = r;
        });
        return out;
    }

    /* ---------------- 화면 ---------------- */
    // 안 바뀐 말풍선은 그대로 두고 바뀐 부분만 (그림 다시 안 불러와서 깜빡이지 않게)
    function morph(el, html) {
        const tp = el.ownerDocument.createElement('template'); tp.innerHTML = html;
        const nu = [...tp.content.childNodes], nh = nu.map(n => n.nodeType === 1 ? n.outerHTML : '#' + n.nodeType + n.textContent), old = [...el.childNodes];
        if (!old.length || old.some(n => n.__h == null)) { el.replaceChildren(...nu); nu.forEach((n, i) => { n.__h = nh[i]; }); return; }
        let a = 0; while (a < old.length && a < nu.length && old[a].__h === nh[a]) a++;
        let b = 0; while (b < old.length - a && b < nu.length - a && old[old.length - 1 - b].__h === nh[nu.length - 1 - b]) b++;
        const ref = old[old.length - b] || null;
        for (let i = a; i < old.length - b; i++) old[i].remove();
        for (let i = a; i < nu.length - b; i++) { nu[i].__h = nh[i]; el.insertBefore(nu[i], ref); }
    }
    // 다시 그리기 전: 입력칸에 커서가 있으면 숨은 칸으로 잠깐 옮김 → 폰 키보드가 안 내려감 (카톡처럼 이어 보내기)
    function kbHold(scope) {
        const doc = (scope && scope.ownerDocument) || D, a = doc.activeElement;
        if (!a || !scope || !scope.contains(a) || a.tagName !== 'TEXTAREA') return false;
        let k = doc.getElementById('kb-hold');
        if (!k) { k = doc.createElement('textarea'); k.id = 'kb-hold'; k.tabIndex = -1; k.setAttribute('aria-hidden', 'true'); k.style.cssText = 'position:fixed;left:0;bottom:0;width:1px;height:1px;opacity:0;font-size:16px;border:0;padding:0;margin:0;resize:none;pointer-events:none'; doc.body.appendChild(k); }
        k.focus({ preventScroll: true });
        return true;
    }
    function kbBack(t) { if (!t) return; t.focus(); const n = t.value.length; try { t.setSelectionRange(n, n); } catch (e) {} }   // 그냥 focus: 폰이 입력칸을 키보드 위로 다시 올려 줌
    // 복사 (클립보드 못 쓰는 곳은 예전 방식으로)
    function copy(t) {
        const old = () => { try { const a = D.createElement('textarea'); a.value = t; a.setAttribute('readonly', ''); a.style.cssText = 'position:fixed;top:0;left:0;opacity:0'; D.body.appendChild(a); a.select(); a.setSelectionRange(0, t.length); const ok = D.execCommand('copy'); a.remove(); return ok; } catch (e) { return false; } };
        if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(t).then(() => true, () => old());
        return Promise.resolve(old());
    }
    function flash(el) { if (!el) return; el.classList.remove('ch-flash'); void el.offsetWidth; el.classList.add('ch-flash'); }
    /* 시온 말풍선 시간차 도착: 새로 온 말 → 첫 말 바로, 나머지는 ••• 뒤 하나씩 · 오타 고침 · 지운 말은 잠깐 원래 글
       S = { seen: Set|null, hide: Set, flash: Set } · o = { redraw(), pop(id) } */
    function stagger(S, list, o) {
        if (!S.seen) { if ((list || []).length) S.seen = new Set(list.map(r => r.id)); return; }   // 처음 그릴 때는 기준만
        const now = Date.now(), fresh = (list || []).filter(r => !S.seen.has(r.id) && r.from === 'ai' && r.kind !== 'act' && now - Date.parse(r.at) < 10 * 60000);
        (list || []).forEach(r => S.seen.add(r.id));
        if (!fresh.length) return;
        const fl = r => { if (!(r.typo || r.was)) return; S.flash.add(r.id); setTimeout(() => { S.flash.delete(r.id); o.redraw(); }, r.was ? 1500 : 1800); };
        const pop = r => requestAnimationFrame(() => o.pop(r.id));
        fl(fresh[0]); pop(fresh[0]);
        let wait = 0;
        fresh.slice(1).forEach((r, i, q) => {
            const prev = i ? q[i - 1] : fresh[0];
            S.hide.add(r.id);
            wait += Math.min(3200, 700 + String(r.text || '').length * 55) + ((prev.typo || prev.was) ? 1900 : 0);
            setTimeout(() => { if (!S.hide.delete(r.id)) return; fl(r); o.redraw(r.id); pop(r); }, wait);   // 알림이 먼저 와서 이미 보였으면 그대로
        });
    }
    // 톡 튀어오르기 (새로 온 말)
    function pop(root, sel) { if (root) root.querySelectorAll(sel).forEach(e => { e.classList.remove('ch-pop'); void e.offsetWidth; e.classList.add('ch-pop'); }); }
    // 검색 결과 누르면 그 말 밑에 '이 위치로 가기' · row 다음(공감 줄까지 지나서)에
    function goClear(root) { if (!root) return; root.querySelectorAll('.ch-gopop').forEach(x => x.remove()); root.querySelectorAll('.ch-picked').forEach(x => x.classList.remove('ch-picked')); }
    function goAsk(row, o) {   // o = { root, id, at, attr: 'data-mid' }
        goClear(o.root);
        let last = row; while (last.nextElementSibling && last.nextElementSibling.getAttribute && last.nextElementSibling.getAttribute(o.attr) === o.id) last = last.nextElementSibling;
        row.classList.add('ch-picked');
        last.insertAdjacentHTML('afterend', `<div class="ch-gopop"><span>${esc(when(o.at))}</span><button type="button" data-chgo="${esc(o.id)}">이 위치로 가기</button><button type="button" data-chgo-x aria-label="닫기">✕</button></div>`);
        const g = last.nextElementSibling; if (g && g.scrollIntoView) g.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
    // 검색 닫고 다시 그린 뒤 그 말로 (가운데 · 깜빡) — find(): 그 말 요소
    function goTo(findEl, miss) {
        const go = () => { const el = findEl(); if (el) el.scrollIntoView({ block: 'center' }); return el; };
        setTimeout(() => { const el = go(); if (!el) { if (miss) miss(); return; } flash(el); setTimeout(go, 400); }, 60);   // 맨 아래 붙잡기가 먼저 끝난 뒤
    }

    /* ---------------- 찾기 (카톡처럼): 대화는 전부 그대로 · 찾은 말에 표시 · ↑ 이전 · ↓ 다음 · 닫으면 그 자리 ----------------
       S = 각 화면이 들고 있는 상태 { key, ids, i, go } · 찾기 칸 옆 <span class="ch-seek"></span> 에 '3/12 ↑ ↓' */
    const SEEK_UP = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg>';
    const SEEK_DN = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
    function seek(S, list, o) {   // o = find() 와 같은 것 { q, who, txt } → S.ids (오래된 → 최근) · 검색어가 바뀌면 가장 최근 것 (날짜면 그날 첫 말)
        const q = String(o.q || '').trim(), key = q.toLowerCase() + '|' + (o.who || '');
        const ids = q || o.who ? find(list, Object.assign({}, o, { q })).map(r => r.id) : [];
        if (key !== S.key) { S.key = key; S.i = ids.length ? (dateQ(q.toLowerCase()) ? 0 : ids.length - 1) : -1; S.go = S.i >= 0; }
        else if (S.ids && S.i >= 0 && S.ids[S.i] !== ids[S.i]) { const k = ids.indexOf(S.ids[S.i]); S.i = k >= 0 ? k : Math.min(S.i, ids.length - 1); }   // 새 말이 와도 보던 것 그대로
        S.ids = ids;
        return S;
    }
    const seekCur = S => (S && S.ids && S.i >= 0 && S.ids[S.i]) || null;
    function seekMove(S, d) { const n = (S.i == null ? -1 : S.i) + d; if (!S.ids || n < 0 || n >= S.ids.length) return false; S.i = n; S.go = true; return true; }
    function seekReset(S) { S.key = null; S.ids = []; S.i = -1; S.go = false; }
    // 그린 뒤: 지금 것에 표시 (.ch-hit) · 처음/↑↓ 때만 가운데로 (그림이 늦게 떠서 밀리면 한 번 더) · 찾기 칸 옆 숫자 · 화살표
    function seekShow(list, S, attr, bar, on) {
        if (!list) return null;
        list.querySelectorAll('.ch-hit').forEach(x => x.classList.remove('ch-hit'));
        const id = on === false ? null : seekCur(S), n = (S.ids || []).length;
        if (bar) bar.innerHTML = on === false || !S.key || S.key === '|' ? '' : `<b>${n ? (S.i + 1) + '/' + n : '0'}</b><button type="button" data-chseek="-1" aria-label="이전 (위)"${S.i > 0 ? '' : ' disabled'}>${SEEK_UP}</button><button type="button" data-chseek="1" aria-label="다음 (아래)"${S.i >= 0 && S.i < n - 1 ? '' : ' disabled'}>${SEEK_DN}</button>`;
        if (!id) return null;
        const els = list.querySelectorAll(`[${attr}="${CSS.escape(id)}"]`); els.forEach(x => x.classList.add('ch-hit'));
        const el = els[0]; if (!el) return null;
        if (S.go) {
            S.go = false;
            const go = () => { const c = list.querySelector(`[${attr}="${CSS.escape(id)}"]`); if (c && seekCur(S) === id) c.scrollIntoView({ block: 'center' }); };
            go(); flash(el); setTimeout(go, 350); setTimeout(go, 900);
        }
        return el;
    }

    /* ---------------- 메뉴 (말풍선 두 번 누르기 · ☰) — 같은 모양 · 같은 순서 ---------------- */
    const SVG = p => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
    const ICON = {
        fav: on => SVG(`<path d="M12 19.5s-7-4.3-7-9.4A3.9 3.9 0 0 1 12 7.8a3.9 3.9 0 0 1 7 2.3c0 5.1-7 9.4-7 9.4z"${on ? ' fill="currentColor"' : ''}/>`),
        del: () => SVG('<path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12M10.5 10.5v5.5M13.5 10.5v5.5"/>'),
        push: on => SVG(`<path d="M6.5 16.5h11l-1.3-1.8V10.5a4.2 4.2 0 0 0-8.4 0v4.2z"${on ? ' fill="currentColor"' : ''}/><path d="M10.5 19a1.6 1.6 0 0 0 3 0"/>`),
        act: on => on
            ? SVG('<path d="M3.5 12s3.2-5.5 8.5-5.5S20.5 12 20.5 12s-3.2 5.5-8.5 5.5S3.5 12 3.5 12z"/><circle cx="12" cy="12" r="2.6"/><path d="M4.5 4.5l15 15"/>')
            : SVG('<path d="M3.5 12s3.2-5.5 8.5-5.5S20.5 12 20.5 12s-3.2 5.5-8.5 5.5S3.5 12 3.5 12z"/><circle cx="12" cy="12" r="2.6"/>'),
        ai: () => SVG('<path d="M12 4.5 13.6 9l4.4 1.6-4.4 1.6L12 16.7l-1.6-4.5L6 10.6 10.4 9z"/><path d="M18 15.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z"/>'),
        set: () => SVG('<path d="M5 7h9M18 7h1M5 12h3M12 12h7M5 17h11M20 17h-1"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="17" r="2"/>'),
        cat: () => SVG('<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>'),
        ooc: () => SVG('<path d="M7 5.5h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-5l-4 3v-3H7a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2z"/><path d="M9 10.5h.01M12 10.5h.01M15 10.5h.01"/>'),
        letter: () => SVG('<rect x="4" y="6" width="16" height="12" rx="2"/><path d="M4.5 7l7.5 6 7.5-6"/>'),
        go: () => SVG('<path d="M12 4.5c-4.7 0-8.5 2.9-8.5 6.5 0 2.1 1.3 4 3.4 5.2L6.3 19.5l3.8-2.1c.6.1 1.2.2 1.9.2 4.7 0 8.5-2.9 8.5-6.6s-3.8-6.5-8.5-6.5z"/>')
    };
    // ☰ 메뉴 항목 (메시지 · 대화 같은 순서) — o: 있는 것만 { fav:[on, fn], del:[on, fn], push:[on, fn], letter, act:[on, fn], ai, ooc, set, go:[이름, fn], cat }
    function headItems(o) {
        const it = [];
        if (o.fav) it.push({ icon: ICON.fav(o.fav[0]), label: o.fav[0] ? '하트 모아 보기 닫기' : '하트 모아 보기', run: o.fav[1] });
        if (o.del) it.push({ icon: ICON.del(), label: o.del[0] ? '삭제 그만' : '메시지 삭제', run: o.del[1] });
        if (o.push) it.push({ icon: ICON.push(o.push[0]), label: o.push[0] ? '알림 끄기' : '알림 켜기', run: o.push[1] });
        if (o.letter) it.push({ icon: ICON.letter(), label: '편지', run: o.letter });   // 편지 팝업 (minjung letter-pop.js)
        if (o.act) it.push({ icon: ICON.act(o.act[0]), label: o.act[0] ? '행동 줄 숨기기' : '행동 줄 보이기', run: o.act[1] });
        if (o.ai) it.push({ icon: ICON.ai(), label: 'AI 설정', run: o.ai });
        if (o.ooc) it.push({ icon: ICON.ooc(), label: 'OOC', run: o.ooc });
        if (o.set) it.push({ icon: ICON.set(), label: '채팅방 설정', run: o.set });
        if (o.go) it.push({ icon: ICON.go(), label: o.go[0], run: o.go[1], cls: 'go' });
        if (o.cat) it.push({ icon: ICON.cat(), label: '카테고리', run: o.cat, cls: 'go' });
        return it;
    }
    // 말풍선 메뉴 항목 (메시지 · 대화 같은 순서): 답장 · 복사 · 수정 · (extra) · 선택 · 삭제 — 없는 건 빼고
    function bubbleItems(r, o) {
        const it = [];
        if (o.reply) it.push({ label: '답장', run: o.reply });
        if (o.copy && r.text && !r.img && !r.vid && !r.file && !r.del) it.push({ label: '복사', run: o.copy });
        if (o.edit && !r.del) it.push({ label: '수정', run: o.edit });
        (o.extra || []).forEach(x => it.push(x));
        if (o.select) it.push({ label: '선택', run: o.select });
        if (o.del) it.push({ label: '삭제', run: o.del });
        return it;
    }
    let pickEl = null;
    function closeMenu() { if (!pickEl) return; const el = pickEl; pickEl = null; el.style.pointerEvents = 'none'; const b = el.querySelector('.ch-pick'); if (window.PourFx && b) PourFx.close(b, () => el.remove()); else el.remove(); }   // 닫을 땐 누른 자리로 되돌아감
    /* o = { anchor: 누른 것, bubble: 말풍선(위치 기준 · 없으면 anchor), items: [{label, icon, run, cls}], right: 내 말(오른쪽 정렬),
             react: { cur, list, run(e) } (말풍선 메뉴만 · 공감 줄), font: 채팅방 글꼴, title } */
    function menu(o) {
        const doc = (o.anchor && o.anchor.ownerDocument) || D, win = doc.defaultView || window;
        closeMenu();
        const items = o.items || [], re = o.react, head = !re;
        const bg = pickEl = doc.createElement('div');
        bg.className = 'ch-pick-bg' + (re ? ' re' : ' head');
        if (o.font) bg.style.setProperty('--ch-pick-font', o.font);
        const btns = items.map((it, i) => `<button type="button" data-i="${i}"${it.cls ? ` class="${it.cls}"` : ''}>${it.icon ? `<span class="ch-ic">${it.icon}</span>` : ''}<span>${it.label}</span></button>`).join('');
        const list = re ? (re.list || REACT_DEF).concat(re.cur && !(re.list || REACT_DEF).includes(re.cur) ? [re.cur] : []) : [];
        bg.innerHTML = `<div class="ch-pick" role="menu">${o.title ? `<div class="ch-pick-t">${esc(o.title)}</div>` : ''}${re ? `<div class="ch-re-bar">${list.map(e => `<button type="button" data-e="${esc(e)}" aria-pressed="${e === re.cur}" aria-label="${esc(e)}">${emoImg(e)}</button>`).join('')}<button type="button" class="ch-re-plus" data-eplus aria-label="내 이모티콘으로">+</button></div>
            <form class="ch-re-own" hidden><input type="text" inputmode="text" enterkeyhint="done" autocomplete="off" aria-label="이모티콘" placeholder="🙂 키보드에서 이모티콘 골라요"><button type="submit">달기</button></form>` : ''}<div class="ch-acts">${btns}</div></div>`;
        doc.body.appendChild(bg);
        const box = bg.querySelector('.ch-pick'), bw = box.offsetWidth, bh = box.offsetHeight, W = win.innerWidth, H = win.innerHeight;
        const tgt = o.bubble || o.anchor, a = tgt.getBoundingClientRect();
        let left, top;
        if (head) { left = a.right - bw; top = a.bottom + 6; }   // ☰: 버튼 밑 오른쪽 끝
        else {   // 말풍선을 가리지 않게: 위에 자리 있으면 위, 없으면 아래 (테마 그림 여백은 빼고 글자 칸 기준)
            const cs = win.getComputedStyle(tgt), pt = parseFloat(cs.paddingTop) || 0, pb = parseFloat(cs.paddingBottom) || 0;
            const img = cs.borderImageSource && cs.borderImageSource !== 'none';
            const t0 = img ? a.top + Math.max(0, pt - 12) : a.top, b0 = img ? a.bottom - Math.max(0, pb - 12) : a.bottom;
            left = o.right ? a.right - bw : a.left;
            top = t0 - bh - 6 > 8 ? t0 - bh - 6 : b0 + 6 + bh < H - 8 ? b0 + 6 : 8;
        }
        box.style.left = Math.max(8, Math.min(W - bw - 8, left)) + 'px';
        box.style.top = Math.max(8, Math.min(H - bh - 8, top)) + 'px';
        if (win.PourFx) win.PourFx.open(box, tgt);   // 누른 버튼 · 말풍선에서 흘러나오듯
        const own = bg.querySelector('.ch-re-own');
        const pickE = v => { v = firstEmo(v); if (!v) return; closeMenu(); re.run(v); };
        if (own) {
            own.addEventListener('submit', e => { e.preventDefault(); pickE(own.querySelector('input').value); });
            own.addEventListener('input', e => { if (!e.isComposing && /\p{Extended_Pictographic}/u.test(firstEmo(e.target.value))) pickE(e.target.value); });   // 이모티콘을 누르면 바로 달림
        }
        bg.addEventListener('click', e => {
            if (e.target.closest('[data-eplus]')) { own.hidden = false; bg.querySelector('.ch-re-bar').hidden = true; own.querySelector('input').focus(); return; }
            if (e.target.closest('.ch-re-own')) return;
            const em = e.target.closest('[data-e]'), b = e.target.closest('[data-i]');
            if (!em && !b && e.target.closest('.ch-pick')) return;   // 메뉴 안 빈칸
            closeMenu();
            if (em) re.run(em.dataset.e); else if (b) { const it = items[+b.dataset.i]; if (it && it.run) it.run(); }
        });
        const key = ev => { if (ev.key === 'Escape' && pickEl === bg) { ev.stopPropagation(); closeMenu(); } if (!bg.isConnected) doc.removeEventListener('keydown', key, true); };
        doc.addEventListener('keydown', key, true);
        return bg;
    }
    const menuOpen = () => !!(pickEl && pickEl.isConnected);

    /* ---------------- 입력창 (메시지 · 대화 같은 것) ----------------
       [+] [글 · 😊] [↑]  — 빈 칸에서 ↑ 자리는 # (누르면 검색) · 꾹 누르면 ✱ (대화: 행동으로)
       o = { draft, emo: 이모티콘 칸 열림, on: 보낼 게 있음, ph, ta: 입력칸에 더 붙일 속성, plus · emoA · send: 버튼에 더 붙일 속성 (각 화면 핸들러용) } */
    const IN_ICON = {
        plus: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M12 4.5v15M4.5 12h15"/></svg>',
        smile: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 9.5v1M15 9.5v1M8.5 14.5c1.9 2 5.1 2 7 0"/></svg>',
        up: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M6 11l6-6 6 6"/></svg>',
        hash: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M9.5 4 7.5 20M16.5 4l-2 16M4.5 9h15M4 15h15"/></svg>',
        act: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><g stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14"/><path d="M5.94 8.5l12.12 7"/><path d="M18.06 8.5l-12.12 7"/></g></svg>'
    };
    function inputBar(o) {
        return `<form class="ch-in" onsubmit="return false"><button type="button" class="ch-in-plus" data-chin="plus" aria-label="사진 · 더 보내기"${o.plus ? ' ' + o.plus : ''}>${IN_ICON.plus}</button>
            <div class="ch-in-field"><textarea class="ch-in-ta" data-chin="ta" rows="1" maxlength="3000" enterkeyhint="send" placeholder="${esc(o.ph || '메시지 입력')}"${o.ta ? ' ' + o.ta : ''}>${esc(o.draft || '')}</textarea>
            <button type="button" class="ch-in-emo${o.emo ? ' on' : ''}" data-chin="emo" aria-label="이모티콘"${o.emoA ? ' ' + o.emoA : ''}>${IN_ICON.smile}</button></div>
            <button type="button" class="ch-in-send${o.on ? ' on' : ''}" data-chin="send" aria-label="보내기"${o.hold ? ' title="꾹 누르면 행동으로"' : ''}${o.send ? ' ' + o.send : ''}><span class="i-up">${IN_ICON.up}</span><span class="i-hash">${IN_ICON.hash}</span><span class="i-act">${IN_ICON.act}</span></button></form>`;
    }
    // 입력칸 높이는 글 길이에 맞게 · ↑ / # 바꾸기
    function inputFit(ta) {
        if (!ta) return;
        ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 110) + 'px';
        const f = ta.closest('.ch-in'), s = f && f.querySelector('.ch-in-send'); if (s) s.classList.toggle('on', !!ta.value.trim() || s.dataset.force === '1');
    }
    // 보내기 꾹 누르기 (0.45초): ✱ 로 바뀌고 손 떼면 hold(true) · 그냥 누르면 hold(false) — 입력칸 커서 그대로 (키보드 안 내려감)
    function holdSend(btn, fire) {
        let t = null, held = false;
        const start = () => { held = false; clearTimeout(t); t = setTimeout(() => { held = true; btn.classList.add('acting'); if (navigator.vibrate) try { navigator.vibrate(12); } catch (e) {} }, 450); };
        const end = go => { clearTimeout(t); t = null; const a = held; held = false; btn.classList.remove('acting'); if (go && !btn.disabled) fire(a); };
        btn.addEventListener('touchstart', start, { passive: true });
        btn.addEventListener('touchend', e => { e.preventDefault(); end(true); });
        btn.addEventListener('touchcancel', () => end(false));
        btn.addEventListener('mousedown', e => { e.preventDefault(); start(); });
        btn.addEventListener('mouseup', () => end(true));
        btn.addEventListener('mouseleave', () => { if (t) end(false); });
        btn.addEventListener('contextmenu', e => e.preventDefault());
    }

    /* ---------------- 채팅방 설정 (메시지 · 대화 같은 순서 · 같은 모양) ----------------
       각 화면은 값과 '버튼에 붙일 속성'만 넘김 → 누르면 그 화면의 원래 핸들러가 받음 */
    const FONTS = [['pretendard', 'Pretendard'], ['system', '시스템'], ['galmuri', '갈무리'], ['mine', '내 글꼴']];
    const SIZES = [['s', '작게'], ['m', '보통'], ['l', '크게']];
    // 메시지 글씨 크기 (px · 11~20) — o.fs 가 있으면 그것, 예전 s/m/l 은 12/기본/15.5 · 0 = 기본(13)
    // 저장하는 시각은 늘 한국 시간 '…+09:00' (toISOString 은 세계 표준시 'Z' 라서 날짜·시간이 9시간 어긋나 보이고 정렬이 섞임)
    const at = t => { const d = new Date(t == null ? Date.now() : t); return isNaN(d) ? '' : new Date(d.getTime() + 324e5).toISOString().slice(0, 23) + '+09:00'; };
    function fsPx(o) { o = o || {}; const n = +o.fs; if (n) return Math.max(11, Math.min(20, n)); return o.size === 's' ? 12 : o.size === 'l' ? 15.5 : 0; }
    const cSec = (t, note) => `<div class="ch-set-sec">${t}${note ? ` <em>· ${note}</em>` : ''}</div>`;
    const cCard = (h, cls) => `<div class="ch-card${cls ? ' ' + cls : ''}">${h}</div>`;
    const cSeg = opts => `<div class="ch-seg">${opts.map(([l, attr, on]) => `<button type="button" class="${on ? 'on' : ''}" aria-pressed="${!!on}" ${attr}>${esc(l)}</button>`).join('')}</div>`;
    const cSw = (label, on, attr) => `<label class="ch-opt"><span>${label}</span><button type="button" class="ch-sw kk-sw${on ? ' on' : ''}" aria-pressed="${!!on}" ${attr}><i></i></button></label>`;
    const cRow = (label, html) => `<div class="ch-opt"><span>${label}</span>${html}</div>`;
    const cLink = (label, attr) => `<button type="button" class="ch-link" ${attr}>${esc(label)}</button>`;
    // 목록 고치기 (공감 이모티콘 · 통화 톤): 칸 고치기 · ‹ · × · 새로 넣기 · 기본으로 · 꾹 눌러 끌면 자리 바꾸기 — 메시지 핸들러 이름 그대로 (kk-rx-* · kk-tn-*)
    function listEd(list, o) {   // o = { k: 'rx'|'tn', max, ph, label } — 칩 여러 개를 한 줄에 (‹ 앞으로 · 칸 고치기 · × 지우기)
        const cls = o.k === 'tn' ? 'kk-rxe kk-tne' : 'kk-rxe', g = v => { v = String(v || ''); try { return [...new Intl.Segmenter().segment(v)].length; } catch (e) { return [...v].length; } }, w = v => Math.max(o.k === 'tn' ? 3 : 1, g(v) + (o.k === 'tn' ? 1 : 0));
        return `<div class="ch-chips ${o.k}">${list.map((e, i) => `<span class="ch-chip"><button type="button" class="mv" data-act="kk-${o.k}-mv" data-v="${i}:${i - 1}" aria-label="앞으로"${i ? '' : ' disabled'}>‹</button>`
            + `<input class="${cls}" data-${o.k}="${i}" value="${esc(e)}" size="${w(e)}" style="width:${o.k === 'tn' ? w(e) * 0.95 + 'em' : (w(e) * 1.25 + 0.2) + 'em'}" maxlength="${o.max}" autocomplete="off" aria-label="${esc(o.label)} ${i + 1}">`
            + `<button type="button" class="del" data-act="kk-${o.k}-del" data-v="${i}" aria-label="지우기"${list.length > 1 ? '' : ' disabled'}>×</button></span>`).join('')}
            <span class="ch-chip add"><input class="${cls}" data-${o.k}="new" placeholder="${esc(o.ph)}" size="${o.k === 'tn' ? 8 : 3}" style="width:${o.k === 'tn' ? 4.5 : 2.6}em" maxlength="${o.max}" autocomplete="off" enterkeyhint="done" aria-label="새 ${esc(o.label)}"><button type="button" data-act="kk-${o.k}-add" aria-label="넣기">＋</button></span></div>
            <button type="button" class="ch-link ch-chips-reset" data-act="kk-${o.k}-reset">기본으로</button>`;
    }
    /* o = {
         preview: 미리보기 HTML, dirty, busy, err, hint,
         models: AI 모델 고르기 HTML (메시지 · 통화 · 대화 모델 — 같은 함수),
         font: { cur, a: k => 속성, file: 속성 | '', fileLabel },  size: { v: px, attr: 슬라이더 속성 },
         stk: { v, attr },
         who: { name, rename: 속성 | '', avatar: HTML, photo: [[이름, 속성]], showName: [on, 속성], showPic: [on, 속성] },
         theme: { name, sub, modes: [[이름, 속성, on]], file: 속성, fileLabel, reset: 속성 | '', presets: [[이름, 속성, on]] },
         reacts: 목록,  extra: [{ t, note, html }] (그 화면에만 있는 것),  xlock: { label, attr },
         cancel: 속성, save: 속성 } */
    function settings(o) {
        let h = '';
        if (o.preview) h += cSec('미리보기', o.dirty ? '아직 저장 안 됨' : '') + `<div class="ch-prev">${o.preview}</div>`;
        if (o.models) h += cSec('AI 모델') + cCard(o.models, 'ch-models');
        h += cSec('글꼴') + cCard(cSeg(FONTS.map(([k, l]) => [l, o.font.a(k), o.font.cur === k]))
            + (o.font.cur === 'mine' && o.font.file ? cSeg([[o.font.fileLabel || '글꼴 파일 넣기 (.ttf · .otf · .woff)', o.font.file, false]]) : o.font.cur === 'mine' ? '' : '<small>‘내 글꼴’을 누르면 글꼴 파일(.ttf · .otf · .woff)을 넣을 수 있어요</small>'));
        const fv = o.size.v || 13;
        h += cSec('메시지 크기') + cCard(`<label class="ch-range"><i>작게</i><input type="range" min="11" max="20" step="0.5" value="${fv}" aria-label="메시지 글씨 크기" ${o.size.attr}><i>크게</i><b>${fv}</b></label><small>말풍선 글씨 · 밀면 바로 보여요</small>`);
        h += cSec('이모티콘 크기') + cCard(`<label class="ch-range"><i>작게</i><input type="range" min="90" max="220" step="5" value="${o.stk.v}" aria-label="이모티콘 크기" ${o.stk.attr}><i>크게</i><b>${o.stk.v}</b></label><small>메시지 · 대화 같이 · 모든 기기</small>`);
        const w = o.who;
        h += cSec('대화 상대') + cCard(`<div class="ch-who"><span class="ch-av">${w.avatar || ''}</span><b>${esc(w.name)}</b>${w.rename ? cLink('이름 바꾸기', w.rename) : ''}</div>`
            + (w.photo && w.photo.length ? cSeg(w.photo.map(([l, a]) => [l, a, false])) : '')
            + cSw('이름 보이기', w.showName[0], w.showName[1]) + cSw('프사 보이기', w.showPic[0], w.showPic[1])
            + (w.more || '') + '<small>프사 · 이름은 메시지 · 대화 · 전화 모두 같은 것</small>');
        const t = o.theme;
        h += cSec('테마') + cCard(`<b>${esc(t.name)}</b><small>${esc(t.sub || '')}</small>`
            + (t.modes ? cSeg(t.modes) : '')
            + (t.file ? cSeg([[t.fileLabel || '테마 파일 넣기', t.file, false]].concat(t.reset ? [['기본으로', t.reset, false]] : [])) : '')
            + (t.presets && t.presets.length ? '<small>기본 테마</small>' + cSeg(t.presets) : ''));
        h += cSec('공감 이모티콘', '말풍선 두 번 누르면 나오는 것 · 시온도 이 중에서 골라요') + cCard(listEd(o.reacts || REACT_DEF, { k: 'rx', max: 8, ph: '새', label: '공감' }));
        (o.extra || []).forEach(x => { h += cSec(x.t, x.note) + cCard(x.html); });
        if (o.xlock) h += cSec('X 비번 맡기기') + cCard(cRow(o.xlock.label, cLink('열기', o.xlock.attr)));
        if (o.err) h += `<p class="ch-hint err">${esc(o.err)}</p>`;
        h += `<p class="ch-hint">${esc(o.busy ? '읽는 중… (그림이 많으면 조금 걸려요)' : o.dirty ? '미리보기예요 · 저장을 눌러야 바뀌어요' : (o.hint || '카톡 테마 파일(.ktheme · .apk)도 넣을 수 있어요'))}</p>`;
        h += `<div class="ch-foot"><button type="button" class="ch-btn ghost" ${o.cancel}${o.dirty ? '' : ' disabled'}>취소</button><button type="button" class="ch-btn main" ${o.save}${o.dirty && !o.busy ? '' : ' disabled'}>저장</button></div>`;
        return `<div class="ch-set">${h}</div>`;
    }

    // kk-*-mv 값 "from:to" → 옮긴 새 목록 (없으면 null)
    function mvList(l, v) {
        const [i, j] = String(v).split(':').map(Number); if (i === j || l[i] == null || l[j] == null) return null;
        l = l.slice(); l.splice(j, 0, l.splice(i, 1)[0]); return l;
    }
    // 칩 꾹 눌러(0.35초) 끌어서 놓으면 자리 바꾸기 → 숨은 [data-act=kk-<k>-mv] 버튼을 눌러 각자 핸들러로 저장
    (function chipDrag() {
        let D = null;
        const end = (ev, ok) => {
            if (!D) return; const d = D; D = null; clearTimeout(d.t);
            removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', cancel);
            d.c.classList.remove('drag'); d.c.style.transform = ''; d.box.classList.remove('dragging');
            d.box.querySelectorAll('.ch-chip.over').forEach(x => x.classList.remove('over'));
            if (!d.on) return;
            if (document.activeElement && document.activeElement.blur) setTimeout(() => document.activeElement.blur(), 0);
            if (!ok || d.to === d.from) return;
            const k = d.box.classList.contains('tn') ? 'tn' : 'rx', b = document.createElement('button');
            b.type = 'button'; b.hidden = true; b.dataset.act = 'kk-' + k + '-mv'; b.dataset.v = d.from + ':' + d.to;
            d.box.appendChild(b); b.click(); b.remove();
        };
        const chips = box => [...box.querySelectorAll('.ch-chip:not(.add)')];
        function move(ev) {
            if (!D) return;
            if (!D.on) { if (Math.hypot(ev.clientX - D.x, ev.clientY - D.y) > 8) end(ev, false); return; }
            ev.preventDefault();
            D.c.style.transform = `translate(${ev.clientX - D.x}px, ${ev.clientY - D.y}px) scale(1.08)`;
            const all = chips(D.box), hit = all.find(h => { if (h === D.c) return false; const r = h.getBoundingClientRect(); return ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top - 3 && ev.clientY <= r.bottom + 3; });
            all.forEach(h => h.classList.toggle('over', h === hit));
            D.to = hit ? all.indexOf(hit) : D.from;
        }
        const up = ev => end(ev, true), cancel = ev => end(ev, false);
        document.addEventListener('pointerdown', e => {
            const c = e.target.closest && e.target.closest('.ch-chips .ch-chip:not(.add)');
            if (!c || D || (e.button || 0) > 0 || e.target.closest('button')) return;
            const box = c.parentNode, from = chips(box).indexOf(c);
            D = { c, box, from, to: from, x: e.clientX, y: e.clientY, on: false };
            D.t = setTimeout(() => { if (!D) return; D.on = true; c.classList.add('drag'); box.classList.add('dragging'); if (navigator.vibrate) navigator.vibrate(12); }, 350);
            addEventListener('pointermove', move, { passive: false }); addEventListener('pointerup', up); addEventListener('pointercancel', cancel);
        });
        document.addEventListener('touchmove', e => { if (D && D.on) e.preventDefault(); }, { passive: false });   // 끄는 동안 화면 안 움직이게
        document.addEventListener('contextmenu', e => { if (D || (e.target.closest && e.target.closest('.ch-chips .ch-chip'))) e.preventDefault(); });
    })();

    /* ---------------- 사진 묶음 · 움짤 · 동영상 · 파일 (메시지 · 대화 같은 것) ----------------
       말 한 줄 모양:
         사진 여러 장 = { img: 첫 장, imgs: [경로…], stills?: { 움짤경로: 첫 장면 jpg } } → 카톡처럼 그리드 한 말풍선
         움짤 한 장   = { img: x.gif, ar, stills: { x.gif: 첫 장면 } } (사진처럼 · 시온은 첫 장면을 봄)
         동영상       = { text: '(동영상 0:12)', vid, poster?, ar, dur, size }
         파일         = { text: '(파일: 이름.pdf · 1.2MB)', file, name, size }
       글자(text)는 시온이 읽는 말 · 옛 화면에서도 글로 보임. 파일은 사진처럼 잠가서 minjung/images/chat/ (→ white-img 저장소) */
    const MEDIA_MAX = 25 * 1024 * 1024;   // 움짤 · 동영상 · 파일 한 개 25MB까지 (저장소 하나 650~880MB에서 갈아탐 · API 는 base64 라 1.3배로 두 번 오감)
    const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', heic: 'image/heic', mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', '3gp': 'video/3gpp',
        pdf: 'application/pdf', txt: 'text/plain', csv: 'text/csv', md: 'text/markdown', json: 'application/json', zip: 'application/zip', mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav',
        doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', hwp: 'application/x-hwp', key: 'application/vnd.apple.keynote', pages: 'application/vnd.apple.pages' };
    const extOf = n => { const e = (String(n || '').split('?')[0].split('/').pop().split('.').slice(1).pop() || '').toLowerCase(); return /^[a-z0-9]{1,5}$/.test(e) ? e : ''; };
    const BY_TYPE = { 'video/quicktime': 'mov', 'video/mp4': 'mp4', 'video/webm': 'webm', 'image/gif': 'gif', 'application/pdf': 'pdf', 'text/plain': 'txt' };
    const mediaExt = f => extOf(f.name) || BY_TYPE[f.type] || 'bin';
    function mediaKind(f) {
        const e = mediaExt(f), t = String(f.type || '');
        if (t === 'image/gif' || e === 'gif') return 'gif';
        if (/^video\//.test(t) || /^(mp4|m4v|mov|webm|3gp)$/.test(e)) return 'vid';
        if ((/^image\//.test(t) && !/svg/.test(t)) || /^(jpe?g|png|webp|heic|heif|bmp)$/.test(e)) return 'img';
        return 'file';
    }
    const fsize = n => { n = +n || 0; return n >= 1048576 ? (n / 1048576).toFixed(n >= 10485760 ? 0 : 1) + 'MB' : Math.max(1, Math.round(n / 1024)) + 'KB'; };
    const dur = s => { s = Math.round(+s || 0); return s >= 3600 ? `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}` : `${Math.floor(s / 60)}:${pad(s % 60)}`; };
    // 동영상 → 가로세로 · 길이 · 첫 장면 jpg (못 하면 null · 8초까지)
    function vidInfo(file) {
        return new Promise(res => {
            const v = D.createElement('video'), u = URL.createObjectURL(file); let done = false;
            const end = x => { if (done) return; done = true; clearTimeout(t); clearTimeout(t2); try { v.pause(); v.removeAttribute('src'); v.load(); } catch (e) {} URL.revokeObjectURL(u); res(x); };
            const meta = () => v.videoWidth ? { w: v.videoWidth, h: v.videoHeight, dur: isFinite(v.duration) ? v.duration : 0 } : null;
            const t = setTimeout(() => end(meta()), 8000);
            const grab = () => {
                const m = meta(); if (!m) return end(null);
                try {
                    const s = Math.min(1, 720 / Math.max(m.w, m.h)), c = D.createElement('canvas');
                    c.width = Math.round(m.w * s); c.height = Math.round(m.h * s); c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
                    c.toBlob(b => end(Object.assign(m, { blob: b || null })), 'image/jpeg', 0.82);
                } catch (e) { end(m); }
            };
            v.muted = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.setAttribute('muted', ''); v.preload = 'auto';
            v.addEventListener('loadeddata', () => { try { v.currentTime = Math.min(0.15, (v.duration || 1) / 2); } catch (e) { grab(); } }, { once: true });
            v.addEventListener('seeked', grab, { once: true });
            v.addEventListener('error', () => end(null), { once: true });
            const t2 = setTimeout(() => { if (!done && v.readyState < 2) { const p = v.play(); if (p && p.then) p.then(() => v.pause(), () => {}); } }, 1500);   // 아이폰이 미리 안 받을 때
            v.src = u; v.load();
        });
    }
    // 카톡처럼 줄마다 몇 장: 3장씩, 남는 게 1장이면 마지막 두 줄을 2·2, 2장이면 마지막 줄 2 (4장 = 2·2 · 5장 = 3·2 · 7장 = 3·2·2)
    function gridRows(n) {
        const k = Math.floor(n / 3), rem = n % 3, r = Array(k).fill(3);
        if (rem === 2) r.push(2); else if (rem === 1) { if (k) { r.pop(); r.push(2, 2); } else r.push(1); }
        return r;
    }
    const isGrid = r => !!(r && Array.isArray(r.imgs) && r.imgs.length > 1);
    // tile(경로, 번호) → <img …> (화면마다 그림 넣는 법이 달라서)
    function gridHtml(r, tile) {
        let i = 0;
        return `<span class="ch-grid">${gridRows(r.imgs.length).map(c => `<span class="ch-gr c${c}">${r.imgs.slice(i, i += c).map((p, j) => `<span class="ch-gt${/\.gif$/i.test(p) ? ' gif' : ''}">${tile(p, i - c + j)}</span>`).join('')}</span>`).join('')}</span>`;
    }
    const VPLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 6.2v11.6L18 12z" fill="currentColor"/></svg>';
    const FILE_IC = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M6 3.5h8l4 4v13H6z"/><path d="M14 3.5v4h4"/></svg>';
    const vidAr = r => /^\d+\/\d+$/.test(r.ar || '') ? r.ar.split('/').map(Number) : [9, 16];
    // 동영상 말풍선 속: 첫 장면(posterTag 가 그린 <img>) + ▶ + 길이
    const vidHtml = (r, posterTag) => `<span class="ch-vid-in" style="aspect-ratio:${vidAr(r).join('/')}">${r.poster ? posterTag(r.poster) : ''}<i class="ch-vplay">${VPLAY}</i>${r.dur ? `<em class="ch-vdur">${dur(r.dur)}</em>` : ''}</span>`;
    const vidW = r => { const a = vidAr(r); return a[0] >= a[1] ? 240 : 170; };
    const fileHtml = r => `<span class="ch-file-in"><i class="ch-fic">${FILE_IC}<b>${esc((extOf(r.name || r.file) || 'file').toUpperCase().slice(0, 4))}</b></i><span class="ch-fnm"><b>${esc(r.name || '파일')}</b><small>${r.size ? fsize(r.size) : ''}</small></span></span>`;
    // 보낼 파일들 → 메시지 줄들 (id · 시간은 부르는 쪽): up = { img(f) → { path, sha, land }, raw(f, ext) → { path, sha }, poster(blob) → { path, sha } }
    //   사진 · 움짤 여러 장 = 한 줄 묶음 (맨 앞) · 동영상 · 파일 = 한 줄씩 · 25MB 넘는 건 빼고 errs 에
    async function mediaPack(fs, up, onEach) {
        const rows = [], files = {}, errs = [], pics = [], stills = {};
        for (const [i, f] of [...fs].entries()) {
            const k = mediaKind(f), nm = String(f.name || '').slice(0, 80);
            try {
                if (k === 'img') { const u = await up.img(f); files[u.path] = u.sha; pics.push({ p: u.path, land: u.land }); }
                else if (f.size > MEDIA_MAX) errs.push(`${nm || (k === 'vid' ? '동영상' : '파일')} (${fsize(f.size)}) — ${fsize(MEDIA_MAX)}까지 보낼 수 있어요`);
                else if (k === 'gif') {
                    const u = await up.raw(f, 'gif'); files[u.path] = u.sha;
                    const s = await up.img(f, 480).catch(() => null);   // 첫 장면 (시온이 봄 · 움짤은 AI가 못 읽어서)
                    if (s) { files[s.path] = s.sha; stills[u.path] = s.path; }
                    pics.push({ p: u.path, land: s && s.land });
                } else if (k === 'vid') {
                    const info = await vidInfo(f), u = await up.raw(f, mediaExt(f)); files[u.path] = u.sha;
                    const m = { text: `(동영상${info && info.dur ? ' ' + dur(info.dur) : ''})`, vid: u.path, size: f.size };
                    if (info) { m.ar = info.w + '/' + info.h; if (info.dur) m.dur = Math.round(info.dur * 10) / 10; }
                    if (info && info.blob) { const p = await up.poster(info.blob).catch(() => null); if (p) { files[p.path] = p.sha; m.poster = p.path; } }
                    rows.push(m);
                } else {
                    const u = await up.raw(f, mediaExt(f)); files[u.path] = u.sha;
                    rows.push({ text: `(파일: ${nm || '이름 없음'} · ${fsize(f.size)})`, file: u.path, name: nm || 'file', size: f.size });
                }
            } catch (e) { errs.push(`${nm || '파일'} — ${e.message || e}`); }
            if (onEach) onEach(i + 1);
        }
        if (pics.length) {
            const m = { text: '', img: pics[0].p };
            if (pics.length > 1) m.imgs = pics.map(x => x.p); else if (pics[0].land != null) m.land = pics[0].land;
            const st = {}; pics.forEach(x => { if (stills[x.p]) st[x.p] = stills[x.p]; }); if (Object.keys(st).length) m.stills = st;
            rows.unshift(m);
        }
        return { rows, files, errs };
    }
    // 동영상 크게 (화면 가득 · 바깥 · × 누르면 닫힘) · url 은 풀어 낸 blob 주소 (Promise 도 됨)
    function player(url, o) {
        o = o || {}; const d = o.doc || D;
        const bg = d.createElement('div'); bg.className = 'ch-vplayer';
        bg.innerHTML = `<button type="button" class="ch-vx" aria-label="닫기"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button><p class="ch-vwait">불러오는 중…</p>`;
        d.body.appendChild(bg);
        const close = () => { const v = bg.querySelector('video'); if (v) { try { v.pause(); } catch (e) {} } bg.remove(); };
        bg.addEventListener('click', e => { if (e.target === bg || e.target.closest('.ch-vx')) close(); });
        Promise.resolve(url).then(u => {
            if (!bg.isConnected) return;
            if (!u) throw new Error('없음');
            const v = d.createElement('video'); v.controls = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.autoplay = true; if (o.poster) v.poster = o.poster; v.src = u;
            bg.querySelector('.ch-vwait').replaceWith(v); const p = v.play(); if (p && p.catch) p.catch(() => {});
        }).catch(e => { const w = bg.querySelector('.ch-vwait'); if (w) w.textContent = '동영상을 열지 못했어요 (' + (e.message || e) + ')'; });
        return { close };
    }
    // 파일 받기 · 열기 (아이폰: 미리 보기 → 공유로 저장)
    function saveAs(url, name, doc) {
        const d = doc || D, a = d.createElement('a'); a.href = url; a.download = name || 'file'; a.rel = 'noopener';
        d.body.appendChild(a); a.click(); setTimeout(() => a.remove(), 1000);
    }
    const mediaLabel = r => isGrid(r) ? `사진 ${r.imgs.length}장` : r.vid ? '동영상' : r.file ? '파일' : r.img && /\.gif$/i.test(r.img) ? '움짤' : '';

    window.ChatCore = {
        MEDIA_MAX, MIME, extOf, mediaExt, mediaKind, fsize, dur, vidInfo, gridRows, isGrid, gridHtml, vidHtml, vidW, fileHtml, mediaPack, player, saveAs, mediaLabel,
        inputBar, inputFit, holdSend, IN_ICON, settings, listEd, mvList, FONTS, SIZES, fsPx, at,
        esc, pad, parts, hm, day, dayKey, minKey, when,
        OOC_RE, noOoc, dateQ, find, mark,
        REACT_DEF, mine, setReact, emoImg, firstEmo, pill,
        quoteOf, lastMine, editCmd, moveAt, josa, cardSys, cardWhat, voteSys, dupes,
        morph, kbHold, kbBack, copy, flash, stagger, pop, goAsk, goClear, goTo, seek, seekCur, seekMove, seekReset, seekShow,
        ICON, headItems, bubbleItems, menu, closeMenu, menuOpen
    };
})();
