import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'

/**
 * Dev-прокси на backend-сервисы.
 *
 * Браузер → /api/* (origin Vite) → proxy → backend в LAN/localhost
 *
 * .env.local пример:
 *   VITE_API_HOST=192.168.1.50
 *   VITE_FILES_URL=http://192.168.1.50:8086
 *   VITE_HMR_HOST=0
 */
function proxyEntry(target, rewriteFrom, { ws = false } = {}) {
  return {
    target,
    changeOrigin: true,
    secure: false,
    ws,
    timeout: 60_000,
    proxyTimeout: 60_000,
    // Не переписываем Domain у Set-Cookie с backend — браузер ходит только на origin Vite.
    cookieDomainRewrite: '',
    // Явно тащим Cookie на backend (auth access_token).
    headers: {},
    rewrite: rewriteFrom
      ? (path) => path.replace(rewriteFrom, '')
      : undefined,
    configure: (proxy, options) => {
      proxy.on('error', (err, req, res) => {
        console.error(
          `[vite proxy error] ${req?.method || '?'} ${req?.url || '?'} → ${options.target}:`,
          err?.code || err?.message || err
        )
        // Если headers ещё не ушли — отдадим JSON вместо обрыва (меньше «NetworkError» в Firefox)
        if (res && !res.headersSent && typeof res.writeHead === 'function') {
          res.writeHead(502, { 'Content-Type': 'application/json' })
          res.end(
            JSON.stringify({
              error: `proxy_error: cannot reach ${options.target}`,
              code: err?.code || 'EPROXY',
              path: req?.url || null
            })
          )
        }
      })
      proxy.on('proxyReq', (proxyReq, req) => {
        // cookie с браузера → backend (логин / access_token)
        if (req.headers.cookie) {
          proxyReq.setHeader('cookie', req.headers.cookie)
        }
        if (process.env.VITE_PROXY_DEBUG === '1') {
          const hasCookie = Boolean(req.headers.cookie)
          console.log(
            `[vite proxy] ${req.method} ${req.url} → ${options.target}${proxyReq.path} cookie=${hasCookie}`
          )
        }
      })
    }
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const host = (env.VITE_API_HOST || '127.0.0.1').replace(/\/$/, '')

  const userUrl = env.VITE_USER_URL || `http://${host}:8081`
  const messagesUrl = env.VITE_MESSAGES_URL || `http://${host}:8083`
  const filesUrl = env.VITE_FILES_URL || `http://${host}:8086`
  const stickersUrl = env.VITE_STICKERS_URL || `http://${host}:8087`
  const messagesWsUrl = env.VITE_MESSAGES_WS_URL || `http://${host}:8085`

  console.log('[vite] proxy targets:', {
    user: userUrl,
    messages: messagesUrl,
    files: filesUrl,
    stickers: stickersUrl,
    messagesWs: messagesWsUrl
  })

  // По умолчанию HMR сам берёт host страницы (нужно для доступа по LAN IP).
  // Явно: VITE_HMR_HOST=192.168.0.110  или  VITE_HMR_HOST=localhost
  const hmrHost = env.VITE_HMR_HOST
  let hmr = true
  if (hmrHost && hmrHost !== '0' && hmrHost !== 'false' && hmrHost !== 'auto') {
    hmr = { protocol: 'ws', host: hmrHost }
  }

  return {
    plugins: [vue()],
    server: {
      host: true,
      allowedHosts: true,
      hmr,
      proxy: {
        '/api/user': proxyEntry(userUrl, /^\/api\/user/),
        '/api/messages': proxyEntry(messagesUrl, /^\/api\/messages/),
        '/api/files': proxyEntry(filesUrl, /^\/api\/files/),
        '/api/stickers': proxyEntry(stickersUrl, /^\/api\/stickers/),
        '/messages-ws': proxyEntry(messagesWsUrl, /^\/messages-ws/, { ws: true })
      }
    }
  }
})
