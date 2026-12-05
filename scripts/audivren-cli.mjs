#!/usr/bin/env node
/**
 * Audivren Developer & Coding-Agent CLI
 *
 * Machine-readable JSON subcommands for inspecting, auditing, validating,
 * compiling, and scaffolding Audivren audio projects without launching Studio.
 */
import { access, cp, lstat, mkdir, mkdtemp, readdir, rm, readFile, writeFile } from 'node:fs/promises';
import { existsSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
import { request as httpRequest } from 'node:http';
import { build } from 'esbuild';
import { dirname, relative, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function printJson(payload, exitCode = 0) {
  process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
  if (exitCode !== 0) process.exitCode = exitCode;
}

function analyzeProject(project, file) {
  const result = runRustBinary('audivren-compiler', 'audivren-compiler', ['--preflight', resolve(file)]);
  if (result.error) throw result.error;
  const report = JSON.parse(result.stdout || '{"ok":false}');
  if (!report.ok) throw new Error(report.error?.code ?? result.stderr?.trim() ?? 'PREFLIGHT_FAILED');
  const counts = Object.fromEntries(['assets', 'sounds', 'events', 'params', 'buses', 'banks'].map((k) => [k, project[k].length]));
  counts.registryEntries = project.registry.entries.length;
  counts.tombstones = project.registry.entries.filter((r) => r.deleted).length;
  const unwiredNodes = project.events.flatMap((event) => event.actions.flatMap((a, actionIndex) =>
    a.unwired ? [{ event: event.uniqueName, actionIndex, op: a.op }] : []));
  return { ...report.value, schemaVersion: project.schemaVersion, projectId: project.projectId,
    sampleRateHz: project.settings.sampleRateHz, counts, unwiredNodes };
}

function runRustBinary(binName, cargoPkg, args) {
  const debugBin = resolve(REPO_ROOT, 'target', 'debug', binName);
  const releaseBin = resolve(REPO_ROOT, 'target', 'release', binName);
  const bin = [debugBin,releaseBin].filter(existsSync).sort((a,b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];
  if (bin) {
    return spawnSync(bin, args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  }
  return spawnSync(
    process.execPath,
    [resolve(REPO_ROOT, 'scripts', 'rust.mjs'), 'run', '--quiet', '-p', cargoPkg, '--locked', '--', ...args],
    { encoding: 'utf8', cwd: REPO_ROOT, maxBuffer: 32 * 1024 * 1024 },
  );
}

async function cmdInspect(fileArg) {
  if (!fileArg) {
    printJson({ ok: false, error: 'Usage: audivren inspect <project.audivren.json>' }, 2);
    return;
  }
  const project = JSON.parse(await readFile(resolve(fileArg), 'utf8'));
  printJson({ ok: true, file: fileArg, summary: analyzeProject(project, fileArg) });
}

async function cmdAudit(fileArg) {
  if (!fileArg) {
    printJson({ ok: false, error: 'Usage: audivren audit <project.audivren.json>' }, 2);
    return;
  }
  const absPath = resolve(fileArg);
  const projectDir = dirname(absPath);
  const project = JSON.parse(await readFile(absPath, 'utf8'));
  const summary = analyzeProject(project, fileArg);

  const missingSourceFiles = [];
  for (const asset of project.assets ?? []) {
    if (!asset.path) continue;
    const candidate = resolve(projectDir, asset.path);
    try {
      await access(candidate);
    } catch {
      missingSourceFiles.push({ uuid: asset.uuid, path: asset.path });
    }
  }

  const errors = [];
  const warnings = [];
  for (const bank of summary.banks) {
    if (bank.overBudget) {
      errors.push({ code: 'BANK_OVER_BUDGET', bank: bank.name, usedBytes: bank.residentPcmBytes, budgetBytes: bank.budgetBytes });
    } else if (bank.utilization >= 0.85) {
      warnings.push({ code: 'BANK_BUDGET_HIGH', bank: bank.name, utilization: bank.utilization });
    }
  }
  for (const item of summary.prohibitedLicenses) {
    errors.push({ code: 'PROHIBITED_LICENSE', ...item });
  }
  for (const item of summary.unreviewedLicenses) {
    errors.push({ code: 'UNREVIEWED_LICENSE', ...item });
  }
  for (const item of summary.unusedAssets) {
    warnings.push({ code: 'UNUSED_ASSET', ...item });
  }
  for (const item of summary.unwiredNodes) {
    warnings.push({ code: 'UNWIRED_BLUEPRINT_NODE', ...item });
  }
  if (missingSourceFiles.length > 0) {
    warnings.push({
      code: 'MISSING_SOURCE_FILES_RELATIVE_TO_PROJECT',
      count: missingSourceFiles.length,
      samples: missingSourceFiles.slice(0, 10),
    });
  }

  printJson(
    {
      ok: errors.length === 0,
      file: fileArg,
      errorCount: errors.length,
      warningCount: warnings.length,
      errors,
      warnings,
      banks: summary.banks,
    },
    errors.length === 0 ? 0 : 2,
  );
}

async function cmdValidate(kind, fileArg) {
  if (!kind || !fileArg || !['project', 'manifest', 'bank'].includes(kind)) {
    printJson({ ok: false, error: 'Usage: audivren validate <project|manifest|bank> <file.json>' }, 2);
    return;
  }
  const result = runRustBinary('audivren-project', 'audivren-project', [kind, resolve(fileArg)]);
  const out = (result.stdout || '').trim();
  const err = (result.stderr || '').trim();
  if (out) {
    process.stdout.write(`${out}\n`);
  } else {
    printJson({ ok: false, error: err || 'Validator failed with no output' });
  }
  process.exitCode = result.status ?? 1;
}

async function cmdBuild(args) {
  const fileArg = args[0];
  if (!fileArg) {
    printJson({ ok: false, error: 'Usage: audivren build <project.audivren.json> [--codec opus|pcm] [--bitrate 192|256|320]' }, 2);
    return;
  }
  const absProject = resolve(fileArg);
  const projectRoot = dirname(absProject);
  const relProject = relative(projectRoot, absProject) || 'project.audivren.json';

  let codec;
  let bitrateKbps;
  for (let i = 1; i < args.length; i++) {
    if (args[i] === '--codec' && args[i + 1]) codec = args[++i];
    else if (args[i] === '--bitrate' && args[i + 1]) bitrateKbps = Number(args[++i]);
  }

  const cliArgs = [projectRoot, relProject];
  let optionsDir, result;
  try {
    if (codec || bitrateKbps !== undefined) {
      if ((codec && !['pcm','opus'].includes(codec)) || (bitrateKbps !== undefined && !Number.isInteger(bitrateKbps))) {
        throw new Error('INVALID_BUILD_OPTIONS');
      }
      optionsDir = await mkdtemp(resolve(projectRoot,'.audivren-cli-'));
      const path = resolve(optionsDir, 'options.json');
      await writeFile(path, JSON.stringify({codec,bitrateKbps}));
      cliArgs.push(relative(projectRoot,path));
    }
    result = runRustBinary('audivren-compiler', 'audivren-compiler', cliArgs);
  } finally {
    if (optionsDir) await rm(optionsDir,{recursive:true,force:true});
  }
  const out = (result.stdout || '').trim();
  const err = (result.stderr || '').trim();
  if (out) process.stdout.write(`${out}\n`);
  else {
    // Rust keeps its failure envelope on stderr. CLI consumers read one JSON value on stdout.
    const lastLine = err.split('\n').at(-1);
    let failure;
    try { failure = JSON.parse(lastLine); } catch { /* process or Cargo diagnostic */ }
    printJson(failure?.ok === false ? failure : { ok: false, error: result.error?.message ?? (err || 'BUILD_FAILED') });
  }
  process.exitCode = result.status ?? 1;
}

async function bundleExample(entry, output, filename) {
  await build({entryPoints:[resolve(REPO_ROOT,entry)], tsconfig:resolve(REPO_ROOT,'tsconfig.tests.json'),
    outfile:resolve(output,filename),bundle:true,minify:true,format:'esm',target:'es2022'});
  await cp(resolve(REPO_ROOT,'LICENSE'),resolve(output,'AUDIVREN-LICENSE.txt'));
  await cp(resolve(REPO_ROOT,'docs/third-party/RUNTIME_NOTICES.txt'),resolve(output,'RUNTIME_NOTICES.txt'));
}

async function cmdScaffold(target, destDir) {
  if (!target || !destDir || !['web', 'godot'].includes(target)) {
    printJson({ ok: false, error: 'Usage: audivren scaffold <web|godot> <targetDir>' }, 2);
    return;
  }
  const outDir = resolve(destDir);
  await mkdir(outDir, { recursive: true });

  if (target === 'godot') {
    const srcAddon = resolve(REPO_ROOT, 'adapters', 'godot', 'addons', 'audivren');
    const dstAddon = resolve(outDir, 'addons', 'audivren');
    await cp(srcAddon, dstAddon, { recursive: true });
    await bundleExample('adapters/godot/web/bridge.js',outDir,'audivren-bridge.js');
    printJson({
      ok: true,
      target: 'godot',
      written: ['audivren-bridge.js', 'AUDIVREN-LICENSE.txt', 'RUNTIME_NOTICES.txt', 'addons/audivren/plugin.cfg', 'addons/audivren/plugin.gd', 'addons/audivren/audivren_runtime.gd', 'addons/audivren/audivren_emitter_3d.gd', 'addons/audivren/audivren_listener_3d.gd'],
      nextStep: 'Enable Audivren Runtime in Project -> Project Settings -> Plugins, then load your compiled manifest.json.',
    });
    return;
  }

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Audivren Web Starter</title>
  <style>
    body { font-family: system-ui, sans-serif; background: #0f1116; color: #f1f5f9; padding: 24px; }
    button { padding: 10px 16px; border-radius: 8px; border: 1px solid #334155; background: #1e293b; color: #fff; cursor: pointer; margin-right: 8px; }
    pre { background: #161b26; padding: 12px; border-radius: 8px; overflow: auto; }
  </style>
</head>
<body>
  <h1>Audivren Web Starter</h1>
  <p>Place your compiled <code>manifest.json</code>, <code>banks/</code>, and <code>media/</code> next to this page.</p>
  <button id="unlock">1. Unlock &amp; Load Bank</button>
  <button id="play" disabled>2. Post Event</button>
  <button id="release" disabled>Release Audio</button>
  <pre id="log">Idle</pre>
  <script type="module" src="./main.js"></script>
</body>
</html>
`;

  const readme = `# Audivren Web Starter

1. Compile your project with Audivren Studio or \`npm run audivren -- build <project.audivren.json>\`.
2. Copy compiled \`manifest.json\`, \`banks/\`, and \`media/\` into this folder.
3. Serve the generated bundle via any static 200-only HTTPS host (no Range/206 or COOP/COEP headers required).
4. Open Audivren Studio -> Profiler while running on the same origin to view live BroadcastChannel telemetry.
`;

  await writeFile(resolve(outDir, 'index.html'), html, 'utf8');
  await bundleExample('examples/web-starter/main.js', outDir, 'main.js');
  await writeFile(resolve(outDir, 'README.md'), readme, 'utf8');
  printJson({
    ok: true,
    target: 'web',
    written: ['index.html', 'main.js', 'README.md', 'AUDIVREN-LICENSE.txt', 'RUNTIME_NOTICES.txt'],
  });
}

function cmdSchema() {
  printJson({
    ok: true,
    schemaVersion: 1,
    schemaPath: 'packages/contracts/schema/protocol.schema.json',
    docs: {
      sdkQuickstart: 'docs/SDK_QUICKSTART.md',
      codingAgentGuide: 'docs/CODING_AGENT_GUIDE.md',
      publicProtocol: 'docs/PUBLIC_PROTOCOL.md',
      godotAddon: 'adapters/godot/README.md',
    },
    runtimeEntries: [
      '@audivren/runtime-web',
      '@audivren/runtime-web/spatial',
      '@audivren/runtime-web/managed',
      '@audivren/runtime-web/music',
      '@audivren/runtime-web/standard',
      '@audivren/runtime-web/standard-spatial',
      '@audivren/runtime-web/standard-media',
      '@audivren/runtime-web/standard-spatial-media',
      '@audivren/adapter-three',
      '@audivren/host-web',
    ],
    criticalInvariants: [
      'Every project object UUID must be registered in project.registry.entries with a unique non-zero uint32 id; deleted entries stay as tombstones (deleted: true) and IDs are never reused.',
      'Arrays like event.actions, container.children, switch.branches, bank.entryEvents require minItems: 1 where specified in protocol.schema.json.',
      'RTPC curves must have >= 2 points with strictly increasing inputs inside [range.min, range.max].',
      'Media playbackMode assets cannot be inside multi-child containers, cannot use dynamic pitch/filter RTPCs, and a Media event must only have a single play action.',
      'Event action fields unwired and after are mutually exclusive; Studio blueprint nodes use after:{index} for wiring and unwired:true for disconnected draft nodes.',
      'Web runtime requires zero COOP/COEP headers, zero Range/206 responses, zero WASM, and zero runtime network auth.',
    ],
  });
}

const aapiEndpoint = /^http:\/\/127\.0\.0\.1:(\d{1,5})\/aapi\/v1$/;
const aapiToken = /^[a-f0-9]{64}$/;
const aapiEntry = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.json$/;

function validAapiEndpoint(endpoint) {
  const match = typeof endpoint === 'string' && aapiEndpoint.exec(endpoint);
  return match && Number(match[1]) >= 1024 && Number(match[1]) <= 65535;
}

function postAapi(url, token, data, timeout, responseLimit) {
  const body = JSON.stringify(data);
  return new Promise((done, fail) => {
    const request = httpRequest(url, {
      method: 'POST',
      agent: false,
      signal: AbortSignal.timeout(timeout),
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
    }, async (response) => {
      try {
        const chunks = [];
        let size = 0;
        for await (const chunk of response) {
          size += chunk.length;
          if (size > responseLimit) throw new Error('AAPI_RESPONSE_TOO_LARGE');
          chunks.push(chunk);
        }
        done({ status: response.statusCode, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) });
      } catch (error) {
        fail(error);
      }
    });
    request.on('error', fail);
    request.end(body);
  });
}

async function localAapiGrant(method) {
  const directories = {
    darwin: resolve(homedir(), 'Library', 'Application Support'),
    win32: process.env.LOCALAPPDATA,
    linux: process.env.XDG_DATA_HOME || resolve(homedir(), '.local', 'share'),
  };
  const root = directories[process.platform];
  const registry = process.env.AUDIVREN_AAPI_REGISTRY || (root && resolve(root, 'com.astresonic.audivren.studio', 'aapi'));
  const isPrivate = (status) => !process.getuid || (status.uid === process.getuid() && (status.mode & 0o077) === 0);
  const directory = registry && await lstat(registry).catch(() => undefined);
  if (!directory?.isDirectory() || !isPrivate(directory)) throw new Error('AAPI_STUDIO_UNAVAILABLE');

  const entries = [];
  for (const name of await readdir(registry)) {
    if (!aapiEntry.test(name)) continue;
    const file = resolve(registry, name);
    const status = await lstat(file).catch(() => undefined);
    if (status?.isFile() && status.size <= 1024 && isPrivate(status)) entries.push({ file, name, time: status.mtimeMs });
  }
  entries.sort((left, right) => right.time - left.time);
  const label = process.env.AUDIVREN_AAPI_CLIENT_NAME?.trim() || 'Audivren CLI';
  const write = ['edit.apply', 'project.save', 'build.start', 'build.cancel'].includes(method);
  for (const { file, name } of entries.slice(0, 32)) {
    const entry = await readFile(file, 'utf8').then(JSON.parse).catch(() => undefined);
    if (entry?.version !== 1 || entry.sessionId + '.json' !== name ||
        !validAapiEndpoint(entry.endpoint) || !aapiToken.test(entry.registrationToken ?? '')) continue;
    const clientId = createHash('sha256')
      .update(JSON.stringify(['audivren-cli', entry.registrationToken, label, write]))
      .digest('hex').slice(0, 32);
    const response = await postAapi(entry.endpoint + '/connect', entry.registrationToken,
      { sessionId: entry.sessionId, clientId, label, write }, 2000, 4096).catch(() => undefined);
    if (!response || response.status === 401 || response.status === 404) continue;
    const receipt = response.body;
    if (response.status !== 200 || !aapiToken.test(receipt?.token ?? '')) {
      throw new Error(receipt?.error?.code ?? 'AAPI_CONNECTION_FAILED');
    }
    return { base: entry.endpoint, token: receipt.token };
  }
  throw new Error('AAPI_STUDIO_UNAVAILABLE');
}

async function cmdAapi(method, paramsFile) {
  if (!method || !/^[a-z]+\.[a-z]+$/i.test(method)) throw new Error('Usage: audivren aapi <method> [params.json]');
  const params = paramsFile ? JSON.parse(await readFile(paramsFile, 'utf8')) : {};
  const endpoint = process.env.AUDIVREN_AAPI_URL?.replace(/\/$/, '');
  const explicitToken = process.env.AUDIVREN_AAPI_TOKEN;
  if ((endpoint || explicitToken) && (!validAapiEndpoint(endpoint) || !aapiToken.test(explicitToken ?? ''))) {
    throw new Error('Supply both AUDIVREN_AAPI_URL and AUDIVREN_AAPI_TOKEN for a manual connection.');
  }
  const { base, token } = endpoint ? { base: endpoint, token: explicitToken } : await localAapiGrant(method);
  const { status, body } = await postAapi(base + '/rpc', token,
    { jsonrpc: '2.0', id: 'audivren-cli', method, params }, 35000, 32 * 1024 * 1024);
  printJson(body, status === 200 && body && !body.error ? 0 : 1);
}

function cmdHelp() {
  printJson({
    ok: true,
    name: 'audivren-cli',
    usage: 'npm run audivren -- <command> [args]',
    commands: {
      'inspect <project.audivren.json>': 'Print structured counts, per-Bank PCM closure, unused assets, and unwired nodes.',
      'audit <project.audivren.json>': 'Audit Bank budgets, prohibited/unreviewed licenses, unused assets, unwired nodes, and missing source files. Exits 2 on blocking errors.',
      'validate <project|manifest|bank> <file.json>': 'Validate document strictly with Rust audivren-project validator.',
      'build <project.audivren.json> [--codec opus|pcm] [--bitrate 192|256|320]': 'Compile project to static 200-only manifest, banks, and audio via Rust audivren-compiler.',
      'scaffold <web|godot> <targetDir>': 'Generate starter Web runtime integration or copy Godot 4 addons/audivren/ runtime plugin.',
      'aapi <method> [params.json]': 'Call the live Studio AAPI using environment credentials.',
      schema: 'Print v1 protocol schema path, runtime entry points, and Coding Agent authoring invariants.',
    },
  });
}

const [, , cmd, ...rest] = process.argv;
try {
  switch (cmd) {
    case 'aapi':
      await cmdAapi(rest[0], rest[1]);
      break;
    case 'inspect':
      await cmdInspect(rest[0]);
      break;
    case 'audit':
      await cmdAudit(rest[0]);
      break;
    case 'validate':
      await cmdValidate(rest[0], rest[1]);
      break;
    case 'build':
      await cmdBuild(rest);
      break;
    case 'scaffold':
      await cmdScaffold(rest[0], rest[1]);
      break;
    case 'schema':
      cmdSchema();
      break;
    case '--help':
    case '-h':
    case undefined:
      cmdHelp();
      break;
    default:
      printJson({ ok: false, error: `Unknown command: ${cmd}. Run with --help for usage.` }, 2);
  }
} catch (err) {
  printJson({ ok: false, error: err instanceof Error ? err.message : String(err) }, 1);
}
