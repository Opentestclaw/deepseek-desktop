/** Browser-safe JSON-RPC vocabulary shared by the desktop process pair. */

import { z } from 'zod'
import { clientRequestSchema, serverRequestSchema, type ClientRequest, type ServerRequest } from '@deepseek-ai/dsh-host-apiproxy/api'

/** First independently negotiated desktop transport revision. */
export const DESKTOP_PROTOCOL_VERSION = 1

/** JSON-RPC id accepted by the NDJSON carrier. */
export type JsonRpcId = string | number

/** Client identity and supported revision range. */
export interface InitializeParams {
  readonly clientInfo: { readonly name: string; readonly version: string }
  readonly protocol: { readonly min: number; readonly max: number }
}

/** Negotiated desktop transport capabilities. */
export interface InitializeResult {
  readonly serverInfo: { readonly name: string; readonly version: string }
  readonly protocolVersion: number
  readonly capabilities: {
    readonly apiMethods: readonly string[]
    readonly eventStreams: readonly ['mux', 'host']
    readonly genericRpc: true
  }
}

/** Generic Connection request carried beside direct ApiProxy methods. */
export interface ConnectionCallParams {
  readonly channel: string
  readonly endpoint: string
  readonly request: ClientRequest
}

/** Client-to-server request frame. */
export interface JsonRpcRequest {
  readonly jsonrpc: '2.0'
  readonly id: JsonRpcId
  readonly method: string
  readonly params?: unknown
}

/** Client-to-server notification frame. */
export interface JsonRpcNotification {
  readonly jsonrpc: '2.0'
  readonly method: string
  readonly params?: unknown
}

/** JSON-RPC transport error. */
export interface JsonRpcError {
  readonly code: number
  readonly message: string
  readonly data?: unknown
}

/** Server response frame. */
export type JsonRpcResponse =
  | { readonly jsonrpc: '2.0'; readonly id: JsonRpcId; readonly result: unknown }
  | { readonly jsonrpc: '2.0'; readonly id: JsonRpcId | null; readonly error: JsonRpcError }

/** Server notification carrying one existing ApiProxy event envelope. */
export interface DesktopEventNotification extends JsonRpcNotification {
  readonly method: 'events.mux' | 'events.host'
  readonly params: ServerRequest
}

/** Runtime JSON-RPC id validator. */
export const jsonRpcIdSchema = z.union([z.string(), z.number().int()])

/** Runtime request-frame validator. */
export const jsonRpcRequestSchema = z.object({
  jsonrpc: z.literal('2.0'),
  id: jsonRpcIdSchema,
  method: z.string(),
  params: z.unknown().optional(),
})

/** Runtime notification-frame validator. */
export const jsonRpcNotificationSchema = z.object({
  jsonrpc: z.literal('2.0'),
  method: z.string(),
  params: z.unknown().optional(),
})

/** Runtime response-frame validator used by Electron Main. */
export const jsonRpcResponseSchema = z.union([
  z.object({ jsonrpc: z.literal('2.0'), id: jsonRpcIdSchema, result: z.unknown() }),
  z.object({
    jsonrpc: z.literal('2.0'),
    id: jsonRpcIdSchema.nullable(),
    error: z.object({ code: z.number().int(), message: z.string(), data: z.unknown().optional() }),
  }),
])

/** Runtime initialize-parameter validator. */
export const initializeParamsSchema = z.object({
  clientInfo: z.object({ name: z.string().min(1), version: z.string().min(1) }),
  protocol: z.object({ min: z.number().int().nonnegative(), max: z.number().int().nonnegative() }),
})

/** Runtime initialize-result validator used by Electron Main. */
export const initializeResultSchema = z.object({
  serverInfo: z.object({ name: z.string().min(1), version: z.string().min(1) }),
  protocolVersion: z.number().int().nonnegative(),
  capabilities: z.object({
    apiMethods: z.array(z.string()),
    eventStreams: z.tuple([z.literal('mux'), z.literal('host')]),
    genericRpc: z.literal(true),
  }),
}) satisfies z.ZodType<InitializeResult>

/** Runtime generic Connection call validator. */
export const connectionCallParamsSchema = z.object({
  channel: z.string(),
  endpoint: z.string(),
  request: clientRequestSchema,
})

/** Runtime cancellation-parameter validator. */
export const cancelParamsSchema = z.object({ id: jsonRpcIdSchema })

/** Runtime event notification validator used by Electron Main. */
export const desktopEventNotificationSchema = z.object({
  jsonrpc: z.literal('2.0'),
  method: z.union([z.literal('events.mux'), z.literal('events.host')]),
  params: serverRequestSchema,
})
