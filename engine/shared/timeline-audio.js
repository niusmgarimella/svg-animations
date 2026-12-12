function openAudio({ambience = true} = {}) {
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
  } catch {
    return;
  }

  master = AC.createGain();
  master.gain.value = muted ? 0 : SOUND_LEVEL;
  master.connect(AC.destination);
  nb = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate);
  const samples = nb.getChannelData(0);
  let low = 0;
  for (let i = 0; i < samples.length; i++) {
    low = (low + .02 * (Math.random() * 2 - 1)) / 1.02;
    samples[i] = low * 3.5;
  }
  if (!ambience) {
    AC.resume();
    return;
  }
  const ambient = AC.createBufferSource();
  ambient.buffer = nb; ambient.loop = true;
  const filter = AC.createBiquadFilter();
  filter.type = 'lowpass'; filter.frequency.value = 500;
  ambG = AC.createGain(); ambG.gain.value = 0;
  ambient.connect(filter).connect(ambG).connect(master);
  ambient.start();
  const engine = AC.createOscillator();
  engine.type = 'sawtooth'; engine.frequency.value = 52;
  const engineFilter = AC.createBiquadFilter();
  engineFilter.type = 'lowpass'; engineFilter.frequency.value = 180;
  engineG = AC.createGain(); engineG.gain.value = 0;
  engine.connect(engineFilter).connect(engineG).connect(master);
  engine.start();
  AC.resume();
}

function closeAudio() {
  if (!AC) return;
  master.disconnect();
  AC.close();
  AC = null;
}

// Road templates supply the cue and ambience rules below.
function cancelSpeech() {
  if ('speechSynthesis' in window) speechSynthesis.cancel();
}

function updateAudio(previous, time) {
  for (const [start, end, text] of VO) {
    if (previous < end && time >= end) cancelSpeech();
    if (previous < start && time >= start && time < Math.min(end, start + .45)) speak(text);
  }
  if (!ok() || muted) return;
  for (const [start, effect] of cues) {
    if (previous < start && time >= start && time < start + .18) effect();
  }
  const fadeStart = typeof AMBIENCE_FADE_START === 'number' ? AMBIENCE_FADE_START : 19.15;
  const quiet = 1 - sm(fadeStart, 19.65, time);
  const ambience = typeof sceneAmbience === 'function' ? sceneAmbience(time) :
    time < 20 ? quiet : sm(21.85, 22.3, time) * (1 - sm(24.9, 25.4, time));
  ambG.gain.setTargetAtTime(.32 * ambience, AC.currentTime, .07);
  engineG.gain.setTargetAtTime(.045 * ambience, AC.currentTime, .07);
}

