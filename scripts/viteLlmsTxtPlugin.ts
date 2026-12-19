import { createServer, type Plugin, type ViteDevServer } from 'vite'

interface LlmsOutputs {
  llmsTxt: string
  llmsFullTxt: string
}

async function generateOutputsWithServer(server: ViteDevServer): Promise<LlmsOutputs> {
  const [dataMod, procMod, llmsMod] = await Promise.all([
    server.ssrLoadModule('/src/data/index.ts'),
    server.ssrLoadModule('/src/processors/index.ts'),
    server.ssrLoadModule('/src/processors/llmsTxt.ts'),
  ])

  const [entries] = await dataMod.loadData()
  const biomarkers = procMod.processBiomarkers(entries)
  const dates: string[] = dataMod.formattedLabels

  const llmsTxt: string = llmsMod.generateLlmsTxt(biomarkers, dates, {
    includeFullHistory: false,
    fullHistoryPath: '/llms-full.txt',
  })

  const llmsFullTxt: string = llmsMod.generateLlmsTxt(biomarkers, dates, {
    includeFullHistory: true,
  })

  return { llmsTxt, llmsFullTxt }
}

/**
 * Vite plugin that serves `/llms.txt` and `/llms-full.txt` during development
 * and emits them as static files into `dist/` during production builds.
 */
export function llmsTxtPlugin(): Plugin {
  let cachedOutputs: LlmsOutputs | null = null
  let rootDir = ''

  return {
    name: 'vite-plugin-myhealth-llms-txt',

    configResolved(config) {
      rootDir = config.root
    },

    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const rawUrl = (req as { url?: string }).url ?? ''
        const pathname = rawUrl.split('?')[0]
        if (pathname !== '/llms.txt' && pathname !== '/llms-full.txt') {
          return next()
        }

        try {
          if (!cachedOutputs) {
            cachedOutputs = await generateOutputsWithServer(server)
          }
          const body = pathname === '/llms.txt' ? cachedOutputs.llmsTxt : cachedOutputs.llmsFullTxt
          res.statusCode = 200
          res.setHeader('Content-Type', 'text/plain; charset=utf-8')
          res.setHeader('Cache-Control', 'no-cache')
          res.end(body)
        } catch (err) {
          next(err)
        }
      })
    },

    handleHotUpdate({ file }) {
      const normalized = file.replaceAll('\\', '/')
      if (
        normalized.includes('/src/data/') ||
        normalized.includes('/src/processors/') ||
        normalized.includes('/src/config/correlations.ts')
      ) {
        cachedOutputs = null
      }
    },

    async generateBundle() {
      const tempServer = await createServer({
        root: rootDir,
        configFile: false,
        server: { middlewareMode: true },
        appType: 'custom',
        logLevel: 'silent',
        optimizeDeps: { noDiscovery: true },
      })

      try {
        const { llmsTxt, llmsFullTxt } = await generateOutputsWithServer(tempServer)

        this.emitFile({
          type: 'asset',
          fileName: 'llms.txt',
          source: llmsTxt,
        })

        this.emitFile({
          type: 'asset',
          fileName: 'llms-full.txt',
          source: llmsFullTxt,
        })
      } finally {
        await tempServer.close()
      }
    },
  }
}
