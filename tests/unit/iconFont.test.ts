import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

describe('icon font', () => {
  it('requests every icon the app uses, in the order Google Fonts needs', () => {
    const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.tsx'))
    const used = new Set<string>()
    for (const file of files) {
      const code = readFileSync(join('src', file), 'utf8')
      for (const [, attribute] of code.matchAll(/<MaterialIcon\s[^>]*?name=("[^"]*"|\{[^}]*\})/g))
        for (const [, name] of attribute!.matchAll(/["']([a-z_]+)["']/g)) used.add(name!)
      for (const [, name] of code.matchAll(/\bicon: ["']([a-z_]+)["']/g)) used.add(name!)
    }
    const requested = readFileSync('index.html', 'utf8').match(/icon_names=([a-z_,]+)/)![1]!.split(',')
    expect(used.size).toBeGreaterThan(20)
    expect([...used].filter((name) => !requested.includes(name))).toEqual([])
    expect(requested).toEqual([...requested].sort())
  })
})
