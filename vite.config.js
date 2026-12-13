import { Buffer } from 'node:buffer'
import process from 'node:process'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import parseHandler from './api/parse.js'
import splitHandler from './api/split.js'
import oneSignalScheduleHandler from './api/onesignal-schedule.js'
import oneSignalCancelHandler from './api/onesignal-cancel.js'

function localApiPlugin() {
  const handlers = {
    '/api/parse': parseHandler,
    '/api/split': splitHandler,
    '/api/onesignal-schedule': oneSignalScheduleHandler,
    '/api/onesignal-cancel': oneSignalCancelHandler,
  }

  return {
    name: 'local-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const path = new URL(req.url || '/', 'http://localhost').pathname
        const handler = handlers[path]
        if (!handler) return next()

        try {
          if (req.method === 'POST') {
            const chunks = []
            for await (const chunk of req) chunks.push(chunk)
            const body = Buffer.concat(chunks).toString('utf8')
            req.body = body ? JSON.parse(body) : {}
          }

          await handler(req, {
            status(code) {
              res.statusCode = code
              return this
            },
            json(payload) {
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify(payload))
              return this
            },
          })
        } catch (error) {
          console.error('Local API request failed:', error)
          if (!res.headersSent) {
            res.statusCode = 500
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ error: 'Internal server error' }))
          }
        }
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  if (env.GROQ_API_KEY) process.env.GROQ_API_KEY = env.GROQ_API_KEY
  const oneSignalAppId =
    env.VITE_ONESIGNAL_APP_ID ||
    env.VITE_ONE_SIGNAL_APP_ID ||
    env.ONESIGNAL_APP_ID ||
    env.ONE_SIGNAL_APP_ID
  const oneSignalRestApiKey = env.ONESIGNAL_REST_API_KEY || env.ONE_SIGNAL_REST_API_KEY
  if (oneSignalAppId) {
    process.env.ONESIGNAL_APP_ID = oneSignalAppId
  }
  if (oneSignalRestApiKey) {
    process.env.ONESIGNAL_REST_API_KEY = oneSignalRestApiKey
  }

  return {
    plugins: [react(), localApiPlugin()],
    define: {
      'import.meta.env.VITE_ONESIGNAL_APP_ID': JSON.stringify(oneSignalAppId || ''),
      'import.meta.env.VITE_ONE_SIGNAL_APP_ID': JSON.stringify(oneSignalAppId || ''),
    },
  }
})
