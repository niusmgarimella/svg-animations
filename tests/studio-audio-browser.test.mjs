import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {findVideoBrowser} from '../engine/video/video-encoder.mjs';

const browser = process.env.STUDIO_AUDIO_BROWSER_TEST === '1' ? findVideoBrowser() : undefined;

function studioBrowser(t) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-audio-browser-'));
  const child = spawn(browser, [
    '--headless', '--disable-gpu', '--mute-audio', '--no-first-run', '--no-default-browser-check',
    '--disable-background-networking', '--disable-component-update', '--disable-sync',
    '--remote-debugging-pipe', '--user-data-dir=' + profile, 'about:blank'
  ], {stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe']});
  const [input, output] = child.stdio.slice(3);
  let buffer = '', diagnostic = '', closed = false, id = 0, fatal;
  const pending = new Map();
  function fail(error) {
    fatal ??= error;
    for (const {reject} of pending.values()) reject(fatal);
  }
  const exit = new Promise(resolve => {
    child.on('error', fail);
    child.on('close', (code, signal) => {
      closed = true;
      fail(Error('Chrome exited ' + (signal ?? code) + '. ' + diagnostic));
      resolve();
    });
  });
  child.stderr.setEncoding('utf8').on('data', chunk => { diagnostic = (diagnostic + chunk).slice(-4000); });
  input.on('error', fail);
  output.on('error', fail);
  output.setEncoding('utf8').on('data', data => {
    buffer += data;
    for (let end; (end = buffer.indexOf('\0')) >= 0;) {
      const message = JSON.parse(buffer.slice(0, end));
      buffer = buffer.slice(end + 1);
      const request = pending.get(message.id);
      if (request) {
        if (message.error) request.reject(Error(message.error.message));
        else request.resolve(message.result);
      }
    }
  });
  t.after(async () => {
    if (!closed) child.kill();
    await exit;
    fs.rmSync(profile, {recursive: true, force: true});
  });
  return (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    if (fatal) return reject(fatal);
    const request = ++id;
    const timer = setTimeout(() => done(reject, Error('Timed out in ' + method)), 15000);
    function done(handler, value) {
      clearTimeout(timer);
      pending.delete(request);
      handler(value);
    }
    pending.set(request, {resolve: value => done(resolve, value), reject: error => done(reject, error)});
    input.write(JSON.stringify({id: request, method, params, sessionId}) + '\0');
  });
}

test('Chrome plays local Studio audio, displays English and Telugu, reviews cues and exports JSON',
    {skip: !browser && 'Set STUDIO_AUDIO_BROWSER_TEST=1 with a local Chrome installation', timeout: 25000}, async t => {
  const send = studioBrowser(t);
  const {targetId} = await send('Target.createTarget', {url: 'about:blank'});
  const {sessionId} = await send('Target.attachToTarget', {targetId, flatten: true});
  const page = (method, params) => send(method, params, sessionId);
  await page('Emulation.setDeviceMetricsOverride', {width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false});
  await page('Page.navigate', {url: new URL('../index.html#studio', import.meta.url).href});
  async function evaluate(fn) {
    const result = await page('Runtime.evaluate', {expression: '(' + fn.toString() + ')()',
      awaitPromise: true, returnByValue: true, userGesture: true});
    if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  }

  const imported = await evaluate(async () => {
    window.studioWait = async condition => {
      for (let i = 0; i < 100; i++) {
        if (condition()) return;
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      throw Error('Studio UI did not reach the expected state. ' + document.body.innerText.slice(0, 1800));
    };
    await studioWait(() => document.querySelector('.studio-audio-panel') &&
      document.querySelector('.studio-notice')?.textContent.includes('Preview ready'));
    const panel = document.querySelector('.studio-audio-panel');
    panel.open = true;
    window.studioUpload = (selector, file) => {
      const input = panel.querySelector(selector);
      const transfer = new DataTransfer();
      transfer.items.add(file);
      input.files = transfer.files;
      input.dispatchEvent(new Event('change', {bubbles: true}));
    };
    const sampleRate = 8000, bytes = new Uint8Array(44 + 8 * sampleRate * 2);
    const wav = new DataView(bytes.buffer);
    for (const [offset, text] of [[0, 'RIFF'], [8, 'WAVEfmt '], [36, 'data']]) {
      for (let i = 0; i < text.length; i++) bytes[offset + i] = text.charCodeAt(i);
    }
    for (const [offset, value] of [[4, bytes.length - 8], [16, 16], [24, sampleRate], [28, sampleRate * 2], [40, bytes.length - 44]]) {
      wav.setUint32(offset, value, true);
    }
    for (const [offset, value] of [[20, 1], [22, 1], [32, 2], [34, 16]]) wav.setUint16(offset, value, true);
    for (let i = 0; i < sampleRate * 8; i++) wav.setInt16(44 + i * 2, i < 2500 ? 0 : Math.sin(i / 8) * 8000, true);
    window.studioWaveFixture = new File([bytes], 'studio-voice.wav', {type: 'audio/wav'});
    studioUpload('input[accept^=".wav"]', studioWaveFixture);
    await studioWait(() => panel.querySelector('audio').duration === 8 && panel.querySelector('.studio-audio-meta').textContent.includes('8.000 s'));

    const report = async (data, type) => {
      studioUpload('input[accept^=".json"]', new File([JSON.stringify(data)], type + '.json', {type: 'application/json'}));
      await studioWait(() => panel.querySelector('[role=status]').textContent === 'Imported ' + type + ' report.');
    };
    const base = {filename: 'studio-voice.wav', durationSeconds: 8, status: 'ok', warnings: []};
    const interval = (id, startSeconds, endSeconds) => ({id, startSeconds, endSeconds, durationSeconds: endSeconds - startSeconds});
    await report({...base, metadata: {format: 'wav', codec: 'pcm_s16le', sampleRateHz: sampleRate, channels: 1,
      fileSizeBytes: bytes.length, bitRate: 128000},
    waveform: {resolution: 50, buckets: Array.from({length: 400}, (_, i) => {
      const peak = i < 16 ? 0 : .27 + .24 * Math.abs(Math.sin(i / 8));
      return {startSeconds: i / 50, endSeconds: (i + 1) / 50, min: -peak, max: peak * .88, peak, rms: peak / 2.2};
    })},
    silence: {thresholdDb: -35, minSilenceDuration: .3, summary: {},
      silentIntervals: [{...interval('sil-1', 0, .32), leading: true, trailing: false}],
      activeIntervals: [interval('active-1', .32, 8)]}}, 'analysis');
    await report({...base, transcript: 'Hello studio. నమస్కారం.', configuredLanguage: 'te', provider: 'whisper.cpp',
      segments: [{...interval('speech-a', .4, 1.7), text: 'Hello studio.', timingValid: true},
        {...interval('speech-b', 2, 3.25), text: 'నమస్కారం.', timingValid: true}]}, 'transcription');
    await report({...base, originalScript: 'Hello studio. నమస్కారం. Check timing.', recognizedTranscript: 'Hello studio. నమస్కారం.',
      metrics: {}, reviewRequired: true, segments: [
        {...interval('script-a', .4, 1.7), text: 'Hello studio.', matchedRecognizedText: 'Hello studio.',
          textSimilarity: 1, matchStatus: 'exact-match', timestampSource: 'provider-token', reviewRequired: false},
        {...interval('script-b', 2, 3.25), text: 'నమస్కారం.', matchedRecognizedText: 'నమస్కారం.',
          textSimilarity: 1, matchStatus: 'exact-match', timestampSource: 'provider-token', reviewRequired: false},
        {id: 'script-c', startSeconds: null, endSeconds: null, text: 'Check timing.', matchedRecognizedText: '',
          textSimilarity: 0, matchStatus: 'unmatched', timestampSource: null, reviewRequired: true}
      ]}, 'alignment');
    const canvas = panel.querySelector('.studio-audio-waveform canvas');
    const nonEmpty = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data.some(value => value !== 0);
    return {nonEmpty, english: panel.innerText.includes('Hello studio.'), telugu: panel.innerText.includes('నమస్కారం'),
      unresolved: panel.innerText.includes('Unresolved · Check timing.')};
  });
  assert.deepEqual(imported, {nonEmpty: true, english: true, telugu: true, unresolved: true});

  const result = await evaluate(async () => {
    const panel = document.querySelector('.studio-audio-panel');
    const find = (label, root = panel) => [...root.querySelectorAll('button')].find(button => button.textContent === label);
    panel.querySelector('.studio-audio-clip.studio-audio-narration').click();
    const form = panel.querySelector('form');
    form.querySelector('input').value = '.45';
    form.requestSubmit();
    find('Approve cue').click();
    find('Undo cue edit').click();
    find('Redo cue edit').click();
    const saved = URL.createObjectURL;
    let exported;
    URL.createObjectURL = blob => {
      if (blob.type === 'application/json') exported = blob.text();
      return saved.call(URL, blob);
    };
    document.addEventListener('click', event => { if (event.target.download) event.preventDefault(); }, {once: false});
    find('Download audio timeline JSON').click();
    const data = JSON.parse(await exported);
    URL.createObjectURL = saved;
    const seek = panel.querySelector('[aria-label="Audio timeline seek in seconds"]');
    seek.value = 1;
    seek.dispatchEvent(new Event('input', {bubbles: true}));
    const media = panel.querySelector('audio');
    find('Play').click();
    await studioWait(() => !media.paused && media.currentTime > 1.1);
    find('Pause').click();
    const position = Number(document.querySelector('.studio-transport .studio-time').value.split(' ')[0]);
    panel.scrollIntoView({block: 'start'});
    return {cue: data.narration[0], correction: data.manualCorrections[0].after.start, paused: media.paused,
      aligned: Math.abs(media.currentTime - position) < .04};
  });
  assert.deepEqual(result, {cue: [.45, 1.7, 'Hello studio.'], correction: .45, paused: true, aligned: true});
  const drag = async (coordinates, amount) => {
    await page('Input.dispatchMouseEvent', {type: 'mousePressed', ...coordinates, button: 'left', buttons: 1, clickCount: 1});
    await page('Input.dispatchMouseEvent', {type: 'mouseMoved', x: coordinates.x + amount, y: coordinates.y, button: 'left', buttons: 1});
    await page('Input.dispatchMouseEvent', {type: 'mouseReleased', x: coordinates.x + amount, y: coordinates.y, button: 'left', clickCount: 1});
  };
  const center = await evaluate(() => {
    const clip = [...document.querySelectorAll('.studio-audio-clip.studio-audio-narration')].find(node => node.textContent === 'నమస్కారం.');
    clip.scrollIntoView({block: 'nearest', inline: 'nearest'});
    const {left, top, width} = clip.getBoundingClientRect();
    return {x: left + width / 2, y: top + 10};
  });
  await drag(center, 16);
  const moved = await evaluate(() => [...document.querySelectorAll('.studio-audio-cue-form input')].map(node => node.valueAsNumber));
  assert.ok(moved[0] > 2.1 && Math.abs(moved[1] - moved[0] - 1.25) < .002);
  const handle = await evaluate(() => {
    const {right, top} = document.querySelector('.studio-audio-narration[aria-pressed="true"]').getBoundingClientRect();
    return {x: right - 3, y: top + 10};
  });
  await drag(handle, 16);
  const resizedEnd = await evaluate(() => document.querySelectorAll('.studio-audio-cue-form input')[1].valueAsNumber);
  assert.ok(resizedEnd > moved[1] + .1);
  if (process.env.STUDIO_AUDIO_SCREENSHOT && process.env.STUDIO_SYNC_SCREENSHOT !== '1') {
    const {data} = await page('Page.captureScreenshot', {format: 'png', captureBeyondViewport: false});
    fs.writeFileSync(path.resolve(process.env.STUDIO_AUDIO_SCREENSHOT), Buffer.from(data, 'base64'));
  }
  const native = await evaluate(async () => {
    const panel = document.querySelector('.studio-audio-panel');
    const media = panel.querySelector('audio');
    const useExternal = [...panel.querySelectorAll('label')].find(label => label.textContent.includes('Use external narration')).querySelector('input');
    useExternal.click();
    const transport = document.querySelector('.studio-transport');
    const time = () => Number(transport.querySelector('output').value.split(' ')[0]);
    const start = time();
    [...transport.querySelectorAll('button')].find(button => button.textContent === 'Play').click();
    await studioWait(() => time() > start + .1);
    const externalPaused = media.paused;
    [...transport.querySelectorAll('button')].find(button => button.textContent === 'Pause').click();
    useExternal.click();
    return externalPaused;
  });
  assert.equal(native, true);
  await evaluate(async () => {
    const panel = document.querySelector('.studio-audio-panel');
    const sync = panel.querySelector('.studio-sync-panel');
    sync.open = true;
    const find = (label, root = panel) => [...root.querySelectorAll('button')].find(button => button.textContent === label);
    panel.querySelector('.studio-audio-clip.studio-audio-subtitle').click();
    find('Approve cue').click();
    const replace = [...sync.querySelectorAll('label')].find(label => label.textContent.includes('Replace subtitles')).querySelector('input');
    replace.click();
    find('Generate Synchronization Plan', sync).click();
    await studioWait(() => sync.innerText.includes('Plan compiled successfully'));
    sync.scrollIntoView({block: 'start'});
  });
  if (process.env.STUDIO_AUDIO_SCREENSHOT && process.env.STUDIO_SYNC_SCREENSHOT === '1') {
    const {data} = await page('Page.captureScreenshot', {format: 'png', captureBeyondViewport: false});
    fs.writeFileSync(path.resolve(process.env.STUDIO_AUDIO_SCREENSHOT), Buffer.from(data, 'base64'));
  }
  const synchronized = await evaluate(async () => {
    const panel = document.querySelector('.studio-audio-panel');
    const sync = panel.querySelector('.studio-sync-panel');
    const find = (label, root = panel) => [...root.querySelectorAll('button')].find(button => button.textContent === label);
    const read = () => JSON.parse(localStorage.getItem('animation-studio-story-v1'));
    const original = read();
    const create = URL.createObjectURL;
    let exported;
    URL.createObjectURL = blob => {
      if (blob.type === 'application/json') exported = blob.text();
      return create.call(URL, blob);
    };
    find('Download Synchronized Story JSON', sync).click();
    const download = JSON.parse(await exported);
    URL.createObjectURL = create;
    const speak = window.speechSynthesis?.speak;
    let duplicateSpeech = 0;
    if (speak) window.speechSynthesis.speak = () => duplicateSpeech++;
    find('Preview Synchronized Animation', sync).click();
    await studioWait(() => document.querySelector('.studio-notice').textContent.includes('Synchronized preview ready'));
    const beforeApplied = read().timeline.duration;
    const clock = document.querySelector('.studio-transport .studio-time');
    const previewDuration = Number(clock.value.split('/')[1].trim().split(' ')[0]);
    const media = panel.querySelector('audio');
    find('Restart', panel).click();
    await studioWait(() => !media.paused && media.currentTime > .15);
    find('Pause', panel).click();
    const paused = media.paused;
    const range = panel.querySelector('[aria-label="Audio timeline seek in seconds"]');
    range.value = 1;
    range.dispatchEvent(new Event('input', {bubbles: true}));
    const seeked = Math.abs(media.currentTime - 1) < .02;
    find('Cancel', sync).click();
    await studioWait(() => document.querySelector('.studio-notice').textContent.includes('Preview ready'));
    const cancelled = read().timeline.duration;
    find('Generate Synchronization Plan', sync).click();
    find('Apply Synchronization', sync).click();
    await studioWait(() => document.querySelector('.studio-notice').textContent.includes('Preview ready'));
    const applied = read();
    find('Undo', document.querySelector('.studio-toolbar')).click();
    await studioWait(() => document.querySelector('.studio-notice').textContent.includes('Preview ready'));
    const undone = read();
    find('Redo', document.querySelector('.studio-toolbar')).click();
    await studioWait(() => document.querySelector('.studio-notice').textContent.includes('Preview ready'));
    const redone = read();
    if (speak) window.speechSynthesis.speak = speak;
    return {original: original.timeline.duration, beforeApplied, previewDuration, paused, seeked, cancelled,
      exported: download.timeline.duration, noPlanFields: download.schemaVersion === undefined && download.plan === undefined,
      applied: applied.timeline.duration, subtitles: applied.subtitles, undone: undone.timeline.duration,
      redone: redone.timeline.duration, duplicateSpeech};
  });
  assert.deepEqual(synchronized, {original: 10, beforeApplied: 10, previewDuration: 8, paused: true, seeked: true,
    cancelled: 10, exported: 8, noPlanFields: true, applied: 8, subtitles: [[.4, 1.7, 'Hello studio.']], undone: 10, redone: 8,
    duplicateSpeech: 0});
  const boundaries = await evaluate(async () => {
    const panel = document.querySelector('.studio-audio-panel');
    const audio = panel.querySelector('audio');
    const volume = panel.querySelector('[aria-label="External audio volume"]');
    const seek = panel.querySelector('[aria-label="Audio timeline seek in seconds"]');
    const find = label => [...panel.querySelectorAll('button')].find(button => button.textContent === label);
    volume.value = '.35';
    volume.dispatchEvent(new Event('input', {bubbles: true}));
    const adjusted = audio.volume === .35;
    const bytes = new Uint8Array(await studioWaveFixture.arrayBuffer());
    function recording(seconds) {
      const header = bytes.slice(0, 44);
      const data = new Uint8Array(seconds * 8000 * 2);
      const view = new DataView(header.buffer);
      view.setUint32(4, header.length + data.length - 8, true);
      view.setUint32(40, data.length, true);
      return new File([header, data], 'boundary.wav', {type: 'audio/wav'});
    }
    const stopsAt = async (length, end) => {
      studioUpload('input[accept^=".wav"]', recording(length));
      await studioWait(() => audio.duration === length && !seek.disabled);
      seek.value = end - .15;
      seek.dispatchEvent(new Event('input', {bubbles: true}));
      find('Play').click();
      await studioWait(() => audio.paused && audio.currentTime >= end - .02);
      return Math.abs(audio.currentTime - end) < .04;
    };
    const shorter = await stopsAt(2, 2), longer = await stopsAt(9, 8);
    let released = false;
    const url = audio.src, revoke = URL.revokeObjectURL;
    URL.revokeObjectURL = value => { if (value === url) released = true; revoke.call(URL, value); };
    find('Remove audio').click();
    URL.revokeObjectURL = revoke;
    studioUpload('input[accept^=".wav"]', studioWaveFixture);
    await studioWait(() => audio.duration === 8 && !seek.disabled);
    return {adjusted, shorter, longer, released};
  });
  assert.deepEqual(boundaries, {adjusted: true, shorter: true, longer: true, released: true});
  const stopped = await evaluate(async () => {
    const old = document.querySelector('.studio-audio-panel audio');
    const url = old.src;
    const revoke = URL.revokeObjectURL;
    const released = new Set();
    URL.revokeObjectURL = value => { released.add(value); revoke.call(URL, value); };
    const panel = document.querySelector('.studio-audio-panel');
    [...panel.querySelectorAll('button')].find(button => button.textContent === 'Play').click();
    await studioWait(() => !old.paused);
    studioUpload('input[accept^=".wav"]', new File([studioWaveFixture], 'replacement.wav', {type: 'audio/wav'}));
    await studioWait(() => old.src !== url && old.paused && released.has(url));
    const replacement = old.src;
    location.hash = 'overview';
    await studioWait(() => !document.querySelector('.studio-audio-panel'));
    URL.revokeObjectURL = revoke;
    return old.paused && !old.getAttribute('src') && released.has(replacement);
  });
  assert.equal(stopped, true);
  const exportSettings = await evaluate(async () => {
    location.hash = 'video-export';
    await studioWait(() => document.querySelector('.video-export-layout'));
    const form = document.querySelector('.video-export-layout');
    const controls = text => [...form.querySelectorAll('label')].find(label => label.textContent.includes(text))
      .querySelector('input, select');
    const change = (text, value) => {
      const control = controls(text);
      control.value = value;
      control.dispatchEvent(new Event('input', {bubbles: true}));
    };
    change('Narration WAV or MP3 path', "voice with 'quote'.wav");
    change('Music WAV or MP3 path', 'music.wav');
    change('Measured narration duration', '100000');
    const blocked = [...form.querySelectorAll('p')].some(node => node.textContent.includes('Narration exceeds the full animation'));
    controls('Allow narration truncation').click();
    controls('Loop background music').click();
    controls('Duck music under narration').click();
    change('Narration Start offset', '0.2');
    change('Music Fade-out', '0.3');
    change('Audio bitrate (kbps)', '96');
    change('Audio Timeline report path', 'review.json');
    change('Synchronization report path', 'plan.json');
    return {blocked, command: form.querySelector('.video-export-command').textContent};
  });
  assert.equal(exportSettings.blocked, true);
  for (const flag of ['--allow-audio-trim', '--loop-music', '--duck-music', "--narration-offset '0.2'", "--music-fade-out '0.3'",
    "--audio-bitrate '96'", "--audio-timeline 'review.json'", "--sync-report 'plan.json'"]) {
    assert.ok(exportSettings.command.includes(flag), exportSettings.command);
  }
});
