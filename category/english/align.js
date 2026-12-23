/* align.js — 긴 음원에서 줄(단어)마다 시작 · 끝 찾기 (화면 안 멈추게 따로 도는 일꾼 · study-audio.js 가 부름)
   받는 것 { d: Float32Array(소리), rate, rows: [{ en, ko }] } → { v: 찾은 결과 | null, segs: 조각들(0.01초 정수 · 나중에 손볼 때 봄) } */
// 소리 크기 그래프(20ms 칸)에서 조용한 틈 gap 초보다 길면 나눔 → 소리 조각들 [시작, 끝]
function env(d, rate) { var W = Math.round(rate * .02), n = Math.floor(d.length / W), o = new Float32Array(n); for (var i = 0; i < n; i++) { var m = 0; for (var j = i * W, e = j + W; j < e; j++) { var a = d[j] < 0 ? -d[j] : d[j]; if (a > m) m = a; } o[i] = m; } return o; }
function cut(v, gap) {
    var s = Array.from(v).sort(function (a, b) { return a - b; }), lo = s[Math.floor(s.length * .1)], hi = s[Math.floor(s.length * .95)], th = Math.min(hi * .3, Math.max(hi * .04, lo * 2.2)), out = [], on = -1, q = 0;
    for (var i = 0; i < v.length; i++) { if (v[i] > th) { if (on < 0) on = i; q = 0; } else if (on >= 0 && ++q * .02 >= gap) { if (i - q - on > 4) out.push([on * .02, (i - q + 1) * .02]); on = -1; q = 0; } }
    if (on >= 0) out.push([on * .02, v.length * .02]);
    return out;
}
// 조각들을 단어 줄에 맞춤 (순서대로) · 줄마다 1~8조각 · 길이 = 영어 글자 · 한국어 글자 · 번호로 어림 → 맞춰 보고 어림을 고쳐서 다시 (읽는 빠르기 · 번호 · 뜻까지 읽는지는 음원에서 배움)
function fit(segs, rows, kind, passes) {
    var N = rows.length, M = segs.length, K = Math.min(8, Math.ceil(M / N) + 3), i, j, m, sum = [0], INF = 1e9, w = kind.w.slice();
    if (M < N * .9 || M > N * K + 12) return null;
    var F = rows.map(function (r, n) { var s = String(n + 1), p = (r.en.match(/\s*\/\s*|,\s+/g) || []).length; return [1 + p * .5, r.en.replace(/[^a-z0-9]/gi, '').length, (r.ko || '').replace(/[^가-힣]/g, '').length, s.length]; });
    segs.forEach(function (s, x) { sum.push(sum[x] + s[1] - s[0]); });
    var gaps = segs.map(function (s, x) { return x ? s[0] - segs[x - 1][1] : 9; }), G = gaps.slice(1).sort(function (x, y) { return y - x; })[Math.min(M - 2, N - 2)] * .9, best, res = null;   // 줄 사이 = 가장 긴 틈 N 개
    for (var pass = 0; pass < passes; pass++) {
        var e = F.map(function (f) { return Math.max(.2, f[0] * w[0] + f[1] * w[1] + f[2] * w[2] + f[3] * w[3]); });
        var D = [], P = []; for (i = 0; i <= N; i++) { D.push(new Float64Array(M + 1).fill(INF)); P.push(new Int8Array(M + 1)); }
        for (j = 0; j <= Math.min(8, M); j++) D[0][j] = j * .5;
        for (i = 1; i <= N; i++) {
            var mid = i / N * M, lo = Math.max(1, Math.floor(mid - 60 - M * .06)), hi = Math.min(M, Math.ceil(mid + 60 + M * .06));   // 너무 멀리 어긋난 건 안 봄
            for (j = lo; j <= hi; j++) {
                var inG = 0;
                for (m = 1; m <= K && j - m >= 0; m++) {
                    var a = j - m; if (m > 1) inG = Math.max(inG, gaps[a + 1]);   // a = 이 줄 첫 조각
                    if (D[i - 1][a] >= INF) continue;
                    var c = Math.abs(sum[j] - sum[a] - e[i - 1]) / (.3 + e[i - 1]) + (G ? .5 * Math.max(0, inG / G - 1) + (a ? .5 * Math.max(0, 1 - gaps[a] / G) : 0) : (a && inG > gaps[a] ? .15 : 0));
                    if (D[i - 1][a] + c < D[i][j]) { D[i][j] = D[i - 1][a] + c; P[i][j] = m; }
                }
            }
        }
        var end = -1, sc = INF; for (j = Math.max(0, M - 8); j <= M; j++) if (D[N][j] + (M - j) * .5 < sc) { sc = D[N][j] + (M - j) * .5; end = j; }
        if (end < 0) return res;
        best = []; for (i = N, j = end; i > 0; i--) { best.unshift([j - P[i][j], j]); j -= P[i][j]; }
        if (!res || sc / N < res.score) res = { at: best, score: sc / N, w: w.slice() };
        // 배우기: 이 줄들 소리 길이로 어림값 다시 (최소제곱 · 처음 값에서 너무 안 멀게) · 줄 사이 틈의 갈림
        var A = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], B = [0, 0, 0, 0], use = kind.w.map(function (x) { return x > 0; });
        best.forEach(function (b, x) { var y = sum[b[1]] - sum[b[0]], r = Math.abs(y - e[x]) > e[x] ? .2 : 1; for (var p = 0; p < 4; p++) { B[p] += r * F[x][p] * y; for (var q = 0; q < 4; q++) A[p][q] += r * F[x][p] * F[x][q]; } });
        for (var p = 0; p < 4; p++) { var R = N * [.3, 2, 2, .3][p]; A[p][p] += R; B[p] += R * w[p]; if (!use[p]) { for (var q = 0; q < 4; q++) A[p][q] = A[q][p] = 0; A[p][p] = 1; B[p] = 0; } }
        w = solve(A, B).map(function (x, p) { return use[p] ? Math.max(0, x) : 0; });
        var out = best.map(function (b) { return gaps[b[0]]; }).slice(1).sort(function (x, y) { return x - y; }), inn = []; best.forEach(function (b) { for (var x = b[0] + 1; x < b[1]; x++) inn.push(gaps[x]); }); inn.sort(function (x, y) { return x - y; });
        G = inn.length > 5 ? (out[Math.floor(out.length * .15)] + inn[Math.floor(inn.length * .85)]) / 2 : out[Math.floor(out.length * .1)] * .8;
    }
    return res;
}
function solve(A, B) { var n = B.length, i, j, k; for (i = 0; i < n; i++) { for (j = i + 1; j < n; j++) { var f = A[j][i] / A[i][i]; for (k = i; k < n; k++) A[j][k] -= f * A[i][k]; B[j] -= f * B[i]; } } var x = []; for (i = n - 1; i >= 0; i--) { var s = B[i]; for (k = i + 1; k < n; k++) s -= A[i][k] * x[k]; x[i] = s / A[i][i]; } return x; }
// 읽는 방식 후보 (어림값: 기본 · 영어 글자 · 한국어 글자 · 번호 자리)
var KINDS = [{ k: '단어', w: [.25, .065, 0, 0] }, { k: '단어 두 번', w: [.5, .13, 0, 0] }, { k: '번호 + 단어', w: [.25, .065, 0, .35], num: 1 }, { k: '단어 + 뜻', w: [.3, .065, .15, 0] }, { k: '번호 + 단어 + 뜻', w: [.3, .065, .15, .35], num: 1 }];
function locate(v, rows) {
    var top = null, seen = -1;
    [.22, .32, .45, .65, .9].forEach(function (g) {
        var segs = cut(v, g); if (segs.length === seen) return; seen = segs.length;
        KINDS.forEach(function (k) { var r = fit(segs, rows, k, 2), s = r && r.score + (k.w[2] ? .02 : 0) + (k.num ? .01 : 0); if (r && (!top || s < top.s)) top = { s: s, gap: g, k: k, segs: segs, r: r }; });
    });
    if (!top) return null;
    var r = fit(top.segs, rows, { w: top.r.w }, 3) || top.r, fine = cut(v, .1);
    if (r.score > top.r.score) r = top.r;
    return { kind: top.k.k, gap: top.gap, n: top.segs.length, score: r.score, t: r.at.map(function (b, i) {
        var a = top.segs[b[0]][0], z = top.segs[b[1] - 1][1];
        if (r.w[3] > .1) { var p = fine.filter(function (s) { return s[0] >= a - .03 && s[1] <= z + .03; }), d = p.length > 1 && p[0][1] - p[0][0]; if (d && d < .3 + .3 * String(i + 1).length && d < (z - a) * .75) a = p[1][0]; }   // 번호를 읽는 음원이면 번호는 빼고
        return [+(Math.max(0, a - .08)).toFixed(2), +(z + .15).toFixed(2)];
    }) };
}
// 번호 | 단어 사이: 어림 자리(pred) ±0.35초 안에서 가장 긴 조용한 틈 (0.1초 넘는 것만 · 가까울수록) → { 단어 번호: 단어 시작 }
function split(d, rate, l) {
    var o = {}, H = Math.round(rate * .01);
    l.forEach(function (x) {
        var a = x[1], n = Math.floor((x[2] - a) / .01), v = [], i, j, top = 0, best = null, on = -1;
        for (i = 0; i < n; i++) { var m = 0, s = Math.round(a * rate) + i * H; for (j = s; j < s + H && j < d.length; j++) m = Math.max(m, Math.abs(d[j])); v.push(m); top = Math.max(top, m); }
        for (i = 0; i <= n; i++) {
            if (i < n && v[i] < top * .045) { if (on < 0) on = i; continue; }
            if (on >= 0) { var len = (i - on) * .01, c = (on + i) / 2 * .01 - x[3], sc = len - Math.abs(c) * .2; if (len >= .1 && Math.abs(c) < .35 && n * .01 - i * .01 > .2 && (!best || sc > best[0])) best = [sc, i * .01]; }
            on = -1;
        }
        if (best) o[x[0]] = +(a + best[1] - .09).toFixed(2);
    });
    return o;
}
onmessage = function (e) {
    if (e.data.spots) return postMessage(split(e.data.d, e.data.rate, e.data.spots));
    var v = env(e.data.d, e.data.rate), out = []; cut(v, .22).forEach(function (s) { out.push(Math.round(s[0] * 100), Math.round(s[1] * 100)); });
    postMessage({ v: locate(v, e.data.rows), segs: out, len: Math.round(e.data.d.length / e.data.rate) });
};
