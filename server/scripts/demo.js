// Runs the whole app without installing MongoDB: downloads a local copy on first run
// and keeps its data in .demo-data/, so it survives restarts.
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MongoMemoryServer } from 'mongodb-memory-server-core'

const dir = fileURLToPath(new URL('../../.demo-data', import.meta.url))
const dbPath = join(dir, 'db')
const key = join(dir, 'secret')
mkdirSync(dbPath, { recursive: true })
if (!existsSync(key)) writeFileSync(key, randomBytes(32).toString('hex'))

console.log('Starting a local MongoDB (the first run downloads it, which takes a few minutes)...')
const mongo = await MongoMemoryServer.create({ instance: { dbPath, storageEngine: 'wiredTiger' } })

process.env.MONGODB_URI = mongo.getUri('statesync')
process.env.JWT_SECRET = readFileSync(key, 'utf8')
await import('../src/index.js')

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.once(sig, async () => {
    await mongo.stop({ doCleanup: false })
    process.exit(0)
  })
}
