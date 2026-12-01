import { createMiddleware } from '@tanstack/react-start'
import { getSessionUser } from './auth.server'

export const authMiddleware = createMiddleware({ type: 'function' }).server(
  async ({ next }) => {
    const user = await getSessionUser()
    if (!user) throw new Error('You are not signed in')
    return next({ context: { user } })
  },
)

export const adminMiddleware = createMiddleware({ type: 'function' })
  .middleware([authMiddleware])
  .server(async ({ next, context }) => {
    if (context.user.role !== 'admin') throw new Error('Admins only')
    return next()
  })
