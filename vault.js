/* 예전 화면(index.html)이 브라우저에 잠깐 남아 있을 때만 불림 → 새 화면으로 한 번 다시 염 (진짜 잠금 엔진 = 뱅.love/vault.js · 설정 engine.js)
   window.vault 가 없으면 옛 저장 코드가 평문으로 쓸 수 있어서, 그동안은 아무것도 못 쓰게 막아 둠 */
(function () {
    var no = function () { return Promise.reject(new Error('화면이 옛 버전이에요. 새로고침해 주세요.')); };
    window.vault = { ready: new Promise(function () {}), enabled: function () { return true; }, unlocked: function () { return false; }, isPrivatePath: function () { return true; }, isSealed: function () { return true; }, sealText: no, sealBytes: no, open: no, openText: no, pageUrl: no };
    try { if (!sessionStorage.getItem('gh_fresh')) { sessionStorage.setItem('gh_fresh', '1'); fetch(location.pathname + location.search, { cache: 'reload' }).finally(function () { location.reload(); }); } } catch (e) {}
})();
