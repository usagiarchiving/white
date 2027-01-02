/* NovelAI 그림 ↔ 구글 시트 (window.NaiSheet · nai.js 가 씀 · 화면 없음)
 *   시트 = 드라이브에서 이름으로 찾음 (주소를 공개 저장소에 안 적음) · 로그인 = category/english/gdrive.js (내 구글 계정 · 시트는 비공개 그대로)
 *   열은 자리가 아니라 첫 줄 이름으로 찾음 (탭 · 줄 · 새 열이 늘어도 됨): 사진 · 설정값 · 작태 · 베이스프롬 · 네거프롬 · 캐릭터 프롬 · 그외 (+ 있으면 ID)
 *   줄 이름표(tag) = '그외' 칸의 첫 #태그, 없으면 'ID' 열 (# 은 있어도 없어도 같음) · '사진파일' 열(드라이브 주소 · id)이 있으면 그 원본을 씀 (#PK-… #NM-… · 사이트에서 올린 것 #UP-…)
 *   캐릭터 프롬 = 프롬프트 + '(캐릭터 네거) …' · 여러 명이면 사이에 --- 한 줄
 *   시트에 얹은 사진은 Sheets API 로 안 나와서 xlsx 로 받아 그 줄 사진을 꺼냄 (10MB 까지)
 *   메타데이터: NovelAI PNG 글자 칸 → 없으면 투명도에 숨긴 것(stealth) → JPG · WEBP 안의 JSON
 */
(function () {
    'use strict';
    if (window.NaiSheet) return;
    var BOOK = 'AI 생성 이미지 모음', ARTS = '작태 모음', XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    var COLS = { set: '설정값', art: '작태', prompt: '베이스프롬', neg: '네거프롬', chars: '캐릭터프롬', memo: '그외' }, TAG = /#[^\s#]*\d[^\s#]*/;
    var flat = function (s) { return String(s == null ? '' : s).replace(/\s+/g, ''); }, trim = function (s) { return String(s == null ? '' : s).replace(/\r\n?/g, '\n').trim(); };

    /* ---------- zip (xlsx · 그림 묶음) ---------- */
    async function unzip(blob) {
        var n = blob.size, tail = new Uint8Array(await blob.slice(Math.max(0, n - 65557)).arrayBuffer()), i = tail.length - 22, v = new DataView(tail.buffer);
        while (i >= 0 && v.getUint32(i, true) !== 0x06054b50) i--;
        if (i < 0) throw new Error('압축 파일을 못 읽었어요');
        var cnt = v.getUint16(i + 10, true), size = v.getUint32(i + 12, true), at = v.getUint32(i + 16, true), out = [];
        if (at === 0xffffffff) throw new Error('4GB 넘는 압축 파일은 못 읽어요');
        var c = new Uint8Array(await blob.slice(at, at + size).arrayBuffer()), d = new DataView(c.buffer), p = 0;
        for (; cnt-- && p + 46 <= c.length;) {
            var nl = d.getUint16(p + 28, true), raw = c.subarray(p + 46, p + 46 + nl);
            out.push({ name: new TextDecoder().decode(raw), how: d.getUint16(p + 10, true), len: d.getUint32(p + 20, true), at: d.getUint32(p + 42, true) });
            p += 46 + nl + d.getUint16(p + 30, true) + d.getUint16(p + 32, true);
        }
        return out.map(function (e) {
            e.blob = async function () {
                var h = new DataView(await blob.slice(e.at, e.at + 30).arrayBuffer()), s = e.at + 30 + h.getUint16(26, true) + h.getUint16(28, true), b = blob.slice(s, s + e.len);
                if (e.how === 0) return b;
                if (e.how !== 8) throw new Error('이 압축 방식은 못 읽어요');
                return new Response(b.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
            };
            return e;
        });
    }

    /* ---------- 메타데이터 ---------- */
    var u8 = function (b) { return new TextDecoder().decode(b); };
    async function inflate(b, how) { return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream(how))).arrayBuffer()); }
    async function pngText(b) {
        var v = new DataView(b.buffer, b.byteOffset, b.length), o = {}, i = 8, n, t, d, z, k, j;
        for (; i + 12 <= b.length; i += n + 12) {
            n = v.getUint32(i); t = u8(b.subarray(i + 4, i + 8)); d = b.subarray(i + 8, i + 8 + n);
            if (t === 'IEND') break;
            if (!/^(tEXt|iTXt|zTXt)$/.test(t)) continue;
            z = d.indexOf(0); k = u8(d.subarray(0, z));
            if (t === 'tEXt') d = d.subarray(z + 1);
            else if (t === 'zTXt') d = await inflate(d.subarray(z + 2), 'deflate');
            else { var zip = d[z + 1]; j = d.indexOf(0, z + 3); j = d.indexOf(0, j + 1); d = d.subarray(j + 1); if (zip) d = await inflate(d, 'deflate'); }
            o[k] = u8(d);
        }
        return o;
    }
    // 투명도 맨 끝 비트에 세로로 적힌 것 (사진 앱 · 메신저가 글자 칸을 지워도 PNG 그대로면 남음)
    async function stealth(px, w, h) {
        var at = 0, read = function (n) { var o = new Uint8Array(n); for (var i = 0; i < n * 8; i++, at++) { var x = Math.floor(at / h), y = at % h; o[i >> 3] |= (px[(y * w + x) * 4 + 3] & 1) << (7 - (i & 7)); } return o; };
        if (w * h < 400) return null;
        var m = u8(read(15)); if (m !== 'stealth_pngcomp' && m !== 'stealth_pnginfo') return null;
        var n = new DataView(read(4).buffer).getUint32(0) / 8; if (!(n > 0 && n * 8 <= w * h - at)) return null;
        var d = read(n); if (m === 'stealth_pngcomp') d = await inflate(d, 'gzip');
        return JSON.parse(u8(d));
    }
    // 글 속에서 NovelAI 것 같은 JSON 하나
    function dig(s) {
        var at = s.search(/\\?"(?:v4_prompt|Comment|noise_schedule|uc)\\?"/); if (at < 0) return null;
        for (var i = s.lastIndexOf('{', at), tries = 0; i >= 0 && tries < 40; i = s.lastIndexOf('{', i - 1), tries++) {
            for (var j = i, depth = 0, str = false; j < s.length; j++) {
                var c = s[j];
                if (str) { if (c === '\\') j++; else if (c === '"') str = false; }
                else if (c === '"') str = true; else if (c === '{') depth++; else if (c === '}' && !--depth) break;
            }
            try { var o = JSON.parse(s.slice(i, j + 1)); if (o.Comment || o.prompt != null || o.v4_prompt) return o; } catch (e) {}
            if (!i) break;
        }
        return null;
    }
    // 파일 → NovelAI 칸 { model, art:'', prompt, neg, chars, set, seed } 또는 null
    function norm(o) {
        if (!o) return null;
        var c = o.Comment, src = trim(o.Source);
        try { if (typeof c === 'string') c = JSON.parse(c); } catch (e) { c = null; }
        c = c || (o.v4_prompt || o.seed != null || o.uc != null ? o : null); if (!c) return null;
        var vp = c.v4_prompt && c.v4_prompt.caption || {}, vn = (c.v4_negative_prompt && c.v4_negative_prompt.caption) || {}, nc = vn.char_captions || [];
        var num = function (k, d) { return typeof c[k] === 'number' && isFinite(c[k]) ? c[k] : d; };
        return { model: src || trim(o.Software), prompt: trim(vp.base_caption || c.prompt || o.Description), neg: trim(vn.base_caption || c.uc),
            chars: (vp.char_captions || []).map(function (x, i) { return { p: trim(x.char_caption), n: trim(nc[i] && nc[i].char_caption) }; }).filter(function (x) { return x.p; }),
            seed: num('seed'), set: { w: num('width'), h: num('height'), steps: num('steps'), scale: num('scale'), rescale: num('cfg_rescale', 0), sampler: trim(c.sampler), noise: trim(c.noise_schedule) } };
    }
    async function meta(blob, px) {   // px = async () → { data, width, height }
        var b = new Uint8Array(await blob.arrayBuffer()), m = null;
        try { if (b[0] === 0x89 && b[1] === 0x50) m = norm(await pngText(b)) || norm(await px().then(function (i) { return stealth(i.data, i.width, i.height); })); } catch (e) { console.warn('[nai] 메타데이터', e); }
        if (!m && b[0] !== 0x89) { m = norm(dig(u8(b))) || norm(dig(u8(b.filter(function (x) { return x; })))); if (!m) try { m = norm(await px().then(function (i) { return stealth(i.data, i.width, i.height); })); } catch (e) {} }
        return m;
    }

    /* ---------- 작태 ↔ 베이스프롬 나누기 ---------- */
    var bare = function (s) { return String(s).replace(/^[\s{}\[\]|,]+|[\s{}\[\]|,]+$/g, '').replace(/^artist\s*:\s*/i, '').replace(/^-?[\d.]+::|::$/g, '').replace(/\\/g, '').trim().toLowerCase().replace(/[\s_]+/g, ' '); };
    // 프롬프트 → 조각 { raw, tags } · raw 를 이으면 원래 글 그대로 · 1.2::a, b:: 는 한 덩어리
    function pieces(s) {
        var out = [], i = 0, m;
        while (i < s.length) {
            var rest = s.slice(i);
            if ((m = /^\s*-?\d*\.?\d+::([\s\S]*?)::[|]*[ \t]*,?[ \t]*/.exec(rest))) { out.push({ raw: m[0], tags: m[1].split(',') }); i += m[0].length; continue; }
            for (var j = 0, deep = 0; j < rest.length; j++) {
                var c = rest[j];
                if (c === '{' || c === '[') deep++; else if (c === '}' || c === ']') deep--;
                else if (deep <= 0 && (c === ',' || c === '\n')) { j++; break; }
                else if (j && /\s/.test(rest[j - 1]) && /^-?\d*\.?\d+::/.test(rest.slice(j))) break;
            }
            out.push({ raw: rest.slice(0, j), tags: rest.slice(0, j).split(',') }); i += j;
        }
        return out;
    }
    function split(prompt, known) {
        var art = [], base = '';
        pieces(prompt).forEach(function (x) {
            var t = x.tags.filter(function (y) { return bare(y); });
            if (t.length && (t.some(function (y) { return /artist\s*:/i.test(y); }) || t.every(function (y) { return known && known.has(bare(y)); }))) { art.push(x.raw.trim().replace(/,\s*$/, '')); if (/\n\s*$/.test(x.raw)) base += '\n'; }
            else base += x.raw;
        });
        return { art: art.join(', '), prompt: trim(base.replace(/^[\s,|]+/, '')) };
    }
    // 아는 작가 = 작태 칸에 나온 이름 (베이스프롬에도 나오는 낱말은 뺌) + '작태 모음' 시트 작태이름
    function artists(items, ids) {
        var a = new Set(ids || []), no = new Set(), each = function (s, f) { pieces(s || '').forEach(function (x) { x.tags.forEach(function (t) { var k = bare(t); if (k.length > 2) f(k); }); }); };
        items.forEach(function (x) { if (x.art) each(x.prompt, function (k) { no.add(k); }); });
        items.forEach(function (x) { each(x.art, function (k) { if (!no.has(k)) a.add(k); }); });
        return a;
    }

    /* ---------- 줄 ↔ 기록 ---------- */
    function cells(x) {
        var s = x.set || {}, L = [['모델', x.model], ['크기', s.w && s.h ? s.w + 'x' + s.h : ''], ['시드', x.seed], ['스텝', s.steps], ['CFG', s.scale], ['CFG Rescale', s.rescale], ['샘플러', s.sampler], ['노이즈', s.noise]];
        return { set: L.filter(function (r) { return r[1] != null && r[1] !== ''; }).map(function (r) { return r.join(': '); }).join('\n'), art: trim(x.art), prompt: trim(x.prompt), neg: trim(x.neg),
            chars: (x.chars || []).map(function (c) { return trim(c.p) + (trim(c.n) ? '\n\n(캐릭터 네거) ' + trim(c.n) : ''); }).join('\n\n---\n\n'), memo: trim((x.tag || '') + '\n' + (x.memo || '')) };
    }
    function parse(c, id) {
        var g = {}, memo = trim(c.memo), tag = (TAG.exec(memo) || [''])[0] || (trim(id) ? '#' + trim(id).replace(/^#/, '') : ''), num = function (k) { var v = parseFloat(g[k]); return isFinite(v) ? v : undefined; }, sz;
        trim(c.set).split('\n').forEach(function (l) { var i = l.indexOf(':'); if (i > 0) g[flat(l.slice(0, i)).toLowerCase()] = l.slice(i + 1).trim(); });
        sz = /(\d+)\s*[x×]\s*(\d+)/i.exec(g['크기'] || '') || [];
        return { tag: tag, memo: trim(memo.indexOf(tag) === 0 ? memo.slice(tag.length) : memo), model: g['모델'] || '', art: trim(c.art), prompt: trim(c.prompt), neg: trim(c.neg),
            chars: trim(c.chars) ? trim(c.chars).split(/\n\s*-{3,}\s*\n/).map(function (b) { var p = b.split(/\(캐릭터 네거\)/); return { p: trim(p[0]), n: trim(p.slice(1).join(' ')) }; }) : [],
            seed: num('시드'), set: { w: +sz[1] || undefined, h: +sz[2] || undefined, steps: num('스텝'), scale: num('cfg'), rescale: num('cfgrescale'), sampler: g['샘플러'] || '', noise: g['노이즈'] || '' } };
    }
    var same = function (a, b) {   // a = 기록 · b = 시트 줄 (시트에 크기가 없으면 크기는 안 견줌)
        if (a.set && !(b.set && b.set.w)) a = Object.assign({}, a, { set: Object.assign({}, a.set, { w: 0, h: 0 }) });
        a = cells(a); b = cells(b); return Object.keys(a).every(function (k) { return a[k] === b[k]; }); };

    /* ---------- 시트 ---------- */
    var S = function () { return window.GDrive.URL.sheets + 'spreadsheets/'; }, q1 = function (t) { return "'" + t.replace(/'/g, "''") + "'"; }, col = function (n) { var s = ''; for (n++; n; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; };
    async function find(name) {
        var q = encodeURIComponent("mimeType = 'application/vnd.google-apps.spreadsheet' and name = '" + name + "' and trashed = false");
        var j = await window.GDrive.api(window.GDrive.URL.drive + 'files?q=' + q + '&orderBy=modifiedTime desc&fields=files(id,webViewLink)&pageSize=5&supportsAllDrives=true&includeItemsFromAllDrives=true');
        return (j.files || [])[0] || null;
    }
    async function tabs(id) {
        var j = await window.GDrive.api(S() + id + '?fields=sheets.properties(title,sheetType)'), t = (j.sheets || []).map(function (s) { return s.properties; }).filter(function (s) { return !s.sheetType || s.sheetType === 'GRID'; }).map(function (s) { return s.title; });
        var v = await window.GDrive.api(S() + id + '/values:batchGet?' + t.map(function (x) { return 'ranges=' + encodeURIComponent(q1(x)); }).join('&'));
        return t.map(function (x, i) { var rows = v.valueRanges[i].values || []; return { title: x, head: (rows[0] || []).map(flat), rows: rows.slice(1) }; });
    }
    async function read() {
        var f = await find(BOOK); if (!f) throw Object.assign(new Error('이 구글 계정에서 ‘' + BOOK + '’ 시트가 안 보여요'), { nosheet: 1 });
        var T = await tabs(f.id), out = { id: f.id, link: f.webViewLink, rows: [], poses: [], tab: null, bare: 0 };
        T.forEach(function (t) {
            var at = function (n) { return t.head.indexOf(flat(n)); };
            if (at('작태') >= 0 && at('베이스프롬') >= 0) {
                var id = t.head.findIndex(function (h) { return /^id$/i.test(h); }); if (!out.tab) out.tab = { title: t.title, head: t.head, id: id };
                t.rows.forEach(function (r, i) {
                    var c = {}; Object.keys(COLS).forEach(function (k) { c[k] = r[at(COLS[k])]; });
                    if (!Object.keys(c).some(function (k) { return trim(c[k]); })) return;
                    var x = parse(c, id >= 0 ? r[id] : ''); x.at = t.title + '!' + (i + 2); x.file = (/[-\w]{20,}/.exec(at('사진파일') >= 0 ? r[at('사진파일')] || '' : '') || [''])[0]; if (x.tag) out.rows.push(x); else out.bare++;
                });
            } else if (at('프롬프트') >= 0 && at('이름') >= 0) t.rows.forEach(function (r) { var g = function (n) { return trim(r[at(n)]); }; if (g('프롬프트') && g('이름')) out.poses.push({ k: [g('분류'), g('종류')].filter(Boolean).join(' · '), name: g('이름'), p: g('프롬프트'), memo: g('메모') }); });
        });
        var ks = out.poses.map(function (x) { return x.k; }); out.poses = out.poses.map(function (x, i) { return [ks.indexOf(x.k), i, x]; }).sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; }).map(function (x) { return x[2]; });   // 같은 종류끼리
        if (!out.tab) throw new Error('시트 첫 줄에서 작태 · 베이스프롬 칸을 못 찾았어요');
        return out;
    }
    // '작태 모음' 의 작태이름(artist:…) 칸만 (사진 탭은 안 읽음) → 작가 이름들
    async function artNames() {
        var f = await find(ARTS), out = []; if (!f) return out;
        var T = ((await window.GDrive.api(S() + f.id + '?fields=sheets.properties(title,sheetType)')).sheets || []).map(function (s) { return s.properties; }).filter(function (s) { return !s.sheetType || s.sheetType === 'GRID'; }).map(function (s) { return s.title; });
        var H = (await window.GDrive.api(S() + f.id + '/values:batchGet?' + T.map(function (t) { return 'ranges=' + encodeURIComponent(q1(t) + '!1:1'); }).join('&'))).valueRanges;
        for (var i = 0; i < T.length; i++) {
            var n = ((H[i].values || [])[0] || []).map(flat).indexOf('작태이름'); if (n < 0) continue;
            ((await window.GDrive.api(S() + f.id + '/values/' + encodeURIComponent(q1(T[i]) + '!' + col(n) + '2:' + col(n)))).values || []).forEach(function (r) { var k = bare(r[0] || ''); if (k.length > 2) out.push(k); });
        }
        return out;
    }
    // 줄에 얹은 사진 → { '탭!줄': async () → Blob }
    async function pictures(id) {
        var z = {}, out = {}; (await unzip(await window.GDrive.exportBlob(id, XLSX))).forEach(function (e) { z[e.name] = e; });
        var xml = async function (n) { return z[n] ? new DOMParser().parseFromString(await (await z[n].blob()).text(), 'text/xml') : null; };
        var all = function (d, n) { return d ? Array.from(d.getElementsByTagNameNS('*', n)) : []; }, attr = function (e, n) { var a = Array.from(e.attributes).find(function (x) { return x.localName === n; }); return a ? a.value : ''; };
        var rels = async function (n) { var i = n.lastIndexOf('/'), o = {}; all(await xml(n.slice(0, i) + '/_rels' + n.slice(i) + '.rels'), 'Relationship').forEach(function (r) { o[r.getAttribute('Id')] = new URL(r.getAttribute('Target'), 'http://x/' + n).pathname.slice(1); }); return o; };
        var wr = await rels('xl/workbook.xml');
        for (var s of all(await xml('xl/workbook.xml'), 'sheet')) {
            var path = wr[Array.from(s.attributes).find(function (x) { return x.prefix === 'r'; }).value], sr = await rels(path);
            for (var d of all(await xml(path), 'drawing')) {
                var dp = sr[attr(d, 'id')], dr = await rels(dp), doc = await xml(dp);
                all(doc, 'oneCellAnchor').concat(all(doc, 'twoCellAnchor')).forEach(function (a) {
                    var b = all(a, 'blip')[0], r = all(a, 'row')[0], e = b && z[dr[attr(b, 'embed')]]; if (!e || !r) return;
                    var k = s.getAttribute('name') + '!' + (+r.textContent + 1); if (!out[k]) out[k] = e.blob;
                });
            }
        }
        return out;
    }
    // 새 줄 하나 (맨 아래 · 글은 그대로 RAW · 사진 칸은 드라이브 원본 링크)
    async function append(sheet, x, link) {
        var t = sheet.tab, c = cells(x), row = t.head.map(function (h, i) { var k = Object.keys(COLS).find(function (y) { return COLS[y] === h; }); return i === t.id ? x.tag.replace(/^#/, '') : h === '사진파일' ? link || '' : k ? c[k] : ''; });
        var r = await window.GDrive.api(S() + sheet.id + '/values/' + encodeURIComponent(q1(t.title) + '!A1:' + col(t.head.length - 1) + '1') + ':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS', { method: 'POST', body: { values: [row] } });
        var at = /!\$?([A-Z]+)\$?(\d+)/.exec(r.updates && r.updates.updatedRange || ''), p = t.head.indexOf('사진');
        if (!at || at[1] !== 'A') throw new Error('시트에 엉뚱한 칸으로 들어갔어요 · 맨 아래 줄을 봐 주세요');
        if (link && p >= 0) await window.GDrive.api(S() + sheet.id + '/values/' + encodeURIComponent(q1(t.title) + '!' + col(p) + at[2]) + '?valueInputOption=USER_ENTERED', { method: 'PUT', body: { values: [['=HYPERLINK("' + link.replace(/"/g, '') + '","사진 열기")']] } }).catch(function (e) { console.warn('[nai] 사진 링크', e); });
    }
    window.NaiSheet = { unzip: unzip, meta: meta, split: split, artists: artists, cells: cells, parse: parse, same: same, read: read, artNames: artNames, pictures: pictures, append: append };
})();
