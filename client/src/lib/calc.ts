/** Evaluates + - * / % and brackets. A tiny parser, so user text is never run as code. */
export function calc(src: string): number | null {
  const t = src.replace(/\s|,/g, '').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-')
  if (!t || t.length > 200) return null
  let i = 0
  const bad = () => {
    throw new Error('bad expression')
  }
  const unit = (): number => {
    if (t[i] === '-') return i++, -unit()
    if (t[i] === '+') return i++, unit()
    let v: number
    if (t[i] === '(') {
      i++
      v = sum()
      if (t[i++] !== ')') bad()
    } else {
      const m = /^(\d+(\.\d*)?|\.\d+)/.exec(t.slice(i))
      if (!m) bad()
      i += m![0].length
      v = Number(m![0])
    }
    while (t[i] === '%') (i++, (v /= 100))
    return v
  }
  const product = (): number => {
    let v = unit()
    while (t[i] === '*' || t[i] === '/') v = t[i++] === '*' ? v * unit() : v / unit()
    return v
  }
  const sum = (): number => {
    let v = product()
    while (t[i] === '+' || t[i] === '-') v = t[i++] === '+' ? v + product() : v - product()
    return v
  }
  try {
    const v = sum()
    return i === t.length && Number.isFinite(v) ? Number(v.toPrecision(12)) : null
  } catch {
    return null
  }
}
