// Guards against overclaiming copy (see docs/claims.md). Zhen sees only public, taped-out netlists: it cannot see FabX
// designs still sealed in a commitment, so no user-facing text may say a design is original, unique, safe or the
// first anywhere. Scans the verdict engine's finding text and the website's copy.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { PRICING } from '../../../apps/web/lib/pricing.js'
import { SEALED_NOTE } from '../src/verdict.js'

const ROOT = new URL('../../../', import.meta.url)
const read = (p: string): string => readFileSync(new URL(p, ROOT), 'utf8')

/** Phrases that claim more than public chain data can show. */
const BANNED: readonly RegExp[] = [
  /\boriginal\b/i,
  /\banywhere\b/i,
  /\bunique\b/i,
  /\bguarantee/i,
  /\b(is|it'?s|are) safe\b/i,
  /\bsafe to (buy|pay|use)\b/i,
  /\bfirst ever\b/i,
  /\bno one else\b/i,
  /\bonly (one|copy) in existence\b/i,
  /\bzhen verified\b/i,
  // Chinese: safe, genuine, original, unique, guaranteed, official, and words that accuse a seller (plagiarise,
  // pirate, fake, scam). Copies are 副本 or 相同: the same bytes, nothing about intent.
  /安全/,
  /正品|真品/,
  /原创/,
  /独一无二|唯一/,
  /保证|担保/,
  /官方/,
  /抄袭|盗版|假冒|骗局|骗子/,
]

/** User-facing strings in the engine: every title and detail template. */
function engineText(): string[] {
  return read('packages/indexer/src/verdict.ts')
    .split('\n')
    .filter((l) => /\b(title|detail):/.test(l))
}

/** User-facing copy on the site: JSX text and string literals in the page and components, comments removed. */
function siteText(): string[] {
  const files = [
    'apps/web/app/(marketing)/page.tsx',
    'apps/web/app/(app)/app/page.tsx',
    'apps/web/app/(app)/check/page.tsx',
    'apps/web/app/(app)/processors/page.tsx',
    'apps/web/app/(app)/c/[processor]/[id]/page.tsx',
    'apps/web/app/(app)/processors/[processor]/page.tsx',
    'apps/web/app/(app)/n/[netlist]/page.tsx',
    'apps/web/app/(app)/pod/page.tsx',
    'apps/web/app/(app)/a/[address]/page.tsx',
    'apps/web/app/(app)/pod/[task]/page.tsx',
    'apps/web/components/VerdictView.tsx',
    'apps/web/components/CaseBrowser.tsx',
    'apps/web/components/SiteChrome.tsx',
    'apps/web/components/AppShell.tsx',
    'apps/web/components/SideNav.tsx',
    'apps/web/components/VerdictPage.tsx',
    'apps/web/components/VerdictSkeleton.tsx',
    'apps/web/components/VerifyPanel.tsx',
    'apps/web/components/CheckSearch.tsx',
    'apps/web/components/Viz.tsx',
    'apps/web/lib/public-verdict.ts',
    'apps/web/app/layout.tsx',
    'apps/web/components/LangSwitch.tsx',
    'apps/web/lib/findings-zh.ts',
    'apps/web/components/BadgePanel.tsx',
    'apps/web/components/WalletPicker.tsx',
    'apps/web/components/NotFound.tsx',
    'apps/web/components/LocalNetlistCheck.tsx',
    'apps/web/components/WalletAuditButton.tsx',
    'apps/web/lib/live-chain.ts',
    'apps/web/lib/badges-list.ts',
    'apps/web/app/(app)/badges/page.tsx',
    'apps/web/components/DocPage.tsx',
    'apps/web/app/(marketing)/docs/page.tsx',
    'apps/web/app/(marketing)/docs/checks/page.tsx',
    'apps/web/app/(marketing)/docs/api/page.tsx',
    'apps/web/app/(marketing)/docs/badges/page.tsx',
    'apps/web/app/(marketing)/security/page.tsx',
    'apps/web/app/(marketing)/status/page.tsx',
    'apps/web/app/(marketing)/terms/page.tsx',
    'apps/web/app/(marketing)/privacy/page.tsx',
    'apps/web/app/(marketing)/legal/page.tsx',
    'apps/web/app/openapi.json/route.ts',
    'apps/web/app/llms.txt/route.ts',
    'apps/web/app/.well-known/agent.json/route.ts',
    'apps/web/components/WatchButton.tsx',
    'apps/web/components/GetAlertsButton.tsx',
    'apps/web/components/WatchClient.tsx',
    'apps/web/app/(app)/watch/page.tsx',
    'apps/web/app/(app)/usage/page.tsx',
    'apps/web/app/api/v1/deep-check/route.ts',
    'apps/web/app/api/v1/webhooks/route.ts',
    'apps/web/lib/pricing.ts',
    'apps/web/lib/launch-switch.ts',
    'apps/web/lib/x402.ts',
    'apps/web/lib/watchlist.ts',
    'apps/web/lib/telegram.ts',
    'apps/web/lib/webhooks.ts',
    'apps/web/lib/alerts.ts',
  ]
  return files.flatMap((f) =>
    read(f)
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .split('\n')
      .filter((l) => !/^\s*\/\//.test(l)),
  )
}

describe('claims', () => {
  it('keeps overclaiming words out of finding titles and details', () => {
    const hits = engineText().filter((l) => BANNED.some((re) => re.test(l)))
    expect(hits).toEqual([])
  })

  it('keeps overclaiming words out of the website copy', () => {
    const hits = siteText().filter((l) => BANNED.some((re) => re.test(l)))
    expect(hits).toEqual([])
  })

  it('attaches the sealed-commitment note to every originality and rank finding', () => {
    const src = read('packages/indexer/src/verdict.ts')
    for (const code of ['ORIGIN', 'POD_LEADER', 'NO_MATCH']) {
      const at = src.indexOf(`code: '${code}'`)
      expect(at, code).toBeGreaterThan(-1)
      expect(src.slice(at, at + 600), code).toContain('SEALED_NOTE')
    }
    expect(SEALED_NOTE).toMatch(/sealed/i)
  })

  it('keeps advertised x402, quota, and badge prices aligned with lib/pricing.ts', () => {
    const openapi = read('apps/web/app/openapi.json/route.ts')
    const agent = read('apps/web/app/.well-known/agent.json/route.ts')
    const llms = read('apps/web/app/llms.txt/route.ts')
    const docs = read('apps/web/app/(marketing)/docs/page.tsx')
    const home = read('apps/web/app/(marketing)/page.tsx')

    for (const src of [openapi, agent, llms, docs, home]) {
      expect(src).toContain('PRICING')
    }
    expect(PRICING.standardCheckUsd).toBe('0.001')
    expect(PRICING.standardCheckAmount).toBe('1000')
    expect(PRICING.deepCheckUsd).toBe('0.002')
    expect(PRICING.deepCheckAmount).toBe('2000')
    expect(PRICING.freeDailyChecks).toBe(100)
    expect(PRICING.freeBadgesCap).toBe(25)
    expect(PRICING.badgeFeeAfterCapOkb).toBe('0.001')
    expect(PRICING.freeTelegramWatchesPerChat).toBe(10)
    expect(PRICING.freeWebhooksPerAddress).toBe(3)
    expect(PRICING.alertsStatus).toBe('Pro alerts coming soon')

    for (const file of ['apps/web/lib/pricing.ts', 'apps/web/lib/usage.ts', 'apps/web/app/(app)/usage/page.tsx']) {
      const text = read(file)
      expect(text, file).not.toMatch(/1952/)
      expect(text, file).not.toMatch(/testnet/i)
    }
  })
})
