export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public body?: any,
  ) {
    super(message)
  }
}

/** The server could not be reached at all. Changes stay queued. */
export class NetError extends Error {
  constructor() {
    super('Cannot reach the server')
  }
}

export async function call<T = any>(method: string, path: string, token?: string | null, body?: unknown): Promise<T> {
  let r: Response
  try {
    r = await fetch(`/api${path}`, {
      method,
      headers: {
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    })
  } catch {
    throw new NetError()
  }
  const j = await r.json().catch(() => null)
  // a gateway or dev proxy answering for a dead server is still "unreachable"
  if ([502, 503, 504].includes(r.status) || (j === null && (r.ok || r.status >= 500))) throw new NetError()
  if (!r.ok) throw new ApiError(r.status, j?.error ?? `Request failed (${r.status})`, j)
  return j as T
}
