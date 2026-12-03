export function fail(status, message) {
  return Object.assign(new Error(message), { status })
}

// Express 5 forwards rejected promises here, so routes need no try/catch
export function onError(err, req, res, next) {
  if (res.headersSent) return next(err)
  const s = err.code === 11000 ? 409 : err.status || (err.name === 'ValidationError' ? 400 : 500)
  if (s >= 500) console.error(err)
  else if (err.code === 11000) console.warn('Duplicate key on index:', err.keyPattern, 'value:', err.keyValue)
  const msg = err.code === 11000 ? 'That already exists' : s >= 500 ? 'Something went wrong on the server' : err.message
  res.status(s).json({ error: msg })
}