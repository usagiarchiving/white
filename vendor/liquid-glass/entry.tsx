// liquid-glass.js — Liquid Glass (MIT · github.com/bilalgursen/liquid-glass) 를 토끼굴 화면(React 없음)에서 쓰게 묶은 파일
// 엔진(engine.ts · dom-snapshot.ts · glass-layer.tsx)은 원본 그대로 · 이 파일은 붙이는 다리만
//   <div data-lg="card">…</div>   카드 (가만히 · 뒤를 흐리고 휘게)
//   <button data-lg="button">…</button>   버튼 (누르면 출렁 · 끌면 따라옴)
//   <span data-lg="pill">…</span>   탭 · 알약 (버튼과 같고 끌어도 제자리)
//   LiquidGlass.scan(root) · mount(el, preset, props) · unmount(el) · sweep(root) = 화면 바꾸기 전 정리
import { createElement as h, Fragment } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { GlassLayer, type GlassOptics } from './glass-layer'

const CARD_OPTICS: GlassOptics = {
  bendMode: 'radial', borderColor: '#000000', borderAlpha: 0, borderWidth: 0.95, outlineColor: '#000000', outlineAlpha: 0, outlineWidth: 0.1,
  frostMix: 1, frostEdge: 1, saturation: 1.5, refraction: 1, bendDepth: 0.7, bendCurve: 12, dispersion: 0, magnify: 0, light: 0, cursorLight: false, shadow: 0,
  dark: { tintColor: '#282828', tint: 0.62, borderColor: '#ffffff', borderAlpha: 0.45, outlineColor: '#000000', outlineAlpha: 0.17 },
} as GlassOptics
const SHADOW = '0 16.5px 36px rgba(0, 0, 0, 0.08), 0 26.4px 55.9px rgba(0, 0, 0, 0.08)'
const PRESET: Record<string, any> = {
  card: { tint: 0.85, blur: 3, swell: false, pull: false, optics: CARD_OPTICS },
  button: {},
  pill: { pull: false },
}
const roots = new Map<HTMLElement, { root: Root; box: HTMLElement }>()

function mount(el: HTMLElement, preset?: string, props?: any) {
  if (!el || roots.has(el)) return
  const name = preset || el.dataset.lg || 'button'
  const p = Object.assign({}, PRESET[name] || {}, props || {})
  el.setAttribute('data-glass-host', '')
  const box = document.createElement('span')
  box.setAttribute('data-lg-box', '')
  box.style.display = 'contents'
  el.insertBefore(box, el.firstChild)
  const root = createRoot(box)
  root.render(h(Fragment, null, h(GlassLayer, p), name === 'card' ? h('span', { 'aria-hidden': true, style: { position: 'absolute', inset: 0, borderRadius: 'inherit', zIndex: -2, pointerEvents: 'none', boxShadow: SHADOW } }) : null))
  roots.set(el, { root, box })
}
function unmount(el: HTMLElement) {
  const r = roots.get(el); if (!r) return
  r.root.unmount(); r.box.remove(); roots.delete(el)
  el.removeAttribute('data-glass-host'); el.removeAttribute('data-glass-ready')
}
// 화면을 바꾸기 전에: root 안 · 이미 떨어져 나간 유리는 다 내림 (그리기 고리 · WebGL 정리)
function sweep(root?: Node) {
  Array.from(roots.keys()).forEach(el => { if (!el.isConnected || (root && root.contains(el))) unmount(el) })
}
function scan(root: ParentNode = document) {
  root.querySelectorAll<HTMLElement>('[data-lg]').forEach(el => mount(el))
}
const ok = (() => { try { return !!document.createElement('canvas').getContext('webgl2') } catch (e) { return false } })()
;(window as any).LiquidGlass = { mount, unmount, scan, sweep, ok }
