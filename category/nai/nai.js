/* NovelAI 그림 (#nai · hasion.love/nai)
 *   뽑기: 부탁 한 줄을 잠가서 저장(st 'wait') → nai.yml 을 부름 (입력값 없음) → 봇(nai.py)이 한 장씩 뽑아 저장 → live 로 저절로 바뀜
 *   브라우저는 NovelAI 를 직접 부르지 않음 (토큰은 GitHub Secrets 에만)
 *   기록 data/nai.json { items: [ 오래된 것부터
 *          { id, at, st: wait|done|error, src: site|duet, art(작태), prompt, chars: [{ p, n }], neg, set: { w, h, steps, scale, rescale, sampler, noise }, seed, from(고쳐 뽑은 원래 그림 id), img, th(작은 것), done, err } ],
 *        combos: [{ id, name, art }] }   · 그림 data/images/nai/<달>/<id>.webp
 *   둘 다 그림 저장소 white-nai-<번호> 로 감 (data/stores.json 길 · ghdb 가 알아서 · 잠김) · 값 범위 확인은 nai.py clean()
 */
(function () {
    'use strict';
    var PATH = 'data/nai.json', WF = '/actions/workflows/nai.yml', DRAFT = 'nai_form', PAGE = 24;
    var app = document.getElementById('nai-app');
    if (!app || !window.ghdb) return;
    var repo = window.ghdb.repo(), C = null, data = null, loadErr = false, shown = PAGE, find = '', from = null, open = null, urls = {}, busy = false, kick = 0;

    var SIZES = [['사람', 832, 1216, 0], ['정사각', 1024, 1024, 0], ['가로', 1216, 832, 0], ['커버', 1216, 640, 0.5]];
    var SAMPLERS = ['k_euler_ancestral', 'k_euler', 'k_dpmpp_2s_ancestral', 'k_dpmpp_2m', 'k_dpmpp_2m_sde', 'k_dpmpp_sde'], NOISES = ['karras', 'exponential', 'polyexponential'];
    var SET = { w: 832, h: 1216, steps: 28, scale: 5, rescale: 0, sampler: 'k_euler_ancestral', noise: 'karras' };
    var blank = function () { return { art: '', prompt: '', chars: [], neg: 'lowres, bad anatomy, bad hands, text, watermark', set: Object.assign({}, SET), seed: '', n: 1 }; };
    var F = blank(), esc, toast;
    try { var dr = JSON.parse(localStorage.getItem(DRAFT) || 'null'); if (dr) F = Object.assign(blank(), dr, { set: Object.assign({}, SET, dr.set) }); } catch (e) {}
    function keep() { try { localStorage.setItem(DRAFT, JSON.stringify(F)); } catch (e) {} }

    var sv = function (b) { return '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + b + '</svg>'; };
    var X = sv('<path d="M6 6l12 12M18 6 6 18"/>');
    var $ = function (s) { return app.querySelector(s); };

    /* ---------- 입력 칸 ---------- */
    function area(k, label, ph, v) { return '<label class="nai-f"><span>' + label + '</span><textarea rows="1" data-k="' + k + '" placeholder="' + ph + '" spellcheck="false" autocapitalize="off" autocorrect="off">' + esc(v) + '</textarea></label>'; }
    function pick(k, list) { return '<select data-set="' + k + '">' + list.map(function (x) { return '<option' + (F.set[k] === x ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select>'; }
    function numIn(k, lo, hi, st) { return '<input type="number" inputmode="decimal" data-set="' + k + '" min="' + lo + '" max="' + hi + '" step="' + st + '" value="' + esc(F.set[k]) + '">'; }
    function drawForm() {
        var more = $('.nai-more'), opened = !!(more && more.open), src = from && item(from);
        $('.nai-form').innerHTML =
            (src ? '<div class="nai-from">' + (src.th ? '<img data-p="' + esc(src.th) + '" data-nolb alt="">' : '') + '<p>이 그림을 고치는 중<br><button type="button" data-a="sameseed">' + (F.seed !== '' ? '시드 ' + esc(F.seed) + ' 그대로 · 새로 뽑기로' : '새 시드 · 원래 시드로') + '</button></p><button type="button" class="nai-ic" data-a="nofrom" aria-label="그만 고치기">' + X + '</button></div>' : '') +
            area('art', '작태', 'artist:…, 0.8::artist:…::', F.art) +
            '<div class="nai-combos"></div>' +
            area('prompt', '프롬프트', '1girl, solo, …', F.prompt) +
            F.chars.map(function (c, i) { return '<div class="nai-char"><div class="nai-ch"><b>캐릭터 ' + (i + 1) + '</b><button type="button" class="nai-ic" data-a="delchar" data-i="' + i + '" aria-label="캐릭터 ' + (i + 1) + ' 빼기">' + X + '</button></div>' + area('c' + i + 'p', '프롬프트', 'girl, long hair, …', c.p) + area('c' + i + 'n', '네거티브', '', c.n) + '</div>'; }).join('') +
            (F.chars.length < 6 ? '<button type="button" class="nai-b" data-a="addchar">+ 캐릭터</button>' : '') +
            area('neg', '네거티브 <i>nsfw, nude 는 늘 들어가요</i>', '', F.neg) +
            '<div class="nai-seg" role="group" aria-label="크기">' + SIZES.map(function (s, i) { var on = F.set.w === s[1] && F.set.h === s[2]; return '<button type="button" data-a="size" data-i="' + i + '" aria-pressed="' + on + '">' + s[0] + '<i>' + s[1] + '×' + s[2] + '</i></button>'; }).join('') + '</div>' +
            '<details class="nai-more"' + (opened ? ' open' : '') + '><summary>설정</summary><div class="nai-set">' +
            '<label>가로' + numIn('w', 64, 2048, 64) + '</label><label>세로' + numIn('h', 64, 2048, 64) + '</label>' +
            '<label>steps' + numIn('steps', 1, 28, 1) + '</label><label>scale' + numIn('scale', 0, 10, 0.1) + '</label>' +
            '<label>cfg rescale' + numIn('rescale', 0, 1, 0.01) + '</label><label>시드<input type="text" inputmode="numeric" data-k="seed" placeholder="랜덤" value="' + esc(F.seed) + '"></label>' +
            '<label>sampler' + pick('sampler', SAMPLERS) + '</label><label>noise' + pick('noise', NOISES) + '</label></div></details>' +
            '<div class="nai-go"><div class="nai-n" role="group" aria-label="몇 장">' + [1, 2, 3, 4].map(function (n) { return '<button type="button" data-a="n" data-i="' + n + '" aria-pressed="' + (+F.n === n) + '">' + n + '</button>'; }).join('') + '<span>장</span></div><button type="button" class="nai-main" data-a="go">뽑기</button></div>';
        drawCombos(); app.querySelectorAll('.nai-form textarea').forEach(grow); pics($('.nai-form'));
    }
    function grow(t) { t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; }
    function drawCombos() {
        var el = $('.nai-combos'); if (!el || !data) return;
        var art = F.art.trim(), has = data.combos.some(function (c) { return c.art === art; });
        el.innerHTML = data.combos.map(function (c) { var on = c.art === art; return '<span class="nai-chip' + (on ? ' on' : '') + '"><button type="button" data-a="combo" data-id="' + esc(c.id) + '">' + esc(c.name) + '</button>' + (on ? '<button type="button" class="nai-cx" data-a="delcombo" data-id="' + esc(c.id) + '" aria-label="' + esc(c.name) + ' 조합 지우기">' + X + '</button>' : '') + '</span>'; }).join('') +
            (art && !has ? '<button type="button" class="nai-b" data-a="savecombo">조합 저장</button>' : '');
    }

    /* ---------- 저장된 그림 ---------- */
    function item(id) { return data && data.items.find(function (x) { return x.id === id; }); }
    function url(p) {
        if (!urls[p]) urls[p] = (window.vault && window.vault.unlocked() ? window.vault.pageUrl(p) : Promise.resolve(p)).catch(function (e) { delete urls[p]; throw e; });
        return urls[p];
    }
    function show(im) { url(im.dataset.p).then(function (u) { im.src = u; }, function () { im.classList.add('no'); }); }
    var eye = window.IntersectionObserver ? new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { eye.unobserve(e.target); show(e.target); } }); }, { rootMargin: '400px' }) : null;
    function pics(box) { if (box) box.querySelectorAll('img[data-p]:not([src])').forEach(function (im) { if (eye) eye.observe(im); else show(im); }); }
    function hit(x) { return !find || [x.art, x.prompt, x.neg, x.seed, x.src === 'duet' ? 'duet' : ''].concat((x.chars || []).map(function (c) { return c.p; })).join(' ').toLowerCase().indexOf(find) > -1; }
    function drawList() {
        var el = $('.nai-list'); if (!el) return;
        if (!data) { el.innerHTML = '<p class="nai-empty">' + (loadErr ? '그림을 불러오지 못했어요<br><button type="button" class="nai-b" data-a="reload">다시 불러오기</button>' : '불러오는 중…') + '</p>'; return; }
        var L = data.items.slice().reverse().filter(hit), cut = L.slice(0, shown), waits = data.items.filter(function (x) { return x.st === 'wait'; });
        var late = waits.length && waits.every(function (x) { return Date.now() - Date.parse(x.at) > 4 * 60000; }) && Date.now() - kick > 4 * 60000;
        $('.nai-hint').innerHTML = late ? '기다리는 그림이 오래 안 나와요 <button type="button" class="nai-b" data-a="kick">다시 부르기</button>' : waits.length ? waits.length + '장 뽑는 중' : '';
        el.innerHTML = !L.length ? '<p class="nai-empty">' + (find ? '찾는 그림이 없어요' : '아직 뽑은 그림이 없어요') + '</p>'
            : '<div class="nai-grid">' + cut.map(function (x) {
                var s = x.set || SET, r = ' style="aspect-ratio:' + (+s.w || 832) + '/' + (+s.h || 1216) + '"';
                return '<button type="button" class="nai-card ' + esc(x.st) + '" data-a="open" data-id="' + esc(x.id) + '"' + r + ' aria-label="' + (x.st === 'done' ? '그림 보기' : x.st === 'wait' ? '뽑는 중' : '못 뽑음') + '">' +
                    (x.th ? '<img data-p="' + esc(x.th) + '" data-nolb alt="">' : x.st === 'error' ? '<em>' + esc(x.err || '못 뽑았어요') + '</em>' : '<em>뽑는 중</em>') + (x.src === 'duet' ? '<u>Duet</u>' : '') + '</button>';
            }).join('') + '</div>' + (L.length > shown ? '<button type="button" class="nai-b nai-next" data-a="more">더 보기 (' + (L.length - shown) + ')</button>' : '');
        pics(el);
    }
    function row(name, v, k) { return v === '' || v == null ? '' : '<div class="nai-r"><div><b>' + name + '</b><button type="button" data-a="copy" data-k="' + k + '">복사</button></div><p>' + esc(v) + '</p></div>'; }
    function parts(x) {
        var o = { art: x.art, prompt: x.prompt, neg: x.neg, seed: x.seed };
        (x.chars || []).forEach(function (c, i) { o['c' + i + 'p'] = c.p; o['c' + i + 'n'] = c.n; });
        return o;
    }
    function drawView() {
        var el = $('.nai-view'), x = open && item(open);
        document.documentElement.classList.toggle('nai-lock', !!x);
        if (!x) { open = null; el.hidden = true; el.innerHTML = ''; return; }
        var s = Object.assign({}, SET, x.set), P = parts(x), was = el.hidden, top = el.scrollTop, old = el.querySelector('.nai-big img');
        el.hidden = false;
        el.innerHTML = '<div class="nai-vi"><button type="button" class="nai-ic nai-close" data-a="close" aria-label="닫기">' + X + '</button>' +
            '<div class="nai-big" style="aspect-ratio:' + s.w + '/' + s.h + ';--r:' + s.w / s.h + '">' + (x.img ? '<img data-p="' + esc(x.img) + '" alt="뽑은 그림">' : '<em>' + esc(x.st === 'error' ? x.err || '못 뽑았어요' : '뽑는 중') + '</em>') + '</div>' +
            '<div class="nai-acts">' + (x.st === 'wait' ? '' : '<button type="button" class="nai-main" data-a="again">' + (x.st === 'error' ? '다시 해 보기' : '다시 뽑기') + '</button><button type="button" class="nai-b" data-a="edit">고쳐서 그리기</button>') +
            (x.img ? '<button type="button" class="nai-b" data-a="save">그림 저장</button>' : '') + '<button type="button" class="nai-b nai-del" data-a="del">' + (x.st === 'wait' ? '취소' : '삭제') + '</button></div>' +
            row('작태', x.art, 'art') + row('프롬프트', x.prompt, 'prompt') +
            (x.chars || []).map(function (c, i) { return row('캐릭터 ' + (i + 1), c.p, 'c' + i + 'p') + row('캐릭터 ' + (i + 1) + ' 네거티브', c.n, 'c' + i + 'n'); }).join('') +
            row('네거티브', P.neg, 'neg') + row('시드', x.seed, 'seed') +
            '<p class="nai-meta">' + esc([s.w + '×' + s.h, 'steps ' + s.steps, 'scale ' + s.scale, 'rescale ' + s.rescale, s.sampler, s.noise, String(x.at || '').slice(0, 16).replace('T', ' '), x.src === 'duet' ? 'Duet 에서' : ''].filter(Boolean).join(' · ')) + '</p></div>';
        if (old && old.src && old.dataset.p === x.img) el.querySelector('.nai-big img').replaceWith(old);   // 다시 그려도 안 깜빡이게
        pics(el);
        if (was) { el.scrollTop = 0; el.querySelector('.nai-close').focus({ preventScroll: true }); } else el.scrollTop = top;
    }

    /* ---------- 읽기 · 저장 ---------- */
    function norm(d) { d = d && typeof d === 'object' ? d : {}; if (!Array.isArray(d.items)) d.items = []; if (!Array.isArray(d.combos)) d.combos = []; return d; }
    function load() {
        return repo.readJSON(PATH, {}).then(function (d) {
            var was = data; data = norm(d); loadErr = false;
            if (was) data.items.forEach(function (x) { var o = was.items.find(function (y) { return y.id === x.id; }); if (o && o.st === 'wait' && x.st !== 'wait') toast(x.st === 'done' ? '그림이 나왔어요' : '못 뽑았어요 · ' + (x.err || '')); });
        }, function (e) { console.error(e); loadErr = true; }).then(function () { if (!app.isConnected) return; drawCombos(); drawList(); drawView(); });
    }
    function save(msg, fn) {
        fn(data); drawCombos(); drawList(); drawView();   // 화면 먼저
        var j = {}; j[PATH] = { fallback: { items: [], combos: [] }, mutate: function (d) { d = norm(d); fn(d); return d; } };
        return repo.commit(msg, {}, j).catch(function (e) { console.error(e); toast('저장하지 못했어요 · ' + (e.message || '')); return load().then(function () { throw e; }); });
    }
    function run() {
        kick = Date.now();
        return repo.api(WF + '/dispatches', { method: 'POST', body: { ref: 'main' } }).catch(function (e) { console.error(e); kick = 0; toast(e.status === 403 || e.status === 404 ? '토큰에 Actions 읽기·쓰기 권한을 켜 주세요' : '봇을 부르지 못했어요 · 조금 뒤 다시 부르기를 눌러 주세요'); });
    }

    /* ---------- 뽑기 ---------- */
    function why(o) {
        var s = o.set, whole = function (v) { return typeof v === 'number' && v % 1 === 0; };
        if (!(o.art + o.prompt + o.chars.map(function (c) { return c.p; }).join('')).trim()) return '프롬프트를 넣어 주세요';
        if (!whole(s.w) || !whole(s.h) || s.w % 64 || s.h % 64 || s.w < 64 || s.h < 64) return '가로 · 세로는 64의 배수로 넣어 주세요';
        if (s.w * s.h > 1024 * 1024) return '크기가 너무 커요 · 1024×1024 넓이까지';
        if (!whole(s.steps) || s.steps < 1 || s.steps > 28) return 'steps 는 1~28';
        if (!(s.scale >= 0 && s.scale <= 10)) return 'scale 은 0~10';
        if (!(s.rescale >= 0 && s.rescale <= 1)) return 'cfg rescale 은 0~1';
        if (o.seed != null && !(whole(o.seed) && o.seed >= 0 && o.seed < 4294967296)) return '시드는 0~4294967295 숫자로';
    }
    async function order(o, n) {
        if (busy) return false;
        if (!window.ghdb.hasToken()) { window.bangAsk.say('이 기기는 글쓰기가 꺼져 있어요.\n자물쇠를 눌러 토큰을 넣어 주세요.'); return false; }
        var bad = why(o); if (bad) { toast(bad); return false; }
        if (!data) { toast('아직 불러오는 중이에요'); return false; }
        var list = [];
        for (var i = 0; i < n; i++) {
            var x = Object.assign({ id: C.uid('n'), at: C.stamp(), st: 'wait', src: 'site' }, JSON.parse(JSON.stringify(o)));
            if (x.seed == null) delete x.seed; else x.seed = (x.seed + i) % 4294967296;
            list.push(x);
        }
        busy = true;
        try {
            await save('NAI 뽑기', function (d) { list.forEach(function (x) { if (!d.items.some(function (y) { return y.id === x.id; })) d.items.push(Object.assign({}, x)); }); });
            run(); toast(n > 1 ? n + '장 부탁했어요 · 한 장씩 나와요' : '부탁했어요 · 1분쯤 걸려요');
            return true;
        } catch (e) { return false; } finally { busy = false; }
    }
    function pure(x) { return { art: x.art || '', prompt: x.prompt || '', chars: (x.chars || []).map(function (c) { return { p: c.p || '', n: c.n || '' }; }), neg: x.neg || '', set: Object.assign({}, SET, x.set) }; }
    function go() {
        var o = pure(F), sd = String(F.seed).trim(); if (sd) o.seed = Number(sd);
        o.chars = o.chars.filter(function (c) { return c.p.trim(); });
        if (from) o.from = from;
        return order(o, +F.n || 1).then(function (ok) { if (ok) { var el = $('.nai-store'); el.scrollIntoView({ behavior: 'smooth', block: 'start' }); } });
    }

    var ACT = {
        go: go,
        size: function (b) { var s = SIZES[b.dataset.i]; F.set.w = s[1]; F.set.h = s[2]; F.set.rescale = s[3]; drawForm(); },
        n: function (b) { F.n = +b.dataset.i; drawForm(); },
        addchar: function () { F.chars.push({ p: '', n: '' }); drawForm(); $('[data-k=c' + (F.chars.length - 1) + 'p]').focus(); },
        delchar: function (b) { F.chars.splice(+b.dataset.i, 1); drawForm(); },
        combo: function (b) { var c = data.combos.find(function (x) { return x.id === b.dataset.id; }); if (c) { F.art = c.art; drawForm(); } },
        savecombo: async function () {
            var art = F.art.trim(), name = await window.bangAsk.get('조합 이름', '', { ph: '예: 수채화 느낌' }); if (!name || !name.trim()) return;
            var c = { id: C.uid('c'), name: name.trim(), art: art };
            await save('NAI 조합 저장', function (d) { if (!d.combos.some(function (y) { return y.id === c.id; })) d.combos.push(c); });
        },
        delcombo: async function (b) {
            var c = data.combos.find(function (x) { return x.id === b.dataset.id; }); if (!c || !await window.bangAsk.yes('‘' + c.name + '’ 조합을 지울까요?')) return;
            await save('NAI 조합 지움', function (d) { d.combos = d.combos.filter(function (y) { return y.id !== c.id; }); });
            window.ghdb.trash([{ kind: 'NAI 조합', title: c.name, text: c.art, path: PATH, key: 'combos', item: c }]);
        },
        nofrom: function () { from = null; F.seed = ''; drawForm(); },
        sameseed: function () { var x = item(from); F.seed = F.seed !== '' ? '' : x && x.seed != null ? x.seed : ''; drawForm(); },
        reload: function () { loadErr = false; drawList(); load(); },
        kick: function () { run().then(function () { if (kick) toast('다시 불렀어요'); drawList(); }); },
        more: function () { shown += PAGE; drawList(); },
        open: function (b) { open = b.dataset.id; drawView(); },
        close: function () { var id = open; open = null; drawView(); var c = [].find.call(app.querySelectorAll('.nai-card'), function (y) { return y.dataset.id === id; }); if (c) c.focus({ preventScroll: true }); },
        again: function () { var x = item(open), o = pure(x); o.from = x.id; return order(o, 1).then(function (ok) { if (ok) ACT.close(); }); },
        edit: function () {
            var x = item(open); F = Object.assign(pure(x), { seed: '', n: 1 }); from = x.id; keep();
            open = null; drawView(); drawForm(); window.scrollTo({ top: 0, behavior: 'smooth' });
        },
        copy: function (b) { navigator.clipboard.writeText(String(parts(item(open))[b.dataset.k])).then(function () { toast('복사했어요'); }, function () { toast('복사하지 못했어요'); }); },
        save: async function () {
            var x = item(open), u = await url(x.img), b = await (await fetch(u)).blob(), f = new File([b], 'nai-' + x.seed + '.webp', { type: 'image/webp' });
            if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({ files: [f] })) return navigator.share({ files: [f] }).catch(function () {});   // 아이폰: 사진 앱에 저장
            var a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = f.name; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
        },
        del: async function () {
            var x = item(open); if (!x) return;
            if (!await window.bangAsk.yes(x.st === 'wait' ? '이 부탁을 취소할까요?' : '이 그림을 지울까요?\n30일 동안 휴지통에 있어요')) return;
            x = item(x.id) || x; open = null;   // 묻는 사이 그림이 나왔으면 그걸로
            await save('NAI 그림 지움', function (d) { d.items = d.items.filter(function (y) { return y.id !== x.id; }); });
            if (x.img) window.ghdb.trash([{ kind: 'NAI 그림', title: x.prompt || x.art || '그림', text: [x.art, x.prompt].filter(Boolean).join('\n'), path: PATH, key: 'items', item: x, files: [x.img, x.th] }]);
        }
    };

    function start() {
        esc = C.esc; toast = C.glass;
        app.innerHTML = '<h1 class="nai-h">NovelAI</h1><form class="nai-form" autocomplete="off"></form>' +
            '<section class="nai-store"><div class="nai-sh"><h2>저장소</h2><span class="nai-hint" aria-live="polite"></span><input type="search" placeholder="작태 · 프롬프트 찾기" aria-label="그림 찾기"></div><div class="nai-list"></div></section>' +
            '<div class="nai-view" role="dialog" aria-modal="true" aria-label="그림" hidden></div>';
        drawForm(); drawList(); load();
        $('.nai-form').addEventListener('submit', function (e) { e.preventDefault(); });
        app.addEventListener('click', function (e) {
            if (e.target.classList.contains('nai-view')) return ACT.close();
            var b = e.target.closest('[data-a]'); if (!b) return;
            var r = ACT[b.dataset.a](b); if (r && r.catch) r.catch(function (er) { console.error(er); });
            if (b.closest('.nai-form')) keep();
        });
        app.addEventListener('input', function (e) {
            var t = e.target, k = t.dataset.k, m;
            if (t.type === 'search') { find = t.value.trim().toLowerCase(); shown = PAGE; return drawList(); }
            if (t.dataset.set) { F.set[t.dataset.set] = t.tagName === 'SELECT' ? t.value : t.value === '' ? null : Number(t.value); if (/^[wh]$/.test(t.dataset.set)) app.querySelectorAll('[data-a=size]').forEach(function (b, i) { b.setAttribute('aria-pressed', F.set.w === SIZES[i][1] && F.set.h === SIZES[i][2]); }); }
            else if ((m = /^c(\d)([pn])$/.exec(k || ''))) F.chars[m[1]][m[2]] = t.value;
            else if (k) F[k] = t.value;
            if (t.tagName === 'TEXTAREA') grow(t);
            if (k === 'art') drawCombos();
            keep();
        });
        var esck = function (e) { if (!app.isConnected) return document.removeEventListener('keydown', esck); if (e.key === 'Escape' && open && !document.querySelector('.cv-ask, .lb-root.on')) ACT.close(); };
        document.addEventListener('keydown', esck);
        window.ghdb.live.on([PATH], load, app);
        var tick = setInterval(function () { if (!app.isConnected) { clearInterval(tick); document.documentElement.classList.remove('nai-lock'); return; } if (data && data.items.some(function (x) { return x.st === 'wait'; })) drawList(); }, 60000);   // '오래 안 나와요' 가 뜰 때를 봄
    }
    import('https://xn--oi3b.love/undo.js?v=4').then(function (U) { if (!window.__naiSkip) { window.__naiSkip = 1; U.skip(/^NAI 뽑기/); } }).catch(function () {});   // 뽑는 도중 되돌리면 그림만 잃음
    import(new URL('category/common.js?v=4', document.baseURI).href).then(function (m) { C = m; start(); });
})();
