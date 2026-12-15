export function degToRad(degrees) {
  return degrees * Math.PI / 180;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function smoothstep(t) {
  return t * t * (3 - 2 * t);
}

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}
