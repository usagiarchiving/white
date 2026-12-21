/* 예전 북마크용 다리: 갠홈 케덕 백업 북마클릿은 이제 bang 공통 엔진 하나 (뱅.love/caveduck/grab.js · 드림홈과 같이 씀)
   여기는 사이트(white)만 알려 주고 그걸 불러옴 · 새 북마크는 케덕 백업 화면에서 다시 만들면 엔진을 바로 부름 */
(function () {
    window.__cvdSite = 'white';
    var s = document.createElement('script');
    s.src = 'https://xn--oi3b.love/caveduck/grab.js?' + Date.now();
    s.onerror = function () { alert('케덕 백업 코드를 못 불러왔어요. 갠홈 케덕 백업에서 [전체 코드]로 북마크를 다시 만들어 주세요.'); };
    document.body.appendChild(s);
})();
