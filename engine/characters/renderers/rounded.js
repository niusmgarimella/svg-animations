const roundedWidths = {neck: 3.1, shoulder: 4.8, upperArm: 4.2, forearm: 3.8,
  hand: 3.55, hip: 5.5, thigh: 5.6, shin: 4.75, foot: 4.15};
const roundedLegs = new Set(['hip', 'thigh', 'shin']);
const roundedLimbs = new Set(['shoulder', 'upperArm', 'forearm', 'hand', 'hip', 'thigh', 'shin', 'foot']);
const roundedFaceProps = new Set(['character-glasses', 'character-sunglasses']);
const roundedPalette = {skin: '#ce9270', hair: '#3b292c', eyeColor: '#31454e', clothing: '#517b89',
  trousers: '#354d68', shoes: '#29364b', outlineColor: '#28323c', accent: '#f5d382'};

function roundedEllipse(ctx, x, y, rx, ry, angle, fill, outline, width) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  if (width > 0) {
    ctx.strokeStyle = outline;
    ctx.lineWidth = width;
    ctx.stroke();
  }
}

function roundedCurve(ctx, color, width, x, y, cx, cy, ex, ey) {
  ctx.beginPath();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(cx, cy, ex, ey);
  ctx.stroke();
}

function roundedFace(ctx, radius, facing, depth, expression, colors, time, phase, blinking, eyes) {
  const offset = facing * radius * .30;
  const profile = Math.abs(facing) > .81 && depth < .65;
  const half = profile ? 0 : radius * .27;
  const eyeCount = profile ? 1 : 2;
  const blinkingNow = blinking && (time + phase) % 4.15 > 3.99;
  const closed = blinkingNow || expression === 'sleeping' || expression === 'laughing';
  const wide = expression === 'surprised' || expression === 'scared';
  const sad = expression === 'sad' || expression === 'crying' || expression === 'worried';
  const intent = expression === 'angry' || expression === 'determined';
  const ink = colors.outlineColor;
  const eyeY = -.07 * radius;
  for (let i = 0; eyes && i < eyeCount; i++) {
    const eyeX = offset + (i === 0 ? -half : half);
    if (closed) {
      roundedCurve(ctx, ink, radius * .05, eyeX - radius * .105, eyeY, eyeX,
        eyeY + radius * (expression === 'laughing' && !blinkingNow ? -.12 : .09),
        eyeX + radius * .105, eyeY);
    } else {
      roundedEllipse(ctx, eyeX, eyeY, radius * .115, radius * (wide ? .151 : .093), 0, '#fffcf4');
      roundedEllipse(ctx, eyeX + facing * radius * .034,
        eyeY + (expression === 'sad' ? radius * .034 : 0), radius * .068, radius * .073, 0, colors.eyeColor);
    }
    if (sad || intent || expression === 'confused' || wide) {
      const raise = expression === 'worried' || expression === 'confused' && i === 0 ? -.13 : 0;
      const slant = intent ? 1 : sad ? -1 : 0;
      const y = radius * (-.26 + raise - (wide ? .06 : 0));
      const slope = (i === 0 ? 1 : -1) * slant * radius * .060;
      roundedCurve(ctx, ink, radius * .052, eyeX - radius * .125, y - slope, eyeX, y - radius * .055,
        eyeX + radius * .125, y + slope);
    }
    if (expression === 'crying') {
      roundedEllipse(ctx, eyeX, radius * .23, radius * .055, radius * .15, -.13, '#69b1df');
    }
  }
  if (profile) {
    roundedEllipse(ctx, offset + Math.sign(facing) * radius * .43, radius * .12,
      radius * .15, radius * .104, 0, colors.skin, ink, radius * .025);
  }
  const mouthY = radius * .39;
  if (['surprised', 'scared', 'laughing', 'sleeping'].includes(expression)) {
    roundedEllipse(ctx, offset, mouthY, radius * (expression === 'laughing' ? .245 : expression === 'scared' ? .176 : .114),
      radius * (expression === 'sleeping' ? .092 : expression === 'scared' ? .102 : .139), 0, ink);
    if (expression === 'laughing') roundedEllipse(ctx, offset, mouthY - radius * .05,
      radius * .17, radius * .038, 0, '#fff5e8');
  } else {
    const curve = expression === 'happy' ? .23 : sad || expression === 'angry' ? -.17 : .01;
    roundedCurve(ctx, ink, radius * .055, offset - radius * .20, mouthY, offset,
      mouthY + curve * radius, offset + radius * .20, mouthY);
  }
}

function roundedHead(ctx, joint, radius, appearance, colors, faceVisible, view, expression, time, phase, outline) {
  const {forward, angle} = joint;
  const facing = forward?.x ?? 0, depth = forward?.depth ?? 1;
  const style = appearance.hairStyle ?? 'short';
  const hair = style === 'grey' ? (appearance.hair ?? '#afb2bb') : colors.hair;
  const hairless = style === 'none' || style === 'bald';
  const side = Math.abs(facing) > .72;
  const behind = -facing * radius * .65;
  ctx.save();
  try {
    ctx.translate(joint.x, joint.y);
    ctx.rotate(angle);
    if (style === 'long' || style === 'ponytail' || style === 'bun') {
      const long = style === 'long';
      const bun = style === 'bun';
      roundedEllipse(ctx, behind, radius * (bun ? -.79 : long ? .15 : .34), radius * (long ? .93 : .42),
        radius * (long ? 1.08 : bun ? .40 : .91), facing * .28, hair, colors.outlineColor, outline);
    }
    roundedEllipse(ctx, 0, 0, radius * (side ? .89 : .96), radius, 0, colors.skin, colors.outlineColor, outline);
    if (appearance.shading) roundedEllipse(ctx, -radius * .25, -radius * .39, radius * .34,
      radius * .36, -.34, '#fff0d92c');
    if (!hairless) {
      if (view === 'top' || !faceVisible) {
        roundedEllipse(ctx, behind * .17, -radius * .11, radius * .88, radius * .87, 0, hair);
      } else {
        roundedEllipse(ctx, -facing * radius * .12, -radius * .61, radius * .82, radius * .38,
          -.13 * facing, hair);
        if (style === 'curly') {
          for (let i = -2; i <= 2; i++) {
            roundedEllipse(ctx, i * radius * .29, -radius * (.80 - .07 * Math.abs(i)), radius * .24,
              radius * .27, 0, hair);
          }
        }
      }
    }
    if (faceVisible) roundedFace(ctx, radius, facing, depth, expression, colors, time, phase,
      appearance.blink !== false, appearance.showEyes !== false);
  } finally {
    ctx.restore();
  }
}

export function drawRoundedCharacter(ctx, {
  skeleton, appearance = {}, proportions, view = skeleton.view, attachments = [], expression,
  time = 0, blinkPhase = 0
}, drawAttachment) {
  const colors = {...roundedPalette, ...appearance};
  const {joints, segments} = skeleton;
  const limb = (appearance.limbThickness ?? 1) * Math.sqrt(proportions.pelvis / 18);
  const width = appearance.bodyWidth ?? 1;
  const outline = appearance.outlineWidth ?? .45;
  const head = joints.head;
  const faceVisible = view !== 'top' && !view.startsWith('back') && (head.forward?.depth ?? 0) >= -.20;
  const shoulderSpan = Math.abs(joints.leftShoulder.x - joints.rightShoulder.x);
  const torsoWidth = (proportions.shoulderWidth * .22 + shoulderSpan * .20) * width;
  const items = [...segments, ...attachments, {depth: joints.pelvis.depth, pelvis: true}].sort((a, b) => a.depth - b.depth);
  ctx.save();
  try {
    ctx.lineCap = 'round';
    for (const item of items) {
      if (item.selection) {
        if (faceVisible || !item.expression && !roundedFaceProps.has(item.selection.id)) drawAttachment?.(ctx, item.selection, item.pose);
        continue;
      }
      if (item.pelvis) {
        const {x, y, angle} = joints.pelvis;
        roundedEllipse(ctx, x, y, torsoWidth * .87, proportions.pelvis * .34, angle,
          colors.trousers, colors.outlineColor, outline);
        continue;
      }
      const a = joints[item.from], b = joints[item.to], part = item.part;
      if (!b.visible) continue;
      if (part === 'head') {
        roundedHead(ctx, b, proportions.head * (appearance.headSize ?? 1), appearance, colors, faceVisible,
          view, expression ?? appearance.face ?? 'neutral', time, blinkPhase, outline);
        continue;
      }
      const dx = b.x - a.x, dy = b.y - a.y;
      const length = Math.hypot(dx, dy), angle = Math.atan2(dy, dx);
      const radius = part === 'torso' ? torsoWidth : (roundedWidths[part] ?? 4) * limb;
      const sleeve = appearance.clothingStyle === 'coat' || appearance.clothingStyle === 'jacket';
      const color = roundedLegs.has(part) ? colors.trousers : part === 'foot' ? colors.shoes :
        part === 'neck' || part === 'hand' || part === 'forearm' && !sleeve ? colors.skin : colors.clothing;
      const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2;
      roundedEllipse(ctx, x, y, length * .5 + radius * .82, radius, angle, color, colors.outlineColor, outline);
      if (roundedLimbs.has(part) && part !== 'foot') {
        roundedEllipse(ctx, b.x, b.y, radius * .72, radius * .72, 0, color);
      }
      if (appearance.shading && ['torso', 'upperArm', 'thigh', 'shin'].includes(part)) {
        roundedEllipse(ctx, x - radius * .13, y - radius * .16, length * .26 + radius * .3,
          radius * .33, angle, '#ffffff29');
      }
      if (part === 'torso' && item.to === 'chest' && faceVisible) {
        const style = appearance.clothingStyle;
        if (['jacket', 'coat', 'uniform'].includes(style)) {
          roundedCurve(ctx, colors.outlineColor, .7, b.x, b.y, x + torsoWidth * .09, y, a.x, a.y);
          roundedEllipse(ctx, b.x - torsoWidth * .37, b.y + torsoWidth * .25, torsoWidth * .14,
            torsoWidth * .11, 0, colors.accent);
        } else if (style === 'sport') {
          roundedCurve(ctx, colors.accent, torsoWidth * .14, b.x - torsoWidth * .30, b.y,
            x - torsoWidth * .18, y, a.x - torsoWidth * .25, a.y);
        }
      }
      if (appearance.showJoints && roundedLimbs.has(part)) {
        roundedEllipse(ctx, b.x, b.y, 1.45 * limb, 1.45 * limb, 0, appearance.jointColor ?? colors.accent);
      }
    }
  } finally {
    ctx.restore();
  }
}
