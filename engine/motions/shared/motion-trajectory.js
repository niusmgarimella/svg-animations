import {clamp} from './motion-math.js';

export function calculateParabolicTrajectory({time, takeoffTime, airborneDuration, height, distance, centerX}) {
  const flight = clamp((time - takeoffTime) / airborneDuration, 0, 1);
  const lift = 4 * height * flight * (1 - flight);
  const x = centerX - distance / 2 + distance * flight;
  return {flight, lift, x};
}
