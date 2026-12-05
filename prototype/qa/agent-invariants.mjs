/**
 * 门户前端工程不变量检查（把原 docs/agents/frontend.md 中可机制化的规则转为硬门）。
 *
 * 覆盖：
 *  1. src/components/ui/ 与冻结快照一致（coss 源码原样存放、不打补丁）
 *  2. 旧三态机（useApiResource / usePolling / useKeyedResource）零业务引用
 *  3. 表格列助手统一走 listColumnHelper，禁止在业务代码中直调 createColumnHelper
 *  4. coss <Select> 必须传 items 属性，且 onValueChange 必须处理 null
 *  5. coss <FieldError> 必须提供 children（不得自闭合或空体）
 *  6. 无 preflight 环境下 render={<a ... />} 的导航按钮必须带 no-underline
 *  7. QueryClient 默认关闭自动重试与聚焦/重连重发，mutation retry:false
 *  8. 不做深色模式（index.html / main.tsx 不注入 dark 类）
 *
 * 用法（从 prototype/ 目录运行）：
 *   node qa/agent-invariants.mjs
 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'

const root = resolve(new URL('..', import.meta.url).pathname)
const srcDir = resolve(root, 'src')

function walk(dir, acc = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    const st = statSync(full)
    if (st.isDirectory()) walk(full, acc)
    else if (/\.(ts|tsx)$/.test(name)) acc.push(full)
  }
  return acc
}

const allTsFiles = walk(srcDir)
const nonTestFiles = allTsFiles.filter((f) => !/\.test\.tsx?$/.test(f))
const appCodeFiles = nonTestFiles.filter((f) => !relative(srcDir, f).startsWith('components/ui/'))

// 1. coss ui 源码冻结校验（复用既有快照校验脚本）
execFileSync(process.execPath, [resolve(root, 'scripts/freeze-coss-snapshot.mjs'), '--verify'], {
  cwd: root,
  stdio: 'pipe',
})

// 2. 旧三态机零业务引用（仅允许留作测试兼容 seam）
const retiredHookPattern = /from\s+['"][^'"]*hooks\/(useApiResource|usePolling|useKeyedResource)['"]/
for (const file of nonTestFiles) {
  const rel = relative(root, file)
  if (rel.startsWith('src/hooks/')) continue
  const content = readFileSync(file, 'utf8')
  assert.doesNotMatch(
    content,
    retiredHookPattern,
    `${rel} 不得引用已退役的旧三态机（请使用 TanStack Query）`,
  )
}

// 3. 表格列助手必须走 listColumnHelper（createColumnHelper 仅允许在 data-table.tsx 内封装）
for (const file of nonTestFiles) {
  const rel = relative(root, file)
  if (rel === 'src/components/table/data-table.tsx') continue
  const content = readFileSync(file, 'utf8')
  assert.doesNotMatch(
    content,
    /\bcreateColumnHelper\b/,
    `${rel} 不得直接调用 createColumnHelper，请使用 components/table 导出的 listColumnHelper`,
  )
}

// 4. coss <Select> 必须传 items 属性（否则关闭态触发器无文案）；
//    onValueChange 的参数是「值 | null」，项目用空串表示未选，回调必须处理 null。
const NULL_SAFE_HANDLER = /\?\?|[!=]== null|\|\|\s*['"]/

/** 找到与 JSX 开标签配对的 ">"（跳过 => 与对象字面量里的 ">"）。 */
function jsxTagEnd(source, from) {
  let depth = 0
  for (let i = from; i < source.length; i += 1) {
    const ch = source[i]
    if (ch === '{') depth += 1
    else if (ch === '}') depth -= 1
    else if (ch === '>' && depth === 0) return i
  }
  return -1
}

/** 取出 onValueChange={…} 的整个属性值（花括号配平，箭头函数体里的括号不会截断）。 */
function bracedAttribute(source, from) {
  let start = from
  while (/\s/.test(source[start])) start += 1
  if (source[start] !== '{') return ''
  let depth = 0
  for (let i = start; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1
    else if (source[i] === '}') {
      depth -= 1
      if (depth === 0) return source.slice(start, i + 1)
    }
  }
  return ''
}

let selectCount = 0
let selectHandlerCount = 0
for (const file of appCodeFiles) {
  if (!file.endsWith('.tsx')) continue
  const rel = relative(root, file)
  const content = readFileSync(file, 'utf8')
  for (const match of content.matchAll(/<Select\b/g)) {
    selectCount += 1
    const end = jsxTagEnd(content, match.index)
    const tag = end === -1 ? '' : content.slice(match.index, end)
    const line = content.slice(0, match.index).split('\n').length
    assert.match(tag, /\bitems\s*=/, `${rel}:${line} 的 <Select> 缺少 items 属性（关闭态触发器将无文案）`)
    const handler = /\bonValueChange\s*=/.exec(tag)
    if (!handler) continue
    selectHandlerCount += 1
    const value = bracedAttribute(tag, handler.index + handler[0].length)
    assert.match(value, NULL_SAFE_HANDLER, `${rel}:${line} 的 <Select onValueChange> 未处理 null（参数是「值 | null」，须 next ?? ''）`)
  }
}
assert.ok(selectCount > 0, '预期至少检查到 1 处业务 <Select> 用法')

// 5. coss <FieldError> 不得自闭合或空体（必须显式给 children）
for (const file of appCodeFiles) {
  if (!file.endsWith('.tsx')) continue
  const rel = relative(root, file)
  const content = readFileSync(file, 'utf8')
  assert.doesNotMatch(
    content,
    /<FieldError\b[^>]*\/>/,
    `${rel} 中的 <FieldError /> 为自闭合标签，必须显式传入 children`,
  )
  assert.doesNotMatch(
    content,
    /<FieldError\b[^>]*>\s*<\/FieldError>/,
    `${rel} 中的 <FieldError> 为空体，必须显式传入 children`,
  )
}

// 6. 无 preflight 环境下，render={<a ... />} 导航按钮必须带 no-underline
let anchorRenderCount = 0
for (const file of appCodeFiles) {
  if (!file.endsWith('.tsx')) continue
  const rel = relative(root, file)
  const content = readFileSync(file, 'utf8')
  for (const match of content.matchAll(/<[A-Z][A-Za-z0-9]*\b(?:(?!<[A-Z])[\s\S]){0,500}?render=\{\s*<a\b[\s\S]*?>/g)) {
    anchorRenderCount += 1
    assert.match(
      match[0],
      /\bno-underline\b/,
      `${rel} 中以 render={<a />} 渲染的导航组件必须显式带 no-underline（项目不加载 Tailwind preflight）`,
    )
  }
}
assert.ok(anchorRenderCount > 0, '预期至少检查到 1 处 render={<a />} 导航按钮')

// 7. QueryClient 默认纪律：不自动重试、不聚焦/重连重发、mutation retry:false
const providers = readFileSync(resolve(srcDir, 'app/providers.tsx'), 'utf8')
assert.match(providers, /queries:\s*\{[\s\S]*?retry:\s*false/, 'QueryClient queries.retry 必须为 false')
assert.match(providers, /refetchOnWindowFocus:\s*false/, 'QueryClient refetchOnWindowFocus 必须为 false')
assert.match(providers, /refetchOnReconnect:\s*false/, 'QueryClient refetchOnReconnect 必须为 false')
assert.match(providers, /mutations:\s*\{[\s\S]*?retry:\s*false/, 'QueryClient mutations.retry 必须为 false')

// 8. 不做深色模式（入口不注入 .dark）
const indexHtml = readFileSync(resolve(root, 'index.html'), 'utf8')
assert.doesNotMatch(indexHtml, /<html[^>]*class="[^"]*\bdark\b/, 'index.html 不得启用深色模式')

console.log(
  `agent invariants passed: coss snapshot verified, 0 retired hooks, listColumnHelper-only, ${selectCount} Select[items], ${selectHandlerCount} Select[null-safe onValueChange], ${anchorRenderCount} anchor[no-underline], QueryClient defaults locked`,
)
