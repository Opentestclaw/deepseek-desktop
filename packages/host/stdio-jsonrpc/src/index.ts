/** Local desktop carrier for ApiProxy and Connection RPC over stdio JSON-RPC. */

import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type {} from '@deepseek-ai/dsh-cmdline'
import { HostConnectionService } from '@deepseek-ai/dsh-client-connection'
import { StdioJsonRpcServer } from './server.ts'

export * from './protocol.ts'

/** Stable Cordis plugin name. */
export const name = 'host-stdio-jsonrpc'

/** Host services required before the carrier starts reading stdin. */
export const inject = ['apiProxy']

/** Default maximum size of one NDJSON frame. */
export const DEFAULT_MAX_FRAME_BYTES = 160 * 1024 * 1024
/** Default maximum serialized output waiting on stdout backpressure. */
export const DEFAULT_MAX_QUEUED_BYTES = 192 * 1024 * 1024

/** Stdio carrier configuration. */
export interface Config {
  /** Maximum UTF-8 bytes in one inbound NDJSON frame. */
  maxFrameBytes?: number
  /** Maximum serialized bytes waiting for stdout to drain. */
  maxQueuedBytes?: number
}

/** Runtime configuration schema. */
export const Config: z<Config> = z.object({
  maxFrameBytes: z.natural().min(1).default(DEFAULT_MAX_FRAME_BYTES),
  maxQueuedBytes: z.natural().min(1).default(DEFAULT_MAX_QUEUED_BYTES),
})

/** Install the local Connection service and begin stdio framing. */
export function apply(ctx: Context, config?: Config): void {
  const connection = new HostConnectionService(ctx, [])
  const server = new StdioJsonRpcServer(
    ctx,
    ctx.apiProxy,
    connection,
    process.stdin,
    process.stdout,
    {
      maxFrameBytes: config?.maxFrameBytes ?? DEFAULT_MAX_FRAME_BYTES,
      maxQueuedBytes: config?.maxQueuedBytes ?? DEFAULT_MAX_QUEUED_BYTES,
      serverVersion: '0.1.0-rc.5',
      writeDiagnostic: (line) => { process.stderr.write(line) },
    },
  )
  ctx.effect(() => {
    let disposed = false
    const start = (): void => { if (!disposed) server.start() }
    const settled = ctx.get('loader')?.await()
    if (settled === undefined) start()
    else void settled.then(start, () => {})
    return async () => {
      disposed = true
      await server.close()
    }
  }, 'host-stdio-jsonrpc: process streams')
}
