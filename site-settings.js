/* ==========================================================================
   홈페이지 설정 (토끼굴 메인 화면 헤더의 톱니바퀴)
   - 카테고리: 순서 · 메뉴 이름 · 메뉴에 보이기 · 홈 화면(웹앱) 사진과 이름
   - 처음 열 화면
   저장: data/site.json  (사진: data/images/appicons/)
   { "start": "home", "categories": [ { "hash", "name", "active", "icon", "app" } ], "dual": { "b": [hash…], "start", "seeded" } }   ← 배열 순서 = 메뉴 순서 · dual = 듀얼 모드 B 목록 (site-dual.js)
   홈 화면에 추가할 때는 그때 보고 있는 카테고리의 주소·사진·이름이 쓰임 (카테고리를 옮길 때마다 바꿔 둠)
   ========================================================================== */
(function () {
var __kstAt = function (t) { var d = new Date(t == null ? Date.now() : t); return isNaN(d) ? '' : new Date(d.getTime() + 324e5).toISOString().slice(0, 23) + '+09:00'; };   // 저장 시각은 한국 시간 (세계 표준시 'Z' 쓰지 않음)
    var FILE = 'data/site.json';
    var CACHE = 'site_settings';
    var ICON_DIR = 'data/images/appicons/';
    var DEFAULT_ICON = 'https://i.ibb.co/tTdNpX19/IMG-2904.jpg';
    var BOARD = 'category/board/?b=';   // 글 · 갤러리 카테고리 (bang 엔진 · 카테고리 편집 #cats 에서 만듦) — 한 화면을 같이 씀
    var BASE = CATEGORIES.map(function (c) { return Object.assign({}, c); });   // index.html 기본값
    var cfg = null;

    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
    function readCache() { try { return JSON.parse(localStorage.getItem(CACHE) || 'null'); } catch (e) { return null; } }
    function writeCache(c) { try { localStorage.setItem(CACHE, JSON.stringify(c)); } catch (e) {} }
    var baseUrl = function () { return new URL('./', location.href).href; };
    // 저장소 안 경로는 이 사이트 주소로, http 주소는 그대로
    function iconUrl(p) { return !p ? '' : /^https?:/.test(p) ? p : new URL(p, baseUrl()).href; }

    /* ---------------- 케덕 AU (메뉴 AU ↳ 이름) ----------------
       목록은 하나: minjung/caveduck/index.json groups (북마클릿 '백업할 곳' · 케덕 백업 화면 · 카테고리 편집이 같이 씀 · 규칙은 bang caveduck/groups.js)
       site.json 엔 순서 · 숨김 · 홈 화면 사진만 (au-id 줄) */
    var CAVE_IDX = 'minjung/caveduck/index.json', AU_LS = 'cave_groups', AUM = null;
    var AU_BYE = '메뉴와 목록에서만 빠지고 저장한 턴은 그대로 있어요 (AU 화면에서 되살리기)';
    var aus = null; try { aus = JSON.parse(localStorage.getItem(AU_LS) || 'null'); } catch (e) {}
    if (!Array.isArray(aus)) aus = [];
    var isAu = function (h) { return /^au-/.test(h || ''); };
    function auMod() { return AUM || (AUM = import('https://xn--oi3b.love/caveduck/groups.js?v=2').catch(function (e) { AUM = null; throw e; })); }
    function auRows(list) {
        var at = list.findIndex(function (x) { return x.hash === 'au'; }); if (at < 0) return;
        var seen = cfg ? cfg.categories : [], pos = function (h) { var i = seen.findIndex(function (x) { return x.hash === h; }); return i < 0 ? 1e6 : i; };
        if (pos('au') === 1e6) { var cv = list.find(function (x) { return x.hash === 'caveduck'; }); if (cv && !cv.active) list[at].active = false; }   // 케덕 백업을 숨겨 뒀으면 같이
        list[at].kid = 'au-'; list[at].bye = AU_BYE;
        var kids = aus.filter(function (g) { return g && g.id && !g.del; }).map(function (g) {
            var h = 'au-' + g.id, x = seen[pos(h)] || {};
            return { hash: h, name: g.name || g.id, path: 'category/caveduck/?au=' + g.id, active: x.active !== false, parent: 'au', can: true, bye: AU_BYE, icon: x.icon || '', app: x.app || '' };
        });
        kids = kids.map(function (k, i) { return [pos(k.hash), i, k]; }).sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; }).map(function (a) { return a[2]; });
        list.splice.apply(list, [at + 1, 0].concat(kids));
    }
    function setAus(l) { aus = l; try { localStorage.setItem(AU_LS, JSON.stringify(l)); } catch (e) {} }
    function caveGroups(l) {   // 새 목록 받음 → 메뉴 다시 (고친 때가 더 새 것으로 맞춤)
        return auMod().then(function (M) {
            var next = M.merge(M.merge(M.SEED, aus), l);
            if (JSON.stringify(next) === JSON.stringify(aus)) return;
            var h = location.hash.slice(1), had = CATEGORIES.some(function (c) { return c.hash === h; });
            setAus(next); apply(cfg);
            if (window.renderMenu) window.renderMenu();
            if (isAu(h) && !had && CATEGORIES.some(function (c) { return c.hash === h; }) && window.loadPageByHash) window.loadPageByHash(h);   // 이 기기가 처음 보는 AU 주소로 들어옴
        });
    }
    function loadAus() {
        if (!window.ghdb) return Promise.resolve();
        return window.ghdb.repo().readJSON(CAVE_IDX, null).catch(function () { return null; }).then(function (x) { return caveGroups((x && x.groups) || []); }).catch(function (e) { console.warn('cave groups', e); });
    }

    // 설정을 CATEGORIES(메뉴판)에 반영 — 설정에 없는 새 카테고리는 index.html 에 적힌 자리(바로 앞 카테고리 다음)에
    function apply(c) {
        cfg = c && Array.isArray(c.categories) ? c : null;
        var list = [], left = {};
        BASE.forEach(function (b) { left[b.hash] = b; });
        if (cfg) cfg.categories.forEach(function (x) {
            var b = left[x.hash];
            if (!b && x.board) { list.push({ hash: x.hash, name: x.name || x.hash, path: BOARD + encodeURIComponent(x.hash), active: x.active !== false, board: true, photo: !!x.photo, icon: x.icon || '', app: x.app || '' }); return; }
            if (!b) return;
            list.push(Object.assign({}, b, { name: x.name || b.name, active: x.hash === 'home' ? true : (typeof x.active === 'boolean' ? x.active : b.active), icon: x.icon || '', app: x.app || '' }));
            delete left[x.hash];
        });
        BASE.forEach(function (b, i) {
            if (!left[b.hash]) return;
            var at = 0;
            for (var j = i - 1; j >= 0; j--) {
                var k = list.findIndex(function (x) { return x.hash === BASE[j].hash; });
                if (k >= 0) { at = k + 1; break; }
            }
            list.splice(at, 0, Object.assign({}, b));
        });
        auRows(list);
        list.push({ hash: 'cats', name: '카테고리 편집', path: BOARD + 'cats', active: true, hidden: true });   // 메뉴엔 안 보임 (사이드 도구 톱니 · 머리 톱니)
        list.push({ hash: 'trash', name: '휴지통', path: BOARD + 'trash', active: true, hidden: true });   // 사이드 도구 휴지통 → bang 엔진 #trash (공통 trash.js)
        list.push({ hash: 'view', name: '보기 설정', path: 'category/caveduck/?view', active: true, hidden: true });   // 사이드 도구 '보기 설정': 케덕 백업 · 글 기본 보기 (bang 엔진 #view · minjung/caveduck/index.json view)
        CATEGORIES.length = 0;
        list.forEach(function (x) { CATEGORIES.push(x); });
        window.SITE_START = (cfg && cfg.start) || 'home';
    }
    apply(readCache());    // 화면 그리기 전에 이 기기에 기억한 설정부터

    /* ---------------- 홈 화면(웹앱) 사진·이름 ---------------- */
    function setLink(rel, href) {
        var el = document.querySelector('link[rel="' + rel + '"]');
        if (!el) { el = document.createElement('link'); el.rel = rel; document.head.appendChild(el); }
        if (el.href !== href) el.href = href;
    }
    function setMeta(name, content) {
        var el = document.querySelector('meta[name="' + name + '"]');
        if (!el) { el = document.createElement('meta'); el.name = name; document.head.appendChild(el); }
        el.content = content;
    }
    function identity(hash) {
        var home = CATEGORIES.find(function (c) { return c.hash === 'home'; }) || {};
        var cat = CATEGORIES.find(function (c) { return c.hash === hash; }) || home;
        var icon = iconUrl(cat.icon) || iconUrl(home.icon) || DEFAULT_ICON;
        var name = cat.app || (cat.hash === 'home' ? '토끼굴' : cat.name) || '토끼굴';
        setLink('apple-touch-icon', icon);
        setLink('icon', icon);
        setMeta('apple-mobile-web-app-title', name);
        // 아이폰은 웹앱 설정 파일(manifest)이 있으면 처음 읽은 것만 써서 카테고리별로 못 바꿈 → 파일 없이
        // '지금 주소(?c=카테고리) · 위 아이콘 · 위 이름'으로 홈 화면에 추가되게 둠
    }
    var current = function () { return location.hash.replace('#', '') || 'home'; };

    /* ---------------- 저장소에서 최신 설정 받기 ---------------- */
    function load() {
        if (!window.ghdb) return Promise.resolve();
        return window.ghdb.repo().readJSON(FILE, null).then(function (c) {
            if (!c) return;
            if (window.siteDesign) window.siteDesign.setRemote(c.design);
            if (JSON.stringify(c) === JSON.stringify(readCache())) return;
            writeCache(c); apply(c);
            if (window.siteDesign) window.siteDesign.setRemote(c.design);
            if (window.renderMenu) window.renderMenu();
            identity(current());
        }).catch(function (e) { console.warn('site settings', e); });
    }

    /* ---------------- 설정 창 ---------------- */
    var GEAR = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>';
    var st = null;   // 창이 열려 있는 동안의 고친 내용

    // 실제로 있는 페이지만 (메뉴에서 꺼 둔 것 중 파일이 없는 건 빼고 보여 줌)
    function exists(c) {
        if (c.active) return Promise.resolve(true);
        return fetch(c.path, { method: 'HEAD', cache: 'no-store' }).then(function (r) { return r.ok; }, function () { return false; });
    }
    function open(tab) {
        if (document.getElementById('ss-bg')) return;
        Promise.all(CATEGORIES.map(exists)).then(function (ok) {
            st = {
                tab: 'design',   // 카테고리 · 처음 열 화면은 카테고리 편집(#cats) 한 곳으로
                start: window.SITE_START || 'home',
                rows: CATEGORIES.filter(function (c, i) { return ok[i] && !c.hidden; }).map(function (c) {
                    return { hash: c.hash, def: (BASE.find(function (b) { return b.hash === c.hash; }) || c).name, name: c.name, active: c.active, icon: c.icon || '', app: c.app || '', file: null, preview: '', board: !!c.board, photo: !!c.photo };
                }),
                hidden: CATEGORIES.filter(function (c, i) { return !ok[i] && !c.hidden; }).map(function (c) { return c.hash; })
            };
            render();
        });
    }
    function close() {
        if (window.siteDesign) window.siteDesign.cancel();   // 저장 안 한 디자인은 되돌림
        var bg = document.getElementById('ss-bg'); if (bg) bg.remove(); st = null;
    }
    function rowHtml(r, i, n) {
        var src = r.preview || iconUrl(r.icon) || DEFAULT_ICON;
        var home = r.hash === 'home';
        return '<div class="ss-row' + (r.active ? '' : ' off') + '" data-i="' + i + '">' +
            '<button class="ss-icon" data-act="icon" title="홈 화면 사진"><img src="' + esc(src) + '" alt=""></button>' +
            '<div class="ss-fields">' +
                '<input data-f="name" value="' + esc(r.name) + '" placeholder="' + esc(r.def) + '">' +
                '<input data-f="app" value="' + esc(r.app) + '" placeholder="홈 화면 이름 · ' + esc(home ? '토끼굴' : (r.name || r.def)) + '">' +
            '</div>' +
            '<div class="ss-move"><button data-act="up" ' + (i ? '' : 'disabled') + '>▲</button><button data-act="down" ' + (i < n - 1 ? '' : 'disabled') + '>▼</button></div>' +
            '<label class="ss-switch' + (home ? ' lock' : '') + '" title="' + (home ? '메인은 항상 보여요' : '메뉴에 보이기') + '"><input type="checkbox" data-f="active" ' + (r.active ? 'checked' : '') + (home ? ' disabled' : '') + '><i></i></label>' +
            '</div>';
    }
    function render() {
        var bg = document.getElementById('ss-bg');
        if (!bg) {
            bg = document.createElement('div'); bg.id = 'ss-bg'; bg.className = 'ss-bg';
            bg.innerHTML = '<div class="ss-card" role="dialog" aria-label="설정">' +
                '<div class="ss-head"><div class="ss-tabs" role="tablist">' +
                    '<button type="button" data-act="tab" data-v="design" role="tab">디자인</button>' +
                '</div><button class="ss-x" data-act="close" aria-label="닫기">✕</button></div>' +
                '<div class="ss-scroll"><div class="ss-pane" data-pane="cate"></div><div class="ss-pane" data-pane="design"></div></div>' +
                '<div class="ss-foot"><span class="ss-msg"></span>' +
                    '<button class="ss-btn ghost dz-only" data-act="dz-reset">기본값으로</button>' +
                    '<button class="ss-btn ghost dz-only" data-act="peek" title="누르고 있는 동안 창을 투명하게">미리보기</button>' +
                    '<button class="ss-btn ghost" data-act="close">취소</button><button class="ss-btn" data-act="save">저장</button></div>' +
                '</div>';
            document.body.appendChild(bg);
            bind(bg);
            if (window.siteDesign) window.siteDesign.mount(bg.querySelector('[data-pane=design]'));
        }
        bg.querySelectorAll('.ss-tabs button').forEach(function (b) { var on = b.dataset.v === st.tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
        bg.querySelectorAll('.ss-pane').forEach(function (p) { p.hidden = p.dataset.pane !== st.tab; });
        bg.querySelectorAll('.dz-only').forEach(function (b) { b.hidden = st.tab !== 'design'; });
        var pane = bg.querySelector('[data-pane=cate]'), list = pane.querySelector('.ss-list'), top = list ? list.scrollTop : 0;
        var actives = st.rows.filter(function (r) { return r.active; });
        pane.innerHTML =   // 카테고리(순서 · 이름 · 숨김 · 홈 화면 사진/이름 · 새 글/갤러리 카테고리)는 bang 과 같은 편집 화면 하나로 (bang 엔진 #cats)
                '<div class="ss-sec">카테고리</div>' +
                '<p class="ss-hint">순서 · 메뉴 이름 · 숨기기 · 카테고리마다 홈 화면 사진과 이름 · 글/갤러리 카테고리 추가는 <b>카테고리 편집</b>에서 해요 (bang 과 같은 화면).<br>홈 화면에 추가하면 <b>그때 보고 있는 카테고리</b>의 사진과 이름으로 추가돼요.</p>' +
                '<button type="button" class="ss-btn ss-catgo" data-act="cats-go" style="display:block;margin:6px 0 16px">카테고리 편집 열기</button>' +
                '<div class="ss-sec">처음 열 화면</div>' +
                '<select class="ss-select" data-f="start">' + actives.map(function (r) { return '<option value="' + r.hash + '"' + (r.hash === st.start ? ' selected' : '') + '>' + esc(r.name || r.def) + '</option>'; }).join('') + '</select>';

    }
    function bind(bg) {
        bg.addEventListener('click', function (e) {
            if (e.target === bg) return close();
            var b = e.target.closest('[data-act]'); if (!b) return;
            var row = b.closest('.ss-row'), i = row ? Number(row.dataset.i) : -1, act = b.dataset.act;
            if (act === 'close') return close();
            if (act === 'save') return save();
            if (act === 'cats-go') { close(); location.hash = 'cats'; return; }
            if (act === 'tab') { st.tab = b.dataset.v; return render(); }
            if (act === 'dz-reset') return window.siteDesign && window.siteDesign.reset(bg.querySelector('[data-pane=design]'));
            if (act === 'up' || act === 'down') {
                var j = act === 'up' ? i - 1 : i + 1;
                var t = st.rows[i]; st.rows[i] = st.rows[j]; st.rows[j] = t;
                return render();
            }
            if (act === 'icon') return iconMenu(b, i);
            if (act === 'pick') { var pop = b.closest('.ss-pop'); pop.remove(); return iconAction(b.dataset.v, Number(pop.dataset.i)); }
        });
        // 미리보기: 누르고 있는 동안 창을 투명하게 → 뒤의 화면이 보임
        bg.addEventListener('pointerdown', function (e) {
            if (!e.target.closest('[data-act=peek]')) return;
            bg.classList.add('peek');
            var off = function () { bg.classList.remove('peek'); document.removeEventListener('pointerup', off); document.removeEventListener('pointercancel', off); };
            document.addEventListener('pointerup', off); document.addEventListener('pointercancel', off);
        });
        bg.addEventListener('input', function (e) {
            var f = e.target.dataset.f; if (!f) return;
            if (f === 'start') { st.start = e.target.value; return; }
            var row = e.target.closest('.ss-row'); if (!row) return;
            var r = st.rows[Number(row.dataset.i)];
            if (f === 'active') { r.active = e.target.checked; if (!r.active && st.start === r.hash) st.start = 'home'; return render(); }
            r[f] = e.target.value.trim() ? e.target.value : '';
        });
    }
    function iconMenu(btn, i) {
        var card = btn.closest('.ss-card');
        card.querySelectorAll('.ss-pop').forEach(function (p) { p.remove(); });
        var pop = document.createElement('div');
        pop.className = 'ss-pop'; pop.dataset.i = i;
        pop.innerHTML = '<button data-act="pick" data-v="file">사진 올리기</button><button data-act="pick" data-v="url">사진 주소 넣기</button>' +
            (st.rows[i].icon || st.rows[i].file ? '<button data-act="pick" data-v="reset">기본으로</button>' : '');
        card.appendChild(pop);
        var a = btn.getBoundingClientRect(), c = card.getBoundingClientRect();
        pop.style.left = (a.left - c.left) + 'px';
        pop.style.top = (a.bottom - c.top + 4) + 'px';
        setTimeout(function () {
            document.addEventListener('pointerdown', function off(e) { if (!pop.contains(e.target)) { pop.remove(); document.removeEventListener('pointerdown', off, true); } }, true);
        }, 0);
    }
    function iconAction(v, i) {
        var r = st.rows[i];
        if (v === 'reset') { r.icon = ''; r.file = null; r.preview = ''; return render(); }
        if (v === 'url') {
            var u = prompt('사진 주소 (https://…)', /^https?:/.test(r.icon) ? r.icon : '');
            if (u == null) return;
            u = u.trim();
            if (u && !/^https?:\/\//.test(u)) return alert('https:// 로 시작하는 주소를 넣어 주세요.');
            r.icon = u; r.file = null; r.preview = ''; return render();
        }
        var inp = document.createElement('input');
        inp.type = 'file'; inp.accept = 'image/*';
        inp.onchange = function () {
            var f = inp.files && inp.files[0]; if (!f) return;
            square(f).then(function (out) { r.file = out; r.preview = out.url; render(); }, function () { alert('사진을 읽지 못했어요.'); });
        };
        inp.click();
    }
    // 정사각형 512px로 가운데 잘라서 JPEG (홈 화면 아이콘은 투명 배경을 못 씀)
    function square(file) {
        return new Promise(function (ok, fail) {
            var img = new Image();
            img.onload = function () {
                var s = Math.min(img.naturalWidth, img.naturalHeight), cv = document.createElement('canvas');
                cv.width = cv.height = 512;
                var cx = cv.getContext('2d');
                cx.fillStyle = '#ffffff'; cx.fillRect(0, 0, 512, 512);
                cx.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, 512, 512);
                cv.toBlob(function (blob) {
                    if (!blob) return fail();
                    blob.arrayBuffer().then(function (buf) { ok({ bytes: new Uint8Array(buf), url: URL.createObjectURL(blob) }); });
                }, 'image/jpeg', 0.9);
                URL.revokeObjectURL(img.src);
            };
            img.onerror = fail;
            img.src = URL.createObjectURL(file);
        });
    }
    function cateChanged() {
        var cur = CATEGORIES.filter(function (c) { return st.rows.some(function (r) { return r.hash === c.hash; }); });
        if (st.start !== (window.SITE_START || 'home') || cur.length !== st.rows.length) return true;
        return st.rows.some(function (r, i) { var c = cur[i]; return r.file || c.hash !== r.hash || (r.name || c.name) !== c.name || r.active !== c.active || (r.icon || '') !== (c.icon || '') || (r.app || '') !== (c.app || ''); });
    }
    function save() {
        var msg = document.querySelector('.ss-msg'), btn = document.querySelector('.ss-btn[data-act=save]');
        var dz = window.siteDesign && window.siteDesign.dirty(), cate = cateChanged();
        if (!dz && !cate) return close();
        if (dz && !cate) {
            btn.disabled = true; msg.textContent = '저장 중…';
            return window.siteDesign.save().then(function (where) {
                if (where === 'local') alert('이 기기에만 저장했어요.\n모든 기기에 적용하려면 오른쪽 위 자물쇠에 GitHub 토큰을 넣고 다시 저장해 주세요.');
                close();
            }, function (e) { btn.disabled = false; msg.textContent = ''; alert('저장하지 못했어요.\n' + (e.message || e)); });
        }
        if (!window.ghdb.hasToken()) return alert('저장하려면 오른쪽 위 자물쇠에 GitHub 토큰을 넣어 주세요.');
        btn.disabled = true; msg.textContent = '저장 중…';
        var repo = window.ghdb.repo(), files = {}, old = {};
        (cfg && cfg.categories || []).forEach(function (c) { if (c.icon) old[c.hash] = c.icon; });
        var uploads = st.rows.filter(function (r) { return r.file; });
        Promise.all(uploads.map(function (r) { return repo.putBlob(r.file.bytes, null, true); })).then(function (shas) {   // 홈 화면 아이콘은 폰이 직접 받아 가서 암호화 안 함
            uploads.forEach(function (r, k) {
                var p = ICON_DIR + r.hash + '-' + Date.now().toString(36) + '.jpg';
                files[p] = shas[k]; r.icon = p;
            });
            // 바뀐 사진 중 이 설정에서 올렸던 옛 파일은 지움
            st.rows.forEach(function (r) { var o = old[r.hash]; if (o && o !== r.icon && o.indexOf(ICON_DIR) === 0) files[o] = null; });
            var next = {
                version: 1, start: st.start,
                categories: st.rows.map(function (r) {
                    var o = { hash: r.hash, active: r.hash === 'home' ? true : r.active };
                    if (r.board) { o.board = true; if (r.photo) o.photo = true; o.name = r.name.trim() || r.def; }   // 글 · 갤러리 카테고리
                    else if (r.name.trim() && r.name.trim() !== r.def) o.name = r.name.trim();
                    if (r.icon) o.icon = r.icon;
                    if (r.app.trim()) o.app = r.app.trim();
                    return o;
                }).concat(st.hidden.map(function (h) { return { hash: h, active: false }; }))   // 파일이 없는 카테고리는 꺼 둔 채로 뒤에
            };
            var j = {}; j[FILE] = { fallback: {}, mutate: function (cur) {
                // 디자인 등 다른 설정은 그대로 두고 카테고리만
                var out = Object.assign({}, cur && typeof cur === 'object' ? cur : {}, next);
                out.updated_at = __kstAt(); return out;
            } };
            return (dz ? window.siteDesign.save() : Promise.resolve()).then(function () { return repo.commit('설정: 카테고리', files, j); }).then(function () {
                writeCache(next); apply(next);
                if (window.renderMenu) window.renderMenu();
                identity(current());
                close();
            });
        }).catch(function (e) {
            console.error(e);
            btn.disabled = false; msg.textContent = '';
            alert('저장하지 못했어요.\n' + (e.message || e));
        });
    }

    // 헤더 톱니바퀴: 토끼굴 메인 화면에서만 보임 (script.js의 loadPage가 showGear를 부름)
    function showGear(on) {
        var b = document.getElementById('btn-settings');
        if (b) b.style.display = on ? '' : 'none';
    }
    document.addEventListener('DOMContentLoaded', function () {
        var b = document.getElementById('btn-settings');
        if (b) { b.innerHTML = GEAR; b.addEventListener('click', function () { if (window.loadPageByHash) window.loadPageByHash('cats'); else location.hash = 'cats'; }); }   // 톱니 = 카테고리 편집 바로
        identity(current());
        (window.vault ? window.vault.ready : Promise.resolve()).then(load).then(loadAus);   // 잠금을 푼 뒤에
    });

    // 카테고리 편집에서 바뀐 AU (추가 · 이름 · 지움) → 묶음 목록에 넣을 줄 · 바뀐 게 없으면 null (줄의 hash 도 정해진 id 로 맞춤)
    function auEdits(rows, gone) {
        gone = gone.filter(isAu);
        var ch = rows.filter(function (r) { return isAu(r.hash) && (r.fresh || r.name !== r.was); });
        if (!ch.length && !gone.length) return Promise.resolve(null);
        return Promise.all([auMod(), window.ghdb.repo().readJSON(CAVE_IDX, null)]).then(function (a) {
            var M = a[0], list = M.merge(M.merge(M.SEED, aus), a[1] && a[1].groups), by = {};
            var add = function (x) { var e = M.edit(list, x); by[e.id] = e; return e; };
            gone.forEach(function (h) { add({ id: h.slice(3), del: 1 }); });
            ch.forEach(function (r) { r.hash = 'au-' + add({ id: r.hash.slice(3), name: r.name, fresh: r.fresh }).id; });   // 지웠던 이름으로 다시 만들면 그 AU 를 되살림
            var edits = Object.keys(by).map(function (k) { return by[k]; });
            return { list: list, merge: M.merge, edits: edits, gone: edits.filter(function (e) { return e.del; }).map(function (e) { return 'au-' + e.id; }) };
        });
    }
    // 카테고리 편집(#cats · bang 엔진과 같은 화면)에서 저장: 순서 · 이름 · 보임 + 글 · 갤러리 카테고리 + 홈 화면(웹앱) 사진 · 이름
    //   rows[].icon (지금 사진 · '' = 기본) · app (홈 화면 이름) · iconBytes (새로 고른 사진 → 여기서 올림 · 폰이 직접 받아 가서 암호화 안 함)
    function setCats(rows, opt) {
        var prev = {}; (cfg && cfg.categories || []).forEach(function (c) { prev[c.hash] = c; });
        var D = window.siteDual, inB = !!(D && D.mode() === 'b');   // 듀얼 모드 (site-dual.js): 편집 화면엔 지금 모드 카테고리만 → 다른 모드 것은 그대로 두고 B 목록 · B 처음 화면은 dual 에
        var START = (!inB && opt && opt.start) || (cfg && cfg.start) || 'home';   // 처음 열 화면 (카테고리 편집 맨 위) · B 에서 고른 건 dual.start
        var repo = window.ghdb.repo(), files = {}, ups = rows.filter(function (r) { return r.iconBytes; });
        return Promise.all(ups.map(function (r) { return repo.putBlob(r.iconBytes, null, true); })).then(function (shas) {
        return auEdits(rows, (opt && opt.gone) || []).then(function (au) {
        ups.forEach(function (r, k) { var p = ICON_DIR + r.hash + '-' + Date.now().toString(36) + '.jpg'; files[p] = shas[k]; r.icon = p; });
        rows.forEach(function (r) { var o = prev[r.hash] && prev[r.hash].icon; if (o && r.icon != null && o !== r.icon && o.indexOf(ICON_DIR) === 0) files[o] = null; });
        var cats = rows.map(function (r) {
            var o = { hash: r.hash, active: r.hash === 'home' ? true : r.active !== false }, b = BASE.find(function (x) { return x.hash === r.hash; }), p = prev[r.hash];
            if (r.board) { o.board = true; o.name = r.name; if (r.photo) o.photo = true; }
            else if (!isAu(r.hash) && r.name && (!b || r.name !== b.name)) o.name = r.name;   // AU 이름은 백업 묶음 목록에만
            var ic = r.icon != null ? r.icon : p && p.icon, ap = r.app != null ? r.app : p && p.app;
            if (ic) o.icon = ic;
            if (ap) o.app = ap;
            return o;
        });
        (cfg && cfg.categories || []).forEach(function (c) { if (au && au.gone.indexOf(c.hash) >= 0) return; if ((!c.board || (D && D.other(c.hash))) && !cats.some(function (x) { return x.hash === c.hash; })) cats.push(c); });   // 고정 페이지 · 다른 모드 카테고리는 그대로
        var j = {}; j[FILE] = { fallback: {}, mutate: function (cur) {
            var out = Object.assign({}, cur && typeof cur === 'object' ? cur : {}, { version: 1, start: START, categories: cats });
            if (D) {
                var du = Object.assign({}, out.dual || {}), hs = rows.map(function (r) { return r.hash; });
                if (inB) { du.b = hs; if (opt && opt.start) du.start = opt.start; }   // B 편집 = B 목록 그대로 (새로 만든 카테고리도 B)
                else du.b = (du.b || []).filter(function (h) { return hs.indexOf(h) < 0; });
                out.dual = du;
            }
            out.updated_at = __kstAt(); return out;
        } };
        if (au) j[CAVE_IDX] = { fallback: { rooms: {} }, mutate: function (cur) { cur = cur || { rooms: {} }; cur.groups = au.merge(cur.groups, au.edits); return cur; } };
        return repo.commit('설정: 카테고리', files, j).then(function (res) {
            if (au) setAus(au.merge(au.merge(au.list, au.edits), res && res[CAVE_IDX] && res[CAVE_IDX].groups));
            var c = (res && res[FILE]) || Object.assign({}, cfg || {}, { start: START, categories: cats });
            cfg = c; writeCache(c); apply(c);
            if (window.renderMenu) window.renderMenu();
            identity(current());
        });
        });
        });
    }

    window.siteSettings = { cfg: function () { return cfg || {}; }, use: function (c) { cfg = c; writeCache(c); apply(c); if (window.renderMenu) window.renderMenu(); identity(current()); }, open: open, identity: identity, showGear: showGear, reload: load, setCats: setCats, caveGroups: caveGroups, defIcon: DEFAULT_ICON };
})();
