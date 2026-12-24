/* ==========================================================================
   study-audio.js — English(B) 소리 한 곳 · window.EnAudio
   --------------------------------------------------------------------------
   · 소리 이름(ref): 'P1_04' = 파일 하나 통째 (다시 누르면 멈춤 · 또 누르면 그 자리부터) · 'PB06:15' = 그 파일에서 15번 문장 구간만 · 'tts:글' = 기기 음성
   · 파일은 드라이브에서 이름으로 찾아 통째로 받아 기기에 넣어 둠 (Cache Storage en-mp3 · 다음엔 로그인 없이도 바로) · 자르지 않고 구간만 틀어 줌 (mp3-times.js)
   · PB01(빈출 단어 300): 자리는 mp3-times.js EN_WORD (기기가 잰 조각 PB01seg 를 단어 순서에 맞춘 것) · 번호와 단어가 붙은 것만 기기에서 마저 뗌 (refine · prog.tm 'PB01n')
   · 버튼: [data-au="ref"] · 나오는 동안 .on + 아이콘 바뀜(스피커 → 움직이는 막대 · 재생 → 일시정지) · 그 줄(.row)에 .playing · 'en-audio' 이벤트
   · 재생 줄(유리 슬라이더 LiquidSlider): 통째로 듣는 버튼이 보이는 화면이면 그 밑에(.en-seek) · 다른 화면 · A 모드로 가면 떠 있는 창(.en-fl · 톡 = 줄이기 · 타닥 = 바로 동그라미 · 꾹 = 설정 · 목록 · 브금처럼)으로 · 돌아오면 창은 사라짐 · 모양 player.css (머리에 붙여 둠 = 어느 화면에서나)
   ========================================================================== */
(function () {
    if (window.EnAudio) return;
    var E = window.EnStudy, IDS = 'en_mp3_ids', BOX = 'en-mp3';
    var BASE = ((document.currentScript || {}).src || 'category/english/study-audio.js').replace(/study-audio\.js.*$/, '');
    var SILENT = (function () { var n = 4000, b = new Uint8Array(44 + n), d = new DataView(b.buffer), w = function (o, s) { for (var i = 0; i < s.length; i++) b[o + i] = s.charCodeAt(i); }; w(0, 'RIFF'); d.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true); d.setUint32(24, 8000, true); d.setUint32(28, 8000, true); d.setUint16(32, 1, true); d.setUint16(34, 8, true); w(36, 'data'); d.setUint32(40, n, true); b.fill(128, 44); return URL.createObjectURL(new Blob([b], { type: 'audio/wav' })); })();   // 소리 없는 0.5초
    (function () { var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = BASE + 'player.css?v=2'; document.head.appendChild(l); })();
    var el = new Audio(); el.preload = 'auto'; el.setAttribute('playsinline', '');
    var mem = {}, pos = {}, cur = null, run = 0, texts = {}, swap = false, pace = 0;   // pace: 학습 화면 '느리게'   // mem: 이름 → blob 주소 · cur: { ref, name, segs, i, done }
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
    function parse(ref) { var m = /^(PB\d+):(\d+)(?:\.(\d+))?$/.exec(ref); return m ? { name: m[1], n: +m[2], k: +m[3] || 0 } : { name: ref, n: 0 }; }
    var words = {};   // PB01: 단어마다 [시작, 끝] · 번호를 마저 뗀 자리(prog.tm PB01n)가 있으면 거기부터
    function word(name) { var W = (window.EN_WORD || {})[name], n = W && E.times(name + 'n'); if (!W) return null; if (!words[name] || words[name].n !== n) words[name] = { n: n, l: W.map(function (w, i) { return [n && n[i + 1] || w[0], w[1], w[3]]; }) }; return words[name].l; }
    function times(name) { var W = word(name); if (W) return words[name].t || (words[name].t = W.map(function (w) { return [w[0], w[2]]; })); return (window.EN_TIMES || {})[name] || E.times(name + 'v2'); }
    function piece(p) { var W = word(p.name), s = ((window.EN_PARTS || {})[p.name] || {})[p.n]; return W ? W[p.n - 1] && [W[p.n - 1][0], W[p.n - 1][1]] : s && s[p.k - 1]; }   // 'PB01:15.1' · 'PB04:1.2'
    function en(ref, k, of) { var p = parse(ref || ''); if (!p.n || p.k) return ref; if (word(p.name)) return ref + '.1'; var s = ((window.EN_PARTS || {})[p.name] || {})[p.n]; return s && of === s.length ? ref + '.' + (k + 1) : ref; }   // 영어만 (단어) · k 번째 문장만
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
    var homeOf = function (n) { return /^PB\d/.test(n) ? 'cb-pocket' : /^P\d/.test(n) ? 'cb-main' : ''; };   // 통째로 듣는 MP3 가 있는 화면 (떠 있는 창 목록에서 골라도 맞게)
    function toggle() {   // 통째로 듣는 것: 일시정지 ↔ 이어서
        if (cur.st === 'on') { cur.st = 'pause'; el.pause(); return state('pause'); }
        if (cur.st === 'pause') { var my = run; state('on'); el.play().catch(function () { if (my === run && cur) state('pause'); }); return; }
        stop();
    }
    // 틀기 · 같은 걸 다시 누르면 멈춤 · done(끝까지 들었는지)
    function play(ref, done) {
        if (cur && cur.ref === ref && !done) return whole() ? toggle() : stop();
        swap = true; stop(true); swap = false; clearTimeout(gapT);   // 다른 소리로 갈아타는 동안 떠 있는 창은 그대로
        var wt = wordOf(ref); if (wt && src === 'dict') return spell(ref, wt, done);
        if (/^tts:/.test(ref)) return say(ref, ref.slice(4), done);
        if (wt && !/^tts:/.test(ref)) return book(ref, wt, done);
        var p = parse(ref), my = ++run, T = p.n ? times(p.name) : null, seg = T && (p.k && piece(p) || T[p.n - 1]);
        if (T && !seg) return texts[ref] ? say(ref, texts[ref], done) : done && done(false, true);   // 자리를 못 찾은 단어 = 기기 음성 (누른 그 순간에 불러야 아이폰에서 소리가 남)
        cur = { ref: ref, name: p.name, n: p.n, segs: null, i: 0, done: done, home: p.n || !homeOf(p.name) ? here() : homeOf(p.name), st: 'busy' };
        var at = function () { return seg ? seg[0] : pos[p.name] || 0; };
        var fail = function (e) {
            if (my !== run) return;
            cur = null; state('stop'); if (done) done(false, !e || e.name !== 'NotAllowedError');   // 둘째 = 소리를 못 연 것 (학습 화면이 기기 음성으로 바꿈)
            E.toast(e && e.name === 'NotAllowedError' ? '다 받았어요 · 한 번 더 눌러 주세요' : e && e.name === 'NotSupportedError' ? '소리를 열지 못했어요' : (e && e.message) || '소리를 틀지 못했어요');
        };
        var on = function (url) { cur.segs = seg ? seg.slice() : null; return start(url, at()).then(function () { if (my === run) { state('on'); if (!p.n) prep(p.name); refine(p.name); } }); };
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
    /* ---------------- 단어 소리: 사전 발음(기본) ↔ 책 음원 (학습 설정 '단어 소리') ----------------
       사전 = dictionaryapi.dev (위키 낱말사전 사람 녹음 · 미국 먼저) · 누른 단어만 물어봄 · 받은 소리는 기기에 · 없으면 기기 음성 */
    var WS = 'en_wsrc', DK = 'en_dict', DBOX = 'en-dict', API = 'https://api.dictionaryapi.dev/api/v2/entries/en/', src = 'dict', dict = {}, dm = {}, asked = {}, gapT = 0;
    try { src = localStorage.getItem(WS) === 'book' ? 'book' : 'dict'; dict = JSON.parse(localStorage.getItem(DK) || '{}'); } catch (e) {}
    function wordOf(ref) {   // 단어면 그 글 · 아니면 ''
        if (/^tts:/.test(ref)) { var t = ref.slice(4); return /^[A-Za-z][A-Za-z'’-]*$/.test(t) ? t : ''; }
        var p = parse(ref); return p.n && (window.EN_WORD || {})[p.name] ? texts[p.name + ':' + p.n] || '' : '';
    }
    function bits(t) { var l = t.split('/').map(function (x) { return x.trim().replace(/’/g, "'").toLowerCase(); }); return l.every(function (x) { return /^[a-z][a-z'-]*( [a-z'-]+){0,2}$/.test(x); }) ? l : null; }
    function fetchW(w) {   // 단어 하나 → 소리 주소 ('' = 사전에 없음)
        if (dm[w]) return Promise.resolve(dm[w]); if (dict[w] === 0) return Promise.resolve(''); if (asked[w]) return asked[w];
        var key = '/' + DBOX + '/' + encodeURIComponent(w), box = window.caches ? caches.open(DBOX).catch(function () { return null; }) : Promise.resolve(null);
        var none = function () { dict[w] = 0; try { localStorage.setItem(DK, JSON.stringify(dict)); } catch (e) {} return ''; };
        return (asked[w] = box.then(function (c) {
            return (c ? c.match(key) : Promise.resolve(null)).then(function (r) { return r ? r.blob() : null; }).then(function (b) {
                if (b) return (dm[w] = URL.createObjectURL(b));
                var ab = window.AbortController ? new AbortController() : null, t = setTimeout(function () { if (ab) ab.abort(); }, 5000);
                return fetch(API + encodeURIComponent(w), { signal: ab && ab.signal, referrerPolicy: 'no-referrer' }).then(function (r) { clearTimeout(t); if (r.status === 404) return []; if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (j) {
                    var l = []; j.forEach(function (x) { if ((x.word || '').toLowerCase() === w) (x.phonetics || []).forEach(function (y) { if (y.audio) l.push(y.audio.replace(/^\/\//, 'https://')); }); });
                    if (!l.length) return none(); var u = l.filter(function (x) { return /-us\.mp3$/.test(x); })[0] || l[0];
                    return fetch(u, { referrerPolicy: 'no-referrer' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.blob(); }).then(function (b) { b = new Blob([b], { type: 'audio/mpeg' }); if (c) c.put(key, new Response(b)).catch(function () {}); return (dm[w] = URL.createObjectURL(b)); }, function () { return (dm[w] = u); });
                });
            });
        }).catch(function () { return ''; }).then(function (u) { delete asked[w]; return u; }));
    }
    var unlock = function () { el.dataset.u = SILENT; el.src = SILENT; el.loop = true; el.play().catch(function () {}); if (window.speechSynthesis) { try { speechSynthesis.speak(new SpeechSynthesisUtterance(' ')); } catch (e) {} } };   // 아이폰: 누른 그 순간에 틀어 둬야 받은 뒤에도 소리가 남
    function spell(ref, t, done) {
        var l = bits(t); if (!l || l.some(function (w) { return dict[w] === 0; })) return say(ref, t, done);
        var my = ++run; cur = { ref: ref, name: '', n: 1, segs: null, i: 0, done: done, home: here(), st: 'busy', word: t };
        var no = function () { if (my !== run) return; quiet(); cur = null; say(ref, t, done); };
        var go = function (us) { if (my !== run) return; if (!us.every(Boolean)) return no(); cur.next = us.slice(1); return start(us[0], 0).then(function () { if (my === run) state('on'); }); };
        if (l.every(function (w) { return dm[w]; })) { go(l.map(function (w) { return dm[w]; })).catch(no); return state('busy'); }
        state('busy'); unlock(); Promise.all(l.map(fetchW)).then(go).catch(no);
    }
    var rq = Promise.resolve(), rn = 0;
    function ready(refs) {   // 곧 나올 단어 소리 미리 (한 번에 하나씩 · 새로 부르면 앞에 것은 그만)
        if (src !== 'dict') return; var me = ++rn;
        refs.forEach(function (r) { (wordOf(r) && bits(wordOf(r)) || []).forEach(function (w) { rq = rq.then(function () { return me === rn ? fetchW(w) : ''; }); }); });
    }
    // 책 음원 (PB01): 들쭉날쭉한 MP3 라 '몇 초로 가' 가 어긋남 (폰이 어림잡음) → 한 번 다 풀어 둔 소리(16kHz · 기기 보관)에서 그 자리만 꺼내 틂 · 원본 파일은 그대로
    var pm = {}, wav = [];
    function exact(name) {
        if (pm[name]) return pm[name];
        var key = '/' + BOX + '/' + name + '.pcm', want = (window.EN_LEN || {})[name], box = window.caches ? caches.open(BOX).catch(function () { return null; }) : Promise.resolve(null);
        return (pm[name] = box.then(function (c) {
            return (c ? c.match(key) : Promise.resolve(null)).then(function (r) { return r ? r.blob().then(function (b) { return { b: b, rate: +r.headers.get('X-Rate') || 16000 }; }) : null; }).then(function (g) {
                if (g) return g; E.toast('책 음원을 맞추는 중이에요 (처음 한 번)');
                return file(name).then(function (u) { return pcm(u, 16000); }).then(function (buf) {
                    if (want && Math.abs(buf.duration - want) > 1.5) throw new Error('이 기기에선 책 음원 자리가 안 맞아 사전 발음으로 읽어요');
                    var d = buf.getChannelData(0), k = Math.max(1, Math.floor(buf.sampleRate / 16000)), n = Math.floor(d.length / k), out = [], i = 0;
                    return new Promise(function (ok) { (function step() {   // 화면 안 멈추게 조금씩
                        var m = Math.min(n - i, 1e6), a = new Int16Array(m); for (var j = 0; j < m; j++) { var v = 0; for (var q = 0; q < k; q++) v += d[(i + j) * k + q]; v /= k; a[j] = v > 1 ? 32767 : v < -1 ? -32768 : v * 32767; } out.push(a); i += m;
                        if (i < n) setTimeout(step, 0); else ok({ b: new Blob(out), rate: buf.sampleRate / k });
                    })(); });
                }).then(function (g) { if (c) c.put(key, new Response(g.b, { headers: { 'X-Rate': String(g.rate) } })).catch(function () {}); return g; });
            });
        }).then(function (g) { pm[name].v = g; return g; }));
    }
    function clip(g, a, z) {   // a~z 초 → WAV 주소
        var s = Math.max(0, Math.floor(a * g.rate)) * 2, e = Math.min(g.b.size, Math.ceil(z * g.rate) * 2), h = new DataView(new ArrayBuffer(44)), w = function (o, t) { for (var i = 0; i < t.length; i++) h.setUint8(o + i, t.charCodeAt(i)); };
        w(0, 'RIFF'); h.setUint32(4, 36 + e - s, true); w(8, 'WAVEfmt '); h.setUint32(16, 16, true); h.setUint16(20, 1, true); h.setUint16(22, 1, true); h.setUint32(24, g.rate, true); h.setUint32(28, g.rate * 2, true); h.setUint16(32, 2, true); h.setUint16(34, 16, true); w(36, 'data'); h.setUint32(40, e - s, true);
        var u = URL.createObjectURL(new Blob([h.buffer, g.b.slice(s, e)], { type: 'audio/wav' })); wav.push(u); if (wav.length > 4) URL.revokeObjectURL(wav.shift()); return u;
    }
    function book(ref, t, done) {
        var p = parse(ref), my = ++run; cur = { ref: ref, name: p.name, n: p.n, segs: null, i: 0, done: done, home: here(), st: 'busy', word: t };
        var go = function (g) {
            if (my !== run) return; var s = p.k && piece(p) || (times(p.name) || [])[p.n - 1]; if (!s) throw new Error('이 줄 소리 자리를 못 찾았어요');
            var a = Math.max(0, s[0] - .05); return start(clip(g, a, s[1]), 0).then(function () { if (my === run) { state('on'); refine(p.name); } });
        };
        var no = function (e) {
            if (my !== run) return; if (e && e.name === 'NotAllowedError') { cur = null; state('stop'); if (done) done(false); return E.toast('다 됐어요 · 한 번 더 눌러 주세요'); }
            if (!pm[p.name].v) delete pm[p.name]; if (e && e.message) E.toast(e.message); quiet(); cur = null; spell(ref, t, done);
        };
        var g = pm[p.name] && pm[p.name].v; if (g) { try { go(g).catch(no); } catch (e) { return no(e); } return state('busy'); }
        state('busy'); unlock(); exact(p.name).then(go).catch(no);
    }

    function tick() {
        if (!cur || cur.tts || cur.st !== 'on' || el.seeking || el.dataset.u === SILENT) return;
        var t = el.currentTime;
        if (cur.segs) { if (t >= cur.segs[cur.i + 1]) { cur.i += 2; if (cur.i >= cur.segs.length) return end(); el.currentTime = cur.segs[cur.i]; } return; }
        if (!cur.n) follow(t);
    }
    el.addEventListener('timeupdate', tick); setInterval(function () { if (cur && !el.paused) tick(); }, 60);
    el.addEventListener('ended', function () {
        if (!cur || cur.tts || el.dataset.u === SILENT) return; if (!cur.next || !cur.next.length) return end();
        var my = run, u = cur.next.shift(); gapT = setTimeout(function () { if (my === run) start(u, 0).catch(function () { if (my === run) stop(); }); }, 260);   // 'a / b' = 이어서 하나씩
    });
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
        var u = new SpeechSynthesisUtterance(text.replace(/\s*\/\s*/g, ', ').replace(/[~～]/g, ' ')); u.lang = 'en-US'; u.rate = .92 * (pace || F.rate);
        var my = ++run; cur = { ref: ref, segs: null, i: 0, done: done, tts: u, home: here() }; state('on');
        u.onend = function () { if (my === run) end(); };
        u.onerror = function () { if (my === run) { E.toast('한 번 더 눌러 주세요'); var d = cur.done; cur = null; run++; state('stop'); if (d) d(false); } };
        if (speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel();
        speechSynthesis.speak(u);
    }
    // 이어서 듣기: refs 순서대로 · each(ref) 마다 · 끝나면 fin()
    var q = null;
    function queue(refs, each, fin) {
        stop(true); var me = q = { i: 0, n: refs.length, home: here(), refs: refs, go: function (k) { i = k; next(true); } }, i = 0;
        var next = function (ok) {
            if (q !== me) return; if (ok === false || i >= refs.length) { q = null; place(); return fin && fin(); }
            var r = refs[i++]; me.i = i; if (each) each(r); play(r, function (o) { if (q === me) o ? setTimeout(function () { next(true); }, 650) : next(false); });
        };
        next(true);
    }
    function halt() { q = null; stop(); }

    /* ---------------- 단어 자리 찾기 (PB01 · 파일을 받았을 때 한 번) ---------------- */
    var doing = {};
    function pcm(url, hz) {   // 파일 → 소리 물결 (8000Hz)
        return fetch(url).then(function (r) { return r.arrayBuffer(); }).then(function (b) {
            var C = window.OfflineAudioContext || window.webkitOfflineAudioContext, c; try { c = new C(1, 1, hz || 8000); } catch (e) { c = new C(1, 1, 44100); }
            return new Promise(function (ok, no) { var p = c.decodeAudioData(b, ok, no); if (p && p.then) p.then(ok, no); });
        });
    }
    function prep(name) {
        var rows = texts[name + '*']; if (!rows || !rows.length || times(name)) return Promise.resolve();
        if (doing[name]) return doing[name];
        E.toast('단어 자리를 찾는 중이에요 (처음 한 번)');
        return (doing[name] = file(name).then(pcm).then(function (buf) {
            var d = new Float32Array(buf.getChannelData(0));
            return new Promise(function (ok, no) {
                var w = new Worker(BASE + 'align.js?v=2'), t = setTimeout(function () { w.terminate(); no(new Error('단어 자리를 찾지 못했어요')); }, 90000);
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

    // PB01: 번호와 단어가 거의 붙은 것들만 사이 틈을 기기에서 마저 찾음 (한 번 · 뒤에서 조용히 · 못 찾은 건 번호까지 읽음)
    function refine(name) {
        var W = (window.EN_WORD || {})[name]; if (!W || E.times(name + 'n') || doing[name]) return;
        var l = W.map(function (w, i) { return [i + 1, w[0] + .08, w[1] - .15, w[4]]; }).filter(function (w) { return w[3]; }), end = function () { delete doing[name]; };
        doing[name] = new Promise(function (ok) { setTimeout(ok, 1500); }).then(function () { return file(name); }).then(pcm).then(function (buf) {
            var d = new Float32Array(buf.getChannelData(0)), w = new Worker(BASE + 'align.js?v=2');
            return new Promise(function (ok) { w.onerror = function () { ok(null); }; w.onmessage = function (e) { ok(e.data); }; w.postMessage({ d: d, rate: buf.sampleRate, spots: l }, [d.buffer]); }).then(function (r) { w.terminate(); if (r) E.times(name + 'n', r); });
        }).then(end, end);
    }

    /* ---------------- 재생 줄 · 떠 있는 창 ---------------- */
    var IC = E.IC, bar = null, fl = null, sl = null, drag = 0, FP = 'en_fl', at = null, dragT = 0;
    try { at = JSON.parse(localStorage.getItem(FP) || 'null'); } catch (e) {}
    var here = function () { return location.hash.replace('#', '').split('/')[0]; };
    var mmss = function (s) { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); };
    var seen = function (b) { return b.offsetParent !== null; };
    function lib() { return window.LiquidSlider ? Promise.resolve() : (lib.p = lib.p || new Promise(function (ok, no) { var s = document.createElement('script'); s.src = BASE + '../../vendor/liquid-glass/liquid-slider.js?v=1'; s.onload = ok; s.onerror = function () { lib.p = null; no(); }; document.head.appendChild(s); })); }
    function label() {   // 무엇을 듣는지: [제목, 작은 글]
        var B = window.EnBook && EnBook.local(), n = cur.name || '', t = '', w = cur.word || q && texts[cur.ref] || (cur.tts && cur.ref.slice(4)) || '';
        if (B) B.pocket.forEach(function (s) { if (s.mp3 === n) t = 'PART ' + s.part + ' ' + s.title; });
        if (B && !t) B.main.forEach(function (P) { P.steps.forEach(function (s) { s.secs.forEach(function (c) { if (c.mp3 === n || c.blocks.some(function (b) { return b.mp3 === n; })) t = c.title.replace(/\..*시간.*$/, '') || s.name; }); }); });
        return q ? [w || t, '모아듣기 ' + q.i + ' / ' + q.n] : [t || n, n];
    }
    function made() {   // 시간 · 유리 슬라이더 · 전체 시간
        var d = document.createElement('div'); d.className = 'en-sk'; d.innerHTML = '<i>0:00</i><div></div><i></i>'; return d;
    }
    // 손을 떼면 유리 손잡이가 꼭 흰색으로 돌아오게: 아이폰은 떼는 신호(pointerup)가 슬라이더에 안 올 때가 있음 → 화면 어디서든 떼면 대신 알리고 다시 그림
    var held = null;
    function letGo(e) {
        if (!held || (e && !e.isTrusted) || (e && e.touches && e.touches.length)) return; var h = held; held = null;
        setTimeout(function () {
            if (held === null && h.tr.isConnected) h.tr.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: h.id, pointerType: h.type }));   // 이미 풀렸으면 아무 일 없음
            [30, 250].forEach(function (t) { setTimeout(function () { if (sl && sl.api) sl.api.set({}); }, t); });
        }, 0);
    }
    ['pointerup', 'pointercancel', 'touchend', 'touchcancel', 'lostpointercapture', 'blur', 'pagehide'].forEach(function (n) { window.addEventListener(n, letGo, true); });
    document.addEventListener('visibilitychange', function (e) { if (document.hidden) letGo(e); });
    document.addEventListener('pointerdown', function (e) { var tr = e.target.closest && e.target.closest('.en-sk [data-slot=slider-track]'); if (tr) held = { tr: tr, id: e.pointerId, type: e.pointerType }; }, true);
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
        if (swap) return;
        var btn = null; if (cur) document.querySelectorAll('.en-page [data-au="' + CSS.escape(cur.ref) + '"]').forEach(function (b) { if (!btn && seen(b)) btn = b; });
        var w = whole(), out = cur && !btn && (w || q) || !cur && q && q.home !== here();
        // 화면 안: 듣는 머리 바로 밑
        var head = w && btn && btn.closest('.sh, .mb-t');
        if (bar && (!head || bar.previousElementSibling !== head)) { if (sl && sl.host === bar) sl.off(); bar.remove(); bar = null; }
        if (head && !bar) { bar = made(); bar.classList.add('en-seek'); head.after(bar); }
        if (bar) slide(bar);
        // 다른 화면: 떠 있는 창
        if (!out) { shut(); if (fl) { if (sl && fl.contains(sl.host)) sl.off(); var x = fl; fl = null; x.classList.remove('in'); setTimeout(function () { x.remove(); }, 260); } return; }
        if (!cur) return;   // 모아듣기 사이 잠깐
        if (!fl) float();
        var L = label(); fl.querySelector('.tt').textContent = L[0]; fl.querySelector('.ar').textContent = L[1];
        var pp = fl.querySelector('[data-f=pp]'), on = cur.st === 'on' || cur.st === 'busy' || q; if (pp.__on !== !!on) { pp.__on = !!on; pp.innerHTML = on ? IC.stop : IC.play; pp.setAttribute('aria-label', on ? '멈추기' : '재생'); }
        fl.classList.toggle('on', cur.st === 'on'); fill();
        var s = fl.querySelector('.en-sk'), big = w && F.form === 'big'; s.hidden = !big; if (big) slide(s); else if (sl && sl.host === s) sl.off();
        if (!at) dodge();
    }
    function dodge() {   // 브금 창 · 공부 툴바 버튼이 있으면 그 위로
        var b = 16; document.querySelectorAll('.bgm:not(.dock):not([hidden]), .cv-fab').forEach(function (x) { var r = x.getBoundingClientRect(); if (r.width && r.right > innerWidth - 290 && r.bottom > innerHeight - 200 && r.top > innerHeight * .4) b = Math.max(b, innerHeight - r.top + 10); });
        if (fl.__b !== b) { fl.__b = b; fl.style.bottom = 'max(' + b + 'px, calc(16px + env(safe-area-inset-bottom, 0px)))'; }
    }
    /* 떠 있는 창 = 브금 창과 같은 손짓: 한 번 톡 → 큰 창 → 한 줄 → 동그라미 (줄이기 · 펼치기) · 꾹 → 설정 · 듣기 목록 · 끌기 → 자리 */
    var FORMS = ['big', 'bar', 'dot'], LOOKS = [['white', '화이트'], ['gray', '그레이'], ['glass', '글라스'], ['clear', '투명']], RATES = [.7, .85, 1, 1.25, 1.5], pk = null;
    var F = Object.assign({ form: 'big', look: 'glass', rate: 1 }, (function () { try { return JSON.parse(localStorage.getItem('en_fls') || '{}'); } catch (e) { return {}; } })());
    if ([.7, .85, 1, 1.25, 1.5].indexOf(F.rate) < 0) F.rate = 1;   // 예전 빠르기 (1.15 · 1.3)
    if (FORMS.indexOf(F.form) < 0) F.form = 'big';
    function keepF() { try { localStorage.setItem('en_fls', JSON.stringify(F)); localStorage.setItem(FP, JSON.stringify(at)); } catch (e) {} }
    function rate() { el.defaultPlaybackRate = el.playbackRate = pace || F.rate; } rate();
    function put() {   // 자리 (옮긴 적 있으면 그 자리 · 화면 밖으로 안 나가게)
        if (!fl) return; if (!at) { fl.style.left = fl.style.top = fl.style.right = ''; fl.__b = null; return dodge(); }
        var w = fl.offsetWidth, h = fl.offsetHeight; fl.style.right = fl.style.bottom = 'auto';
        fl.style.left = Math.min(innerWidth - w - 6, Math.max(6, at.x * innerWidth)) + 'px'; fl.style.top = Math.min(innerHeight - h - 6, Math.max(6, at.y * innerHeight)) + 'px';
    }
    function form(f) {   // 모양 바꾸기 · 옮겨 둔 창은 가까운 구석 쪽을 붙들고 커졌다 작아짐
        var a = fl.getBoundingClientRect(); F.form = f; look();
        if (at) { var b = fl.getBoundingClientRect(), w = fl.offsetWidth, h = fl.offsetHeight; if (a.left + a.width / 2 > innerWidth / 2) at.x = (a.right - w) / innerWidth; else at.x = a.left / innerWidth; if (a.top + a.height / 2 > innerHeight / 2) at.y = (a.bottom - h) / innerHeight; else at.y = a.top / innerHeight; }
        put(); keepF(); place(); fl.classList.remove('morph'); void fl.offsetWidth; fl.classList.add('morph');
    }
    function look() { FORMS.forEach(function (x) { fl.classList.toggle('f-' + x, x === F.form); }); fl.dataset.look = F.look; }
    function float() {
        fl = document.createElement('div'); fl.className = 'en-fl'; fl.setAttribute('role', 'region'); fl.setAttribute('aria-label', '듣는 중 · 누르면 줄이기, 꾹 누르면 설정');
        fl.innerHTML = '<div class="top"><div class="info"><span class="tt"></span><span class="ar"></span></div><button type="button" data-f="pp"></button><button type="button" data-f="x" aria-label="끄기">' + IC.x + '</button></div>';
        fl.appendChild(made()); document.body.appendChild(fl); var me = fl; look(); put(); requestAnimationFrame(function () { me.classList.add('in'); });
        var moved = false, held = false, t = 0;
        me.addEventListener('contextmenu', function (e) { e.preventDefault(); if (!held) { held = true; open(); } });
        me.addEventListener('pointerdown', function (e) {   // 끌어서 옮기기 · 꾹 = 설정 (슬라이더 빼고)
            if (e.target.closest('.en-sk')) return; moved = held = false; var r = me.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top, x0 = e.clientX, y0 = e.clientY;
            clearTimeout(t); t = setTimeout(function () { held = true; open(); }, 480);
            var mv = function (ev) { if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 8) return; clearTimeout(t); if (held) return; moved = true; at = { x: (ev.clientX - dx) / innerWidth, y: (ev.clientY - dy) / innerHeight }; put(); spot(); };
            var up = function () { clearTimeout(t); removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); if (moved) keepF(); };
            addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
        });
        me.addEventListener('click', function (e) {
            if (moved || held) { moved = held = false; return; }
            if (e.target.closest('.en-sk')) return;
            if (pk) return shut();   // 설정이 열려 있으면 창을 눌러 닫기 (브금처럼)
            var b = e.target.closest('[data-f]'), f = b && b.dataset.f;
            if (!f) { tap2 = { t: Date.now(), x: e.clientX, y: e.clientY, from: F.form }; return form(FORMS[(FORMS.indexOf(F.form) + 1) % 3]); }
            if (f === 'x' || (f === 'pp' && !whole())) return halt();
            toggle();
        });
    }
    // 타닥 (두 번 톡) = 바로 동그라미로 · 동그라미에서 타닥 = 바로 큰 창 (첫 톡에 창이 줄어 두 번째 톡이 창 밖에 떨어져도 여기서 받음)
    var tap2 = null;
    document.addEventListener('click', function (e) {
        var a = tap2; tap2 = null; if (!a || !fl || pk || Date.now() - a.t > 340 || Math.hypot(e.clientX - a.x, e.clientY - a.y) > 40) return;
        e.preventDefault(); e.stopPropagation(); var f = a.from === 'dot' ? 'big' : 'dot'; if (F.form !== f) form(f);
    }, true);
    function goHome() { var h = (q || cur || {}).home; if (!h) return; window.__enPlay = cur ? cur.ref : ''; if (h === here()) document.dispatchEvent(new CustomEvent('en-show')); else if (window.loadPageByHash) window.loadPageByHash(h); }
    // 듣기 목록: [모아듣기 중인 것] · 포켓북 · 메인 책의 MP3 전부
    function songs() {
        var B = window.EnBook && EnBook.local(), o = [], has = {}, add = function (g, n, t) { if (n && !has[n]) { has[n] = 1; o.push({ g: g, ref: n, t: t || n }); } };
        if (B) {
            B.pocket.forEach(function (s) { add('포켓북', s.mp3, 'PART ' + s.part + ' ' + s.title); });
            var key = '', deep = function (bs, t) { (bs || []).forEach(function (b) { if (b.k === 'key') key = b.t; add('메인 책', b.mp3, b.t || t); deep(b.blocks, t); }); };
            B.main.forEach(function (P) { P.steps.forEach(function (s) { s.secs.forEach(function (c) { var t = c.title.replace(/\..*시간.*$/, '') || s.name; if (/^발음 연습/.test(t) && key) t = key; add('메인 책', c.mp3, t); deep(c.blocks, t); }); }); });
        }
        if (whole()) add('지금 듣는 것', cur.name, label()[0]);
        return o;
    }
    var ic = function (d) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; };
    function open() {   // 모양은 브금 설정 창 그대로 (style.css .bgm-pick)
        if (!fl || pk) return; pk = document.createElement('div'); pk.className = 'bgm-pick en-pk'; pk.setAttribute('role', 'dialog'); pk.setAttribute('aria-label', '듣기 설정');
        pk.innerHTML = '<div class="ph"><b>듣기 설정</b><button type="button" class="done" data-p="done">완료</button></div><div class="sw">' + LOOKS.map(function (l) { return '<button type="button" data-p="look" data-v="' + l[0] + '" aria-label="' + l[1] + '" title="' + l[1] + '"><i></i></button>'; }).join('') + '</div>' +
            '<div class="seg" role="group" aria-label="빠르기">' + RATES.map(function (x) { return '<button type="button" data-p="rate" data-v="' + x + '">' + x + '×</button>'; }).join('') + '</div>' +
            '<div class="ir"><button type="button" class="go" data-p="go">' + ic('<path d="M5 5h10a4 4 0 0 1 4 4v11H9a4 4 0 0 1-4-4z"/><path d="M9 10h6M9 13.500h4"/>') + '<span>듣던 화면으로</span></button><button type="button" class="ic" data-p="reset" aria-label="제자리로" title="제자리로">' + ic('<path d="M4.500 12a7.500 7.500 0 1 0 2.200-5.300"/><path d="M4.500 4.500v3.700h3.700"/>') + '</button><button type="button" class="ic warn" data-p="off" aria-label="끄기" title="끄기">' + ic('<path d="M12 4v7"/><path d="M7.200 7.200a7 7 0 1 0 9.600 0"/>') + '</button></div><div class="sg" role="list" aria-label="듣기 목록"></div>';
        document.body.appendChild(pk); fill(); spot(); var bx = pk.querySelector('.sg'), on1 = bx.querySelector('.on'); if (on1) bx.scrollTop = on1.offsetTop - bx.offsetTop - bx.clientHeight / 2 + on1.offsetHeight / 2; pk.classList.add('in'); try { navigator.vibrate && navigator.vibrate(12); } catch (e) {}
        pk.addEventListener('click', function (e) {
            var sr = e.target.closest('.sr'); if (sr) { if (sr.dataset.q) q && q.go(+sr.dataset.q); else if (!(cur && cur.ref === sr.dataset.ref && cur.st === 'on' && !q)) { q = null; play(sr.dataset.ref); } return fill(); }
            var b = e.target.closest('[data-p]'); if (!b) return; var a = b.dataset.p;
            if (a === 'done') return shut(); if (a === 'off') { shut(); return halt(); } if (a === 'go') { shut(); return goHome(); }
            if (a === 'look') { F.look = b.dataset.v; look(); } if (a === 'rate') { F.rate = +b.dataset.v; rate(); } if (a === 'reset') { at = null; put(); spot(); }
            keepF(); fill();
        });
        setTimeout(function () { document.addEventListener('pointerdown', away, true); }, 0);
    }
    function away(e) { if (pk && !pk.contains(e.target) && !(fl && fl.contains(e.target))) shut(); }
    function shut() { if (!pk) return; document.removeEventListener('pointerdown', away, true); var x = pk; pk = null; x.classList.remove('in'); x.classList.add('out'); setTimeout(function () { x.remove(); }, 200); }
    function fill() {
        if (!pk) return;
        pk.querySelectorAll('[data-p=look]').forEach(function (b) { b.classList.toggle('on', b.dataset.v === F.look); }); pk.querySelectorAll('[data-p=rate]').forEach(function (b) { b.classList.toggle('on', +b.dataset.v === F.rate); }); pk.querySelector('[data-p=reset]').hidden = !at;
        var g = '', box = pk.querySelector('.sg'), eq = '<span class="eq' + (cur && cur.st === 'on' ? ' go' : '') + '"><em></em><em></em><em></em></span>';
        var line = function (x) { var hd = x.g !== g ? '<p class="gl">' + E.esc(g = x.g) + '</p>' : ''; return hd + '<div class="sr' + (x.on ? ' on' : '') + '" role="listitem" ' + (x.q != null ? 'data-q="' + x.q + '"' : 'data-ref="' + E.esc(x.ref) + '"') + '><span class="mt"><b>' + E.esc(x.t) + '</b><small>' + E.esc(x.s) + '</small></span>' + (x.on ? eq : '') + '</div>'; };
        var h = (q ? q.refs.map(function (f, i) { return { g: '모아듣기', q: i, t: texts[f] || f, s: (i + 1) + ' / ' + q.n, on: i === q.i - 1 }; }) : []).concat(songs().map(function (x) { var on = !!cur && !q && cur.ref === x.ref, p = pos[x.ref]; return Object.assign(x, { on: on, s: x.ref + (p && !on ? ' · ' + mmss(p) + '부터' : '') }); }));
        var html = h.map(line).join('') || '<p class="emp">책을 한 번 열면 목록이 나와요</p>'; if (box.__h === html) return; box.__h = html; var y = box.scrollTop; box.innerHTML = html; box.scrollTop = y;
    }
    function spot() {   // 창 위(자리 없으면 아래)에 펼침
        if (!pk || !fl) return; var r = fl.getBoundingClientRect(), w = pk.offsetWidth, up = r.top > innerHeight / 2, L = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)), ox = r.left + r.width / 2 - L;
        pk.style.left = L + 'px'; pk.style.top = up ? 'auto' : r.bottom + 10 + 'px'; pk.style.bottom = up ? innerHeight - r.top + 10 + 'px' : 'auto'; pk.style.maxHeight = Math.min(up ? r.top - 18 : innerHeight - r.bottom - 18, 480) + 'px'; pk.style.transformOrigin = ox + 'px ' + (up ? 'calc(100% + 30px)' : '-30px');
    }
    setInterval(function () { if (!cur && !fl && !bar) return; mark(); place(); time(); }, 400);

    document.addEventListener('click', function (e) {
        var b = e.target.closest && e.target.closest('[data-au]'); if (!b) return;
        e.preventDefault(); q = null; play(b.dataset.au);
    });
    window.addEventListener('hashchange', function () { if (cur && !q && !whole()) stop(); });   // 한 문장 · 한 단어는 화면을 떠나면 멈춤 (통째 · 모아듣기는 떠 있는 창으로 이어서)
    window.EnAudio = {
        ready: ready, words: function (v) { if (v) { src = v; try { localStorage.setItem(WS, v); } catch (e) {} if (v === 'book') Object.keys(window.EN_WORD || {}).forEach(function (n) { exact(n).catch(function () { delete pm[n]; }); }); } return src; },   // 단어 소리: dict · book
        play: play, stop: halt, queue: queue, playing: function () { return !!cur && cur.st === 'on'; }, brief: function () { return !!cur && !q && !whole(); }, queued: function () { return !!q; },
        home: function () { return cur ? (q || cur).home : ''; }, text: function (ref, t) { texts[ref] = t; }, warm: function (n) { return cached(n); }, prep: prep, file: file, en: en, pace: function (x) { pace = x || 0; rate(); }   // 학습 화면 빠르기 (0 = 창에서 고른 빠르기로)
    };
})();
