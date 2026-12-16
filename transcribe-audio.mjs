import {writeFile} from 'node:fs/promises';
import {parseArgs} from 'node:util';
import {transcribeAudio} from './engine/audio/speech-recognition-engine.mjs';

const usage = `Usage: node transcribe-audio.mjs <audio.wav|audio.mp3> [options]

  -l, --language <en|te|auto>     Recognition language (default auto)
  -m, --model <file>             Local whisper.cpp model (or WHISPER_MODEL)
  --whisper-bin <file>           Local whisper-cli (or WHISPER_BIN or PATH)
  --word-timestamps              Include usable provider token timestamps
  --cues                         Include narration/subtitle cue candidates
  --waveform                     Include waveform amplitude buckets
  --no-silence-check             Skip the optional silence cross-check
  --timeout <seconds>            Whisper inference timeout (default 600)
  -o, --output <file.json>        Write to a new file instead of stdout
  -h, --help                     Show this help`;

try {
  const {values, positionals} = parseArgs({allowPositionals: true, options: {
    language: {type: 'string', short: 'l'},
    model: {type: 'string', short: 'm'},
    'whisper-bin': {type: 'string'},
    'word-timestamps': {type: 'boolean'},
    cues: {type: 'boolean'},
    waveform: {type: 'boolean'},
    'no-silence-check': {type: 'boolean'},
    timeout: {type: 'string'},
    output: {type: 'string', short: 'o'},
    help: {type: 'boolean', short: 'h'}
  }});
  if (values.help) console.log(usage);
  else {
    if (positionals.length !== 1) throw Error('Specify exactly one input WAV or MP3 file.');
    const result = await transcribeAudio(positionals[0], {
      language: values.language, modelPath: values.model, executable: values['whisper-bin'],
      wordTimestamps: values['word-timestamps'], includeCues: values.cues,
      includeWaveform: values.waveform,
      silenceCheck: !values['no-silence-check'],
      timeoutMs: values.timeout === undefined ? undefined : Number(values.timeout) * 1000
    });
    const json = JSON.stringify(result, null, 2) + '\n';
    if (values.output !== undefined) await writeFile(values.output, json, {flag: 'wx'});
    else process.stdout.write(json);
    if (result.status === 'error') process.exitCode = 1;
  }
} catch (error) {
  console.error(error.message);
  console.error('Run node transcribe-audio.mjs --help for usage.');
  process.exitCode = 1;
}
