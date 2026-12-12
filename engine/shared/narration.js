const VO=STORY.narration;
function speak(tx, speed = 1, volume = 1, voice = STORY.voice) {
  if (!('speechSynthesis' in window) || muted) return;
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(tx);
  const {lang, gender, name, rate = 1} = voice;
  utterance.rate = Math.max(.1, Math.min(10, speed * rate * (lang.startsWith('te') ? .95 : 1.05)));
  utterance.volume = volume;
  const voices = speechSynthesis.getVoices();
  const base = lang.split('-')[0].toLowerCase();
  const matchesGender = v => gender === 'female' ? /female|shruti|mohini|samantha|karen/i.test(v.name) :
    /male|ravi|rishi|david|daniel|alex|george|mark|fred|guy|james|aaron/i.test(v.name) && !/female/i.test(v.name);
  const candidates = voices.filter(v => v.lang.toLowerCase().startsWith(base));
  utterance.voice = voices.find(v => v.name === name && v.localService) ??
    candidates.find(v => v.lang === lang && matchesGender(v)) ?? candidates.find(matchesGender) ??
    candidates.find(v => v.lang === lang) ?? candidates[0] ?? null;
  utterance.lang = utterance.voice?.lang ?? lang;
  speechSynthesis.speak(utterance);
}
