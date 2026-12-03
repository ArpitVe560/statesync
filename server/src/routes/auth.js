import bcrypt from 'bcryptjs'
import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import { requireAuth, sign } from '../auth.js'
import { fail } from '../errors.js'
import { User } from '../models.js'
import { loginBody, parse, profileBody, registerBody } from '../validate.js'

const r = Router()
const limit = rateLimit({
  windowMs: 15 * 60_000,
  limit: 100,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many attempts. Try again in a few minutes.' },
})

const out = (u) => ({ id: String(u._id), name: u.name, email: u.email })

r.post('/register', limit, async (req, res) => {
  const { name, email, password } = parse(registerBody, req.body)
  if (await User.findOne({ email })) throw fail(409, 'An account with this email already exists')
  const u = await User.create({ name, email, passwordHash: await bcrypt.hash(password, 10) })
  res.status(201).json({ token: sign(u), user: out(u) })
})

r.post('/login', limit, async (req, res) => {
  const { email, password } = parse(loginBody, req.body)
  const u = await User.findOne({ email }).select('+passwordHash')
  // a stored account with no usable hash must fail like a wrong password, not crash bcrypt (500)
  if (!u || typeof u.passwordHash !== 'string' || !(await bcrypt.compare(password, u.passwordHash))) {
    throw fail(401, 'Email or password is incorrect')
  }
  res.json({ token: sign(u), user: out(u) })
})

r.get('/me', requireAuth, async (req, res) => {
  const u = await User.findById(req.uid)
  if (!u) throw fail(401, 'This account no longer exists')
  res.json({ user: out(u) })
})

r.patch('/me', requireAuth, async (req, res) => {
  const { name } = parse(profileBody, req.body)
  const u = await User.findByIdAndUpdate(req.uid, { $set: { name } }, { returnDocument: 'after', runValidators: true })
  if (!u) throw fail(401, 'This account no longer exists')
  res.json({ user: out(u) })
})

export default r