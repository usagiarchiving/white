/* ==========================================================================
   engine.js — 이 사이트 설정 (저장 · 잠금은 bang 공통 엔진: 뱅.love 의 vault-core.js · vault.js · ghdb.js · sw-open.js)
   화면(index.html · board/frame.html)과 서비스 워커(sw.js)가 맨 먼저 부름 · 엔진을 고칠 땐 bang 에서
   이름들(id · cfgCache · tokenKey)은 이미 쓰던 것 그대로 → 바꾸면 모든 기기가 비밀번호 · 토큰을 다시 물음
   ========================================================================== */
(function (g) {
    var root = g.document && document.currentScript ? new URL('./', document.currentScript.src).pathname : null;
    g.VAULT_SITE = {
        id: 'white', owner: 'usagiarchiving', repo: 'white', scope: root,
        // 잠그는 폴더 (.github/scripts/vault.py 와 같은 규칙)
        private: ['data/', 'minjung/', 'diary/', 'myhome/', 'capture/'],
        plain: function (p) {
            return p.indexOf('data/images/appicons/') === 0 ||   // 홈 화면 아이콘 (폰이 직접 받아 감)
                p.indexOf('data/share/') === 0 ||                // 인스타 친구 공유 (친구 코드 열쇠로 따로 잠김)
                p.indexOf('/assets/') > -1 ||                    // 화면 꾸밈 그림
                p === 'diary/ohaasa.json';                       // 공개 운세
        },
        title: '토끼굴', user: '토끼굴', cfgCache: 'vault_cfg', keep: ['theme', 'gh_token'], pre: '',
        bots: '시온 메시지·캘린더 같은 자동 작업이 이 키로 읽고 써요'
    };
    if (!g.document) return;
    g.GHDB_SITE = {
        owner: 'usagiarchiving', repo: 'white', tokenKey: 'gh_token', name: '갠홈', root: root,
        keyTitle: ['글쓰기 켜짐 (누르면 다른 기기로 보내기 / 해제)', '글쓰기 켜기 (GitHub 토큰 입력)'],
        onWrite: { 'minjung/letters.json': 'reply.yml' },   // 시온한테 온 말 → 답장 봇 (데이터 저장소로 옮긴 뒤엔 push 로 안 돌아서)
        quietFiles: true
    };
    // 뱅.love 에 못 닿으면 빈 화면으로 두지 않고 알림 (한 번이라도 연 기기는 sw-code.js 가 들고 있던 걸로 열림)
    addEventListener('load', function () {
        if (g.vault && g.VaultCore || g.GHDB_SITE.nolock && g.ghdb) return;
        var d = document.createElement('div');
        d.style.cssText = 'position:fixed;inset:0;z-index:50000;display:flex;align-items:center;justify-content:center;background:#fafafa;color:#555;font:13px/1.7 sans-serif;text-align:center';
        d.innerHTML = '<div>잠금 엔진(뱅.love)에 연결하지 못했어요.<br><button style="margin-top:10px;padding:8px 16px;border:0;border-radius:10px;background:#eee;font:inherit">다시 시도</button></div>';
        d.querySelector('button').onclick = function () { location.reload(); };
        document.body.appendChild(d);
    });
})(self);
