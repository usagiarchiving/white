/* ==========================================================================
   vault.js — 사이트 잠금 (비밀번호 화면 · 처음 설정 · 복구 키 · 비밀번호 바꾸기 · 이 기기 잠그기)
   - 저장소의 데이터·사진은 암호화돼 있음 (vault-core.js). 비밀번호가 없으면 F12로 봐도 암호문뿐
   - 처음 한 번 비밀번호를 넣으면 이 기기가 키를 기억 → 다음부터는 바로 열림 (헤더 방패 → 지금 잠그기)
   - vault.json (공개): 비밀번호로 감싼 키 · 힌트 · 확인용 값.  vault.json 이 없으면 잠금 전(예전처럼 열림)
   - 화면은 window.vault.ready 가 끝난 뒤에 그려짐 (script.js · site-settings.js)
   ========================================================================== */
(function () {
var __kstAt = function (t) { var d = new Date(t == null ? Date.now() : t); return isNaN(d) ? '' : new Date(d.getTime() + 324e5).toISOString().slice(0, 23) + '+09:00'; };   // 저장 시각은 한국 시간 (세계 표준시 'Z' 쓰지 않음)
    var V = window.VaultCore;
    var root = document.documentElement;
    root.classList.add('vault-wait');
    var SCOPE = new URL('./', document.baseURI).pathname;   // sw.js 범위와 같음 (사이트 맨 위 /) · 글·케덕 화면(board/frame.html)도 <base> 로 같은 키
    var CFG_CACHE = 'vault_cfg';
    var KEEP = ['theme', 'gh_token'];                           // 잠글 때 남겨 두는 것 (나머지 기억은 지움)
    var MIN_LEN = 10;

    var cfg = null, key = null, readyDone = false, readyResolve;
    var ready = new Promise(function (r) { readyResolve = r; });

    function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
    function lsSet(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} }
    function ssGet(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }
    function ssSet(k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} }
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
    function $(id) { return document.getElementById(id); }
    function onBody(fn) { if (document.body) fn(); else document.addEventListener('DOMContentLoaded', fn); }
    function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
    function token() { return !!(window.ghdb && window.ghdb.hasToken()); }

    /* ---------------- 모양 ---------------- */
    var css = document.createElement('style');
    css.textContent =
        'html.vault-wait #wrap,html.vault-locked #wrap{visibility:hidden}' +
        '.vl-bg{position:fixed;inset:0;z-index:40000;background:var(--back-color,#fafafa);color:var(--main-color,#2c2c2e);display:flex;align-items:center;justify-content:center;padding:24px 16px;font-family:"Noto Serif KR",serif;overflow-y:auto;box-sizing:border-box}' +
        '.vl-bg.vl-modal{background:rgba(0,0,0,.28);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px)}' +
        '.vl-card{width:100%;max-width:330px;text-align:center;margin:auto}' +
        '.vl-modal .vl-card{background:var(--dropdown-bg,#fff);border-radius:14px;padding:24px 20px 18px;box-shadow:0 14px 40px rgba(0,0,0,.14);box-sizing:border-box}' +
        '.vl-title{font-size:15px;font-weight:600;letter-spacing:.08em;margin:0 0 18px;color:var(--title-color,#1c1c1e)}' +
        '.vl-text{font-size:12px;line-height:1.7;color:var(--sub-color,#8e8e93);margin:0 0 16px;word-break:keep-all;text-align:left}' +
        '.vl-text b{color:var(--main-color,#2c2c2e)}' +
        '.vl-input{display:block;width:100%;box-sizing:border-box;font:inherit;font-size:16px;padding:11px 12px;margin:0 0 9px;border:1px solid var(--divider-bg,rgba(0,0,0,.08));border-radius:10px;background:var(--input-bg,rgba(0,0,0,.03));color:inherit;outline:none;text-align:center}' +
        '.vl-input:focus{border-color:var(--point-color,#7a9c8d)}' +
        '.vl-btn{display:block;width:100%;font:inherit;font-size:13.5px;font-weight:600;padding:11px;margin-top:4px;border:none;border-radius:10px;background:var(--point-color,#7a9c8d);color:#fff;cursor:pointer}' +
        '.vl-btn[disabled]{opacity:.45;cursor:default}' +
        '.vl-btn.ghost{background:none;color:var(--sub-color,#8e8e93);font-weight:400}' +
        '.vl-err{color:#c0504d;font-size:12px;min-height:18px;margin-top:8px;line-height:1.5}' +
        '.vl-hint{font-size:12px;color:var(--sub-color,#8e8e93);margin-top:12px;line-height:1.6;word-break:keep-all;white-space:pre-wrap}' +
        '.vl-link{background:none;border:none;color:var(--sub-color,#8e8e93);font:inherit;font-size:11.5px;text-decoration:underline;cursor:pointer;margin-top:16px;padding:4px}' +
        '.vl-key{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:13px;word-break:break-all;padding:12px;border-radius:10px;background:var(--input-bg,rgba(0,0,0,.03));border:1px dashed var(--point-color,#7a9c8d);user-select:all;-webkit-user-select:all;margin-bottom:8px}' +
        '.vl-steps{text-align:left;font-size:12px;line-height:1.7;padding-left:18px;margin:14px 0;color:var(--main-color,#2c2c2e);word-break:keep-all}' +
        '.vl-steps a{color:var(--point-color,#7a9c8d)}' +
        '.vl-check{display:flex;gap:8px;align-items:center;justify-content:center;font-size:12px;margin:6px 0 10px}' +
        '.vl-row{display:flex;gap:8px}.vl-row .vl-btn{flex:1}' +
        /* 첫 잠금 화면 — luvlinks 'This user is a bunny' 디자인 (그림: lock/) */
        '.vl-bg.vl-lock{background:#f4f1f2 url(lock/bg-m.webp) center/cover no-repeat;color:#23262e;font-family:"IBM Plex Sans KR","Apple SD Gothic Neo","Pretendard",system-ui,sans-serif;overflow-x:hidden;padding:max(24px,env(safe-area-inset-top)) 16px max(24px,env(safe-area-inset-bottom));animation:vlkIn .5s ease both;transition:opacity .3s}' +
        '@media (min-aspect-ratio:1/1){.vl-bg.vl-lock{background-image:url(lock/bg.webp)}}' +
        '.vl-lock.out{opacity:0}' +
        '.vl-lock .vl-card{max-width:360px;display:flex;flex-direction:column;align-items:center}' +
        '.vlk-pf{width:306px;max-width:100%}' +
        '.vlk-pill,.vlk-pw{background:rgba(255,255,255,.58);-webkit-backdrop-filter:blur(18px);backdrop-filter:blur(18px);border:1px solid rgba(255,255,255,.9);border-radius:999px;box-shadow:0 7px 17px -2px rgba(40,40,70,.1);box-sizing:border-box}' +
        '.vlk-pill{display:flex;align-items:center;gap:11px;height:56px;padding:0 7px;text-align:left;cursor:pointer;-webkit-user-select:none;user-select:none;transition:transform .25s}' +
        '.vlk-pill:active{transform:scale(.985)}' +
        '.vlk-av{width:41px;height:41px;flex:none;border-radius:50%;background:rgba(255,255,255,.82);border:1px solid #fff;overflow:hidden;box-sizing:border-box}' +
        '.vlk-av img{width:100%;height:100%;object-fit:cover;display:block}' +
        '.vlk-pt{min-width:0;line-height:1.3}' +
        '.vlk-pt b{display:block;font-size:14.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
        '.vlk-pt span{display:block;font-size:11.5px;color:#7b8290;margin-top:2px}' +
        '.vlk-stage{position:relative;width:100%;height:min(290px,74vw);margin:20px 0 18px;touch-action:pan-y;-webkit-user-select:none;user-select:none}' +
        '.vlk-ring{position:absolute;left:50%;top:calc(42% + 2px);width:0;height:0}' +
        '.vlk-ring img{position:absolute;object-fit:contain;cursor:pointer;-webkit-user-drag:none;touch-action:pan-y;will-change:transform,opacity,filter}' +
        '.vlk-form{position:relative;transform:translateY(-39px)}' +
        '.vlk-pw{display:flex;align-items:center;width:240px;max-width:100%;height:44px;padding:0 5px 0 18px;transition:opacity .2s}' +
        '.vlk-pw input{flex:1;min-width:0;border:0;background:none;outline:none;font:inherit;font-size:16px;color:inherit;text-align:center;padding:0 0 0 28px;letter-spacing:.06em}' +
        '.vlk-pw input:-webkit-autofill{-webkit-text-fill-color:#23262e;transition:background-color 99999s}' +
        '.vlk-pw input::placeholder{color:#a3a8b3;letter-spacing:.04em;font-size:13px}' +
        '.vlk-go{flex:none;width:34px;height:34px;border-radius:50%;border:1px solid #fff;background:rgba(255,255,255,.82);color:#23262e;display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0}' +
        '.vlk-go[disabled]{opacity:.5}' +
        '.vlk-form.busy .vlk-pw{opacity:.6}' +
        '.vlk-form.shake .vlk-pw{animation:vlkShake .4s}' +
        '.vlk-more{position:absolute;left:0;right:0;top:100%;display:grid;grid-template-rows:0fr;opacity:0;transform:translateY(-6px);transition:grid-template-rows .5s cubic-bezier(.22,1,.36,1),opacity .4s ease,transform .5s cubic-bezier(.22,1,.36,1)}' +
        '.vlk-more>div{overflow:hidden;min-height:0;display:flex;flex-direction:column;align-items:center;padding-top:2px}' +
        '.vl-card.open .vlk-more{grid-template-rows:1fr;opacity:1;transform:none}' +
        '.vl-lock .vl-err{color:#b0646a;font-size:11.5px;min-height:16px;margin-top:10px}' +
        '.vl-lock .vl-hint{color:#7b8290;font-size:11.5px;margin-top:0}' +
        '.vl-lock .vl-link{color:#9aa0ab;font-size:11px;margin-top:4px;padding:4px;text-underline-offset:2px}' +
        '@keyframes vlkIn{from{opacity:0}}' +
        '@keyframes vlkShake{20%,60%{transform:translateX(-6px)}40%,80%{transform:translateX(6px)}}';
    document.head.appendChild(css);

    function screen(html, modal) {
        var old = $('vault-ui'); if (old) old.remove();
        var pv = $('page-veil'); if (pv) { pv.classList.add('out'); pv.classList.remove('on', 'now'); }   // 로딩막 걷고 잠금 화면
        var bg = document.createElement('div');
        bg.id = 'vault-ui';
        bg.className = 'vl-bg' + (modal ? ' vl-modal' : '');
        bg.innerHTML = '<div class="vl-card">' + html + '</div>';
        document.body.appendChild(bg);
        if (modal) bg.addEventListener('click', function (e) {
            if (e.target === bg || (e.target.closest && e.target.closest('[data-act=close]'))) bg.remove();
        });
        return bg;
    }
    function closeUi() { var el = $('vault-ui'); if (el) el.remove(); }

    /* ---------------- 서비스 워커 (사진·파일을 풀어 주는 일꾼) ---------------- */
    function waitController(ms) {
        return new Promise(function (ok) {
            if (navigator.serviceWorker.controller) return ok();
            var t = setTimeout(ok, ms);
            navigator.serviceWorker.addEventListener('controllerchange', function () { clearTimeout(t); ok(); }, { once: true });
        });
    }
    async function ensureSW() {
        if (!('serviceWorker' in navigator)) return;
        try {
            await navigator.serviceWorker.register('sw.js');
            await Promise.race([navigator.serviceWorker.ready, wait(5000)]);
            if (!navigator.serviceWorker.controller) await waitController(4000);
            var c = navigator.serviceWorker.controller;
            if (c) { c.postMessage({ vault: 'changed' }); return; }
            // 강력 새로고침 등으로 일꾼 없이 열렸으면 한 번만 다시 열기 (사진을 풀려면 필요)
            if (!ssGet('vault_reload')) { ssSet('vault_reload', '1'); location.reload(); await new Promise(function () {}); }
        } catch (e) { console.warn('[vault] sw', e); }
    }

    /* ---------------- 시작 ---------------- */
    function finish() {
        if (readyDone) return;
        readyDone = true;
        root.classList.remove('vault-wait', 'vault-locked');
        closeUi();
        updateButton();
        readyResolve();
    }
    async function fetchCfg() {
        var r = await fetch('vault.json?t=' + Date.now(), { cache: 'no-store' });
        if (r.status === 404) return null;
        if (!r.ok) throw new Error('vault.json ' + r.status);
        return r.json();
    }
    async function tryRemembered(c) {
        try { key = await V.loadKey(SCOPE); } catch (e) { key = null; }
        if (key && await V.checkKey(c, key)) return true;
        key = null;
        return false;
    }
    async function start() {
        try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}   // 기기가 이 사이트 저장소(잠금 키 · 토큰 · 알림)를 함부로 비우지 않게 부탁
        var cached = null;
        try { cached = JSON.parse(lsGet(CFG_CACHE) || 'null'); } catch (e) {}
        // 이 기기가 이미 열려 있으면 기다리지 않고 바로 (설정은 뒤에서 새로 받음)
        if (cached && cached.wrap && await tryRemembered(cached)) {
            cfg = cached;
            await ensureSW();
            finish();
            fetchCfg().then(function (c) { if (c) { cfg = c; lsSet(CFG_CACHE, JSON.stringify(c)); } }).catch(function () {});
            return;
        }
        var c;
        try { c = await fetchCfg(); }
        catch (e) {
            if (cached && cached.wrap) c = cached;
            else return onBody(showOffline);
        }
        if (!c) { lsSet(CFG_CACHE, null); cfg = null; return onBody(finish); }   // 아직 잠금 설정 전
        cfg = c; lsSet(CFG_CACHE, JSON.stringify(c));
        if (await tryRemembered(c)) { await ensureSW(); return onBody(finish); }
        onBody(showLock);
    }
    function showOffline() {
        root.classList.add('vault-locked');
        var bg = screen('<div class="vl-title">토끼굴</div><p class="vl-hint">연결을 확인하지 못했어요.</p><button class="vl-btn" data-act="retry">다시 시도</button>');
        bg.querySelector('[data-act=retry]').onclick = function () { closeUi(); start(); };
    }

    /* ---------------- 잠금 화면 ---------------- */
    function showLock() {
        root.classList.add('vault-locked');
        var mode = 'pw';
        var bg = screen(
            '<div class="vlk-pf"><div class="vlk-pill"><div class="vlk-av"><img src="lock/avatar.webp" alt=""></div>' +
                '<div class="vlk-pt"><b>This user is a bunny</b><span>@bang · fearless</span></div></div></div>' +
            '<div class="vlk-stage"><div class="vlk-ring">' +
                [1, 2, 3, 4, 1, 2].map(function (n) { return '<img src="lock/b' + n + '.webp" alt="" draggable="false">'; }).join('') +
            '</div></div>' +
            '<form class="vlk-form" autocomplete="on">' +
                '<input type="text" name="username" autocomplete="username" value="토끼굴" style="display:none">' +
                '<div class="vlk-pw"><input id="vl-pw" type="password" name="password" autocomplete="current-password" placeholder="password">' +
                '<button class="vlk-go" type="submit" aria-label="열기"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button></div>' +
                '<div class="vl-err" id="vl-err"></div>' +
                '<div class="vlk-more"><div>' +
                    (cfg.hint ? '<div class="vl-hint">힌트 · ' + esc(cfg.hint) + '</div>' : '') +
                    '<button type="button" class="vl-link" id="vl-mode">비밀번호를 잊었어요 (복구 키로 열기)</button>' +
                '</div></div>' +
            '</form>');
        bg.classList.add('vl-lock');
        var card = bg.querySelector('.vl-card');
        bg.querySelector('.vlk-pill').onclick = function () { card.classList.toggle('open'); };
        bunnyRing(bg);
        var form = bg.querySelector('form'), inp = $('vl-pw'), err = $('vl-err'), btn = form.querySelector('.vlk-go');
        $('vl-mode').onclick = function () {
            mode = mode === 'pw' ? 'rk' : 'pw';
            inp.value = ''; err.textContent = '';
            inp.type = mode === 'pw' ? 'password' : 'text';
            inp.placeholder = mode === 'pw' ? '비밀번호' : '복구 키';
            inp.autocomplete = mode === 'pw' ? 'current-password' : 'off';
            this.textContent = mode === 'pw' ? '비밀번호를 잊었어요 (복구 키로 열기)' : '비밀번호로 열기';
            inp.focus();
        };
        form.onsubmit = async function (e) {
            e.preventDefault();
            var v = inp.value;
            if (!v) return;
            btn.disabled = true; form.classList.add('busy'); form.classList.remove('shake'); err.textContent = '';
            var raw = null;
            try {
                if (mode === 'pw') raw = await V.unwrapWithPassword(cfg, v);
                else {
                    raw = V.unb64(v);
                    if (raw.length !== 32 || !(await V.checkKey(cfg, await V.importDek(raw, false)))) throw new Error('bad');
                }
            } catch (x) {
                await wait(600);
                btn.disabled = false; form.classList.remove('busy'); void form.offsetWidth; form.classList.add('shake');
                err.textContent = !window.isSecureContext ? '지금은 보안(https) 주소가 아니라서 열 수 없어요. 비밀번호는 맞아요. 주소창이 https:// 로 시작할 때 다시 시도해 주세요.'
                    : mode === 'pw' ? '비밀번호가 맞지 않아요.' : '복구 키가 맞지 않아요.';
                inp.select();
                return;
            }
            key = await V.saveKey(SCOPE, raw);
            ssSet('vault_reload', '');
            await ensureSW();
            var viaRecovery = mode === 'rk';
            bg.classList.add('out'); await wait(300);
            finish();
            if (viaRecovery) setTimeout(function () { changePassword(raw); }, 300);
            else raw.fill(0);
        };
    }

    /* 잠금 화면 토끼 원 — 천천히 계속 돎 · 밀면 돌고 · 누르면 그 토끼가 앞으로 · 화면 폭에 맞춰 크기 */
    function bunnyRing(bg) {
        var st = bg.querySelector('.vlk-stage'), ring = bg.querySelector('.vlk-ring'), cards = [].slice.call(ring.children);
        var N = cards.length, RX = 0, RY = 0, SPEED = -1 / 4.5, pos = 3, vel = SPEED, drag = null, hold = 0, t0 = performance.now();
        var calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
        function fit() {
            var k = Math.min(1, (st.clientWidth || 360) / 390), s = Math.round(159 * k);
            var m = innerWidth < 600 ? .93 : 1;   // 휴대폰은 간격 조금 좁게
            RX = 148.5 * k * m; RY = 57.4 * k * m;
            cards.forEach(function (c) { c.style.width = c.style.height = s + 'px'; c.style.left = c.style.top = (-s / 2) + 'px'; });
        }
        function place() {
            cards.forEach(function (c, i) {
                var a = (i - pos) / N * 2 * Math.PI, co = Math.cos(a), f = (co + 1) / 2;
                c.style.transform = 'translate3d(' + (RX * Math.sin(a)).toFixed(1) + 'px,' + (RY * co).toFixed(1) + 'px,0) perspective(600px) rotateY(' + (Math.sin(a) * 28).toFixed(1) + 'deg) scale(' + (.62 + .38 * f).toFixed(3) + ')';
                c.style.opacity = (.22 + .78 * f).toFixed(3);
                c.style.filter = 'blur(' + ((1 - f) * 2.5).toFixed(2) + 'px)';
                c.style.zIndex = Math.round(f * 100);
            });
        }
        function tick(t) {
            if (!bg.isConnected) { removeEventListener('resize', fit); removeEventListener('pointermove', move); removeEventListener('pointerup', up); return; }
            var dt = Math.min(.05, (t - t0) / 1000); t0 = t;
            if (!drag) { var goal = calm ? 0 : SPEED; if (hold > 0) { hold -= dt; goal = 0; } vel += (goal - vel) * Math.min(1, dt * 1.6); pos += vel * dt; }
            place();
            requestAnimationFrame(tick);
        }
        function move(e) {
            if (!drag) return;
            var now = performance.now(), dx = e.clientX - drag.lx;
            drag.moved = Math.max(drag.moved, Math.abs(e.clientX - drag.x));
            pos = drag.p - (e.clientX - drag.x) / 120;
            if (now > drag.lt) drag.v = -dx / 120 / ((now - drag.lt) / 1000);
            drag.lx = e.clientX; drag.lt = now;
        }
        function up(e) {
            if (!drag) return;
            var d = drag; drag = null;
            if (d.moved < 6 && e.target.parentNode === ring) {
                var k = ((cards.indexOf(e.target) - pos) % N + N) % N; if (k > N / 2) k -= N;
                vel = k * 1.8; hold = .4; return;
            }
            vel = Math.max(-4, Math.min(4, d.v)); hold = 0;
        }
        st.addEventListener('pointerdown', function (e) { drag = { x: e.clientX, p: pos, lx: e.clientX, lt: performance.now(), v: 0, moved: 0 }; });
        addEventListener('pointermove', move);
        addEventListener('pointerup', up);
        addEventListener('resize', fit);
        fit(); place();
        requestAnimationFrame(tick);
    }

    /* ---------------- 헤더 방패 버튼 ---------------- */
    var SHIELD = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6l7-3z"/>{X}</svg>';
    function updateButton() {
        var b = $('btn-vault');
        if (!b) {
            var key0 = $('btn-key'); if (!key0) return;
            b = document.createElement('button');
            b.id = 'btn-vault'; b.className = 'nav-icon-btn';
            b.onclick = openPanel;
            key0.parentNode.insertBefore(b, key0);
        }
        b.innerHTML = SHIELD.replace('{X}', cfg ? '<path d="M9 12l2 2 4-4"/>' : '');
        b.title = cfg ? '잠금 (지금 잠그기 · 비밀번호 바꾸기)' : '잠금 설정';
        b.style.display = cfg || token() ? '' : 'none';
    }
    document.addEventListener('DOMContentLoaded', function () { if (readyDone) updateButton(); });

    function openPanel() {
        if (!cfg) return setup();
        var bg = screen(
            '<div class="vl-title">잠금</div>' +
            '<p class="vl-text">사이트의 데이터와 사진은 모두 암호화돼 있어요. 이 기기는 비밀번호를 기억하고 있어서 바로 열려요.</p>' +
            '<button class="vl-btn" data-act="lock">이 기기 지금 잠그기</button>' +
            '<button class="vl-btn ghost" data-act="change">비밀번호 · 힌트 바꾸기</button>' +
            (token() ? '<button class="vl-btn ghost" data-act="rk">복구 키 다시 보기</button>' +
                       '<button class="vl-btn ghost" data-act="enc">암호화 실행 (안 잠긴 파일 잠그기)</button>' : '') +
            '<button class="vl-btn ghost" data-act="close">닫기</button>', true);
        bg.querySelector('[data-act=lock]').onclick = lockNow;
        bg.querySelector('[data-act=change]').onclick = function () { changePassword(null); };
        var rkb = bg.querySelector('[data-act=rk]'); if (rkb) rkb.onclick = showRecovery;
        var enb = bg.querySelector('[data-act=enc]'); if (enb) enb.onclick = runEncrypt;
    }

    // 복구 키 다시 보기: 비밀번호를 한 번 더 확인하고 보여 줌 (VAULT_KEY Secret을 다시 넣을 때)
    function showRecovery() {
        var bg = screen(
            '<form>' +
            '<div class="vl-title">복구 키 다시 보기</div>' +
            '<input type="text" name="username" autocomplete="username" value="토끼굴" style="display:none">' +
            '<input class="vl-input" id="vl-cur" type="password" autocomplete="current-password" placeholder="비밀번호">' +
            '<div class="vl-err" id="vl-err"></div>' +
            '<div class="vl-row"><button type="button" class="vl-btn ghost" data-act="close">취소</button><button class="vl-btn" type="submit">보기</button></div>' +
            '</form>', true);
        bg.querySelector('form').onsubmit = async function (e) {
            e.preventDefault();
            var btn = this.querySelector('[type=submit]'), err = $('vl-err');
            btn.disabled = true; err.textContent = '';
            var raw;
            try { raw = await V.unwrapWithPassword(cfg, $('vl-cur').value); }
            catch (x) { await wait(600); btn.disabled = false; err.textContent = '비밀번호가 맞지 않아요.'; return; }
            var rk = V.b64url(raw); raw.fill(0);
            var b2 = screen(
                '<div class="vl-title">복구 키</div>' +
                '<p class="vl-text">이 키만 있으면 누구든 열 수 있으니 남에게 보여 주지 마세요.</p>' +
                '<div class="vl-key">' + rk + '</div>' +
                '<button class="vl-btn ghost" data-act="copy">복사하기</button>' +
                '<ol class="vl-steps"><li><a href="' + secretsUrl() + '" target="_blank" rel="noopener">GitHub Secret 만들기</a> → Name: <b>VAULT_KEY</b> → Secret: 복구 키 붙여넣기 → Add secret<br>' +
                '<span style="color:var(--sub-color)">Settings → Secrets and variables → Actions 의 <b>Secrets</b> 탭 → <b>Repository secrets</b> 에 있어야 해요 (Variables·Environment 아님)</span></li></ol>' +
                '<button class="vl-btn ghost" data-act="close">닫기</button>', true);
            b2.querySelector('[data-act=copy]').onclick = function () {
                var b = this;
                (navigator.clipboard ? navigator.clipboard.writeText(rk) : Promise.reject()).then(function () { b.textContent = '복사했어요'; }, function () { b.textContent = '길게 눌러 복사해 주세요'; });
            };
        };
    }

    async function lockNow() {
        if (!confirm('이 기기를 잠글까요?\n다시 열려면 비밀번호가 필요해요.')) return;
        try { await V.forgetKey(SCOPE); } catch (e) {}
        try { if (navigator.serviceWorker && navigator.serviceWorker.controller) navigator.serviceWorker.controller.postMessage({ vault: 'locked' }); } catch (e) {}
        // 화면이 기억해 둔 내용(캐시)도 지움 — 테마와 글쓰기 토큰만 남김
        try {
            var drop = [];
            for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (KEEP.indexOf(k) < 0) drop.push(k); }
            drop.forEach(function (k) { localStorage.removeItem(k); });
        } catch (e) {}
        try { sessionStorage.clear(); } catch (e) {}
        try { if (window.caches) { var ks = await caches.keys(); await Promise.all(ks.map(function (k) { return caches.delete(k); })); } } catch (e) {}
        location.reload();
    }

    /* ---------------- 비밀번호 검사 ---------------- */
    function pwProblem(pw, pw2, hint) {
        if (pw.length < MIN_LEN) return '비밀번호는 ' + MIN_LEN + '자 이상으로 해 주세요.';
        if (pw !== pw2) return '두 비밀번호가 달라요.';
        if (/^(.)\1+$/.test(pw) || /^(0123456789|1234567890|abcdefghij|qwertyuiop)/i.test(pw)) return '너무 쉬운 비밀번호예요.';
        if (!hint.trim()) return '힌트를 적어 주세요. (모두에게 보여요)';
        var h = hint.toLowerCase(), p = pw.toLowerCase();
        if (h.indexOf(p) > -1 || (p.length >= 4 && h.replace(/\s/g, '').indexOf(p.replace(/\s/g, '')) > -1)) return '힌트에 비밀번호가 들어 있어요.';
        return '';
    }
    var PW_FIELDS = function (hint) {
        return '<input type="text" name="username" autocomplete="username" value="토끼굴" style="display:none">' +
            '<input class="vl-input" id="vl-new" type="password" autocomplete="new-password" placeholder="새 비밀번호 (' + MIN_LEN + '자 이상)">' +
            '<input class="vl-input" id="vl-new2" type="password" autocomplete="new-password" placeholder="한 번 더">' +
            '<input class="vl-input" id="vl-hint" type="text" autocomplete="off" placeholder="힌트 (모두에게 보여요)" value="' + esc(hint || '') + '">';
    };

    /* ---------------- 처음 설정 ---------------- */
    function setup() {
        if (!token()) return alert('잠금 설정은 글쓰기가 켜진 기기에서 할 수 있어요.\n오른쪽 위 자물쇠에 GitHub 토큰을 먼저 넣어 주세요.');
        var bg = screen(
            '<form>' +
            '<div class="vl-title">잠금 설정</div>' +
            '<p class="vl-text">이 비밀번호가 있어야 사이트를 열 수 있어요. 저장소의 데이터와 사진이 모두 암호화돼서, F12나 GitHub에서 봐도 알아볼 수 없게 돼요.<br><br>' +
            '· <b>' + MIN_LEN + '자 이상</b>, 남이 짐작 못 하는 것 (이름·생일·쉬운 단어 X)<br>· 힌트는 <b>누구나 볼 수 있어요</b>. 나만 알아듣게<br>· 잊으면 복구 키로만 열 수 있어요</p>' +
            PW_FIELDS('') +
            '<div class="vl-err" id="vl-err"></div>' +
            '<div class="vl-row"><button type="button" class="vl-btn ghost" data-act="close">취소</button><button class="vl-btn" type="submit">다음</button></div>' +
            '</form>', true);
        bg.querySelector('form').onsubmit = async function (e) {
            e.preventDefault();
            var pw = $('vl-new').value, hint = $('vl-hint').value.trim(), err = $('vl-err');
            var bad = pwProblem(pw, $('vl-new2').value, hint);
            if (bad) { err.textContent = bad; return; }
            var btn = this.querySelector('[type=submit]');
            btn.disabled = true; btn.textContent = '만드는 중…';
            var raw = crypto.getRandomValues(new Uint8Array(32));
            var w = await V.wrapWithPassword(raw, pw);
            var k = await V.importDek(raw, false);
            var next = { v: 1, kdf: w.kdf, wrap: w.wrap, hint: hint, check: await V.makeCheck(k), created_at: __kstAt() };
            setupKey(raw, next);
        };
    }
    function secretsUrl() { return 'https://github.com/' + window.ghdb.owner + '/' + window.ghdb.repoName + '/settings/secrets/actions/new'; }
    function setupKey(raw, next) {
        var rk = V.b64url(raw);
        var bg = screen(
            '<div class="vl-title">복구 키</div>' +
            '<p class="vl-text">비밀번호를 잊었을 때 쓰는 열쇠예요. <b>지금 한 번만</b> 보여 줘요. 이 키만 있으면 누구든 열 수 있으니 남에게 보여 주지 마세요.</p>' +
            '<div class="vl-key" id="vl-rk">' + rk + '</div>' +
            '<button class="vl-btn ghost" data-act="copy">복사하기</button>' +
            '<ol class="vl-steps">' +
                '<li>복구 키를 <b>사진·메모 등 안전한 곳</b>에 따로 보관</li>' +
                '<li><a href="' + secretsUrl() + '" target="_blank" rel="noopener">GitHub Secret 만들기</a> → Name: <b>VAULT_KEY</b> → Secret: 복구 키 붙여넣기 → Add secret<br><span style="color:var(--sub-color)">Settings → Secrets and variables → Actions 의 <b>Secrets</b> 탭 → <b>Repository secrets</b> 에 생겨야 해요 (Variables·Environment 아님). 시온 메시지·캘린더 같은 자동 작업이 이 키로 읽고 써요</span></li>' +
            '</ol>' +
            '<label class="vl-check"><input type="checkbox" id="vl-done"> 둘 다 했어요</label>' +
            '<div class="vl-err" id="vl-err"></div>' +
            '<div class="vl-row"><button class="vl-btn ghost" data-act="close">취소</button><button class="vl-btn" data-act="go" disabled>암호화 시작</button></div>', true);
        bg.querySelector('[data-act=copy]').onclick = function () {
            var b = this;
            (navigator.clipboard ? navigator.clipboard.writeText(rk) : Promise.reject()).then(function () { b.textContent = '복사했어요'; }, function () { b.textContent = '길게 눌러 복사해 주세요'; });
        };
        $('vl-done').onchange = function () { bg.querySelector('[data-act=go]').disabled = !this.checked; };
        bg.querySelector('[data-act=go]').onclick = async function () {
            var btn = this, err = $('vl-err');
            btn.disabled = true; btn.textContent = '저장 중…'; err.textContent = '';
            try {
                var repo = window.ghdb.repo();
                await repo.commit('보안: 잠금 설정', {}, { 'vault.json': { fallback: null, mutate: function (cur) {
                    if (cur && cur.wrap) throw new Error('이미 다른 기기에서 잠금을 설정했어요. 새로고침해 주세요.');
                    return next;
                } } });
                cfg = next; lsSet(CFG_CACHE, JSON.stringify(next));
                key = await V.saveKey(SCOPE, raw);
                raw.fill(0);
                await ensureSW();
                updateButton();
                runEncrypt();
            } catch (x) {
                btn.disabled = false; btn.textContent = '암호화 시작';
                err.textContent = '저장하지 못했어요. ' + (x.message || x);
            }
        };
    }

    // 저장소 전체 암호화는 GitHub Actions(vault.yml)가 함 → 끝날 때까지 지켜봄
    var WF = '/actions/workflows/vault.yml';
    async function runEncrypt() {
        var bg = screen('<div class="vl-title">암호화 중</div><p class="vl-hint" id="vl-st">GitHub에 맡기는 중…</p><div class="vl-err" id="vl-err"></div><div id="vl-after"></div>', true);
        var st = $('vl-st'), err = $('vl-err'), after = $('vl-after');
        var repo = window.ghdb.repo();
        var t0 = Date.now();
        try {
            await repo.api(WF + '/dispatches', { method: 'POST', body: { ref: 'main', inputs: { mode: 'encrypt' } } });
        } catch (x) {
            err.textContent = '시작하지 못했어요. ' + (x.message || x);
            after.innerHTML = '<button class="vl-btn" data-act="again">다시 시도</button>';
            after.querySelector('button').onclick = runEncrypt;
            return;
        }
        st.textContent = '데이터와 사진을 잠그는 중… (보통 1~3분)';
        for (var i = 0; i < 120; i++) {
            await wait(6000);
            if (!document.body.contains(bg)) return;
            var runs;
            try { runs = await repo.api(WF + '/runs?event=workflow_dispatch&per_page=5'); } catch (x) { continue; }
            var run = (runs.workflow_runs || []).find(function (r) { return new Date(r.created_at).getTime() >= t0 - 60000; });
            if (!run) continue;
            if (run.status !== 'completed') { st.textContent = '데이터와 사진을 잠그는 중… (' + Math.round((Date.now() - t0) / 1000) + '초)'; continue; }
            if (run.conclusion === 'success') {
                bg.querySelector('.vl-title').textContent = '다 잠갔어요';
                st.innerHTML = '이제 저장소의 데이터와 사진은 비밀번호 없이는 볼 수 없어요.<br>다른 기기에서는 처음 한 번 비밀번호를 넣으면 돼요.';
                after.innerHTML = '<button class="vl-btn" data-act="reload">새로고침</button>';
                after.querySelector('button').onclick = function () { location.reload(); };
                return;
            }
            st.textContent = '';
            err.innerHTML = '암호화하지 못했어요. VAULT_KEY Secret이 <b>Repository secrets</b>에 있는지, 복구 키와 똑같은지 확인해 주세요. (방패 → 복구 키 다시 보기)<br><a href="' + esc(run.html_url) + '" target="_blank" rel="noopener">기록 보기</a>';
            after.innerHTML = '<div class="vl-row"><button class="vl-btn ghost" data-act="close">닫기</button><button class="vl-btn" data-act="again">다시 시도</button></div>';
            after.querySelector('[data-act=again]').onclick = runEncrypt;
            return;
        }
        st.textContent = '아직 끝나지 않았어요. 잠시 뒤 새로고침해 보세요.';
    }

    /* ---------------- 비밀번호 · 힌트 바꾸기 ---------------- */
    function changePassword(raw) {
        if (!token()) {
            if (raw) raw.fill(0);
            return alert(raw ? '복구 키로 열었어요.\n비밀번호를 바꾸려면 자물쇠에 GitHub 토큰을 넣은 뒤 방패 → 비밀번호 바꾸기를 눌러 주세요.'
                : '비밀번호를 바꾸려면 오른쪽 위 자물쇠에 GitHub 토큰을 먼저 넣어 주세요.');
        }
        var bg = screen(
            '<form>' +
            '<div class="vl-title">' + (raw ? '새 비밀번호 정하기' : '비밀번호 · 힌트 바꾸기') + '</div>' +
            (raw ? '<p class="vl-text">복구 키로 열었어요. 새 비밀번호를 정해 두세요. (복구 키와 데이터는 그대로예요)</p>'
                 : '<input class="vl-input" id="vl-cur" type="password" autocomplete="current-password" placeholder="지금 비밀번호 (또는 복구 키)">') +
            PW_FIELDS(cfg.hint) +
            '<div class="vl-err" id="vl-err"></div>' +
            '<div class="vl-row"><button type="button" class="vl-btn ghost" data-act="close">' + (raw ? '나중에' : '취소') + '</button><button class="vl-btn" type="submit">바꾸기</button></div>' +
            '</form>', true);
        bg.querySelector('form').onsubmit = async function (e) {
            e.preventDefault();
            var pw = $('vl-new').value, hint = $('vl-hint').value.trim(), err = $('vl-err');
            var bad = pwProblem(pw, $('vl-new2').value, hint);
            if (bad) { err.textContent = bad; return; }
            var btn = this.querySelector('[type=submit]');
            btn.disabled = true; btn.textContent = '바꾸는 중…'; err.textContent = '';
            try {
                var r = raw;
                if (!r) {
                    var cur = $('vl-cur').value;
                    try { r = await V.unwrapWithPassword(cfg, cur); }
                    catch (x) {
                        r = null;
                        try { var t = V.unb64(cur); if (t.length === 32 && await V.checkKey(cfg, await V.importDek(t, false))) r = t; } catch (y) {}
                    }
                    if (!r) throw new Error('지금 비밀번호가 맞지 않아요.');
                }
                var w = await V.wrapWithPassword(r, pw);
                var next = Object.assign({}, cfg, { kdf: w.kdf, wrap: w.wrap, hint: hint, updated_at: __kstAt() });
                await window.ghdb.repo().commit('보안: 비밀번호 변경', {}, { 'vault.json': { fallback: null, mutate: function () { return next; } } });
                r.fill(0);
                cfg = next; lsSet(CFG_CACHE, JSON.stringify(next));
                screen('<div class="vl-title">바꿨어요</div><p class="vl-hint">다른 기기는 이미 열려 있으면 그대로예요. 새로 열 때부터 새 비밀번호를 써요.</p><button class="vl-btn" data-act="close">닫기</button>', true);
            } catch (x) {
                btn.disabled = false; btn.textContent = '바꾸기';
                err.textContent = x.message || String(x);
            }
        };
    }

    /* ---------------- 잠긴 사진을 화면에서 직접 풀기 ----------------
       사진은 보통 일꾼(sw.js)이 풀어 주는데, 아이패드 사파리는 일꾼이 기억한 키를 못 읽거나
       일꾼이 안 붙어 있을 때가 있음 → <img>가 못 뜨면 여기서 받아서 풀고 blob 주소로 바꿔 끼움 */
    var PRIV = ['data/', 'minjung/', 'diary/', 'myhome/', 'capture/'];
    var IMG_TYPES = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml', heic: 'image/heic', avif: 'image/avif', ttf: 'font/ttf', otf: 'font/otf', woff: 'font/woff', woff2: 'font/woff2', mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', pdf: 'application/pdf', '3gp': 'video/3gpp' };   // 동영상 · pdf: 메시지 · 대화로 보낸 것
    var pageUrls = {};
    function repoPathOf(src) {
        var u; try { u = new URL(src, location.href); } catch (e) { return null; }
        var p = null;
        if (u.origin === location.origin && u.pathname.indexOf(SCOPE) === 0) p = u.pathname.slice(SCOPE.length);
        else if (u.hostname === 'raw.githubusercontent.com') p = u.pathname.split('/').slice(4).join('/');
        if (p == null) return null;
        try { p = decodeURIComponent(p); } catch (e) {}
        return PRIV.some(function (x) { return p.indexOf(x) === 0; }) && V.isPrivatePath(p) ? p : null;
    }
    async function fetchOpen(url) {
        var r = await fetch(url, { cache: 'no-store' });
        if (!r.ok) throw new Error(r.status);
        var b = new Uint8Array(await r.arrayBuffer());
        return V.isSealed(b) ? V.open(key, b) : b;
    }
    // 한 번 받아 보기: 사이트 → (토큰 있으면) GitHub API 최신본 → 원본 주소
    //   다른 기기에서 방금 저장한 사진은 사이트(배포 1~수 분) · 원본 주소(브랜치 캐시 최대 5분)에 아직 없을 수 있어서 API 를 앞에
    async function fetchAny(p) {
        // 데이터 저장소로 옮긴 사진 (white-img …): 거기 원본 주소부터
        var ru = null;
        try { ru = window.ghdb && window.ghdb.rawUrlOf ? await window.ghdb.rawUrlOf(p) : null; } catch (e) {}
        if (ru) {
            var rp = window.ghdb.repo();
            if (window.ghdb.hasToken()) { try { var b0 = await rp.readBytes(p); return V.isSealed(b0) ? V.open(key, b0) : b0; } catch (e) {} }
            try { return await fetchOpen(ru.split('/').map(function (x, i) { return i < 3 ? x : encodeURIComponent(x); }).join('/') + '?t=' + Date.now()); } catch (e) {}
        }
        try { return await fetchOpen(SCOPE + p.split('/').map(encodeURIComponent).join('/')); } catch (e) {}
        var repo = window.ghdb && window.ghdb.repo && window.ghdb.repo();
        if (repo && window.ghdb.hasToken()) {
            try { var b = await repo.readBytes(p); return V.isSealed(b) ? V.open(key, b) : b; } catch (e) {}
        }
        if (!repo) throw new Error('no repo');
        return fetchOpen(repo.rawUrl(p) + '?t=' + Date.now());
    }
    // 경로 → 풀어 낸 blob 주소 (한 번 푼 건 기억) · 아직 어디에도 없으면 조금씩 기다렸다 다시 (2분 남짓)
    function pageUrl(p) {
        if (!pageUrls[p]) pageUrls[p] = (async function () {
            if (!key) throw new Error('locked');
            var out, err, waits = [0, 3000, 6000, 10000, 15000, 25000, 40000];
            for (var i = 0; i < waits.length && !out; i++) {
                if (waits[i]) await wait(waits[i]);
                try { out = await fetchAny(p); } catch (e) { err = e; }
            }
            if (!out) throw err || new Error('not found');
            var ext = (p.split('.').pop() || '').toLowerCase();
            return URL.createObjectURL(new Blob([out], IMG_TYPES[ext] ? { type: IMG_TYPES[ext] } : {}));
        })().catch(function (e) { delete pageUrls[p]; throw e; });
        return pageUrls[p];
    }
    document.addEventListener('error', function (e) {
        var el = e.target;
        if (!el || el.tagName !== 'IMG' || !key) return;
        var p = repoPathOf(el.getAttribute('src') || '');
        if (!p || el.dataset.vfix === p) return;
        el.dataset.vfix = p;   // 다른 곳에서 원본 주소로 바꿔 끼워 또 실패해도 같은 사진은 한 번만 (끝나면 풀린 걸로 바꿈)
        pageUrl(p).then(function (u) { el.src = u; }).catch(function (x) { delete el.dataset.vfix; console.warn('[vault] img', p, x); });
    }, true);

    /* ---------------- 다른 코드가 쓰는 것 (ghdb.js) ---------------- */
    function needKey() { if (!key) throw new Error('잠겨 있어요. 비밀번호를 넣은 뒤 다시 해 주세요.'); return key; }
    window.vault = {
        ready: ready,
        enabled: function () { return !!cfg; },
        unlocked: function () { return !!key; },
        isPrivatePath: V.isPrivatePath,
        isSealed: V.isSealed,
        // 글(JSON) 저장 전: 잠금 대상 경로면 암호화한 글자로
        sealText: async function (path, text) {
            if (!cfg || !V.isPrivatePath(path)) return text;
            return V.sealText(needKey(), text);
        },
        // 파일(사진) 저장 전: 경로를 알면 규칙대로, 모르면(blob) 잠금 켜져 있을 때 항상 암호화
        sealBytes: async function (path, bytes) {
            if (!cfg || (path && !V.isPrivatePath(path))) return bytes;
            return V.sealBytes(needKey(), bytes);
        },
        // 읽은 바이트: 잠겨 있으면 풀기
        open: async function (bytes) {
            if (!V.isSealed(bytes)) return bytes;
            return V.open(needKey(), bytes);
        },
        openText: async function (bytes) { return new TextDecoder().decode(await window.vault.open(bytes)); },
        pageUrl: pageUrl,           // 잠긴 파일 경로 → 화면에서 푼 blob 주소 (Promise)
        lock: lockNow,
        open_panel: openPanel
    };

    start().catch(function (e) { console.error('[vault]', e); onBody(showOffline); });
})();
