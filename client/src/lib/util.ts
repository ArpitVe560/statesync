// getRandomValues also works on plain http, e.g. a tablet opening the laptop's LAN address
export const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (x) => x.toString(16).padStart(2, '0')).join('')

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

export const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

export const stamp = (t: number) =>
  new Date(t).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })

export function ago(t: number) {
  const s = Math.round((t - Date.now()) / 1000)
  if (s > -45) return 'just now'
  if (s > -3600) return rtf.format(Math.round(s / 60), 'minute')
  if (s > -86400) return rtf.format(Math.round(s / 3600), 'hour')
  return rtf.format(Math.round(s / 86400), 'day')
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
