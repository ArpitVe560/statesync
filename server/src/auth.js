import jwt from 'jsonwebtoken'
import { cfg } from './config.js'
import { fail } from './errors.js'

export const sign = (u) => jwt.sign({ sub: String(u._id) }, cfg.secret, { expiresIn: cfg.expires })

export const verify = (t) => jwt.verify(t, cfg.secret, { algorithms: ['HS256'] }).sub

export function requireAuth(req, res, next) {
  try {
    req.uid = verify(req.headers.authorization?.replace(/^Bearer /, ''))
  } catch {
    return next(fail(401, 'Your session has expired. Sign in again.'))
  }
  next()
}
