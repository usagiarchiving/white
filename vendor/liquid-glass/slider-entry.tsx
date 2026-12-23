// liquid-slider.js — Liquid Glass (MIT · github.com/bilalgursen/liquid-glass) 의 RangeSlider 를 React 없는 화면에서 쓰게 묶은 파일 (원본 그대로 · 이 파일은 붙이는 다리만)
//   var s = LiquidSlider.mount(el, { value, max, step, size, label, onChange(v) }) → s.set({ value: 12 }) · s.off()
import { createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { RangeSlider } from './s/controls/RangeSlider'
function mount(el: HTMLElement, props: any) {
  const root = createRoot(el)
  let p = Object.assign({ showValue: false, startIcon: 'none', endIcon: 'none' }, props)
  const draw = () => root.render(h(RangeSlider, p))
  flushSync(draw)
  return { set(n: any) { p = Object.assign({}, p, n); draw() }, off() { root.unmount() } }
}
;(window as any).LiquidSlider = { mount }
