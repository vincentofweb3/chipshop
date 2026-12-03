import { describe, expect, it } from 'vitest'
import { JsonRpc, SEL_BADGE_OF, TOPIC_ATTESTED, ZHEN_REGISTRY, applyHolders, openDb, scanBadges } from '../src/index.js'

describe('applyHolders', () => {
  it('moves a holder only on transfers after the block the owner was read at', () => {
    const db = openDb(':memory:')
    const P = '0x00000000000000000000000000000000000000a1'
    const put = db.prepare('INSERT INTO circuits(processor, id, owner, indexed_block) VALUES (?, ?, ?, ?)')
    put.run(P, 1, '0xread', 100) // older transfer only: keep the owner read at block 100
    put.run(P, 2, '0xread', 100) // newer transfer: take it
    const tr = db.prepare('INSERT INTO transfers VALUES (?, ?, ?, ?, ?, ?, ?)')
    tr.run(P, 1, '0xa', '0xstale', 50, '0x01', 0)
    tr.run(P, 2, '0xa', '0xstale', 50, '0x02', 0)
    tr.run(P, 2, '0xread', '0xnew', 150, '0x03', 0)

    expect(applyHolders(db)).toBe(1)
    const owners = db.prepare('SELECT id, owner FROM circuits ORDER BY id').all().map((r) => ({ ...r }))
    expect(owners).toEqual([
      { id: 1, owner: '0xread' },
      { id: 2, owner: '0xnew' },
    ])
  })
})

describe('scanBadges', () => {
  it('indexes Attested subjects via badgeOf and advances badges_block', async () => {
    const db = openDb(':memory:')
    const SUBJECT = `0x${'11'.repeat(32)}`
    const SELLER = '0x00000000000000000000000000000000000000aa'
    const PROC = '0x00000000000000000000000000000000000000bb'
    const HASH = `0x${'22'.repeat(32)}`
    const word = (n: number | bigint) => BigInt(n).toString(16).padStart(64, '0')
    const addrWord = (a: string) => a.slice(2).padStart(64, '0')
    const badgeRet =
      '0x' +
      HASH.slice(2) +
      addrWord(SELLER) +
      word(76400000) +
      word(76400010) +
      word(1) +
      word(0) +
      word(0) +
      addrWord(PROC) +
      word(8)

    const mockFetch: typeof fetch = async (_url, init) => {
      const reqs = JSON.parse(String(init?.body)) as { id: number; method: string; params: unknown[] }[]
      const out = (Array.isArray(reqs) ? reqs : [reqs]).map((r) => {
        if (r.method === 'eth_getLogs') {
          const filter = r.params[0] as { fromBlock: string }
          const logs =
            filter.fromBlock === `0x${(76_225_074).toString(16)}`
              ? [{ address: ZHEN_REGISTRY, topics: [TOPIC_ATTESTED, SUBJECT], data: '0x', blockNumber: '0x48dc72a', transactionHash: `0x${'33'.repeat(32)}`, logIndex: '0x0' }]
              : []
          return { jsonrpc: '2.0', id: r.id, result: logs }
        }
        if (r.method === 'eth_call') {
          const call = r.params[0] as { data: string }
          if (call.data.startsWith(SEL_BADGE_OF)) return { jsonrpc: '2.0', id: r.id, result: badgeRet }
        }
        return { jsonrpc: '2.0', id: r.id, result: '0x' }
      })
      return new Response(JSON.stringify(Array.isArray(reqs) ? out : out[0]), { status: 200 })
    }

    const rpc = new JsonRpc({ url: 'mock://rpc', fetch: mockFetch, minIntervalMs: 0, sleep: async () => undefined })
    const report = await scanBadges(db, rpc, { fromBlock: 76_225_074, to: 76_225_173 })
    expect(report).toEqual({ from: 76_225_074, to: 76_225_173, subjects: 1 })
    const row = db.prepare('SELECT subject, seller, kind, level, checked_block, issued_block, processor, circuit_id FROM badges').get() as Record<string, unknown>
    expect(row).toEqual({
      subject: SUBJECT,
      seller: SELLER,
      kind: 1,
      level: 0,
      checked_block: 76400000,
      issued_block: 76400010,
      processor: PROC,
      circuit_id: 8,
    })
  })
})
