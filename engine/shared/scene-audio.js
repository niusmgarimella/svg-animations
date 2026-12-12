// Browser-only audio backend. The Animation Engine decides when cues start.
let AC = null, master, nb, muted = false;
const SOUND_LEVEL = .9;

function createBrowserSceneAudio(narrationSource, getState) {
  const speech = 'speechSynthesis' in window ? speechSynthesis : undefined;
  const recording = narrationSource ? new Audio(narrationSource) : undefined;
  let recordingFailed = false;
  recording?.addEventListener('error', () => { recordingFailed = true; });
  let voice, enabled, volume = 1, score;
  function alignRecording(time, force = false) {
    if (!recording || recordingFailed) return;
    recording.playbackRate = getState().speed;
    if (force || Math.abs(recording.currentTime - time) > .14) recording.currentTime = time;
  }
  function stop() {
    speech?.cancel();
    recording?.pause();
    if (AC) closeAudio();
    score = undefined;
    master = nb = undefined;
  }
  return {
    initialize(config) {
      ({voice, enabled} = config);
      speech?.getVoices();
    },
    play() {
      if (enabled && typeof openAudio === 'function') {
        if (!AC) openAudio({ambience: false});
        else AC.resume();
        if (AC) master.gain.value = volume * SOUND_LEVEL;
      }
      if (recording && !recordingFailed) {
        alignRecording(getState().time, true);
        recording.play().catch(error => {
          if (error.name !== 'AbortError') recordingFailed = true;
        });
      } else if (!muted) speech?.resume();
    },
    pause() {
      AC?.suspend();
      speech?.pause();
      recording?.pause();
    },
    stop,
    setVolume(value) {
      volume = value;
      muted = value === 0;
      if (recording) recording.volume = value;
      if (AC) master.gain.value = volume * SOUND_LEVEL;
    },
    cancelSpeech() { speech?.cancel(); },
    speak(text, speed) {
      if (!recording || recordingFailed) speak(text, speed, volume, voice);
    },
    sound(effect) {
      if (typeof fx !== 'undefined') fx[effect]?.();
    },
    music(cue, time) {
      alignRecording(time);
      if (AC?.state !== 'running') return;
      if (cue && !score) {
        const oscillator = AC.createOscillator(), gain = AC.createGain();
        gain.gain.value = 0;
        oscillator.connect(gain).connect(master);
        oscillator.start();
        score = {oscillator, gain};
      }
      if (!score) return;
      let level = 0;
      if (cue) {
        const {notes, beat, volume: levelLimit = .04} = cue.params;
        const elapsed = time - cue.start;
        const offset = cue.direction === 'reverse' ? Math.max(0, cue.duration - elapsed) : elapsed;
        const note = notes[Math.floor(offset / beat) % notes.length];
        if (note !== null) {
          score.oscillator.frequency.setValueAtTime(440 * 2 ** ((note - 69) / 12), AC.currentTime);
          level = levelLimit * Math.min(1, (elapsed % beat) / .02, (cue.end - time) / .04);
        }
      }
      score.gain.gain.setTargetAtTime(level, AC.currentTime, .015);
    }
  };
}
