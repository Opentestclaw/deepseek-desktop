/** Pure validation shared by Electron Main handlers and their unit tests. */

import {
  clientRequestSchema,
  RPC_METHODS,
  type ClientRequest,
  type ClientResponse,
} from '@deepseek-ai/dsh-host-apiproxy/api'
import { clientResponseSchema } from '@deepseek-ai/dsh-host-apiproxy/api/rpc.schema'
import {
  connectionCallParamsSchema,
  type ConnectionCallParams,
} from '@deepseek-ai/dsh-host-stdio-jsonrpc/protocol'
import { isTrustedRendererUrl } from './runtime.ts'

interface IpcSenderFacts {
  readonly sender: object
  readonly expectedSender: object
  readonly senderFrame: object | null
  readonly mainFrame: object | null
  readonly senderFrameUrl: string | undefined
  readonly rendererUrl: string
}

/** Whether an IPC event came from the expected window's top-level Renderer location. */
export function isTrustedIpcSender(facts: IpcSenderFacts): boolean {
  if (facts.sender !== facts.expectedSender
    || facts.senderFrame === null
    || facts.senderFrame !== facts.mainFrame
    || facts.senderFrameUrl === undefined) return false
  return isTrustedRendererUrl(facts.senderFrameUrl, facts.rendererUrl)
}

/** Validate one generic ApiProxy invocation and reject native-only methods. */
export function parseApiInvocation(method: unknown, value: unknown): ClientRequest {
  if (typeof method !== 'string') throw new Error('electron: ApiProxy method must be a string')
  const request = clientRequestSchema.parse(value)
  if (request.method !== method || !RPC_METHODS.includes(method as (typeof RPC_METHODS)[number])) {
    throw new Error('electron: ApiProxy method does not match the validated request')
  }
  if (method === 'host.pickDirectory' || method === 'host.openPath') {
    throw new Error('electron: native Host methods require their dedicated IPC operation')
  }
  return request
}

/** Validate one answer to an interactive ApiProxy request. */
export function parseApiResponse(value: unknown): ClientResponse {
  return clientResponseSchema.parse(value)
}

/** Validate one generic Connection call. */
export function parseConnectionCall(value: unknown): ConnectionCallParams {
  return connectionCallParamsSchema.parse(value)
}

/** Validate a request delivered through one native-only ApiProxy channel. */
export function parseNativeRequest(value: unknown, method: 'host.pickDirectory' | 'host.openPath'): ClientRequest {
  const request = clientRequestSchema.parse(value)
  if (request.method !== method) throw new Error(`electron: native operation expected ${method}`)
  return request
}

/** Accept only string cancellation tokens from the one-way IPC channel. */
export function parseCancelToken(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined
}
