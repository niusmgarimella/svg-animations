export function calculateHipY({groundY, legs, lift = 0, groundOffset = 4}) {
  return groundY - groundOffset - Math.max(...legs.flatMap(l => [l.ay, l.ty])) - lift;
}
