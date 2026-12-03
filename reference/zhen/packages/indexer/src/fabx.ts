// FabX Proof-of-Design API (api.fabx.tech): task bank and per-circuit mining records on X Layer.

export const FABX_API = 'https://api.fabx.tech'

export interface FabxTask {
  readonly id: number
  readonly name: string
  readonly kind: string
  readonly nIn: number
  readonly nOut: number
  readonly cycles: number
  readonly Cref: number
  readonly [k: string]: unknown
}

export interface FabxMinerRecord {
  readonly owner: string
  readonly processor: string
  readonly circuitId: number
  readonly taskId: number
  readonly block: number
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null

async function getJson(fetcher: typeof fetch, path: string): Promise<unknown> {
  const res = await fetcher(`${FABX_API}${path}`)
  if (!res.ok) throw new Error(`FabX ${path}: HTTP ${res.status}`)
  return res.json()
}

export async function fetchTasks(chainId: number, fetcher: typeof fetch = fetch): Promise<FabxTask[]> {
  const j = await getJson(fetcher, `/v1/pod/taskbank?chainId=${chainId}`)
  if (!isObj(j) || !Array.isArray(j.tasks)) throw new Error('FabX taskbank: unexpected shape')
  return j.tasks.filter((t): t is FabxTask => isObj(t) && typeof t.id === 'number' && typeof t.nIn === 'number')
}

export interface FabxVector {
  readonly index: number
  readonly input: string
  readonly expectedOut: string
}

export async function fetchVectors(chainId: number, taskId: number, fetcher: typeof fetch = fetch): Promise<FabxVector[]> {
  const j = await getJson(fetcher, `/v1/pod/tasks/${taskId}/vectors?chainId=${chainId}`)
  if (!isObj(j) || !Array.isArray(j.vectors)) throw new Error(`FabX vectors ${taskId}: unexpected shape`)
  return j.vectors.filter(
    (v): v is FabxVector => isObj(v) && typeof v.index === 'number' && typeof v.input === 'string' && typeof v.expectedOut === 'string',
  )
}

/** Flattens /v1/pod/miners: { owners: { [owner]: [{ circuits, circuitId, taskId, block }] } }. */
export async function fetchMinerRecords(
  chainId: number,
  fetcher: typeof fetch = fetch,
): Promise<{ block: number; records: FabxMinerRecord[] }> {
  const j = await getJson(fetcher, `/v1/pod/miners?chainId=${chainId}`)
  if (!isObj(j) || !isObj(j.owners)) throw new Error('FabX miners: unexpected shape')
  const records: FabxMinerRecord[] = []
  for (const [owner, list] of Object.entries(j.owners)) {
    if (!Array.isArray(list)) continue
    for (const m of list) {
      if (!isObj(m) || typeof m.circuits !== 'string') continue
      const circuitId = Number(m.circuitId)
      const taskId = Number(m.taskId)
      const block = Number(m.block)
      if (![circuitId, taskId, block].every(Number.isSafeInteger)) continue
      records.push({ owner: owner.toLowerCase(), processor: m.circuits.toLowerCase(), circuitId, taskId, block })
    }
  }
  return { block: Number(j.block), records }
}
