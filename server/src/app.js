import { existsSync } from 'node:fs'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import express from 'express'
import helmet from 'helmet'
import { fail, onError } from './errors.js'
import auth from './routes/auth.js'
import sessions from './routes/sessions.js'
import workspaces from './routes/workspaces.js'
import { attachSocket } from './socket.js'

const dist = fileURLToPath(new URL('../../client/dist', import.meta.url))

export function createApp() {
  const app = express()
  app.use(
    helmet({
      // upgrade-insecure-requests and HSTS would break plain-http testing from a tablet on the same Wi-Fi
      contentSecurityPolicy: { directives: { upgradeInsecureRequests: null } },
      strictTransportSecurity: false,
    }),
  )
  app.use(express.json({ limit: '1mb' }))

  app.get('/api/health', (req, res) => res.json({ ok: true }))
  app.use('/api/auth', auth)
  app.use('/api/workspaces', workspaces)
  app.use('/api/sessions', sessions)
  app.use('/api', (req, res, next) => next(fail(404, 'No such API route')))

  // production: serve the built client from the same origin
  if (existsSync(dist)) {
    app.use(
      express.static(dist, {
        setHeaders: (res, p) => {
          if (/(sw\.js|index\.html)$/.test(p)) res.setHeader('Cache-Control', 'no-cache')
        },
      }),
    )
    app.get('/{*path}', (req, res) => res.sendFile('index.html', { root: dist }))
  }

  app.use(onError)

  const server = createServer(app)
  app.set('io', attachSocket(server))
  return server
}
