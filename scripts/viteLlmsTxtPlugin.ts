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
  const dates: string[] = dataMod.formattedLabels
  const biomarkers = procMod.processBiomarkers(entries, dates)

  const { llmsTxt, llmsFullTxt }: LlmsOutputs = llmsMod.generateLlmsTxtPair(biomarkers, dates, {
    fullHistoryPath: '/llms-full.txt',
  })

  return { llmsTxt, llmsFullTxt }
}

/**
 * Vite plugin that serves `/llms.txt` and `/llms-full.txt` during development
 * and emits them as static files into `dist/` during production builds.
 */
export function llmsTxtPlugin(): Plugin {
  let cachedOutputs: LlmsOutputs | null = null
  let inFlight: { generation: number; promise: Promise<LlmsOutputs> } | null = null
  let generation = 0
  let rootDir = ''

  const getOutputs = async (server: ViteDevServer): Promise<LlmsOutputs> => {
    if (cachedOutputs) return cachedOutputs
    if (inFlight && inFlight.generation === generation) {
      return inFlight.promise
    }
    const currentGen = generation
    const promise = generateOutputsWithServer(server).then(
      (outputs) => {
        if (currentGen === generation) {
          cachedOutputs = outputs
          inFlight = null
        }
        return outputs
      },
      (err) => {
        if (currentGen === generation) {
          inFlight = null
        }
        throw err
      },
    )
    inFlight = { generation: currentGen, promise }
    return promise
  }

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

        const method = (req as { method?: string }).method ?? 'GET'
        if (method !== 'GET' && method !== 'HEAD') {
          res.statusCode = 405
          res.setHeader('Allow', 'GET, HEAD')
          res.end('Method Not Allowed')
          return
        }

        try {
          const outputs = await getOutputs(server)
          const body = pathname === '/llms.txt' ? outputs.llmsTxt : outputs.llmsFullTxt
          res.statusCode = 200
          res.setHeader('Content-Type', 'text/plain; charset=utf-8')
          res.setHeader('Cache-Control', 'no-cache')
          res.end(method === 'HEAD' ? undefined : body)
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
        normalized.includes('/src/utils/format.ts') ||
        normalized.includes('/src/config/correlations.ts') ||
        normalized.includes('/src/config/assayEpochs.ts') ||
        normalized.includes('/src/config/biomarkerDisplay.ts')
      ) {
        generation += 1
        cachedOutputs = null
        inFlight = null
      }
    },

    async generateBundle() {
      const tempServer = await createServer({
        root: rootDir,
        configFile: false,
        server: { middlewareMode: true, ws: false, hmr: false, watch: null },
        appType: 'custom',
        logLevel: 'warn',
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
