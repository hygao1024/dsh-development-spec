import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, test } from 'node:test'
import { renderChangeScope } from '../scripts/change-scope.mjs'

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const scriptPath = join(repositoryRoot, 'scripts/change-scope.mjs')
const temporaryRoots = []

afterEach(() => {
  for (const root of temporaryRoots.splice(0)) rmSync(root, { recursive: true, force: true })
})

function git(cwd, args, input) {
  return execFileSync('git', ['-C', cwd, ...args], {
    encoding: 'utf8',
    env: { ...process.env, LANG: 'C', LC_ALL: 'C' },
    input,
    stdio: ['pipe', 'pipe', 'pipe']
  }).trim()
}

function gitBytes(cwd, args, input) {
  return execFileSync('git', ['-C', cwd, ...args], {
    env: { ...process.env, LANG: 'C', LC_ALL: 'C' },
    input,
    stdio: ['pipe', 'pipe', 'pipe']
  })
}

function write(path, content, mode) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, content, mode === undefined ? undefined : { mode })
}

function fixture(worktreeName = 'worktree') {
  const container = mkdtempSync(join(tmpdir(), 'workflow-change-scope-'))
  temporaryRoots.push(container)
  const origin = join(container, 'origin.git')
  const root = join(container, worktreeName)
  const hooks = join(container, 'hooks')
  mkdirSync(hooks)
  git(container, ['init', '--bare', '--initial-branch=master', origin])
  git(container, ['init', '--initial-branch=master', root])
  git(root, ['config', 'user.email', 'change-scope@example.com'])
  git(root, ['config', 'user.name', 'Change Scope Tests'])
  git(root, ['config', 'commit.gpgsign', 'false'])
  git(root, ['config', 'core.hooksPath', hooks])
  write(join(root, 'README.md'), '# Fixture\n')
  git(root, ['add', 'README.md'])
  git(root, ['commit', '-m', 'initial'])
  git(root, ['remote', 'add', 'origin', origin])
  git(root, ['push', '--set-upstream', 'origin', 'master'])
  return { container, root }
}

function commit(root, path, content) {
  write(join(root, path), content)
  git(root, ['add', '--', path])
  git(root, ['commit', '-m', `add ${path}`])
  return git(root, ['rev-parse', 'HEAD'])
}

function invoke(root, args) {
  return renderChangeScope(args, root)
}

function report(root, base, head) {
  const args = ['--base', base]
  if (head !== undefined) args.push('--head', head)
  return JSON.parse(invoke(root, args))
}

function repositoryState(root) {
  return {
    status: git(root, ['status', '--porcelain=v2', '--branch', '-z']),
    head: git(root, ['rev-parse', 'HEAD']),
    refs: git(root, ['for-each-ref', '--format=%(refname) %(objectname)']),
    index: readFileSync(join(root, '.git/index')).toString('base64'),
    config: readFileSync(join(root, '.git/config')).toString('base64')
  }
}

test('change-scope 在新分支首次推送前后使用显式 base', { timeout: 20_000 }, () => {
  const { root } = fixture()
  git(root, ['switch', '-c', 'feature'])
  git(root, ['branch', '--set-upstream-to=origin/master'])
  const headSha = commit(root, 'feature.txt', 'feature\n')

  const fresh = report(root, 'origin/master')
  assert.equal(realpathSync.native(fresh.repositoryRoot), realpathSync.native(root))
  assert.deepEqual(fresh.resolved, {
    baseSha: git(root, ['rev-parse', 'origin/master']),
    headSha,
    mergeBaseSha: git(root, ['rev-parse', 'origin/master'])
  })
  assert.deepEqual(fresh.paths, { committed: ['feature.txt'], staged: [], unstaged: [], untracked: [] })
  assert.equal(git(root, ['for-each-ref', '--format=%(refname)', 'refs/remotes/origin/feature']), '')

  git(root, ['push', '--set-upstream', 'origin', 'feature'])
  assert.deepEqual(report(root, 'origin/master').paths.committed, ['feature.txt'])
})

test('change-scope 保留 worktree 路径末尾空格', { skip: process.platform === 'win32' }, () => {
  const { root } = fixture('worktree ')
  const result = report(root, 'HEAD')

  assert.equal(realpathSync.native(result.repositoryRoot), realpathSync.native(root))
  assert.deepEqual(result.paths, { committed: [], staged: [], unstaged: [], untracked: [] })
})

test('change-scope 报告 stacked base 上的精确 head 且脏路径属于当前 worktree', () => {
  const { root } = fixture()
  git(root, ['switch', '-c', 'foundation'])
  const baseSha = commit(root, 'foundation.txt', 'foundation\n')
  git(root, ['switch', '-c', 'topic'])
  const headSha = commit(root, 'topic.txt', 'topic\n')
  commit(root, 'later.txt', 'later\n')
  write(join(root, 'current-worktree.txt'), 'current worktree\n')

  const result = report(root, 'foundation', headSha)
  assert.deepEqual(result.input, { base: 'foundation', head: headSha })
  assert.deepEqual(result.resolved, { baseSha, headSha, mergeBaseSha: baseSha })
  assert.deepEqual(result.paths.committed, ['topic.txt'])
  assert.deepEqual(result.paths.untracked, ['current-worktree.txt'])
})

test('change-scope 独立报告四类路径且不修改 Git 状态', () => {
  const { root } = fixture()
  commit(root, 'unstaged.txt', 'before\n')
  const baseSha = git(root, ['rev-parse', 'HEAD'])
  commit(root, 'committed.txt', 'committed\n')
  write(join(root, 'staged.txt'), 'staged\n')
  write(join(root, 'mixed.txt'), 'staged part\n')
  git(root, ['add', 'staged.txt', 'mixed.txt'])
  write(join(root, 'mixed.txt'), 'staged part\nunstaged part\n')
  write(join(root, 'unstaged.txt'), 'unstaged\n')
  write(join(root, 'space name.txt'), 'untracked\n')
  const before = repositoryState(root)

  const result = report(root, baseSha)

  assert.deepEqual(result.paths, {
    committed: ['committed.txt'],
    staged: ['mixed.txt', 'staged.txt'],
    unstaged: ['mixed.txt', 'unstaged.txt'],
    untracked: ['space name.txt']
  })
  assert.deepEqual(repositoryState(root), before)
})

test('change-scope 不执行已配置的 filesystem monitor', { skip: process.platform === 'win32' }, () => {
  const { container, root } = fixture()
  const monitor = join(container, 'fsmonitor.sh')
  const sideEffect = `${monitor}.ran`
  write(monitor, '#!/bin/sh\ntouch "$0.ran"\n', 0o755)
  git(root, ['config', 'core.fsmonitor', monitor])

  assert.deepEqual(report(root, 'HEAD').paths, {
    committed: [],
    staged: [],
    unstaged: [],
    untracked: []
  })
  assert.equal(existsSync(sideEffect), false)
})

test('change-scope 拒绝不同的非 UTF-8 Git 路径', { skip: process.platform === 'win32' }, () => {
  const { root } = fixture()
  const blobSha = git(root, ['hash-object', '-w', '--stdin'], 'content')
  const entry = Buffer.from(`100644 ${blobSha}\t`, 'ascii')
  const firstPath = Buffer.from([0x80])
  const secondPath = Buffer.from([0x81])
  gitBytes(root, ['update-index', '-z', '--index-info'], Buffer.concat([
    entry,
    firstPath,
    Buffer.from([0]),
    entry,
    secondPath,
    Buffer.from([0])
  ]))
  assert.deepEqual(
    gitBytes(root, ['diff', '--cached', '--name-only', '-z', '--']),
    Buffer.concat([firstPath, Buffer.from([0]), secondPath, Buffer.from([0])])
  )
  assert.throws(
    () => renderChangeScope(['--base', 'HEAD'], root),
    /cannot inspect staged paths: Git path 1 is not valid UTF-8/u
  )
})

test('change-scope 拒绝缺失、歧义和非 commit ref', () => {
  const { root } = fixture()
  git(root, ['branch', 'collision'])
  git(root, ['tag', 'collision'])
  write(join(root, 'blob.txt'), 'blob\n')
  const blobSha = git(root, ['hash-object', '-w', 'blob.txt'])
  git(root, ['tag', 'blob-ref', blobSha])

  for (const { args, message } of [
    { args: ['--base', 'missing'], message: /base ref .* does not resolve to a commit/u },
    { args: ['--base', 'collision'], message: /base ref .* is ambiguous/u },
    { args: ['--base', 'blob-ref'], message: /base ref .* does not resolve to a commit/u },
    { args: ['--base', 'HEAD', '--head', 'missing'], message: /head ref .* does not resolve to a commit/u }
  ]) {
    assert.throws(() => renderChangeScope(args, root), message)
  }
})

test('change-scope 输出确定且带版本', () => {
  const { root } = fixture()
  git(root, ['switch', '-c', 'format'])
  commit(root, 'zeta.txt', 'zeta\n')
  commit(root, 'alpha.txt', 'alpha\n')

  const json = invoke(root, ['--base', 'origin/master'])
  const repeatedJson = invoke(root, ['--base', 'origin/master'])
  const result = JSON.parse(json)

  assert.equal(json, repeatedJson)
  assert.equal(result.formatVersion, 1)
  assert.deepEqual(result.paths.committed, ['alpha.txt', 'zeta.txt'])
})

test('change-scope CLI 报告 ref 错误', () => {
  const { root } = fixture()
  const failure = spawnSync(process.execPath, [scriptPath, '--base', 'missing'], {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe']
  })
  assert.equal(failure.status, 1)
  assert.match(failure.stderr, /does not resolve to a commit/u)
})
