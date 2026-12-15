// This host runs inside the offline capture tab. The exporter supplies the
// same engine bundle and embedded artwork used by the standalone player.
const videoHostEngine = createAnimationEngine(STORY, {
  registry: new Map(Object.entries(ANIMATION_ARTWORK.images)),
  profiles: typeof createRunningTrackProfile === 'function' ? {'running-track': createRunningTrackProfile} : {},
  loadAssets: typeof loadEmbeddedArtwork === 'function' ? (requirements, options) =>
    loadEmbeddedArtwork({slots: requirements.slots, images: ANIMATION_ARTWORK.images}, options) : undefined,
  createCanvas: () => document.createElement('canvas')
});
const videoHostSource = document.createElement('canvas');
const videoHostOutput = document.createElement('canvas');
const videoHostReady = videoHostEngine.initialize().then(
  () => ({duration: videoHostEngine.getDuration()}),
  error => ({error: error.message + (error.cause?.message ? ' (' + error.cause.message + ')' : '')})
);

globalThis.videoCapture = {
  ready: videoHostReady,
  frame(index, fps, start, width, height, layout) {
    const time = start + videoHostEngine.frameTime(index, fps);
    const canvas = videoHostEngine.captureFrame({
      time, width: layout.captureWidth, height: layout.captureHeight, canvas: videoHostSource
    });
    if (videoHostOutput.width !== width) videoHostOutput.width = width;
    if (videoHostOutput.height !== height) videoHostOutput.height = height;
    const context = videoHostOutput.getContext('2d', {alpha: false});
    context.fillStyle = '#000000';
    context.fillRect(0, 0, width, height);
    context.drawImage(canvas, layout.x, layout.y, layout.width, layout.height);
    return videoHostOutput.toDataURL('image/png');
  },
  destroy() {
    videoHostEngine.destroy();
    videoHostSource.width = videoHostSource.height = 1;
    videoHostOutput.width = videoHostOutput.height = 1;
  }
};
