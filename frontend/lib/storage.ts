import type { Doc } from "./documents"
import type { Options, Reply } from "./search"

export type Workspace = {
  docs: Doc[]; replies: Reply[]; scope: string; settings: Options; first: number
}

let connection: Promise<IDBDatabase> | undefined
function database() {
  return connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open("documind-workspace", 1)
    open.onupgradeneeded = () => open.result.createObjectStore("workspace")
    open.onsuccess = () => resolve(open.result)
    open.onerror = () => reject(open.error)
  })
}

export async function readWorkspace() {
  const db = await database()
  return new Promise<Workspace | undefined>((resolve, reject) => {
    const read = db.transaction("workspace").objectStore("workspace").get("current")
    read.onsuccess = () => resolve(read.result)
    read.onerror = () => reject(read.error)
  })
}

export async function writeWorkspace(data: Workspace) {
  const db = await database()
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction("workspace", "readwrite")
    tx.objectStore("workspace").put(data, "current")
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error)
  })
}
