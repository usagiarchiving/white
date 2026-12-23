/* ==========================================================================
   study-audio.js — English(B) 소리 한 곳 · window.EnAudio
   --------------------------------------------------------------------------
   · 소리 이름(ref): 'P1_04' = 파일 하나 통째 (다시 누르면 멈춤 · 또 누르면 그 자리부터) · 'PB06:15' = 그 파일에서 15번 문장 구간만 · 'tts:글' = 기기 음성
   · 파일은 드라이브에서 이름으로 찾아 통째로 받아 기기에 넣어 둠 (Cache Storage en-mp3 · 다음엔 로그인 없이도 바로) · 자르지 않고 구간만 틀어 줌 (mp3-times.js)
   · PB01(빈출 단어 300): 처음 들을 때 조용한 곳을 재서 단어마다 구간을 맞추고(measure) 기록에 기억 · 못 맞추면 기기 음성으로
   · 버튼: [data-au="ref"] · 지금 나오는 버튼에 .on, 그 줄(.row)에 .playing · 'en-audio' 이벤트
   ========================================================================== */
(function () {
    if (window.EnAudio) return;
    var E = window.EnStudy, IDS = 'en_mp3_ids', BOX = 'en-mp3';
    var SILENT = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=';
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
    function times(name) { return (window.EN_TIMES || {})[name] || E.times(name); }
    function mark(state) {
        document.querySelectorAll('[data-au].on, [data-au].busy').forEach(function (b) { b.classList.remove('on', 'busy'); });
        document.querySelectorAll('.playing').forEach(function (b) { b.classList.remove('playing'); });
        if (cur && state !== 'stop') document.querySelectorAll('[data-au="' + CSS.escape(cur.ref) + '"]').forEach(function (b) { b.classList.add(state === 'busy' ? 'busy' : 'on'); var r = cur.segs && b.closest('.row'); if (r) r.classList.add('playing'); });
        document.dispatchEvent(new CustomEvent('en-audio', { detail: { ref: cur ? cur.ref : '', state: state } }));
    }
    function stop(quiet) {
        run++;
        if (cur && !cur.segs && cur.name && el.currentTime > 1 && !el.ended) pos[cur.name] = el.currentTime;
        try { el.pause(); } catch (e) {}
        if (window.speechSynthesis) speechSynthesis.cancel();
        var c = cur; cur = null; mark('stop');
        if (c && c.done && !quiet) c.done(false);
    }
    function end() { var c = cur; run++; try { el.pause(); } catch (e) {} if (c && !c.segs) delete pos[c.name]; cur = null; mark('stop'); if (c && c.done) c.done(true); }
    function meta(url) {
        if (el.dataset.u === url && el.readyState >= 1) return Promise.resolve();
        return new Promise(function (ok, no) {
            var t = setTimeout(function () { no(new Error('소리를 열지 못했어요')); }, 20000);
            el.onloadedmetadata = function () { clearTimeout(t); ok(); }; el.onerror = function () { clearTimeout(t); no(new Error('소리를 열지 못했어요')); };
            el.dataset.u = url; el.src = url; el.load();
        });
    }
    // 틀기 · 같은 걸 다시 누르면 멈춤 · done(끝까지 들었는지)
    function play(ref, done) {
        if (cur && cur.ref === ref && !done) return stop();
        stop(true);
        if (/^tts:/.test(ref)) return say(ref, ref.slice(4), done);
        var p = parse(ref), my = ++run, ready = !!mem[p.name];
        cur = { ref: ref, name: p.name, segs: null, i: 0, done: done };
        if (!ready) {
            mark('busy');
            if (el.dataset.u !== SILENT) { el.dataset.u = SILENT; el.src = SILENT; }
            el.play().catch(function () {});   // 아이폰: 누른 순간에 한 번 틀어 둬야 받은 뒤에도 소리가 남
        }
        file(p.name).then(function (url) {
            if (my !== run) return;
            if (p.n && !times(p.name)) return measure(p.name, url).then(function () { return url; });
            return url;
        }).then(function (url) {
            if (my !== run || !url) return;
            var t = p.n ? times(p.name) : null, s = t && t[p.n - 1];
            if (p.n && !s) { var w = texts[ref]; if (w) { cur = null; return say(ref, w, done); } throw new Error('이 줄 소리 구간을 아직 못 찾았어요'); }
            cur.segs = s ? s.slice() : null; cur.i = 0;
            return meta(url).then(function () {
                if (my !== run) return;
                el.currentTime = s ? s[0] : (pos[p.name] && pos[p.name] < el.duration - 1 ? pos[p.name] : 0);
                return el.play().then(function () { if (my === run) mark('on'); });
            });
        }).catch(function (e) {
            if (my !== run) return;
            cur = null; mark('stop'); if (done) done(false);
            E.toast(e && e.name === 'NotAllowedError' ? '다 받았어요 · 한 번 더 눌러 주세요' : (e && e.message) || '소리를 틀지 못했어요');
        });
    }
    function tick() {
        if (!cur) return;
        var t = el.currentTime;
        if (cur.segs) { if (t >= cur.segs[cur.i + 1]) { cur.i += 2; if (cur.i >= cur.segs.length) return end(); el.currentTime = cur.segs[cur.i]; } return; }
        follow(t);
    }
    el.addEventListener('timeupdate', tick); setInterval(function () { if (cur && !el.paused) tick(); }, 60);
    el.addEventListener('ended', function () { if (cur && el.dataset.u !== SILENT) end(); });
    el.addEventListener('pause', function () { if (cur && !el.ended && el.dataset.u !== SILENT && el.readyState > 1) { var r = run; setTimeout(function () { if (r === run && cur && el.paused) stop(); }, 400); } });   // 전화 · 이어폰 빼기
    // 파일 통째로 들을 때: 지금 읽는 줄 표시
    function follow(t) {
        var T = times(cur.name); if (!T) return;
        var n = T.findIndex(function (s) { for (var i = 0; i < s.length; i += 2) if (t >= s[i] - .2 && t <= s[i + 1] + .2) return true; return false; }) + 1;
        if (n === cur.row) return; cur.row = n;
        document.querySelectorAll('.row.playing').forEach(function (b) { b.classList.remove('playing'); });
        var b = n && document.querySelector('.row [data-au="' + cur.name + ':' + n + '"]'); if (b) b.closest('.row').classList.add('playing');
    }
    function say(ref, text, done) {
        if (!window.speechSynthesis) { E.toast('이 기기는 음성 읽기를 못 해요'); return done && done(false); }
        var u = new SpeechSynthesisUtterance(text.replace(/\s*\/\s*/g, ', ')); u.lang = 'en-US'; u.rate = .92;
        var my = ++run; cur = { ref: ref, segs: [0, 0], i: 0, done: done, tts: true }; mark('on');
        u.onend = u.onerror = function () { if (my === run) end(); };
        speechSynthesis.cancel(); speechSynthesis.speak(u);
    }
    // 이어서 듣기: refs 순서대로 · each(ref) 마다 · 끝나면 fin()
    var q = null;
    function queue(refs, each, fin) {
        stop(true); var me = q = { on: true }, i = 0;
        var next = function (ok) {
            if (q !== me) return; if (ok === false || i >= refs.length) { q = null; return fin && fin(); }
            var r = refs[i++]; if (each) each(r); play(r, function (o) { if (q === me) o ? setTimeout(function () { next(true); }, 650) : next(false); });
        };
        next(true);
    }

    /* ---------------- 재기: 단어 표 음원 (PB01) ---------------- */
    // 조용한 곳으로 나눈 소리 조각들 [시작, 끝]
    function cut(d, rate) {
        var W = Math.round(rate * .02), out = [], on = -1, quiet = 0;
        for (var i = 0; i + W <= d.length; i += W) {
            var m = 0; for (var j = i; j < i + W; j++) { var a = d[j] < 0 ? -d[j] : d[j]; if (a > m) m = a; }
            var t = i / rate;
            if (m > .0126) { if (on < 0) on = t; quiet = 0; } else if (on >= 0 && (quiet += .02) >= .6) { if (t - quiet - on > .12) out.push([on, t - quiet + .02]); on = -1; quiet = 0; }
        }
        if (on >= 0) out.push([on, d.length / rate]);
        return out;
    }
    // 조각들을 단어 줄에 맞춤: 줄마다 1~5조각 ('A / B' 는 두 조각쯤) · 번호를 읽는 음원이면 앞에 하나 더 · 글자 수로 어림한 길이와 견줌
    function fit(segs, rows, num) {
        var N = rows.length, M = segs.length, est = function (s) { return .28 + .068 * s.replace(/[^a-z0-9]/gi, '').length; };
        var R = rows.map(function (r) { var p = r.split(/\s*\/\s*|,\s+/).filter(Boolean); return { k: p.length, e: p.reduce(function (a, x) { return a + est(x); }, 0) }; });
        var sum = [0]; segs.forEach(function (s, i) { sum.push(sum[i] + s[1] - s[0]); });
        var INF = 1e9, best = [], from = [], i, j, m;
        for (i = 0; i <= N; i++) { best.push(new Float64Array(M + 1).fill(INF)); from.push(new Int8Array(M + 1)); }
        for (j = 0; j <= Math.min(6, M); j++) best[0][j] = j * .4;   // 앞 안내말
        for (i = 1; i <= N; i++) for (j = 1; j <= M; j++) for (m = 1; m <= 5; m++) {
            var a = j - m - (num ? 1 : 0); if (a < 0) break; if (best[i - 1][a] >= INF) continue;
            var c = Math.abs(sum[j] - sum[j - m] - R[i - 1].e) / (.4 + R[i - 1].e) + .7 * Math.abs(m - R[i - 1].k);
            if (num) { var dn = segs[a][1] - segs[a][0]; c += Math.max(0, dn - 1.7) + Math.max(0, .3 - dn); }
            if (best[i - 1][a] + c < best[i][j]) { best[i][j] = best[i - 1][a] + c; from[i][j] = m; }
        }
        var end = -1, score = INF; for (j = Math.max(0, M - 6); j <= M; j++) { var x = best[N][j] + (M - j) * .4; if (x < score) { score = x; end = j; } }
        if (end < 0 || score >= INF) return null;
        var out = []; for (i = N, j = end; i > 0; i--) { m = from[i][j]; out.unshift([+(Math.max(0, segs[j - m][0] - .08)).toFixed(2), +(segs[j - 1][1] + .15).toFixed(2)]); j -= m + (num ? 1 : 0); }
        return { t: out, score: score / N };
    }
    function measure(name, url) {
        var rows = texts[name + '*']; if (!rows || !rows.length) return Promise.reject(new Error('단어 표를 먼저 불러와야 해요'));
        E.toast('단어 소리 자리를 재는 중이에요 (처음 한 번)');
        return fetch(url).then(function (r) { return r.arrayBuffer(); }).then(function (b) {
            var C = window.OfflineAudioContext || window.webkitOfflineAudioContext, c = new C(1, 1, 8000);
            return new Promise(function (ok, no) { var p = c.decodeAudioData(b, ok, no); if (p && p.then) p.then(ok, no); });
        }).then(function (buf) {
            var segs = cut(buf.getChannelData(0), buf.sampleRate), a = fit(segs, rows, false), b = fit(segs, rows, true), r = !a ? b : !b ? a : a.score <= b.score ? a : b;
            console.info('[study-audio]', name, '조각', segs.length, '줄', rows.length, '점수', a && a.score, b && b.score);
            E.times(name, r && r.score < .55 ? r.t : rows.map(function () { return null; }));   // 어긋나면 엉뚱한 소리 대신 기기 음성
        });
    }

    document.addEventListener('click', function (e) {
        var b = e.target.closest && e.target.closest('[data-au]'); if (!b) return;
        e.preventDefault(); q = null; play(b.dataset.au);
    });
    window.addEventListener('hashchange', function () { if (cur || q) { q = null; stop(); } });   // 다른 화면으로 가면 멈춤
    window.EnAudio = {
        play: play, stop: function () { q = null; stop(); }, queue: queue, playing: function () { return !!cur && (cur.tts || (!el.paused && el.dataset.u !== SILENT)); }, queued: function () { return !!q; },
        text: function (ref, t) { texts[ref] = t; }, warm: function (n) { return cached(n); }, _fit: fit, _cut: cut, file: file
    };
})();
