function drawAssetSprite(ctx, sprite, {x, y, rotation = 0, scale = 1, opacity = 1, flipX = false, flipY = false}) {
  if (!sprite) return false;
  const {image, width, height, anchor, renderWidth, renderHeight} = sprite;
  ctx.save();
  try {
    ctx.translate(x, y);
    ctx.rotate(rotation);
    ctx.scale(flipX ? -scale : scale, flipY ? -scale : scale);
    ctx.globalAlpha *= opacity;
    ctx.drawImage(image, -renderWidth * anchor.x / width, -renderHeight * anchor.y / height,
      renderWidth, renderHeight);
  } finally {
    ctx.restore();
  }
  return true;
}

function drawBoundPng(ctx, sprite, x, y, width, height, heading = 'fixed') {
  if (!sprite || sprite.format === 'svg') return false;
  if (heading === sprite.orientation) {
    ctx.drawImage(sprite.image, x, y, width, height);
    return true;
  }
  const headings = ['up', 'right', 'down', 'left'];
  const source = headings.indexOf(sprite.orientation);
  const target = headings.indexOf(heading);
  if (source === -1 || target === -1) return false;
  const turns = target - source;
  const sideways = Math.abs(turns) % 2 === 1;
  const drawWidth = sideways ? height : width;
  const drawHeight = sideways ? width : height;
  ctx.save();
  ctx.translate(x + width / 2, y + height / 2);
  ctx.rotate(turns * Math.PI / 2);
  ctx.drawImage(sprite.image, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
  ctx.restore();
  return true;
}
