/* ==========================================================================
   study-audio.js — English(B) 소리 한 곳 · window.EnAudio
   --------------------------------------------------------------------------
   · 소리 이름(ref): 'P1_04' = 파일 하나 통째 (다시 누르면 멈춤 · 또 누르면 그 자리부터) · 'PB06:15' = 그 파일에서 15번 문장 구간만 · 'tts:글' = 기기 음성
   · 파일은 드라이브에서 이름으로 찾아 통째로 받아 기기에 넣어 둠 (Cache Storage en-mp3 · 다음엔 로그인 없이도 바로) · 자르지 않고 구간만 틀어 줌 (mp3-times.js)
   · PB01(빈출 단어 300): 파일을 처음 받았을 때 align.js 가 단어 자리를 찾아 기록에 기억 (prog.tm 'PB01v2' · 잰 자료 'PB01seg') · 못 맞추면 기기 음성으로
   · 버튼: [data-au="ref"] · 나오는 동안 .on + 아이콘 바뀜(스피커 → 움직이는 막대 · 재생 → 일시정지) · 그 줄(.row)에 .playing · 'en-audio' 이벤트
   · 재생 줄(유리 슬라이더 LiquidSlider): 통째로 듣는 버튼이 보이는 화면이면 그 밑에(.en-seek) · 다른 화면 · A 모드로 가면 떠 있는 창(.en-fl · 브금처럼)으로 · 돌아오면 창은 사라짐 · 모양 player.css (머리에 붙여 둠 = 어느 화면에서나)
   ========================================================================== */
(function () {
    if (window.EnAudio) return;
    var E = window.EnStudy, IDS = 'en_mp3_ids', BOX = 'en-mp3';
    var BASE = ((document.currentScript || {}).src || 'category/english/study-audio.js').replace(/study-audio\.js.*$/, '');
    var SILENT = (function () { var n = 4000, b = new Uint8Array(44 + n), d = new DataView(b.buffer), w = function (o, s) { for (var i = 0; i < s.length; i++) b[o + i] = s.charCodeAt(i); }; w(0, 'RIFF'); d.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true); d.setUint32(24, 8000, true); d.setUint32(28, 8000, true); d.setUint16(32, 1, true); d.setUint16(34, 8, true); w(36, 'data'); d.setUint32(40, n, true); b.fill(128, 44); return URL.createObjectURL(new Blob([b], { type: 'audio/wav' })); })();   // 소리 없는 0.5초
    (function () { var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = BASE + 'player.css?v=1'; document.head.appendChild(l); })();
    var el = new Audio(); el.preload = 'auto'; el.setAttribute('playsinline', '');
    var mem = {}, pos = {}, cur = null, run = 0, texts = {};   // mem: 이름 → blob 주소 · cur: { ref, name, segs, i, done }
    var ids = function () { try { return JSON.parse(localStorage.getItem(IDS) || '{}'); } catch (e) { return {}; } };

    /* ---------------- 파일 ---------------- */
    function cached(name) {
        if (mem[name]) return Promise.resolve(mem[name]);
        if (!window.caches) return Promise.resolve('');
        return caches.open(BOX).then(function (c) { return c.match('/' + BOX + '/' + name + '.mp3'); }).then(function (r) { return r ? r.blob() : null; }).then(function (b) { return b ? (mem[name] = URL.createObjectURL(b)) : ''; }).catch(function () { return ''; });
    }
    function idOf(name) {
        var m = ids(); if (m[name]) return Promise.resolve(m[name]);
        return GDrive.api(GDrive.URL.drive + 'files?pageSize=5&fields=files(id,name)&q=' + encodeURIComponent("name = '" + name + ".mp3' and trashed = false")).then(function (j) {
            var f = (j.files || [])[0]; if (!f) throw new Error(name + '.mp3 를 드라이브에서 못 찾았어요');
            m = ids(); m[name] = f.id; try { localStorage.setItem(IDS, JSON.stringify(m)); } catch (e) {}
            return f.id;
        });
    }
    var loading = {};
    function file(name) {
        if (loading[name]) return loading[name];
        return (loading[name] = cached(name).then(function (u) {
            if (u) return u;
            if (!window.GDrive) throw new Error('드라이브에 연결해 주세요');
            return idOf(name).then(function (id) { return GDrive.blobUrl(id); }).then(function (url) {
                mem[name] = url;
                if (window.caches) fetch(url).then(function (r) { return r.blob(); }).then(function (b) { return caches.open(BOX).then(function (c) { return c.put('/' + BOX + '/' + name + '.mp3', new Response(b, { headers: { 'Content-Type': 'audio/mpeg' } })); }); }).catch(function () {});
                return url;
            });
        }).then(function (u) { delete loading[name]; return u; }, function (e) { delete loading[name]; throw e; }));
    }

    /* ---------------- 틀기 ---------------- */
    function parse(ref) { var m = /^(PB\d+):(\d+)$/.exec(ref); return m ? { name: m[1], n: +m[2] } : { name: ref, n: 0 }; }
    function times(name) { return (window.EN_TIMES || {})[name] || E.times(name + 'v2'); }
    var svg = function (b, h) { var s = b.querySelector('svg'); if (!s) return; if (b.__ic == null) b.__ic = s.outerHTML; s.outerHTML = h || b.__ic; if (!h) b.__ic = null; };
    var is = function (b) { return cur && b.dataset.au === cur.ref; };
    // 버튼 모양 맞추기 (화면을 새로 그려도 0.4초 안에)
    function mark() {
        var st = !cur ? 'stop' : cur.st;
        document.querySelectorAll('[data-au].on, [data-au].busy').forEach(function (b) { if (!is(b) || !b.classList.contains(st)) { b.classList.remove('on', 'busy'); b.removeAttribute('aria-pressed'); svg(b); } });
        if (!cur || cur.segs || cur.tts) document.querySelectorAll('.row.playing').forEach(function (r) { if (!cur || !r.querySelector('[data-au="' + CSS.escape(cur.ref) + '"]')) r.classList.remove('playing'); });
        if (!cur || st === 'pause') return;
        document.querySelectorAll('[data-au="' + CSS.escape(cur.ref) + '"]').forEach(function (b) {
            if (!b.classList.contains(st)) { b.classList.add(st); if (st === 'on') { b.setAttribute('aria-pressed', 'true'); svg(b, b.classList.contains('play') || b.classList.contains('chip') ? IC.stop : IC.wave); } }
            var r = (cur.segs || cur.tts) && b.closest('.row'); if (r && st === 'on') r.classList.add('playing');
        });
    }
    function state(s) { if (cur) cur.st = s; mark(); place(); document.dispatchEvent(new CustomEvent('en-audio', { detail: { ref: cur ? cur.ref : '', state: cur ? s : 'stop' } })); }
    function quiet() { try { el.pause(); } catch (e) {} if (window.speechSynthesis && speechSynthesis.speaking) speechSynthesis.cancel(); }
    function stop(silent) {
        run++;
        if (whole() && el.dataset.u === mem[cur.name] && el.currentTime > 1 && !el.ended) pos[cur.name] = el.currentTime;
        quiet(); var c = cur; cur = null; state('stop');
        if (c && c.done && !silent) c.done(false);
    }
    function end() { var c = cur; run++; quiet(); if (c && !c.segs) delete pos[c.name]; cur = null; state('stop'); if (c && c.done) c.done(true); }
    function whole() { return !!cur && !cur.n && !cur.tts; }
    function start(url, at) {
        el.loop = false;
        if (el.dataset.u !== url) { el.dataset.u = url; el.src = url; }
        var my = run, go = function () { if (my === run && Math.abs(el.currentTime - at) > .04) el.currentTime = at; };
        if (el.readyState >= 1) go(); else el.addEventListener('loadedmetadata', go, { once: true });
        return el.play();
    }
    function toggle() {   // 통째로 듣는 것: 일시정지 ↔ 이어서
        if (cur.st === 'on') { cur.st = 'pause'; el.pause(); return state('pause'); }
        if (cur.st === 'pause') { var my = run; state('on'); el.play().catch(function () { if (my === run && cur) state('pause'); }); return; }
        stop();
    }
    // 틀기 · 같은 걸 다시 누르면 멈춤 · done(끝까지 들었는지)
    function play(ref, done) {
        if (cur && cur.ref === ref && !done) return whole() ? toggle() : stop();
        stop(true);
        if (/^tts:/.test(ref)) return say(ref, ref.slice(4), done);
        var p = parse(ref), my = ++run, T = p.n ? times(p.name) : null, seg = T && T[p.n - 1];
        if (T && !seg) return texts[ref] ? say(ref, texts[ref], done) : done && done(false);   // 자리를 못 찾은 단어 = 기기 음성 (누른 그 순간에 불러야 아이폰에서 소리가 남)
        cur = { ref: ref, name: p.name, n: p.n, segs: null, i: 0, done: done, home: here(), st: 'busy' };
        var at = function () { return seg ? seg[0] : pos[p.name] || 0; };
        var fail = function (e) {
            if (my !== run) return;
            cur = null; state('stop'); if (done) done(false);
            E.toast(e && e.name === 'NotAllowedError' ? '다 받았어요 · 한 번 더 눌러 주세요' : e && e.name === 'NotSupportedError' ? '소리를 열지 못했어요' : (e && e.message) || '소리를 틀지 못했어요');
        };
        var on = function (url) { cur.segs = seg ? seg.slice() : null; return start(url, at()).then(function () { if (my === run) { state('on'); if (!p.n) prep(p.name); } }); };
        if (mem[p.name] && (seg || !p.n)) { on(mem[p.name]).catch(fail); if (my === run && cur) state('busy'); return; }
        state('busy');
        el.dataset.u = SILENT; el.src = SILENT; el.loop = true; el.play().catch(function () {});   // 아이폰: 누른 순간부터 소리 없는 걸 틀어 둬야 받은 뒤에도 소리가 남
        if (p.n && !T && window.speechSynthesis) { try { speechSynthesis.speak(new SpeechSynthesisUtterance(' ')); } catch (e) {} }
        file(p.name).then(function (url) {
            if (my !== run) return;
            return (p.n && !T ? prep(p.name) : Promise.resolve()).then(function () {
                if (my !== run) return;
                if (p.n && !seg) { seg = (times(p.name) || [])[p.n - 1]; if (!seg) { if (!texts[ref]) throw new Error('이 줄 소리 자리를 못 찾았어요'); quiet(); cur = null; return say(ref, texts[ref], done); } }
                return on(url);
            });
        }).catch(fail);
    }
    function tick() {
        if (!cur || cur.tts || cur.st !== 'on' || el.seeking || el.dataset.u === SILENT) return;
        var t = el.currentTime;
        if (cur.segs) { if (t >= cur.segs[cur.i + 1]) { cur.i += 2; if (cur.i >= cur.segs.length) return end(); el.currentTime = cur.segs[cur.i]; } return; }
        follow(t);
    }
    el.addEventListener('timeupdate', tick); setInterval(function () { if (cur && !el.paused) tick(); }, 60);
    el.addEventListener('ended', function () { if (cur && !cur.tts && el.dataset.u !== SILENT) end(); });
    el.addEventListener('pause', function () { if (cur && cur.st === 'on' && !cur.tts && !el.ended && el.dataset.u !== SILENT) { var r = run; setTimeout(function () { if (r === run && cur && cur.st === 'on' && el.paused && !el.ended) whole() ? state('pause') : stop(); }, 400); } });   // 전화 · 이어폰 빼기
    // 파일 통째로 들을 때: 지금 읽는 줄 표시
    function follow(t) {
        var T = times(cur.name); if (!T) return;
        var n = T.findIndex(function (s) { for (var i = 0; s && i < s.length; i += 2) if (t >= s[i] - .2 && t <= s[i + 1] + .2) return true; return false; }) + 1;
        var b = n && document.querySelector('.row [data-au="' + cur.name + ':' + n + '"]'), r = b ? b.closest('.row') : null;
        if (r && r.classList.contains('playing')) return;
        document.querySelectorAll('.row.playing').forEach(function (x) { x.classList.remove('playing'); });
        if (r) r.classList.add('playing');
    }
    function say(ref, text, done) {
        if (!window.speechSynthesis) { E.toast('이 기기는 음성 읽기를 못 해요'); return done && done(false); }
        var u = new SpeechSynthesisUtterance(text.replace(/\s*\/\s*/g, ', ').replace(/[~～]/g, ' ')); u.lang = 'en-US'; u.rate = .92;
        var my = ++run; cur = { ref: ref, segs: null, i: 0, done: done, tts: u, home: here() }; state('on');
        u.onend = function () { if (my === run) end(); };
        u.onerror = function () { if (my === run) { E.toast('한 번 더 눌러 주세요'); var d = cur.done; cur = null; run++; state('stop'); if (d) d(false); } };
        if (speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel();
        speechSynthesis.speak(u);
    }
    // 이어서 듣기: refs 순서대로 · each(ref) 마다 · 끝나면 fin()
    var q = null;
    function queue(refs, each, fin) {
        stop(true); var me = q = { i: 0, n: refs.length, home: here() }, i = 0;
        var next = function (ok) {
            if (q !== me) return; if (ok === false || i >= refs.length) { q = null; place(); return fin && fin(); }
            var r = refs[i++]; me.i = i; if (each) each(r); play(r, function (o) { if (q === me) o ? setTimeout(function () { next(true); }, 650) : next(false); });
        };
        next(true);
    }
    function halt() { q = null; stop(); }

    /* ---------------- 단어 자리 찾기 (PB01 · 파일을 받았을 때 한 번) ---------------- */
    var doing = {};
    function prep(name) {
        var rows = texts[name + '*']; if (!rows || !rows.length || times(name)) return Promise.resolve();
        if (doing[name]) return doing[name];
        E.toast('단어 자리를 찾는 중이에요 (처음 한 번)');
        return (doing[name] = file(name).then(function (url) { return fetch(url); }).then(function (r) { return r.arrayBuffer(); }).then(function (b) {
            var C = window.OfflineAudioContext || window.webkitOfflineAudioContext, c; try { c = new C(1, 1, 8000); } catch (e) { c = new C(1, 1, 44100); }
            return new Promise(function (ok, no) { var p = c.decodeAudioData(b, ok, no); if (p && p.then) p.then(ok, no); });
        }).then(function (buf) {
            var d = new Float32Array(buf.getChannelData(0));
            return new Promise(function (ok, no) {
                var w = new Worker(BASE + 'align.js?v=1'), t = setTimeout(function () { w.terminate(); no(new Error('단어 자리를 찾지 못했어요')); }, 90000);
                w.onmessage = function (e) { clearTimeout(t); w.terminate(); ok(e.data); }; w.onerror = function () { clearTimeout(t); w.terminate(); no(new Error('단어 자리를 찾지 못했어요')); };
                w.postMessage({ d: d, rate: buf.sampleRate, rows: rows }, [d.buffer]);
            });
        }).then(function (r) {
            var v = r.v, one = v && Math.abs(v.n - rows.length) < rows.length * .06, ok = v && v.score < (one ? .28 : .15);   // 조각 수가 줄 수와 같으면 순서만으로도 맞음
            E.times(name + 'seg', { len: r.len, kind: v && v.kind, gap: v && v.gap, n: v && v.n, score: v && +v.score.toFixed(3), segs: r.segs });
            E.times(name + 'v2', ok ? v.t : rows.map(function () { return null; }));   // 어긋나면 엉뚱한 소리 대신 기기 음성
            delete doing[name];
        }, function (e) { delete doing[name]; throw e; }));
    }

    /* ---------------- 재생 줄 · 떠 있는 창 ---------------- */
    var IC = E.IC, bar = null, fl = null, sl = null, drag = 0, FP = 'en_fl', at = null, dragT = 0;
    try { at = JSON.parse(localStorage.getItem(FP) || 'null'); } catch (e) {}
    var here = function () { return location.hash.replace('#', '').split('/')[0]; };
    var mmss = function (s) { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); };
    var seen = function (b) { return b.offsetParent !== null; };
    function lib() { return window.LiquidSlider ? Promise.resolve() : (lib.p = lib.p || new Promise(function (ok, no) { var s = document.createElement('script'); s.src = BASE + '../../vendor/liquid-glass/liquid-slider.js?v=1'; s.onload = ok; s.onerror = function () { lib.p = null; no(); }; document.head.appendChild(s); })); }
    function label() {   // 무엇을 듣는지: [제목, 작은 글]
        var B = window.EnBook && EnBook.local(), n = cur.name || '', t = '', w = q && texts[cur.ref] || (cur.tts && cur.ref.slice(4)) || '';
        if (B) B.pocket.forEach(function (s) { if (s.mp3 === n) t = 'PART ' + s.part + ' ' + s.title; });
        if (B && !t) B.main.forEach(function (P) { P.steps.forEach(function (s) { s.secs.forEach(function (c) { if (c.mp3 === n || c.blocks.some(function (b) { return b.mp3 === n; })) t = c.title.replace(/\..*시간.*$/, '') || s.name; }); }); });
        return q ? [w || t, '모아듣기 ' + q.i + ' / ' + q.n] : [t || n, n];
    }
    function made() {   // 시간 · 유리 슬라이더 · 전체 시간
        var d = document.createElement('div'); d.className = 'en-sk'; d.innerHTML = '<i>0:00</i><div></div><i></i>'; return d;
    }
    function slide(host) {
        if (sl && sl.host === host) return; if (sl) sl.off();
        var me = sl = { host: host, api: null, off: function () { if (me.api) me.api.off(); if (sl === me) sl = null; } };
        lib().then(function () {
            if (sl !== me || !host.isConnected) return;
            var c = (getComputedStyle(document.documentElement).getPropertyValue('--color-primary') || '').trim() || '#0A84FF';
            me.api = window.LiquidSlider.mount(host.children[1], { value: Math.floor(el.currentTime) || 0, max: Math.max(1, Math.floor(el.duration) || 1), step: 1, size: 'sm', label: '재생 위치', color: c, theme: document.documentElement.classList.contains('theme-dark') ? 'dark' : 'light',
                onChange: function (v) { drag = Date.now(); host.children[0].textContent = mmss(v); clearTimeout(dragT); dragT = setTimeout(function () { if (whole() && el.readyState >= 1) el.currentTime = v; }, 90); } });
            me.at = -1;
        }).catch(function () {});
    }
    function time() {
        if (!sl || !whole() || el.dataset.u === SILENT || Date.now() - drag < 500) return;
        var v = Math.floor(el.currentTime), m = Math.floor(el.duration) || 0; sl.host.children[0].textContent = mmss(v); sl.host.children[2].textContent = m ? mmss(m) : '';
        if (sl.api && m && (sl.at !== v || sl.m !== m)) { sl.at = v; sl.m = m; sl.api.set({ value: v, max: m }); }
    }
    function place() {
        var btn = null; if (cur) document.querySelectorAll('.en-page [data-au="' + CSS.escape(cur.ref) + '"]').forEach(function (b) { if (!btn && seen(b)) btn = b; });
        var w = whole(), out = cur && !btn && (w || q) || !cur && q && q.home !== here();
        // 화면 안: 듣는 머리 바로 밑
        var head = w && btn && btn.closest('.sh, .mb-t');
        if (bar && (!head || bar.previousElementSibling !== head)) { if (sl && sl.host === bar) sl.off(); bar.remove(); bar = null; }
        if (head && !bar) { bar = made(); bar.classList.add('en-seek'); head.after(bar); }
        if (bar) slide(bar);
        // 다른 화면: 떠 있는 창
        if (!out) { if (fl) { if (sl && fl.contains(sl.host)) sl.off(); var x = fl; fl = null; x.classList.remove('in'); setTimeout(function () { x.remove(); }, 260); } return; }
        if (!cur) return;   // 모아듣기 사이 잠깐
        if (!fl) float();
        var L = label(); fl.querySelector('.tt').textContent = L[0]; fl.querySelector('.ar').textContent = L[1];
        var pp = fl.querySelector('[data-f=pp]'), on = cur.st === 'on' || cur.st === 'busy' || q; if (pp.__on !== !!on) { pp.__on = !!on; pp.innerHTML = on ? IC.stop : IC.play; pp.setAttribute('aria-label', on ? '멈추기' : '재생'); }
        var s = fl.querySelector('.en-sk'); s.hidden = !w; if (w) slide(s); else if (sl && sl.host === s) sl.off();
        if (!at) dodge();
    }
    function dodge() {   // 브금 창 · 공부 툴바 버튼이 있으면 그 위로
        var b = 16; document.querySelectorAll('.bgm:not(.dock):not([hidden]), .cv-fab').forEach(function (x) { var r = x.getBoundingClientRect(); if (r.width && r.right > innerWidth - 290 && r.bottom > innerHeight - 200 && r.top > innerHeight * .4) b = Math.max(b, innerHeight - r.top + 10); });
        if (fl.__b !== b) { fl.__b = b; fl.style.bottom = 'max(' + b + 'px, calc(16px + env(safe-area-inset-bottom, 0px)))'; }
    }
    function float() {
        fl = document.createElement('div'); fl.className = 'en-fl'; fl.setAttribute('role', 'region'); fl.setAttribute('aria-label', '듣는 중');
        fl.innerHTML = '<div class="top"><button type="button" class="info" data-f="go" aria-label="듣던 화면으로"><span class="tt"></span><span class="ar"></span></button><button type="button" data-f="pp"></button><button type="button" data-f="x" aria-label="끄기">' + IC.x + '</button></div>';
        fl.appendChild(made()); document.body.appendChild(fl); var me = fl;
        var put = function () { if (!at) return; var w = me.offsetWidth, h = me.offsetHeight; me.style.right = me.style.bottom = 'auto'; me.style.left = Math.min(innerWidth - w - 6, Math.max(6, at.x * innerWidth)) + 'px'; me.style.top = Math.min(innerHeight - h - 6, Math.max(6, at.y * innerHeight)) + 'px'; };
        put(); requestAnimationFrame(function () { me.classList.add('in'); });
        var moved = false;
        me.addEventListener('pointerdown', function (e) {   // 끌어서 옮기기 (슬라이더 빼고)
            if (e.target.closest('.en-sk')) return; moved = false; var r = me.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top, x0 = e.clientX, y0 = e.clientY;
            var mv = function (ev) { if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 8) return; moved = true; at = { x: (ev.clientX - dx) / innerWidth, y: (ev.clientY - dy) / innerHeight }; put(); };
            var up = function () { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); if (moved) try { localStorage.setItem(FP, JSON.stringify(at)); } catch (er) {} };
            addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
        });
        me.addEventListener('click', function (e) {
            if (moved) { moved = false; return; }
            var b = e.target.closest('[data-f]'); if (!b) return; var f = b.dataset.f;
            if (f === 'x' || (f === 'pp' && !whole())) return halt();
            if (f === 'pp') return toggle();
            var h = (q || cur || {}).home; if (!h) return; window.__enPlay = cur ? cur.ref : '';
            if (h === here()) document.dispatchEvent(new CustomEvent('en-show')); else if (window.loadPageByHash) window.loadPageByHash(h);
        });
    }
    setInterval(function () { if (!cur && !fl && !bar) return; mark(); place(); time(); }, 400);

    document.addEventListener('click', function (e) {
        var b = e.target.closest && e.target.closest('[data-au]'); if (!b) return;
        e.preventDefault(); q = null; play(b.dataset.au);
    });
    window.addEventListener('hashchange', function () { if (cur && !q && !whole()) stop(); });   // 한 문장 · 한 단어는 화면을 떠나면 멈춤 (통째 · 모아듣기는 떠 있는 창으로 이어서)
    window.EnAudio = {
        play: play, stop: halt, queue: queue, playing: function () { return !!cur && cur.st === 'on'; }, brief: function () { return !!cur && !q && !whole(); }, queued: function () { return !!q; },
        home: function () { return cur ? (q || cur).home : ''; }, text: function (ref, t) { texts[ref] = t; }, warm: function (n) { return cached(n); }, prep: prep, file: file
    };
})();
