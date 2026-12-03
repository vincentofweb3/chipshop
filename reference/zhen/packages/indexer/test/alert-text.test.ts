// The Telegram bot's wording: every alert variant reads cleanly in English and Chinese, says only what the chain shows
// (docs/claims.md), and the language helpers pick the right language.
import { describe, expect, it } from 'vitest'
import { alertCopy, alertFootnote, BOT_COMMANDS, botText, digestTitle, langFromButton, pickLang } from '../../../apps/web/lib/alert-text.js'
import type { AlertVariant, WatchAlert } from '../../../apps/web/lib/watchlist.js'

const side = (label: string, over: Partial<WatchAlert['left']> = {}): WatchAlert['left'] => ({
  role: 'watched',
  label,
  ref: '80.2.323',
  block: 77009439,
  metric: '327 gates',
  actorLabel: 'Holder',
  actor: '0x1111111111111111111111111111111111111111',
  href: '/c/x/80',
  ...over,
})

function alert(variant: AlertVariant, facts: WatchAlert['facts'] = {}, severity: WatchAlert['severity'] = 'caution'): WatchAlert {
  return {
    id: `ev_${variant}`,
    kind: 'duplicate',
    variant,
    facts,
    severity,
    target: '80.2.323',
    title: 'English title',
    why: 'English why',
    detail: 'English detail',
    left: side('FAB-Genisis #80'),
    right: side('Circuit #999901', { role: 'matched', actor: '0x9999999999999999999999999999999999999999' }),
    href: '/c/x/80',
    url: 'https://usezhen.xyz/c/x/80',
    block: 77026940,
  }
}

const VARIANTS: readonly [AlertVariant, WatchAlert['facts']][] = [
  ['reuse', { count: 4 }],
  ['earlier-origin', { label: 'FAB-Genisis #80' }],
  ['live-duplicate', { id: 999901 }],
  ['task-leader', { task: 'GC-048', leader: 80, cost: 2500, designs: 12 }],
  ['task-live-match', { task: 'GC-048', id: 999901 }],
  ['pod-flag', { flag: "Fails FabX's test vectors for GC-048" }],
  ['name-lookalike', { name: 'FAB-Genisis' }],
  ['name-lookalike-live', { name: 'FAB-Genisis' }],
  ['creator-lookalike-live', { name: 'FAB-Genisis' }],
  ['proc-lookalike-live', { name: 'FAB-Genisis' }],
  ['proc-impersonates', { name: 'FAB-Genisis' }],
  ['test', {}],
]

// Words that claim more than public chain data shows, or accuse a person (docs/claims.md).
const BANNED = [/\boriginal\b/i, /\bunique\b/i, /\bfake\b/i, /\bscam/i, /\bstolen\b/i, /\bcopier\b/i, /\bsafe\b/i, /安全/, /正品|真品/, /原创/, /抄袭|盗版|假冒|骗局|骗子/, /官方/]

describe('alert wording', () => {
  for (const [variant, facts] of VARIANTS) {
    it(`${variant}: a headline, facts and one sentence of meaning in both languages, with nothing accusatory`, () => {
      for (const lang of ['en', 'zh'] as const) {
        const c = alertCopy(alert(variant, facts), lang)
        const all = [c.headline, ...c.lines, c.meaning].join('\n')
        expect(c.headline.length).toBeGreaterThan(8)
        expect(c.lines.length).toBeGreaterThan(0)
        expect(c.meaning.length).toBeGreaterThan(8)
        for (const re of BANNED) expect(all).not.toMatch(re)
        // No half-filled sentences.
        expect(all).not.toMatch(/undefined|NaN|\[object/)
      }
      expect(alertCopy(alert(variant, facts), 'zh').headline).toMatch(/[一-鿿]/)
    })
  }

  it('formats numbers and names the way a reader expects', () => {
    const c = alertCopy(alert('task-leader', { task: 'GC-048', leader: 80, cost: 2500, designs: 1200 }), 'en')
    expect(c.headline).toBe('GC-048: circuit #80 leads at C = 2,500')
    expect(c.lines[0]).toBe('1,200 passing designs so far.')
  })

  it('shortens holder addresses and shows the block', () => {
    const c = alertCopy(alert('live-duplicate', { id: 999901 }), 'en')
    expect(c.lines.join('\n')).toContain('Holder 0x1111…1111')
    expect(c.lines.join('\n')).toContain('block 77,009,439')
  })

  it('falls back to the English text for an alert without a variant', () => {
    const { variant, ...a } = alert('reuse', { count: 1 })
    void variant
    const c = alertCopy(a, 'en')
    expect(c.headline).toBe('English title')
  })

  it('names severity in words, in both languages', () => {
    expect(alertFootnote(alert('reuse'), 'en')).toBe('Caution · block 77,026,940')
    expect(alertFootnote(alert('reuse', {}, 'danger'), 'zh')).toBe('警告 · 区块 77,026,940')
  })

  it('counts alerts in the daily summary title', () => {
    expect(digestTitle(1, 'en')).toBe('Zhen daily summary: 1 alert')
    expect(digestTitle(3, 'en')).toBe('Zhen daily summary: 3 alerts')
    expect(digestTitle(3, 'zh')).toBe('Zhen 每日摘要：3 条提醒')
  })
})

describe('language choice', () => {
  it('guesses Chinese from Telegram language codes and defaults to English', () => {
    expect(pickLang('zh-hans')).toBe('zh')
    expect(pickLang('zh')).toBe('zh')
    expect(pickLang('en')).toBe('en')
    expect(pickLang('de')).toBe('en')
    expect(pickLang(undefined)).toBe('en')
  })

  it('reads the language buttons and plain codes, and ignores everything else', () => {
    expect(langFromButton('English')).toBe('en')
    expect(langFromButton(' 中文 ')).toBe('zh')
    expect(langFromButton('zh')).toBe('zh')
    expect(langFromButton('/watch 1.2.3')).toBeNull()
    expect(langFromButton('hello')).toBeNull()
  })

  it('every bot reply exists in both languages and keeps its numbers', () => {
    for (const lang of ['en', 'zh'] as const) {
      const T = botText(lang, 'https://usezhen.xyz')
      expect(T.help).toContain('/watch')
      expect(T.watchAdded('FAB-Genisis #80', '80.2.323', 3, 10)).toMatch(/3(\/| of )10/)
      expect(T.unwatchDone('80.2.323', 2, 10)).toMatch(/2(\/| of )10/)
      expect(T.quietSet('22:00–07:00 UTC')).toContain('22:00–07:00 UTC')
      expect(T.listFooter(null, 'daily')).not.toMatch(/undefined/)
      expect(T.nowWatching(['80.2.323'], 1, 10, false)).toMatch(/1(\/| of )10/)
    }
    expect(botText('zh', 'x').help).toMatch(/[一-鿿]/)
    // The English help names the 中文 option on the /lang line and uses no other Chinese.
    expect(botText('en', 'x').help.replace('中文', '')).not.toMatch(/[一-鿿]/)
  })

  it('escapes what a user typed before it goes into a Telegram HTML message', () => {
    expect(botText('en', 'x').watchInvalid('<b>x</b>')).toContain('&lt;b&gt;x&lt;/b&gt;')
  })
})

describe('command menu', () => {
  it('has the same commands in both languages, valid for Telegram, with Chinese text in the Chinese list', () => {
    expect(BOT_COMMANDS.zh.map(([c]) => c)).toEqual(BOT_COMMANDS.en.map(([c]) => c))
    for (const lang of ['en', 'zh'] as const) {
      for (const [command, description] of BOT_COMMANDS[lang]) {
        expect(command).toMatch(/^[a-z0-9_]{1,32}$/)
        expect(description.length).toBeGreaterThan(2)
        expect(description.length).toBeLessThanOrEqual(256)
      }
    }
    expect(BOT_COMMANDS.zh.every(([, d]) => /[一-鿿]/.test(d))).toBe(true)
  })
})
