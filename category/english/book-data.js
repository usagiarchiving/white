/* ==========================================================================
   book-data.js — 책 원문 읽기 (시계토끼 포켓북 · 메인 책) · window.EnBook
   --------------------------------------------------------------------------
   · 원문은 구글 드라이브 문서 ('… 포켓북 (원문)' 하나 · '… 이론 (원문)' 여러 개로 나눠도 됨 = PART 순서로 이어 붙임) — 이 저장소는 공개라 책 글은 여기 안 둠. 로그인한 기기가 직접 읽고(HTML 로 내보내기) 이 기기에만 기억 (localStorage en_book)
   · 문서를 고치거나 PART 를 더 넣으면 다음에 열 때 알아서 새로 그림 (modifiedTime 비교)
   · load(cb): 기억해 둔 것으로 바로 cb(book) → 새 글이면 한 번 더 cb(book, true) · 연결 전 · 실패 = cb(null, false, 오류)
     book = { pocket:[섹션], main:[파트], vids:{ pocket, main }, dict:{낱말: 뜻} }
       포켓북 섹션 { part, sub, title, pages:[], mp3, kind:'words'|'rows'|'tpl'|'pat', groups:[{ name, rows:[{ n, key, au, tag, en:[], ko, full, head }] }] }
       메인 { part, title, steps:[{ name, page, vids:[{ id, t }], secs:[{ id, title, mp3, blocks:[…] }] }] }
       문서 속 '(QR 이름: 유튜브 주소)' = 영상 조각 { k:'vid', id, t } · PART 1 은 main() 안에서, PART 2 부터(쪽 번호 · ● 단계 모양)는 line2() 가 읽음
   ========================================================================== */
(function () {
    if (window.EnBook) return;
    var E = window.EnStudy, LS = 'en_book', VER = 5;
    var HAN = /[가-힣]/;

    /* ---------------- 문서 HTML → 줄 [{ h, runs:[[글, 굵게, 색]], t, ind, rows? }] ---------------- */
    function lines(html) {
        var d = new DOMParser().parseFromString(html, 'text/html'), out = [];
        function runs(el) {
            var r = [];
            el.querySelectorAll('span').forEach(function (s) {
                if (s.querySelector('span')) return;
                var st = s.getAttribute('style') || '', t = s.textContent.replace(/\u00a0/g, ' '); if (!t) return;
                var c = /(?:^|;)\s*color:\s*#([0-9a-f]{6})/i.exec(st), v = c ? parseInt(c[1], 16) : 0, R = v >> 16, G = v >> 8 & 255, B = v & 255;
                r.push([t, /font-weight:\s*(700|bold)/.test(st) ? 1 : 0, R > 190 && B > 100 && G < 170 && R - G > 60 ? 1 : 0]);   // 핑크 글자 = 강세
            });
            return r;
        }
        var text = function (r) { return r.map(function (x) { return x[0]; }).join(''); };
        (function walk(e) {
            Array.prototype.forEach.call(e.children, function (c) {
                var T = c.tagName;
                if (T === 'UL' || T === 'OL' || T === 'DIV') return walk(c);
                if (T === 'TABLE') return out.push({ rows: Array.prototype.map.call(c.rows, function (r) { return Array.prototype.map.call(r.cells, function (x) { var z = runs(x); return { runs: z, t: text(z).trim() }; }); }) });
                if (T === 'HR') return out.push({ hr: 1, t: '' });
                var H = /^H(\d)$/.test(T) ? c : c.querySelector('h1,h2,h3,h4,h5,h6'), r = runs(c), t = text(r), m = /margin-left:\s*(\d+)/.exec(c.getAttribute('style') || '');
                if (/^\s*-{10,}\s*$/.test(t)) return out.push({ hr: 1, t: '' });
                out.push({ h: H ? +H.tagName[1] : 0, runs: r, raw: t, t: t.trim(), ind: T === 'LI' && m ? +m[1] : 0, li: T === 'LI' });
            });
        })(d.body);
        return out;
    }
    // '영어 / 한국어' 칸 나누기 (영어 안의 ' / ' 는 그대로) · 짝이 여럿이면 다 이어 붙임
    function pair(s) {
        var en = [], ko = [];
        s.split(' / ').forEach(function (p) { (/^[^A-Za-z]*[A-Za-z]{2,}/.test(p) && !/^[^A-Za-z]*[가-힣]/.test(p) || /^I /.test(p) ? en : ko).push(p.trim()); });
        return { en: en.join(' / '), ko: ko.join(' / ') };
    }
    // 'with my friend(s) 내 친구(들)와' · 'I spend … (저는 …)' 한 줄에서 영어 | 한국어
    function split(s) {
        s = s.trim(); var m = /^(.*?[A-Za-z?!.\]].*?)\s*\((~?[^()]*[가-힣][^()]*)\)$/.exec(s); if (m) return { en: m[1], ko: m[2] };
        var i = s.search(/[~\[(]*[가-힣]|\s~?\d+,?\s?[가-힣]|\s\d+, [가-힣]/); if (i <= 0 || !/[A-Za-z]/.test(s.slice(0, i))) return HAN.test(s) && i === 0 ? { en: '', ko: s } : { en: s, ko: '' };
        var a = s.slice(0, i).trim(), b = s.slice(i).trim();
        if (b.length < 4 && /\.$/.test(b)) return { en: s, ko: '' };   // 'for 기간.' = 자리 이름
        return { en: a, ko: b };
    }

    /* ---------------- 포켓북 ---------------- */
    function pocket(L) {
        var secs = [], S = null, g = null, unit = null, part = 0, sub = {}, pend = 0, last = null, au = {};
        function sec(title, kind, mp3) { S = { part: part, sub: sub[part] || '', title: title, pages: [], mp3: mp3 || '', kind: kind, groups: [] }; if (pend) S.pages.push(pend); secs.push(S); g = null; unit = null; last = null; }
        function group(name) { g = { name: name, rows: [] }; S.groups.push(g); }
        function row(r, idx) { if (!g) group(''); if (S.mp3 && idx) r.au = S.mp3 + ':' + idx; g.rows.push(r); last = r; return r; }
        L.forEach(function (l) {
            var m;
            if (l.h && (m = /^PART\s*(\d)\s*(.*?)\s*·\s*(\d+)쪽(?:\s*\(MP3 (PB\d+)\))?/.exec(l.t))) {
                part = +m[1]; pend = +m[3]; var x = m[2].replace(/^·\s*/, '');
                if (/^Question/.test(x)) sub[part] = x.replace(/^Questions?\s*([\d-]+)\s*/, 'Q$1 ');
                if (/만능문장/.test(x) && !(S && S.part === part && S.title === '만능문장')) sec('만능문장', 'rows', m[4]);
                else if (S && S.part === part && !/^Question/.test(x)) S.pages.push(pend);
                return;
            }
            if (!part) return;
            if (!l.h && (m = /^·\s*(.+?)\s*(?:\(MP3 (PB\d+)\))?$/.exec(l.t))) {
                var t = m[1].replace(/^PART\s*\d\s*/, '');
                return sec(t, /어휘/.test(t) ? 'words' : /템플릿/.test(t) ? 'tpl' : /패턴/.test(t) ? 'pat' : 'rows', m[2]);
            }
            if (!S || (!l.t && !l.rows)) return;
            if (l.h) { var nm = l.t.replace(/\s*\(계속\)$/, ''), old = S.groups[S.groups.length - 1]; if (!(old && old.name === nm)) group(nm); unit = null; return; }
            if (l.rows) return l.rows.slice(1).forEach(function (c) {
                var a = c.map(function (y) { return y.t; });
                if (S.kind === 'tpl') { var p = pair(a[1]); return row({ key: 'pt:' + part + ':' + E.hash(a[0] + p.en), tag: a[0], en: p.en.split(' / ').length > 1 && /\. \/ /.test(p.en) ? p.en.split(/(?<=\.) \/ /) : [p.en], ko: p.ko }); }
                var n = parseInt(a[0], 10), r = { n: n, key: 'pb:' + part + ':' + n };
                if (S.kind === 'words') { r.en = [a[1]]; r.ko = a[2]; }
                else if (/한국어/.test((l.rows[0][1] || {}).t)) { r.en = [a[2]]; r.ko = a[1]; }
                else { var q = pair(a[2]); r.en = [q.en]; r.ko = a[1]; r.full = q.ko; }
                row(r, n);
            });
            if (S.kind === 'tpl') {   // PART 2: 한국어 줄 → 영어 틀(→) · ex 예문
                if ((m = /^→\s*(.+)$/.exec(l.t))) { if (last && !last.ex) { last.en.push(m[1]); last.key = 'pt:' + part + ':' + E.hash(last.en[0]); } return; }
                if ((m = /^ex\s+(.+)$/.exec(l.t))) return row({ key: 'pt:' + part + ':' + E.hash(m[1]), ex: 1, tag: 'ex', en: [m[1]], ko: '' });
                return row({ key: '', en: [], ko: l.t });
            }
            if (S.kind === 'pat') {
                var bold = l.runs.length && l.runs.every(function (x) { return x[1] || !x[0].trim(); });
                if (bold && l.t.length > 2) { m = /^(.*?)\s*\(([A-Z].*)\)$/.exec(l.t); unit = { q: 0, a: 0 }; return row({ head: 1, ko: m ? m[1] : l.t, en: [m ? m[2] : ''] }); }
                if ((m = /^([QA])\s+(.+)$/.exec(l.t))) {
                    var K = m[1].toLowerCase();
                    if (!HAN.test(m[2])) { au[S.mp3] = (au[S.mp3] || 0) + 1; if (unit) unit[K] = row({ key: 'pt:' + part + ':' + E.hash(K + m[2]), tag: m[1], en: [m[2]], ko: '' }, au[S.mp3]); }
                    else if (unit && unit[K]) unit[K].ko = m[2];
                    return;
                }
                var z = split(l.t.replace(/^\*\s*/, '')); au[S.mp3] = (au[S.mp3] || 0) + 1;
                return row({ key: 'pt:' + part + ':' + E.hash(z.en + (z.ko || '')), en: [z.en], ko: z.ko }, au[S.mp3]);
            }
        });
        secs.forEach(function (s) { s.count = s.groups.reduce(function (a, x) { return a + x.rows.filter(function (r) { return r.key; }).length; }, 0); });
        return secs;
    }

    /* ---------------- 메인 책 ---------------- */
    // 굵게가 몇 글자씩 밀려 있는 줄 바로잡기 (문서에 붙여 넣을 때 생긴 것): 굵은 덩어리 끝이 전부 낱말 경계에 맞는 가장 작은 만큼만 뒤로
    function unshift(runs) {
        var s = '', b = [], p = [];
        runs.forEach(function (r) { for (var i = 0; i < r[0].length; i++) { s += r[0][i]; b.push(r[1]); p.push(r[2]); } });
        for (var a = 0; a < s.length; a++) if (/[↗↘→]/.test(s[a])) b[a] = (b[a - 1] && b[a + 1]) ? 1 : 0;   // 화살표는 늘 굵게라 양옆을 따름
        var W = /[A-Za-z0-9'’&-]/, ok = function (n) {
            for (var i = 0; i <= s.length; i++) { var x = i - n >= 0 ? b[i - n] || 0 : 0, y = i - n - 1 >= 0 ? b[i - n - 1] || 0 : 0; if (x !== y && i > 0 && i < s.length && W.test(s[i]) && W.test(s[i - 1])) return false; }
            return true;
        };
        var n = 0; while (n <= 8 && !ok(n)) n++; if (n > 8 || !n) return n ? [[s, 0, 0]] : runs;
        var out = []; for (var i = 0; i < s.length; i++) { var z = i >= n ? b[i - n] : 0, l = out[out.length - 1]; if (l && l[1] === z && l[2] === p[i]) l[0] += s[i]; else out.push([s[i], z, p[i]]); }
        return out;
    }
    var MP = /\s*\(MP3 (P\d_\d+)\)/;
    var QR = /\s*(\(|·\s*)QR\s*([^:()]*?)\s*:\s*(https?:\/\/[^\s)]+)(\))?/, YT = /(?:youtu\.be\/|[?&]v=|embed\/|shorts\/)([\w-]{11})/;
    // 줄 다듬기: QR 주소 → 영상 줄로 떼어 냄 · 표에 갈려 나간 낱말 다시 붙이기 ('… Main Str' + 표 + 'eet')
    function tidy(L) {
        var out = [], cut = function (l, a, b) { var o = [], i = 0; l.runs.forEach(function (r) { var t = r[0].split('').filter(function (c, k) { return i + k < a || i + k >= b; }).join(''); i += r[0].length; if (t) o.push([t, r[1], r[2]]); }); l.runs = o; l.raw = o.map(function (r) { return r[0]; }).join(''); l.t = l.raw.trim(); };
        L.forEach(function (l) {
            out.push(l); if (l.rows || l.hr) return; var m, v = [];
            while ((m = QR.exec(l.raw))) { var y = YT.exec(m[3]), whole = m[1] === '('; cut(l, m.index, m.index + m[0].length - (!whole && m[4] ? 1 : 0)); if (y) v.push({ vid: y[1], name: m[2], t: '' }); }
            Array.prototype.push.apply(out, v);
        });
        for (var i = 1; i < out.length; i++) {
            var x = out[i]; if (!x.t || x.rows || x.hr || x.vid || x.t.length > 22) continue;
            var j = i - 1, tb = 0; while (j >= 0 && (out[j].rows || (!out[j].t && !out[j].hr && !out[j].vid))) { if (out[j].rows) tb++; j--; }
            var y = out[j]; if (!tb || !y || y.hr || !y.runs) continue;
            var open = (y.raw.match(/\(/g) || []).length > (y.raw.match(/\)/g) || []).length;
            if (!(open && /\)$/.test(x.t)) && !(/^[a-z]+$/.test(x.t) && /[A-Za-z]$/.test(y.raw)) && !(/^있는지/.test(x.t) && /수\s*$/.test(y.raw))) continue;
            y.runs = y.runs.concat(x.runs); y.raw += x.raw; y.t = y.raw.trim(); x.runs = []; x.raw = x.t = '';
        }
        return out;
    }
    function main(L) {
        // 한 소제목이 표에 갈려 나간 것 ('… 연습해 보' + '세요.') 붙이기
        for (var i = 0; i < L.length; i++) if (L[i].h && /^세요\.?$/.test(L[i].t)) { for (var j = i - 1; j >= 0; j--) if (L[j].h && L[j].t) { L[j].t += L[i].t; break; } L[i].t = ''; L[i].runs = []; }
        var parts = [], P = null, st = null, sc = null, card = null, cardGap = false, qz = false, used = {};
        function step(name, page) { st = { name: name, page: page, secs: [] }; P.steps.push(st); sc = null; card = null; qz = false; }
        function sect(title, mp3, tag) { var id = P.part + '|' + st.name + '|' + (tag || title) + (mp3 ? '|' + mp3 : ''); used[id] = (used[id] || 0) + 1; sc = { id: id + (used[id] > 1 ? '|' + used[id] : ''), title: title, mp3: mp3 || '', blocks: [] }; st.secs.push(sc); card = null; }
        function add(b) { if (!sc) sect('', ''); (card ? card.blocks : sc.blocks).push(b); return b; }
        L = tidy(L);
        var api = { step: step, sect: sect, add: add, get st() { return st; }, get sc() { return sc; }, get card() { return card; }, set card(c) { card = c; }, set qz(v) { qz = v; } }, two = false;
        L.forEach(function (l, ix) {
            var t = l.t, m;
            if ((m = /^PART\s*(\d)\s*·\s*Q\s*(\d+(?:\s*-\s*\d+)?)\s+(.*)$/.exec(t)) && l.h === 1) { var nm = /\(([^)]*[가-힣][^)]*)\)/.exec(m[3]); P = { part: +m[1], title: 'PART ' + m[1] + ' · Q' + m[2].replace(/\s/g, '') + ' ' + (nm ? nm[1] : m[3]), en: m[3].replace(/\s*\([^)]*\)/, ''), steps: [] }; parts.push(P); st = sc = card = null; two = false; return; }
            if (!P) return;
            if (!st && /^\d+쪽$/.test(t)) two = {};   // PART 2 부터의 모양
            if (two) return line2(l, L, ix, api, two);
            if (l.vid) { if (!st) return; if (sc) { card = null; add({ k: 'vid', id: l.vid, t: l.name }); } else (st.vids = st.vids || []).push({ id: l.vid, t: l.name }); return; }
            if (l.hr) { card = null; return; }
            if (l.h && (m = /^PART\s*\d\s+(.+?)\s*·\s*(\d+)쪽/.exec(t))) { if (st && st.name === m[1]) { card = null; add({ k: 'page', n: +m[2] }); } else step(m[1], +m[2]); return; }
            if (!st) return;
            if (l.rows) { add({ k: 'table', rows: grid(l.rows) }); return; }
            if (!t) { if (card && card.soft && card.blocks.length) card = null; return; }
            if (/^\(범례/.test(t)) return;   // 표시 뜻은 화면에 늘 있음
            if ((m = /^Q(\d+)\.\s*준비 시간/.exec(t))) { var p = MP.exec(t); qz = true; return sect(t.replace(MP, '').replace(/\s*·\s*Question.*$/, ''), p && p[1]); }
            if ((m = /^VOCA\s*:?\s*(.*)$/.exec(t))) { card = null; return add({ k: 'voca', w: m[1].replace(/^:\s*/, '').split(/\s+·\s+/).map(split) }); }
            if ((m = /^Key Point #?(\d+)\s*(.*)$/.exec(t))) { card = null; if (!sc || sc.blocks.some(function (b) { return b.k !== 'page'; })) sect('', '', 'Key Point ' + m[1] + ' ' + m[2].slice(0, 14)); return add({ k: 'key', n: m[1], t: m[2].replace(/\s*★빈출/, ''), hot: /★빈출/.test(m[2]) }); }
            if ((m = /^제니쌤의 (.+? 과외)\s*(.*)$/.exec(t))) { card = null; card = add({ k: 'blue', t: '제니쌤의 ' + m[1], blocks: [] }); if (m[2]) card.blocks.push({ k: 'cap', t: m[2] }); return; }
            if (/강의 노트$/.test(t)) { card = null; card = add({ k: 'note', t: t, blocks: [] }); return; }
            if ((m = /^제니쌤 Tip\s*(.*)$/.exec(t))) { card = null; var c = add({ k: 'tip', blocks: [] }); if (m[1]) c.blocks.push({ k: 'p', runs: [[m[1], 0, 0]] }); else { card = c; c.soft = 1; } return; }
            var latin = /^[^가-힣]*[A-Za-z]/.test(t) && (t.match(/[가-힣]/g) || []).length < 2;
            if (l.h && !(latin && t.length > 90)) {
                var mp = MP.exec(t), tt = t.replace(MP, '');
                if (/^\(.*\)$/.test(tt)) return add({ k: 'cap', t: tt });
                if (l.h <= 3) return sect(tt, mp && mp[1]);
                card = null; return add({ k: 'h', t: tt, mp3: mp && mp[1] });
            }
            if (/^\(.*\)$/.test(t)) return add({ k: 'cap', t: t });
            if (/ \| /.test(t) && /^[A-Za-z]/.test(t)) return add({ k: 'words', w: t.split(' | ').map(split) });
            var R = l.runs, box = card ? card.blocks : sc && sc.blocks, prev = box && box[box.length - 1];
            if (latin && t.length > 170) { card = null; return add({ k: 'pass', runs: unshift(R), q: qz, ko: '' }); }
            if (!latin && prev && prev.k === 'ex' && !prev.ko && /^\s/.test(l.raw)) { prev.ko = t; return; }
            if (!latin && !/[A-Za-z]{3,}/.test(t) && t.length > 60 && qz && sc) { var pa = sc.blocks.filter(function (b) { return b.k === 'pass'; })[0]; if (pa && !pa.ko) { pa.ko = t; return; } }
            if ((m = /^ex\s/.exec(unshift(R).map(function (r) { return r[0]; }).join('').trim()))) { var f = trimEx(unshift(R)); return add({ k: 'ex', ex: 1, runs: f.runs, ko: f.ko }); }
            if (latin && /^[A-Z]/.test(t) && !/^\(/.test(t)) return add({ k: 'ex', runs: unshift(R), ko: '', ex: /^\s/.test(l.raw) ? 1 : 0 });
            if (/^[A-Z][^가-힣]*[.?!]\s+[가-힣]/.test(t)) { var w = split(t); return add({ k: 'ex', runs: [[w.en, 0, 0]], ko: w.ko }); }
            add({ k: /^\s{4,}/.test(l.raw) ? 'li' : card && card.k === 'note' && !card.blocks.length ? 'b' : l.li && card ? 'li' : 'p', runs: R });
        });
        // 같은 PART 가 두 문서에 있으면 내용이 많은 쪽 · PART 순서로
        var size = function (p) { return p.steps.reduce(function (a, s) { return a + s.secs.length; }, 0); }, by = {};
        parts.forEach(function (p) { if (!by[p.part] || size(p) > size(by[p.part])) by[p.part] = p; });
        return Object.keys(by).sort().map(function (k) { return by[k]; });
    }

    /* 영어 | 한국어 (PART 2 부터 · 표): '[명사]' · '주어' · '장소' 같은 자리 이름은 영어 쪽 · 한국어가 낱말에 바로 붙으면(fruits는) 한국어 문장 → null */
    var SLOT = /^[(\[]?(주어|동사|동명사|명사|형용사|과거|현재|장소|날짜|시간|시각|기간|행사|주제|사람|사람들|사물|대표적인|선택지|출발지|도착지|교통편|식사|회의|금액|회사|학교|학위|전공|직무|이름|단|복수|반복|서론|문장|의견|이유|장점|단점|숫자|요일|물건|활동|업체|기관|원형|분사|비교급|대상|년|도|행사명|강의|수업|상대방|항목|과목|언어|월|계절|특정한|실내|도시|나라|거리|소속|숫자|맞는|정보|일정|경력|직책|직업|자격증|요금|가격|호텔|항공편|공연|제목|저자|층|방|번호)[\s)\].,/?+~]*$/;
    var slot = function (w) { return w.split(/[+\/]/).every(function (x) { return !HAN.test(x) || SLOT.test(x.trim()); }); };
    function duo(s) {
        s = s.trim(); var pm = /^([^가-힣]*[A-Za-z][^가-힣]*?)\s*\(([^()]*[가-힣][^()]*)\)$/.exec(s); if (pm && !slot(pm[2])) return { en: pm[1], ko: pm[2] };
         if (!/[A-Za-z]/.test(s)) return null; if (!HAN.test(s)) return { en: s, ko: '' };
        var m = s.replace(/\[만능(\d)-(\d+)\]/g, function (x) { return x.replace(/[가-힣]/g, '_'); }).replace(/\[[^\]]*\]|\([^)]*\)/g, function (x, i) { return i ? x.replace(/[가-힣]/g, '_') : x; }), i = 0, w, re = /\S+\s*/g, end = -1;
        while ((w = re.exec(m))) { if (!HAN.test(w[0])) continue; if (/^[^가-힣]*[A-Za-z'"’”)\]~][가-힣]/.test(w[0])) { if (/[.?!]\s*$/.test(m.slice(0, w.index))) { end = w.index; break; } return null; } if (slot(w[0].trim())) { if (/[.?!]\s*$/.test(w[0]) && /^(\/ )?[~("'“‘]*[가-힣]/.test(m.slice(w.index + w[0].length))) { end = w.index + w[0].length; break; } continue; } end = w.index; break; }
        if (end < 0) return { en: s, ko: '' };
        if (!end) return null;
        var a = s.slice(0, end), b = s.slice(end); m = /(?:^|\s)[~("'“‘]+\s*$/.exec(a); if (m && m.index) { a = s.slice(0, m.index); b = s.slice(m.index); }   // '~하는' · '(저는 …)' · '10달러'
        var why = /→\s*$/.test(a); a = a.replace(/\s*[→\/]?\s*$/, '').trim(); b = b.trim(); m = /^(.*(?:[a-z]{2}|\))[.?!])\s+([A-Z][\w-]*)$/.exec(a); if (m) { a = m[1]; b = m[2] + ' ' + b; }
        b = b.replace(/^\/\s*/, '');
        if (!/[A-Za-z]{2}|^I |[A-Z]|[ap]\.m\./.test(a) || /^pp?\.$/.test(a) || (!why && /^(이 )?(문장|표현|구조|패턴|형태|템플릿)[을를이가은는의과와]/.test(b))) return null;
        return { en: a, ko: b.replace(/^\((.*)\)$/, '$1') };
    }
    var plain = function (r) { return r.map(function (x) { return x[0]; }).join(''); };
    function cutRuns(runs, a, b) { var o = [], i = 0; runs.forEach(function (r) { var x = Math.max(a, i) - i, y = Math.min(b, i + r[0].length) - i; if (y > x) o.push([r[0].slice(x, y), r[1], r[2]]); i += r[0].length; }); return o; }
    // 밀린 굵게 지우기: 낱말 가운데서 시작 · 영어 낱말 가운데서 끝 · 긴 줄 끝에만 걸린 것 · 줄 전체가 굵은 긴 글
    function calm(runs, one) {
        var s = plain(runs), i = 0, W = /[A-Za-z0-9가-힣]/, all = runs.every(function (r) { return r[1] || !r[0].trim(); }), o = [];
        runs.forEach(function (r) {
            var a = i, b = i + r[0].length, k = r[1]; i = b;
            if (k && (all && (one || s.length > 32) || (a && W.test(s[a]) && W.test(s[a - 1])) || (b < s.length && /[A-Za-z]/.test(s[b]) && /[A-Za-z]/.test(s[b - 1])) || (a && b >= s.trimEnd().length && s.length > 30 && /[.?!]\s*$/.test(r[0])) || !W.test(r[0]))) k = 0;
            var l = o[o.length - 1]; if (l && l[1] === k && l[2] === r[2]) l[0] += r[0]; else o.push([r[0], k, r[2]]);
        });
        return o;
    }
    // 표: 칸마다 줄로 나눔 { t, ln:[{ runs, ko }] }
    function grid(rows) {
        return rows.map(function (r, ri) { return r.map(function (c) {
            if (/^\(병합\)$/.test(c.t)) return { ln: [] };
            var s = plain(c.runs), at = [], ln = [], m, re = / \/ (?=·|ex |- )| · (?=\S)|\s+(?=[①-⑳])/g; if (!ri) return { t: c.t, ln: [{ runs: c.runs, ko: '' }] };
            var a = 0; while ((m = re.exec(s))) { if (!m.index) continue; at.push([a, m.index]); a = m.index + m[0].length; } at.push([a, s.length]);
            at.forEach(function (x) {
                var t = s.slice(x[0], x[1]); if (!t.trim()) return;
                var ws = !/[.?!]/.test(t) && t.trim().split(/(?<=[가-힣)])\s+(?=[A-Za-z])/); if (ws && ws.length > 1 && ws.every(function (w) { var d = duo(w); return d && d.ko; })) return ws.forEach(function (w) { var d = duo(w); ln.push({ runs: [[d.en, 0, 0]], ko: d.ko }); });
                var k = t.search(/ \/ ["'“(~\[]*[가-힣]/), ps = t.split(' / ');
                if (ps.length > 1 && ps.every(function (p) { var d = duo(p); return d && d.ko && d.ko.length > 1; })) { var i = x[0]; return ps.forEach(function (p) { var d = duo(p), z = s.indexOf(d.en, i); ln.push({ runs: cutRuns(c.runs, z, z + d.en.length), ko: d.ko }); i += p.length + 3; }); }
                var pcs = t.trim().split(MORE); if (pcs.length > 1 && pcs.every(function (q) { return (duo(q) || {}).ko; })) { var i1 = x[0]; return pcs.forEach(function (q) { var d = duo(q), z = s.indexOf(d.en, i1); ln.push({ runs: cutRuns(c.runs, z, z + d.en.length), ko: d.ko }); i1 = z + d.en.length; }); }
                if (k > 0 && /[A-Za-z]/.test(t.slice(0, k)) && !/\($/.test(t.slice(0, k)) && !slot(t.slice(k + 3)) && !(duo(t) || {}).ko) return ln.push({ runs: cutRuns(c.runs, x[0], x[0] + k), ko: t.slice(k + 3).trim() });
                var d = duo(t); if (d && d.ko) { var z0 = s.indexOf(d.en, x[0]); return ln.push({ runs: cutRuns(c.runs, z0, z0 + d.en.length), ko: d.ko.replace(/^\/\s*/, '') }); }
                ln.push({ runs: cutRuns(c.runs, x[0], x[1]), ko: '' });
            });
            return { ln: ln };
        }); });
    }

    /* PART 2 부터: '36쪽' 줄 · '● 단계' 줄 · 나머지는 글 모양으로 판단 (제목 크기는 문서에서 들쭉날쭉이라 안 믿음) */
    var MORE = /(?<=[가-힣][.?!])\s+(?=["“]?[A-Z][A-Za-z',]*\s+[A-Za-z])/;
    var EDGE = /^(화면 \d|[①-⑳❶-❿]|Key Point|VOCA|Answer|제니쌤|Q\d*[. :]|Question \d|SET \d|유형 \d|테마 \d|🔍|🏆|✏️|●|\d+쪽|STEP \d)/;
    function line2(l, L, ix, A, S) {
        var t = l.t, m, add = A.add;
        if (l.hr) { A.card = null; S.voca = null; return; }
        if (l.rows) { A.card = null; S.voca = null; return A.st && add({ k: 'table', rows: grid(l.rows) }); }
        if (l.vid) { if (!A.st) return (S.vids = S.vids || []).push({ id: l.vid, t: l.name }); A.card = null; return add({ k: 'vid', id: l.vid, t: l.name }); }
        if (!t) return;
        if (/^>+$/.test(t) || /^\((PART \d 표지|교재 표기)/.test(t) || /^PART \d \| Q/.test(t)) return;
        if ((m = /^(\d+)쪽$/.exec(t))) { A.card = null; S.voca = null; S.page = +m[1]; if (A.sc) add({ k: 'page', n: S.page }); return; }
        var mp = MP.exec(t), M = mp && mp[1], raw = l.raw.replace(/^(\s*)>\s*/, '$1'), T = t.replace(/^>\s*/, '').replace(MP, '').trim(), hot = /\s*★\s*[가-힣]*빈출|\s*★중요!?/.exec(T), H = function (x) { return x.replace(/\s*★(최다 )?빈출|\s*★중요!?/g, '').replace(/^<(.*)>$/, '$1').trim(); };
        if ((m = /^●\s*(.+)$/.exec(T))) { S.voca = null; m = H(m[1]).replace(/^PART\s*\d\s*/, ''); if (A.st && A.st.name === m) { A.card = null; return; } A.step(m, S.page); if (S.vids) { A.st.vids = S.vids; S.vids = null; } if (M) A.sect('', M); return; }
        if (!A.st) return;
        var sect = function (x, n) { S.voca = null; A.card = null; A.sect(H(x), n); if (hot) A.sc.hot = 1; }, head = function (x) { S.voca = null; A.card = null; add({ k: 'h', t: H(x), mp3: M, hot: hot ? 1 : 0 }); };
        if ((m = /^((?:유형|테마) \d+) \| (.+)$/.exec(T))) { m[2] = m[2].replace(/\s*\(계속\)$/, ''); if (A.sc && A.sc.title === m[1] + ' · ' + H(m[2])) return; return sect(m[1] + ' · ' + m[2], M); }
        if ((m = /^SET (\d+)/.exec(T))) return sect('SET ' + m[1], M);
        if (/^✏️/.test(T)) return sect(T.replace(/^✏️\s*/, ''), M);
        if ((m = /^(Q(?:uestion )?\d+)\.\s*(준비 시간[^—(]*)?(?:—.*)?(\(사진[^)]*\))?$/.exec(T)) || (M && (m = /^(Q(?:uestion )?\d+)\.\s*(준비 시간[^—(]*)?/.exec(T)))) { sect(m[1] + '.' + (m[2] ? ' ' + m[2].trim() : ''), M); if (/사진 문제/.test(T)) add({ k: 'cap', t: '사진 문제 · 교재 사진을 보고' }); return; }
        if ((m = /^(\d)\.\s+(\S.*)$/.exec(T)) && T.length < 64 && !/[가-힣]다\.$|요\.$/.test(T) && !/_{3}/.test(T)) return sect(T);
        if ((m = /^Key Point #?(\d+)\s*\|?\s*(.*)$/.exec(T))) { S.voca = null; A.card = null; A.sect('', '', 'Key Point ' + m[1] + ' ' + m[2].slice(0, 14)); return add({ k: 'key', n: m[1], t: H(m[2]), hot: !!hot }); }
        // 상자들
        if ((m = /^(제니쌤의 [^·]*?(?:만능문장|과외))\s*(?:·\s*(.+))?$/.exec(T))) { S.voca = null; A.card = null; A.card = add({ k: 'blue', t: m[1], blocks: [] }); if (m[2]) body(m[2]); return; }
        if (/강의 노트$/.test(T) && T.length < 40) { S.voca = null; A.card = null; A.card = add({ k: 'note', t: T, blocks: [] }); return; }
        if ((m = /^제니쌤 Tip\s*(.*)$/.exec(T))) { S.voca = null; A.card = null; A.card = add({ k: 'tip', blocks: [] }); if (m[1]) body(m[1]); return; }
        if ((m = /^Answer:\s*(.+)$/.exec(T))) { S.voca = null; A.card = null; return add({ k: 'ans', t: m[1] }); }
        if ((m = /^VOCA\s*:?\s*(.*)$/.exec(T))) { A.card = null; var ws = m[1] ? m[1].split(' / ').map(split) : []; ws = ws.reduce(function (o, w) { var p = o[o.length - 1]; if (p && !p.ko) { p.en += ' / ' + w.en; p.ko = w.ko; } else o.push(w); return o; }, []); var vb = add({ k: 'voca', w: ws }); S.voca = m[1] ? null : vb; return; }
        if ((m = /^\+\s*([가-힣 ]+):\s*(.+)$/.exec(T))) { var ew = m[2].split(' / ').map(function (q) { return duo(q) || split(q); }); if (ew.every(function (w) { return w.en && w.ko; })) return add({ k: 'voca', nm: m[1], w: ew }); }
        if (S.voca) { var v = T.length < 70 && !/^[-·✓✔→]/.test(T) && !/[.?!]$/.test(T) && split(T); if (v && v.en && v.ko) { S.voca.w.push(v); return; } S.voca = null; }
        if (A.card && !stays()) A.card = null;
        // 작은 제목
        if ((m = /^화면 \d+ \((.*)\)$/.exec(T))) return add({ k: 'cap', t: T.replace(/TOEIC SPEAKING · /, '') });
        if (/^[🔍🏆]/u.test(T)) return head(T.replace(/^[🔍🏆]\s*/u, ''));
        if (/^[①-⑳❶-❿]/.test(T) && T.length < 64 && !/[다요]\.$/.test(T) && !/: .{16}/.test(T)) return head(T);
        if (M && T.length < 50) return head(T);
        if (l.h && !/[다요]\.$/.test(T) && T.length < 60 && !/^\(/.test(T)) return head(T);
        if (/^\(.*\)$/.test(T)) return add({ k: 'cap', t: T.replace(/QR.*$/, ')').replace(/\s*·\s*\)$/, ')') });
        body(T);

        // 상자 안에 남는 줄인지: 팁 = 첫 줄 뒤엔 점 · ex 줄만 · 만능문장 = 점 · → · 영어 줄 · 강의 노트 = 다음 표시까지
        function stays() {
            var c = A.card, n = c.blocks.length;
            if (c.k === 'note') return !EDGE.test(T) || /^[-·]/.test(T);
            if (c.k === 'tip') return !n || /^(-|·|ex )/.test(T) || (/^\s*>/.test(l.raw) && !!T);
            return !EDGE.test(T) && !/^(이유|예시|결론|서론|연결|의문사 만능패턴|마무리)/.test(T) && !/^(You|Do|Does|What|When|Which|If|Some|TOEIC) /.test(T) || !n;
        }
        function body(x) {
            if (/^<.*>$/.test(x)) return head(x);
            var inn = /^\s{2,}/.test(raw), dot = /^(?:[-·✓✔]\s*)+/.exec(x), z = dot ? x.slice(dot[0].length) : x, tg = '', m, d, ex = /^ex\s+/.exec(z); if (ex) z = z.slice(ex[0].length);
            if (/^Q\d+:|^STEP \d/.test(z)) return add({ k: 'p', runs: calm(l.runs) });
            if ((m = /^([QA]\d*)\s+(?=["'“(\[]*[A-Z_])/.exec(z)) && z.length > 8 && !/^A [a-z]/.test(z)) { tg = m[1]; z = z.slice(m[0].length); }
            else if ((m = /^(\d\d)\s+(?=[A-Z][a-z']+ )/.exec(z))) { tg = m[1]; z = z.slice(m[0].length); }
            else if ((m = /^((?:서론|연결 문장|이유 ?\d?|예시 ?\d?|결론|마무리|과거 경험|부연 설명|찬성|반대|파트\d \|? ?만능문장 ?[\d, ]+(?:변형)?))\s*:?\s+(?=["'“(\[]*[A-Z])/.exec(z))) { tg = m[1]; z = z.slice(m[0].length); }
            var ar = /^→\s*/.exec(z); if (ar) z = z.slice(ar[0].length);
            if (/ → [A-Za-z]/.test(z) && A.card && A.card.k === 'blue') return z.split(/ → (?=[A-Za-z])/).forEach(function (q, i) { body((i ? '→ ' : tg ? tg + ': ' : '') + q); });
            var pcs = z.split(MORE); if (pcs.length > 1 && pcs.every(function (q) { return (duo(q) || {}).ko; })) return pcs.forEach(function (q, i) { body((i ? '' : (dot ? '· ' : '') + (tg ? tg + ': ' : '') + (ar ? '→ ' : '')) + q); });
            if (ex || !inn) { var ps = z.split(' / '); if (ps.length > 1 && ps.every(function (q) { var e = duo(q); return e && e.ko && e.en.length < 70; })) return add({ k: 'words', w: ps.map(function (q) { return duo(q); }) }); }
            d = duo(z); var strong = d && (!d.ko || /[.?!,~)\]"”:]$/.test(d.en) || /_{3}/.test(d.en) || d.en.split(/\s+/).length > 2 || dot || ex);
            if (d && strong && !(A.card && A.card.k === 'note' && !inn && !dot && !ex)) {
                var k = l.t.indexOf(d.en), off = l.raw.indexOf(d.en), R = off >= 0 ? calm(cutRuns(l.runs, off, off + d.en.length), 1) : [[d.en, 0, 0]], last = prev();
                if (!d.ko && !tg && !ex && !ar && !dot && d.en.length > 100) return add({ k: 'pass', runs: R, ko: '' });
                return add({ k: 'ex', runs: R, ko: d.ko.replace(/^→\s*/, ''), tg: tg, dot: dot ? 1 : 0, ex: ex || (inn && !tg) ? 1 : 0, ar: ar ? 1 : 0 });
            }
            // 앞 영어의 해석 줄 (영어 여러 줄 뒤에 해석이 같은 수로 오면 차례로)
            if (!dot && !ar && !tg && !/^[①-⑳❶-❿]/.test(z) && HAN.test(z.charAt(/^["'“(]/.test(z) ? 1 : 0))) {
                var bx = A.card ? A.card.blocks : A.sc ? A.sc.blocks : [], pend = []; for (var i = bx.length - 1; i >= 0 && (bx[i].k === 'ex' || bx[i].k === 'pass') && !bx[i].ko; i--) pend.unshift(bx[i]);
                if (S.pend) { var nx = S.pend.shift(); if (!S.pend.length) S.pend = null; if (nx && !nx.ko) { nx.ko = z; return; } }
                if (pend.length && /[.?!),]["'”]?$/.test(z) && z.length < pend.reduce(function (a, b) { return a + plain(b.runs).length; }, 0) * .9 + 14) {
                    for (var c = 1, q = ix + 1; q < L.length && c < pend.length && L[q].t && HAN.test(L[q].t.charAt(0)) && /[.?!]$/.test(L[q].t); q++) c++;
                    if (pend.length > 1 && c === pend.length) { S.pend = pend.slice(1); pend[0].ko = z; } else pend[pend.length - 1].ko = z; return;
                }
            }
            S.pend = null;
            var rr = [[(ar ? '→ ' : '') + (tg ? tg + ' ' : '') + z, 0, 0]], o2 = l.raw.indexOf(z); if (o2 >= 0 && !ar && !tg) rr = calm(cutRuns(l.runs, o2, o2 + z.length));
            var short = !dot && !ar && z.length < 32 && !/[.?!]$/.test(z), nt = A.card && A.card.k === 'note' && !inn && !dot && z.length < 48;
            if (short && !inn || nt) return add({ k: 'b', runs: [[plain(rr), 0, 0]] });
            add({ k: dot || ar || (inn && !A.card) ? 'li' : 'p', runs: rr });
        }
        function prev() { var b = A.card ? A.card.blocks : A.sc && A.sc.blocks; return b && b[b.length - 1]; }
    }
    function trimEx(runs) {   // 'ex 영어. 한국어' → 영어 조각 · 뜻
        var s = runs.map(function (r) { return r[0]; }).join(''), a = /^\s*ex\s+/.exec(s)[0].length, k = s.slice(a).search(/\s+~?[가-힣]/), b = k < 0 ? s.length : a + k, o = [], i = 0;
        runs.forEach(function (r) { var x = Math.max(a, i) - i, y = Math.min(b, i + r[0].length) - i; if (y > x) o.push([r[0].slice(x, y), r[1], r[2]]); i += r[0].length; });
        return { runs: o, ko: s.slice(b).trim() };
    }

    /* ---------------- 단어장 (뜻 찾기) ---------------- */
    function dict(b) {
        var o = {}, put = function (w, m) { w = w.toLowerCase().trim(); if (w && m && !o[w]) o[w] = m; };
        b.pocket.filter(function (s) { return s.kind === 'words'; }).forEach(function (s) { s.groups.forEach(function (g) { g.rows.forEach(function (r) { put(r.en[0], r.ko); var a = r.en[0].split(/\s*\/\s*/), k = r.ko.split(/\s*\/\s*/); if (a.length > 1) a.forEach(function (x, i) { put(x, k[i] || r.ko); }); }); }); });
        b.main.forEach(function (p) { p.steps.forEach(function (s) { s.secs.forEach(function (c) { c.blocks.forEach(function (x) { if (x.w) x.w.forEach(function (y) { put(y.en, y.ko); }); }); }); }); });
        return o;
    }

    /* ---------------- 불러오기 ---------------- */
    var book = null;
    function local() { if (book) return book; try { var j = JSON.parse(localStorage.getItem(LS) || 'null'); if (j && j.ver === VER) { book = ready(j); return book; } } catch (e) {} return null; }
    function ready(j) {
        j.dict = dict(j);
        j.pocket.forEach(function (s) { var all = []; s.groups.forEach(function (g) { g.rows.forEach(function (r) { if (r.au) { EnAudio.text(r.au, r.en.join(' ')); all.push({ en: r.en.join(' '), ko: r.ko }); } }); }); if (s.mp3) EnAudio.text(s.mp3 + '*', all); });
        return j;
    }
    function docs(G) {
        return G.api(G.URL.drive + 'files?pageSize=100&orderBy=modifiedTime desc&fields=files(id,name,mimeType,modifiedTime,parents)&q=' + encodeURIComponent("name contains '시계토끼' and mimeType = 'application/vnd.google-apps.document' and trashed = false")).then(function (j) {
            var fs = (j.files || []).filter(function (f) { return /원문/.test(f.name); });
            return { pocket: fs.find(function (f) { return /포켓북/.test(f.name); }), main: fs.filter(function (f) { return /이론/.test(f.name); }) };
        });
    }
    function load(cb) {
        var have = local(), G = window.GDrive; if (have) cb(have, false);
        if (!G || !G.connected()) { if (!have) cb(null, false, ''); return; }
        docs(G).then(function (d) {
            if (!d.pocket && !d.main.length) throw new Error('드라이브에서 책 원문 문서를 못 찾았어요');
            var mt = (d.pocket ? d.pocket.modifiedTime : '') + '|' + d.main.map(function (f) { return f.id + f.modifiedTime; }).sort().join('|');
            if (have && have.mt === mt) return;
            var get = function (f) { return f ? G.exportAs(f.id, 'text/html').then(lines) : Promise.resolve([]); }, dir = ((d.pocket || d.main[0]).parents || [])[0];
            return Promise.all([get(d.pocket), Promise.all(d.main.map(get)).then(function (a) { return [].concat.apply([], a); }), dir ? G.list(dir).catch(function () { return []; }) : []]).then(function (r) {
                var v = r[2].filter(function (f) { return /^video\//.test(f.mimeType); }), vid = function (re) { var f = v.find(function (x) { return re.test(x.name); }); return f ? { id: f.id, name: f.name.replace(/\.\w+$/, '') } : null; };
                var j = { ver: VER, mt: mt, pocket: pocket(r[0]), main: main(r[1]), vids: { pocket: vid(/포켓북/), main: vid(/STEP\s*1|파트별/) } };
                try { localStorage.setItem(LS, JSON.stringify(j).replace(/,0,0\]/g, ']')); } catch (e) {}
                book = ready(j); cb(book, !!have);
            });
        }).catch(function (e) { console.warn('[book-data]', e); if (!have) cb(null, false, e.message || '원문을 못 읽었어요'); });
    }
    window.EnBook = { load: load, local: local, _parse: function (a, b, c) { return ready({ ver: VER, mt: 'x', pocket: pocket(lines(a)), main: main(lines(b).concat(c ? lines(c) : [])), vids: {} }); } };
})();
