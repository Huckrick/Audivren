import { test, expect } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, readFile, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const studioBin = resolve(root, 'target/debug', process.platform === 'win32' ? 'audivren-studio.exe' : 'audivren-studio');

test.use({ locale: 'en-US' });

async function startStudioServer(port: number, projectDir: string, aapi = false) {
  const child = spawn(studioBin, [], {
    cwd: root,
    env: {
      ...process.env,
      AUDIVREN_STUDIO_PORT: String(port),
      AUDIVREN_STUDIO_PROJECTS: projectDir,
      ...(aapi ? { AUDIVREN_AAPI_TEST: "1" } : {}),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  await new Promise<void>((done, fail) => {
    const timer = setTimeout(() => {
      child.kill();
      fail(new Error('Studio server startup timeout'));
    }, 15000);
    child.once('error', (error) => {
      clearTimeout(timer);
      fail(new Error(`Could not launch Studio test server from ${studioBin}`, { cause: error }));
    });
    child.stdout.on('data', (chunk) => {
      if (chunk.toString().includes('Audivren Studio ready')) {
        clearTimeout(timer);
        done();
      }
    });
    child.on('exit', (code) => {
      clearTimeout(timer);
      fail(new Error(`Studio server exited early (${code})`));
    });
  });
  return child;
}

test('WP06 Studio end-to-end: starter project, edit, build, audition, and static three.js export', async ({ page, context }, info) => {
  test.setTimeout(90000);
  const projectDir = await mkdtemp(join(tmpdir(), 'audivren-studio-e2e-'));
  const port = 4400 + Math.floor(Math.random() * 500);
  const server = await startStudioServer(port, projectDir);
  const consoleErrors: string[] = [];
  page.on('pageerror', (err) => consoleErrors.push(err.message));

  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle' });

    // Open CC0 starter project from Project Hub without writing JSON
    await page.getByRole('button', { name: /载入 CC0 示例工程|Load CC0 Starter/ }).first().click();
    await expect(page.locator('.project-title strong')).toHaveText('Station_01.audproj', { timeout: 10000 });

    // Verify dual explorers render unified 4-tab Audio/Containers + WorkUnit-grouped events and waveform peaks load
    await expect(page.locator('.explorer')).toHaveCount(2);
    await expect(page.locator('.explorer').first().locator('.explorer-tabs button')).toHaveCount(4);
    await expect(page.locator('.waveform svg').first()).toBeVisible({ timeout: 10000 });
    await expect(page.locator('.source-container-card')).toBeVisible();
    await expect(page.locator('.explorer-b .wwise-folder')).toHaveCount(2);

    // Verify balanced bottom dock (Monitor has spacious coordinate chart >= 45% width and zero text clipping)
    const transportBox = await page.locator('.transport').boundingBox();
    const monitorBox = await page.locator('.runtime-panel').boundingBox();
    const transportBottomBox = await page.locator('.transport-bottom').boundingBox();
    expect(transportBox).toBeTruthy();
    expect(monitorBox).toBeTruthy();
    expect(transportBottomBox).toBeTruthy();
    expect(transportBottomBox!.y + transportBottomBox!.height).toBeLessThanOrEqual(transportBox!.y + transportBox!.height + 1);
    expect(monitorBox!.width).toBeGreaterThanOrEqual(transportBox!.width);
    await expect(page.locator('.coord-chart-svg')).toBeVisible();
    await expect(page.locator('.transport-sync-bar')).toBeVisible();

    // Verify contextual tabs: Audio Asset selected -> shows Source, MUST NOT show Event Blueprint!
    await expect(page.locator('.editor-tabs button', { hasText: /音频源|Source/ })).toBeVisible();
    await expect(page.locator('.editor-tabs button', { hasText: /事件蓝图|Event Blueprint/ })).toHaveCount(0);

    // Capture desktop Studio screenshot for visual review
    await mkdir(resolve(root, 'reports/WP06'), { recursive: true });
    await page.screenshot({ path: resolve(root, 'reports/WP06/studio-desktop.png') });

    // Select a Container (SFX_Impact_Layer) -> shows Container editor + RTPC & State Bindings, MUST NOT show Event Blueprint!
    await page.locator('.explorer').first().locator('.wwise-row', { hasText: 'SFX_Impact_Layer' }).first().click();
    await expect(page.locator('.editor-tabs button', { hasText: /事件蓝图|Event Blueprint/ })).toHaveCount(0);
    await page.screenshot({ path: resolve(root, 'reports/WP06/studio-container.png') });
    await page.locator('.editor-tabs button', { hasText: /RTPC \/ State 绑定|RTPC & State Bindings/ }).click();
    await expect(page.locator('.wwise-state-group-card')).toHaveCount(1);
    await expect(page.locator('.state-offset-row')).toHaveCount(2);
    await page.screenshot({ path: resolve(root, 'reports/WP06/studio-sound-bindings.png') });

    // Open Event Blueprint on sfx.combo_hit -> pure wire-driven DAG (NO parallel/sequential buttons inside nodes!)
    await page.locator('.explorer-b .wwise-row', { hasText: 'sfx.combo_hit' }).click();
    await expect(page.locator('.editor-tabs button', { hasText: /事件蓝图|Event Blueprint/ })).toBeVisible();
    await expect(page.locator('.ue-blueprint-viewport')).toBeVisible();
    await expect(page.locator('.ue-entry-anchor')).toBeVisible();
    await expect(page.locator('.ue-mode-toggle')).toHaveCount(0);
    await expect(page.locator('.ue-wire.exec')).toHaveCount(3);
    await expect(page.locator('.ue-wire.seq-exec')).toHaveCount(2);
    await expect(page.locator('.ue-node.ue-setGain')).toHaveCount(2);
    // Programmatically verify ZERO overlap across all rendered Blueprint nodes
    const nodeBoxes = await page.locator('.ue-node').evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return { x: r.x, y: r.y, w: r.width, h: r.height };
      }),
    );
    expect(nodeBoxes.length).toBe(5);
    for (let i = 0; i < nodeBoxes.length; i++) {
      for (let j = i + 1; j < nodeBoxes.length; j++) {
        const a = nodeBoxes[i]!;
        const b = nodeBoxes[j]!;
        const overlaps = a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
        expect(overlaps, `Node ${i} overlaps Node ${j}`).toBe(false);
      }
    }
    await page.screenshot({ path: resolve(root, 'reports/WP06/studio-blueprint.png') });

    // Adding a new node via toolbar MUST NOT auto-wire it (appears as unwired!)
    await page.locator('.ue-hud-bottom button', { hasText: '+ Play' }).click();
    await expect(page.locator('.ue-node')).toHaveCount(6);
    await expect(page.locator('.ue-node.ue-unwired')).toHaveCount(1);
    await expect(page.locator('.ue-wire')).toHaveCount(5);

    // REAL MOUSE DRAG #1: Drag from Node 1's cyan `播完 (On Finished)` pin -> Node 6's `触发 (Trigger In)` pin!
    const fromPin = (await page.locator('button[aria-label="Node 1 On Finished"]').boundingBox())!;
    const toPin = (await page.locator('button[aria-label="Node 6 Trigger In"]').boundingBox())!;
    await page.mouse.move(fromPin.x + fromPin.width / 2, fromPin.y + fromPin.height / 2);
    await page.mouse.down();
    await page.mouse.move(toPin.x + toPin.width / 2, toPin.y + toPin.height / 2, { steps: 10 });
    await page.mouse.up();
    await expect(page.locator('.ue-wire')).toHaveCount(6);
    await expect(page.locator('.ue-wire.seq-exec')).toHaveCount(3);
    await expect(page.locator('.ue-node.ue-unwired')).toHaveCount(0);

    // IN-PLACE TYPE CONVERSION: Convert Node 6 directly from Play -> Bus Volume -> Stop Self while preserving its wire!
    await expect(page.locator('.bp-inspector-card')).toBeVisible();
    await page.locator('select[aria-label="Node 6 action type"]').selectOption('setGainBus');
    await expect(page.locator('.ue-node.ue-setGain')).toHaveCount(3);
    await expect(page.locator('.ue-wire.seq-exec')).toHaveCount(3);
    await page.locator('select[aria-label="Node 6 action type"]').selectOption('stopSelf');
    await expect(page.locator('.ue-node.ue-stopSelf')).toHaveCount(1);
    await expect(page.locator('.ue-wire.seq-exec')).toHaveCount(3);

    // REAL MOUSE DRAG #2: Pull Node 6's Input pin into empty space to disconnect, then click Undo cleanly!
    const inPin6 = (await page.locator('button[aria-label="Node 6 Trigger In"]').boundingBox())!;
    const vpBox = (await page.locator('.ue-blueprint-viewport').boundingBox())!;
    await page.mouse.move(inPin6.x + inPin6.width / 2, inPin6.y + inPin6.height / 2);
    await page.mouse.down();
    await page.mouse.move(vpBox.x + 40, vpBox.y + vpBox.height - 30, { steps: 8 });
    await page.mouse.up();
    await expect(page.locator('.ue-wire')).toHaveCount(5);
    await expect(page.locator('.ue-node.ue-unwired')).toHaveCount(1);

    // Clicking a wire shows the unified obsidian-glass disconnect pill (`断开 / Cut`) — hover alone stays clean!
    await expect(page.locator('.ue-wire-action-pill')).toHaveCount(0);
    await page.locator('.ue-wire-hit').first().click({ force: true });
    await expect(page.locator('.ue-wire-action-pill')).toBeVisible();
    await page.locator('.ue-wire-action-pill').click();
    await expect(page.locator('.ue-wire')).toHaveCount(4);
    await expect(page.locator('.ue-node.ue-unwired')).toHaveCount(2);

    // Pressing Delete while a wire is selected inside Blueprint cuts the wire and NEVER deletes the whole Event!
    await page.locator('.ue-wire-hit').first().click({ force: true });
    await page.locator('.ue-blueprint-viewport').focus();
    await page.keyboard.press('Delete');
    await expect(page.locator('.ue-wire')).toHaveCount(3);
    await expect(page.locator('.explorer-b .wwise-row', { hasText: 'sfx.combo_hit' })).toBeVisible();

    // Undo all 7 test mutations cleanly back to original 5-node DAG
    for (let i = 0; i < 7; i++) {
      await page.getByRole('button', { name: 'Undo' }).click();
    }
    await expect(page.locator('.ue-node')).toHaveCount(5);
    await expect(page.locator('.ue-wire')).toHaveCount(5);

    // Select UI_Click_01 in unified Audio tab to test inline Container setup, 3D toggle, Mono↔Stereo conversion & Undo
    await page.locator('.explorer').first().getByRole('button', { name: /A Audio/ }).click();
    await page.locator('.explorer').first().locator('.wwise-row', { hasText: 'UI_Click_01' }).first().click();
    await expect(page.locator('.editor-heading h1')).toHaveText('UI_Click_01');
    await expect(page.locator('.source-container-card .source-parent-pill', { hasText: 'UI_Click_Random' })).toBeVisible();
    const spatialToggle = page.locator('.spatial-asset-toggle input[type="checkbox"]');
    await expect(spatialToggle).not.toBeChecked();
    await expect(page.getByText('2D Default Audio', { exact: true })).toBeVisible();
    await spatialToggle.check();
    await expect(page.getByText('3D Spatial Asset', { exact: true })).toBeVisible();
    await expect(page.locator('.spatial-mono-tip')).toBeVisible();

    // Real lossless Stereo -> Mono -> Stereo conversion with instant waveform/metadata update & Undo
    await page.locator('.channel-convert-row').getByRole('button', { name: /Convert to Mono/ }).click();
    await expect(page.getByText('1 · Mono', { exact: true })).toBeVisible({ timeout: 10000 });
    await expect(page.locator('.spatial-mono-tip')).toHaveCount(0);
    await expect(page.locator('.waveform svg')).toHaveCount(1);
    await page.locator('.channel-convert-row').getByRole('button', { name: /Convert to Stereo/ }).click();
    await expect(page.getByText('2 · Stereo', { exact: true })).toBeVisible({ timeout: 10000 });
    await expect(page.locator('.waveform svg')).toHaveCount(2);
    for (let i = 0; i < 3; i++) {
      await page.getByRole('button', { name: 'Undo' }).click();
    }
    await expect(page.getByText('2D Default Audio', { exact: true })).toBeVisible();
    await expect(page.getByText('2 · Stereo', { exact: true })).toBeVisible();

    // Directly set up a Container from inside the Audio Source editor, switch mode in-place, then Undo cleanly
    await page.locator('.source-container-card').getByRole('button', { name: 'Wrap in Random', exact: true }).click();
    await expect(page.locator('.editor-heading h1')).toHaveText('UI_Click_01_Random');
    await page.getByRole('group', { name: 'Container playback mode' }).getByRole('button', { name: 'Sequence', exact: true }).click();
    await expect(page.getByText('PLAYLIST · SEQUENCE', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Undo' }).click();
    await page.getByRole('button', { name: 'Undo' }).click();

    // Wwise Game Syncs & States E2E: grouped Syncs tree, State CRUD, Matrix edit, Set State Event creation & Blueprint +State
    const explorerA = page.locator('.explorer').first();
    await explorerA.getByRole('button', { name: 'A Syncs' }).click();
    await expect(explorerA.locator('.wwise-folder')).toHaveCount(3);
    await explorerA.locator('.wwise-row', { hasText: 'State_Gameplay' }).first().click();
    await expect(page.locator('.editor-heading h1')).toHaveText('State_Gameplay');
    await expect(page.locator('.state-matrix-table')).toBeVisible();
    await expect(page.locator('.state-matrix-obj-link', { hasText: 'SFX_Impact_Layer' })).toBeVisible();

    // Add a new State, edit its Matrix dB offset, live-activate it, and capture State Group screenshot
    await page.getByLabel('New state name').fill('Paused');
    await page.getByRole('button', { name: 'Add State', exact: true }).click();
    await expect(page.getByText('3 states', { exact: true })).toBeVisible();
    const pausedDbInput = page.getByLabel('SFX_Impact_Layer Paused dB');
    await pausedDbInput.fill('-12');
    await pausedDbInput.press('Enter');
    await page.locator('.sync-member-row').filter({ has: page.getByLabel('State name Paused') }).getByRole('button', { name: 'Test', exact: true }).click();
    await expect(page.getByText('Global · Paused', { exact: true })).toBeVisible();
    await page.screenshot({ path: resolve(root, 'reports/WP06/studio-state-group.png'), animations: 'disabled' });

    // Inline State rename migrates Matrix + child row, then 1-click creates a wired Set State Event in Blueprint
    const renamePaused = page.getByLabel('State name Paused');
    await renamePaused.fill('PauseMenu');
    await renamePaused.press('Enter');
    await expect(page.getByLabel('State name PauseMenu')).toBeVisible();
    await expect(page.getByLabel('SFX_Impact_Layer PauseMenu dB')).toHaveValue('-12');
    await page.locator('.sync-member-row').nth(2).getByRole('button', { name: 'New Event', exact: true }).click();
    await expect(page.locator('.ue-blueprint-viewport')).toBeVisible();
    await expect(page.locator('.ue-node.ue-setState')).toHaveCount(1);
    await expect(page.locator('.ue-node.ue-unwired')).toHaveCount(0);
    await page.locator('.ue-hud-bottom button', { hasText: '+ State' }).click();
    await expect(page.locator('.ue-node.ue-setState')).toHaveCount(2);
    await expect(page.locator('.ue-node.ue-unwired')).toHaveCount(1);
    // Undo all 5 Game Sync mutations cleanly back to original Station_01 state
    for (let i = 0; i < 5; i++) {
      await page.getByRole('button', { name: 'Undo' }).click();
    }
    await explorerA.getByRole('button', { name: /A Audio/ }).click();
    await page.locator('.explorer').first().locator('.wwise-row', { hasText: 'UI_Click_01' }).first().click();
    await expect(page.locator('.editor-heading h1')).toHaveText('UI_Click_01');

    const nameInput = page.getByLabel(/对象名称|Object name/);
    await nameInput.fill('UI_Click_Edited');
    await nameInput.press('Enter');
    await expect(page.locator('.editor-heading h1')).toHaveText('UI_Click_Edited');
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.locator('.editor-heading h1')).toHaveText('UI_Click_01');

    // Check 3D Spatial Audition tab opens in Hero 3D View with Distance Attenuation Curve + fixed range controls
    await page.getByRole('button', { name: /3D 试听|3D Audition/ }).click();
    await expect(page.getByText('No listener reported', { exact: true })).toBeVisible();
    await expect(page.locator('[data-game-listener]')).toHaveCount(0);
    await page.getByRole('button', { name: 'Event Audition', exact: true }).click();
    await expect(page.locator('.vp3d-shell')).toBeVisible();
    await expect(page.getByRole('img', { name: 'Scene Distance Attenuation Curve' })).toBeVisible();
    await page.getByRole('button', { name: 'Top view · X/Z', exact: true }).click();
    await expect(page.locator('.radar-stage')).toBeVisible();
    await page.getByRole('button', { name: '3D View', exact: true }).click();
    const listenerYaw = page.getByRole('slider', { name: /Listener Yaw/ });
    await listenerYaw.fill('45');
    await page.getByRole('button', { name: 'Reset Position' }).click();
    await expect(listenerYaw).toHaveValue('0');
    await page.getByText('Coordinates', { exact: true }).click();
    await expect(page.getByLabel('Emitter Z')).toHaveValue('-1');

    await page.getByRole('button', { name: 'Mixer', exact: true }).click();
    await expect(page.getByRole('region', { name: 'Source Positioning Preview' })).toBeVisible();
    await expect(page.locator('.radar-stage')).toHaveCount(0);
    await page.getByRole('button', { name: 'Audition Source Position' }).click();
    await expect(page.getByRole('button', { name: 'Stop Audition' })).toBeVisible();
    const azimuth = page.getByLabel('Azimuth');
    await azimuth.fill('90');
    await azimuth.press('Enter');
    await expect(azimuth).toHaveValue('90');
    await page.getByRole('button', { name: 'Reset Position' }).click();
    await expect(azimuth).toHaveValue('0');
    await page.getByRole('button', { name: 'Stop Audition' }).click();

    // Regression: Spacebar audition on an unbuilt Event MUST run in-memory — ZERO compiler_build & Performance Monitor stays IDLE!
    await page.locator('.explorer-b .wwise-row', { hasText: 'sfx.combo_hit' }).click();
    let compilerCalledDuringSpace = false;
    const onReq = (req: import('@playwright/test').Request) => {
      if (req.url().includes('/api') && req.postData()?.includes('compiler_build')) {
        compilerCalledDuringSpace = true;
      }
    };
    page.on('request', onReq);
    await page.keyboard.press('Space');
    await page.waitForTimeout(250);
    page.off('request', onReq);
    expect(compilerCalledDuringSpace).toBe(false);
    await expect(page.locator('.runtime-panel .live-badge')).toHaveText('IDLE');
    await page.keyboard.press('Space');

    // Build complete static site via real Rust Compiler
    await page.getByRole('button', { name: /构建音频包|Build Bank/ }).click();
    await expect(page.locator('[data-build-status="succeeded"]')).toHaveText('Build complete', { timeout: 45000 });
    await expect(page.locator('.build-table tbody tr')).toHaveCount(5);

    // Prepare and play via formal Web Audio Runtime (click sfx.combo_hit first so smart transport targets it)
    await page.locator('.explorer-b .wwise-row', { hasText: 'sfx.combo_hit' }).click();
    await page.getByRole('button', { name: /准备试听|Prepare/ }).click();
    const playBtn = page.locator('.transport').getByRole('button', { name: 'Play', exact: true });
    await expect(playBtn).toBeEnabled({ timeout: 15000 });
    await playBtn.click();
    await expect(page.locator('.live-badge.on')).toHaveText('LIVE');

    // Toggle State preset button in Transport (records live capture event!)
    await page.locator('.transport-sync-bar button', { hasText: 'Combat' }).click();

    // Switch to Profiler Mode and verify Live Voice Graph, Capture Log, Coordinate Chart, and honest WP07 badges
    await page.locator('.mode-switch button', { hasText: /性能分析|Profiler/ }).click();
    await expect(page.locator('.profiler-shell')).toBeVisible();
    await expect(page.locator('.voice-graph-stage')).toBeVisible();
    await expect(page.locator('.profiler-bottom .coord-chart-svg')).toBeVisible();
    await page.screenshot({ path: resolve(root, 'reports/WP06/studio-profiler.png') });
    await page.locator('.mode-switch button', { hasText: /工作台|Workbench/ }).click();

    // Open exported static three.js site and verify it runs without Studio API
    const exportLink = page.locator('a', { hasText: /three\.js 产物|three\.js Output/ });
    const exportHref = await exportLink.getAttribute('href');
    expect(exportHref).toBeTruthy();

    const exportPage = await context.newPage();
    await exportPage.goto(exportHref!, { waitUntil: 'networkidle' });
    await expect(exportPage.locator('#event-select option')).toHaveCount(5, { timeout: 10000 });
    await exportPage.locator('#unlock-btn').click();
    await expect(exportPage.locator('#status')).toContainText('Playing', { timeout: 10000 });

    // The same-origin Studio monitor sees the actual registered game rig and emitter.
    await page.getByRole('button', { name: '3D Audition', exact: true }).click();
    await page.getByRole('button', { name: 'Game Objects', exact: true }).click();
    await expect(page.getByText('Live game data', { exact: true })).toBeVisible();
    await expect(page.locator('[data-game-listener]')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Scene Emitter', exact: true })).toBeVisible();
    const marker = page.locator('[data-game-listener] circle');
    await expect(marker).toHaveAttribute('cx', '0');
    await exportPage.getByRole('slider', { name: 'Listener X', exact: true }).fill('4.2');
    await expect(page.locator('[data-listener-coordinates]')).toHaveText('4.20 / 0.50 / 0.00 m');
    await expect(marker).not.toHaveAttribute('cx', '0');
    const reportDir = resolve(root, 'reports/local');
    await mkdir(reportDir, { recursive: true });
    await page.screenshot({ path: join(reportDir, 'studio-live-game-objects.png') });
    const downloaded = exportPage.waitForEvent('download');
    await exportPage.getByRole('button', { name: 'Download Scene Snapshot' }).click();
    const snapshot = await (await downloaded).path();
    expect(snapshot).toBeTruthy();
    await exportPage.locator('#dispose-btn').click();
    await expect(exportPage.locator('#status')).toContainText('Released');
    await expect(page.locator('[data-game-listener]')).toHaveCount(0, { timeout: 4500 });
    await page.getByRole('region', { name: 'Game object map' }).locator('input[type=file]').setInputFiles({
      name: 'audivren-spatial-snapshot.json', mimeType: 'application/json', buffer: await readFile(snapshot!),
    });
    await expect(page.locator('[data-listener-coordinates]')).toHaveText('4.20 / 0.50 / 0.00 m');
    await exportPage.close();

    expect(consoleErrors).toEqual([]);
    await info.attach('studio-evidence', {
      contentType: 'application/json',
      body: Buffer.from(JSON.stringify({ port, exportHref, consoleErrors: consoleErrors.length })),
    });
  } finally {
    server.kill('SIGTERM');
    await rm(projectDir, { recursive: true, force: true });
  }
});

test('Studio drop, explicit Bank membership, repeatable Event deletion and unsaved close guard', async ({ page }) => {
  const projectDir = await mkdtemp(join(tmpdir(), 'audivren-studio-authoring-'));
  const port = 4400 + Math.floor(Math.random() * 500);
  const server = await startStudioServer(port, projectDir);
  const projectFile = join(projectDir, 'Untitled', 'project.audivren.json');
  try {
    await page.goto(`http://127.0.0.1:${port}/`);
    await page.getByRole('button', { name: 'Enter Workbench' }).click();
    const tone = await readFile(resolve(root, 'tests/audio-golden/tone.wav'));
    await page.locator('main.studio').evaluate((element, bytes) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([new Uint8Array(bytes)], 'Dropped.wav', { type: 'audio/wav' }));
      element.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }));
    }, [...tone]);
    await expect(page.locator('.editor-heading h1')).toHaveText('Dropped');
    const guardActive = () => page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })));
    expect(await guardActive()).toBe(true);
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect.poll(async () => {
      const saved = JSON.parse(await readFile(projectFile, 'utf8'));
      return [saved.assets.length, saved.sounds.length, saved.events.length, saved.banks.length];
    }).toEqual([1, 1, 0, 0]);
    await expect.poll(guardActive).toBe(false);

    // Unified Audio tab already shows Dropped right in Explorer A (no separate Hierarchy tab switch needed!)
    const explorer = page.locator('.explorer').first();
    const sound = explorer.locator('.wwise-row', { hasText: 'Dropped' });
    await sound.click({ button: 'right' });
    await page.getByText('Create Play Event', { exact: true }).click();
    await expect(page.locator('.editor-heading h1')).toHaveText('Dropped.play');

    await explorer.getByRole('button', { name: 'A Banks', exact: true }).click();
    await explorer.getByRole('button', { name: 'Import A', exact: true }).click();
    const membership = page.getByRole('checkbox', { name: 'Dropped.play', exact: true });
    await expect(membership).not.toBeChecked();
    await membership.check();
    await expect(membership).toBeChecked();

    const events = page.locator('.explorer-b');
    const eventRow = events.locator('.wwise-row', { hasText: 'Dropped.play' });
    for (let iteration = 0; iteration < 2; iteration++) {
      await eventRow.click();
      await page.keyboard.press('Delete');
      await expect(eventRow).toHaveCount(0);
      if (iteration === 0) {
        await page.getByRole('button', { name: 'Undo' }).click();
        await expect(eventRow).toBeVisible();
        await explorer.locator('.wwise-row', { hasText: 'Bank_Main' }).click();
        await expect(membership).toBeChecked();
      }
    }
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect.poll(async () => {
      const saved = JSON.parse(await readFile(projectFile, 'utf8'));
      return [saved.events.length, saved.banks[0]?.entryEvents, saved.sounds.length];
    }).toEqual([0, [], 1]);
  } finally {
    server.kill();
    await rm(projectDir, { recursive: true, force: true });
  }
});

test('Studio spatial editing moves the listener, auditions coverage, and drives real mixer meters', async ({ page }) => {
  const projectDir = await mkdtemp(join(tmpdir(), 'audivren-studio-spatial-'));
  const port = 4400 + Math.floor(Math.random() * 500);
  const server = await startStudioServer(port, projectDir);
  const reportDir = resolve(root, 'reports/local');
  try {
    await page.setViewportSize({ width: 1490, height: 1040 });
    await page.goto(`http://127.0.0.1:${port}/`);
    await page.getByRole('button', { name: 'Load CC0 Starter' }).click();
    await expect(page.locator('.project-title strong')).toHaveText('Station_01.audproj');
    const explorer = page.locator('.explorer').first();
    await explorer.getByRole('button', { name: 'A Syncs' }).click();
    await explorer.getByRole('button', { name: 'New RTPC', exact: true }).click();
    await expect(page.locator('.editor-heading h1')).toHaveText('RTPC_4');

    await page.getByRole('button', { name: '3D Audition', exact: true }).click();
    await page.getByRole('button', { name: 'Event Audition', exact: true }).click();
    // Selecting a 2D event shows the 2D-asset notice; switching to the 3D event clears it
    await page.getByRole('combobox', { name: 'Scene Event' }).selectOption({ label: 'ui.confirm' });
    await expect(page.locator('.spatial-2d-notice')).toBeVisible();
    await page.getByRole('combobox', { name: 'Scene Event' }).selectOption({ label: 'sfx.spatial_ping' });
    await expect(page.locator('.spatial-2d-notice')).toHaveCount(0);
    await expect(page.locator('.vp3d-shell')).toBeVisible();
    await page.getByRole('combobox', { name: 'View scale' }).selectOption('15');
    await page.getByRole('button', { name: 'Top view · X/Z', exact: true }).click();
    const plane = page.getByRole('application', { name: 'Top view · X/Z' });
    await plane.scrollIntoViewIfNeeded();
    await expect(page.getByRole('button', { name: 'Audition sfx.spatial_ping (Space)' })).toBeDisabled();
    await plane.click({ position: { x: 110, y: 95 } });
    const listener = await plane.locator('[data-spatial-handle="listener"]').boundingBox();
    expect(listener).not.toBeNull();
    const x = listener!.x + listener!.width / 2;
    const y = listener!.y + listener!.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 34, y + 19, { steps: 4 });
    await page.mouse.up();
    await page.getByText('Coordinates', { exact: true }).click();
    await expect(page.getByLabel('Listener X')).not.toHaveValue('0');
    await expect(page.getByLabel('Listener Z')).not.toHaveValue('0');

    await page.getByRole('button', { name: 'Side view · Y/Z' }).click();
    await expect(page.getByRole('application', { name: 'Side view · Y/Z' })).toBeVisible();
    await page.getByLabel('Falloff limit').fill('20');
    await page.getByLabel('Falloff limit').press('Enter');
    await expect(page.getByLabel('Falloff limit')).toHaveValue('20');
    await page.getByLabel('Listener Y', { exact: true }).fill('-2');
    await page.getByLabel('Listener Y', { exact: true }).press('Enter');
    await page.getByRole('combobox', { name: 'Emitter coverage' }).selectOption('lower');
    await page.getByRole('button', { name: 'Audition sfx.spatial_ping (Space)' }).click();
    const output = page.locator('[data-meter="Monitor output"]');
    await expect(output).toHaveAttribute('data-signal', 'true');
    await page.getByRole('combobox', { name: 'Emitter coverage' }).selectOption('upper');
    await expect(output).toHaveAttribute('data-signal', 'false');
    await page.getByRole('combobox', { name: 'Emitter coverage' }).selectOption('lower');
    await expect(output).toHaveAttribute('data-signal', 'true');
    await page.getByRole('button', { name: 'Stop 3D (Space)' }).click();

    // Switch back to 3D View with Lower hemisphere active & capture visual review screenshot
    await page.getByRole('button', { name: '3D View', exact: true }).click();
    await expect(page.locator('.vp3d-shell')).toBeVisible();
    await page.locator('.editor-scroll').evaluate((element) => element.scrollTo(0, 0));
    await mkdir(reportDir, { recursive: true });
    await page.screenshot({ path: join(reportDir, 'studio-spatial-3d-hemisphere.png') });

    await page.getByRole('button', { name: 'View RTPC Curves' }).click();
    const rtpc = page.getByRole('combobox', { name: 'RTPC curve' });
    await rtpc.selectOption({ label: 'RTPC_4' });
    await page.getByRole('combobox', { name: 'Curve view range' }).selectOption('upper');
    await page.getByRole('slider', { name: 'RTPC audition', exact: true }).first().fill('75');
    await expect(page.locator('.scene-rtpc .curve-toolbar output')).toContainText('75.00');
    await page.getByLabel('Input maximum').fill('70');
    await page.getByLabel('Input maximum').press('Enter');
    await expect(page.locator('.scene-rtpc .curve-toolbar output')).toContainText('70.00');
    await rtpc.selectOption({ label: 'RTPC_Distance' });
    await expect(page.getByRole('combobox', { name: 'Curve view range' })).toHaveValue('full');
    await expect(page.getByLabel('Input maximum')).toHaveValue('100');
    await page.locator('.editor-scroll').evaluate((element) => element.scrollTo(0, 0));
    await mkdir(reportDir, { recursive: true });
    await page.screenshot({ path: join(reportDir, 'studio-spatial-controls.png') });

    await page.getByRole('button', { name: 'Mixer', exact: true }).click();
    await page.getByRole('combobox', { name: 'Audio asset' }).selectOption({ label: 'UI_Click_01.wav' });
    await page.getByRole('button', { name: 'Audition Source Position' }).click();
    const strip = page.locator('.mixer-strip').filter({ has: page.locator('[data-meter="UI"]') });
    await expect(strip.locator('[data-meter="UI"]')).toHaveAttribute('data-signal', 'true');
    await expect(page.locator('[data-meter="Master"]')).toHaveAttribute('data-signal', 'true');
    await expect(page.locator('[data-meter="Music"]')).toHaveAttribute('data-signal', 'false');
    await strip.getByRole('button', { name: 'Mute', exact: true }).click();
    await expect(strip.locator('[data-meter="UI"]')).toHaveAttribute('data-signal', 'false');
    await expect(output).toHaveAttribute('data-signal', 'false');
    await strip.getByRole('button', { name: 'MUTED', exact: true }).click();
    await expect(strip.locator('[data-meter="UI"]')).toHaveAttribute('data-signal', 'true');
    const fader = strip.getByRole('slider', { name: 'UI gain' });
    await fader.scrollIntoViewIfNeeded();
    const box = await fader.boundingBox();
    expect(box).not.toBeNull();
    const center = box!.x + box!.width / 2;
    await page.mouse.move(center, box!.y + 22);
    await page.mouse.down();
    await page.mouse.move(center, box!.y + box!.height - 9, { steps: 6 });
    await page.mouse.up();
    await expect(fader).not.toHaveValue('-1');
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(fader).toHaveValue('-1');
    await page.getByRole('combobox', { name: 'Audio asset' }).selectOption({ label: 'Amb_Station_Hum.wav' });
    await page.getByRole('button', { name: 'Audition Source Position' }).click();
    await expect(page.locator('[data-meter="Music"]')).toHaveAttribute('data-signal', 'true');
    await page.locator('.editor-scroll').evaluate((element) => element.scrollTo(0, 0));
    await page.screenshot({ path: join(reportDir, 'studio-mixer-meters.png') });
  } finally {
    server.kill();
    await rm(projectDir, { recursive: true, force: true });
  }
});

test('Studio desktop quit dialog cancels, waits for save, and passes explicit discard to the host', async ({ page }) => {
  const projectDir = await mkdtemp(join(tmpdir(), 'audivren-studio-quit-'));
  const port = 4400 + Math.floor(Math.random() * 500);
  const server = await startStudioServer(port, projectDir);
  const projectFile = join(projectDir, 'Untitled', 'project.audivren.json');
  try {
    // Chrome hosts the same frontend bundle. Adapt the native event/quit calls and use the real
    // StudioHost HTTP test transport for document saves.
    await page.addInitScript(() => {
      const callbacks: ((data: unknown) => void)[] = [];
      let quitListener = -1;
      window.addEventListener('test-native-quit', () => callbacks[quitListener]?.({ event: 'studio-quit-requested', id: quitListener }));
      Object.assign(window, {
        isTauri: true,
        __TAURI_INTERNALS__: {
          transformCallback(callback: (data: unknown) => void) { return callbacks.push(callback) - 1; },
          async invoke(command: string, args: { handler?: number; request?: { command: string; autosave?: boolean }; discard?: unknown }) {
            if (command === 'plugin:event|listen') {
              quitListener = args.handler ?? -1;
              return quitListener;
            }
            if (command === 'studio_quit') {
              document.body.dataset.quitPayload = JSON.stringify(args.discard);
              return;
            }
            if (command !== 'studio_command') throw new Error('UNEXPECTED_IPC');
            if (args.request?.command === 'project_save' && !args.request.autosave && document.body.dataset.failSave) {
              throw new Error('SAVE_FAILED');
            }
            const token = document.querySelector<HTMLMetaElement>('meta[name="audivren-session"]')?.content ?? '';
            const response = await fetch('/api/command', {
              method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Audivren-Session': token },
              body: JSON.stringify(args.request),
            });
            const reply = await response.json();
            if (!reply.ok) throw new Error(reply.error.code);
            return reply.value;
          },
        },
      });
    });
    const url = `http://127.0.0.1:${port}/`;
    const requestQuit = () => page.evaluate(() => { window.dispatchEvent(new Event('test-native-quit')); });
    const dialog = page.getByRole('dialog', { name: 'Save project before quitting?' });
    const addWorkUnit = () => page.getByRole('button', { name: 'New WorkUnit folder', exact: true }).first().click();
    await page.goto(url);
    await page.getByRole('button', { name: 'Enter Workbench' }).click();
    await addWorkUnit();
    await requestQuit();
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveCSS('background-color', 'rgb(20, 20, 20)');
    expect(await dialog.evaluate((node) => getComputedStyle(node, '::backdrop').backgroundColor)).toBe('rgba(0, 0, 0, 0.82)');
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('body')).not.toHaveAttribute('data-quit-payload');

    await requestQuit();
    await page.evaluate(() => { document.body.dataset.failSave = '1'; });
    await dialog.getByRole('button', { name: 'Save and Quit' }).click();
    await expect(dialog.getByRole('alert')).toHaveText('SAVE_FAILED');
    await expect(page.locator('body')).not.toHaveAttribute('data-quit-payload');
    await page.evaluate(() => { delete document.body.dataset.failSave; });
    await dialog.getByRole('button', { name: 'Save and Quit' }).click();
    await expect(page.locator('body')).toHaveAttribute('data-quit-payload', 'null');
    const saved = JSON.parse(await readFile(projectFile, 'utf8'));
    expect(saved.workUnits).toHaveLength(1);

    await page.reload();
    await page.getByRole('button', { name: 'Enter Workbench' }).click();
    await addWorkUnit();
    await requestQuit();
    await dialog.getByRole('button', { name: 'Discard Changes and Quit' }).click();
    await expect(page.locator('body')).toHaveAttribute('data-quit-payload', new RegExp(`^\\["${saved.projectId}",\\d+\\]$`));
    expect(JSON.parse(await readFile(projectFile, 'utf8'))).toEqual(saved);
  } finally {
    server.kill();
    await rm(projectDir, { recursive: true, force: true });
  }
});

test('Studio switches all eight languages and serves its bundled fonts and license locally', async ({ page }) => {
  test.setTimeout(60000);
  const projectDir = await mkdtemp(join(tmpdir(), 'audivren-studio-locales-'));
  const port = 4900 + Math.floor(Math.random() * 500);
  const url = `http://127.0.0.1:${port}`;
  const server = await startStudioServer(port, projectDir);

  try {
    await page.route('**/*', (route) =>
      route.request().url().startsWith(url + '/') ? route.continue() : route.abort(),
    );
    await page.addInitScript(() => {
      if (localStorage.getItem('audivren-language') === null) {
        localStorage.setItem('audivren-language', 'zh');
      }
    });
    await page.goto(url);
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-Hans');
    await page.getByRole('dialog', { name: /工程中心/ }).getByRole('button', { name: '设置' }).click();

    const language = page.locator('#studio-language');
    await expect(language.locator('option')).toHaveCount(8);
    for (const [code, label, credits] of [
      ['zh-Hant', '介面語言', '字型與署名'],
      ['ja', '表示言語', 'フォントとクレジット'],
      ['ko', '인터페이스 언어', '글꼴 및 저작권'],
      ['en', 'Interface Language', 'Fonts & Credits'],
      ['pt-BR', 'Idioma da interface', 'Fontes e créditos'],
      ['es', 'Idioma de la interfaz', 'Fuentes y créditos'],
      ['ru', 'Язык интерфейса', 'Шрифты и авторство'],
      ['zh-Hans', '界面语言', '字体与署名'],
    ] as const) {
      await language.selectOption(code);
      await expect(page.locator('html')).toHaveAttribute('lang', code);
      await expect(page.getByRole('combobox', { name: label })).toHaveValue(code);
      await expect(page.getByRole('heading', { name: credits })).toBeVisible();
      await expect(page.getByText('© Beijing Xiaomi Mobile Software Co., Ltd.')).toBeVisible();
      if (code === 'ja') {
        const heading = page.getByRole('heading', { name: credits });
        await expect(heading).toHaveCSS('font-family', /^"?Studio MiSans"?,/);
        const faces = await page.evaluate(async () => (await document.fonts.load('400 13px "Studio MiSans"', '日本語')).length);
        expect(faces).toBeGreaterThan(0);
      }
    }

    await language.selectOption('es');
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    const license = await page.request.get(url + '/fonts/MiSans-License.pdf');
    expect(license.ok()).toBe(true);
    expect(license.headers()['content-type']).toBe('application/pdf');
    expect((await license.body()).subarray(0, 5).toString()).toBe('%PDF-');

    const loaded = await page.evaluate(async () => {
      const checks = [['MiSans Latin', 'Русский Português ¡Español!'], ['Studio MiSans', '简体中文'], ['MiSans TC', '繁體中文']];
      return Promise.all(checks.map(async ([family, sample]) => {
        const faces = await document.fonts.load(`400 13px "${family}"`, sample);
        return faces.some((face) => face.status === 'loaded');
      }));
    });
    expect(loaded).toEqual([true, true, true]);
    const font = await page.request.get(url + '/fonts/MiSansLatin-Regular.woff2');
    expect(font.headers()['content-type']).toBe('font/woff2');
    expect((await font.body()).subarray(0, 4).toString()).toBe('wOF2');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    await expect(page.getByRole('button', { name: 'Abrir ejemplo CC0', exact: true })).toBeVisible();
  } finally {
    server.kill('SIGTERM');
    await rm(projectDir, { recursive: true, force: true });
  }
});

test('AAPI authoring and SoundBot delivery share the editor, Undo and saved compiler snapshot', async ({ page, request }) => {
  test.setTimeout(60000);
  const projectDir = await mkdtemp(join(tmpdir(), 'audivren-aapi-e2e-'));
  const port = 4900 + Math.floor(Math.random() * 400);
  const server = await startStudioServer(port, projectDir, true);
  try {
    await page.goto(`http://127.0.0.1:${port}/`);
    await page.getByRole('button', { name: /Load CC0 Starter/ }).first().click();
    await expect(page.locator('.project-title strong')).toHaveText('Station_01.audproj');
    await page.getByRole('button', { name: 'Project Settings', exact: true }).click();
    await page.getByRole('button', { name: 'Automation & AAPI' }).click();
    await expect(page.getByRole('button', { name: 'Disable AAPI' })).toBeVisible();
    await expect(page.getByLabel('Connection URL')).toHaveValue(/^http:\/\/127\.0\.0\.1:\d+\/aapi\/v1$/);
    const base = await page.getByLabel('Connection URL').inputValue();
    expect(await (await request.post(base + '/hello')).json()).toEqual({ service: 'audivren-aapi', version: 1 });
    expect((await request.post(base + '/hello', { headers: { Origin: 'https://example.com' } })).status()).toBe(403);
    expect((await request.post(base + '/hello', { headers: { Host: 'example.com' } })).status()).toBe(403);
    expect((await request.post(base + '/rpc')).status()).toBe(401);
    const registry = join(projectDir, '.aapi');
    const currentRegistration = async () => {
      const [name] = await readdir(registry);
      if (!name) throw new Error('Studio did not publish its local registration');
      const path = join(registry, name);
      if (process.platform !== 'win32') {
        expect((await stat(registry)).mode & 0o077).toBe(0);
        expect((await stat(path)).mode & 0o077).toBe(0);
      }
      return JSON.parse(await readFile(path, 'utf8')) as { sessionId: string; endpoint: string; registrationToken: string };
    };
    const registration = await currentRegistration();
    expect(registration.endpoint).toBe(base);
    const reader = { sessionId: registration.sessionId, clientId: crypto.randomUUID().replaceAll('-', ''), label: 'Local Agent' };
    const writer = { sessionId: registration.sessionId, clientId: crypto.randomUUID().replaceAll('-', ''), label: 'AAPI tests', write: true };
    const register = (data: object, authorization = registration.registrationToken, origin?: string) =>
      request.post(base + '/connect', { data, headers: {
        Authorization: `Bearer ${authorization}`, ...(origin ? { Origin: origin } : {}),
      } });
    expect((await register(reader, '0'.repeat(64))).status()).toBe(401);
    expect((await register(writer, registration.registrationToken, 'https://example.com')).status()).toBe(403);
    expect((await register({ ...reader, sessionId: crypto.randomUUID() })).status()).toBe(409);
    expect(await (await request.post(base + '/rpc', {
      headers: { Authorization: `Bearer ${registration.registrationToken}` },
    })).status()).toBe(401);
    const readGrant = await (await register(reader)).json();
    expect(readGrant.token).toMatch(/^[0-9a-f]{64}$/);
    expect(readGrant.write).toBe(false);
    expect((await register({ ...reader, write: true })).status()).toBe(409);
    const readOnly: string = readGrant.token;
    const grant = await (await register(writer)).json();
    expect(grant.write).toBe(true);
    expect(await (await register(writer)).json()).toEqual(grant);
    const token: string = grant.token;
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    await expect(page.getByText('Local Agent · Read only')).toBeVisible();
    await expect(page.getByText('AAPI tests · Read and write')).toBeVisible();
    const rpc = async (method: string, params: Record<string, unknown> = {}, bearer = token) => {
      const response = await request.post(base + '/rpc', {
        headers: { Authorization: `Bearer ${bearer}` },
        data: { jsonrpc: '2.0', id: 'test', method, params },
      });
      expect(response.status()).toBe(200);
      return response.json();
    };
    expect((await request.post(base + '/rpc', { headers: { Authorization: `Bearer ${token}`, Origin: 'https://example.com' } })).status()).toBe(403);
    const initial = (await rpc('project.get')).result;
    const nodeRequest = await fetch(base + '/rpc', {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 'node', method: 'project.get' }),
    });
    expect((await nodeRequest.json()).result).toEqual(initial);
    const cursor = (await rpc('events.poll')).result.cursor;
    const [sounds, banks, workUnits, assets] = await Promise.all(['sounds', 'banks', 'workUnits', 'assets'].map(async (kind) =>
      (await rpc('object.list', { kind })).result.items));
    const readSource = (assetId: string, expectedSourceHash: string, bearer = readOnly) =>
      request.post(base + '/media/read', {
        data: { assetId, expectedSourceHash },
        headers: { Authorization: `Bearer ${bearer}` },
      });
    expect((await rpc('api.discover', {}, readOnly)).result.mediaRead).toBe('/aapi/v1/media/read');
    expect((await readSource(assets[0].uuid, assets[0].object.sourceHash, '0'.repeat(64))).status()).toBe(401);
    expect((await (await readSource(crypto.randomUUID(), assets[0].object.sourceHash)).json()).error.code).toBe('OBJECT_NOT_FOUND');
    const eventId = crypto.randomUUID();
    const edit = { sessionId: initial.sessionId, revision: initial.revision, operationId: 'create-event', operations: [
      { type: 'event.create', uuid: eventId, uniqueName: 'aapi.test', busId: sounds[0].object.busId, actions: [{ op: 'play', soundId: sounds[0].uuid }] },
      { type: 'bank.update', uuid: banks[0].uuid, addEvents: [eventId] },
    ] };
    expect((await rpc('edit.apply', edit, readOnly)).error.message).toBe('READ_ONLY');
    const rejectedBatch = { ...edit, operationId: 'invalid-batch',
      operations: [edit.operations[0], { type: 'bank.update', uuid: crypto.randomUUID(), addEvents: [eventId] }] };
    expect((await rpc('edit.apply', rejectedBatch)).error.message).toBe('OBJECT_NOT_FOUND');
    expect((await rpc('object.get', { kind: 'events', uuid: eventId })).error.message).toBe('OBJECT_NOT_FOUND');
    const applied = (await rpc('edit.apply', edit)).result;
    expect(applied.revision).toBe(initial.revision + 1);
    expect((await rpc('edit.apply', edit)).result).toEqual(applied);
    expect((await rpc('edit.apply', { ...edit, operationId: 'stale-edit' })).error.message).toBe('STALE_REVISION');
    expect((await rpc('events.poll', { cursor })).result.events[0].topic).toBe('project.changed');
    await page.getByRole('button', { name: 'Close settings' }).click();
    await expect(page.locator('.explorer-b .wwise-row', { hasText: 'aapi.test' })).toBeVisible();
    await page.locator('button[title^="Undo"]').first().click();
    expect((await rpc('object.get', { kind: 'events', uuid: eventId })).error.message).toBe('OBJECT_NOT_FOUND');
    await page.locator('button[title^="Redo"]').first().click();
    const saveParams = { sessionId: initial.sessionId, revision: (await rpc('project.get')).result.revision };
    expect((await rpc('build.start', { ...saveParams, operationId: 'unsaved-build' })).error.message).toBe('PROJECT_UNSAVED');
    expect((await rpc('project.save', { ...saveParams, operationId: 'save-event' })).result.savedRevision).toBe(saveParams.revision);
    const build = (await rpc('build.start', { ...saveParams, operationId: 'build-event', codec: 'pcm' })).result;
    expect(build.id).toBeTruthy();
    await expect.poll(async () => (await rpc('build.status', { jobId: build.id })).result.status, { timeout: 20000 }).toBe('succeeded');

    const upload = async (filename: string, payload: Buffer) => {
      const result = await request.post(base + '/media', { data: payload, headers: {
        Authorization: `Bearer ${token}`, 'Content-Type': 'audio/wav', 'X-Audivren-Filename': filename,
      } });
      expect(result.status()).toBe(200);
      return result.json();
    };
    const sound = await readFile(resolve(root, 'tests/audio-golden/tone.wav'));
    const media = await upload('new.wav', sound);
    const configure = (revision: number, operationId: string, operation: Record<string, unknown>) => ({
      sessionId: initial.sessionId, revision, operationId, operations: [operation],
    });
    const imported = (await rpc('edit.apply', configure(saveParams.revision, 'new-audio', {
      type: 'media.import', uploadId: media.uploadId, workUnitId: workUnits[0].uuid, bankId: banks[0].uuid,
    }))).result;
    const assetId = imported.results[0].uuid;
    expect((await rpc('object.get', { kind: 'assets', uuid: assetId })).result.object.sourceHash).toBe(media.sourceHash);
    const original = await readSource(assetId, media.sourceHash);
    expect(original.status()).toBe(200);
    expect(original.headers()['content-type']).toBe('audio/wav');
    expect((await original.body()).equals(sound)).toBe(true);
    // Change one PCM sample while preserving the entire format and duration.
    const replacement = Buffer.from(sound);
    replacement[replacement.length - 2] = (replacement[replacement.length - 2] ?? 0) ^ 1;
    const updated = await upload('updated.wav', replacement);
    expect(updated.sourceHash).not.toBe(media.sourceHash);
    const wrongTarget = configure(imported.revision, 'wrong-target', {
      type: 'media.replace', uploadId: updated.uploadId, assetId, expectedSourceHash: assets[0].object.sourceHash,
    });
    expect((await rpc('edit.apply', wrongTarget)).error.message).toBe('SOURCE_CHANGED');
    const replaced = (await rpc('edit.apply', configure(imported.revision, 'replace-audio', {
      type: 'media.replace', uploadId: updated.uploadId, assetId, expectedSourceHash: media.sourceHash,
    }))).result;
    expect(replaced.revision).toBe(imported.revision + 1);
    expect((await rpc('object.get', { kind: 'assets', uuid: assetId })).result.object.sourceHash).toBe(updated.sourceHash);
    const readChanged = await readSource(assetId, media.sourceHash);
    expect(readChanged.status()).toBe(400);
    expect((await readChanged.json()).error.code).toBe('SOURCE_CHANGED');
    expect((await (await readSource(assetId, updated.sourceHash)).body()).equals(replacement)).toBe(true);
    await page.locator('button[title^="Undo"]').first().click();
    expect((await rpc('object.get', { kind: 'assets', uuid: assetId })).result.object.sourceHash).toBe(media.sourceHash);
    expect((await (await readSource(assetId, media.sourceHash)).body()).equals(sound)).toBe(true);
    const latest = (await rpc('project.get')).result;
    await rpc('project.save', { sessionId: initial.sessionId, revision: latest.revision, operationId: 'save-restored-audio' });
    const savedProjects = await Promise.all((await readdir(projectDir)).filter((folder) => !folder.startsWith('.')).map(async (folder) =>
      JSON.parse(await readFile(join(projectDir, folder, 'project.audivren.json'), 'utf8'))));
    const savedProject = savedProjects.find((candidate) => candidate.projectId === initial.projectId);
    expect(savedProject?.assets.find((asset: { uuid: string }) => asset.uuid === assetId)?.sourceHash).toBe(media.sourceHash);
    await page.getByRole('button', { name: 'Project Settings', exact: true }).click();
    await page.getByRole('button', { name: 'Automation & AAPI' }).click();
    await page.getByText('AAPI tests · Read and write').locator('..').getByRole('button', { name: 'Revoke grant' }).click();
    await expect(page.getByText('AAPI tests · Revoked')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Revoke grant' })).toHaveCount(1);
    expect((await request.post(base + '/rpc', { headers: { Authorization: `Bearer ${token}` } })).status()).toBe(401);
    expect((await (await register(writer)).json()).error.code).toBe('AAPI_ACCESS_REVOKED');
    const preferred = Number(new URL(base).port) === 53873 ? '53879' : '53873';
    await page.getByLabel('Preferred port').selectOption(preferred);
    await expect(page.getByLabel('Connection URL')).not.toHaveValue(base);
    await expect(page.getByRole('button', { name: 'Revoke grant' })).toHaveCount(0);
    const autoWrite = page.getByLabel('Automatically allow local tools to edit and build');
    const writeSession = (await currentRegistration()).sessionId;
    await autoWrite.uncheck();
    await expect.poll(async () => (await readdir(registry)).some((file) => file.endsWith('.json') && file !== writeSession + '.json')).toBe(true);
    const restricted = await currentRegistration();
    const accepted = await request.post(restricted.endpoint + '/connect', {
      headers: { Authorization: `Bearer ${restricted.registrationToken}` },
      data: { ...writer, sessionId: restricted.sessionId },
    });
    expect(accepted.status()).toBe(200);
    expect((await accepted.json()).write).toBe(false);
    await expect(page.getByText('AAPI tests · Read only')).toBeVisible();
    await page.getByRole('button', { name: 'Disable AAPI' }).click();
    await expect(page.getByRole('button', { name: 'Enable AAPI' })).toBeVisible();
    await expect(page.getByLabel('Connection URL')).toHaveCount(0);
    expect(await readdir(registry)).toEqual([]);
    await page.reload();
    await page.getByRole('button', { name: 'Project Settings', exact: true }).click();
    await page.getByRole('button', { name: 'Automation & AAPI' }).click();
    await expect(page.getByRole('button', { name: 'Enable AAPI' })).toBeVisible();
    await expect(page.getByLabel('Preferred port')).toHaveValue(preferred);
  } finally {
    server.kill();
    await rm(projectDir, { recursive: true, force: true });
  }
});
