try {
  process.loadEnvFile(new URL('../.env', import.meta.url))
} catch {
  // no .env file: use real environment variables
}

const e = process.env

export const cfg = {
  port: Number(e.PORT) || 4000,
  mongo: e.MONGODB_URI || 'mongodb://127.0.0.1:27017/statesync',
  secret: e.JWT_SECRET || '',
  expires: e.JWT_EXPIRES || '30d',
}

export function checkConfig() {
  if (cfg.secret.length < 16) throw new Error('JWT_SECRET is missing or too short. Set it in server/.env (16+ characters).')
}
