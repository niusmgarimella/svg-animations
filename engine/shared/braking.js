export function brakingTravel(cruiseTime, elapsed, interval) {
  return cruiseTime + elapsed - elapsed ** 2 / (2 * interval);
}

// Integrate a linear drop from cruising speed to zero. The same positions are
// used for rendering, counters and seeking, so the queue never needs a reset.
function brakingY(start, s, brakeAt, stoppedAt, speed = SPEED) {
  const elapsed = cl(s - brakeAt, 0, stoppedAt - brakeAt);
  const distance = speed * brakingTravel(Math.min(s, brakeAt), elapsed, stoppedAt - brakeAt);
  return start - distance;
}
