const $ = id => document.getElementById(id);
const pp = $('pp'), seek = $('seek'), tm = $('tm'), snd = $('snd');
const fmt = value => {
  const seconds = Math.max(0, Math.floor(value));
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
};
let t = 0, playing = false, startedAt = 0, frame;

function paint() {
  render(t);
  seek.value = Math.round(t * 100);
  tm.textContent = fmt(t) + ' / ' + fmt(DURATION);
}

function loop(now) {
  if (!playing) return;
  const previous = t;
  t = cl((now - startedAt) / 1000, previous, DURATION);
  updateAudio(previous, t);
  paint();
  if (t === DURATION) pause();
  else frame = requestAnimationFrame(loop);
}

function play() {
  if (t === DURATION) t = 0;
  if (!AC) openAudio();
  else AC.resume();
  if ('speechSynthesis' in window && !muted) speechSynthesis.resume();
  $('hint').style.display = 'none';
  playing = true;
  startedAt = performance.now() - t * 1000;
  pp.textContent = '⏸ Pause';
  frame = requestAnimationFrame(loop);
}

function pause() {
  playing = false;
  cancelAnimationFrame(frame);
  if (t === DURATION) {
    closeAudio();
    cancelSpeech();
  } else {
    if (AC) AC.suspend();
    if ('speechSynthesis' in window) speechSynthesis.pause();
  }
  pp.textContent = '▶ Play';
}

pp.onclick = () => playing ? pause() : play();
$('rp').onclick = () => {
  cancelAnimationFrame(frame);
  cancelSpeech();
  closeAudio();
  t = 0;
  paint();
  play();
};
snd.onclick = () => {
  muted = !muted;
  if (AC) master.gain.value = muted ? 0 : SOUND_LEVEL;
  if (muted) cancelSpeech();
  else if (playing && 'speechSynthesis' in window) speechSynthesis.resume();
  snd.textContent = muted ? '🔇 Sound off' : '🔊 Sound on';
};
seek.oninput = () => {
  cancelSpeech();
  closeAudio();
  t = Number(seek.value) / 100;
  startedAt = performance.now() - t * 1000;
  if (playing && t < DURATION) {
    openAudio();
    if ('speechSynthesis' in window && !muted) speechSynthesis.resume();
  }
  paint();
  if (playing && t === DURATION) pause();
};
addEventListener('keydown', event => {
  if (event.code === 'Space' && !['BUTTON', 'INPUT'].includes(event.target.tagName)) {
    event.preventDefault();
    playing ? pause() : play();
  }
});
if ('speechSynthesis' in window) speechSynthesis.getVoices();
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
paint();
