/* ==========================================================================
   vault-look.js — 잠금 화면 모양 (white 만의 것) · 잠그고 푸는 일은 bang 공통 엔진 vault.js
   첫 잠금 화면 = luvlinks 'This user is a bunny' 디자인 (그림: lock/) · 프로필 알약을 누르면 힌트 · 복구 키
   ========================================================================== */
(function () {
    var S = window.VAULT_SITE;
    S.css =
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
    S.lock = {
        rk: '비밀번호를 잊었어요 (복구 키로 열기)',
        html: function (cfg, esc) { return (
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
            '</form>'); },
        after: function (bg) {
            var card = bg.querySelector('.vl-card');
            bg.querySelector('.vlk-pill').onclick = function () { card.classList.toggle('open'); };
            bunnyRing(bg);
        }
    };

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
})();
