import {writeFile} from 'node:fs/promises';
import {analyzeAudio} from './engine/audio/audio-analysis-engine.mjs';

const usage = `Usage: node analyze-audio.mjs <audio.wav|audio.mp3> [story.json] [options]

  --waveform                     Include normalized min, max, peak and RMS buckets
  --resolution <buckets/sec>     Enable waveform output (default 50, range 1–1000)
  --silence                      Include silent and active audio intervals
  --silence-threshold <dB>       Enable silence detection (default -35)
  --min-silence-duration <sec>   Enable silence detection (default 0.3)
  -o, --output <file.json>       Write JSON to a new file instead of stdout
  -h, --help                     Show this help`;

function parseAudioArgs(args) {
  const values = new Map([
    ['--resolution', 'resolution'], ['--silence-threshold', 'thresholdDb'],
    ['--min-silence-duration', 'minSilenceDuration'], ['-o', 'output'], ['--output', 'output']
  ]);
  const positionals = [], options = {};
  let endOfOptions = false;
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (endOfOptions || !arg.startsWith('-')) {
      positionals.push(arg);
    } else if (arg === '--') {
      endOfOptions = true;
    } else if (arg === '--help' || arg === '-h') {
      return {help: true};
    } else if (arg === '--waveform' || arg === '--silence') {
      options[arg.slice(2)] = true;
    } else {
      const [flag, inline] = arg.split(/=(.*)/s, 2);
      const key = values.get(flag);
      if (!key) throw Error('Unknown option ' + flag + '.');
      if (Object.hasOwn(options, key)) throw Error('Duplicate option ' + flag + '.');
      const value = inline ?? args[++index];
      if (!value?.trim() || (inline === undefined && value.startsWith('--'))) {
        throw Error('Missing value for ' + flag + '.');
      }
      options[key] = key === 'output' ? value : Number(value);
    }
  }
  if (!positionals.length || positionals.length > 2) throw Error('Specify an audio file and at most one story JSON.');
  const [audioFile, storyFile] = positionals;
  return {audioFile, storyFile, ...options};
}

try {
  const {help, audioFile, output, ...options} = parseAudioArgs(process.argv.slice(2));
  if (help) console.log(usage);
  else {
    const result = await analyzeAudio(audioFile, options);
    const json = JSON.stringify(result, null, 2) + '\n';
    if (output !== undefined) await writeFile(output, json, {flag: 'wx'});
    else process.stdout.write(json);
    if (result.status === 'error') process.exitCode = 1;
  }
} catch (error) {
  console.error(error.message);
  console.error('Run node analyze-audio.mjs --help for usage.');
  process.exitCode = 1;
}
