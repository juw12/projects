'use strict';

const {
  app, BrowserWindow, protocol, session, ipcMain, dialog, Menu, shell, net, clipboard, powerSaveBlocker, powerMonitor
} = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const {
  isAppUrl, resolveAsset, canOpenExternal, isTeamsWorkflowUrl, teamsWorkflowFromClipboard, DEEP_LINK_SCHEME, findTeamInvite
} = require('./security.cjs');
const { createSerialChooser } = require('./serial-chooser.cjs');
const { createUpdateController, waitPhrase } = require('./update-controller.cjs');
const { createNativeI18n } = require('./native-i18n.cjs');
const { createGrantStore } = require('./device-grants.cjs');
const { createPreferencesStore } = require('./preferences.cjs');
const { createPowerKeeper } = require('./power-keeper.cjs');
const { windowsPowerPlan } = require('./power-plan.cjs');

protocol.registerSchemesAsPrivileged([{
  scheme: 'airiz',
  privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true }
}]);
app.enableSandbox();
app.setAppUserModelId('com.airiz.console');

// Tests and managed portable deployments can explicitly choose their profile.
// Normal installed usage stores its own workspace in Electron's per-user app data.
const profileArgument = process.argv.find(argument => argument.startsWith('--airiz-data-dir='));
if (profileArgument) {
  const profile = path.resolve(profileArgument.slice('--airiz-data-dir='.length));
  fs.mkdirSync(profile, { recursive: true });
  app.setPath('userData', profile);
  for (const [key, directory] of [['sessionData', 'session'], ['logs', 'logs'], ['crashDumps', 'crashes']]) {
    const destination = path.join(profile, directory);
    fs.mkdirSync(destination, { recursive: true });
    app.setPath(key, destination);
  }
}

// 1.7.3: "Open in the AIRIZ Windows app" on the website (Ziris PTB invite) starts this app with
// airiz-console://join?team=…&name=…; the renderer takes the invite and joins on this PC too.
// Test runs with their own profile never register, so they cannot take over the real handler.
function registerDeepLinkHandler() {
  if (profileArgument) return;
  try {
    if (process.env.PORTABLE_EXECUTABLE_FILE) {
      app.setAsDefaultProtocolClient(DEEP_LINK_SCHEME, process.env.PORTABLE_EXECUTABLE_FILE, []);
    } else if (process.defaultApp && process.argv.length >= 2) {
      app.setAsDefaultProtocolClient(DEEP_LINK_SCHEME, process.execPath, [path.resolve(process.argv[1])]);
    } else {
      app.setAsDefaultProtocolClient(DEEP_LINK_SCHEME);
    }
  } catch {
    // Registration is a convenience; the invite link can still be pasted on the Team page.
  }
}

let pendingTeamInvite = findTeamInvite(process.argv);

function deliverTeamInvite(invite) {
  if (!invite) return;
  pendingTeamInvite = invite;
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('airiz:team-invite-ready');
}

let mainWindow = null;
let chooser = null;
let updates = null;
let grants = null;
let preferences = null;
let powerKeeper = null;
let powerPlan = null;
let bluetoothCallback = null;
let closeConfirmed = false;
let closeDialogPending = false;
const webRoot = app.isPackaged ? path.join(__dirname, 'web') : path.resolve(__dirname, '../web');
// 1.11.25: native dialogs and the menu follow the console language (see native-i18n.cjs).
const nativeText = createNativeI18n(webRoot);
function showDialog(options) {
  return dialog.showMessageBox(mainWindow, nativeText.dialog(options));
}
const contentTypes = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.ico': 'image/x-icon'
};

// Timers of a minimized window are slowed down unless the page shares or watches the camera.
const backgroundWork = { sharing: false, detection: false };
function applyBackgroundWork() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.setBackgroundThrottling(!(backgroundWork.sharing || backgroundWork.detection || cameraWindows.size));
}

// 1.11.6: the camera on its own (camera-view.html), opened from the console.
const cameraWindows = new Set();
function isCameraWindowUrl(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'airiz:' && parsed.host === 'app' && parsed.pathname === '/camera-view.html';
  } catch (error) {
    return false;
  }
}

// Read-only, account-wide storage. Never expose Cloudflare credentials to the renderer.
let r2Pending;
let r2Snapshot;
function parseStorageTier(tier) {
  if (!tier) return null;
  let total = 0;
  for (const group of [tier.published, tier.uploaded]) {
    if (!group) return null;
    for (const size of [group.payloadSize, group.metadataSize]) {
      if (!Number.isSafeInteger(size) || size < 0) return null;
      total += size;
    }
  }
  return total;
}

async function readStorage() {
  const account = process.env.AIRIZ_R2_ACCOUNT_ID;
  const token = process.env.AIRIZ_R2_METRICS_TOKEN;
  if (!account || !token || !/^[0-9a-f]{32}$/i.test(account)) {
    const audit = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8')).r2DisabledCheckedAt;
    return audit ? { status: 'disabled', checked: audit, snapshot: true } : { status: 'unconfigured' };
  }
  try {
    const endpoint = `https://api.cloudflare.com/client/v4/accounts/${account}/r2/metrics`;
    const response = await require('electron').net.fetch(endpoint, {
      method: 'GET',
      redirect: 'error',
      credentials: 'omit',
      signal: AbortSignal.timeout(10000),
      headers: { Authorization: 'Bearer ' + token }
    });
    const data = await response.json();
    const checked = Date.now();
    if (data.errors?.some(error => error.code === 10042)) return { status: 'disabled', checked };
    if (!response.ok || !data.success) return { status: 'unavailable' };
    const standard = parseStorageTier(data.result?.standard);
    const infrequent = parseStorageTier(data.result?.infrequentAccess);
    if (standard === null || infrequent === null) return { status: 'unavailable' };
    return { status: 'ok', standard, infrequent, checked };
  } catch {
    return { status: 'unavailable' };
  }
}

// Cloud-only loop. One private bucket, one recorder, no local file fallback.
const LOOP_CAP = 8000000000;
const LOOP_RESERVE = 64000000;
const LOOP_PREFIX = 'airiz-live-v1-';
const LOOP_KEY = /^airiz-live-v1-\d{13}-[0-9a-f-]{36}\.webm$/;
const LOOP_BUCKET = 'airiz-ziris-loop';
let loopBusy = false;
let loopLastAttempt = 0;

function loopConfigured() {
  return process.env.AIRIZ_R2_LOOP_BUCKET === LOOP_BUCKET &&
    !!process.env.AIRIZ_R2_LOOP_TOKEN && !!process.env.AIRIZ_R2_METRICS_TOKEN &&
    /^[0-9a-f]{32}$/i.test(process.env.AIRIZ_R2_ACCOUNT_ID || '');
}

async function loopRequest(method, suffix, body) {
  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${process.env.AIRIZ_R2_ACCOUNT_ID}/r2/buckets/${LOOP_BUCKET}/objects`;
  const headers = { Authorization: 'Bearer ' + process.env.AIRIZ_R2_LOOP_TOKEN };
  if (body) headers['Content-Type'] = 'video/webm';
  const response = await require('electron').net.fetch(endpoint + suffix, {
    method, headers, body, credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(75000)
  });
  if (!response.ok) throw new Error('Cloud request failed');
  if (method === 'DELETE' && response.status === 204) return {};
  const data = await response.json();
  if (data.success !== true) throw new Error('Cloud response unavailable');
  return data;
}

async function loopInventory() {
  const response = await loopRequest('GET', '?prefix=' + LOOP_PREFIX + '&per_page=1000');
  if (!Array.isArray(response.result) || response.result_info?.is_truncated !== false) {
    throw new Error('Incomplete inventory');
  }
  const objects = response.result.filter(item => LOOP_KEY.test(item.key));
  if (objects.some(item => !Number.isSafeInteger(item.size) || item.size <= 0)) throw new Error('Missing clip size');
  return objects.sort((a, b) => a.key.localeCompare(b.key));
}

function retentionPlan(standard, objects, incoming) {
  const total = objects.reduce((sum, item) => sum + item.size + 4096, 0);
  const used = Math.max(standard, total);
  const peak = used + incoming + 4096;
  if (!Number.isSafeInteger(peak) || incoming <= 0 || incoming + 4096 > LOOP_RESERVE || peak > LOOP_CAP) return null;
  const remove = [];
  let projected = peak;
  for (const item of objects) {
    if (projected <= LOOP_CAP - LOOP_RESERVE) break;
    if (!LOOP_KEY.test(item.key)) continue;
    remove.push(item.key);
    projected -= item.size;
  }
  if (projected > LOOP_CAP - LOOP_RESERVE || remove.length > 8) return null;
  return remove;
}

async function storeLoopClip(bytes, start) {
  if (!loopConfigured() || loopBusy || !(bytes instanceof Uint8Array) || !bytes.length ||
      bytes.length > LOOP_RESERVE - 4096 || !Number.isSafeInteger(start) ||
      start > Date.now() || Date.now() - start > 600000 || Date.now() - loopLastAttempt < 30000) {
    return { ok: false, reason: 'Recorder unavailable' };
  }
  loopBusy = true;
  loopLastAttempt = Date.now();
  try {
    const reading = await readStorage();
    if (reading.status !== 'ok') return { ok: false, reason: 'Storage check failed' };
    const objects = await loopInventory();
    const remove = retentionPlan(reading.standard, objects, bytes.length);
    if (!remove) return { ok: false, reason: 'Not enough verified space within the 8 GB ceiling' };
    const key = LOOP_PREFIX + start + '-' + require('node:crypto').randomUUID() + '.webm';
    const upload = await loopRequest('PUT', '/' + key, bytes);
    if (upload.result?.key !== key || Number(upload.result.size) !== bytes.length || !upload.result.etag) {
      return { ok: false, reason: 'Upload could not be verified' };
    }
    for (const oldKey of remove) await loopRequest('DELETE', '/' + oldKey);
    r2Snapshot = null;
    return { ok: true, count: objects.length + 1 - remove.length };
  } catch {
    return { ok: false, reason: 'Check R2 access, storage and network' };
  } finally {
    loopBusy = false;
  }
}

function trustedSender(event) {
  return mainWindow && event.sender === mainWindow.webContents
    && event.senderFrame === mainWindow.webContents.mainFrame
    && isAppUrl(event.senderFrame.url);
}

function buildCsp() {
  const html = fs.readFileSync(path.join(webRoot, 'index.html'), 'utf8').replace(/\r\n/g, '\n');
  const hashes = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)]
    .map(match => "'sha256-" + crypto.createHash('sha256').update(match[1]).digest('base64') + "'");
  return [
    "default-src 'self'", "script-src 'self' " + hashes.join(' '),
    "style-src 'self' 'unsafe-inline'", "img-src 'self' blob: data:",
    "media-src 'self' blob:",
    // Phone camera viewer: PeerJS signalling (video peer-to-peer over WebRTC) and the
    // AIRIZ frame relay worker (JPEG snapshots over HTTPS when a firewall blocks WebRTC).
    "connect-src 'self' https://juw12.github.io https://0.peerjs.com wss://0.peerjs.com wss://airiz-relay.juw12.workers.dev", "object-src 'none'",
    "base-uri 'none'", "frame-src 'none'", "form-action 'none'"
  ].join('; ');
}

// Everything the console holds while sharing: the keep-awake requests and the power-plan
// changes (sleep timers, lid). Put back whenever the page goes away.
function releaseSharingPower() {
  powerKeeper?.stop();
  powerPlan?.update({ sleep: false, lid: false }).catch(() => {});
}

async function closeSafely(event) {
  if (closeConfirmed) return;
  event.preventDefault();
  if (closeDialogPending) return;
  closeDialogPending = true;
  try {
    const state = await mainWindow.webContents.executeJavaScript('window.AirizConsole?.getStatus?.() || {}');
    const active = (state.connected && !state.demoMode) || state.macroRunning
      || state.cameraRecording || state.sessionActive;
    if (active) {
      const result = await showDialog({
        type: 'warning', title: 'Finish the device session before closing',
        message: 'A device connection, macro, recording or session is active.',
        detail: 'Closing disconnects this console. It does NOT stop a motor move already sent. Finish or safely stop your bench test first. Unsaved recording/session output may be interrupted.',
        buttons: ['Keep app open', 'Close anyway'], defaultId: 0, cancelId: 0,
        noLink: true
      });
      if (result.response !== 1) return;
    }
    chooser?.cancel();
    // 1.9.1: closing the app stops sharing on purpose, so phones stop reconnecting and the
    // next start does not share again by itself.
    const stopped = await mainWindow.webContents.executeJavaScript(
      'window.AirizRemoteControl && window.AirizRemoteControl.hostCode ? (window.AirizRemoteControl.shareStop(), true) : false'
    ).catch(() => false);
    if (stopped) await new Promise(resolve => setTimeout(resolve, 600));
    releaseSharingPower();
    closeConfirmed = true;
    mainWindow.close();
  } catch {
    // A failed renderer must not silently discard a potentially active session.
    const result = await showDialog({
      type: 'warning', title: 'Close AIRIZ Console?',
      message: 'The console state could not be read.',
      detail: 'Confirm the device is safe before closing. Closing this app is not a motor-stop command.',
      buttons: ['Keep app open', 'Close anyway'], defaultId: 0, cancelId: 0
    });
    if (result.response === 1) {
      closeConfirmed = true;
      mainWindow.destroy();
    }
  } finally {
    closeDialogPending = false;
  }
}

function configurePermissions(appSession) {
  const allowed = new Set(['serial', 'bluetooth', 'media', 'fileSystem', 'clipboard-sanitized-write', 'fullscreen', 'notifications']);
  const approvedMedia = new Set();
  appSession.setPermissionCheckHandler((contents, permission, origin, details) => {
    const trusted = contents === mainWindow?.webContents && allowed.has(permission)
      && (isAppUrl(origin) || isAppUrl(details?.requestingUrl) || isAppUrl(details?.securityOrigin));
    if (!trusted) return false;
    if (permission === 'media') return approvedMedia.has(details?.mediaType);
    return true;
  });
  appSession.setPermissionRequestHandler(async (contents, permission, callback, details) => {
    const trusted = contents === mainWindow?.webContents
      && isAppUrl(details.requestingUrl || contents.getURL());
    if (!trusted || !allowed.has(permission)) {
      callback(false);
      return;
    }
    if (permission === 'media') {
      const names = (details.mediaTypes || []).map(kind => (kind === 'video' ? 'camera' : kind === 'audio' ? 'microphone' : kind));
      const kinds = names.length ? names.join(' and ') : 'camera or microphone';
      const result = await showDialog({
        type: 'question', title: 'AIRIZ device media access',
        message: 'Allow access to ' + kinds + '?',
        detail: 'Media stays in this local console unless you explicitly save or export it, '
          + 'or choose Camera → Share to phone (live view for people with the link). '
          + 'The microphone is only used while you hold Hold to talk: that message goes to the AIRIZ speaker.',
        buttons: ['Deny', 'Allow'], defaultId: 0, cancelId: 0, noLink: true
      });
      if (result.response === 1) {
        for (const kind of details.mediaTypes || []) approvedMedia.add(kind);
      }
      callback(result.response === 1);
      return;
    }
    // File access still uses Chromium's native, user-initiated file/folder picker.
    callback(true);
  });
  appSession.on('file-system-access-restricted', (event, _details, callback) => {
    event.preventDefault();
    callback('tryAgain');
  });
  appSession.on('will-download', (event, item, contents) => {
    if (contents !== mainWindow?.webContents || !isAppUrl(contents.getURL())) {
      event.preventDefault();
      return;
    }
    item.setSaveDialogOptions({
      title: 'Save AIRIZ export',
      defaultPath: path.basename(item.getFilename())
    });
  });
}

async function createWindow() {
  const csp = buildCsp();
  protocol.handle('airiz', async request => {
    const filename = resolveAsset(webRoot, request.url);
    if (!filename || !['GET', 'HEAD'].includes(request.method)) return new Response('Not found', { status: 404 });
    try {
      const content = request.method === 'HEAD' ? null : await fs.promises.readFile(filename);
      return new Response(content, {
        headers: {
          'Content-Type': contentTypes[path.extname(filename).toLowerCase()],
          'Content-Security-Policy': csp,
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'no-store'
        }
      });
    } catch {
      return new Response('Not found', { status: 404 });
    }
  });

  // 1.9.1: sleep timers and the lid action are switched off while sharing and put back
  // afterwards; a killed app is cleaned up here, at the next start.
  powerPlan = windowsPowerPlan({ stateFile: path.join(app.getPath('userData'), 'power-plan-restore.json') });
  powerPlan.recover().catch(() => {});
  powerKeeper = createPowerKeeper(powerSaveBlocker, {
    // The screen only has to stay on where its idle switch-off can end in standby.
    display: () => powerPlan.status.standby !== 'classic'
  });
  powerPlan.detectStandby().then(() => {
    if (powerKeeper.active) powerKeeper.set(true);
  }).catch(() => {});
  mainWindow = new BrowserWindow({
    width: 1460, height: 1040, minWidth: 760, minHeight: 650,
    title: 'AIRIZ Console', backgroundColor: '#0d1117',
    icon: path.join(__dirname, 'assets', 'app.ico'), show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false, contextIsolation: true, sandbox: true,
      webSecurity: true, allowRunningInsecureContent: false,
      spellcheck: false, webviewTag: false
    }
  });
  configurePermissions(session.defaultSession);
  grants = createGrantStore(app.getPath('userData'));
  preferences = createPreferencesStore(app.getPath('userData'));
  nativeText.setLanguage(preferences.get('language'));
  // Only ports the user explicitly chose before are reopened automatically.
  session.defaultSession.setDevicePermissionHandler(details => {
    return details.deviceType === 'serial' && isAppUrl(details.origin) && grants.allows(details.device);
  });
  chooser = createSerialChooser(session.defaultSession, () => mainWindow, port => grants.remember(port));

  // Web Bluetooth device picker: Connect Bluetooth (AIRIZ-BT remote) and the Bluetooth check.
  mainWindow.webContents.on('select-bluetooth-device', (event, devices, callback) => {
    event.preventDefault();
    bluetoothCallback = callback;
    mainWindow.webContents.send('airiz:bluetooth-devices', devices.slice(0, 200).map(device => ({
      id: String(device.deviceId),
      name: String(device.deviceName || '')
    })));
  });
  session.defaultSession.setBluetoothPairingHandler(async (details, callback) => {
    if (details.pairingKind === 'providePin') {
      callback({ confirmed: false });
      return;
    }
    const answer = await showDialog({
      type: 'question', title: 'Pair Bluetooth device?',
      message: 'Pair with the selected Bluetooth device?',
      detail: details.pin ? 'Confirm this PIN matches the device: ' + details.pin : 'Only pair with your own AIRIZ device.',
      buttons: ['Cancel', 'Pair'], defaultId: 0, cancelId: 0, noLink: true
    });
    callback({ confirmed: answer.response === 1 });
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    // 1.11.6: Camera > Open in new window - only the app's own camera page opens in the app.
    if (isCameraWindowUrl(url)) {
      const view = new URL(url).searchParams.get('view');
      const options = {};
      if (['sidekick', 'overlay', 'pip'].includes(view)) {
        const area = require('electron').screen.getDisplayMatching(mainWindow.getBounds()).workArea;
        const side = view === 'sidekick';
        const overlay = view === 'overlay';
        const width = Math.min(area.width - 32, side ? 390 : overlay ? 480 : 336);
        const height = Math.min(area.height - 32, Math.round(width * 0.75) + (side ? 90 : 0));
        Object.assign(options, {
          width, height, minWidth: 288, minHeight: 175,
          x: area.x + area.width - width - 16,
          y: area.y + (side ? 16 : area.height - height - 16),
          title: 'AIRIZ ' + (side ? 'Sidekick' : overlay ? 'Overlay' : 'PiP'),
          alwaysOnTop: true, frame: side, transparent: overlay,
          backgroundColor: overlay ? '#00000000' : '#0d1117',
          resizable: true, maximizable: side, fullscreenable: side
        });
      }
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 1280, height: 760, minWidth: 320, minHeight: 200,
          title: 'AIRIZ camera', backgroundColor: '#000000',
          ...options,
          icon: path.join(__dirname, 'assets', 'app.ico'), autoHideMenuBar: true,
          webPreferences: {
            nodeIntegration: false, contextIsolation: true, sandbox: true,
            webSecurity: true, allowRunningInsecureContent: false,
            spellcheck: false, webviewTag: false
          }
        }
      };
    }
    if (canOpenExternal(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  // The camera window may not open further windows or leave the app.
  mainWindow.webContents.on('did-create-window', child => {
    cameraWindows.add(child);
    applyBackgroundWork();
    child.on('closed', () => {
      cameraWindows.delete(child);
      applyBackgroundWork();
    });
    child.webContents.setWindowOpenHandler(({ url }) => {
      if (canOpenExternal(url)) shell.openExternal(url);
      return { action: 'deny' };
    });
    child.webContents.on('will-navigate', (event, url) => {
      if (!isCameraWindowUrl(url)) event.preventDefault();
    });
    child.webContents.on('will-attach-webview', event => event.preventDefault());
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!isAppUrl(url)) {
      event.preventDefault();
      if (canOpenExternal(url)) shell.openExternal(url);
    }
  });
  mainWindow.webContents.on('will-attach-webview', event => event.preventDefault());
  mainWindow.webContents.on('render-process-gone', () => {
    chooser.cancel();
    if (bluetoothCallback) bluetoothCallback('');
    bluetoothCallback = null;
    releaseSharingPower();
  });
  // A reloaded page is not sharing any more until it says so again.
  mainWindow.webContents.on('did-start-loading', () => {
    releaseSharingPower();
    backgroundWork.sharing = false;
    backgroundWork.detection = false;
    applyBackgroundWork();
  });
  mainWindow.on('close', closeSafely);
  // 1.11.20: 'ready-to-show' does not always fire (seen on Windows: the console kept running
  // with its window hidden, and starting it again did nothing). Show it anyway after a moment.
  const showMainWindow = () => {
    if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible()) mainWindow.show();
  };
  mainWindow.once('ready-to-show', showMainWindow);
  mainWindow.webContents.once('did-finish-load', () => setTimeout(showMainWindow, 1500));
  setTimeout(showMainWindow, 8000);
  mainWindow.on('closed', () => {
    releaseSharingPower();
    mainWindow = null;
    // 1.11.6: a camera window shows the console's camera, so it closes with the console.
    for (const child of cameraWindows) {
      if (!child.isDestroyed()) child.close();
    }
    cameraWindows.clear();
  });

  // 1.9.0: keep the PC awake while sharing; tell the page about sleep and wake-up so the
  // share recovers with the same code at once.
  ipcMain.handle('airiz:keep-awake', (event, flag) => {
    if (!trustedSender(event)) throw new Error('Untrusted sender');
    const active = powerKeeper.set(flag === true);
    // 1.9.1: "Sleep after" / "Hibernate after" -> Never while sharing (Modern Standby laptops
    // on battery end keep-awake requests 5 minutes after the sleep timeout otherwise).
    powerPlan.update({ sleep: flag === true }).catch(() => {});
    return active;
  });
  // 1.9.1: closing the lid does not sleep the PC while sharing (owner's setting put back after).
  ipcMain.handle('airiz:lid-awake', async (event, flag) => {
    if (!trustedSender(event)) throw new Error('Untrusted sender');
    return powerPlan.update({ lid: flag === true });
  });
  ipcMain.handle('airiz:power-status', async event => {
    if (!trustedSender(event)) throw new Error('Untrusted sender');
    return Object.assign({}, powerPlan.status, { keepAwake: powerKeeper.active, screen: powerKeeper.displayHeld });
  });
  // While sharing, a minimized window must keep its timers running (PeerJS heartbeats, relay
  // keepalives, the USB reconnect), or the share code can drop off the server.
  ipcMain.handle('airiz:sharing', (event, flag) => {
    if (!trustedSender(event)) throw new Error('Untrusted sender');
    backgroundWork.sharing = flag === true;
    applyBackgroundWork();
    return flag === true;
  });
  // 1.11.8: Smart detection armed - the camera is still watched while the window is minimized.
  ipcMain.handle('airiz:background-work', (event, flag) => {
    if (!trustedSender(event)) throw new Error('Untrusted sender');
    backgroundWork.detection = flag === true;
    applyBackgroundWork();
    return flag === true;
  });
  // 1.11.4: a device asks to control while this window is minimized or behind others: flash the
  // taskbar button until the owner looks (Windows stops the flash when the window is focused).
  ipcMain.handle('airiz:attention', (event, flag) => {
    if (!trustedSender(event)) throw new Error('Untrusted sender');
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    const wanted = flag === true && !mainWindow.isFocused();
    mainWindow.flashFrame(wanted);
    return wanted;
  });
  // 1.11.15: clicking a "asks to join" Windows pop-up brings the console to the front,
  // also when it was minimized.
  ipcMain.handle('airiz:show-window', event => {
    if (!trustedSender(event)) throw new Error('Untrusted sender');
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
    return true;
  });
  for (const state of ['suspend', 'resume']) {
    powerMonitor.on(state, () => {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('airiz:power', state);
    });
  }

  ipcMain.handle('airiz:loop-configured', event => {
    if (!trustedSender(event)) throw new Error('Untrusted sender');
    return loopConfigured();
  });
  ipcMain.handle('airiz:loop-save', (event, bytes, start) => {
    if (!trustedSender(event)) throw new Error('Untrusted sender');
    return storeLoopClip(bytes, start);
  });
  ipcMain.handle('airiz:r2-storage', async event => {
    if (!trustedSender(event)) throw new Error('Untrusted sender');
    if (r2Snapshot && Date.now() - r2Snapshot.time < 30000) return r2Snapshot.data;
    if (!r2Pending) {
      r2Pending = readStorage().then(data => {
        r2Snapshot = { time: Date.now(), data };
        return data;
      }).finally(() => { r2Pending = null; });
    }
    return r2Pending;
  });
  ipcMain.handle('airiz:app-info', event => {
    if (!trustedSender(event)) throw new Error('Untrusted sender');
    return { version: app.getVersion(), platform: process.platform, packaged: app.isPackaged, offline: true, portable: !!process.env.PORTABLE_EXECUTABLE_FILE };
  });
  ipcMain.handle('airiz:take-team-invite', event => {
    if (!trustedSender(event)) throw new Error('Untrusted sender');
    const invite = pendingTeamInvite;
    pendingTeamInvite = null;
    return invite;
  });
  ipcMain.handle('airiz:bluetooth-choice', (event, id) => {
    if (!trustedSender(event) || typeof id !== 'string' || id.length > 256 || !bluetoothCallback) return false;
    const callback = bluetoothCallback;
    bluetoothCallback = null;
    callback(id);
    return true;
  });
  ipcMain.handle('airiz:take-pending-reconnect', event => {
    if (!trustedSender(event)) throw new Error('Untrusted sender');
    return grants.takePendingReconnect();
  });
  // Ziris PTB team: post a share-code card to the team's Teams workflow. The request is
  // made here (system proxy, no CORS) and only to Power Automate / Teams webhook hosts.
  // Called only by the owner setup button, not on app startup. Return an allowlisted URL only.
  ipcMain.handle('airiz:teams-workflow-clipboard', event => {
    if (!trustedSender(event)) return { ok: false, error: 'Untrusted sender' };
    try {
      const workflowUrl = teamsWorkflowFromClipboard(clipboard.readText());
      return workflowUrl ? { ok: true, workflowUrl } : { ok: false };
    } catch {
      return { ok: false };
    }
  });
  ipcMain.handle('airiz:teams-post', async (event, workflowUrl, body) => {
    if (!trustedSender(event)) return { ok: false, error: 'Untrusted sender' };
    if (!isTeamsWorkflowUrl(workflowUrl)) return { ok: false, error: 'Invalid Teams workflow address.' };
    if (typeof body !== 'string' || body.length > 28000) return { ok: false, error: 'Message too large.' };
    try {
      JSON.parse(body);
    } catch {
      return { ok: false, error: 'Message is not JSON.' };
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      const response = await net.fetch(workflowUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        credentials: 'omit',
        redirect: 'error',
        signal: controller.signal
      });
      return response.ok
        ? { ok: true, status: response.status }
        : { ok: false, status: response.status, error: 'Teams answered HTTP ' + response.status + '.' };
    } catch (error) {
      return { ok: false, error: error && error.name === 'AbortError' ? 'Teams did not answer in time.' : 'No connection to Teams (network or firewall).' };
    } finally {
      clearTimeout(timer);
    }
  });
  ipcMain.handle('airiz:serial-choice', (event, id) => {
    if (!trustedSender(event) || typeof id !== 'string' || id.length > 256) return false;
    return chooser.choose(event.sender, id);
  });

  const { autoUpdater } = require('electron-updater');
  updates = createUpdateController({
    updater: autoUpdater,
    currentVersion: app.getVersion(),
    packaged: app.isPackaged,
    portable: !!process.env.PORTABLE_EXECUTABLE_FILE,
    autoUpdate: preferences.get('autoUpdate'),
    autoInstallDelayMs: 30 * 1000,
    publish: state => {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('airiz:update-state', state);
    },
    getDeviceState: () => mainWindow.webContents.executeJavaScript('window.AirizConsole?.getStatus?.() || null'),
    confirmInstall: async (version, connected) => {
      const answer = await showDialog({
        type: 'question', title: 'Install AIRIZ update?',
        message: 'Install AIRIZ Console ' + version + ' now?',
        detail: (connected
          ? 'The device connection closes briefly, the update installs, and the app restarts and reconnects to the same device automatically. '
          : 'The app installs the update and restarts automatically. ')
          + 'Finish any motion in progress first: closing the port does not stop an already-issued move. This release is unsigned.',
        buttons: ['Not now', 'Install and restart'], defaultId: 1, cancelId: 0, noLink: true
      });
      return answer.response === 1;
    },
    confirmSchedule: async (version, reason) => {
      const answer = await showDialog({
        type: 'question', title: 'Install AIRIZ update when finished?',
        message: 'Install ' + version + ' automatically when ' + waitPhrase(reason) + '?',
        detail: 'You can keep working. When it finishes, the app installs the update, restarts and reconnects to the same device.',
        buttons: ['Not now', 'Install when finished'], defaultId: 1, cancelId: 0, noLink: true
      });
      return answer.response === 1;
    },
    prepareForInstall: async requireIdleMs => {
      const idle = Number(requireIdleMs) > 0 ? Number(requireIdleMs) : 0;
      const result = await mainWindow.webContents.executeJavaScript('window.AirizConsole?.prepareForUpdate?.(' + idle + ') || null');
      if (!result || result.ready !== true) return false;
      if (result.reconnect) grants.savePendingReconnect(result.reconnect);
      chooser.cancel();
      closeConfirmed = true;
      return true;
    },
    abortInstall: async () => {
      closeConfirmed = false;
      if (mainWindow && !mainWindow.isDestroyed()) {
        await mainWindow.webContents.executeJavaScript('window.AirizConsole?.cancelPreparedUpdate?.()');
      }
    },
    openPortable: url => {
      if (canOpenExternal(url)) return shell.openExternal(url);
      throw new Error('Unexpected portable update URL.');
    }
  });
  for (const [channel, action] of [
    ['airiz:update-state', () => updates.snapshot()],
    ['airiz:update-check', () => updates.check()],
    ['airiz:update-download', () => updates.download()],
    ['airiz:update-install', () => updates.install()],
    ['airiz:update-cancel-schedule', () => updates.cancelScheduled()],
    ['airiz:update-cancel-auto-install', () => updates.cancelAutoInstall()]
  ]) {
    ipcMain.handle(channel, event => {
      if (!trustedSender(event)) throw new Error('Untrusted update request.');
      return action();
    });
  }
  ipcMain.handle('airiz:get-auto-update', event => {
    if (!trustedSender(event)) throw new Error('Untrusted update request.');
    return preferences.get('autoUpdate');
  });
  ipcMain.handle('airiz:set-auto-update', (event, enabled) => {
    if (!trustedSender(event)) throw new Error('Untrusted update request.');
    const value = preferences.set('autoUpdate', enabled === true);
    if (updates && updates.setAutoUpdate) updates.setAutoUpdate(value);
    return value;
  });
  if (app.isPackaged) {
    setTimeout(() => updates.check(), 5000).unref();
    setInterval(() => updates.check(), 6 * 60 * 60 * 1000).unref();
  }

  buildAppMenu();
  ipcMain.handle('airiz:set-language', (event, language) => {
    if (!trustedSender(event)) throw new Error('Untrusted language request.');
    if (nativeText.setLanguage(String(language))) buildAppMenu();
    preferences.set('language', nativeText.language());
    return nativeText.language();
  });
  await mainWindow.loadURL('airiz://app/');
}

function buildAppMenu() {
  const t = nativeText.t;
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: t('File'), submenu: [{ label: t('Close AIRIZ Console'), accelerator: 'Alt+F4', click: () => mainWindow.close() }] },
    { label: t('Edit'), submenu: [
      { role: 'undo', label: t('Undo') }, { role: 'redo', label: t('Redo') }, { type: 'separator' },
      { role: 'cut', label: t('Cut') }, { role: 'copy', label: t('Copy') }, { role: 'paste', label: t('Paste') },
      { role: 'selectAll', label: t('Select All') }
    ] },
    { label: t('View'), submenu: [
      { role: 'resetZoom', label: t('Actual Size') }, { role: 'zoomIn', label: t('Zoom In') }, { role: 'zoomOut', label: t('Zoom Out') },
      { type: 'separator' }, { role: 'togglefullscreen', label: t('Toggle Full Screen') }
    ] },
    { label: t('Help'), submenu: [
      { label: t('Check for updates…'), click: () => {
        mainWindow.webContents.send('airiz:show-updates');
        updates.check();
      } },
      { label: t('About AIRIZ Console'), click: () => showDialog({
        title: 'AIRIZ Console', message: 'AIRIZ Console ' + app.getVersion(),
        detail: 'Windows desktop edition. The full interface is bundled locally.\n\nHardware control requires a compatible connected device. UI locking is not a hardware emergency stop.'
      }) },
      { label: t('Release notes and downloads'), click: () => shell.openExternal('https://github.com/juw12/projects/releases/tag/airiz-desktop-v' + app.getVersion()) }
    ] }
  ]));
}

const locked = app.requestSingleInstanceLock();
if (!locked) {
  app.quit();
} else {
  registerDeepLinkHandler();
  app.on('second-instance', (_event, argv) => {
    deliverTeamInvite(findTeamInvite(argv));
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
  app.whenReady().then(createWindow).catch(error => {
    dialog.showErrorBox(nativeText.t('AIRIZ Console startup failed'), error.message);
    app.quit();
  });
  app.on('window-all-closed', () => app.quit());
  // Never leave the PC with the sharing power settings: quit, Windows log-off/shutdown, exit.
  const restorePowerPlan = () => {
    try {
      powerPlan?.releaseAllSync();
    } catch {
      // Put back at the next start instead.
    }
  };
  app.on('will-quit', restorePowerPlan);
  app.on('session-end', restorePowerPlan);
  process.on('exit', restorePowerPlan);
}
