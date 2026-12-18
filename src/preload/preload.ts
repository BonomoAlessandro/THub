import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type { RelaySetupView } from '../shared/relaySetup';
import type { RemoteView } from '../shared/remote';
import type { RemoteComputersView } from '../shared/remoteComputers';
import { IPC, type ComputerEvent, type QuitQuestion, type ResolvedTheme, type THubApi, type WorkspaceEvent } from '../shared/types';

const api: THubApi = {
  loadSnapshot: () => ipcRenderer.invoke(IPC.workspaceSnapshot),
  onEvent: (listener) => {
    const handler = (_e: IpcRendererEvent, event: WorkspaceEvent) => listener(event);
    ipcRenderer.on(IPC.workspaceEvent, handler);
    return () => ipcRenderer.off(IPC.workspaceEvent, handler);
  },
  send: (command) => ipcRenderer.send(IPC.workspaceCommand, command),
  loadRecentDirs: () => ipcRenderer.invoke(IPC.workspaceRecentDirs),
  loadClosedTabs: () => ipcRenderer.invoke(IPC.workspaceClosedTabs),

  pickDirectory: (purpose) => ipcRenderer.invoke(IPC.dialogPickDirectory, purpose),
  openTabFolder: (tabId) => ipcRenderer.invoke(IPC.tabOpenFolder, tabId),

  readClipboard: () => ipcRenderer.invoke(IPC.clipboardRead),
  writeClipboard: (text) => ipcRenderer.invoke(IPC.clipboardWrite, text),

  openLink: (url) => ipcRenderer.invoke(IPC.linkOpen, url),

  loadAppInfo: () => ipcRenderer.invoke(IPC.appInfo),
  voiceKeyStatus: () => ipcRenderer.invoke(IPC.voiceKeyStatus),

  loadTheme: () => ipcRenderer.invoke(IPC.themeCurrent),
  onThemeChange: (listener) => {
    const handler = (_e: IpcRendererEvent, theme: ResolvedTheme) => listener(theme);
    ipcRenderer.on(IPC.themeChanged, handler);
    return () => ipcRenderer.off(IPC.themeChanged, handler);
  },

  loadRemote: () => ipcRenderer.invoke(IPC.remoteView),
  onRemoteChange: (listener) => {
    const handler = (_e: IpcRendererEvent, view: RemoteView) => listener(view);
    ipcRenderer.on(IPC.remoteEvent, handler);
    return () => ipcRenderer.off(IPC.remoteEvent, handler);
  },
  sendRemote: (command) => ipcRenderer.send(IPC.remoteCommand, command),

  loadRelaySetup: () => ipcRenderer.invoke(IPC.relaySetupView),
  onRelaySetupChange: (listener) => {
    const handler = (_e: IpcRendererEvent, view: RelaySetupView) => listener(view);
    ipcRenderer.on(IPC.relaySetupEvent, handler);
    return () => ipcRenderer.off(IPC.relaySetupEvent, handler);
  },
  sendRelaySetup: (command) => ipcRenderer.send(IPC.relaySetupCommand, command),

  loadComputers: () => ipcRenderer.invoke(IPC.computersView),
  onComputersChange: (listener) => {
    const handler = (_e: IpcRendererEvent, view: RemoteComputersView) => listener(view);
    ipcRenderer.on(IPC.computersEvent, handler);
    return () => ipcRenderer.off(IPC.computersEvent, handler);
  },
  loadComputerSnapshot: (computerId) => ipcRenderer.invoke(IPC.computerSnapshot, computerId),
  onComputerEvent: (listener) => {
    const handler = (_e: IpcRendererEvent, computerId: string, event: ComputerEvent) => listener(computerId, event);
    ipcRenderer.on(IPC.computerEvent, handler);
    return () => ipcRenderer.off(IPC.computerEvent, handler);
  },
  sendComputer: (computerId, command) => ipcRenderer.send(IPC.computerCommand, computerId, command),
  loadComputerRecentDirs: (computerId) => ipcRenderer.invoke(IPC.computerRecentDirs, computerId),
  loadComputerClosedTabs: (computerId) => ipcRenderer.invoke(IPC.computerClosedTabs, computerId),
  // Ticket 68
  pasteToComputer: (computerId, tabId, text) => ipcRenderer.send(IPC.computerPaste, computerId, tabId, text),
  loadComputerFolders: (computerId, path) => ipcRenderer.invoke(IPC.computerFolders, computerId, path),
  showsRemote: (remote) => ipcRenderer.send(IPC.windowShowsRemote, remote),
  watchRemote: (computerId, visible, foreground) =>
    ipcRenderer.send(IPC.computersWatch, computerId, visible, foreground),
  onReportVisible: (listener) => {
    const handler = () => listener();
    ipcRenderer.on(IPC.windowReportVisible, handler);
    return () => ipcRenderer.off(IPC.windowReportVisible, handler);
  },
  onShowOwn: (listener) => {
    const handler = () => listener();
    ipcRenderer.on(IPC.windowShowOwn, handler);
    return () => ipcRenderer.off(IPC.windowShowOwn, handler);
  },
  // Rückfrage beim Schliessen eines freigegebenen Rechners (Ticket 70).
  onAskQuit: (listener) => {
    const handler = (_e: IpcRendererEvent, question: QuitQuestion) => listener(question);
    ipcRenderer.on(IPC.windowAskQuit, handler);
    return () => ipcRenderer.off(IPC.windowAskQuit, handler);
  },
  answerQuit: (quit) => ipcRenderer.send(IPC.windowAnswerQuit, quit === true),
  // Export und Import (Ticket 82).
  exportData: (sidebar) => ipcRenderer.invoke(IPC.dataExport, sidebar),
  pickImport: () => ipcRenderer.invoke(IPC.dataImportPick),
  applyImport: (token, areas, sidebar) => ipcRenderer.invoke(IPC.dataImportApply, token, areas, sidebar),
  loadImportOutcome: () => ipcRenderer.invoke(IPC.dataImportOutcome),
};

contextBridge.exposeInMainWorld('thub', api);
