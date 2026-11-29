import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

/**
 * 面板文案表的静态体检。
 *
 * client.js 是浏览器侧现成文件（不走编译），文案表写在一个对象字面量里，
 * 没有类型检查兜底。改了界面之后最容易留下的债是：两份文案键集飘了、
 * 代码里 t('…') 打错键、或者删了界面却把词条留在表里。这里守住这三件事。
 *
 * 覆盖不到视觉与布局——那需要在 DSH 里打开面板看。
 */
const source = await readFile(new URL('../client.js', import.meta.url), 'utf8')

function dictBlock(name, nextMarker) {
  const start = source.indexOf(`const ${name} = {`)
  assert.ok(start >= 0, `找不到 ${name}`)
  const end = source.indexOf(nextMarker, start)
  assert.ok(end > start, `找不到 ${name} 的结尾`)
  return source.slice(start, end)
}

/** 文案键平铺在对象字面量里，缩进固定 6 个空格。 */
const keysOf = (block) => [...block.matchAll(/^ {6}([A-Za-z][\w]*):/gm)].map((match) => match[1])

const zhKeys = keysOf(dictBlock('DICT_ZH', 'const DICT_EN'))
const enKeys = keysOf(dictBlock('DICT_EN', 'const MODEL_LABEL_KEYS'))

/** 代码里写死 t('key') 的键。模型名走 MODEL_LABEL_KEYS 动态查表，所以单独收集。 */
const usedKeys = new Set([...source.matchAll(/\bt\('([\w]+)'\)/g)].map((match) => match[1]))
const modelLabelBlock = source.slice(source.indexOf('const MODEL_LABEL_KEYS'))
const dynamicKeys = new Set(
  [...modelLabelBlock.slice(0, modelLabelBlock.indexOf('}')).matchAll(/: '([\w]+)'/g)].map((match) => match[1]),
)

test('文案表里每个键只出现一次', () => {
  const duplicates = (keys) => [...new Set(keys.filter((key, index) => keys.indexOf(key) !== index))]
  assert.deepEqual(duplicates(zhKeys), [], '中文文案表有重复键')
  assert.deepEqual(duplicates(enKeys), [], '英文文案表有重复键')
})

test('中文与英文文案表的键集一致', () => {
  assert.deepEqual([...zhKeys].sort(), [...enKeys].sort())
})

test('代码里用到的文案键都有词条', () => {
  const missing = [...usedKeys].filter((key) => !zhKeys.includes(key))
  assert.deepEqual(missing, [], `缺少词条：${missing.join(', ')}`)
})

test('文案表里没有界面已经不用的词条', () => {
  const unused = zhKeys.filter((key) => !usedKeys.has(key) && !dynamicKeys.has(key))
  assert.deepEqual(unused, [], `未使用的词条：${unused.join(', ')}`)
})
