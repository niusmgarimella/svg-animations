// State and lamp coordinates use Canvas world units. Rotation is in radians
// clockwise from the vehicle's default up-facing heading.
function drawVehicleSprite(ctx, sprite, state) {
  if (!sprite?.model) return false;
  const {image, model} = sprite;
  const {x, y, rotation = 0, scale = 1, opacity = 1, brake = false,
    indicator, headlights = false, emergency = false, time = 0} = state;
  const {renderWidth: w, renderHeight: h, width, height, anchor, lights} = model;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.scale(scale, scale);
  ctx.globalAlpha *= opacity;
  ctx.drawImage(image, -w * anchor.x / width, -h * anchor.y / height, w, h);

  function light([x, y], color, radius) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  if (headlights) {
    for (const point of lights.headlights) light(point, '#fff8cc', 3.2);
  }
  if (brake) {
    for (const point of lights.brake) {
      light(point, 'rgba(255,45,60,.2)', 7);
      light(point, '#ff3b4a', 3.8);
    }
  }
  if (indicator && Math.floor(time * 3.57) % 2 === 0) {
    for (const point of lights.indicators) {
      if (indicator === 'hazard' || (indicator === 'left' ? point[0] < 0 : point[0] > 0)) {
        light(point, '#ffb923', 3.2);
      }
    }
  }
  if (emergency) {
    const index = Math.floor(time * 7) % 2;
    const point = lights.emergency[index];
    if (point) {
      const color = index ? '#359bff' : '#ff4557';
      light(point, color+'48', 10);
      light(point, color, 4);
    }
  }
  ctx.restore();
  return true;
}
