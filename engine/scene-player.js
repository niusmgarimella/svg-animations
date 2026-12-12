// Browser adapter for the reusable Animation Engine.
// @include narration
// @include scene-audio
const sceneAnimation = createAnimationEngine(STORY, {
  context: document.getElementById('c').getContext('2d'),
  registry: new Map(Object.entries(ANIMATION_ARTWORK.images)),
  profiles: typeof createRunningTrackProfile === 'function' ? {'running-track': createRunningTrackProfile} : {},
  audio: createBrowserSceneAudio(
    typeof EMBEDDED_NARRATION === 'undefined' ? undefined : EMBEDDED_NARRATION,
    () => sceneAnimation.getState()
  ),
  loadAssets: typeof loadEmbeddedArtwork === 'function' ? (requirements, options) =>
    loadEmbeddedArtwork({slots: requirements.slots, images: ANIMATION_ARTWORK.images}, options) : undefined,
  createCanvas: () => document.createElement('canvas')
});
// @include player-controls

const animationHint = document.getElementById('hint');
if (animationHint) {
  const animationReadyHint = animationHint.textContent;
  sceneAnimation.subscribe('loading-started', ({total}) => {
    if (!total) return;
    animationHint.setAttribute('aria-live', 'polite');
    animationHint.textContent = 'Loading artwork…';
  });
  sceneAnimation.subscribe('loading-progress', ({loaded, total}) => {
    animationHint.textContent = 'Loading artwork… ' + loaded + ' / ' + total;
  });
  sceneAnimation.subscribe('ready', () => { animationHint.textContent = animationReadyHint; });
  sceneAnimation.subscribe('error', ({error}) => {
    animationHint.style.display = '';
    animationHint.textContent = error.message;
  });
}
sceneAnimation.initialize().catch(() => {});
addEventListener('pagehide', event => {
  if (event.persisted) {
    if (sceneAnimation.getState().status === 'playing') sceneAnimation.pause();
  } else sceneAnimation.destroy();
});
