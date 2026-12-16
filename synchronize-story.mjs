import {readFile, writeFile} from 'node:fs/promises';
import {parseArgs} from 'node:util';
import {loadAssetRegistry} from './engine/asset-registry.mjs';
import {compileAnimationStory} from './engine/core/animation-engine.js';
import {createRunningTrackProfile} from './engine/running-track.js';
import {planStorySynchronization} from './engine/audio/story-synchronization-engine.js';

const usage = `Usage: node synchronize-story.mjs <story.json> <audio-timeline.json> [options]

  --strategy <subtitle-only|narration-only|proportional|scene-based|manual>
  --config <file.json>         Manual boundaries, scene mappings and locks
  --target-duration <seconds>  Proportional or scene-based target (defaults to audio)
  --narration                  Replace narration with approved cues
  --subtitles                  Replace subtitles with approved cues
  --allow-partial-narration    Confirm replacement with an incomplete narration set
  --plan-only                  Validate and report without writing a story (default)
  -o, --output <file.json>     Write a new synchronized story, after validation
  --report <file.json>         Write a new plan report instead of stdout
  -h, --help                   Show usage`;

try {
  const {positionals, values} = parseArgs({allowPositionals: true, options: {
    strategy: {type: 'string'}, config: {type: 'string'}, 'target-duration': {type: 'string'},
    narration: {type: 'boolean'}, subtitles: {type: 'boolean'}, 'allow-partial-narration': {type: 'boolean'},
    'plan-only': {type: 'boolean'}, output: {type: 'string', short: 'o'}, report: {type: 'string'},
    help: {type: 'boolean', short: 'h'}
  }});
  if (values.help) console.log(usage);
  else {
    if (positionals.length !== 2 || values['plan-only'] && values.output !== undefined) throw Error('Specify both input files. Choose either --plan-only or an output story path.');
    const json = async file => JSON.parse(await readFile(file, 'utf8'));
    const [story, timeline, config] = await Promise.all([
      json(positionals[0]), json(positionals[1]), values.config === undefined ? {} : json(values.config)
    ]);
    if (!config || typeof config !== 'object' || Array.isArray(config)) throw Error('Synchronization config must be an object.');
    const options = {...config};
    for (const [flag, key] of Object.entries({strategy: 'strategy', narration: 'replaceNarration',
      subtitles: 'replaceSubtitles', 'allow-partial-narration': 'allowPartialNarration'})) {
      if (values[flag] !== undefined) options[key] = values[flag];
    }
    if (values['target-duration'] !== undefined) options.targetDuration = Number(values['target-duration']);
    const registry = loadAssetRegistry();
    const compile = candidate => compileAnimationStory(candidate, {registry, profiles: {'running-track': createRunningTrackProfile}});
    const result = planStorySynchronization(story, timeline, options, compile);
    const report = JSON.stringify(result.plan, null, 2) + '\n';
    if (values.report !== undefined) await writeFile(values.report, report, {flag: 'wx'});
    else process.stdout.write(report);
    if (!result.story) process.exitCode = 1;
    else if (values.output !== undefined) {
      await writeFile(values.output, JSON.stringify(result.story, null, 2) + '\n', {flag: 'wx'});
    }
  }
} catch (error) {
  console.error(error.message);
  console.error('Run node synchronize-story.mjs --help for usage.');
  process.exitCode = 1;
}
