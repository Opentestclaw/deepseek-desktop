/** Fixed Electron IPC channel inventory; no caller supplies a channel name. */

export const IPC = {
  apiInvoke: 'dsh:api:invoke',
  apiRespond: 'dsh:api:respond',
  apiCancel: 'dsh:api:cancel',
  rpcCall: 'dsh:rpc:call',
  eventMux: 'dsh:event:mux',
  eventHost: 'dsh:event:host',
  nativePickDirectory: 'dsh:native:pick-directory',
  nativeOpenPath: 'dsh:native:open-path',
  windowMinimize: 'dsh:window:minimize',
  windowToggleMaximize: 'dsh:window:toggle-maximize',
  windowClose: 'dsh:window:close',
} as const
