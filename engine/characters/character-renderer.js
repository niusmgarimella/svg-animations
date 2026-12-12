import {drawStickCharacter} from './renderers/stick.js';
import {drawRoundedCharacter} from './renderers/rounded.js';
import {roundedExpressions, roundedHairStyles} from './character-appearance-presets.js';

export const characterRigColors = Object.freeze({
  skin: '#cf9978', clothing: '#4f9b9c', hair: '#302939', trousers: '#405772', shoes: '#263344',
  accent: '#ffe1a6'
});

export function validateCharacterAppearance(appearance, rendererName) {
  for (const [key, value] of Object.entries(appearance)) {
    if (['stick', 'rounded'].includes(rendererName) && Object.hasOwn(characterStyleOptions, key)) {
      if (!characterStyleOptions[key](value)) {
        throw Error('invalid ' + (rendererName === 'stick' ? 'Stick' : 'Rounded') + ' appearance ' + key);
      }
      continue;
    }
    if (key === 'gesture' && ['none', 'wave', 'stop'].includes(value)) continue;
    if (!Object.hasOwn(characterRigColors, key) || typeof value !== 'string' || !/^#[\da-f]{6}$/i.test(value)) {
      throw Error('invalid rig appearance ' + key);
    }
  }
}

const characterColor = value => typeof value === 'string' && /^#[\da-f]{6}$/i.test(value);
const characterBoolean = value => typeof value === 'boolean';
const characterRange = (min, max) => value => Number.isFinite(value) && value >= min && value <= max;
const characterStyleOptions = {
  bodyColor: characterColor, headColor: characterColor, jointColor: characterColor,
  eyeColor: characterColor, outlineColor: characterColor, lineWidth: characterRange(.25, 20),
  outlineWidth: characterRange(0, 5), headSize: characterRange(.5, 2),
  bodyWidth: characterRange(.5, 2), limbThickness: characterRange(.4, 2.5),
  showJoints: characterBoolean, showEyes: characterBoolean, shading: characterBoolean, blink: characterBoolean,
  face: value => roundedExpressions.includes(value) || value === 'determined',
  hairStyle: value => roundedHairStyles.includes(value) || ['none', 'sweep'].includes(value),
  clothingStyle: value => ['none', 'shirt', 'jacket', 'uniform', 'coat', 'sport'].includes(value)
};

export const defaultCharacterRenderer = 'rounded';

export function resolveCharacterRenderer(name, custom) {
  if (name === 'diagnostic') return drawDiagnosticCharacter;
  if (name === 'stick') return typeof drawStickCharacter === 'function' ? drawStickCharacter : undefined;
  if (name === 'rounded') return typeof drawRoundedCharacter === 'function' ? drawRoundedCharacter : undefined;
  return Object.hasOwn(custom, name) ? custom[name] : undefined;
}

// The diagnostic visual is a consumer of the public renderer packet.
export function drawDiagnosticCharacter(ctx, {skeleton, appearance, proportions, attachments}, drawAttachment) {
  const colors = {...characterRigColors, ...appearance};
  const {joints, segments} = skeleton;
  const weight = proportions.pelvis / 18;
  const items = segments.map(segment => ({depth: segment.depth, segment}));
  for (const attachment of attachments) items.push({depth: attachment.depth, attachment});
  items.sort((a, b) => a.depth - b.depth);
  ctx.save();
  try {
    ctx.lineCap = 'round';
    for (const {segment, attachment} of items) {
      if (attachment) {
        drawAttachment?.(ctx, attachment.selection, attachment.pose);
        continue;
      }
      const from = joints[segment.from], to = joints[segment.to];
      const {part} = segment;
      const head = part === 'head';
      const color = head || ['neck', 'hand', 'forearm'].includes(part) ? colors.skin :
        ['hip', 'thigh', 'shin'].includes(part) ? colors.trousers : part === 'foot' ? colors.shoes : colors.clothing;
      const width = head ? 2 * proportions.head : ({torso: 16, shoulder: 9, upperArm: 8, thigh: 9, foot: 6}[part] ?? 5) * weight;
      ctx.beginPath();
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = width;
      if (head) {
        ctx.arc(to.x, to.y, width / 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.strokeStyle = colors.hair;
        ctx.lineWidth = 2 * weight;
        ctx.arc(to.x, to.y, width / 2, Math.PI, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(to.x, to.y);
        ctx.stroke();
      }
      if (to.visible && !head) {
        ctx.beginPath();
        ctx.fillStyle = colors.accent;
        ctx.arc(to.x, to.y, 1.7 * weight, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } finally {
    ctx.restore();
  }
}
