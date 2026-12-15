import {spawn} from 'node:child_process';

export async function openVideoCapture(browser, profile, html, {signal} = {}) {
  signal?.throwIfAborted();
  const grouped = process.platform !== 'win32';
  const child = spawn(browser, [
    '--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-background-networking', '--disable-component-update', '--disable-sync',
    '--remote-debugging-pipe', '--user-data-dir=' + profile, 'about:blank'
  ], {detached: grouped, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe']});

  const pending = new Map();
  let stderr = '', buffer = '', sequence = 0, ended, fatal, closing;
  const rejectPending = error => {
    fatal ??= error;
    for (const {reject} of pending.values()) reject(fatal);
    pending.clear();
  };
  const exit = new Promise(resolve => {
    child.once('error', error => rejectPending(Error('Could not start Chromium: ' + error.message, {cause: error})));
    child.once('close', (code, exitSignal) => {
      ended = true;
      rejectPending(Error('Chromium exited (' + (exitSignal ?? code) + ').' + (stderr ? '\n' + stderr.trim() : '')));
      resolve();
    });
  });
  function kill(name) {
    if (!child.pid || (!grouped && ended)) return;
    try {
      if (grouped) process.kill(-child.pid, name);
      else child.kill(name);
    } catch (error) {
      if (error.code !== 'ESRCH') throw error;
    }
  }
  function aborted() {
    rejectPending(signal.reason ?? Error('Video export cancelled.'));
    kill('SIGTERM');
  }
  signal?.addEventListener('abort', aborted, {once: true});

  child.stderr.setEncoding('utf8').on('data', chunk => { stderr = (stderr + chunk).slice(-6000); });
  const [input, output] = child.stdio.slice(3);
  input.on('error', error => {
    // Chromium may close the pipe first. The process exit carries its diagnostics.
    if (!['EPIPE', 'ECONNRESET'].includes(error.code)) rejectPending(error);
  });
  output.on('error', error => rejectPending(error));
  output.setEncoding('utf8').on('data', chunk => {
    buffer += chunk;
    let boundary;
    while ((boundary = buffer.indexOf('\0')) !== -1) {
      const raw = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + 1);
      let message;
      try { message = JSON.parse(raw); }
      catch (error) { rejectPending(Error('Invalid Chromium debugging response.', {cause: error})); return; }
      const request = pending.get(message.id);
      if (!request) continue;
      pending.delete(message.id);
      if (message.error) request.reject(Error(message.error.message));
      else request.resolve(message.result);
    }
  });

  function send(method, params = {}, sessionId, timeout = 30000) {
    if (fatal) return Promise.reject(fatal);
    return new Promise((resolve, reject) => {
      const id = ++sequence;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(Error('Chromium timed out during ' + method + '.'));
      }, timeout);
      pending.set(id, {
        resolve(value) { clearTimeout(timer); resolve(value); },
        reject(error) { clearTimeout(timer); reject(error); }
      });
      input.write(JSON.stringify({id, method, params, sessionId}) + '\0', error => {
        if (!error || ['EPIPE', 'ECONNRESET'].includes(error.code)) return;
        pending.get(id)?.reject(error);
        pending.delete(id);
      });
    });
  }

  let evaluate;
  function close() {
    closing ??= (async () => {
      try {
        if (!ended && !fatal && evaluate) await evaluate('globalThis.videoCapture?.destroy()', 1000).catch(() => {});
        if (!ended && !fatal) void send('Browser.close', {}, undefined, 1000).catch(() => {});
        if (!ended && fatal) kill('SIGTERM');
        if (!ended) {
          const timer = setTimeout(() => kill('SIGKILL'), 2500);
          try { await exit; } finally { clearTimeout(timer); }
        }
      } finally {
        signal?.removeEventListener('abort', aborted);
      }
    })();
    return closing;
  }

  try {
    const {targetId} = await send('Target.createTarget', {url: 'about:blank'});
    const {sessionId} = await send('Target.attachToTarget', {targetId, flatten: true});
    const command = (method, params, timeout) => send(method, params, sessionId, timeout);
    evaluate = async (expression, timeout) => {
      const response = await command('Runtime.evaluate', {expression, awaitPromise: true, returnByValue: true}, timeout);
      if (response.exceptionDetails) {
        throw Error(response.exceptionDetails.exception?.description ?? response.exceptionDetails.text);
      }
      return response.result.value;
    };
    await command('Network.enable');
    await command('Network.emulateNetworkConditions', {
      offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0
    });
    const {frameTree: {frame: {id: frameId}}} = await command('Page.getFrameTree');
    await command('Page.setDocumentContent', {frameId, html});
    const ready = await evaluate('globalThis.videoCapture?.ready', 60000);
    if (!ready || ready.error || !Number.isFinite(ready.duration)) {
      throw Error(ready?.error ?? 'Capture host did not initialize. Inspect the story and embedded artwork.');
    }
    return {
      duration: ready.duration,
      async frame(index, options, layout) {
        try {
          const args = [index, options.fps, options.start, options.width, options.height, layout];
          const result = await evaluate('videoCapture.frame(...' + JSON.stringify(args) + ')', 60000);
          const prefix = 'data:image/png;base64,';
          if (typeof result !== 'string' || !result.startsWith(prefix)) throw Error('Chromium did not return a PNG frame.');
          return Buffer.from(result.slice(prefix.length), 'base64');
        } catch (error) {
          signal?.throwIfAborted();
          throw Error('Unable to capture frame ' + index + ': ' + error.message, {cause: error});
        }
      },
      close
    };
  } catch (error) {
    await close();
    signal?.throwIfAborted();
    throw Error('Could not initialize the Chromium capture host: ' + error.message, {cause: error});
  }
}
