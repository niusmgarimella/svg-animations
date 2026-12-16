export function createAudioTimelinePlayback({
  media, preview, onFile, onUpdate, onError, fingerprintFile, urls = URL,
  requestFrame = callback => requestAnimationFrame(callback), cancelFrame = id => cancelAnimationFrame(id)
}) {
  let file = null, objectUrl, active = false, playing = false, frame, generation = 0, rate = 1, looping = false;
  let lastPresented = null;
  const time = () => Number.isFinite(media.currentTime) ? media.currentTime : 0;
  const limit = () => Math.min(file?.durationSeconds ?? 0, preview.duration() || Infinity);
  const snapshot = () => ({active, playing, ready: Boolean(file?.durationSeconds), time: time(), muted: media.muted, volume: media.volume});

  function update({present = false} = {}) {
    if (present && active) {
      const next = Math.min(time(), preview.duration() || Infinity);
      if (lastPresented !== next && preview.show(next)) lastPresented = next;
    }
    onUpdate(snapshot());
  }

  function pauseMedia() {
    generation++;
    playing = false;
    if (frame !== undefined) cancelFrame(frame);
    frame = undefined;
    media.pause();
  }

  function applyRate() {
    try { media.playbackRate = rate; }
    catch { onError('The browser cannot play this file at the selected speed.'); }
  }

  function releaseFile() {
    pauseMedia();
    active = false;
    lastPresented = null;
    file = null;
    const previous = objectUrl;
    objectUrl = undefined;
    if (previous) {
      media.removeAttribute('src');
      media.load();
      urls.revokeObjectURL(previous);
    }
  }

  function seek(value) {
    if (!active || !Number.isFinite(value)) return;
    media.currentTime = Math.max(0, Math.min(file.durationSeconds, value));
    lastPresented = null;
    update({present: true});
  }

  function queue() {
    if (!playing || frame !== undefined) return;
    frame = requestFrame(() => {
      frame = undefined;
      if (!playing) return;
      if (!finishAtBoundary()) {
        update({present: true});
        queue();
      }
    });
  }

  function finishAtBoundary() {
    if (!playing || !media.ended && time() < limit()) return false;
    const end = limit();
    pauseMedia();
    seek(looping ? 0 : end);
    if (looping) play();
    return true;
  }

  async function play() {
    if (!active || playing || !limit()) return;
    preview.pause();
    if (media.ended || time() >= limit()) seek(0);
    applyRate();
    const token = ++generation;
    playing = true;
    update();
    try {
      await media.play();
      if (token === generation) queue();
    } catch (error) {
      if (token === generation) {
        pauseMedia();
        update({present: true});
        onError(error.name === 'NotAllowedError' ? 'The browser blocked audio playback. Press Play again to allow playback.' :
          'The browser could not play this audio. ' + error.message);
      }
    }
  }

  function loaded() {
    if (!objectUrl || media.currentSrc !== objectUrl) return;
    if (!(Number.isFinite(media.duration) && media.duration > 0)) {
      failed();
      return;
    }
    const firstLoad = !file.durationSeconds;
    file = {...file, durationSeconds: media.duration};
    if (firstLoad) {
      preview.pause();
      active = true;
    }
    onFile(file);
    applyRate();
    update({present: true});
  }
  function failed() {
    if (!objectUrl || media.currentSrc && media.currentSrc !== objectUrl) return;
    releaseFile();
    onFile(null);
    update();
    onError('The browser could not decode this audio. Choose a supported WAV or MP3 file.');
  }
  const listeners = {loadedmetadata: loaded, durationchange: () => { if (file?.durationSeconds) loaded(); },
    error: failed, ended: finishAtBoundary, seeked: () => { if (!playing) update({present: true}); },
    pause: () => {
      if (playing && media.paused && !finishAtBoundary()) {
        pauseMedia();
        update({present: true});
      }
    }};
  for (const [event, listener] of Object.entries(listeners)) media.addEventListener(event, listener);

  return {
    get state() { return snapshot(); },
    replace(next) {
      const format = /\.(wav|mp3)$/i.exec(next?.name ?? '')?.[1].toLowerCase();
      if (!format || !next.size) throw Error('Choose a nonempty WAV or MP3 file.');
      const nextUrl = urls.createObjectURL(next);
      preview.pause();
      releaseFile();
      objectUrl = nextUrl;
      file = {filename: next.name, format, mimeType: next.type || null, size: next.size, durationSeconds: null};
      if (fingerprintFile) {
        file.identityPending = true;
        Promise.resolve().then(() => fingerprintFile(next)).catch(() => undefined).then(fingerprint => {
          if (objectUrl !== nextUrl) return;
          const {identityPending, ...current} = file;
          file = {...current, ...(fingerprint && {audioFingerprint: fingerprint})};
          onFile(file);
        });
      }
      onFile(file);
      media.src = nextUrl;
      media.load();
      update();
    },
    remove() {
      releaseFile();
      onFile(null);
      update();
    },
    enable(enabled, position) {
      if (enabled && !file?.durationSeconds) return;
      pauseMedia();
      active = enabled;
      if (active) { preview.pause(); seek(position); }
      else update();
    },
    play,
    pause() { pauseMedia(); update({present: true}); },
    stop() { pauseMedia(); seek(0); },
    seek,
    step(frames, fps) {
      pauseMedia();
      seek((Math.round(time() * fps) + frames) / fps);
    },
    setSpeed(next) { rate = next; if (active) applyRate(); },
    setLoop(next) { looping = next; },
    mute(next) { media.muted = next; update(); },
    setVolume(volume) { media.volume = Math.max(0, Math.min(1, volume)); update(); },
    destroy() {
      for (const [event, listener] of Object.entries(listeners)) media.removeEventListener(event, listener);
      releaseFile();
    }
  };
}
