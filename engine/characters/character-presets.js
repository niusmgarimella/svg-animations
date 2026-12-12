const characterAverage = {
  pelvis: 18, spine: 13, chest: 12, neck: 6, head: 10, shoulderWidth: 29, hipWidth: 18,
  upperArm: 17, forearm: 16, hand: 6, thigh: 23, shin: 22, foot: 11
};

const characterAge = {
  'adult-man': {},
  'adult-woman': {shoulderWidth: 26, hipWidth: 21, upperArm: 16, forearm: 15, thigh: 22},
  boy: {spine: 9, chest: 9, neck: 4, head: 11, shoulderWidth: 22, hipWidth: 14,
    upperArm: 12, forearm: 11, hand: 5, thigh: 16, shin: 15, foot: 8},
  girl: {spine: 9, chest: 8, neck: 4, head: 11, shoulderWidth: 20, hipWidth: 15,
    upperArm: 11, forearm: 11, hand: 5, thigh: 16, shin: 14, foot: 8},
  teenager: {spine: 11, chest: 10, head: 10.5, shoulderWidth: 25, hipWidth: 16,
    upperArm: 15, forearm: 14, thigh: 20, shin: 19, foot: 10},
  'elderly-man': {spine: 11, chest: 11, neck: 5, upperArm: 16, thigh: 22, shin: 21},
  'elderly-woman': {spine: 10, chest: 10, neck: 5, shoulderWidth: 24, hipWidth: 20,
    upperArm: 15, forearm: 14, thigh: 21, shin: 20, foot: 10}
};

const characterBuild = {
  slim: {shoulderWidth: .88, hipWidth: .88, pelvis: .9},
  average: {},
  broad: {shoulderWidth: 1.18, hipWidth: 1.16, pelvis: 1.15},
  athletic: {shoulderWidth: 1.14, hipWidth: .98, chest: 1.06, thigh: 1.06}
};

export const characterPresets = Object.freeze([...Object.keys(characterAge), ...Object.keys(characterBuild)]);

export function getCharacterHeight({spine, chest, neck, head, thigh, shin}) {
  return spine + chest + neck + 2 * head + thigh + shin;
}

export function getCharacterProportions(preset = 'adult-man', build, overrides = {}, height) {
  if (!characterPresets.includes(preset)) throw Error('unknown character preset ' + preset);
  if (build !== undefined && !Object.hasOwn(characterBuild, build)) throw Error('unknown body build ' + build);
  const proportions = {...characterAverage, ...(Object.hasOwn(characterAge, preset) ? characterAge[preset] : {})};
  const factors = characterBuild[build ?? (Object.hasOwn(characterBuild, preset) ? preset : 'average')];
  for (const [key, factor] of Object.entries(factors)) proportions[key] *= factor;
  if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides)) throw Error('expected proportion overrides');
  for (const [key, value] of Object.entries(overrides)) {
    if (!Object.hasOwn(proportions, key) || !Number.isFinite(value) || value <= 0 || value > 10000) {
      throw Error('invalid proportion ' + key + ' (expected a known dimension in (0, 10000])');
    }
    proportions[key] = value;
  }
  if (height !== undefined) {
    if (!Number.isFinite(height) || height <= 0 || height > 10000) throw Error('invalid character height');
    const scale = height / getCharacterHeight(proportions);
    for (const key of Object.keys(proportions)) proportions[key] *= scale;
  }
  return proportions;
}
