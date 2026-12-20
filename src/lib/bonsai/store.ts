// The collection and the photo book are kept in the browser between visits.
// Nothing leaves it.
//
// The main copy is in IndexedDB, which holds far more than localStorage and
// can store photographs as they are. A second copy of the collection goes to
// localStorage, because that write is synchronous and so still succeeds when
// a tab is closed in a hurry. On load, whichever copy is newer wins.
//
// Version 3 puts each tree on a spot ("shelf:2", see spots.ts). Version 2
// had `where` ('table' or 'shelf') and `slot`; those are read as the spot
// of the same name and number. Version 4 keeps the hour of the day and the
// weather chosen (sky.ts) where version 3 kept a brightness, `sun`.
// Version 5 remembers which of the garden's own trees (collection.ts) have
// been picked up and made working trees, `taken`; a garden saved before has
// taken none. Version 6 remembers where the car and the truck were left and
// which was driven last (drive.ts), `cars`; before it, both are in the yard.
// Version 7 keeps how many pixels the picture is drawn at (quality.ts) in
// the settings, `pixels`; a garden saved before draws at the default.

import type { SpecimenData } from './specimen'
import type { Schedule } from './care'
import type { WeatherChoice } from './sky'
import type { PixelChoice } from './quality'

export type TableWood = 'walnut' | 'keyaki' | 'cedar' | 'ebony'
export type ToolId = 'shears' | 'cutter' | 'saw' | 'tweezers' | 'wire' | 'knife'

export interface Settings {
  /** Show the can and the spray when a tree is watered. */
  waterAnim: boolean
  waterSound: boolean
  /** Leave the watering can standing on the table to be picked up. */
  showCan: boolean
  /** Tint this year's growth that has run past two internodes. */
  guide: boolean
  tableWood: TableWood
  tool: ToolId
  /** Show the key for each control on its button. */
  keys: boolean
  /** How readily a cut jumps to the base of a branch: 0 never, 1 when very close, 2 from further off. */
  snap: 0 | 1 | 2
  /** How many pixels the picture is drawn at: about 1.3 million, about 2.35 million, or every one the screen has. */
  pixels: PixelChoice
}

export const defaultSettings = (): Settings => ({ waterAnim: true, waterSound: true, showCan: true, guide: false, tableWood: 'walnut', tool: 'shears', keys: true, snap: 1, pixels: 'balanced' })

export interface SaveData {
  v: 7
  /** When this copy was written, in milliseconds. */
  at: number
  day: number
  /** The hour of the day (0..24) and the weather chosen; version 3 had `sun`, a brightness from 0 to 1, instead. */
  hour: number
  weather: WeatherChoice
  speed: number
  focus: number
  nextId: number
  tidied: number
  schedule: Schedule
  settings: Settings
  /** The photograph hung in the alcove, if any. */
  wallPhoto: number
  trees: SpecimenData[]
  /** The collection's trees (collection.ts) taken into the player's hands, by id: their places stay empty. */
  taken: string[]
  /** Where the Crown and the kei truck were left, [x, z, heading], and which was driven last; none means both in their places in the yard. */
  cars?: { crown: [number, number, number], kei: [number, number, number], last: 'crown' | 'kei' }
}

export interface Photo { id: number, at: number, day: number, title: string, blob: Blob }

const DB = 'bonsai-garden'
const KEY = 'bonsai-garden-v2'
const OLD_KEY = 'bonsai-garden-v1'

let opening: Promise<IDBDatabase | null> | null = null

function open (): Promise<IDBDatabase | null> {
  if (opening) { return opening }
  opening = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB, 1)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains('state')) { db.createObjectStore('state') }
        if (!db.objectStoreNames.contains('photos')) { db.createObjectStore('photos', { keyPath: 'id', autoIncrement: true }) }
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
      req.onblocked = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
  return opening
}

function run<T> (store: 'state' | 'photos', mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  return open().then(db => new Promise<T | null>((resolve) => {
    if (!db) { resolve(null); return }
    try {
      const tx = db.transaction(store, mode)
      const req = fn(tx.objectStore(store))
      // A write counts only once the transaction has committed.
      if (mode === 'readwrite') { tx.oncomplete = () => resolve(req.result) } else { req.onsuccess = () => resolve(req.result) }
      tx.onerror = () => resolve(null)
      tx.onabort = () => resolve(null)
    } catch {
      resolve(null)
    }
  }))
}

function fromLocal (): SaveData | null {
  try {
    const raw = localStorage.getItem(KEY) ?? localStorage.getItem(OLD_KEY)
    if (!raw) { return null }
    const d = JSON.parse(raw) as SaveData
    return d && Array.isArray(d.trees) && d.trees.length ? d : null
  } catch {
    return null
  }
}

const valid = (d: SaveData | null | undefined): d is SaveData => !!d && Array.isArray(d.trees) && d.trees.length > 0

/** Bring a garden saved by an earlier version up to this one. */
function upgrade (d: SaveData): SaveData {
  const u = toV6(d)
  const px = u.settings?.pixels
  return { ...u, v: 7, settings: { ...defaultSettings(), ...u.settings, pixels: px === 'light' || px === 'native' ? px : 'balanced' } }
}

/** Everything up to version 6: the trees on spots, the hour and weather, the taken trees. */
function toV6 (d: SaveData): SaveData {
  if ((d.v as number) === 4) { return fromV4(d) }
  if ((d.v as number) === 3) { return fromV4(fromV3(d)) }
  if ((d.v as number) === 5) { return { ...d, v: 7, taken: Array.isArray(d.taken) ? d.taken : [] } }
  if ((d.v as number) >= 6) { return { ...d, taken: Array.isArray(d.taken) ? d.taken : [] } }
  const trees = d.trees.map((t) => {
    const old = t as SpecimenData & { where?: string, slot?: number }
    const { where, slot, ...rest } = old
    return { ...rest, spot: old.spot ?? `${where === 'table' ? 'table' : 'shelf'}:${slot ?? 0}` }
  })
  return fromV4(fromV3({ ...d, v: 3 as unknown as 7, trees }))
}

/** Version 4 knew nothing of the garden's own trees: none has been taken. */
function fromV4 (d: SaveData): SaveData {
  return { ...d, v: 7, taken: [] }
}

/** Version 3 kept a brightness from night (0) to full day (1); it becomes an hour of the morning, and the weather comes by itself. */
function fromV3 (d: SaveData): SaveData {
  const old = d as SaveData & { sun?: number }
  const { sun, ...rest } = old
  const v = typeof sun === 'number' ? Math.min(1, Math.max(0, sun)) : 0.75
  return { ...rest, v: 7, hour: 5.5 + v * 6.5, weather: 'auto', taken: [] }
}

export async function loadGame (): Promise<SaveData | null> {
  const a = await run<SaveData>('state', 'readonly', s => s.get('game'))
  const b = fromLocal()
  const pick = valid(a) && valid(b) ? ((b.at ?? 0) > (a.at ?? 0) ? b : a) : valid(a) ? a : valid(b) ? b : null
  return pick ? upgrade(pick) : null
}

/** The quick copy. Safe to call while the page is closing. */
export function saveLocal (d: SaveData): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(d))
    localStorage.removeItem(OLD_KEY)
    return true
  } catch {
    // Too big for localStorage: the IndexedDB copy is the one that counts.
    try { localStorage.removeItem(KEY) } catch { /* nothing to remove */ }
    return false
  }
}

export async function saveGame (d: SaveData): Promise<boolean> {
  const local = saveLocal(d)
  const ok = await run('state', 'readwrite', s => s.put(d, 'game'))
  return ok !== null || local
}

/** Ask the browser not to clear this site's storage when it runs short of space. */
export async function keepStorage (): Promise<boolean> {
  try {
    if (navigator.storage?.persist) { return (await navigator.storage.persisted()) || await navigator.storage.persist() }
  } catch { /* not supported */ }
  return false
}

export async function addPhoto (p: Omit<Photo, 'id'>): Promise<number> {
  return (await run('photos', 'readwrite', s => s.add(p)) as number | null) ?? -1
}

export async function listPhotos (): Promise<Photo[]> {
  return (await run<Photo[]>('photos', 'readonly', s => s.getAll())) ?? []
}

export async function getPhoto (id: number): Promise<Photo | null> {
  return (await run<Photo>('photos', 'readonly', s => s.get(id))) ?? null
}

export async function deletePhoto (id: number): Promise<void> {
  await run('photos', 'readwrite', s => s.delete(id))
}
