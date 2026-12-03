import { Server } from 'socket.io'
import { verify } from './auth.js'
import { presenceBody } from './validate.js'

export const room = (uid) => `user:${uid}`

// Each user has a private room. Workspace changes are broadcast by the HTTP routes;
// the socket itself only carries presence (which devices are connected and what they look at).
export function attachSocket(server) {
  const io = new Server(server, { maxHttpBufferSize: 1e5 })

  io.use((s, next) => {
    try {
      s.data.uid = verify(s.handshake.auth?.token)
      next()
    } catch {
      next(new Error('unauthorized'))
    }
  })

  async function broadcast(uid) {
    const all = await io.in(room(uid)).fetchSockets()
    io.to(room(uid)).emit('presence', all.map((s) => s.data.device).filter(Boolean))
  }

  io.on('connection', (s) => {
    const { uid } = s.data
    s.join(room(uid))
    s.on('presence', (d) => {
      const r = presenceBody.safeParse(d)
      if (!r.success) return
      s.data.device = r.data
      broadcast(uid)
    })
    s.on('disconnect', () => broadcast(uid))
  })

  return io
}
