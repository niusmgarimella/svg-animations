import {readFile, stat, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {parseArgs} from 'node:util';
import {alignTranscript} from './engine/audio/transcript-alignment-engine.mjs';

const usage = `Usage: node align-transcript.mjs <script.txt|script.json> [transcription.json] [options]

  --audio <wav|mp3>                 Transcribe locally or verify a saved report's duration
  -l, --language <auto|en|te>       Alignment language (default auto)
  --segmentation <sentence|paragraph>  Split TXT into sentences (default) or paragraphs
  --token-similarity <0.5–1>       Approximate token threshold (default 0.8)
  --segment-similarity <0.5–1>     Minimum text similarity for assigning time (default 0.7)
  --cues                           Include narration and subtitle cue candidates
  -m, --model <file>                whisper.cpp model for direct audio (or WHISPER_MODEL)
  --whisper-bin <file>              whisper-cli for direct audio (or WHISPER_BIN)
  --timeout <seconds>               Recognition timeout for direct audio (default 600)
  -o, --output <file.json>          Write to a new file instead of stdout
  -h, --help                       Show usage`;

async function localText(file, label, maxBytes) {
  try {
    const info = await stat(file);
    if (!info.isFile()) throw Error('Expected a regular file.');
    if (info.size > maxBytes) throw Error('File exceeds the input size limit.');
    const bytes = await readFile(file);
    if (bytes.length > maxBytes) throw Error('File exceeds the input size limit.');
    return new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(bytes);
  } catch (error) {
    throw Error('Cannot read ' + label + '. ' + error.message);
  }
}

function parseJson(text, label) {
  try {
    return JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (error) {
    throw Error('Invalid ' + label + ' JSON. ' + error.message);
  }
}

try {
  const {values, positionals} = parseArgs({allowPositionals: true, options: {
    audio: {type: 'string'}, language: {type: 'string', short: 'l'}, segmentation: {type: 'string'},
    'token-similarity': {type: 'string'}, 'segment-similarity': {type: 'string'}, cues: {type: 'boolean'},
    model: {type: 'string', short: 'm'}, 'whisper-bin': {type: 'string'}, timeout: {type: 'string'},
    output: {type: 'string', short: 'o'}, help: {type: 'boolean', short: 'h'}
  }});
  if (values.help) console.log(usage);
  else {
    if (!positionals.length || positionals.length > 2) throw Error('Specify a script and at most one saved transcription.');
    const [scriptPath, transcriptionPath] = positionals;
    const original = await localText(scriptPath, 'narration script', 1024 * 1024);
    const script = path.extname(scriptPath).toLowerCase() === '.json' ? parseJson(original, 'script') : original;
    const transcription = transcriptionPath === undefined ? undefined :
      parseJson(await localText(transcriptionPath, 'transcription', 8 * 1024 * 1024), 'transcription');
    const numeric = key => values[key] === undefined ? undefined : Number(values[key]);
    const result = await alignTranscript(script, {
      transcription, audioFile: values.audio, language: values.language, segmentation: values.segmentation,
      tokenSimilarity: numeric('token-similarity'), segmentSimilarity: numeric('segment-similarity'), includeCues: values.cues,
      recognition: {modelPath: values.model, executable: values['whisper-bin'],
        timeoutMs: values.timeout === undefined ? undefined : numeric('timeout') * 1000}
    });
    const json = JSON.stringify(result, null, 2) + '\n';
    if (values.output !== undefined) await writeFile(values.output, json, {flag: 'wx'});
    else process.stdout.write(json);
    if (result.status === 'error') process.exitCode = 1;
  }
} catch (error) {
  console.error(error.message);
  console.error('Run node align-transcript.mjs --help for usage.');
  process.exitCode = 1;
}
