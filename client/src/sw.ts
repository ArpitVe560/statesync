/// <reference lib="webworker" />
import { clientsClaim } from 'workbox-core'
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'
import { flush } from './sync/core'

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: any }

self.skipWaiting()
clientsClaim()

// the whole app shell is cached, so it opens with no network at all
precacheAndRoute(self.__WB_MANIFEST)
cleanupOutdatedCaches()
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html'), { denylist: [/^\/api/, /^\/socket\.io/] }))

// Background Sync (Chromium): upload queued changes when the connection returns
self.addEventListener('sync', (e: any) => {
  if (e.tag !== 'statesync-flush') return
  e.waitUntil(
    flush().then((results) => {
      if (results.includes('offline') || results.includes('retry')) throw new Error('not synced yet')
    }),
  )
})
