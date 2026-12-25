/* 웹앱 알림 (하시온 메시지·편지) — GitHub Actions(.github/workflows/letter.yml)가 보내는 알림을 받아 띄움
   + 잠긴 파일 풀기 · 코드 파일 바로 열기 = bang 공통 엔진 (이 사이트 설정 = engine.js · 기록 · 사진은 캐시하지 않음) */
importScripts('engine.js?v=1', 'https://xn--oi3b.love/vault-core.js?v=5', 'https://xn--oi3b.love/sw-open.js?v=1');
try { importScripts('https://xn--oi3b.love/sw-code.js?v=1'); } catch (e) {}

const ICON = 'https://i.ibb.co/tTdNpX19/IMG-2904.jpg';

/* ---------------- 알림 ---------------- */
self.addEventListener('push', e => {
    let d = {};
    try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data ? e.data.text() : '' }; }
    e.waitUntil(Promise.all([
        // 위 줄 = '내 여보♡' · 아이폰이 붙이는 'from <웹앱 이름>' 줄은 그대로
        self.registration.showNotification(d.title || '내 여보♡', {
            body: d.body || '', tag: d.tag || 'sion', renotify: true, icon: d.icon || ICON, badge: ICON, data: { tab: d.tab || 'Message' }
        }),
        // 열려 있는 화면에도 알려서 대화창을 바로 새로 불러오게 · 말풍선(row)이 실려 오면 받기 전에 바로 그림
        self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => list.forEach(c => c.postMessage({ sionPush: d.tab || 'Message', row: d.row || null, to: d.to || '' })))
    ]));
});

// 알림을 누르면: 열린 화면이 있으면 그 화면에서 시온 창을, 없으면 새로 열어서
self.addEventListener('notificationclick', e => {
    e.notification.close();
    const tab = (e.notification.data && e.notification.data.tab) || 'Message';
    const url = new URL('./?sion=' + tab + '#minjung', self.registration.scope).href;
    e.waitUntil((async () => {
        const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        const c = list.find(x => x.url.startsWith(self.registration.scope));
        if (c) { await c.focus(); c.postMessage({ sion: tab }); return; }
        await self.clients.openWindow(url);
    })());
});
