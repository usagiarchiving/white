/* learn-book.js — 학습 화면 재료: 포켓북(EnBook) → 단원 · 레슨 (window.EnLearnBook · book-ui.js 가 부름)
   학습 화면 자체(문제 · 회독 · 진도 저장 · 설정)는 공통 엔진 learn.js · learn.css 에서 (메인 책도 여기에 units 하나 더 만들면 됨) */
(function () {
    if (window.EnLearnBook) return;
    var HAN = window.EnLearn.HAN;
    function units(B) {
        return B.pocket.map(function (s) {
            var U = { part: s.part, title: s.title, sub: s.sub, kind: s.kind, mp3: s.mp3, items: [], groups: [] };
            s.groups.forEach(function (g) {
                var l = [], ask = null, last = null;
                g.rows.forEach(function (r) {
                    if (r.head) { ask = { en: r.en[0] || '', ko: r.ko }; return; }
                    if (r.ex) { if (last && !last.say) { last.say = r.en.join(' '); last.sayAu = 'tts:' + last.say; } return; }   // 템플릿 예문 = 말하기 연습 문장
                    if (!r.key || !r.en[0]) return;
                    var tpl = s.kind === 'tpl', en = tpl ? r.en[0] : r.en.join(s.kind === 'words' ? ' / ' : ' '), x = last = { key: r.key, n: r.n, word: s.kind === 'words', en: en, more: tpl ? r.en.slice(1) : [], ko: r.full || r.ko, tip: r.full ? r.ko : '', au: r.au || 'tts:' + en, ask: ask, tag: r.tag || '' };
                    if (!HAN.test(en) && !/ \/ /.test(en)) { x.say = en; x.sayAu = x.au; }
                    l.push(x);
                });
                if (!l.length) return; U.items = U.items.concat(l);
                U.groups.push({ name: g.name, lessons: window.EnLearn.chunk(l, s.kind === 'words' ? 6 : s.kind === 'pat' ? 5 : 4).map(function (it) { return { id: 'l:' + it[0].key, items: it, unit: U }; }) });
            });
            U.items.forEach(function (x) { x.u = U; }); return U;
        }).filter(function (U) { return U.items.length; });
    }
    window.EnLearn.test.units = units;
    window.EnLearn.rows.push({ b: '단어 소리', small: '사전에 없으면 기기 음성', opts: [['dict', '사전 발음'], ['book', '책 음원']], get: function () { return window.EnAudio.words(); }, set: function (v) { window.EnAudio.words(v); } });
    window.EnLearnBook = function (host, B) { window.EnLearn(host, units(B), { key: 'en_part', unit: 'PART' }); };
})();
