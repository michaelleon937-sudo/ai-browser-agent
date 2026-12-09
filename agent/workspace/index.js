// agent/workspace/index.js
// Tenant-isolated engineering workspace with bounded file access and an
// optional Docker-only test runner. No arbitrary shell input is accepted.

import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { config } from '../../config/index.js';
import { requireTenantId } from '../../browser/tenant-context.js';

const execFileAsync = promisify(execFile);
const BLOCKED_SEGMENTS = new Set([
  '.git', 'node_modules', '.ssh', '.aws', '.config', '.npm', '.cache',
  '.next', '.tmp', '.npm-cache', 'dist', 'build', 'secrets', 'private',
]);
const SECRET_NAMES = new Set([
  '.env', '.npmrc', '.netrc', '.git-credentials',
  'id_rsa', 'id_ed25519', 'credentials', 'credentials.json',
]);
const SECRET_EXTENSIONS = /\.(?:pem|key|p12|pfx|jks|keystore)$/i;
const CHECK_SCRIPTS = Object.freeze({
  unit: 'test',
  integration: 'test:integration',
  full: 'test:all',
  lint: 'lint',
  typecheck: 'typecheck',
  build: 'build',
});
const OUTPUT_LIMIT = 24 * 1024;

function isInside(root, target) {
  return target === root || target.startsWith(root + path.sep);
}

function isSecretName(name) {
  const lower = String(name).toLowerCase();
  if (lower === '.env.example') return false;
  return SECRET_NAMES.has(lower) ||
    /^\.env(?:\.|$)/i.test(lower) ||
    /^credentials(?:\..*)?$/i.test(lower) ||
    SECRET_EXTENSIONS.test(lower) ||
    /(?:^|[._-])secret(?:[._-]|$)/i.test(lower);
}

function isBlockedSegment(name) {
  return BLOCKED_SEGMENTS.has(String(name).toLowerCase()) || isSecretName(name);
}

function getTenantWorkspaceRoot() {
  const tenantId = requireTenantId();
  const configuredRoot = path.resolve(config.workspace.root);
  fs.mkdirSync(configuredRoot, { recursive: true, mode: 0o700 });
  const realRoot = fs.realpathSync(configuredRoot);
  const tenantKey = createHash('sha256').update(tenantId).digest('hex').slice(0, 32);
  const tenantPath = path.join(realRoot, tenantKey);
  fs.mkdirSync(tenantPath, { recursive: true, mode: 0o700 });
  const realTenantPath = fs.realpathSync(tenantPath);
  if (!isInside(realRoot, realTenantPath) || realTenantPath === realRoot) {
    throw new Error('Tenant workspace path escaped its configured root');
  }
  return realTenantPath;
}

function normalizeRelativePath(value, allowRoot = false) {
  const raw = value == null || value === '' ? (allowRoot ? '.' : '') : String(value);
  if (!raw || raw.includes('\0') || path.isAbsolute(raw) || /^[A-Za-z]:/.test(raw)) {
    throw new Error('Workspace paths must be relative paths inside the tenant workspace');
  }
  const normalized = path.posix.normalize(raw.replace(/\\/g, '/'));
  if (normalized === '.' && allowRoot) return [];
  if (normalized === '.' || normalized === '..' || normalized.startsWith('../')) {
    throw new Error('Workspace path traversal is not allowed');
  }
  const segments = normalized.split('/').filter(Boolean);
  if (segments.some((segment) => segment === '.' || segment === '..' || isBlockedSegment(segment))) {
    throw new Error('Workspace path contains a protected or sensitive segment');
  }
  return segments;
}

function resolveWorkspacePath(value, { allowRoot = false, createParents = false } = {}) {
  const root = getTenantWorkspaceRoot();
  const segments = normalizeRelativePath(value, allowRoot);
  const target = path.resolve(root, ...segments);
  if (!isInside(root, target)) throw new Error('Workspace path escaped tenant boundary');

  let cursor = root;
  for (let index = 0; index < segments.length; index += 1) {
    cursor = path.join(cursor, segments[index]);
    let stat;
    try {
      stat = fs.lstatSync(cursor);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      if (createParents && index < segments.length - 1) {
        fs.mkdirSync(cursor, { recursive: false, mode: 0o700 });
      }
      continue;
    }
    if (stat.isSymbolicLink()) throw new Error('Workspace symlinks are not allowed');
    if (index < segments.length - 1 && !stat.isDirectory()) {
      throw new Error('Workspace parent path is not a directory');
    }
  }
  return { root, target, relative: path.relative(root, target).split(path.sep).join('/') };
}

function safeTextBuffer(buffer) {
  if (buffer.includes(0)) throw new Error('Binary files cannot be read or searched through workspace tools');
  return buffer.toString('utf8');
}

function truncateOutput(value) {
  const text = String(value || '');
  return text.length > OUTPUT_LIMIT ? text.slice(0, OUTPUT_LIMIT) + '\n[output truncated]' : text;
}

function safeHostEnv(root) {
  const tmp = path.join(root, '.tmp');
  fs.mkdirSync(tmp, { recursive: true, mode: 0o700 });
  return {
    PATH: process.env.PATH || '',
    HOME: root,
    TMPDIR: tmp,
    TMP: tmp,
    TEMP: tmp,
    NODE_ENV: 'test',
    CI: '1',
    npm_config_audit: 'false',
    npm_config_fund: 'false',
    npm_config_update_notifier: 'false',
    npm_config_cache: path.join(tmp, 'npm-cache'),
    ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}),
  };
}

function buildDockerRunArgs(tenantRoot, image, scriptName) {
  if (tenantRoot.includes(',')) throw new Error('Workspace root contains a Docker mount delimiter');
  const uid = typeof process.getuid === 'function' ? process.getuid() : 1000;
  const gid = typeof process.getgid === 'function' ? process.getgid() : 1000;
  return [
    'run', '--rm', '--pull=never',
    '--network=none',
    '--read-only',
    '--cap-drop=ALL',
    '--security-opt=no-new-privileges',
    '--pids-limit=128',
    '--memory=1g',
    '--cpus=1',
    '--tmpfs', '/tmp:rw,nosuid,nodev,size=256m',
    '--mount', 'type=bind,src=' + tenantRoot + ',dst=/workspace,rw',
    '--workdir', '/workspace',
    '--user', String(uid) + ':' + String(gid),
    '-e', 'HOME=/tmp',
    '-e', 'NODE_ENV=test',
    '-e', 'CI=1',
    '-e', 'npm_config_audit=false',
    '-e', 'npm_config_fund=false',
    '-e', 'npm_config_cache=/tmp/npm-cache',
    image,
    'npm', 'run', scriptName,
  ];
}

async function runProcess(command, args, { cwd, env, timeoutMs, execFileImpl = execFile } = {}) {
  try {
    const { stdout, stderr } = await promisify(execFileImpl)(command, args, {
      cwd,
      env,
      shell: false,
      windowsHide: true,
      timeout: timeoutMs,
      maxBuffer: 1024 * 1024,
      encoding: 'utf8',
    });
    return {
      ok: true,
      status: 'PASSED',
      exitCode: 0,
      stdout: truncateOutput(stdout),
      stderr: truncateOutput(stderr),
    };
  } catch (error) {
    return {
      ok: false,
      status: error.killed || error.signal ? 'TIMEOUT' : 'FAILED',
      exitCode: Number.isInteger(error.code) ? error.code : Number.isInteger(error.status) ? error.status : 1,
      stdout: truncateOutput(error.stdout),
      stderr: truncateOutput(error.stderr || error.message),
    };
  }
}

export function listWorkspaceFiles({ path: relativePath = '.', limit = 100, depth = 3 } = {}) {
  const { target, relative } = resolveWorkspacePath(relativePath, { allowRoot: true });
  const maxResults = Math.max(1, Math.min(200, Number(limit) || 100));
  const maxDepth = Math.max(1, Math.min(6, Number(depth) || 3));
  const files = [];

  function walk(directory, prefix, currentDepth) {
    if (files.length >= maxResults || currentDepth > maxDepth) return;
    let entries = [];
    try { entries = fs.readdirSync(directory, { withFileTypes: true }); } catch { return; }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (files.length >= maxResults) break;
      if (entry.isSymbolicLink() || isBlockedSegment(entry.name)) continue;
      const absolute = path.join(directory, entry.name);
      const rel = prefix ? prefix + '/' + entry.name : entry.name;
      if (entry.isDirectory()) {
        files.push({ path: rel, type: 'directory' });
        walk(absolute, rel, currentDepth + 1);
      } else if (entry.isFile()) {
        const stat = fs.statSync(absolute);
        files.push({ path: rel, type: 'file', bytes: stat.size });
      }
    }
  }

  walk(target, relative === '.' ? '' : relative, 1);
  return { ok: true, count: files.length, files, truncated: files.length >= maxResults, tenantScoped: true };
}

export function readWorkspaceFile({ path: relativePath } = {}) {
  const { target, relative } = resolveWorkspacePath(relativePath);
  const stat = fs.lstatSync(target);
  if (stat.isSymbolicLink() || !stat.isFile()) throw new Error('Workspace path is not a regular file');
  if (stat.size > config.workspace.maxFileBytes) throw new Error('Workspace file exceeds the configured read limit');
  const buffer = fs.readFileSync(target);
  const content = safeTextBuffer(buffer);
  return {
    ok: true,
    path: relative,
    bytes: buffer.length,
    sha256: createHash('sha256').update(buffer).digest('hex'),
    content,
  };
}

export function writeWorkspaceFile({ path: relativePath, content } = {}) {
  if (typeof content !== 'string') throw new Error('Workspace file content must be a string');
  const buffer = Buffer.from(content, 'utf8');
  if (buffer.length > config.workspace.maxFileBytes) throw new Error('Workspace file exceeds the configured write limit');
  const { target, relative } = resolveWorkspacePath(relativePath, { createParents: true });
  try {
    const existing = fs.lstatSync(target);
    if (existing.isSymbolicLink() || !existing.isFile()) throw new Error('Workspace target must be a regular file');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const tempPath = path.join(path.dirname(target), '.workspace-tmp-' + randomUUID());
  try {
    fs.writeFileSync(tempPath, buffer, { flag: 'wx', mode: 0o600 });
    fs.renameSync(tempPath, target);
  } finally {
    try { fs.unlinkSync(tempPath); } catch {}
  }
  return {
    ok: true,
    status: 'SAVED',
    path: relative,
    bytes: buffer.length,
    sha256: createHash('sha256').update(buffer).digest('hex'),
    approvalRequired: true,
  };
}

export function searchWorkspaceFiles({ query, path: relativePath = '.', limit = 20 } = {}) {
  const needle = String(query || '').trim();
  if (!needle || needle.length > 200) throw new Error('Workspace search query must contain 1 to 200 characters');
  const { target, relative } = resolveWorkspacePath(relativePath, { allowRoot: true });
  const maxResults = Math.max(1, Math.min(50, config.workspace.maxSearchResults, Number(limit) || 20));
  const results = [];
  let scanned = 0;
  const maxScanned = Math.max(50, Math.min(1000, config.workspace.maxFiles));

  function walk(directory, prefix) {
    if (results.length >= maxResults || scanned >= maxScanned) return;
    let entries = [];
    try { entries = fs.readdirSync(directory, { withFileTypes: true }); } catch { return; }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (results.length >= maxResults || scanned >= maxScanned) break;
      if (entry.isSymbolicLink() || isBlockedSegment(entry.name)) continue;
      const absolute = path.join(directory, entry.name);
      const rel = prefix ? prefix + '/' + entry.name : entry.name;
      if (entry.isDirectory()) {
        walk(absolute, rel);
      } else if (entry.isFile()) {
        scanned += 1;
        const stat = fs.statSync(absolute);
        if (stat.size > config.workspace.maxFileBytes) continue;
        const buffer = fs.readFileSync(absolute);
        if (buffer.includes(0)) continue;
        const lines = buffer.toString('utf8').split(/\r?\n/);
        for (let index = 0; index < lines.length; index += 1) {
          if (lines[index].toLowerCase().includes(needle.toLowerCase())) {
            results.push({ path: rel, line: index + 1, excerpt: lines[index].slice(0, 400) });
            if (results.length >= maxResults) break;
          }
        }
      }
    }
  }

  walk(target, relative === '.' ? '' : relative);
  return { ok: true, query: needle, count: results.length, results, scannedFiles: scanned, truncated: results.length >= maxResults || scanned >= maxScanned };
}

export async function runWorkspaceCheck({ check, file } = {}, { execFileImpl = execFile } = {}) {
  const name = String(check || '').trim().toLowerCase();
  const root = getTenantWorkspaceRoot();
  const env = safeHostEnv(root);
  const timeoutMs = config.workspace.checkTimeoutMs;

  if (name === 'syntax') {
    const { target, relative } = resolveWorkspacePath(file);
    const extension = path.extname(target).toLowerCase();
    if (!['.js', '.mjs', '.cjs'].includes(extension)) {
      throw new Error('Syntax checks accept only .js, .mjs or .cjs files');
    }

    // Node's --check on an ambiguous .js path can report success without
    // parsing the file. Copy it to an explicit module extension so the parser
    // mode is deterministic and matches the nearest package.json type.
    let moduleType = extension === '.mjs' ? 'module' : 'commonjs';
    if (extension === '.js') {
      let directory = path.dirname(target);
      while (isInside(root, directory)) {
        const packagePath = path.join(directory, 'package.json');
        try {
          const packageStat = fs.lstatSync(packagePath);
          if (packageStat.isSymbolicLink() || !packageStat.isFile()) {
            throw new Error('Workspace package.json must be a regular file');
          }
          const packageJson = JSON.parse(fs.readFileSync(packagePath, 'utf8'));
          moduleType = packageJson.type === 'module' ? 'module' : 'commonjs';
          break;
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
        }
        if (directory === root) break;
        directory = path.dirname(directory);
      }
    }

    const checkExtension = moduleType === 'module' ? '.mjs' : '.cjs';
    const checkPath = path.join(root, '.tmp', 'syntax-' + randomUUID() + checkExtension);
    try {
      fs.writeFileSync(checkPath, fs.readFileSync(target), { flag: 'wx', mode: 0o600 });
      const result = await runProcess(process.execPath, ['--check', checkPath], {
        cwd: root, env, timeoutMs, execFileImpl,
      });
      return {
        ...result,
        stdout: result.stdout.replaceAll(checkPath, target),
        stderr: result.stderr.replaceAll(checkPath, target),
        check: name,
        file: relative,
        execution: { shell: false, tenantScoped: true, codeExecuted: false },
      };
    } finally {
      try { fs.unlinkSync(checkPath); } catch {}
    }
  }

  if (name === 'git-diff') {
    let gitStat;
    try { gitStat = fs.lstatSync(path.join(root, '.git')); } catch (error) {
      if (error.code === 'ENOENT') return { ok: false, status: 'BLOCKED', reason: 'NOT_A_GIT_REPOSITORY', check: name };
      throw error;
    }
    if (gitStat.isSymbolicLink() || (!gitStat.isDirectory() && !gitStat.isFile())) {
      throw new Error('Workspace .git entry must not be a symlink');
    }
    const result = await runProcess('git', ['diff', '--check'], {
      cwd: root, env, timeoutMs, execFileImpl,
    });
    return { ...result, check: name, execution: { shell: false, tenantScoped: true, codeExecuted: false } };
  }

  const scriptName = CHECK_SCRIPTS[name];
  if (!scriptName) throw new Error('Unsupported workspace check. Allowed: syntax, git-diff, unit, integration, full, lint, typecheck, build');
  if (config.workspace.sandboxMode !== 'docker') {
    return {
      ok: false,
      status: 'BLOCKED',
      reason: 'DOCKER_SANDBOX_DISABLED',
      check: name,
      message: 'Set WORKSPACE_SANDBOX_MODE=docker in the isolated Preview environment and preload the configured image to enable test execution.',
      execution: { shell: false, tenantScoped: true, networkIsolation: 'not-run' },
    };
  }
  if (typeof process.getuid === 'function' && process.getuid() === 0) {
    return {
      ok: false,
      status: 'BLOCKED',
      reason: 'DOCKER_RUNNER_HOST_IS_ROOT',
      check: name,
      message: 'Run the agent service as a non-root user before enabling Docker test execution.',
    };
  }

  const { target: packagePath } = resolveWorkspacePath('package.json');
  let packageStat;
  try { packageStat = fs.lstatSync(packagePath); } catch (error) {
    if (error.code === 'ENOENT') throw new Error('Workspace has no package.json');
    throw error;
  }
  if (packageStat.isSymbolicLink() || !packageStat.isFile()) {
    throw new Error('Workspace package.json must be a regular file, not a symlink');
  }
  const packageJson = JSON.parse(fs.readFileSync(packagePath, 'utf8'));
  const scripts = packageJson.scripts || {};
  if (typeof scripts[scriptName] !== 'string' || !scripts[scriptName].trim()) {
    throw new Error('Workspace package.json does not define the allowlisted script: ' + scriptName);
  }
  if (scripts['pre' + scriptName] || scripts['post' + scriptName]) {
    throw new Error('Pre/post lifecycle hooks are not permitted for workspace verification scripts');
  }

  const image = config.workspace.dockerImage;
  try {
    const imageResult = await runProcess('docker', ['image', 'inspect', image], {
      cwd: root, env, timeoutMs: 10_000, execFileImpl,
    });
    if (!imageResult.ok) throw new Error('Docker image is not preloaded');
  } catch {
    return {
      ok: false,
      status: 'BLOCKED',
      reason: 'DOCKER_SANDBOX_UNAVAILABLE',
      check: name,
      image,
      message: 'Docker and the configured image must already be available; image pulling is disabled.',
    };
  }

  const args = buildDockerRunArgs(root, image, scriptName);
  const result = await runProcess('docker', args, {
    cwd: root, env, timeoutMs, execFileImpl,
  });
  return {
    ...result,
    check: name,
    image,
    execution: {
      sandbox: 'docker',
      network: 'none',
      rootFilesystem: 'read-only',
      tenantWorkspaceMount: 'read-write',
      capabilities: 'dropped',
      noNewPrivileges: true,
      shell: false,
    },
    approvalRequired: true,
  };
}

export const __testing = Object.freeze({
  getTenantWorkspaceRoot,
  isSecretName,
  buildDockerRunArgs,
});
