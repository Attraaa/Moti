import { ipcRenderer, contextBridge } from 'electron'
import { RECORD_COMMANDS } from '../../database/contracts'
import type { PostureTimelineBatch } from '../src/features/records/postureTimelineContract'
import type { SystemNotificationRequest } from '../src/features/notifications/contract'
import type { OverlayCommand, OverlayResult, OverlaySnapshot, OverlayView } from '../src/features/overlay/contract'

if (process.argv.includes('--moti-overlay')) {
  contextBridge.exposeInMainWorld('motiOverlay', {
    state: () => ipcRenderer.invoke('overlay:state'), ready: () => ipcRenderer.invoke('overlay:ready'),
    command: (command: OverlayCommand) => ipcRenderer.invoke('overlay:command', command),
    back: () => ipcRenderer.invoke('overlay:back'),
    onState: (listener: (state: OverlayView) => void) => {
      const handle = (_event: Electron.IpcRendererEvent, value: OverlayView) => listener(value)
      ipcRenderer.on('overlay:state', handle); return () => { ipcRenderer.removeListener('overlay:state', handle) }
    },
  })
} else {
contextBridge.exposeInMainWorld('motiDesktop', {
  publish: (snapshot: OverlaySnapshot | null) => ipcRenderer.send('desktop:publish', snapshot),
  open: () => ipcRenderer.invoke('desktop:open'),
  onCommand: (listener: (command: OverlayCommand) => OverlayResult) => {
    const handle = (_event: Electron.IpcRendererEvent, command: OverlayCommand) => {
      let result: OverlayResult
      try { result = listener(command) } catch { result = { ok: false } }
      ipcRenderer.send('desktop:complete', command.id, result)
    }
    ipcRenderer.on('desktop:command', handle); return () => { ipcRenderer.removeListener('desktop:command', handle) }
  },
  onNavigate: (listener: (target: string) => void) => {
    const handle = (_event: Electron.IpcRendererEvent, target: string) => listener(target)
    ipcRenderer.on('desktop:navigate', handle); return () => { ipcRenderer.removeListener('desktop:navigate', handle) }
  },
})

contextBridge.exposeInMainWorld('motiNotifications', {
  show: (input: SystemNotificationRequest) => ipcRenderer.invoke('notifications:show', input),
  clear: (kind?: SystemNotificationRequest['kind']) => ipcRenderer.invoke('notifications:clear', kind),
  configure: (enabled: boolean) => ipcRenderer.invoke('notifications:configure', enabled),
  presentation: () => ipcRenderer.invoke('notifications:presentation'),
  onPresentation: (listener: (value: { overlay: boolean; automaticAllowed: boolean }) => void) => {
    const handle = (_event: Electron.IpcRendererEvent, value: { overlay: boolean; automaticAllowed: boolean }) => listener(value)
    ipcRenderer.on('notifications:presentation', handle); return () => { ipcRenderer.removeListener('notifications:presentation', handle) }
  },
})

contextBridge.exposeInMainWorld('motiWindow', {
  setTheme: (theme: 'light' | 'dark', dimmed: boolean) => ipcRenderer.invoke('window:set-theme', theme, dimmed),
})

// Diagnostics log (electron/diagnostics.ts): memory and session state once a minute, and unhandled errors.
contextBridge.exposeInMainWorld('motiDiagnostics', {
  sample: (value: unknown) => ipcRenderer.send('diagnostics:sample', value),
  error: (value: unknown) => ipcRenderer.send('diagnostics:error', value),
})

// --------- Expose some API to the Renderer process ---------
// The page shows these errors as they are, so they arrive without Electron's "Error invoking remote method" in front.
const keyboardCall = (channel: string, input?: unknown) => ipcRenderer.invoke(channel, input).catch((error: Error) => {
  throw new Error(error.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, ''))
})
contextBridge.exposeInMainWorld('motiKeyboard', {
  start: (external = false) => keyboardCall('keyboard-service:start', external),
  stop: () => keyboardCall('keyboard-service:stop'),
  settings: () => keyboardCall('keyboard-settings:read'),
  chooseApp: () => keyboardCall('keyboard-settings:choose'),
  updateSettings: (input: unknown) => keyboardCall('keyboard-settings:update', input),
  openApps: () => keyboardCall('keyboard-settings:open-apps'),
  approveOpenApp: (path: string) => keyboardCall('keyboard-settings:approve-open-app', path),
  onHalt: (listener: () => void) => {
    const handle = () => listener()
    ipcRenderer.on('keyboard-service:halt', handle)
    return () => { ipcRenderer.removeListener('keyboard-service:halt', handle) }
  },
})

// Records live in files of the main process, which also asks the page to save the last ones before the window closes.
contextBridge.exposeInMainWorld('motiRecords', {
  ...Object.fromEntries(RECORD_COMMANDS.map(command => [command, (input?: unknown) => ipcRenderer.invoke(`records:${command}`, input)])),
  writePostureTimeline: (batch: PostureTimelineBatch) => ipcRenderer.invoke('records:posture-timeline-write', batch),
  readPostureDay: (from: number, to: number) => ipcRenderer.invoke('records:posture-timelines-day', from, to),
  clearPostureTimelines: () => ipcRenderer.invoke('records:posture-timelines-clear'),
  onClosing: (listener: () => Promise<boolean>) => {
    const handle = () => { void listener().then(ok => ipcRenderer.send('records:close-ready', ok)).catch(() => ipcRenderer.send('records:close-ready', false)) }
    ipcRenderer.on('records:closing', handle)
    return () => { ipcRenderer.removeListener('records:closing', handle) }
  },
})
}
