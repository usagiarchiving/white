/* book-video.js — 메인 책 유튜브 영상 (본문 안에서 바로 보기 · 고정해 두고 보기) · window.EnVideo · 모양 book.css .yt
   · html(v) = 영상 칸 하나 · start(el, go) = 화면 가까이 오면 불러오기 + 고정 단추 (go(칸) = 그 영상 자리로 가기)
   · 고정: 폰 = 화면 맨 위에 붙고 아래 글은 그대로 스크롤 · 컴퓨터 = 글 옆 오른쪽에 붙고 영상 목록이 같이 보임
     영상 창(iframe)을 옮기지 않고 그 자리에서 position: fixed 만 하므로 보던 데서 안 끊김 · 다른 PART 를 펴도 그대로 (book.css [hidden]:has)
   · 이전 · 다음 · 목록 = 같은 창에서 영상만 바꿈 (유튜브 창에 loadVideoById 를 보냄 · 대답이 없는 창이면 주소를 바꿈) · 끄면 보던 자리까지 원래 칸에 이어 둠 */
(function () {
    if (window.EnVideo) return;
    var E = window.EnStudy, IC = E.IC, esc = E.esc, HOST = 'https://www.youtube-nocookie.com';
    var S = function (d) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; };
    var PIN = S('<rect x="3.500" y="4.500" width="17" height="15" rx="3"/><rect x="11.500" y="7.500" width="6" height="4.500" rx="1" fill="currentColor"/>'), PREV = S('<path d="M18 6l-8 6 8 6zM6 6v12"/>'), NEXT = S('<path d="M6 6l8 6-8 6zM18 6v12"/>');
    var src = function (id, more) { return HOST + '/embed/' + id + '?playsinline=1&rel=0&enablejsapi=1&origin=' + encodeURIComponent(location.origin) + (more || ''); };
    var wide = function () { return matchMedia('(min-width: 900px)').matches; };
    function html(v) { var t = esc(v.t || '영상'); return '<div class="yt"><div class="yt-b"><div class="yt-t">' + IC.play + '<span>' + t + '</span><button type="button" data-ytpin aria-label="' + t + ' 고정해서 보기">' + PIN + (wide() ? '옆에 고정' : '위에 고정') + '</button><a href="https://youtu.be/' + esc(v.id) + '" target="_blank" rel="noopener">유튜브에서 열기</a></div><div class="yt-f" data-yt="' + esc(v.id) + '" data-t="' + t + '"></div></div></div>'; }
    function put(d) {
        if (d.firstChild) return d.firstChild; var f = document.createElement('iframe'), n = 0; f.src = src(d.dataset.yt); f.title = d.dataset.t; f.allow = 'accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen'; f.allowFullscreen = true; f.referrerPolicy = 'strict-origin-when-cross-origin';
        f.addEventListener('load', function () { d.__on = 0; n = 0; (function hi() { if (d.__on || n++ > 9 || !f.isConnected) return; send(d, { event: 'listening' }); setTimeout(hi, 500); })(); }); d.appendChild(f); return f;
    }
    function send(d, m) { var f = d.firstChild; if (f && f.contentWindow) try { f.contentWindow.postMessage(JSON.stringify(Object.assign({ id: 1, channel: 'widget' }, m)), HOST); } catch (e) {} }
    var cmd = function (d, f, a) { send(d, { event: 'command', func: f, args: a || [] }); };

    function start(el, go) {
        var all = Array.prototype.slice.call(el.querySelectorAll('[data-yt]')), P = null; if (!all.length) return;
        var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { io.unobserve(e.target); put(e.target); } }); }, { rootMargin: '400px' }); all.forEach(function (d) { io.observe(d); });
        var part = function (i) { var x = all[i].closest('[data-pt]'); return x ? 'PART ' + x.dataset.pt : ''; };
        window.addEventListener('message', function hear(e) {   // 유튜브 창이 알려 주는 것: 지금 몇 초
            if (!el.isConnected) return window.removeEventListener('message', hear); if (e.origin !== HOST) return;
            var d = all.find(function (x) { return x.firstChild && x.firstChild.contentWindow === e.source; }), m; if (!d) return; try { m = JSON.parse(e.data); } catch (er) { return; }
            d.__on = 1; if (m.info && m.info.currentTime != null) d.__t = m.info.currentTime;
        });
        function pin(i) {
            if (P) off(); var d = all[i], w = d.closest('.yt'); put(d); w.style.height = w.offsetHeight + 'px'; P = { d: d, w: w, own: i, i: i }; d.__t = d.__t || 0;
            var c = P.c = document.createElement('div'); c.className = 'yt-c'; c.innerHTML = '<div class="yt-r"><button type="button" class="nm" data-yto title="이 영상 자리로"></button><button type="button" data-ytgo="-1" aria-label="이전 영상" title="이전 영상">' + PREV + '</button><button type="button" data-ytgo="1" aria-label="다음 영상" title="다음 영상">' + NEXT + '</button><button type="button" class="ls" data-ytls aria-expanded="false" aria-label="영상 목록" title="영상 목록">' + IC.test + '</button><button type="button" data-ytx aria-label="고정 끄기" title="고정 끄기">' + IC.x + '</button></div>' +
                '<div class="yt-l">' + all.map(function (x, k) { return (k && part(k) === part(k - 1) ? '' : '<p>' + part(k) + '</p>') + '<button type="button" data-ytn="' + k + '">' + x.dataset.t + '</button>'; }).join('') + '</div>';
            w.querySelector('.yt-b').appendChild(c); w.classList.add('pin'); name();
        }
        function name() {
            P.c.querySelector('.nm').innerHTML = '<small>' + part(P.i) + '</small>' + esc(all[P.i].dataset.t); P.c.querySelector('[data-ytgo="-1"]').disabled = !P.i; P.c.querySelector('[data-ytgo="1"]').disabled = P.i === all.length - 1;
            var l = P.c.querySelector('.yt-l'); l.querySelectorAll('[data-ytn]').forEach(function (b) { var on = +b.dataset.ytn === P.i; b.classList.toggle('on', on); if (on) l.scrollTop = Math.max(0, b.offsetTop - 60); });
        }
        function swap(i) { if (!P || i < 0 || i >= all.length || i === P.i) return; P.i = i; P.d.__t = 0; var id = all[i].dataset.yt; if (P.d.__on) cmd(P.d, 'loadVideoById', [id]); else P.d.firstChild.src = src(id, '&autoplay=1'); list(false); name(); }
        function off() {   // 끄기: 멈추고 제자리로 · 다른 영상을 보던 중이면 그 영상 칸에 보던 데부터
            var p = P, t = Math.floor(p.d.__t || 0); P = null; cmd(p.d, 'pauseVideo'); p.c.remove(); p.w.classList.remove('pin'); p.w.style.height = '';
            if (p.i !== p.own) { p.d.firstChild.src = src(p.d.dataset.yt); p.d.__t = 0; put(all[p.i]).src = src(all[p.i].dataset.yt, t > 3 ? '&start=' + t : ''); }
        }
        function list(on) { if (!P) return; var b = P.c.querySelector('[data-ytls]'), v = on == null ? b.getAttribute('aria-expanded') !== 'true' : on; b.setAttribute('aria-expanded', v); P.c.classList.toggle('open', v); if (v) name(); }
        el.addEventListener('click', function (e) {
            var b = e.target.closest('button'); if (!b) return; var v = b.dataset;
            if (v.ytpin != null) pin(all.indexOf(b.closest('.yt').querySelector('[data-yt]')));
            else if (!P) return; else if (v.ytx != null) off(); else if (v.ytgo) swap(P.i + +v.ytgo); else if (v.ytn) swap(+v.ytn); else if (v.ytls != null) list(); else if (v.yto != null) go(all[P.i].closest('.yt'));
        });
        el.__pinH = function () { return P && !wide() ? P.w.querySelector('.yt-f').offsetHeight + 44 : 0; };
    }
    window.EnVideo = { html: html, start: start, pinned: function () { return !!document.querySelector('.yt.pin'); } };
})();
