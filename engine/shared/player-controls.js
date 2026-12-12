const $ = id => document.getElementById(id);
const pp = $('pp'), seek = $('seek'), tm = $('tm'), snd = $('snd');
const engineControls = typeof sceneAnimation === 'undefined' ? undefined : sceneAnimation;
const hasWebAudio = typeof openAudio === 'function';
const controlClock = engineControls ? undefined :
  createTimelineClock(DURATION, {onAdvance: (previous, time) => updateAudio(previous, time)});
const fmt = value => {
  const seconds = Math.max(0, Math.floor(value));
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
};
let t = 0, playing = false, frame;

function paint() {
  t = controlClock.time;
  render(t);
  seek.value = t === DURATION ? Math.ceil(DURATION * 100) : Math.round(t * 100);
  tm.textContent = fmt(t) + ' / ' + fmt(DURATION);
}

function loop(now) {
  if (!controlClock.playing) return;
  controlClock.tick(now / 1000);
  paint();
  if (!controlClock.playing) pause();
  else frame = requestAnimationFrame(loop);
}

function play(restart = false) {
  if (engineControls) {
    $('hint').style.display = 'none';
    return restart ? engineControls.restart() : engineControls.play();
  }
  if (restart) controlClock.restart();
  else controlClock.play();
  if (hasWebAudio) {
    if (!AC) openAudio();
    else AC.resume();
  }
  if ('speechSynthesis' in window && !muted) speechSynthesis.resume();
  $('hint').style.display = 'none';
  playing = true;
  pp.textContent = '⏸ Pause';
  frame = requestAnimationFrame(loop);
}

function pause() {
  if (engineControls) return engineControls.pause();
  controlClock.pause();
  playing = false;
  cancelAnimationFrame(frame);
  if (t === DURATION) {
    if (hasWebAudio) closeAudio();
    cancelSpeech();
  } else {
    if (hasWebAudio && AC) AC.suspend();
    if ('speechSynthesis' in window) speechSynthesis.pause();
  }
  pp.textContent = '▶ Play';
}

pp.onclick = () => playing ? pause() : play();
$('rp').onclick = () => {
  if (engineControls) return play(true);
  cancelAnimationFrame(frame);
  cancelSpeech();
  if (hasWebAudio) closeAudio();
  play(true);
  paint();
};
snd.onclick = () => {
  if (engineControls) {
    if (engineControls.getState().muted) engineControls.unmute();
    else engineControls.mute();
    syncEngineControls();
    return;
  }
  muted = !muted;
  if (hasWebAudio && AC) master.gain.value = muted ? 0 : SOUND_LEVEL;
  if (muted) cancelSpeech();
  else if (playing && 'speechSynthesis' in window) speechSynthesis.resume();
  snd.textContent = muted ? '🔇 Sound off' : '🔊 Sound on';
};
seek.oninput = () => {
  if (engineControls) return engineControls.seek(Number(seek.value) / 100);
  cancelSpeech();
  if (hasWebAudio) closeAudio();
  controlClock.seek(Number(seek.value) / 100);
  if (controlClock.playing) {
    if (hasWebAudio) openAudio();
    if ('speechSynthesis' in window && !muted) speechSynthesis.resume();
  }
  paint();
  if (playing && !controlClock.playing) pause();
};
const speedControl = engineControls && $('speed');
const volumeControl = engineControls && $('volume');
const loopControl = engineControls && $('repeat-playback');
const stopControl = engineControls && $('stop');
const previousFrame = engineControls && $('previous-frame');
const nextFrame = engineControls && $('next-frame');
let lastEngineControls;
function syncEngineControls() {
  const state = engineControls.getState();
  const {time, duration, ready} = state;
  t = time;
  playing = state.status === 'playing';
  if (ready !== lastEngineControls?.ready) {
    for (const control of [pp, seek, snd, $('rp'), speedControl, volumeControl, loopControl, stopControl, previousFrame, nextFrame]) {
      if (control) control.disabled = !ready;
    }
  }
  if (duration !== lastEngineControls?.duration) seek.max = Math.ceil(duration * 100);
  seek.value = time === duration ? Math.ceil(duration * 100) : Math.round(time * 100);
  if (Math.floor(time) !== Math.floor(lastEngineControls?.time) || duration !== lastEngineControls?.duration) {
    tm.textContent = fmt(time) + ' / ' + fmt(duration);
  }
  if (state.status !== lastEngineControls?.status) pp.textContent = playing ? '⏸ Pause' : '▶ Play';
  if (state.muted !== lastEngineControls?.muted) snd.textContent = state.muted ? '🔇 Sound off' : '🔊 Sound on';
  if (speedControl && state.speed !== lastEngineControls?.speed) speedControl.value = state.speed;
  if (volumeControl && state.volume !== lastEngineControls?.volume) volumeControl.value = state.volume;
  if (loopControl && state.loop !== lastEngineControls?.loop) loopControl.checked = state.loop;
  lastEngineControls = state;
}
if (engineControls) {
  for (const type of ['loading-started', 'ready', 'play', 'resume', 'pause', 'stop', 'frame-rendered', 'error', 'destroyed']) {
    engineControls.subscribe(type, syncEngineControls);
  }
  if (speedControl) {
    const configuredSpeed = STORY.timeline?.speed ?? 1;
    const speeds = [...new Set([.5, .75, 1, 1.25, 1.5, 2, configuredSpeed])].sort((a, b) => a - b);
    for (const speed of speeds) {
      const option = document.createElement('option');
      option.value = speed;
      option.textContent = speed + '×';
      speedControl.append(option);
    }
    speedControl.onchange = () => engineControls.setPlaybackSpeed(Number(speedControl.value));
  }
  if (volumeControl) volumeControl.oninput = () => engineControls.setVolume(Number(volumeControl.value));
  if (loopControl) loopControl.onchange = () => engineControls.setLoop(loopControl.checked);
  if (stopControl) stopControl.onclick = () => engineControls.stop();
  if (previousFrame) previousFrame.onclick = () => engineControls.step(-1);
  if (nextFrame) nextFrame.onclick = () => engineControls.step(1);
  syncEngineControls();
}
addEventListener('keydown', event => {
  if (event.code === 'Space' && !['BUTTON', 'INPUT', 'SELECT'].includes(event.target.tagName) && !pp.disabled) {
    event.preventDefault();
    playing ? pause() : play();
  }
});
if (!engineControls && 'speechSynthesis' in window) speechSynthesis.getVoices();
const fullscreen = $('fullscreen');
if (fullscreen) {
  const player = $('player');
  fullscreen.disabled = !document.fullscreenEnabled;
  fullscreen.onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await player.requestFullscreen();
    } catch {
      $('hint').style.display = '';
      $('hint').textContent = 'Fullscreen is unavailable in this browser.';
    }
  };
  document.addEventListener('fullscreenchange', () => {
    fullscreen.textContent = document.fullscreenElement ? 'Exit fullscreen' : 'Fullscreen';
  });
}
if (!engineControls) paint();
