// 잠금 없이 사이트 화면 열어 보기 (Claude 확인용 · 사이트에는 영향 없음)
// 사용: node .claude/preview/preview.js <해시> [옵션]
//   --click "<셀렉터>"   열고 나서 누를 것 (여러 번 가능, 순서대로)
//   --scroll <px>        누른 뒤 이만큼 내려서
//   --type <셀렉터> <글>  입력칸에 글 넣기 (input 이벤트) · --enter <셀렉터> 엔터 (--click 과 순서대로)
//   --see <셀렉터>       그 요소가 보이게 스크롤 (안쪽 스크롤 칸 · iframe 도)
//   --fonts              첫 글꼴이 세리프인 글자 요소 목록
//   --shot               스크린샷 저장 (경로 출력) · 없으면 숫자 검사만
//   --init <파일>        화면 열기 전에 먼저 돌릴 js (예: localStorage 에 예시 넣기 · 드라이브 흉내)
//   --pc                 PC 크기 (기본은 iPhone 13)
// 출력: 가로 넘침(scrollWidth) · 화면 밖으로 나간 요소 · JS 에러 · 가짜 데이터에 없는 json
// 데이터: vault.json 은 404 (= 잠금 전처럼 열림), json 은 fake.js 의 예시로 대신 (없으면 비어 있음)
const path = require('path'), fs = require('fs'), os = require('os'), http = require('http'), { execSync } = require('child_process');
const ROOT = path.resolve(__dirname, '../..'), CACHE = path.join(os.tmpdir(), 'white-preview');
const a = process.argv.slice(2), hash = (a[0] || 'home').replace(/^#/, '');
const opt = (k) => { const i = a.indexOf(k); return i < 0 ? null : a[i + 1]; };
const clicks = a.flatMap((x, i) => x === '--click' ? [a[i + 1]] : x === '--type' ? ['\u0001' + a[i + 1] + '\u0001' + a[i + 2]] : x === '--enter' ? ['\u0002' + a[i + 1]] : []);   // 순서대로 (누르기 · 글 넣기 · 엔터)
// 바깥 CDN 이 막혀 있어서 jquery · supabase 는 npm 에서 한 번 받아 둠
const nm = path.join(CACHE, 'node_modules');
if (!fs.existsSync(path.join(nm, 'jquery'))) { fs.mkdirSync(CACHE, { recursive: true }); execSync('npm i -s --prefix ' + CACHE + ' jquery @supabase/supabase-js', { stdio: 'ignore' }); }
delete require.cache[require.resolve('./fake.js')];
const F = require('./fake.js');
// 정적 서버 (저장소 루트)
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
const srv = http.createServer((q, r) => {
    let f = path.join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if (!f.startsWith(ROOT) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
}).listen(0, async () => {
    const port = srv.address().port, { chromium, devices } = require('playwright');
    const b = await chromium.launch();
    const c = await b.newContext(Object.assign(a.includes('--pc') ? { viewport: { width: 1280, height: 860 } } : { ...devices['iPhone 13'], deviceScaleFactor: 1 }, { serviceWorkers: 'block' }));   // 일꾼(sw)이 가로채면 가짜 데이터가 안 감
    const p = await c.newPage(), miss = new Set(), errs = [];
    const js = f => r => r.fulfill({ body: fs.readFileSync(path.join(nm, f)), contentType: 'text/javascript' });
    await p.route('**/code.jquery.com/**', js('jquery/dist/jquery.min.js'));
    await p.route('**/cdn.jsdelivr.net/npm/@supabase/**', js('@supabase/supabase-js/dist/umd/supabase.js'));
    await p.route(/fonts\.googleapis|cdn\.jsdelivr\.net(?!\/npm\/@supabase)/, r => r.fulfill({ body: '', contentType: 'text/css' }));
    await p.route(/\.json(\?|$)/, r => {
        const u = r.request().url(), pn = new URL(u).pathname;
        if (/vault\.json/.test(pn)) return r.fulfill({ status: 404, body: '' });
        const k = Object.keys(F).find(k => pn.endsWith('/' + k));
        if (k) return r.fulfill({ body: JSON.stringify(F[k]), contentType: 'application/json' });
        miss.add(pn.replace(/^\/(white\/|usagiarchiving\/white\/main\/)?/, ''));
        return r.fulfill({ status: 404, body: '' });
    });
    const BANG = path.resolve(ROOT, '../bang');   // 뱅.love(bang 엔진) = 옆에 받아 둔 bang 저장소 (없으면 그대로 인터넷)
    if (fs.existsSync(BANG)) await p.route(/xn--oi3b\.love/, r => { const pn = decodeURIComponent(new URL(r.request().url()).pathname), f = path.join(BANG, pn); if (/\.json$/.test(pn)) return r.fallback(); if (!fs.existsSync(f) || !fs.statSync(f).isFile()) return r.fulfill({ status: 404, body: '' }); r.fulfill({ body: fs.readFileSync(f), contentType: MIME[path.extname(f)] || 'text/plain' }); });
    await p.route(/\.txt(\?|$)/, r => { const pn = new URL(r.request().url()).pathname, k = Object.keys(F).find(k => pn.endsWith('/' + k)); return k ? r.fulfill({ body: F[k], contentType: 'text/plain; charset=utf-8' }) : r.fallback(); });   // 글 본문(.txt)도 fake.js 에서
    await p.route(/api\.github\.com/, r => r.fulfill({ status: 404, body: '' }));
    p.on('pageerror', e => errs.push(e.message)); if (opt('--init')) await p.addInitScript({ path: opt('--init') });
    await p.goto(`http://localhost:${port}/#${hash}`); await p.waitForTimeout(3000);
    for (const s0 of clicks) { await p.evaluate(s0 => { const [m, s, t] = s0[0] === '\u0001' ? ['t', ...s0.slice(1).split('\u0001')] : s0[0] === '\u0002' ? ['k', s0.slice(1)] : ['c', s0]; const q = d => { const e = d.querySelector(s); if (e) return e; for (const f of d.querySelectorAll('iframe')) { try { const x = f.contentDocument && q(f.contentDocument); if (x) return x; } catch (er) {} } return null; }; const e = q(document); if (!e) return console.log('no ' + s); const W = e.ownerDocument.defaultView; if (m === 't') { e.focus(); if (e.isContentEditable) e.textContent = t; else e.value = t; e.dispatchEvent(new W.Event('input', { bubbles: true })); } else if (m === 'k') e.dispatchEvent(new W.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); else e.click(); }, s0); await p.waitForTimeout(1500); }   // iframe(대화) 안도 찾음
    if (opt('--see')) await p.evaluate(s => { const q = d => { const e = d.querySelector(s); if (e) return e; for (const f of d.querySelectorAll('iframe')) { try { const x = f.contentDocument && q(f.contentDocument); if (x) return x; } catch (er) {} } return null; }; const e = q(document); e && e.scrollIntoView({ block: 'center' }); }, opt('--see')).then(() => p.waitForTimeout(400));   // --see 셀렉터 = 그 요소가 보이게 스크롤
    if (opt('--scroll')) { await p.evaluate(y => scrollTo(0, +y), opt('--scroll')); await p.waitForTimeout(400); }
    const r = await p.evaluate(() => {
        const W = innerWidth, d = document.documentElement, out = [`화면 ${W} · 문서 폭 ${d.scrollWidth} · body 폭 ${document.body.scrollWidth}${d.scrollWidth > W ? '  ← 가로 넘침!' : ''}`];
        for (const e of document.querySelectorAll('body *')) {
            const x = e.getBoundingClientRect(), cs = getComputedStyle(e);
            if (!x.width || cs.position === 'fixed' || e.closest('.side, [id^=vault], #bgm-yt-host')) continue;
            if (x.right > W + 1 || x.left < -1) out.push(`  넘침 ${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}${typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).join('.') : ''}  ${Math.round(x.left)}~${Math.round(x.right)}`);
        }
        return out.slice(0, 15).join('\n');
    });
    console.log(r);
    if (a.includes('--fonts')) {   // 글자가 보이는 요소 중 첫 글꼴이 세리프인 것 (iframe 안도)
        const f = await p.evaluate(() => { const out = {}; const scan = d => { for (const e of d.querySelectorAll('body *')) { if (![...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue; const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue; const ff = getComputedStyle(e).fontFamily, first = ff.split(',')[0].replace(/["']/g, '').trim(); if (/serif|batang|myeongjo|garamond|cinzel|times/i.test(first) && !/sans/i.test(first)) { const k = e.tagName.toLowerCase() + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : '') + ' ← ' + first; out[k] = (out[k] || 0) + 1; } } for (const fr of d.querySelectorAll('iframe')) { try { fr.contentDocument && scan(fr.contentDocument); } catch (er) {} } }; scan(document); return Object.entries(out).slice(0, 25).map(([k, n]) => '  세리프 ' + k + ' ×' + n).join('\n'); });
        console.log(f || '세리프 없음');
    }
    if (errs.length) console.log('JS 에러: ' + errs.slice(0, 5).join(' | '));
    if (miss.size) console.log('가짜 데이터 없음(필요하면 fake.js 에 추가): ' + [...miss].slice(0, 8).join(', '));
    if (a.includes('--shot')) { const f = path.join(CACHE, `shot-${hash}.png`); await p.screenshot({ path: f }); console.log('스샷: ' + f); }
    await b.close(); srv.close();
});
