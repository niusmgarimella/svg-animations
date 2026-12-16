import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {createWaveformCollector} from './waveform-engine.mjs';
import {createSilenceDetector} from './silence-detection-engine.mjs';

export async function measureAudioFeatures(ffmpeg, file, settings, {timeoutMs = 60000} = {}) {
  const {format, sampleRateHz, samples} = settings;
  const waveform = settings.waveform ? createWaveformCollector(settings) : null;
  const silence = settings.silence ? createSilenceDetector(settings) : null;
  const filters = [
    'aformat=sample_fmts=flt:sample_rates=' + sampleRateHz, 'asettb=1/sr', 'asetpts=N'
  ];
  if (silence) filters.push(silence.filter);
  const output = waveform ? ['-c:a', 'pcm_f32le', '-f', 'f32le'] : ['-f', 'null'];
  const child = spawn(ffmpeg, [
    '-hide_banner', '-nostats', '-nostdin', '-xerror', '-v', silence ? 'info' : 'error',
    '-protocol_whitelist', 'file', '-f', format, '-i', file, '-map', '0:a:0',
    '-af', filters.join(','), ...output, 'pipe:1'
  ], {windowsHide: true, stdio: ['ignore', waveform ? 'pipe' : 'ignore', 'pipe']});

  let processError, timedOut = false, diagnostic = '';
  const timer = setTimeout(() => {
    timedOut = true;
    child.kill('SIGKILL');
  }, timeoutMs);
  const closed = new Promise(resolve => {
    child.once('error', error => { processError ??= error; });
    child.once('close', (code, signal) => {
      clearTimeout(timer);
      resolve({code, signal});
    });
  });
  const lines = createInterface({input: child.stderr, crlfDelay: Infinity});
  lines.on('line', line => {
    diagnostic = (diagnostic + line + '\n').slice(-4000);
    try {
      silence?.read(line);
    } catch (error) {
      processError ??= error;
      child.kill('SIGKILL');
    }
  });

  try {
    if (waveform) {
      for await (const chunk of child.stdout) waveform.write(chunk);
    }
  } catch (error) {
    processError ??= error;
    child.kill('SIGKILL');
  }
  const {code, signal} = await closed;
  if (timedOut) throw Error('FFmpeg timed out after ' + timeoutMs + ' ms.');
  if (processError) throw processError;
  if (code !== 0) throw Error('FFmpeg exited with ' + (signal ?? code) + '. ' + diagnostic.trim());
  return {
    ...(waveform && {waveform: waveform.finish(samples)}),
    ...(silence && {silence: silence.finish()})
  };
}
