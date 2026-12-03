import mongoose from 'mongoose'
import { createApp } from './app.js'
import { cfg, checkConfig } from './config.js'

try {
  checkConfig()
  await mongoose.connect(cfg.mongo, { serverSelectionTimeoutMS: 8000 })
} catch (e) {
  console.error(`Could not start StateSync: ${e.message}`)
  process.exit(1)
}

createApp().listen(cfg.port, () => console.log(`StateSync is running on http://localhost:${cfg.port}`))
