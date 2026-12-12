const stickColors = {bodyColor: '#23424c', headColor: '#f2c09a', jointColor: '#bf7b48'};
export const stickExpressions = Object.freeze(['neutral', 'happy', 'sad', 'surprised', 'determined']);
function stickCircle(ctx, x, y, radius, color, outline) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  if (outline) {
    ctx.strokeStyle = outline;
    ctx.stroke();
  }
}

function stickLine(ctx, points, color, width) {
  ctx.beginPath();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.moveTo(...points[0]);
  for (const point of points.slice(1)) ctx.lineTo(...point);
  ctx.stroke();
}

function stickHead(ctx, joint, view, appearance, colors, radius, width, faceVisible) {
  const {x, y, angle} = joint;
  const facing = joint.forward?.x ?? 0;
  const hairStyle = appearance.hairStyle ?? (appearance.hair ? 'short' : 'none');
  const hair = appearance.hair ?? (hairStyle === 'grey' ? '#a9abb4' : '#373344');
  ctx.save();
  try {
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.lineWidth = width * .54;
    stickCircle(ctx, 0, 0, radius, colors.head, colors.body);
    if (!['none', 'bald'].includes(hairStyle)) {
      const top = view === 'top';
      ctx.beginPath();
      ctx.arc(0, 0, radius * .9, Math.PI * (top ? .10 : 1.14), Math.PI * (top ? 1.90 : 1.86));
      ctx.fillStyle = hair;
      ctx.fill();
      if (hairStyle === 'sweep') {
        stickLine(ctx, [[-radius * .58, -radius * .64], [-radius * .15, -radius * .4],
          [radius * .17, -radius * .73]], hair, radius * .24);
      } else if (hairStyle === 'bun') {
        stickCircle(ctx, -radius * facing * .79, -radius * .89, radius * .31, hair);
      }
    }
    if (!faceVisible) return;
    const profile = Math.abs(facing) > .82;
    const offset = facing * radius * .3;
    const face = appearance.face ?? 'neutral';
    if (appearance.showEyes !== false) {
      for (const eye of profile ? [offset + Math.sign(facing) * radius * .18] :
        [offset - radius * .24, offset + radius * .24]) {
        stickCircle(ctx, eye, -radius * .11, radius * .082, colors.body);
        if (face === 'determined') {
          stickLine(ctx, [[eye - radius * .12, -radius * .33], [eye + radius * .12, -radius * .26]], colors.body, width * .29);
        }
      }
    }
    const yMouth = radius * .37;
    if (face === 'surprised') {
      stickCircle(ctx, offset, yMouth, radius * .14, colors.body);
    } else {
      ctx.beginPath();
      ctx.strokeStyle = colors.body;
      ctx.lineWidth = width * .35;
      ctx.moveTo(offset - radius * .22, yMouth);
      const direction = face === 'happy' ? 1 : face === 'sad' ? -1 : 0;
      ctx.quadraticCurveTo(offset, yMouth + radius * .3 * direction, offset + radius * .22, yMouth);
      ctx.stroke();
    }
  } finally {
    ctx.restore();
  }
}

export function drawStickCharacter(ctx, {skeleton, appearance = {}, proportions, view = skeleton.view, attachments = [], expression},
  drawAttachment) {
  const {joints, segments} = skeleton;
  const colors = {body: appearance.bodyColor ?? stickColors.bodyColor, head: appearance.headColor ?? appearance.skin ??
    stickColors.headColor, joint: appearance.jointColor ?? stickColors.jointColor};
  const width = appearance.lineWidth ?? 2.75;
  const radius = proportions.head * (appearance.headSize ?? 1);
  const head = joints.head;
  const faceVisible = view !== 'top' && !view.startsWith('back') && (head?.forward?.depth ?? 0) >= -.18;
  const items = segments.map(segment => ({depth: segment.depth, segment}));
  for (const attachment of attachments) {
    if (!faceVisible && (attachment.expression || ['character-glasses', 'character-sunglasses'].includes(attachment.selection.id))) continue;
    items.push({depth: attachment.depth, attachment});
  }
  items.sort((a, b) => a.depth - b.depth);
  ctx.save();
  try {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const {segment, attachment} of items) {
      if (attachment) {
        drawAttachment?.(ctx, attachment.selection, attachment.pose);
        continue;
      }
      const {from, to, part} = segment;
      const a = joints[from], b = joints[to];
      if (!b.visible) continue;
      if (part === 'head') {
        stickHead(ctx, b, view, expression ? {...appearance, face: expression} : appearance, colors, radius, width, faceVisible);
        continue;
      }
      const color = (['hip', 'thigh', 'shin'].includes(part) && appearance.trousers) ||
        (part === 'foot' && appearance.shoes) || colors.body;
      stickLine(ctx, [[a.x, a.y], [b.x, b.y]], color, part === 'foot' ? width * 1.32 : width);
      if (part === 'hand') stickCircle(ctx, b.x, b.y, width * .63, colors.head);
      if (appearance.clothingStyle && appearance.clothingStyle !== 'none' && part === 'torso') {
        const jacket = appearance.clothingStyle === 'jacket';
        const fraction = jacket ? .76 : .52;
        stickLine(ctx, [[a.x, a.y], [a.x + (b.x - a.x) * fraction, a.y + (b.y - a.y) * fraction]],
          appearance.clothing ?? colors.joint, width * (jacket ? 2.3 : 1.65));
      }
      if (appearance.showJoints && !['hand', 'foot'].includes(part)) {
        stickCircle(ctx, b.x, b.y, width * .67, colors.joint);
      }
    }
  } finally {
    ctx.restore();
  }
}
