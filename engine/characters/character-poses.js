const characterUnit = value => Math.max(0, Math.min(1, value));
const characterSmooth = value => {
  const t = characterUnit(value);
  return t * t * (3 - 2 * t);
};
const characterPitch = pitch => ({pitch});
const characterRoll = roll => ({roll});
const characterPose = (joints = {}, grounded = true, support) => ({joints, grounded, ...(support && {support})});
const characterStand = characterPose({
  leftShoulder: {roll: .16}, rightShoulder: {roll: -.16},
  leftElbow: {pitch: .12}, rightElbow: {pitch: .12}
});

export function mixCharacterPoses(first, second, amount) {
  const mix = characterUnit(amount);
  const a = first?.joints ?? {}, b = second?.joints ?? {};
  const joints = {};
  for (const id of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const axes = new Set([...Object.keys(a[id] ?? {}), ...Object.keys(b[id] ?? {})]);
    joints[id] = Object.fromEntries([...axes].map(axis =>
      [axis, (a[id]?.[axis] ?? 0) * (1 - mix) + (b[id]?.[axis] ?? 0) * mix]));
  }
  const support = [first?.support, second?.support].includes('body') ? 'body' : first?.support ?? second?.support;
  return characterPose(joints, (mix < .5 ? first : second)?.grounded ?? true, support);
}

function characterBody(angles, grounded = true) {
  return characterPose({...characterStand.joints, ...angles}, grounded);
}

const characterCrouch = characterBody({
  pelvis: characterPitch(-.15), spine: characterPitch(-.33), head: characterPitch(.32),
  leftHip: characterPitch(.85), rightHip: characterPitch(.85),
  leftKnee: characterPitch(-1.65), rightKnee: characterPitch(-1.65),
  leftAnkle: characterPitch(.75), rightAnkle: characterPitch(.75),
  leftShoulder: {pitch: .3, roll: .18}, rightShoulder: {pitch: .3, roll: -.18}
});
const characterSit = characterBody({
  leftHip: characterPitch(1.55), rightHip: characterPitch(1.55),
  leftKnee: characterPitch(-1.55), rightKnee: characterPitch(-1.55),
  leftShoulder: {pitch: .3, roll: .14}, rightShoulder: {pitch: .3, roll: -.14},
  leftElbow: characterPitch(.75), rightElbow: characterPitch(.75)
});
const characterKneel = {...characterBody({
  leftHip: characterPitch(1.2), leftKnee: characterPitch(-2), leftAnkle: characterPitch(.8),
  rightHip: characterPitch(.13), rightKnee: characterPitch(-2.1), rightAnkle: characterPitch(1.2),
  spine: characterPitch(-.12)
}), support: 'knees'};
const characterBend = characterBody({spine: characterPitch(-1.04), head: characterPitch(.4),
  leftHip: characterPitch(.23), rightHip: characterPitch(.23),
  leftKnee: characterPitch(-.22), rightKnee: characterPitch(-.22)});
const characterFall = {...characterBody({root: characterRoll(1.49), rightShoulder: characterRoll(-.85),
  leftShoulder: characterRoll(.66), leftElbow: characterPitch(.35), leftKnee: characterPitch(-.4)}), support: 'body'};

const characterGaits = {
  walking: {cycle: 1.1, stance: .60, sweep: .94},
  running: {cycle: .69, stance: .44, sweep: 1.22},
  sprinting: {cycle: .53, stance: .38, sweep: 1.35}
};

function characterGait(seconds, options, style) {
  const running = style !== 'walking', sprinting = style === 'sprinting';
  const {cycle, stance, sweep} = characterGaits[style];
  const thigh = options.thigh ?? 23, shin = options.shin ?? 22;
  const legLength = thigh + shin;
  const cycleSeconds = (options.cycleDuration ?? cycle) / (options.speed ?? 1);
  const stride = Math.min(legLength * 1.4, options.strideLength ?? sweep * legLength);
  const cycles = options.gaitCycles ?? seconds / cycleSeconds;
  const phase = cycles * Math.PI * 2;
  const arm = options.armSwing ?? (running ? .74 : .43);
  const knee = options.kneeBend ?? (sprinting ? 1.38 : running ? 1.12 : .64);
  const elbow = options.elbowBend ?? (running ? 1.08 : .36);
  const lean = options.bodyLean ?? (sprinting ? .28 : running ? .16 : .035);
  const joints = {
    chest: {yaw: -.13 * Math.sin(phase)},
    spine: {pitch: -lean, roll: .045 * Math.cos(phase)}, head: {pitch: lean * .65}
  };
  for (const [side, offset, sign] of [['left', 0, 1], ['right', .5, -1]]) {
    const step = cycles + offset - Math.floor(cycles + offset);
    const swing = Math.max(0, (step - stance) / (1 - stance));
    const reach = (step < stance ? 1 - 2 * step / stance : 2 * characterSmooth(swing) - 1) * (options.backward ? -1 : 1);
    const lift = Math.sin(Math.PI * (1 - (1 - swing) ** 2));
    const flex = -Math.min(2.6, .09 + knee * lift);
    // Positive pitch moves a downward bone forward. Compensate for the bent shin
    // so the ankle follows the authored reach during both stance and swing.
    const alongThigh = thigh + shin * Math.cos(flex);
    const acrossThigh = shin * Math.sin(flex);
    const legAngle = Math.asin(Math.max(-1, Math.min(1, reach * stride / 2 / Math.hypot(alongThigh, acrossThigh))));
    const hip = legAngle - Math.atan2(acrossThigh, alongThigh);
    joints[side + 'Hip'] = characterPitch(hip);
    joints[side + 'Knee'] = characterPitch(flex);
    const toePitch = (running ? .24 : .10) * Math.sin(2 * Math.PI * swing);
    joints[side + 'Ankle'] = characterPitch(-hip - flex - toePitch);
    joints[side + 'Shoulder'] = {pitch: -arm * reach, roll: sign * .15};
    joints[side + 'Elbow'] = characterPitch(elbow + .13 * reach);
  }
  return characterPose(joints);
}

function characterAir(style) {
  const direction = style === 'jump-forward' ? 1 : style === 'jump-backward' ? -1 : 0;
  return characterBody({
    spine: characterPitch(-.16 * direction), head: characterPitch(.09 * direction),
    leftHip: characterPitch(.55 + .24 * direction), rightHip: characterPitch(.55 - .27 * direction),
    leftKnee: characterPitch(-1.03), rightKnee: characterPitch(-.86),
    leftShoulder: {pitch: 1.3 + .35 * direction, roll: .32},
    rightShoulder: {pitch: 1.3 + .35 * direction, roll: -.32},
    leftElbow: characterPitch(.45), rightElbow: characterPitch(.45)
  }, false);
}

function characterJumpPose(name, flight, recovery, rest, takeoff, landing, holdLanding) {
  if (recovery > 0) return mixCharacterPoses(landing, holdLanding ? landing : rest, characterSmooth(recovery));
  const air = characterAir(name);
  if (flight < .28) {
    const windup = flight < .10 ? mixCharacterPoses(rest, takeoff, characterSmooth(flight / .10)) : takeoff;
    return mixCharacterPoses(windup, air, characterSmooth((flight - .10) / .18));
  }
  return mixCharacterPoses(air, landing, characterSmooth((flight - .72) / .28));
}

const characterGestures = {
  waving: phase => ({rightShoulder: {pitch: .15, roll: -2.48}, rightElbow: {pitch: .18, roll: -.28},
    rightWrist: characterRoll(.52 * Math.sin(phase))}),
  'waving-both': phase => ({...characterGestures.waving(phase), leftShoulder: {pitch: .15, roll: 2.48},
    leftElbow: {pitch: .18, roll: .28}, leftWrist: characterRoll(-.52 * Math.sin(phase))}),
  pointing: () => ({rightShoulder: {pitch: .66, roll: -1.38}, rightElbow: characterPitch(.12)}),
  thinking: phase => ({rightShoulder: {pitch: .96, roll: -.54}, rightElbow: {pitch: 1.99, roll: .36},
    head: {pitch: .15, roll: .1 + .04 * Math.sin(phase)}}),
  'scratch-head': phase => ({rightShoulder: {pitch: 2.25, roll: -1 + .045 * Math.sin(phase)},
    rightElbow: {pitch: 1.35 + .055 * Math.sin(phase), roll: -.35}, rightWrist: {roll: .28 * Math.sin(phase)}}),
  tasting: phase => {
    const lift = characterSmooth((1 - Math.cos(phase)) / 2);
    return {rightShoulder: {pitch: 2.7 - 1.2 * lift, roll: -2.26 + .18 * lift},
      rightElbow: {pitch: .35 + 1.6 * lift}, head: {pitch: .12 * lift}};
  },
  hammering: phase => {
    const lift = (1 + Math.cos(phase)) / 2;
    return {rightShoulder: {pitch: .94 + .93 * lift, roll: -.13},
      rightElbow: {pitch: .18 + 1.03 * lift}, rightWrist: {pitch: -.13 * lift}};
  },
  clapping: (phase, {shoulderWidth = 29, armReach = 37}) => {
    const close = Math.asin(Math.min(.99, shoulderWidth / (2 * armReach)));
    const reach = close * (.1 + .9 * (1 + Math.cos(phase)) / 2);
    return {leftShoulder: {pitch: 1.08, yaw: reach}, rightShoulder: {pitch: 1.08, yaw: -reach},
      leftElbow: characterPitch(.45), rightElbow: characterPitch(.45)};
  }
};
const characterHeadActions = {
  nodding: phase => ({head: characterPitch(.43 * Math.sin(phase))}),
  'shaking-head': phase => ({head: {yaw: .72 * Math.sin(phase)}})
};
const characterStatic = {standing: characterStand, sitting: characterSit, bending: characterBend,
  kneeling: characterKneel, crouching: characterCrouch, falling: characterFall};
const characterJumpStyles = ['jump-vertical', 'jump-forward', 'jump-backward'];
export const characterPoseNames = Object.freeze([
  ...Object.keys(characterStatic), 'walking', 'walking-in-place', 'walking-backward', 'running', 'running-in-place', 'sprinting', 'dancing',
  ...characterJumpStyles, 'standing-up', ...Object.keys(characterGestures), ...Object.keys(characterHeadActions),
  'turning', 'stride-left', 'stride-right'
]);
export const characterGestureNames = Object.freeze(['none', 'wave', 'stop']);

const characterTuningLimits = {speed: [0, 100], strideLength: [0, 10000], armSwing: [0, Math.PI],
  kneeBend: [0, 2.6], elbowBend: [0, 2.65], bodyLean: [-1.4, 1.4], cycleDuration: [0, 3600]};

export const isCharacterTuningOption = key => key === 'variant' || Object.hasOwn(characterTuningLimits, key);

export function validateCharacterTuning(options = {}) {
  if (!options || typeof options !== 'object' || Array.isArray(options)) throw Error('expected rig motion options');
  for (const [key, value] of Object.entries(options)) {
    if (key === 'variant' && characterPoseNames.includes(value)) continue;
    const range = characterTuningLimits[key];
    if (!Object.hasOwn(characterTuningLimits, key) || !Number.isFinite(value) || value < range[0] || value > range[1] ||
      (['speed', 'cycleDuration'].includes(key) && value === 0)) throw Error('invalid rig motion option ' + key);
  }
  return {...options};
}

export function sampleCharacterPose(name, seconds = 0, options = {}) {
  if (!characterPoseNames.includes(name)) throw Error('unknown character pose ' + name);
  if (!Number.isFinite(seconds)) throw Error('expected finite pose seconds');
  const {progress = 0, cycleDuration = .85, speed = 1} = options;
  const phase = seconds * speed / cycleDuration * Math.PI * 2;
  if (Object.hasOwn(characterStatic, name)) return mixCharacterPoses(undefined, characterStatic[name], 1);
  if (name === 'walking-backward') return characterGait(seconds, {...options, backward: true}, 'walking');
  if (name.startsWith('walk') || name.startsWith('run') || name === 'sprinting') {
    return characterGait(seconds, options, name.replace('-in-place', ''));
  }
  if (name.startsWith('stride-')) return characterGait(name === 'stride-left' ? 0 : .55, {}, 'walking');
  if (characterJumpStyles.includes(name)) {
    if (options.progress === undefined) return characterAir(name);
    return characterJumpPose(name, Math.min(1, progress / .8), Math.max(0, (progress - .8) / .2),
      characterStand, characterCrouch, characterCrouch, false);
  }
  if (Object.hasOwn(characterGestures, name)) return characterPose(characterGestures[name](phase, options));
  if (Object.hasOwn(characterHeadActions, name)) return characterPose(characterHeadActions[name](phase));
  if (name === 'dancing') {
    const sway = Math.sin(phase);
    return characterBody({spine: characterRoll(.22 * sway), head: characterRoll(-.12 * sway),
      leftShoulder: characterRoll(.9 + .28 * sway), rightShoulder: characterRoll(-.9 + .28 * sway),
      leftKnee: characterPitch(-.25 - .2 * sway), rightKnee: characterPitch(-.25 + .2 * sway)});
  }
  if (name === 'standing-up') return mixCharacterPoses(characterSit, characterStand, characterSmooth(progress));
  return characterBody({root: {yaw: Math.PI * 2 * characterSmooth(progress)},
    head: {yaw: .4 * Math.sin(progress * Math.PI)}});
}

export function composeCharacterPose(base, body, arms, head) {
  const posture = body ?? base;
  const joints = {...posture.joints};
  for (const layer of [arms, head]) {
    for (const [joint, axes] of Object.entries(layer?.joints ?? {})) {
      const weight = layer.weight ?? 1;
      const before = joints[joint] ?? {};
      joints[joint] = {...before, ...Object.fromEntries(Object.entries(axes).map(([axis, angle]) =>
        [axis, (before[axis] ?? 0) * (1 - weight) + angle * weight]))};
    }
  }
  return characterPose(joints, posture.grounded, posture.support);
}

export function characterMotionChannel(name) {
  if (Object.hasOwn(characterGestures, name)) return 'rigArms';
  if (Object.hasOwn(characterHeadActions, name)) return 'rigHead';
  return 'rigBody';
}

export function createCharacterMotion(type, {variant, to, seed, takeoffPose, landingPose, proportions, travel, ...tuning}) {
  const defaults = {walk: 'walking', run: 'running', jump: 'jump-vertical', wave: 'waving',
    sit: 'sitting', stand: 'standing-up', pose: to};
  if (type === 'pose' && typeof to === 'object') {
    if (variant !== undefined) throw Error('rig variant is unavailable for pose');
    const source = seed.rigBody ?? sampleCharacterPose(seed.pose ?? 'standing');
    return {
      channel: 'rigBody',
      sample({progress}) {
        if (progress === 0) return mixCharacterPoses(undefined, source, 1);
        if (progress === 1) return mixCharacterPoses(undefined, to, 1);
        return mixCharacterPoses(source, to, characterSmooth(progress));
      }
    };
  }
  const name = variant ?? defaults[type];
  if (!name) return;
  if (!characterPoseNames.includes(name)) throw Error('unknown character pose ' + name);
  if (variant !== undefined) {
    const allowed = {walk: ['walking', 'walking-in-place', 'walking-backward'], run: ['running', 'running-in-place', 'sprinting'],
      jump: characterJumpStyles};
    if (!allowed[type]?.includes(variant)) throw Error('rig variant ' + variant + ' is unavailable for ' + type);
  }
  const channel = characterMotionChannel(name);
  const arm = channel === 'rigArms', head = channel === 'rigHead';
  const source = seed[channel] ?? (arm || head ? characterPose() :
    sampleCharacterPose(seed.pose ?? (type === 'pose' && name === 'standing-up' ? 'sitting' : 'standing')));
  const fixed = Object.hasOwn(characterStatic, name) && name !== 'standing' || name === 'pointing';
  const animated = !fixed && !['standing', 'standing-up', 'turning'].includes(name);
  const settings = {...tuning, thigh: proportions.thigh, shin: proportions.shin, shoulderWidth: proportions.shoulderWidth,
    armReach: proportions.upperArm * Math.sin(1.08) + (proportions.forearm + proportions.hand) * Math.sin(1.53)};
  const gait = characterGaits[name.replace(/-in-place$|-backward$/, '')];
  // An explicit stride keeps the author's timing. Otherwise fit the stance sweep
  // to travel in rig units, increasing cadence if a step would exceed leg reach.
  const matchTravel = gait && travel && tuning.strideLength === undefined && !name.endsWith('-in-place');
  let travelCycles;
  if (matchTravel) {
    const cycleSeconds = (tuning.cycleDuration ?? gait.cycle) / (tuning.speed ?? 1);
    const stanceDistance = travel.distance * gait.stance / seed.scale;
    settings.strideLength = Math.min((proportions.thigh + proportions.shin) * 1.4,
      stanceDistance / travel.duration * cycleSeconds);
    travelCycles = Math.min(stanceDistance / settings.strideLength, 2 * travel.duration / cycleSeconds);
    if (!Number.isFinite(travelCycles)) {
      delete settings.strideLength;
      travelCycles = undefined;
    }
  }

  function sample({seconds, progress, elapsed, remaining, complete, flight, recovery, duration, forwardGait, travelProgress}) {
    if (type === 'jump') {
      const takeoff = sampleCharacterPose(takeoffPose ?? 'crouching');
      const landing = sampleCharacterPose(landingPose ?? 'crouching');
      const rest = source;
      if (complete) return landingPose ? landing : null;
      return characterJumpPose(name, flight, recovery, rest, takeoff, landing, landingPose !== undefined);
    }
    const gaitCycles = travelCycles === undefined ? undefined : travelCycles * travelProgress;
    const frame = sampleCharacterPose(name, gait && forwardGait ? elapsed : seconds, {...settings, progress, gaitCycles});
    if (!animated) {
      const target = name === 'standing-up' ? characterStand : frame;
      if (complete && !fixed && name !== 'standing' && name !== 'standing-up') return null;
      return mixCharacterPoses(source, target, characterSmooth(progress));
    }
    if (complete) return null;
    const edge = Math.min(.18, duration / 2);
    const blend = characterSmooth(Math.min(elapsed, remaining) / edge);
    if (arm || head) return blend ? {...frame, weight: blend} : null;
    return mixCharacterPoses(source, frame, blend);
  }
  return {channel, sample};
}
