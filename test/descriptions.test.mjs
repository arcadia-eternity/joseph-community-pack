import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const read = file => JSON.parse(readFileSync(file, 'utf8'))
const { arcadia } = read(new URL('../package.json', import.meta.url))
const { data } = read(new URL('../' + arcadia.content, import.meta.url))
const zh = read(new URL('../' + arcadia.presentation, import.meta.url)).locales['zh-CN']

test('技能和印记描述引用当前包或基础包中可解析的印记', () => {
  const base = new URL(import.meta.resolve('@arcadia-eternity/data-pack-base/package.json'))
  const baseMarks = read(new URL(read(base).arcadia.content, base)).data.marks
  const ids = new Set(baseMarks.map(mark => mark.id))
  for (const mark of data.marks) ids.add(arcadia.namespace + ':' + mark.id)
  for (const [kind, rows] of [['skill', data.skills], ['mark', data.marks]]) {
    for (const row of rows) {
      const text = zh[kind][row.id]?.description
      assert.ok(text?.trim(), row.id)
      if (row.sureHit) assert.match(text, /<guaranteedHit>必中<\/guaranteedHit>/, row.id)
      for (const [, id] of text.matchAll(/<mark>([^<>]*)<\/mark>/g)) {
        assert.ok(ids.has(id), row.id + ' → ' + id)
      }
    }
  }
})

test('「王者血衣」的描述同时包含印记引用和效果高亮', () => {
  const text = zh.skill.skill_wangzhexueyi.description
  assert.ok(text.includes('<mark>' + arcadia.namespace + ':mark_xueyi</mark>'))
  assert.match(text, /<buff>[^<>]+<\/buff>/)
})
