/* NovelAI 그림 (#nai · hasion.love/nai)
 *   뽑기: 부탁 한 줄을 잠가서 저장(st 'wait') → nai.yml 을 부름 (입력값 없음) → 봇(nai.py)이 한 장씩 뽑아 저장 → live 로 저절로 바뀜
 *   브라우저는 NovelAI 를 직접 부르지 않음 (토큰은 GitHub Secrets 에만)
 *   기록 data/nai.json { items: [ 오래된 것부터
 *          { id, at, st: wait|done|error, src: site|duet, art(작태), prompt, chars: [{ p, n }], neg, set: { w, h, steps, scale, rescale, sampler, noise }, seed, from(고쳐 뽑은 원래 그림 id), img, th(작은 것), tmp, done, err } ],
 *        combos: [{ id, name, art }] }   · 그림 data/images/nai/<달>/<id>.webp
 *   시범컷: 뽑은 것은 커밋하지 않고 잠근 blob 만 (tmp { b 큰 것, s 작은 것 } = white 의 blob sha) → '남기기' 를 눌러야 img · th 로 저장소에 · 안 남기면 하루 뒤 빠짐 (stale · nai.py expired 와 같게)
 *   시트 · 올리기: 구글 시트와 맞추기 = sync() (시트 → 여기: 새 줄 · 고친 글 / 여기 → 시트: 올린 그림) · 그런 것은 src 'up'|'sheet' + tag(시트 줄 이름표) · memo(그외) · model · sum(원본 지문) · link(드라이브 원본) · sh 1(시트에 있음)
 *          지운 이름표는 gone [] (시트에 남아 있어도 다시 안 가져옴) · 시트 줄은 사이트에서 안 지움
 *   둘 다 그림 저장소 white-nai-<번호> 로 감 (data/stores.json 길 · ghdb 가 알아서 · 잠김) · 값 범위 확인은 nai.py clean()
 */
(function () {
    'use strict';
    var PATH = 'data/nai.json', WF = '/actions/workflows/nai.yml', DRAFT = 'nai_form', PAGE = 24;
    var app = document.getElementById('nai-app');
    if (!app || !window.ghdb) return;
    var repo = window.ghdb.repo(), C = null, data = null, loadErr = false, shown = PAGE, find = '', from = null, open = null, urls = {}, busy = false, kick = 0, syncing = '', sheet = null, known = null, poses = [];
    try { poses = JSON.parse(localStorage.getItem('nai_pose') || '[]'); } catch (e) {}
    var G = function () { return window.GDrive; }, N = function () { return window.NaiSheet; };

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
        var more = $('.nai-set'), poseOpen = !!$('.nai-poses details[open]'); more = more && more.parentNode; var opened = !!(more && more.open), src = from && item(from);
        $('.nai-form').innerHTML =
            (src ? '<div class="nai-from">' + (small(src) ? '<img data-p="' + esc(small(src)) + '" data-nolb alt="">' : '') + '<p>이 그림을 고치는 중<br><button type="button" data-a="sameseed">' + (F.seed !== '' ? '시드 ' + esc(F.seed) + ' 그대로 · 새로 뽑기로' : '새 시드 · 원래 시드로') + '</button></p><button type="button" class="nai-ic" data-a="nofrom" aria-label="그만 고치기">' + X + '</button></div>' : '') +
            area('art', '작태', 'artist:…, 0.8::artist:…::', F.art) +
            '<div class="nai-combos"></div>' +
            area('prompt', '프롬프트', '1girl, solo, …', F.prompt) +
            '<div class="nai-poses"></div>' +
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
        drawCombos(); drawPoses(poseOpen); app.querySelectorAll('.nai-form textarea').forEach(grow); pics($('.nai-form'));
    }
    function grow(t) { t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; }
    function drawCombos() {
        var el = $('.nai-combos'); if (!el || !data) return;
        var art = F.art.trim(), has = data.combos.some(function (c) { return c.art === art; });
        el.innerHTML = data.combos.map(function (c) { var on = c.art === art; return '<span class="nai-chip' + (on ? ' on' : '') + '"><button type="button" data-a="combo" data-id="' + esc(c.id) + '">' + esc(c.name) + '</button>' + (on ? '<button type="button" class="nai-cx" data-a="delcombo" data-id="' + esc(c.id) + '" aria-label="' + esc(c.name) + ' 조합 지우기">' + X + '</button>' : '') + '</span>'; }).join('') +
            (art && !has ? '<button type="button" class="nai-b" data-a="savecombo">조합 저장</button>' : '');
    }

    // 시트의 자세 · 의상 프롬프트 (누르면 프롬프트에 넣고 · 다시 누르면 뺌)
    function drawPoses(open) {
        var el = $('.nai-poses'), k = ''; if (!el) return;
        el.innerHTML = !poses.length ? '' : '<details class="nai-more"' + (open ? ' open' : '') + '><summary>자세 · 의상 ' + poses.length + '</summary><div>' + poses.map(function (x, i) {
            var on = F.prompt.indexOf(x.p) > -1, h = x.k !== k ? '</div><b>' + esc(k = x.k) + '</b><div class="nai-pl">' : '';
            return h + '<button type="button" class="nai-b" data-a="pose" data-i="' + i + '" aria-pressed="' + on + '" title="' + esc([x.p, x.memo].filter(Boolean).join('\n')) + '">' + esc(x.name) + '</button>';
        }).join('') + '</div></details>';
    }

    /* ---------- 저장된 그림 ---------- */
    function item(id) { return data && data.items.find(function (x) { return x.id === id; }); }
    var big = function (x) { return x.img || (x.tmp ? 'blob:' + x.tmp.b : ''); }, small = function (x) { return x.th || (x.tmp ? 'blob:' + x.tmp.s : ''); };
    function draft(x) { return !!x.tmp || x.st === 'error' || x.st === 'wait'; }
    function stale(x) { return (x.tmp || x.st === 'error') && Date.now() - Date.parse(x.done || x.at) > 864e5; }
    async function fromBlob(sha) {
        var r = await repo.api('/git/blobs/' + sha), b = Uint8Array.from(atob(r.content.replace(/\s/g, '')), function (c) { return c.charCodeAt(0); });
        return URL.createObjectURL(new Blob([await window.vault.open(b)], { type: 'image/webp' }));
    }
    function url(p) {
        if (!urls[p]) urls[p] = (p.indexOf('blob:') === 0 ? fromBlob(p.slice(5)) : window.vault && window.vault.unlocked() ? window.vault.pageUrl(p) : Promise.resolve(p)).catch(function (e) { delete urls[p]; throw e; });
        return urls[p];
    }
    function show(im) { url(im.dataset.p).then(function (u) { im.src = u; }, function () { im.classList.add('no'); }); }
    var eye = window.IntersectionObserver ? new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { eye.unobserve(e.target); show(e.target); } }); }, { rootMargin: '400px' }) : null;
    function pics(box) { if (box) box.querySelectorAll('img[data-p]:not([src])').forEach(function (im) { if (eye) eye.observe(im); else show(im); }); }
    function hit(x) { return !find || [x.art, x.prompt, x.neg, x.seed, x.src === 'duet' ? 'duet' : '', x.tag, x.memo, x.model].concat((x.chars || []).map(function (c) { return c.p; })).join(' ').toLowerCase().indexOf(find) > -1; }
    function drawList() {
        var el = $('.nai-list'); if (!el) return;
        if (!data) { el.innerHTML = '<p class="nai-empty">' + (loadErr ? '그림을 불러오지 못했어요<br><button type="button" class="nai-b" data-a="reload">다시 불러오기</button>' : '불러오는 중…') + '</p>'; return; }
        var all = data.items.slice().reverse().filter(hit), D = all.filter(draft), L = all.filter(function (x) { return !draft(x); }), cut = L.slice(0, shown), waits = data.items.filter(function (x) { return x.st === 'wait'; });
        var late = waits.length && waits.every(function (x) { return Date.now() - Date.parse(x.at) > 4 * 60000; }) && Date.now() - kick > 4 * 60000;
        var card = function (x) {
            var s = x.set || SET, r = ' style="aspect-ratio:' + (+s.w || 832) + '/' + (+s.h || 1216) + '"';
            return '<div class="nai-cell"><button type="button" class="nai-card ' + esc(x.st) + '" data-a="open" data-id="' + esc(x.id) + '"' + r + ' aria-label="' + (x.st === 'done' ? '그림 보기' : x.st === 'wait' ? '뽑는 중' : '못 뽑음') + '">' +
                (small(x) ? '<img data-p="' + esc(small(x)) + '" data-nolb alt="">' : x.st === 'error' ? '<em>' + esc(x.err || '못 뽑았어요') + '</em>' : '<em>' + (x.st === 'wait' ? '뽑는 중' : '그림 없음') + '</em>') + (x.src === 'duet' ? '<u>Duet</u>' : '') + '</button>' +
                (x.tmp ? '<button type="button" class="nai-b nai-keep" data-a="keep" data-id="' + esc(x.id) + '">남기기</button>' : '') + '</div>';
        };
        $('.nai-draft').innerHTML = !D.length ? '' : '<div class="nai-sh"><h2>시범컷</h2><span class="nai-hint" aria-live="polite">' + (late ? '오래 안 나와요 <button type="button" class="nai-b" data-a="kick">다시 부르기</button>' : waits.length ? waits.length + '장 뽑는 중' : '안 남기면 하루 뒤 지워져요') + '</span>' +
            (D.length > waits.length ? '<button type="button" class="nai-b nai-clear" data-a="clear">모두 지우기</button>' : '') + '</div><div class="nai-grid">' + D.map(card).join('') + '</div>';
        el.innerHTML = !L.length ? '<p class="nai-empty">' + (find ? '찾는 그림이 없어요' : '아직 남긴 그림이 없어요') + '</p>'
            : '<div class="nai-grid">' + cut.map(card).join('') + '</div>' + (L.length > shown ? '<button type="button" class="nai-b nai-next" data-a="more">더 보기 (' + (L.length - shown) + ')</button>' : '');
        pics($('.nai-draft')); pics(el);
    }
    function row(name, v, k) { return v === '' || v == null ? '' : '<div class="nai-r"><div><b>' + name + '</b><button type="button" data-a="copy" data-k="' + k + '">복사</button></div><p>' + esc(v) + '</p></div>'; }
    function parts(x) {
        var o = { art: x.art, prompt: x.prompt, neg: x.neg, seed: x.seed, memo: [x.tag, x.memo].filter(Boolean).join('\n') };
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
            '<div class="nai-big" style="aspect-ratio:' + s.w + '/' + s.h + ';--r:' + s.w / s.h + '">' + (big(x) ? '<img data-p="' + esc(big(x)) + '" alt="뽑은 그림">' : '<em>' + esc(x.st === 'error' ? x.err || '못 뽑았어요' : x.st === 'wait' ? '뽑는 중' : '그림 없음') + '</em>') + '</div>' +
            '<div class="nai-acts">' + (x.st === 'wait' ? '' : '<button type="button" class="nai-main" data-a="again">' + (x.st === 'error' ? '다시 해 보기' : '다시 뽑기') + '</button><button type="button" class="nai-b" data-a="edit">고쳐서 그리기</button>') +
            (x.tmp ? '<button type="button" class="nai-b" data-a="keep" data-id="' + esc(x.id) + '">남기기</button>' : '') + (big(x) ? '<button type="button" class="nai-b" data-a="save">그림 저장</button>' : '') + (x.img && !x.tag ? '<button type="button" class="nai-b" data-a="tosheet">시트에 넣기</button>' : '') + '<button type="button" class="nai-b nai-del" data-a="del">' + (x.st === 'wait' ? '취소' : '삭제') + '</button></div>' +
            row('작태', x.art, 'art') + row('프롬프트', x.prompt, 'prompt') +
            (x.chars || []).map(function (c, i) { return row('캐릭터 ' + (i + 1), c.p, 'c' + i + 'p') + row('캐릭터 ' + (i + 1) + ' 네거티브', c.n, 'c' + i + 'n'); }).join('') +
            row('네거티브', P.neg, 'neg') + row('시드', x.seed, 'seed') + row('그외', P.memo, 'memo') +
            '<p class="nai-meta">' + esc([x.model, s.w + '×' + s.h, 'steps ' + s.steps, 'scale ' + s.scale, 'rescale ' + s.rescale, s.sampler, s.noise, String(x.at || '').slice(0, 16).replace('T', ' '), { duet: 'Duet 에서', up: '올린 그림', sheet: '시트에서' }[x.src]].filter(Boolean).join(' · ')) + '</p></div>';
        if (old && old.src && old.dataset.p === big(x)) el.querySelector('.nai-big img').replaceWith(old);   // 다시 그려도 안 깜빡이게
        pics(el);
        if (was) { el.scrollTop = 0; el.querySelector('.nai-close').focus({ preventScroll: true }); } else el.scrollTop = top;
    }

    /* ---------- 읽기 · 저장 ---------- */
    function norm(d) { d = d && typeof d === 'object' ? d : {}; if (!Array.isArray(d.items)) d.items = []; if (!Array.isArray(d.combos)) d.combos = []; d.items = d.items.filter(function (x) { return !stale(x); }); return d; }
    function load() {
        return repo.readJSON(PATH, {}).then(function (d) {
            var was = data; data = norm(d); loadErr = false;
            if (was) data.items.forEach(function (x) { var o = was.items.find(function (y) { return y.id === x.id; }); if (o && o.st === 'wait' && x.st !== 'wait') toast(x.st === 'done' ? '그림이 나왔어요 · 맘에 들면 남기기를 눌러 주세요' : '못 뽑았어요 · ' + (x.err || '')); });
        }, function (e) { console.error(e); loadErr = true; }).then(function () { if (!app.isConnected) return; drawCombos(); drawList(); drawView(); drawSheet(); });
    }
    function save(msg, fn, files) {
        fn(data); drawCombos(); drawList(); drawView();   // 화면 먼저
        var j = {}; j[PATH] = { fallback: { items: [], combos: [] }, mutate: function (d) { d = norm(d); fn(d); return d; } };
        return repo.commit(msg, files || {}, j).catch(function (e) { console.error(e); toast('저장하지 못했어요 · ' + (e.message || '')); return load().then(function () { throw e; }); });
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

    /* ---------- 올리기 · 구글 시트 ---------- */
    function drawSheet() {
        var el = $('.nai-gs'); if (!el) return;
        var on = G() && G().connected(), left = data ? data.items.filter(waiting).length : 0;
        el.innerHTML = '<label class="nai-b nai-up' + (syncing ? ' off' : '') + '">그림 올리기<input type="file" accept="image/png,image/webp,image/jpeg,.zip" multiple' + (syncing ? ' disabled' : '') + '></label>' +
            '<button type="button" class="nai-b" data-a="sync"' + (syncing ? ' disabled' : '') + '>' + (on ? '시트와 맞추기' : '구글 시트 연결') + '</button>' +
            (sheet && sheet.link ? '<a class="nai-b" href="' + esc(sheet.link) + '" target="_blank" rel="noopener">시트 열기</a>' : '') +
            '<span class="nai-hint" aria-live="polite">' + esc(syncing || (left ? '시트에 아직 안 넣은 그림 ' + left + '장' : '')) + '</span>';
    }
    function say(t) { syncing = t; drawSheet(); }
    function waiting(x) { return x.tag && x.src !== 'sheet' && !x.sh && x.st === 'done'; }
    function canvas(im, max) {   // 투명도 없이 새로 그림 → 숨은 글자도 없어짐
        var k = Math.min(1, max ? max / Math.max(im.width, im.height) : 1), c = document.createElement('canvas'), g;
        c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); g = c.getContext('2d', { alpha: false }); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height); return c;
    }
    async function shrink(c, q) {
        var f = function (t) { return new Promise(function (ok) { c.toBlob(ok, t, q); }); }, b = await f('image/webp'); if (!b || b.type !== 'image/webp') b = await f('image/jpeg');
        return b;
    }
    // 그림 하나 → files 에 담고 { img, th, w, h } (잠가서 그림 저장소로)
    async function pack(blob, id, files) {
        var im = await createImageBitmap(blob), m = C.stamp().slice(0, 7), out = { w: im.width, h: im.height }, todo = [['img', 0, .95, '']].concat(Math.max(im.width, im.height) > 700 ? [['th', 640, .8, '-s']] : []);
        for (var t of todo) { var b = await shrink(canvas(im, t[1]), t[2]), p = 'data/images/nai/' + m + '/' + id + t[3] + (b.type === 'image/webp' ? '.webp' : '.jpg'); files[p] = await repo.putBlob(new Uint8Array(await b.arrayBuffer())); out[t[0]] = p; urls[p] = Promise.resolve(URL.createObjectURL(b)); }
        out.th = out.th || out.img; im.close && im.close(); return out;
    }
    function tidy(x) { x = JSON.parse(JSON.stringify(x)); Object.keys(x).forEach(function (k) { if (x[k] === '' && !/^(art|prompt|neg)$/.test(k)) delete x[k]; }); Object.keys(x.set || {}).forEach(function (k) { if (x.set[k] === '') delete x.set[k]; }); return x; }
    function ready() {
        if (syncing || !data) { toast(data ? '그림을 옮기는 중이에요 · 끝나면 다시 눌러 주세요' : '아직 불러오는 중이에요'); return false; }
        if (window.ghdb.hasToken()) return true;
        window.bangAsk.say('이 기기는 글쓰기가 꺼져 있어요.\n자물쇠를 눌러 토큰을 넣어 주세요.'); return false;
    }
    async function upload(list) {
        if (!ready()) return;
        var files = [], bad = 0, dup = 0, none = 0, done = 0, e, i;
        say('그림 읽는 중');
        try {
            for (var f of list) {
                if (!/\.zip$/i.test(f.name)) { files.push({ name: f.name, get: (function (x) { return async function () { return x; }; })(f) }); continue; }
                try { (await N().unzip(f)).forEach(function (z) { if (/\.(png|webp|jpe?g)$/i.test(z.name) && !/(^|\/)(__MACOSX|\.)/.test(z.name)) files.push({ name: z.name.split('/').pop(), get: z.blob }); }); } catch (er) { console.warn(er); bad++; }
            }
            if (!known) known = N().artists(data.items);
            for (i = 0; i < files.length; i += 4) {   // 네 장씩 저장 (중간에 끊겨도 올린 데까지 남음)
                var rows = [], blobs = {}, orig = [];
                for (var one of files.slice(i, i + 4)) {
                    say('그림 올리는 중 ' + (done + bad + dup + 1) + ' / ' + files.length);
                    try {
                        var raw = await one.get(), sum = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await raw.arrayBuffer())), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('').slice(0, 24);
                        if (data.items.concat(rows).some(function (x) { return x.sum === sum; })) { dup++; continue; }
                        var type = /\.png$/i.test(one.name) ? 'image/png' : /\.webp$/i.test(one.name) ? 'image/webp' : 'image/jpeg', blob = new Blob([raw], { type: raw.type || type }), id = C.uid('u');
                        var m = await N().meta(blob, async function () { var im = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }), c = document.createElement('canvas'); c.width = im.width; c.height = im.height; var g = c.getContext('2d'); g.drawImage(im, 0, 0); return g.getImageData(0, 0, c.width, c.height); });
                        var p = await pack(blob, id, blobs), two = m ? N().split(m.prompt, known) : { art: '', prompt: '' }; if (!m) none++;
                        m = m || { neg: '', chars: [], set: {} };
                        rows.push(tidy({ id: id, at: C.stamp(), st: 'done', src: 'up', tag: '#UP-' + id.slice(1), sum: sum, model: m.model, art: two.art, prompt: two.prompt, neg: m.neg, chars: m.chars, set: Object.assign({}, m.set, { w: p.w, h: p.h }), seed: m.seed, memo: one.name, img: p.img, th: p.th }));
                        orig.push({ id: id, name: one.name, blob: blob }); done++;
                    } catch (er) { console.warn('[nai] 올리기', er); bad++; }
                }
                if (!rows.length) continue;
                var want = rows.slice();
                await save('NAI 올리기', function (d) { want.forEach(function (x) { if (!d.items.some(function (y) { return y.id === x.id || y.sum === x.sum; })) d.items.push(Object.assign({}, x)); }); }, blobs);
                orig.forEach(function (o) { originals[o.id] = o; });
            }
            e = [done ? done + '장 올렸어요' : '', dup ? '이미 있는 그림 ' + dup + '장은 뺐어요' : '', none ? none + '장은 메타데이터가 없어요' : '', bad ? bad + '개는 못 읽었어요' : ''].filter(Boolean).join(' · ');
        } catch (er) { console.error(er); e = ''; } finally { say(''); }
        if (e) toast(e);
        if (done && G() && G().connected()) await sync(true);
    }
    var originals = {};   // 방금 올린 원본 (시트에 넣을 때 내 드라이브 'NAI 원본' 에)
    // 시트 ↔ 깃허브 맞추기
    async function sync(quiet) {
        if (!ready()) return;
        say('시트 읽는 중');
        try {
            sheet = await N().read(); drawSheet();
            if (sheet.poses.length) { poses = sheet.poses; try { localStorage.setItem('nai_pose', JSON.stringify(poses)); } catch (e) {} drawPoses(!!$('.nai-poses details[open]')); }
            var better = function (x, r) { return x.src === 'sheet' && r.file && r.file !== x.file; };   // 드라이브 원본이 새로 생김 → 작은 사진을 바꿈
            var gone = new Set(data.gone || []), mine = {}, seen = {}, fresh = [], edit = [], got = 0, put = 0, pic = {}, KEYS = ['memo', 'model', 'art', 'prompt', 'neg', 'chars', 'seed', 'set'];
            data.items.forEach(function (x) { if (x.tag) mine[x.tag] = x; });
            sheet.rows.forEach(function (r) { if (seen[r.tag]) return; seen[r.tag] = r; var x = mine[r.tag]; if (!x) { if (!gone.has(r.tag)) fresh.push(r); } else if (!N().same(x, r) || !x.img || better(x, r) || !x.sh && x.src !== 'sheet') edit.push(r); });
            if (fresh.some(function (r) { return !r.file; }) || edit.some(function (r) { return !mine[r.tag].img; })) { say('시트 사진 받는 중'); try { pic = await N().pictures(sheet.id); } catch (e) { console.warn('[nai] 시트 사진', e); } }
            edit = edit.filter(function (r) { var x = mine[r.tag]; return !N().same(x, r) || !x.img && pic[r.at] || better(x, r) || !x.sh && x.src !== 'sheet'; });
            var all = fresh.concat(edit);
            for (var i = 0; i < all.length; i += 20) {
                var part = [], files = {};
                for (var r of all.slice(i, i + 20)) {
                    say('시트에서 가져오는 중 ' + (i + part.length + 1) + ' / ' + all.length);
                    var old = mine[r.tag], id = old ? old.id : C.uid('s'), o = {}, p = null;
                    KEYS.forEach(function (k) { o[k] = r[k]; });
                    if (r.file && (!old || better(old, r))) try {
                        p = await pack(await (await fetch(await G().blobUrl(r.file))).blob(), id + (old ? C.uid('-') : ''), files); o.file = r.file;
                        if (old) [old.img, old.th].forEach(function (f) { if (f) files[f] = null; });
                    } catch (e) { console.warn('[nai] 드라이브 사진', e); if (old && old.img && N().same(old, r)) continue; }
                    if (!p && !(old && old.img) && pic[r.at]) try { p = await pack(await pic[r.at](), id, files); } catch (e) { if (e.status) throw e; console.warn('[nai] 시트 사진', e); }
                    if (p) { o.img = p.img; o.th = p.th; o.set = Object.assign({ w: p.w, h: p.h }, JSON.parse(JSON.stringify(o.set))); }
                    else if (old && old.set) o.set = Object.assign({ w: old.set.w, h: old.set.h }, JSON.parse(JSON.stringify(o.set)));
                    part.push({ id: id, tag: r.tag, o: tidy(o) });
                }
                if (part.length) await save('NAI 시트 맞추기', function (d) {
                    part.forEach(function (w) {
                        var x = d.items.find(function (y) { return y.tag === w.tag; });
                        if (!x) d.items.push(x = { id: w.id, at: C.stamp(), st: 'done', src: 'sheet', tag: w.tag });
                        KEYS.forEach(function (k) { delete x[k]; }); Object.assign(x, JSON.parse(JSON.stringify(w.o)), { sh: 1 });
                    });
                }, files);
                got += part.length;
            }
            // 여기서 올린 것 → 시트
            var L = data.items.filter(function (x) { return waiting(x) && !seen[x.tag]; }), marks = {};
            try {
                for (var x of L) {
                    say('시트에 넣는 중 ' + (put + 1) + ' / ' + L.length);
                    var link = x.link || ''; if (!link) try {
                        var f = originals[x.id] || (x.img && { name: 'nai-' + x.id + '.' + x.img.split('.').pop(), blob: await (await fetch(await url(x.img))).blob() }); if (f) link = (await G().putFile('NAI 원본', f.name, f.blob)).webViewLink || '';
                    } catch (e) { console.warn('[nai] 드라이브 원본', e); }
                    await N().append(sheet, x, link); marks[x.id] = link; delete originals[x.id]; put++;
                }
            } finally { if (Object.keys(marks).length) await save('NAI 시트 맞추기', function (d) { d.items.forEach(function (y) { if (y.id in marks) { y.sh = 1; if (marks[y.id]) y.link = marks[y.id]; } }); }); }
            N().artNames().catch(function () { return []; }).then(function (ids) { known = N().artists(data.items, ids); });
            if (!quiet || got || put) toast(got || put ? [got ? '시트에서 ' + got + '줄 가져왔어요' : '', put ? '시트에 ' + put + '장 넣었어요' : ''].filter(Boolean).join(' · ') : '시트와 똑같아요' + (sheet.bare ? ' · 이름표(#…)가 없는 ' + sheet.bare + '줄은 뺐어요' : ''));
        } catch (e) {
            console.error(e);
            if (e.nosheet || e.status === 404) { G().forget(); toast('이 구글 계정에서는 시트가 안 보여요 · 시트를 고칠 수 있는 계정으로 다시 연결해 주세요'); } else toast('시트와 맞추지 못했어요 · ' + (e.message || ''));
        } finally { say(''); }
    }

    var ACT = {
        pose: function (b) {
            var p = poses[b.dataset.i].p, t = F.prompt, i = t.indexOf(p), el = $('[data-k=prompt]');
            F.prompt = i > -1 ? (t.slice(0, i).replace(/,\s*$/, '') + t.slice(i + p.length)).replace(/^[,\s]+/, '') : t.trim().replace(/,$/, '') + (t.trim() ? ', ' : '') + p;
            el.value = F.prompt; grow(el); b.setAttribute('aria-pressed', i < 0);
        },
        sync: function () { if (!ready()) return; return (G().connected() ? Promise.resolve() : G().connect()).then(function () { return sync(); }, function (e) { toast(e.message || '구글에 연결하지 못했어요'); }); },
        tosheet: async function () {
            if (!ready()) return;
            var id = open, on = G().connected(); if (!on) try { await G().connect(); } catch (e) { return toast(e.message); }
            await save('NAI 시트 맞추기', function (d) { var x = d.items.find(function (y) { return y.id === id; }); if (x && !x.tag) { x.tag = '#AI-' + x.id; if (!x.model) x.model = 'NovelAI Diffusion V4.5'; } });
            return sync();
        },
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
        keep: async function (b) {
            var x = item(b.dataset.id); if (!x || !x.tmp || b.disabled || !ready()) return; b.disabled = true;
            var base = 'data/images/nai/' + C.stamp().slice(0, 7) + '/' + x.id, img = base + '.webp', th = base + '-s.webp', files = {}, all = Object.assign({}, x, { img: img, th: th }); delete all.tmp;
            files[img] = x.tmp.b; files[th] = x.tmp.s; urls[img] = url(big(x)); urls[th] = url(small(x)); [img, th].forEach(function (k) { urls[k].catch(function () { delete urls[k]; }); });   // 저장되는 동안에도 보이게
            await save('NAI 남기기', function (d) { var i = d.items.findIndex(function (y) { return y.id === all.id; }), c = Object.assign({}, all); if (i < 0) d.items.push(c); else d.items[i] = c; }, files);
            toast('저장소에 남겼어요');
        },
        clear: async function () {
            var L = data.items.filter(function (x) { return x.tmp || x.st === 'error'; }).map(function (x) { return x.id; }); if (!L.length || !ready()) return;
            if (!await window.bangAsk.yes('안 남긴 시범컷 ' + L.length + '장을 모두 지울까요?\n남긴 그림은 그대로 있어요')) return;
            await save('NAI 시범컷 지움', function (d) { d.items = d.items.filter(function (y) { return !(L.indexOf(y.id) > -1 && (y.tmp || y.st === 'error')); }); });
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
            var x = item(open), u = await url(big(x)), b = await (await fetch(u)).blob(), f = ext = x.img ? x.img.split('.').pop() : 'webp', f = new File([b], 'nai-' + (x.seed == null ? x.id : x.seed) + '.' + ext, { type: ext === 'webp' ? 'image/webp' : 'image/jpeg' });
            if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({ files: [f] })) return navigator.share({ files: [f] }).catch(function () {});   // 아이폰: 사진 앱에 저장
            var a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = f.name; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
        },
        del: async function () {
            var x = item(open); if (!x) return;
            if (!await window.bangAsk.yes(x.st === 'wait' ? '이 부탁을 취소할까요?' : !x.img ? '이 시범컷을 지울까요?\n되살릴 수 없어요' : '이 그림을 지울까요?\n30일 동안 휴지통에 있어요' + (x.tag ? '\n시트에 있는 줄은 그대로 남아요' : ''))) return;
            x = item(x.id) || x; open = null;   // 묻는 사이 그림이 나왔으면 그걸로
            await save('NAI 그림 지움', function (d) { d.items = d.items.filter(function (y) { return y.id !== x.id; }); if (x.tag) d.gone = (d.gone || []).filter(function (t) { return t !== x.tag; }).concat(x.tag); });
            if (x.img) window.ghdb.trash([{ kind: 'NAI 그림', title: x.prompt || x.art || '그림', text: [x.art, x.prompt].filter(Boolean).join('\n'), path: PATH, key: 'items', item: x, files: x.th === x.img ? [x.img] : [x.img, x.th] }]);
        }
    };

    function start() {
        esc = C.esc; toast = C.glass;
        app.innerHTML = '<h1 class="nai-h">NovelAI</h1><form class="nai-form" autocomplete="off"></form>' +
            '<section class="nai-store"><div class="nai-draft"></div><div class="nai-gs"></div><div class="nai-sh"><h2>저장소</h2><input type="search" placeholder="작태 · 프롬프트 찾기" aria-label="그림 찾기"></div><div class="nai-list"></div></section>' +
            '<div class="nai-view" role="dialog" aria-modal="true" aria-label="그림" hidden></div>';
        drawForm(); drawList(); drawSheet();
        load().then(function () { drawSheet(); if (data && G() && G().connected() && window.ghdb.hasToken()) return sync(true); });
        if (G() && !G().connected()) G().warm().catch(function () {});   // 누르자마자 로그인 창이 뜨게 미리
        app.addEventListener('change', function (e) { if (e.target.type === 'file') { var L = Array.from(e.target.files); e.target.value = ''; if (L.length) upload(L); } });
        app.addEventListener('dragover', function (e) { if (e.dataTransfer && Array.from(e.dataTransfer.types).indexOf('Files') > -1) e.preventDefault(); });
        app.addEventListener('drop', function (e) { var L = e.dataTransfer ? Array.from(e.dataTransfer.files) : []; if (L.length) { e.preventDefault(); upload(L); } });
        $('.nai-form').addEventListener('submit', function (e) { e.preventDefault(); });
        app.addEventListener('click', function (e) {
            if (e.target.classList.contains('nai-view')) return ACT.close();
            var b = e.target.closest('[data-a]'); if (!b) return;
            var r = ACT[b.dataset.a](b); if (r && r.catch) r.catch(function (er) { console.error(er); });
            if (b.closest('.nai-form')) keep();
        });
        app.addEventListener('input', function (e) {
            var t = e.target, k = t.dataset.k, m; if (t.type === 'file') return;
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
    import('https://xn--oi3b.love/undo.js?v=4').then(function (U) { if (!window.__naiSkip) { window.__naiSkip = 1; U.skip(/^NAI (뽑기|남기기|올리기|시트)/); } }).catch(function () {});   // 뽑는 도중 되돌리면 그림만 잃음
    import(new URL('category/common.js?v=4', document.baseURI).href).then(function (m) { C = m; start(); });
})();
