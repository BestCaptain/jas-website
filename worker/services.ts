import { createRemoteJWKSet, jwtVerify } from 'jose'
import { z } from 'zod'
import { liveCatalog, sample } from './catalog'
import type { Env, Services } from './env'
let keySet: ReturnType<typeof createRemoteJWKSet> | undefined,
  issuerForKeys = ''
function staff(env: Env): Services['authorize'] {
  return async (req) => {
    const {
      ACCESS_ISSUER: issuer,
      ACCESS_AUD: audience,
      STAFF_EMAILS: users,
      PUBLIC_ORIGIN: origin,
    } = env
    const assertion = req.headers.get('Cf-Access-Jwt-Assertion')
    if (
      !issuer ||
      !audience ||
      !users ||
      !assertion ||
      new URL(req.url).origin !== origin ||
      !/^https:\/\/[a-z\d-]+\.cloudflareaccess\.com$/.test(issuer)
    )
      return null
    try {
      if (!keySet || issuerForKeys !== issuer) {
        keySet = createRemoteJWKSet(new URL(issuer + '/cdn-cgi/access/certs'))
        issuerForKeys = issuer
      }
      const { payload } = await jwtVerify(assertion, keySet, {
        issuer,
        audience,
        algorithms: ['RS256'],
        requiredClaims: ['exp', 'sub', 'email'],
      })
      if (
        typeof payload.email === 'string' &&
        users
          .toLowerCase()
          .split(',')
          .map((s) => s.trim())
          .includes(payload.email.toLowerCase())
      )
        return payload.sub || null
    } catch {
      /* Deny access without logging assertions. */
    }
    return null
  }
}
export function services(env: Env): Services {
  const authorize = staff(env)
  const send: Services['send'] = async (item) => {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      signal: AbortSignal.timeout(12000),
      headers: {
        Authorization: 'Bearer ' + env.MAIL_TOKEN,
        'Content-Type': 'application/json',
        'Idempotency-Key': item.reference,
      },
      body: JSON.stringify({
        from: env.MAIL_FROM,
        to: env.ALERT_TO,
        subject: 'JAS request ' + item.reference,
        text: [
          item.reference,
          item.product_name,
          item.color_name,
          item.garment_size,
          env.PUBLIC_ORIGIN + '/staff/' + item.id,
        ].join('\n'),
      }),
    })
    if (!response.ok) throw Error('delivery_failed')
  }
  if (env.ORDER_MODE !== 'live') {
    // Orders by email need the public address, the owner's inbox and a way to send.
    const support = z.email().safeParse(env.SUPPORT_EMAIL),
      ready = support.success && !!env.MAILER && z.email().safeParse(env.ORDER_INBOX).success
    return {
      store: ready ? { ...sample, support: support.data } : sample,
      authorize,
      send: async () => {
        throw Error('disabled')
      },
    }
  }
  if (
    !env.DB ||
    !env.PUBLIC_ORIGIN ||
    !env.PUBLIC_ORIGIN.startsWith('https://') ||
    new URL(env.PUBLIC_ORIGIN).origin !== env.PUBLIC_ORIGIN ||
    env.LAUNCH_APPROVED !== 'yes' ||
    !env.ACCESS_AUD ||
    !env.ACCESS_ISSUER ||
    !/^https:\/\/[a-z\d-]+\.cloudflareaccess\.com$/.test(env.ACCESS_ISSUER) ||
    !env.STAFF_EMAILS?.split(',').every((a) => z.email().safeParse(a.trim()).success) ||
    !env.MAIL_TOKEN ||
    !z.email().safeParse(env.ALERT_TO).success ||
    !z.email().safeParse(env.MAIL_FROM).success
  )
    throw Error('unconfigured')
  return {
    store: liveCatalog(
      env.LIVE_CATALOG || '',
      env.DESTINATIONS || '',
      env.SUPPORT_EMAIL || '',
      env.PAYMENTS || '',
    ),
    authorize,
    send,
  }
}
