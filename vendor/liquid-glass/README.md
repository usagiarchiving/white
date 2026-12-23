# Liquid Glass (MIT · github.com/bilalgursen/liquid-glass @ fa1180b)

원본 엔진 `src/components/liquid-glass/` 의 glass-layer.tsx · engine.ts · dom-snapshot.ts 를 고치지 않고
React 19 와 같이 한 파일로 묶음 (React 없는 토끼굴 화면에서 쓰려고). 다리 = entry.tsx (window.LiquidGlass).

쓰기: `<script src="vendor/liquid-glass/liquid-glass.js?v=1"></script>` → `<div data-lg="card">` · `data-lg="button"` · `data-lg="pill"` → `LiquidGlass.scan(root)`
WebGL2 없으면 그대로 (CSS 모양 유지). 다시 묶기:
  원본 3파일 + entry.tsx 를 src/ 에 → npm i react@19 react-dom@19 esbuild →
  npx esbuild src/entry.tsx --bundle --minify --format=iife --target=es2020,safari15 --define:process.env.NODE_ENV='"production"' --jsx=automatic --outfile=liquid-glass.js

`liquid-slider.js` = 같은 저장소(@ 581f1af)의 `controls/RangeSlider` 원본을 React 와 같이 묶은 것 (다리 = slider-entry.tsx · window.LiquidSlider) — 소리 재생 줄을 처음 틀 때만 불러옴 (category/english/study-audio.js).
다시 묶기: 원본 `src/components/liquid-glass` 폴더를 s/ 로 + slider-entry.tsx → npm i react@19 react-dom@19 esbuild @ui-sdk/core@0.1.0-beta.13 @ui-sdk/react@0.1.0-beta.13 → 위와 같은 esbuild 명령 (--outfile=liquid-slider.js)
