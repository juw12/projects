/* AIRIZ Control Center — dependency-free, progressively enhanced controller. */
(() => {
  'use strict';

  // Adjust the current frame only. Keep a baseline of tile brightness, never old pixels.
  // Median change across each strip rejects moving objects covering part of the picture.
  function correctBands(pixels, width, height, baseline) {
    const columns = 15;
    const strip = Math.max(4, Math.round(height / 90));
    const changes = new Float32Array(columns);
    const offsets = new Float32Array(Math.ceil(height / strip));
    for (let row = 0; row < offsets.length; row++) {
      const y0 = row * strip;
      const y1 = Math.min(y0 + strip, height);
      for (let col = 0; col < columns; col++) {
        const x0 = Math.floor(col * width / columns);
        const x1 = Math.floor((col + 1) * width / columns);
        let sum = 0;
        let samples = 0;
        for (let y = y0; y < y1; y += 2) {
          for (let x = x0; x < x1; x += 3) {
            const p = (y * width + x) * 4;
            sum += pixels[p] + pixels[p + 1] * 2 + pixels[p + 2];
            samples++;
          }
        }
        const level = sum / (4 * samples);
        const index = row * columns + col;
        const delta = (baseline[index] ?? level) - level;
        changes[col] = delta;
        baseline[index] = Math.abs(delta) > 14 ? level : level + 0.85 * delta;
      }
      changes.sort();
      offsets[row] = Math.max(-9, Math.min(9, changes[7] * 0.92));
    }
    for (let y = 0; y < height; y++) {
      const row = Math.max(0, (y + 0.5) / strip - 0.5);
      const first = Math.floor(row);
      const second = Math.min(first + 1, offsets.length - 1);
      const correction = Math.round(offsets[first] + (offsets[second] - offsets[first]) * (row - first));
      if (!correction) continue;
      const end = (y + 1) * width * 4;
      for (let p = y * width * 4; p < end; p += 4) {
        pixels[p] += correction;
        pixels[p + 1] += correction;
        pixels[p + 2] += correction;
      }
    }
  }

  // AIRIZ white-paper reference. Keep black and white endpoints and map
  // the measured paper RGB to its neutral luminance, preserving headroom.
  const paperCurves = [136, 120, 128].map(sample =>
    Uint8ClampedArray.from({ length: 256 }, (_, level) =>
      level <= sample ? level * 124 / sample : 124 + (level - sample) * 131 / (255 - sample)));

  function neutralizePaper(pixels) {
    const [red, green, blue] = paperCurves;
    for (let p = 0; p < pixels.length; p += 4) {
      pixels[p] = red[pixels[p]];
      pixels[p + 1] = green[pixels[p + 1]];
      pixels[p + 2] = blue[pixels[p + 2]];
    }
  }

  function reducePreviewFlicker(video, toolbar) {
    if (!video.requestVideoFrameCallback) return;
    const output = document.createElement('canvas');
    const context = output.getContext('2d', { alpha: false, willReadFrequently: true });
    if (!context) return;
    output.hidden = true;
    output.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:contain;pointer-events:none';
    video.after(output);
    // Float the same corrected frames the operator sees. The recording stream stays raw.
    let previewStream = null;
    let releaseTimer = null;
    function releasePreview() {
      clearTimeout(releaseTimer);
      previewStream?.getTracks().forEach(track => track.stop());
      previewStream = null;
    }
    video.livePreview = () => {
      const source = video.srcObject;
      if (!source?.active) return null;
      const corrected = !output.hidden && typeof output.captureStream === 'function';
      if (corrected) {
        if (!previewStream?.active) previewStream = output.captureStream();
        clearTimeout(releaseTimer);
        releaseTimer = setTimeout(releasePreview, 6000);
      } else if (previewStream) {
        releasePreview();
      }
      return {
        stream: corrected ? previewStream : source,
        transform: video.style.transform,
        fill: video.parentElement.classList.contains('is-fill')
      };
    };
    video.addEventListener('emptied', releasePreview);
    window.addEventListener('pagehide', releasePreview);

    const button = document.createElement('button');
    button.className = 'btn';
    button.title = 'Correct lighting bands in Live without blending frames. Recordings stay unchanged.';
    toolbar.append(button);
    const balance = document.createElement('button');
    balance.className = 'btn';
    balance.id = 'live-white-balance';
    balance.type = 'button';
    balance.title = 'AIRIZ paper correction for this Live preview only. Photos and recordings stay original.';
    toolbar.append(balance);
    let balanced = localStorage.getItem('airiz.1d69.0101.paper') !== 'off';
    function isAiriz() {
      const track = video.srcObject?.getVideoTracks?.()[0];
      return track?.readyState === 'live' && /\(1d69:0101\)/i.test(track.label);
    }
    balance.onclick = () => {
      balanced = !balanced;
      localStorage.setItem('airiz.1d69.0101.paper', balanced ? 'on' : 'off');
      reset();
    };
    const baseline = [];
    let enabled = localStorage.getItem('airiz.correctLighting') !== 'off';
    let pending = null;
    let lastTime = 0;
    function draw(now, metadata) {
      pending = null;
      if ((!enabled && !(balanced && isAiriz())) || video.paused || !video.srcObject || !video.videoWidth) return;
      pending = video.requestVideoFrameCallback(draw);
      const scale = Math.min(1, 1920 / video.videoWidth);
      const width = Math.round(video.videoWidth * scale);
      const height = Math.round(video.videoHeight * scale);
      if (output.width !== width || output.height !== height) {
        output.width = width;
        output.height = height;
        baseline.length = 0;
      }
      if (metadata.mediaTime - lastTime > 0.12) baseline.length = 0;
      lastTime = metadata.mediaTime;
      context.drawImage(video, 0, 0, width, height);
      const frame = context.getImageData(0, 0, width, height);
      if (enabled) correctBands(frame.data, width, height, baseline);
      if (balanced && isAiriz()) neutralizePaper(frame.data);
      context.putImageData(frame, 0, 0);
      output.style.transform = video.style.transform;
      const fit = video.parentElement.classList.contains('is-fill') ? 'cover' : 'contain';
      if (output.style.objectFit !== fit) output.style.objectFit = fit;
      output.hidden = false;
    }
    function reset() {
      if (pending !== null) video.cancelVideoFrameCallback(pending);
      pending = null;
      baseline.length = 0;
      output.hidden = true;
      button.textContent = enabled ? 'Anti-flicker: on' : 'Anti-flicker: off';
      button.setAttribute('aria-pressed', String(enabled));
      balance.hidden = !isAiriz();
      balance.textContent = balanced ? 'White balance: on' : 'White balance: off';
      balance.setAttribute('aria-pressed', String(balanced));
      const active = enabled || (balanced && isAiriz());
      if (active && !video.paused && video.srcObject && video.readyState >= 2) {
        draw(performance.now(), { mediaTime: video.currentTime });
      } else if (active && video.srcObject) {
        pending = video.requestVideoFrameCallback(draw);
      }
    }
    button.type = 'button';
    button.onclick = () => {
      enabled = !enabled;
      reset();
      localStorage.setItem('airiz.correctLighting', enabled ? 'on' : 'off');
    };
    for (const event of ['playing', 'emptied', 'pause']) video.addEventListener(event, reset);
    reset();
  }

  // Show connection health without putting the private code on Live.
  function setupPhoneStatus($) {
    const header = $('live-view').querySelector('header');
    const open = document.createElement('button');
    open.className = 'btn';
    open.type = 'button';
    open.id = 'live-phone';
    open.textContent = 'Connect phone';
    open.onclick = () => {
      const remote = window.AirizRemoteControl;
      if (remote?.hostCode) remote.openShareDialog();
      else $('qc-open')?.click();
    };
    header.append(open);
    function update() {
      const info = window.AirizRemoteControl?.connectionHealth;
      if (!info) return;
      const caption = !info.sharing ? 'Connect phone'
        : info.requests ? `Review requests (${info.requests})`
        : info.approved ? `Phones connected: ${info.approved}`
        : info.online ? 'Phone link ready' : 'Phone link reconnecting';
      if (open.textContent !== caption) open.textContent = caption;
    }
    setInterval(update, 1500);
  }

  function setupLiveView($, api) {
    const content = $('camera-panel-content');
    const live = document.createElement('section');
    live.id = 'live-view';
    live.innerHTML = `
      <header><h1>Live view</h1><button id="zg-open" type="button" class="btn" aria-haspopup="dialog" aria-controls="zg-guide">
        <svg aria-hidden="true" class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M9.4 9a2.65 2.65 0 1 1 4 2.3c-1 .6-1.4 1-1.4 2.2M12 16.5h.01"/></svg>
        Connection guide</button><span id="live-state" role="status">Camera off</span></header>
      <dialog class="help-dialog" id="zg-guide" aria-labelledby="zg-title">
        <div class="dialog-heading">
          <h2 id="zg-title">Connection guide</h2>
          <button type="button" class="btn" id="zg-close" aria-label="Close connection guide">
            <svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M6 18 18 6"/></svg>
          </button>
        </div>
        <ol>
          <li><strong>Connect the motor</strong><p>Plug in a USB data cable. In Live, choose <b>Connect motor</b> and select AIRIZ, usually COM4.</p></li>
          <li><strong>Sign in to Ziris</strong><p>Enter your device username and password under Camera movement. If you see <b>Signed in</b>, you’re ready.</p></li>
          <li><strong>Start the preview</strong><p>Allow camera access when prompted. Keep the lift clear before raising the lens.</p></li>
        </ol>
        <details><summary>Motor connected but no camera?</summary>
          <p>If you only see COM3, connect there and sign in. In <b>Settings → Commands &amp; macros</b>, search for USB mode. Choose <b>UVC (camera)</b> and press Send. After the restart, reconnect on COM4 and sign in again.</p>
        </details>
        <p id="zg-camera-note" role="status"></p>
        <div class="arm-dialog-actions">
          <button class="btn" type="button" id="zg-back">Back to Live</button>
          <button class="btn btn-primary" type="button" id="zg-camera">Start AIRIZ preview</button>
        </div>
      </dialog>
      <div class="live-grid">
        <div class="live-picture">
          <div id="live-source"></div>
          <div id="live-frame"></div>
          <div id="live-actions"></div>
          <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:6px 0">
            <button class="btn" type="button" id="live-night">Auto night: off</button>
            <small id="live-light"></small>
            <button type="button" id="live-follow" class="btn" aria-pressed="false" title="Move with motion in the picture, without recording or alerts">Follow motion</button>
            <small id="follow-status" role="status"></small>
          </div>
        </div>
        <aside class="live-motion">
          <h2>Camera movement</h2>
          <p id="live-link"></p>
          <button class="btn" id="live-connect"></button>
          <section id="zg-card" aria-label="AIRIZ setup">
            <p id="zg-status" role="status"></p>
            <div id="zg-form" hidden>
              <label id="zg-label" for="zg-field">Device username</label>
              <input id="zg-field" type="text" maxlength="128" autocomplete="off" autocapitalize="off" spellcheck="false" />
              <button class="btn btn-primary" type="button" id="zg-send">Continue</button>
            </div>
            <button class="btn" type="button" id="zg-retry" hidden>Check prompt again</button>
          </section>
          <p id="live-tip">If the lens is down, raise it before viewing.</p>
          <button class="btn btn-primary" id="live-rise" disabled>↑ Raise to top</button>
          <div class="live-pad" aria-label="Hold to move">
            <button class="btn" data-hold="rising:1" aria-label="Hold to raise">↑</button>
            <button class="btn" data-hold="pan:1" aria-label="Hold to pan left">←</button>
            <button class="btn btn-danger" id="live-stop" disabled>Stop</button>
            <button class="btn" data-hold="pan:-1" aria-label="Hold to pan right">→</button>
            <button class="btn" data-hold="rising:-1" aria-label="Hold to lower">↓</button>
          </div>
          <p>Hold an arrow key or button to move. Release to stop.</p>
          <button class="btn" id="live-keys" type="button" aria-pressed="false">Arrow keys off</button>
          <button class="btn" id="live-down" disabled>↓ Lower fully</button>
        </aside>
      </div>`;
    content.prepend(live);
    setupPhoneStatus($);
    const video = $('camera-preview');
    const picture = live.querySelector('.live-picture');
    $('live-source').append($('camera-device-select').parentElement, $('btn-camera-refresh'),
      $('btn-camera-start'), $('btn-camera-stop'));
    $('live-frame').append(video.parentElement);
    $('live-actions').append($('btn-camera-snapshot'), $('btn-camera-record'),
      $('btn-camera-popout'));
    picture.append($('camera-status'), $('camera-diagnostic'), $('camera-record-info'),
      document.querySelector('.camera-snapshot-preview-area'));
    document.querySelector('.camera-snapshot').hidden = true;
    document.querySelector('.camera-recording').hidden = true;
    const settings = document.createElement('details');
    settings.className = 'live-settings';
    settings.innerHTML = '<summary>Video settings · resolution, fit and display</summary>';
    live.after(settings);
    settings.append(content.querySelector('.camera-controls'), content.querySelector('.camera-preview-toolbar'));
    content.querySelectorAll('.ptz-group').forEach(group => { group.open = false; });
    const viewModes = document.createElement('div');
    viewModes.id = 'camera-view-modes';
    viewModes.setAttribute('role', 'group');
    viewModes.setAttribute('aria-label', 'Camera views');
    viewModes.innerHTML = `
      <button type="button" class="btn" id="live-pip" title="Picture in picture" aria-pressed="false">PiP</button>
      <button type="button" class="btn" id="live-sidekick" title="Compact panel beside your work" aria-pressed="false">Sidekick</button>
      <button type="button" class="btn" id="live-overlay" title="Floating preview with adjustable opacity" aria-pressed="false">Overlay</button>`;
    viewModes.prepend(document.querySelector('[data-preview-size="fullscreen"]'));
    $('live-actions').insertBefore(viewModes, $('btn-camera-popout'));
    const floatingViews = new Map();
    function openView(mode) {
      const current = floatingViews.get(mode);
      if (current && !current.closed) {
        current.close();
        floatingViews.delete(mode);
        return;
      }
      const popup = window.open('camera-view.html?view=' + mode, 'airiz-' + mode, 'popup=yes');
      if (popup) floatingViews.set(mode, popup);
      else $('camera-status').textContent = 'Camera window could not open. Try again from Live.';
    }
    for (const mode of ['sidekick', 'overlay']) {
      $('live-' + mode).onclick = () => openView(mode);
    }
    // Native PiP bypasses the app's canvas, rotation and mirror settings.
    $('live-pip').onclick = () => openView('pip');
    reducePreviewFlicker(video, $('live-actions'));
    $('live-night').onclick = () => $('ptz-auto-night').click();
    $('live-keys').onclick = () => $('keyboard-toggle').click();
    const guide = $('zg-guide');
    $('zg-open').onclick = () => {
      $('zg-camera-note').textContent = '';
      guide.showModal();
    };
    $('zg-back').onclick = $('zg-close').onclick = () => guide.close();
    const connect = $('live-connect');
    connect.onclick = () => $(api.getStatus().connected ? 'btn-disconnect' : 'btn-connect').click();
    $('live-stop').onclick = () => $('btn-stop-motor').click();
    const arrows = live.querySelectorAll('[data-hold]');
    function label(node, value) {
      if (node.textContent !== value) node.textContent = value;
    }
    function render() {
      if ($('view-camera').hidden) return;
      const status = api.getStatus();
      const automatic = $('ptz-auto-night').checked;
      label($('live-night'), automatic ? 'Auto night: on' : 'Auto night: off');
      $('live-night').setAttribute('aria-pressed', String(automatic));
      label($('live-light'), automatic ? $('ptz-night-state').textContent : 'Manual lighting');
      const track = api.getCameraStream()?.getVideoTracks()[0];
      const playing = track && !track.muted && !video.paused && video.readyState >= 2;
      label($('live-state'), playing ? 'Live · ' + video.videoWidth + ' × ' + video.videoHeight
        : track ? 'Waiting for video' : 'Camera off');
      live.dataset.playing = String(!!playing);
      $('live-tip').title = 'Full travel sends a fixed move, not a measured position.';
      $('btn-camera-start').hidden = !!track;
      $('btn-camera-stop').hidden = !track;
      $('btn-camera-snapshot').disabled = !playing;
      for (const mode of ['pip', 'sidekick', 'overlay']) {
        const popup = floatingViews.get(mode);
        const active = !!(popup && !popup.closed) || (mode === 'pip' && document.pictureInPictureElement === video);
        const control = $('live-' + mode);
        control.disabled = !playing && !active;
        if (control.getAttribute('aria-pressed') !== String(active)) {
          control.setAttribute('aria-pressed', String(active));
        }
      }
      $('live-stop').disabled = $('btn-stop-motor').disabled;
      connect.disabled = $(status.connected ? 'btn-disconnect' : 'btn-connect').disabled;
      label(connect, status.connected ? 'Disconnect' : 'Connect motor');
      $('live-link').dataset.stage = status.zirisStage || 'offline';
      label($('live-link'), status.zirisStage === 'ready' ? 'USB connected · Signed in'
        : status.signInRequired ? 'USB connected' : status.demoMode && status.connected ? 'Demo · no hardware'
        : status.connected ? status.transportLabel + ' connected' : 'Motor disconnected');
      const locked = !$('arm-jog').checked;
      for (const id of ['live-rise', 'live-down', 'live-keys']) $(id).hidden = status.signInRequired;
      const keysOn = !locked && $('keyboard-toggle').getAttribute('aria-pressed') === 'true';
      $('live-tip').hidden = status.signInRequired;
      $('live-keys').disabled = !status.connected || status.macroRunning;
      $('live-keys').setAttribute('aria-pressed', String(keysOn));
      label($('live-keys'), !status.connected ? 'Arrow keys · auto on connect' : keysOn ? 'Arrow keys on' : 'Enable arrow keys');
      const privateMode = $('ptz-card').classList.contains('ptz-privacy');
      label($('live-tip'), status.signInRequired ? 'Sign in above before moving the camera.' : privateMode ? 'Privacy is on. Turn it off under Position to move.'
        : status.connected && locked ? 'Unlock movement in Motor control.'
        : 'If the lens is down, raise it before viewing.');
      arrows.forEach(button => {
        button.disabled = status.signInRequired || !status.connected || status.macroRunning || locked || privateMode;
      });
    }
    render();
    setInterval(render, 400);
  }

  // Add the arrow buttons before ptz.js binds its press-and-hold listeners.
  if (window.airizDesktop) setupLiveView(id => document.getElementById(id), window.AirizConsole);

  function organizeDesktop($, api, views) {
    document.body.classList.add('airiz-home');
    const nav = document.querySelector('.side-nav');
    const container = $('view-camera').parentElement;
    views.camera = ['Live', 'View and control your camera.'];
    $('tab-camera').querySelector('span').textContent = 'Live';
    const tools = ['controller', 'console', 'team', 'guide'];
    for (const tool of tools) $('tab-' + tool).hidden = true;
    function page(name, title, path, markup) {
      views[name] = [title, ''];
      nav.insertAdjacentHTML('beforeend', `<button class="nav-item" id="tab-${name}" role="tab" aria-controls="view-${name}">
        <svg aria-hidden="true" class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>
        <span>${title}</span></button>`);
      container.insertAdjacentHTML('beforeend', `<section class="hub" role="tabpanel" hidden id="view-${name}" aria-labelledby="tab-${name}">${markup}</section>`);
    }
    page('activity', 'Activity', 'M3 12a9 9 0 1 0 9-9 9 9 0 0 0-7 3L3 8M3 3v5h5m4-1v5l3 2', `
      <div class="hub-title"><h1>Activity</h1><button class="btn" id="activity-export">Export CSV</button></div>
      <p>Latest 250 events from this session. Closing the app clears this list.</p>
      <div class="hub-filters"><input id="activity-search" type="search" class="input" placeholder="Search activity" aria-label="Search activity">
        <select id="activity-type" class="select" aria-label="Event type"><option value="">All events</option>
          <option>Camera</option><option>Captures</option><option>Motor</option><option>Motion</option><option>Device</option></select>
        <span id="activity-count" role="status"></span></div>
      <ol id="activity-log"></ol>
      <p id="activity-empty">No matching events. Try a different search or filter.</p>`);
    page('settings', 'Settings', 'M4 6h5m4 0h7M4 12h10m4 0h2M4 18h3m4 0h9M9 4h4v4H9zM14 10h4v4h-4zM7 16h4v4H7z', `
      <div class="hub-title"><h1>Settings</h1><input type="search" class="input" id="tool-search" aria-label="Find a setting" placeholder="Find a setting or tool"></div>
      <div class="hub-groups"></div><p id="tools-empty" hidden>No tools match that search.</p>`);
    const sections = [
      ['Camera', [
        ['Video & display', 'Resolution and preview size', '.live-settings'],
        ['Motion detection', 'Activity zones, alerts and event clips', '#ptz-detect-status'],
        ['Position & privacy', 'Home position, presets and scanning', '#ptz-privacy-on'],
        ['Night vision & lights', 'Automatic night mode and siren', '#ptz-auto-night']]],
      ['Device tools', [
        ['Motor control', 'USB, demo, jog, speed and hardware check', 'tab-controller'],
        ['Commands & macros', 'Command library, scripts and console', 'tab-console'],
        ['Wobble test', 'Measure camera movement', '#wobble-test'],
        ['Session folder', 'Save pictures, video and logs', '.camera-session']]],
      ['Sharing', [
        ['Remote by code', 'Pair or manage a remote connection', 'qc-open'],
        ['Team', 'Members and sharing preferences', 'tab-team']]],
      ['Application', [
        ['Appearance', 'Switch dark, light or system theme', 'theme-toggle'],
        ['Language & region', 'Display language, dates and time', 'btn-language'],
        ['Updates', 'Check the Windows version', 'btn-app-updates'],
        ['Help & history', 'User guide and release notes', 'tab-guide']]]
    ];
    const settings = $('view-settings').querySelector('.hub-groups');
    for (const [label, rows] of sections) {
      const group = document.createElement('section');
      group.innerHTML = `<h2>${label}</h2>`;
      for (const [title, description, target] of rows) {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.target = target;
        button.innerHTML = `<strong>${title}</strong><small>${description}</small>`;
        button.onclick = () => {
          if (!/^[.#]/.test(target)) {
            $(target)?.click();
            return;
          }
          $('tab-camera').click();
          const item = document.querySelector(target);
          for (let node = item; node; node = node.parentElement) {
            if (node.tagName === 'DETAILS') node.open = true;
          }
          const section = item.closest('.ptz-group') || item;
          section.scrollIntoView({ block: 'start' });
          section.querySelector('summary, button, select')?.focus({ preventScroll: true });
        };
        group.append(button);
      }
      settings.append(group);
    }
    $('tool-search').oninput = event => {
      const query = event.target.value.trim().toLowerCase();
      for (const group of settings.children) {
        for (const button of group.querySelectorAll('button')) {
          button.hidden = !button.textContent.toLowerCase().includes(query);
        }
        group.hidden = !group.querySelector('button:not([hidden])');
      }
      $('tools-empty').hidden = !!settings.querySelector('button:not([hidden])');
    };
    const back = document.createElement('button');
    back.className = 'btn hub-back';
    back.textContent = '← Settings';
    back.onclick = () => $('tab-settings').click();
    document.querySelector('.page-intro').before(back);
    setupActivity($, api);
    setupReplay($);
    setupStorage($);
  }

  function setupCloudLoop($) {
    const host = window.airizDesktop;
    const api = window.AirizConsole;
    const video = $('camera-preview');
    const toggle = $('loop-enable');
    const state = $('loop-status');
    const indicator = document.createElement('span');
    indicator.style.fontWeight = '600';
    $('live-state').after(indicator);
    let available = false;
    let recorder = null;
    let pending = false;
    let fault = false;
    let timer;
    let last = '';
    function report(message) {
      state.textContent = message;
      indicator.textContent = toggle.checked ? message : '';
    }
    function pause(message) {
      fault = true;
      report('Cloud paused · ' + message);
      if (recorder?.state === 'recording') recorder.stop();
    }
    function start() {
      if (!available || recorder || !toggle.checked || fault) return;
      const stream = api.getCameraStream();
      const track = stream?.getVideoTracks()[0];
      if (!track || track.readyState !== 'live' || video.paused || video.readyState < 2) {
        report('Cloud ready · waiting for Live');
        return;
      }
      if (!/1d69:0101/i.test(track.label) || api.getStatus().demoMode) {
        report('Cloud paused · select the Ziris USB camera');
        return;
      }
      const chunks = [];
      let bytes = 0;
      const began = Date.now();
      try {
        const segment = new MediaRecorder(new MediaStream([track]), {
          mimeType: 'video/webm;codecs=vp8', videoBitsPerSecond: 1000000
        });
        segment.ondataavailable = event => {
          if (!event.data.size) return;
          chunks.push(event.data);
          bytes += event.data.size;
          if (bytes > 56e6 && segment.state === 'recording') segment.stop();
        };
        segment.onerror = () => pause('Encoder error');
        segment.onstop = async () => {
          clearTimeout(timer);
          recorder = null;
          if (fault) return;
          if (pending || !bytes) return pause('Upload busy or clip empty');
          pending = true;
          try {
            start();
            const data = new Uint8Array(await new Blob(chunks).arrayBuffer());
            const reply = await host.saveLoopClip(data, began);
            if (!reply?.ok) return pause(reply?.reason || 'Upload not confirmed');
            last = reply.count + ' cloud clips';
            if (recorder && !fault) report('● Cloud recording · ' + last);
            window.dispatchEvent(new Event('airiz:storage-changed'));
          } catch {
            pause('Upload failed');
          } finally {
            pending = false;
          }
        };
        segment.start(1000);
        recorder = segment;
        report('● Cloud recording' + (last ? ' · ' + last : ''));
        timer = setTimeout(() => {
          if (segment.state === 'recording') segment.stop();
        }, 300000);
      } catch {
        pause('Video encoder unavailable');
      }
    }
    toggle.onchange = () => {
      fault = false;
      localStorage.setItem('airiz.cloud.loop', toggle.checked ? 'on' : 'off');
      if (toggle.checked) start();
      else {
        report('Cloud recording off');
        if (recorder?.state === 'recording') recorder.stop();
      }
    };
    video.addEventListener('playing', start);
    video.addEventListener('emptied', () => {
      if (recorder?.state === 'recording') recorder.stop();
    });
    host.loopConfigured?.().then(configured => {
      available = configured === true;
      toggle.disabled = !available;
      if (!available) return;
      toggle.checked = localStorage.getItem('airiz.cloud.loop') === 'on';
      if (toggle.checked) start();
      else report('Cloud recording off');
    }).catch(() => report('Cloud connection unavailable'));
  }

  function setupStorage($) {
    const activity = $('view-activity');
    activity.querySelector('.hub-title').insertAdjacentHTML('afterend', `
      <section class="live-settings" aria-label="Cloudflare storage" id="r2-card">
        <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap">
          <strong>Cloudflare R2 · Entire account</strong>
          <span id="r2-state" role="status">Checking storage…</span>
          <button id="r2-refresh" class="btn" style="margin-left:auto">Refresh</button>
        </div>
        <progress id="r2-usage" max="10000000000" aria-label="Standard storage vs 10 GB reference" style="width:100%;margin-top:10px" hidden></progress>
        <p id="r2-detail"></p>
        <p id="r2-headroom">Remaining storage unknown</p>
        <small id="r2-updated"></small>
        <div style="margin-top:12px;display:flex;gap:16px;flex-wrap:wrap">
          <label><input type="checkbox" id="loop-enable" disabled> Auto-record to R2</label>
          <strong id="loop-status">Off · cloud setup required</strong>
        </div>
        <p>5-minute clips · 1 Mbps target · oldest AIRIZ clips rotate first. Up to 211 clips (17 h 35 min) with no other usage. Keep AIRIZ and Live running.</p>
      </section>`);
    setupCloudLoop($);
    const refresh = $('r2-refresh');
    const bar = $('r2-usage');
    const gb = bytes => (bytes / 1e9).toFixed(3) + ' GB';
    let busy = false;
    async function update() {
      if (busy || activity.hidden || document.hidden) return;
      busy = true;
      refresh.disabled = true;
      let reading;
      try {
        reading = await window.airizDesktop.readStorage();
      } catch {
        reading = null;
      }
      const valid = reading?.status === 'ok' && Number.isFinite(reading.standard) && Number.isFinite(reading.infrequent);
      bar.hidden = !valid;
      const stamp = reading?.checked ? new Date(reading.checked).toLocaleString() : '';
      if (valid) {
        const warning = reading.standard >= 8e9;
        const left = Math.max(0, 8e9 - reading.standard - 64e6);
        const clips = Math.floor(left / 37504096);
        const minutes = clips * 5;
        $('r2-headroom').textContent = `${gb(left)} left before rotation · about ${clips} more clips (${Math.floor(minutes/60)} h ${minutes%60} min) at 1 Mbps`;
        bar.value = reading.standard;
        bar.style.accentColor = warning ? '#df9018' : 'var(--color-accent)';
        $('r2-state').textContent = gb(reading.standard) + ' Standard' + (warning ? ' · 8 GB warning reached' : '');
        $('r2-detail').textContent = 'Infrequent Access: ' + gb(reading.infrequent) + ' (billed separately). 10 GB reference only; billing uses GB-months. No hard cap.';
      } else {
        $('r2-headroom').textContent = 'Remaining storage unknown';
        $('r2-state').textContent = reading?.status === 'disabled' ? 'Not enabled at last check' : 'Usage unavailable';
        $('r2-detail').textContent = reading?.status === 'disabled' ? 'Cloudflare reported that R2 is not enabled. No storage amount available.'
          : 'Check the read-only Cloudflare connection. Free space is unknown.';
      }
      $('r2-updated').textContent = (stamp ? 'Checked ' + stamp + ' · ' : '') +
        (reading?.snapshot || reading?.status === 'unconfigured' ? 'Live metrics not connected' : 'Checks every 5 minutes while visible · Metrics may lag');
      refresh.hidden = !!reading?.snapshot || reading?.status === 'unconfigured';
      refresh.disabled = false;
      busy = false;
    }
    new MutationObserver(update).observe(activity, { attributes: true, attributeFilter: ['hidden'] });
    document.addEventListener('visibilitychange', update);
    window.addEventListener('airiz:storage-changed', update);
    refresh.onclick = update;
    setInterval(update, 300000);
  }

  function setupReplay($) {
    $('view-activity').querySelector('.hub-title').insertAdjacentHTML('afterend', `
      <section class="live-settings" aria-label="Local recordings">
        <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap">
          <strong>Recordings</strong>
          <button class="btn" id="choose-videos">Open videos</button>
          <input hidden multiple type="file" accept="video/webm,video/mp4" id="local-clips">
          <select aria-label="Recording" class="select" id="clip-list" style="max-width:50%" hidden></select>
        </div>
        <p id="clip-message" role="status">Use Record in Live. Open saved videos here to replay them by local time.</p>
        <div id="replay-controls" hidden>
          <video id="replay-player" controls playsinline preload="metadata" style="width:100%;max-height:40vh;background:#10191c;border-radius:10px"></video>
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:10px">
            <label>Start <input id="clip-start" type="datetime-local" step="1" class="input" style="width:auto"></label>
            <label>Go to <input id="clip-target" type="datetime-local" step="1" class="input" style="width:auto"></label>
            <button class="btn" id="clip-jump">Jump</button>
            <a class="btn" id="clip-save">Save a copy</a>
            <output id="clip-clock"></output>
          </div>
        </div>
      </section>`);
    const player = $('replay-player');
    const list = $('clip-list');
    const start = $('clip-start');
    const target = $('clip-target');
    const message = $('clip-message');
    let files = [];
    let url;
    const localTime = date => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
    function clock() {
      const epoch = Date.parse(start.value);
      $('clip-clock').textContent = Number.isFinite(epoch)
        ? new Date(epoch + player.currentTime * 1000).toLocaleString() : '';
    }
    function openClip() {
      const file = files[list.selectedIndex];
      if (!file) return;
      player.pause();
      if (url) URL.revokeObjectURL(url);
      url = URL.createObjectURL(file);
      $('clip-save').href = url;
      $('clip-save').download = file.name;
      const match = file.name.match(/^(?:record|airiz-rec)-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})/);
      start.value = match ? localTime(new Date(+match[1], +match[2]-1, +match[3], +match[4], +match[5], +match[6])) : '';
      target.value = start.value;
      message.textContent = match ? 'Start time from the filename. Adjust it if needed.' : 'Enter the recording start time to use clock-time replay.';
      $('replay-controls').hidden = false;
      player.src = url;
      player.load();
    }
    $('choose-videos').onclick = () => $('local-clips').click();
    $('local-clips').onchange = event => {
      const selected = Array.from(event.target.files);
      if (!selected.length) return;
      files = selected.sort((a,b) => b.name.localeCompare(a.name));
      list.replaceChildren(...files.map((file, i) => new Option(file.name, String(i))));
      list.hidden = false;
      list.selectedIndex = 0;
      openClip();
    };
    list.onchange = openClip;
    player.ontimeupdate = clock;
    start.onchange = clock;
    player.onerror = () => { message.textContent = 'Could not play this video. Try a completed AIRIZ recording.'; };
    player.onloadedmetadata = () => {
      if (!Number.isFinite(player.duration)) {
        // MediaRecorder WebM files may omit duration until the final packet is read.
        player.addEventListener('seeked', () => { player.currentTime = 0; }, { once: true });
        player.currentTime = 1e9;
      }
    };
    $('clip-jump').onclick = () => {
      const offset = (Date.parse(target.value) - Date.parse(start.value)) / 1000;
      if (!Number.isFinite(offset) || offset < 0 || offset >= player.duration || !player.readyState) {
        message.textContent = 'Choose a time within this clip, or open a different recording.';
        return;
      }
      player.currentTime = offset;
      message.textContent = 'Playing from ' + new Date(Date.parse(target.value)).toLocaleString();
      player.play().catch(() => { message.textContent = 'Press Play to continue.'; });
    };
    new MutationObserver(() => {
      if ($('view-activity').hidden) player.pause();
    }).observe($('view-activity'), { attributes: true, attributeFilter: ['hidden'] });
  }

  function setupActivity($, api) {
    // Only fixed labels. Never retain raw serial output, images or pairing codes here.
    const recent = [];
    function record(type, label) {
      recent.unshift({ at: new Date(), type, label });
      if (recent.length > 250) recent.pop();
      if (!$('view-activity').hidden) render();
    }
    function matching() {
      const query = $('activity-search').value.trim().toLowerCase();
      const type = $('activity-type').value;
      return recent.filter(row => (!type || type === row.type)
        && `${row.type} ${row.label} ${row.at.toLocaleTimeString()}`.toLowerCase().includes(query));
    }
    function render() {
      const rows = matching();
      $('activity-count').textContent = rows.length + (rows.length === 1 ? ' event' : ' events');
      $('activity-empty').hidden = !!rows.length;
      $('activity-export').disabled = !rows.length;
      $('activity-log').replaceChildren(...rows.map(row => {
        const item = document.createElement('li');
        const stamp = document.createElement('time');
        stamp.dateTime = row.at.toISOString();
        stamp.textContent = row.at.toLocaleTimeString();
        const tag = document.createElement('span');
        tag.textContent = row.type;
        item.append(stamp, tag, row.label);
        return item;
      }));
    }
    $('tab-activity').addEventListener('click', render);
    $('activity-search').oninput = render;
    $('activity-type').onchange = render;
    $('activity-export').onclick = () => {
      const rows = matching().map(row => [row.at.toISOString(), row.type, row.label].join(','));
      const link = document.createElement('a');
      link.download = 'AIRIZ-activity.csv';
      link.href = URL.createObjectURL(new Blob(['Time (UTC),Type,Event\r\n' + rows.join('\r\n')], { type: 'text/csv' }));
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    };
    const captures = new Map([['snapshot', 'Picture taken'], ['still capture', 'Full resolution photo captured'],
      ['record start', 'Recording started'], ['record ended', 'Recording stopped']]);
    window.addEventListener('airiz:capture', event => {
      if (captures.has(event.detail)) record('Captures', captures.get(event.detail));
    });
    window.addEventListener('airiz:lighting', event => {
      record('Camera', event.detail === 'night' ? 'Auto night commands sent' : 'Auto day commands sent');
    });
    window.addEventListener('airiz:motion', () => record('Motion', 'Motion detected'));
    let lastConnection = '';
    const syncConnection = () => {
      const state = api.getStatus();
      const status = state.connected ? (state.demoMode ? 'Demo connected' : 'Motor connected') : 'Motor disconnected';
      if (lastConnection !== status) record('Device', status);
      lastConnection = status;
    };
    new MutationObserver(syncConnection).observe($('connection-status'), { childList: true, attributes: true });
    syncConnection();
    let streaming = false;
    $('camera-preview').addEventListener('playing', () => {
      if (!streaming) record('Camera', 'Live view started');
      streaming = true;
    });
    $('camera-preview').addEventListener('emptied', () => {
      if (streaming) record('Camera', 'Live view ended');
      streaming = false;
    });
    api.onCommandSent(command => {
      const match = /^diag motor (pan|rising) (forward|reverse)\b/.exec(command);
      const prefix = api.getStatus().demoMode ? 'Demo: ' : '';
      if (match) record('Motor', prefix + (match[1] === 'pan' ? 'Pan' : 'Lift') + ' command sent · ' + match[2]);
      if (/^echo 0 > .*motor\/status$/.test(command)) record('Motor', prefix + 'Stop sent');
    });
  }

  function initDashboard() {
    const $ = (id) => document.getElementById(id);
    const api = window.AirizConsole;
    if (!api) return;

    const views = {
      controller: ['Motor control', 'Make your next move. Precision control for your device.'],
      console: ['Commands & macros', 'Your complete command library and repeatable test workflows.'],
      camera: window.airizMobile ? ['Phone camera', 'Local phone-camera preview, not video over Bluetooth.'] : ['Camera workspace', 'Preview, capture, and inspect your device camera.'],
      team: ['Ziris PTB team', 'Owner Juwen Lie with co-admins. Members post share codes to the Ziris PTB Teams chat automatically.'],
      guide: ['Guide & history', 'How to use every part of the AIRIZ console, and how it was built.']
    };
    if (window.airizDesktop) organizeDesktop($, api, views);
    const commandDefinitions = new Map(
      window.AIRIZ_COMMANDS.groups.flatMap((group) => group.commands).map((command) => [command.id, command])
    );
    const jogButtons = [...document.querySelectorAll('[data-jog]')];
    const presetButtons = [...document.querySelectorAll('[data-steps]')];
    // 1.11.16: step presets 100 / 600 / 1100 (was 1 / 10 / 100); the console starts on the first one.
    const JOG_PRESET_STEPS = presetButtons.map((button) => Number(button.dataset.steps));
    const jogInputIds = ['pan-speed', 'pan-steps', 'rising-speed', 'rising-steps'];
    // 1.11.16: left / right controls turn the camera the same way as the arrow. Before, left sent
    // "pan reverse" and the camera picture moved right. "Opposite direction" brings the old mapping
    // back. One setting for the Motor control jog pad, the arrow keys and the PTZ hold arrows.
    const PAN_SWAP_KEY = 'airiz.panArrowsOpposite';
    function panArrowsOpposite() {
      try {
        return localStorage.getItem(PAN_SWAP_KEY) === '1';
      } catch (error) {
        return false;
      }
    }
    function panCommandFor(side) {
      const leftCommand = panArrowsOpposite() ? 'pan-rev' : 'pan-fwd';
      if (side === 'left') return leftCommand;
      return leftCommand === 'pan-fwd' ? 'pan-rev' : 'pan-fwd';
    }
    function applyPanArrows() {
      for (const side of ['left', 'right']) {
        const command = panCommandFor(side);
        const word = command === 'pan-fwd' ? 'forward' : 'reverse';
        const jogButton = document.querySelector('.jog-' + side);
        if (jogButton) {
          jogButton.dataset.jog = command;
          const caption = jogButton.querySelector('span');
          if (caption) caption.textContent = command === 'pan-fwd' ? 'FWD' : 'REV';
          jogButton.setAttribute('aria-label', 'Jog ' + side + ' (pan ' + word + ')');
          jogButton.title = 'Pan ' + word + ' / Arrow ' + side;
        }
        const holdButton = document.querySelector('.ptz-hold-' + side);
        if (holdButton) {
          holdButton.dataset.hold = 'pan:' + (command === 'pan-fwd' ? 1 : -1);
          holdButton.setAttribute('aria-label', 'Hold to turn ' + side + ' (pan ' + word + ')');
        }
      }
      const opposite = panArrowsOpposite();
      document.querySelectorAll('[data-pan-swap]').forEach((button) => {
        button.setAttribute('aria-pressed', String(opposite));
        const label = button.querySelector('span') || button;
        label.textContent = opposite ? 'Left/right: opposite direction' : 'Left/right: same direction';
        button.title = 'Click to switch. Same direction: pressing left turns the camera left. '
          + 'Opposite direction: the old mapping (left = pan reverse).';
      });
    }
    function setPanArrowsOpposite(opposite) {
      try {
        localStorage.setItem(PAN_SWAP_KEY, opposite ? '1' : '0');
      } catch (error) { /* storage blocked: this session only */ }
      applyPanArrows();
    }
    // 1.11.9: Full rise / Full down move the rising axis over its whole travel in one finite move.
    const FULL_TRAVEL_STEPS = 1100;
    const fullTravelButtons = [...document.querySelectorAll('[data-full-travel]')];
    const originalTerminal = document.querySelector('.panel-console');
    const consoleOutput = $('console-output');
    let currentView = 'controller';
    let previewDirection = 'pan-fwd';
    let previewSteps = null;
    let armed = false;
    let keyboardEnabled = false;
    let busy = false;
    let lastConnection = '';
    let bluetoothSending = false;
    let hardwareCheckRunning = false;
    let connectedAt = 0;
    let toastTimeout;
    let animationTimeout;
    let transmitted = 0;
    let received = 0;
    const history = [];
    let historyIndex = 0;
    let historyDraft = '';

    for (const [axis, commandId] of [['pan', 'pan-fwd'], ['rising', 'rising-fwd']]) {
      const command = commandDefinitions.get(commandId);
      const speedParameter = command.params.find((parameter) => parameter.key === 'x');
      const stepsParameter = command.params.find((parameter) => parameter.key === 'y');
      Object.assign($(axis + '-speed'), {
        min: speedParameter.min,
        max: speedParameter.max,
        value: speedParameter.default
      });
      Object.assign($(axis + '-steps'), {
        min: stepsParameter.min,
        max: stepsParameter.max,
        value: JOG_PRESET_STEPS[0]
      });
    }

    function notify(message) {
      clearTimeout(toastTimeout);
      $('ui-toast').textContent = message;
      $('ui-toast').hidden = false;
      toastTimeout = setTimeout(() => { $('ui-toast').hidden = true; }, 4500);
    }

    // ------------------------------------------------------------ 1.11.17: real device facts
    // Send one command and collect what the AIRIZ prints for it, until "#INFO#...#END#" or the
    // shell prompt comes back (or the timeout). The reply also appears in the console as usual.
    const INFO_PATTERN = /#INFO#(-?\d+)(?::([^#]*))?#END#/;
    const PROMPT_PATTERN = /(?:^|\n)[^\n#]{0,40}[#$]$/;
    function cleanReply(raw, command) {
      const lines = String(raw).replace(/\r/g, '').split('\n');
      const kept = lines.filter((line, index) => {
        const trimmed = line.trim();
        if (index === 0 && trimmed === command.trim()) return false;
        return !/^[^#]{0,40}[#$]\s*$/.test(trimmed) || trimmed.includes('#INFO#');
      });
      return kept.join('\n').trim();
    }
    function runDeviceCommand(command, options = {}) {
      const timeoutMs = options.timeoutMs || 4000;
      return new Promise((resolve) => {
        let buffer = '';
        let done = false;
        let settle = null;
        let stop = () => {};
        const started = performance.now();
        const finish = (result) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          clearTimeout(settle);
          stop();
          resolve(Object.assign({
            command,
            raw: buffer,
            output: cleanReply(buffer, command),
            ms: Math.round(performance.now() - started)
          }, result));
        };
        stop = api.onOutput((text) => {
          buffer += text;
          const tail = buffer.replace(/\r/g, '').replace(/\s+$/, '');
          if (INFO_PATTERN.test(buffer) || PROMPT_PATTERN.test(tail)) {
            clearTimeout(settle);
            settle = setTimeout(() => finish({ sent: true, timedOut: false }), 150);
          }
        });
        const timer = setTimeout(() => finish({ sent: true, timedOut: true }), timeoutMs);
        api.sendCommand(command, { quiet: !!options.quiet }).then((sent) => {
          if (!sent) finish({ sent: false, timedOut: false });
        });
      });
    }

    // Firmware the connected AIRIZ reports, next to the firmware the command list was written for.
    const COMMANDS_WRITTEN_FOR = window.AIRIZ_COMMANDS.meta.fwVersion;
    let firmwareTimer = null;
    let firmwareToken = 0;
    let reportedFirmware = '';
    function showFirmware(text, state, title) {
      const element = $('fw-version');
      element.textContent = text;
      element.dataset.state = state || '';
      element.title = title || 'Firmware version the connected AIRIZ reports (diag ver sw)';
    }
    function reportFirmware(version, demo) {
      reportedFirmware = version;
      const same = version === COMMANDS_WRITTEN_FOR;
      showFirmware(version + (demo ? ' (demo)' : ''), same ? 'match' : 'differs', same
        ? 'The AIRIZ reports FW ' + version + ', the firmware this command list was written for.'
        : 'The AIRIZ reports FW ' + version + '; the command list was written for FW ' + COMMANDS_WRITTEN_FOR
          + '. Most commands are the same - if one fails, check its reply in the console.');
    }
    function scheduleFirmwareQuery(delayMs = 1500, attempt = 1) {
      clearTimeout(firmwareTimer);
      const token = ++firmwareToken;
      showFirmware('reading\u2026', 'pending');
      firmwareTimer = setTimeout(async () => {
        const status = api.getStatus();
        if (token !== firmwareToken || !status.connected) return;
        if (status.deviceFirmware) {
          reportFirmware(String(status.deviceFirmware), status.demoMode);
          return;
        }
        if (status.macroRunning || status.voiceBusy) {
          if (attempt < 6) scheduleFirmwareQuery(5000, attempt + 1);
          else showFirmware('not read', 'unknown', 'The console was busy. Run diag ver sw to see it.');
          return;
        }
        const reply = await runDeviceCommand('diag ver sw', { quiet: true, timeoutMs: 3000 });
        if (token !== firmwareToken) return;
        const info = INFO_PATTERN.exec(reply.raw);
        if (info && info[1] === '0' && info[2] && info[2].trim()) {
          reportFirmware(info[2].trim(), api.getStatus().demoMode);
        } else if (attempt < 3) {
          scheduleFirmwareQuery(4000, attempt + 1);
        } else {
          showFirmware('no answer', 'unknown', 'The AIRIZ did not answer diag ver sw. Is it at the shell prompt?');
        }
      }, delayMs);
    }
    function forgetFirmware() {
      clearTimeout(firmwareTimer);
      firmwareToken++;
      reportedFirmware = '';
      showFirmware('not connected', '');
    }

    // Bluetooth self-test: "diag ble on" prints the BlueZ controller dump, then #INFO#<code>#END#.
    function parseBluetoothTest(raw) {
      const info = INFO_PATTERN.exec(raw);
      const address = /\b([0-9A-F]{2}(?::[0-9A-F]{2}){5})\b/i.exec(raw);
      return {
        code: info ? Number(info[1]) : null,
        detail: info && info[2] ? info[2].trim() : '',
        address: address ? address[1].toUpperCase() : ''
      };
    }
    function showBluetoothResult(text, state, title) {
      const element = $('ble-test-result');
      element.textContent = text;
      element.dataset.state = state || '';
      element.title = title || '';
    }

    // Link activity: real bytes to / from the AIRIZ console (sidebar bars, header, last reply).
    const link = { tx: 0, rx: 0, history: [], lastRxAt: 0 };
    api.onOutput((text) => {
      link.rx += String(text).length;
      link.lastRxAt = Date.now();
    });
    api.onCommandSent((line) => {
      link.tx += String(line).length + 2;
    });
    function formatRate(bytes) {
      return bytes < 1000 ? bytes + ' B/s' : (bytes / 1000).toFixed(1) + ' kB/s';
    }
    function replyAge(now) {
      if (!link.lastRxAt || link.lastRxAt < connectedAt) return null;
      return Math.max(0, Math.floor((now - link.lastRxAt) / 1000));
    }
    function ageText(seconds) {
      return seconds < 120 ? seconds + ' s' : Math.floor(seconds / 60) + ' min';
    }
    function renderLinkActivity() {
      const now = Date.now();
      const status = api.getStatus();
      link.history.push(link.tx + link.rx);
      if (link.history.length > 12) link.history.shift();
      $('link-rate').textContent = 'TX ' + formatRate(link.tx) + ' \u00b7 RX ' + formatRate(link.rx);
      link.tx = 0;
      link.rx = 0;
      const bars = $('link-wave').children;
      const scale = Math.log10(1 + 12000);
      for (let index = 0; index < bars.length; index += 1) {
        const value = link.history[link.history.length - bars.length + index] || 0;
        bars[index].style.height = (3 + 30 * Math.min(1, Math.log10(1 + value) / scale)).toFixed(1) + 'px';
      }
      $('link-wave').classList.toggle('live', status.connected);
      const age = replyAge(now);
      let lastText;
      let headerText;
      let dotClass = 'signal-dot';
      if (!status.connected) {
        lastText = status.reconnecting ? 'Reconnecting to the AIRIZ\u2026' : 'No AIRIZ connected';
        headerText = status.reconnecting ? 'RECONNECTING\u2026' : 'NOT CONNECTED';
      } else if (status.demoMode) {
        lastText = 'Demo: simulated replies';
        headerText = 'DEMO \u00b7 SIMULATED';
        dotClass += ' demo';
      } else {
        const label = String(status.transportLabel || 'USB serial').toUpperCase();
        lastText = age === null ? 'No reply yet' : 'Last reply ' + ageText(age) + ' ago';
        headerText = label + ' \u00b7 ' + (age === null ? 'NO REPLY YET' : 'LAST REPLY ' + ageText(age).toUpperCase() + ' AGO');
        if (age !== null && age < 60) dotClass += ' active';
      }
      const setText = (id, value) => {
        const element = $(id);
        if (element && element.textContent !== value) element.textContent = value;
      };
      setText('link-last', lastText);
      setText('header-link-text', headerText);
      if ($('header-link-dot')) $('header-link-dot').className = dotClass;
      if (connectedAt && status.connected) {
        const elapsed = Math.floor((now - connectedAt) / 1000);
        const parts = [Math.floor(elapsed / 3600), Math.floor((elapsed % 3600) / 60), elapsed % 60];
        $('session-clock').textContent = parts.map((part) => String(part).padStart(2, '0')).join(':');
      } else {
        $('session-clock').textContent = '--:--:--';
      }
    }

    // Move check: compare small grey camera frames before and after a jog.
    const probe = { video: null, stream: null, canvas: null, last: null, noise: 1.5, checking: 0, token: 0 };
    function probeVideo() {
      const stream = api.getCameraStream();
      if (!stream) {
        if (probe.video && probe.stream) probe.video.srcObject = null;
        probe.stream = null;
        probe.last = null;
        return null;
      }
      const primary = $('camera-preview');
      if (window.airizDesktop && primary.srcObject === stream) {
        return primary.readyState >= 2 && primary.videoWidth ? primary : null;
      }
      if (!probe.video) {
        const video = document.createElement('video');
        video.muted = true;
        video.playsInline = true;
        video.setAttribute('aria-hidden', 'true');
        video.className = 'motion-probe-video';
        document.body.append(video);
        probe.video = video;
      }
      if (probe.stream !== stream) {
        probe.stream = stream;
        probe.last = null;
        probe.video.srcObject = stream;
        probe.video.play().catch(() => {});
      }
      return probe.video.videoWidth ? probe.video : null;
    }
    function grabGray(video, width = 96) {
      const core = window.AirizPtzCore;
      if (!video || !core) return null;
      const height = Math.max(1, Math.round(width * video.videoHeight / video.videoWidth));
      if (!probe.canvas) probe.canvas = document.createElement('canvas');
      if (probe.canvas.width !== width || probe.canvas.height !== height) {
        probe.canvas.width = width;
        probe.canvas.height = height;
      }
      const context = probe.canvas.getContext('2d', { willReadFrequently: true });
      context.drawImage(video, 0, 0, width, height);
      return core.toGray(context.getImageData(0, 0, width, height).data);
    }
    // Idle sampling once a second: how much the picture changes on its own (sensor noise).
    function sampleCameraNoise() {
      const video = probeVideo();
      if (!video || probe.checking || !window.AirizPtzCore) return;
      const gray = grabGray(video);
      if (probe.last && gray && probe.last.length === gray.length) {
        const difference = window.AirizPtzCore.frameDifference(probe.last, gray);
        // ignore big jumps (something moved in front of the camera, a move from another view)
        if (difference < probe.noise * 4 + 3) probe.noise = probe.noise * 0.8 + difference * 0.2;
      }
      probe.last = gray;
    }
    function showMoveCheck(text, state) {
      const element = $('jog-verify');
      element.textContent = text;
      element.dataset.state = state || '';
    }
    function describeJog(direction, steps) {
      const axis = direction.startsWith('pan') ? 'pan' : 'rising';
      return axis + ' ' + (direction.endsWith('fwd') ? 'forward' : 'reverse') + ' ' + steps + ' steps';
    }
    // Call just before a jog is sent. Returns a function that watches the camera after the send.
    function beginMoveCheck(direction, steps, demo) {
      const token = ++probe.token;
      probe.checking = token;
      if (demo) {
        probe.checking = 0;
        showMoveCheck('Move check: demo - there is no real camera move to check.', 'off');
        return null;
      }
      const video = probeVideo();
      const before = grabGray(video);
      if (!before) {
        showMoveCheck('Move check: sent ' + describeJog(direction, steps) + ', not confirmed (camera preview is off).', 'off');
        probe.checking = 0;
        return null;
      }
      const core = window.AirizPtzCore;
      const axis = direction.startsWith('pan') ? 'pan' : 'rising';
      const speed = Number($(axis + '-speed').value) || 1;
      const expectedMs = core.estimateMoveMs(axis, steps, speed);
      const deadline = Math.max(2500, Math.min(9000, expectedMs * 1.5 + 1500));
      const threshold = Math.max(2.5, probe.noise * 3 + 1);
      showMoveCheck('Move check: watching the camera\u2026', 'pending');
      return async () => {
        const started = performance.now();
        let above = 0;
        while (performance.now() - started < deadline) {
          await new Promise((resolve) => setTimeout(resolve, 120));
          if (token !== probe.token) return;
          const now = grabGray(probeVideo());
          if (!now || now.length !== before.length) break;
          const difference = core.frameDifference(before, now);
          above = difference > threshold ? above + 1 : 0;
          if (above >= 2) {
            const seconds = ((performance.now() - started) / 1000).toFixed(1);
            showMoveCheck('Move check: the camera picture moved \u2713 (' + describeJog(direction, steps) + ', seen after ' + seconds + ' s).', 'ok');
            probe.checking = 0;
            probe.last = null;
            return;
          }
        }
        if (token !== probe.token) return;
        probe.checking = 0;
        probe.last = null;
        showMoveCheck('Move check: no movement seen in the camera picture for ' + describeJog(direction, steps)
          + '. The command was sent - check the AIRIZ (motor power, end of travel) and that the preview shows the AIRIZ camera.', 'warn');
      };
    }

    function getJogCommand(direction, validate = false, fixedSteps = null) {
      const definition = commandDefinitions.get(direction);
      if (!definition) return null;
      const axis = direction.startsWith('pan') ? 'pan' : 'rising';
      const speedInput = $(axis + '-speed');
      const stepsInput = $(axis + '-steps');
      const speed = Number(speedInput.value);
      const steps = fixedSteps === null ? Number(stepsInput.value) : fixedSteps;
      const valid = speedInput.checkValidity() && (fixedSteps !== null || stepsInput.checkValidity())
        && Number.isInteger(speed) && Number.isInteger(steps)
        && steps >= Number(stepsInput.min) && steps <= Number(stepsInput.max)
        && speed >= Number(speedInput.min) && speed <= Number(speedInput.max);
      if (!valid) {
        if (validate) {
          notify('Enter a whole step count from 1 to 99,999 before jogging.');
          stepsInput.reportValidity();
        }
        return null;
      }
      return definition.cmd.replace('{x}', String(speed)).replace('{y}', String(steps));
    }

    function updateParameters() {
      for (const axis of ['pan', 'rising']) {
        const input = $(axis + '-speed');
        $(axis + '-speed-value').value = String(input.value).padStart(2, '0');
        const percentage = (Number(input.value) - Number(input.min)) / (Number(input.max) - Number(input.min)) * 100;
        input.style.setProperty('--fill', percentage + '%');
      }
      for (const button of presetButtons) {
        const selected = $('pan-steps').value === button.dataset.steps
          && $('rising-steps').value === button.dataset.steps;
        button.setAttribute('aria-pressed', String(selected));
      }
      $('jog-command-preview').textContent = getJogCommand(previewDirection, false, previewSteps) || 'Enter a valid step count to preview';
    }

    function setKeyboard(enabled) {
      keyboardEnabled = enabled;
      $('keyboard-toggle').setAttribute('aria-pressed', String(enabled));
      $('keyboard-toggle').querySelector('span').textContent = enabled ? 'Keyboard on' : 'Keyboard off';
    }

    function lockJog(showNotice = false) {
      armed = false;
      $('arm-jog').checked = false;
      setKeyboard(false);
      if (showNotice) notify('Manual jog locked. An already-sent motor move is not stopped.');
      updateAvailability();
    }

    function unlockJog() {
      armed = api.getStatus().connected;
      $('arm-jog').checked = armed;
      // On desktop a fresh connection starts with arrows ready. A manual lock still wins.
      setKeyboard(armed && (!!window.airizDesktop || localStorage.getItem('airiz.keyboard.enabled') !== '0'));
      updateAvailability();
    }

    function updateAvailability() {
      const status = api.getStatus();
      const liveMotion = currentView === 'camera' && window.airizDesktop && status.connected && armed
        && !status.macroRunning && !busy && !$('ptz-card').classList.contains('ptz-privacy');
      if (window.airizDesktop) {
        $('live-rise').disabled = !liveMotion;
        $('live-down').disabled = !liveMotion;
      }
      const canJog = currentView === 'controller' && status.connected && armed
        && !status.macroRunning && !busy;
      jogButtons.forEach(button => { button.disabled = !canJog; });
      fullTravelButtons.forEach(button => { button.disabled = !canJog; });
      $('arm-jog').disabled = !status.connected;
      $('keyboard-toggle').disabled = !status.connected;
      $('btn-send-raw').disabled = !status.connected;
      $('btn-bluetooth-on').disabled = !status.connected || status.macroRunning || bluetoothSending;
      $('btn-hardware-check').disabled = !status.connected || status.macroRunning || hardwareCheckRunning;
      $('hwcheck-run').disabled = !status.connected || status.macroRunning || hardwareCheckRunning;
      const armTitle = !status.connected ? 'Connect to enable jogging'
        : armed ? (status.demoMode ? 'Demo jog enabled' : 'Jog enabled') : 'Jog manually locked';
      const armDescription = !status.connected
        ? 'Connecting enables the jog pad and arrow keys. No motion is sent automatically.'
        : status.macroRunning
          ? 'Macro running: manual jogs are temporarily paused. Your jog and keyboard settings are kept.'
          : !armed
            ? 'Click this switch or Keyboard on to unlock. Locking prevents new jogs only.'
            : status.demoMode
              ? 'Simulated device only. One click or arrow-key press sends one finite jog. No hardware moves.'
              : 'Ready after connection. One click or arrow-key press sends one finite jog. Tab changes and focus loss do not lock it.';
      if ($('arm-title').textContent !== armTitle) $('arm-title').textContent = armTitle;
      if ($('arm-description').textContent !== armDescription) $('arm-description').textContent = armDescription;
    }

    function refreshStatus() {
      const status = api.getStatus();
      const connectionKey = String(status.connected) + ':' + String(status.demoMode) + ':' + String(!!status.reconnecting);
      if (connectionKey !== lastConnection) {
        lastConnection = connectionKey;
        if (status.connected) {
          unlockJog();
          connectedAt = Date.now();
          link.lastRxAt = 0;
          scheduleFirmwareQuery();
        } else {
          lockJog();
          connectedAt = 0;
          forgetFirmware();
          showBluetoothResult('not run', '');
        }
        $('sidebar-status').textContent = status.demoMode && status.connected
          ? 'Demo · no hardware'
          : status.connected ? (status.transportLabel || 'USB serial') + ' connected'
            : status.reconnecting ? 'Reconnecting to the AIRIZ…' : 'Waiting for connection';
        $('transport-note').textContent = status.demoMode && status.connected
          ? 'Simulator active. No commands are sent to hardware.'
          : status.connected
            ? (/^(Bluetooth|Remote)/.test(status.transportLabel || '')
              ? status.transportLabel + (status.deviceFirmware ? ' · FW ' + status.deviceFirmware : '')
              : status.baudRate.toLocaleString() + ' baud · 8N1 · USB serial')
            : window.airizMobile ? 'Discover and verify a Bluetooth command channel, or try Demo.' : 'Connect over USB serial, or try the simulator.';
        $('motion-mode').textContent = status.demoMode && status.connected ? 'DEMO / SIMULATED' : 'MANUAL JOG';
        $('stage-state').textContent = status.demoMode && status.connected
          ? 'SIMULATOR READY' : status.connected ? 'SERIAL CONNECTED' : status.reconnecting ? 'RECONNECTING' : 'STANDBY';
        for (const id of ['sidebar-dot', 'stage-dot']) {
          $(id).className = 'signal-dot' + (status.connected ? status.demoMode ? ' demo' : ' active' : '');
        }
        if (status.demoMode && status.connected) notify('Demo is ready. Try the jog pad — no hardware required.');
      }
      updateAvailability();
    }

    async function jog(direction, fixedSteps = null) {
      const status = api.getStatus();
      const liveTravel = window.airizDesktop && currentView === 'camera'
        && fixedSteps === FULL_TRAVEL_STEPS && direction.startsWith('rising-')
        && !$('ptz-card').classList.contains('ptz-privacy');
      if (busy || (currentView !== 'controller' && !liveTravel) || !status.connected || status.macroRunning) return;
      if (!armed) {
        notify('Jog is manually locked. Click the switch or Keyboard on to unlock.');
        return;
      }
      previewDirection = direction;
      previewSteps = fixedSteps;
      updateParameters();
      const command = getJogCommand(direction, true, fixedSteps);
      if (!command) return;
      busy = true;
      updateAvailability();
      try {
        const steps = fixedSteps === null ? Number($((direction.startsWith('pan') ? 'pan' : 'rising') + '-steps').value) : fixedSteps;
        const watchCamera = beginMoveCheck(direction, steps, status.demoMode);
        const sent = await api.sendCommand(command);
        if (!sent) {
          probe.checking = 0;
          showMoveCheck('Move check: the command was not sent.', 'warn');
          notify('Command not sent. Check the live console for details.');
          return;
        }
        if (watchCamera) watchCamera();
        const stage = $('motion-stage');
        stage.dataset.direction = direction.startsWith('pan')
          ? (direction === panCommandFor('left') ? 'pan-left' : 'pan-right')
          : direction;
        $('stage-state').textContent = status.demoMode ? 'SIMULATED COMMAND' : 'SENT · COMPLETION UNVERIFIED';
        const button = fixedSteps === null
          ? jogButtons.find((item) => item.dataset.jog === direction)
          : fullTravelButtons.find((item) => item.dataset.fullTravel === direction);
        jogButtons.concat(fullTravelButtons).forEach((item) => item.classList.remove('key-active'));
        button.classList.add('key-active');
        if (fixedSteps !== null) {
          notify((direction === 'rising-fwd' ? 'Full rise sent: ' : 'Full down sent: ') + fixedSteps
            + ' steps. Let the camera finish before the next move.');
        }
        clearTimeout(animationTimeout);
        animationTimeout = setTimeout(() => {
          delete stage.dataset.direction;
          jogButtons.concat(fullTravelButtons).forEach((item) => item.classList.remove('key-active'));
          const current = api.getStatus();
          $('stage-state').textContent = current.connected
            ? current.demoMode ? 'SIMULATOR READY' : 'SERIAL CONNECTED'
            : 'STANDBY';
        }, 700);
      } catch (error) {
        notify('Command failed: ' + error.message);
      } finally {
        // Debounce clicks only; this is not a motion-complete timer.
        setTimeout(() => {
          busy = false;
          updateAvailability();
        }, 350);
      }
    }

    function showView(view) {
      if (!views[view]) view = 'controller';
      currentView = view;
      const primary = ['camera', 'activity', 'settings'];
      if (window.airizDesktop) {
        document.body.dataset.workspace = primary.includes(view) ? view : 'tools';
        document.querySelector('.app-container').scrollTop = 0;
        window.scrollTo(0, 0);
      }
      document.body.classList.toggle('desktop-live', !!window.airizDesktop && view === 'camera');
      for (const name of Object.keys(views)) {
        $('view-' + name).hidden = name !== view;
        $('tab-' + name).setAttribute('aria-selected', String(name === view));
        $('tab-' + name).tabIndex = name === view ? 0 : -1;
      }
      if (window.airizDesktop && !primary.includes(view)) {
        $('tab-settings').setAttribute('aria-selected', 'true');
        $('tab-settings').tabIndex = 0;
      }
      $('page-title').textContent = views[view][0];
      const dot = document.createElement('span');
      dot.className = 'title-dot';
      dot.textContent = '.';
      $('page-title').append(dot);
      $('page-description').textContent = views[view][1];
      $('breadcrumb-view').textContent = views[view][0];
      if (view === 'controller') $('controller-terminal-dock').append(originalTerminal);
      if (view === 'console') $('workbench-terminal-dock').append(originalTerminal);
      updateAvailability();
    }

    Object.keys(views).forEach((view) => {
      const tab = $('tab-' + view);
      tab.setAttribute('aria-label', views[view][0]);
      tab.title = views[view][0];
      tab.addEventListener('click', event => {
        showView(view);
        if (window.airizDesktop && view === 'camera' && event.detail > 0) {
          $('live-view').tabIndex = -1;
          $('live-view').focus({ preventScroll: true });
        }
      });
    });
    document.querySelector('.brand').addEventListener('click', (event) => {
      event.preventDefault();
      showView(window.airizDesktop ? 'camera' : 'controller');
    });
    document.querySelector('.side-nav').addEventListener('keydown', (event) => {
      const tabIds = window.airizDesktop ? ['camera', 'activity', 'settings'] : Object.keys(views);
      const currentIndex = tabIds.indexOf(tabIds.includes(currentView) ? currentView : 'settings');
      let nextIndex;
      if (event.key === 'ArrowDown' || event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % tabIds.length;
      if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') nextIndex = (currentIndex + tabIds.length - 1) % tabIds.length;
      if (event.key === 'Home') nextIndex = 0;
      if (event.key === 'End') nextIndex = tabIds.length - 1;
      if (nextIndex === undefined) return;
      event.preventDefault();
      const tab = $('tab-' + tabIds[nextIndex]);
      tab.click();
      tab.focus();
    });

    jogButtons.forEach((button) => {
      button.addEventListener('click', () => jog(button.dataset.jog));
      for (const eventName of ['pointerenter', 'focus']) {
        button.addEventListener(eventName, () => {
          previewDirection = button.dataset.jog;
          previewSteps = null;
          updateParameters();
        });
      }
    });
    applyPanArrows();
    document.querySelectorAll('[data-pan-swap]').forEach((button) => {
      button.addEventListener('click', () => {
        setPanArrowsOpposite(!panArrowsOpposite());
        notify(panArrowsOpposite()
          ? 'Left/right now opposite: left sends pan reverse (old mapping).'
          : 'Left/right now the same direction: left turns the camera left.');
      });
    });
    window.addEventListener('storage', (event) => {
      if (event.key === PAN_SWAP_KEY) applyPanArrows();
    });
    $('full-travel-steps').textContent = FULL_TRAVEL_STEPS + ' steps';
    fullTravelButtons.forEach((button) => {
      button.addEventListener('click', () => jog(button.dataset.fullTravel, FULL_TRAVEL_STEPS));
      for (const eventName of ['pointerenter', 'focus']) {
        button.addEventListener(eventName, () => {
          previewDirection = button.dataset.fullTravel;
          previewSteps = FULL_TRAVEL_STEPS;
          updateParameters();
        });
      }
    });
    jogInputIds.forEach((id) => $(id).addEventListener('input', updateParameters));
    presetButtons.forEach((button) => button.addEventListener('click', () => {
      $('pan-steps').value = button.dataset.steps;
      $('rising-steps').value = button.dataset.steps;
      updateParameters();
    }));

    $('arm-jog').addEventListener('change', () => {
      if ($('arm-jog').checked) unlockJog();
      else lockJog(true);
    });
    $('keyboard-toggle').addEventListener('click', () => {
      if (!api.getStatus().connected) return;
      const next = !keyboardEnabled;
      if (next) {
        armed = true;
        $('arm-jog').checked = true;
      }
      if (!window.airizDesktop) localStorage.setItem('airiz.keyboard.enabled', next ? '1' : '0');
      setKeyboard(next);
      updateAvailability();
      notify(next ? 'Live: hold an arrow key, release to stop. Motor control: one jog per press.' : 'Keyboard jogging is off. The jog pad remains available.');
    });
    $('btn-disconnect').addEventListener('click', () => lockJog(), true);
    // No focus, visibility, view-change or macro-start auto-lock. Key events still
    // require the active controller view, focused app and no editing field/dialog.
    $('btn-bluetooth-on').addEventListener('click', async () => {
      const status = api.getStatus();
      if (!status.connected || status.macroRunning || bluetoothSending) return;
      bluetoothSending = true;
      updateAvailability();
      showBluetoothResult('running\u2026', 'pending');
      try {
        // 1.11.17: read the result instead of only sending the command.
        const reply = await runDeviceCommand(commandDefinitions.get('ble-on').cmd, { timeoutMs: 12000 });
        if (!reply.sent) {
          showBluetoothResult('not sent', 'failed');
          notify('Bluetooth test was not sent. Check the console.');
          return;
        }
        const result = parseBluetoothTest(reply.raw);
        const time = new Date().toLocaleTimeString();
        if (result.code === 0) {
          showBluetoothResult('OK' + (result.address ? ' \u00b7 ' + result.address : ''), 'ok',
            'diag ble on answered #INFO#0 at ' + time + (result.address ? '. Controller address ' + result.address + '.' : '.'));
          notify('Bluetooth self-test passed' + (result.address ? ': controller ' + result.address : '')
            + '. This is a firmware test only - phones connect with Remote by code.');
        } else if (result.code !== null) {
          showBluetoothResult('failed (code ' + result.code + ')', 'failed',
            'diag ble on answered #INFO#' + result.code + (result.detail ? ':' + result.detail : '') + ' at ' + time + '. See the console for the BlueZ output.');
          notify('Bluetooth self-test failed (code ' + result.code + '). The console shows the BlueZ output.');
        } else {
          showBluetoothResult('no result', 'unknown', 'No #INFO# answer within 12 s. See the console.');
          notify('The Bluetooth test gave no result within 12 s. Check the console.');
        }
      } finally {
        bluetoothSending = false;
        updateAvailability();
      }
    });

    // ------------------------------------------------------------ 1.11.17: hardware check (read-only)
    const MOTOR_DIR = '/sys/devices/platform/soc/soc:motor';
    const MOTOR_DUMP = 'for f in ' + MOTOR_DIR + '/*; do [ -f "$f" ] && echo "$(basename "$f") = $(cat "$f" 2>&1)"; done';
    const commandText = (id, fallback) => (commandDefinitions.get(id) || { cmd: fallback }).cmd;
    const HARDWARE_STEPS = [
      { key: 'fw', label: 'Firmware version', command: 'diag ver sw' },
      { key: 'kernel', label: 'Kernel', command: 'uname -a' },
      { key: 'motorFiles', label: 'Motor driver files', command: 'ls -l ' + MOTOR_DIR + '/' },
      { key: 'motorValues', label: 'Motor driver values', command: MOTOR_DUMP },
      { key: 'accId', label: 'Accelerometer ID', command: commandText('acc-id', 'diag acc id') },
      { key: 'acc1', label: 'Accelerometer reading 1', command: commandText('acc-attr', 'diag acc attr') },
      { key: 'acc2', label: 'Accelerometer reading 2', command: commandText('acc-attr', 'diag acc attr'), pauseMs: 400 },
      { key: 'acc3', label: 'Accelerometer reading 3', command: commandText('acc-attr', 'diag acc attr'), pauseMs: 400 },
      { key: 'risingSwitch', label: 'Rising bottom switch', command: commandText('btn-rising', 'diag button get rising-det') },
      { key: 'syncButton', label: 'Sync button', command: commandText('btn-sync', 'diag button get sync-btn') },
      { key: 'alsId', label: 'Light sensor ID', command: commandText('als-id', 'diag als id') },
      { key: 'alsValue', label: 'Light sensor value', command: commandText('als-value', 'diag als value') },
      { key: 'storage', label: 'Storage (/tmp)', command: 'df -h /tmp' },
      { key: 'video', label: 'Video devices on the AIRIZ', command: 'ls /dev/video* 2>&1' }
    ];
    let hardwareReport = '';

    function infoValue(reply) {
      const info = reply && INFO_PATTERN.exec(reply.raw);
      if (!info) return null;
      return { code: Number(info[1]), value: (info[2] || '').trim() };
    }

    async function readCameraControls() {
      const lines = [];
      const facts = { zoom: null, label: '' };
      const stream = api.getCameraStream();
      const track = stream && stream.getVideoTracks()[0];
      if (!track) {
        lines.push('Camera preview is off: start it on the Camera tab to include the camera controls.');
        return { lines, facts };
      }
      const describe = (capabilities, settings) => {
        for (const name of ['width', 'height', 'frameRate', 'zoom', 'pan', 'tilt', 'focusMode', 'focusDistance', 'exposureMode', 'whiteBalanceMode', 'brightness', 'sharpness', 'torch']) {
          if (!(name in capabilities) && !(name in settings)) continue;
          const capability = capabilities[name];
          const range = capability && typeof capability === 'object' && 'min' in capability
            ? capability.min + '..' + capability.max + (capability.step ? ' step ' + capability.step : '')
            : Array.isArray(capability) ? capability.join('/') : capability === undefined ? '-' : String(capability);
          lines.push('  ' + name + ': now ' + (settings[name] === undefined ? '-' : settings[name]) + ', range ' + range);
        }
      };
      facts.label = track.label || 'camera';
      lines.push('Camera: ' + facts.label);
      const capabilities = typeof track.getCapabilities === 'function' ? track.getCapabilities() : {};
      describe(capabilities, track.getSettings ? track.getSettings() : {});
      if (capabilities.zoom) facts.zoom = capabilities.zoom;
      // Browsers only show pan / tilt / zoom when they are asked for: open the same camera once
      // more with those requested, read the controls, and close it again.
      const deviceId = track.getSettings ? track.getSettings().deviceId : '';
      if (!facts.zoom && deviceId && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        let ptzStream = null;
        try {
          ptzStream = await Promise.race([
            navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: deviceId }, pan: true, tilt: true, zoom: true } }),
            new Promise((resolve, reject) => setTimeout(() => reject(new Error('timed out')), 5000))
          ]);
          const ptzTrack = ptzStream.getVideoTracks()[0];
          const ptzCapabilities = ptzTrack.getCapabilities ? ptzTrack.getCapabilities() : {};
          const offered = ['zoom', 'pan', 'tilt'].filter((name) => name in ptzCapabilities);
          lines.push('  Pan/tilt/zoom request: ' + (offered.length ? 'offered ' + offered.map((name) => name + ' ' + ptzCapabilities[name].min + '..' + ptzCapabilities[name].max).join(', ') : 'none offered by the camera'));
          if (ptzCapabilities.zoom) facts.zoom = ptzCapabilities.zoom;
        } catch (error) {
          lines.push('  Pan/tilt/zoom request: could not ask (' + (error && error.message ? error.message : error) + ')');
        } finally {
          if (ptzStream) ptzStream.getTracks().forEach((item) => item.stop());
        }
      }
      return { lines, facts };
    }

    function summarize(results, camera, status) {
      const summary = [];
      const fw = infoValue(results.fw);
      summary.push('Firmware: ' + (fw && fw.code === 0 ? fw.value : 'no answer') + ' (console commands written for FW ' + COMMANDS_WRITTEN_FOR + ')');
      const motorFiles = results.motorFiles && results.motorFiles.output
        ? results.motorFiles.output.split('\n').map((line) => line.trim().split(/\s+/).pop()).filter((name) => name && !/^total$/i.test(name) && !/^\d+$/.test(name))
        : [];
      summary.push('Motor driver files: ' + (motorFiles.length ? motorFiles.join(', ') : 'none listed'));
      const motorValues = results.motorValues ? results.motorValues.output : '';
      const statusLine = /^status = (.*)$/m.exec(motorValues || '');
      if (statusLine) summary.push('Motor "status" file reads: ' + statusLine[1].trim() + (results.moveDuring ? '' : ' (idle)'));
      if (results.moveDuring) {
        const during = /^status = (.*)$/m.exec(results.moveDuring.output || '');
        const after = /^status = (.*)$/m.exec(results.moveAfter ? results.moveAfter.output : '');
        summary.push('Motor "status" during the test move: ' + (during ? during[1].trim() : '-') + ', after: ' + (after ? after[1].trim() : '-')
          + (during && after && during[1].trim() !== after[1].trim() ? ' -> it changes while moving: the console could read "move finished" from it.' : ' -> no change seen.'));
      }
      const accReadings = ['acc1', 'acc2', 'acc3'].map((key) => results[key] && results[key].output).filter(Boolean);
      const accAnswered = accReadings.some((text) => /#INFO#0/.test(text) || /\d/.test(text.replace(/#INFO#-?\d+/g, '')));
      summary.push('Accelerometer: ' + (accAnswered
        ? 'answers (' + (new Set(accReadings).size > 1 ? 'readings change between reads' : 'same reading 3 times') + ') - could show tilt / knocks; see the raw readings below.'
        : 'no usable answer.'));
      const rising = infoValue(results.risingSwitch);
      summary.push('Rising bottom switch: ' + (rising ? rising.value || 'code ' + rising.code : 'no answer'));
      const lux = infoValue(results.alsValue);
      summary.push('Light sensor: ' + (lux ? lux.value || 'code ' + lux.code : 'no answer'));
      summary.push('Camera zoom: ' + (camera.facts.zoom
        ? 'the camera offers zoom ' + camera.facts.zoom.min + '..' + camera.facts.zoom.max + ' to this PC - a real zoom control is possible.'
        : camera.facts.label ? 'no zoom control offered by "' + camera.facts.label + '" - zoom stays digital.' : 'not checked (camera preview off).'));
      if (status.demoMode) summary.unshift('DEMO MODE: the answers below come from the simulator, not from an AIRIZ.');
      return summary;
    }

    async function runHardwareCheck() {
      const status = api.getStatus();
      if (!status.connected || status.macroRunning || hardwareCheckRunning) return;
      hardwareCheckRunning = true;
      updateAvailability();
      $('hwcheck-copy').disabled = true;
      $('hwcheck-save').disabled = true;
      const results = {};
      const log = [];
      const steps = HARDWARE_STEPS.slice();
      const withMove = $('hwcheck-move').checked;
      try {
        for (let index = 0; index < steps.length; index += 1) {
          const step = steps[index];
          if (!api.getStatus().connected) throw new Error('The AIRIZ disconnected.');
          $('hwcheck-status').textContent = 'Reading ' + (index + 1) + ' of ' + steps.length + (withMove ? ' (+ test move)' : '') + ': ' + step.label + '\u2026';
          if (step.pauseMs) await new Promise((resolve) => setTimeout(resolve, step.pauseMs));
          const reply = await runDeviceCommand(step.command, { timeoutMs: 5000 });
          results[step.key] = reply;
          log.push({ label: step.label, reply });
        }
        if (withMove) {
          const panForward = commandDefinitions.get('pan-fwd').cmd.replace('{x}', '1').replace('{y}', '20');
          const panReverse = commandDefinitions.get('pan-rev').cmd.replace('{x}', '1').replace('{y}', '20');
          $('hwcheck-status').textContent = 'Test move: pan 20 steps forward, reading the motor files during the move\u2026';
          if (await api.sendCommand(panForward)) {
            await new Promise((resolve) => setTimeout(resolve, 150));
            results.moveDuring = await runDeviceCommand(MOTOR_DUMP, { timeoutMs: 4000 });
            log.push({ label: 'Motor driver values DURING a 20-step pan move', reply: results.moveDuring });
            await new Promise((resolve) => setTimeout(resolve, 1500));
            results.moveAfter = await runDeviceCommand(MOTOR_DUMP, { timeoutMs: 4000 });
            log.push({ label: 'Motor driver values AFTER the move', reply: results.moveAfter });
            await api.sendCommand(panReverse);
          }
        }
        $('hwcheck-status').textContent = 'Reading the camera controls\u2026';
        const camera = await readCameraControls();
        const now = new Date();
        const lines = [
          'AIRIZ hardware check - ' + now.toLocaleString(),
          'Link: ' + (status.demoMode ? 'demo (simulated)' : status.transportLabel || 'USB serial') + (status.connected && !status.demoMode && status.baudRate ? ' @ ' + status.baudRate + ' baud' : ''),
          '',
          '== Summary ==',
          ...summarize(results, camera, status).map((line) => '- ' + line),
          '',
          '== Camera controls (this PC) ==',
          ...camera.lines,
          '',
          '== Raw answers =='
        ];
        for (const entry of log) {
          const reply = entry.reply;
          lines.push('');
          lines.push('[' + entry.label + ']  $ ' + reply.command + '   (' + (reply.sent ? (reply.timedOut ? 'no prompt after ' : '') + (reply.ms / 1000).toFixed(1) + ' s' : 'not sent') + ')');
          lines.push(reply.output || '(no answer)');
        }
        hardwareReport = lines.join('\n');
        $('hwcheck-report').textContent = hardwareReport;
        $('hwcheck-status').textContent = 'Done. Save the report and send it to the Ziris PTB team.';
        $('hwcheck-copy').disabled = false;
        $('hwcheck-save').disabled = false;
      } catch (error) {
        $('hwcheck-status').textContent = 'Stopped: ' + (error && error.message ? error.message : error);
      } finally {
        hardwareCheckRunning = false;
        updateAvailability();
      }
    }

    $('btn-hardware-check').addEventListener('click', () => {
      $('hwcheck-dialog').showModal();
      updateAvailability();
    });
    $('hwcheck-close').addEventListener('click', () => $('hwcheck-dialog').close());
    $('hwcheck-run').addEventListener('click', runHardwareCheck);
    $('hwcheck-copy').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(hardwareReport);
        $('hwcheck-status').textContent = 'Report copied.';
      } catch (error) {
        $('hwcheck-status').textContent = 'Could not copy: select the report text and press Ctrl+C.';
      }
    });
    $('hwcheck-save').addEventListener('click', () => {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const url = URL.createObjectURL(new Blob([hardwareReport + '\n'], { type: 'text/plain' }));
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'airiz-hardware-check-' + stamp + '.txt';
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      $('hwcheck-status').textContent = 'Report saved as ' + anchor.download + '.';
    });

    function openHelp() {
      $('shortcuts-dialog').showModal();
    }
    $('btn-shortcuts').addEventListener('click', openHelp);
    $('btn-shortcuts-mobile').addEventListener('click', openHelp);
    $('close-shortcuts').addEventListener('click', () => $('shortcuts-dialog').close());
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        if (document.querySelector('dialog[open]')) return;
        lockJog(keyboardEnabled || armed);
        // Escape also halts a move in progress (motor driver stop).
        if (api.getStatus().connected && typeof api.stopMotor === 'function') api.stopMotor();
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
      if (document.querySelector('dialog[open]')) return;
      const target = event.target;
      if (target.closest('input, textarea, select, [contenteditable="true"], .side-nav')) return;
      if (event.key === '?') {
        event.preventDefault();
        openHelp();
        return;
      }
      if (event.key === '/' && (currentView === 'controller' || currentView === 'console')) {
        event.preventDefault();
        $('raw-command').focus();
        return;
      }
      const directions = {
        ArrowUp: 'rising-fwd',
        ArrowDown: 'rising-rev',
        ArrowLeft: panCommandFor('left'),
        ArrowRight: panCommandFor('right')
      };
      if (keyboardEnabled && armed && document.hasFocus() && !document.hidden
          && currentView === 'controller' && directions[event.key]) {
        event.preventDefault();
        jog(directions[event.key]);
      }
    });

    $('btn-send-raw').addEventListener('click', () => {
      $('raw-command').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      $('raw-command').focus();
    });
    $('raw-command').addEventListener('keydown', (event) => {
      const input = $('raw-command');
      if (event.key === 'Enter' && input.value.trim()) {
        if (history[history.length - 1] !== input.value.trim()) history.push(input.value.trim());
        if (history.length > 100) history.shift();
        historyIndex = history.length;
        historyDraft = '';
      } else if (event.key === 'ArrowUp' && history.length) {
        event.preventDefault();
        if (historyIndex === history.length) historyDraft = input.value;
        historyIndex = Math.max(0, historyIndex - 1);
        input.value = history[historyIndex];
      } else if (event.key === 'ArrowDown' && history.length) {
        event.preventDefault();
        historyIndex = Math.min(history.length, historyIndex + 1);
        input.value = historyIndex === history.length ? historyDraft : history[historyIndex];
      }
    }, true);
    $('console-filter').addEventListener('change', () => {
      consoleOutput.dataset.filter = $('console-filter').value;
    });
    new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node.nodeType !== Node.ELEMENT_NODE) continue;
          if (node.classList.contains('command')) transmitted++;
          if (node.classList.contains('response')) received++;
        }
      }
      $('tx-count').textContent = String(transmitted).padStart(2, '0');
      $('rx-count').textContent = String(received).padStart(2, '0');
    }).observe(consoleOutput, { childList: true });
    new MutationObserver(refreshStatus).observe($('connection-status'), { childList: true, attributes: true });
    new MutationObserver(refreshStatus).observe($('macro-progress'), { childList: true, subtree: true });

    function updateThemeMeta() {
      $('theme-color-meta').content = getComputedStyle(document.documentElement).getPropertyValue('--color-bg').trim();
    }
    new MutationObserver(updateThemeMeta).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', updateThemeMeta);
    $('reference-fw').textContent = window.AIRIZ_COMMANDS.meta.fwVersion;
    $('data-source').textContent = COMMANDS_WRITTEN_FOR;
    $('data-source').title = 'From ' + window.AIRIZ_COMMANDS.meta.source;
    setInterval(() => {
      refreshStatus();
      renderLinkActivity();
      sampleCameraNoise();
    }, 1000);
    renderLinkActivity();
    if (window.airizDesktop) {
      $('live-rise').onclick = () => jog('rising-fwd', FULL_TRAVEL_STEPS);
      $('live-down').onclick = () => jog('rising-rev', FULL_TRAVEL_STEPS);
      $('btn-camera-toggle').click();
      showView('camera');
    } else {
      showView('controller');
    }
    refreshStatus();
    updateParameters();
    updateThemeMeta();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initDashboard);
  } else {
    initDashboard();
  }
})();
