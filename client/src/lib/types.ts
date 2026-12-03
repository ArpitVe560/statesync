export type Kind = 'text' | 'note' | 'calc' | 'chart' | 'tasks' | 'progress'
export type Stage = 'plan' | 'build' | 'review' | 'ship'
export type Color = 'slate' | 'blue' | 'green' | 'amber' | 'rose' | 'violet'

export type Widget = {
  id: string
  type: Kind
  title: string
  color: Color
  pos: [number, number] // arrays merge as one value, so x and y never get mixed between devices
  size: [number, number]
  data: Record<string, any>
}

/** The shared document: synced between devices and merged field by field. */
export type Doc = { title: string; stage: Stage; widgets: Record<string, Widget> }

export type Panel = 'inspect' | 'sync' | null
export type Layout = 'auto' | 'canvas' | 'list'
export type Editing = { wid: string; field: string; s: number | null; e: number | null }

/** Where this person is inside the document. Belongs to a device, never causes conflicts. */
export type View = {
  page: string
  selected: string | null
  editing: Editing | null
  scroll: [number, number]
  panel: Panel
  layout: Layout
  at: number
}

export type Remote = {
  id: string
  doc: Doc
  version: number
  updatedAt: string
  lastPush: Record<string, { id: string; version: number }>
  lastDevice?: { id: string; name: string }
}

/** Local copy of a workspace in IndexedDB. */
export type Rec = {
  key: string // userId:workspaceId
  uid: string
  id: string
  doc: Doc // what the user sees, including changes not yet on the server
  base: Doc | null // last version both sides agreed on; null until first upload
  version: number
  view: View
  updatedAt: number
  conflict: Remote | null // the server's version, kept next to ours until the user decides
  sent: { id: string; doc: Doc } | null // upload in flight, to recognise it if the reply is lost
  gone: boolean // deleted on another device while we had changes
  error: string | null
}

export type EntryKind = 'create' | 'edit' | 'local' | 'offline' | 'online' | 'sync' | 'remote' | 'conflict' | 'resolve'

/** Timeline entry. While pending = 1 it is also the queued operation awaiting upload. */
export type Entry = {
  id: string
  uid: string
  wid: string // '' for device-wide events such as going offline
  kind: EntryKind
  text: string
  at: number
  pending: 0 | 1
  key: string
  n: number
  device: string
}

export type DeviceKind = 'desktop' | 'tablet' | 'phone'
export type Device = { id: string; name: string; kind: DeviceKind }
export type Presence = Device & { wid: string | null; selected: string | null }
export type SyncState = 'synced' | 'pending' | 'offline' | 'conflict'

export type Session = {
  workspaceId: string
  deviceId: string
  deviceName: string
  deviceKind: DeviceKind
  lastActiveAt: number
  workflowStage: Stage
  syncStatus: SyncState
  pending: number
  view: View
}

export type User = { id: string; name: string; email: string }
export type Auth = { token: string; uid: string }
