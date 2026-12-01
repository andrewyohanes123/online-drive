import { createCsrfMiddleware, createStart } from '@tanstack/react-start'

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

// Rejects cross-site server-fn calls and cross-site state-changing requests (e.g. upload PUT).
const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) =>
    ctx.handlerType === 'serverFn' || !SAFE_METHODS.has(ctx.request.method),
})

export const startInstance = createStart(() => ({
  requestMiddleware: [csrfMiddleware],
}))
