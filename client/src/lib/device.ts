import type { Device, DeviceKind } from './types'
import { newId } from './util'

const KEY = 'statesync.device'

function guess(): Pick<Device, 'name' | 'kind'> {
  const ua = navigator.userAgent
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : 'Safari'
  const ipad = /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
  const os = ipad ? 'iPad' : /iPhone/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'Mac' : 'Linux'
  const kind: DeviceKind = ipad || (/Android/.test(ua) && !/Mobi/.test(ua)) ? 'tablet' : /Mobi|iPhone/.test(ua) ? 'phone' : 'desktop'
  return { name: `${browser} on ${os}`, kind }
}

/** One identity per browser profile. */
export function getDevice(): Device {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (d?.id) return d
  } catch {
    // unreadable: make a new identity
  }
  const d = { id: newId(), ...guess() }
  localStorage.setItem(KEY, JSON.stringify(d))
  return d
}

export const saveDevice = (d: Device) => localStorage.setItem(KEY, JSON.stringify(d))
