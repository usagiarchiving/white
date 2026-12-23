/* ==========================================================================
   book-data.js — 책 원문 읽기 (시계토끼 포켓북 · 메인 책) · window.EnBook
   --------------------------------------------------------------------------
   · 원문은 구글 드라이브 문서 두 개 ('… 포켓북 (원문)' · '… 이론 (원문)') — 이 저장소는 공개라 책 글은 여기 안 둠. 로그인한 기기가 직접 읽고(HTML 로 내보내기) 이 기기에만 기억 (localStorage en_book)
   · 문서를 고치거나 PART 를 더 넣으면 다음에 열 때 알아서 새로 그림 (modifiedTime 비교)
   · load(cb): 기억해 둔 것으로 바로 cb(book) → 새 글이면 한 번 더 cb(book, true) · 연결 전 · 실패 = cb(null, false, 오류)
     book = { pocket:[섹션], main:[파트], vids:{ pocket, main }, dict:{낱말: 뜻} }
       포켓북 섹션 { part, sub, title, pages:[], mp3, kind:'words'|'rows'|'tpl'|'pat', groups:[{ name, rows:[{ n, key, au, tag, en:[], ko, full, head }] }] }
       메인 { part, title, steps:[{ name, secs:[{ id, title, mp3, blocks:[…] }] }] }
   ========================================================================== */
(function () {
    if (window.EnBook) return;
    var E = window.EnStudy, LS = 'en_book', VER = 4;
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
    function main(L) {
        // 한 소제목이 표에 갈려 나간 것 ('… 연습해 보' + '세요.') 붙이기
        for (var i = 0; i < L.length; i++) if (L[i].h && /^세요\.?$/.test(L[i].t)) { for (var j = i - 1; j >= 0; j--) if (L[j].h && L[j].t) { L[j].t += L[i].t; break; } L[i].t = ''; L[i].runs = []; }
        var parts = [], P = null, st = null, sc = null, card = null, cardGap = false, qz = false, used = {};
        function step(name, page) { st = { name: name, page: page, secs: [] }; P.steps.push(st); sc = null; card = null; qz = false; }
        function sect(title, mp3, tag) { var id = P.part + '|' + st.name + '|' + (tag || title) + (mp3 ? '|' + mp3 : ''); used[id] = (used[id] || 0) + 1; sc = { id: id + (used[id] > 1 ? '|' + used[id] : ''), title: title, mp3: mp3 || '', blocks: [] }; st.secs.push(sc); card = null; }
        function add(b) { if (!sc) sect('', ''); (card ? card.blocks : sc.blocks).push(b); return b; }
        L.forEach(function (l) {
            var t = l.t, m;
            if ((m = /^PART\s*(\d)\s*·\s*Q\s*(\d+(?:\s*-\s*\d+)?)\s+(.*)$/.exec(t)) && l.h === 1) { var nm = /\(([^)]*[가-힣][^)]*)\)/.exec(m[3]); P = { part: +m[1], title: 'PART ' + m[1] + ' · Q' + m[2].replace(/\s/g, '') + ' ' + (nm ? nm[1] : m[3]), en: m[3].replace(/\s*\([^)]*\)/, ''), steps: [] }; parts.push(P); st = sc = card = null; return; }
            if (!P) return;
            if (l.hr) { card = null; return; }
            if (l.h && (m = /^PART\s*\d\s+(.+?)\s*·\s*(\d+)쪽/.exec(t))) { if (st && st.name === m[1]) { card = null; add({ k: 'page', n: +m[2] }); } else step(m[1], +m[2]); return; }
            if (!st) return;
            if (l.rows) { add({ k: 'table', rows: l.rows.map(function (r) { return r.map(function (c) { return { runs: c.runs, t: c.t }; }); }) }); return; }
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
        return parts;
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
            return { pocket: fs.find(function (f) { return /포켓북/.test(f.name); }), main: fs.find(function (f) { return /이론/.test(f.name); }) };
        });
    }
    function load(cb) {
        var have = local(), G = window.GDrive; if (have) cb(have, false);
        if (!G || !G.connected()) { if (!have) cb(null, false, ''); return; }
        docs(G).then(function (d) {
            if (!d.pocket && !d.main) throw new Error('드라이브에서 책 원문 문서를 못 찾았어요');
            var mt = (d.pocket ? d.pocket.modifiedTime : '') + '|' + (d.main ? d.main.modifiedTime : '');
            if (have && have.mt === mt) return;
            var get = function (f) { return f ? G.exportAs(f.id, 'text/html').then(lines) : Promise.resolve([]); }, dir = ((d.pocket || d.main).parents || [])[0];
            return Promise.all([get(d.pocket), get(d.main), dir ? G.list(dir).catch(function () { return []; }) : []]).then(function (r) {
                var v = r[2].filter(function (f) { return /^video\//.test(f.mimeType); }), vid = function (re) { var f = v.find(function (x) { return re.test(x.name); }); return f ? { id: f.id, name: f.name.replace(/\.\w+$/, '') } : null; };
                var j = { ver: VER, mt: mt, pocket: pocket(r[0]), main: main(r[1]), vids: { pocket: vid(/포켓북/), main: vid(/STEP\s*1|파트별/) } };
                try { localStorage.setItem(LS, JSON.stringify(j)); } catch (e) {}
                book = ready(j); cb(book, !!have);
            });
        }).catch(function (e) { console.warn('[book-data]', e); if (!have) cb(null, false, e.message || '원문을 못 읽었어요'); });
    }
    window.EnBook = { load: load, local: local, _parse: function (a, b) { return ready({ ver: VER, mt: 'x', pocket: pocket(lines(a)), main: main(lines(b)), vids: {} }); } };
})();
