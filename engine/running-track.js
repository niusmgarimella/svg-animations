// Running-track presentation for a single Scene Engine scene. Race positions stay in ground units.
export function createRunningTrackProfile(story, actors, drawEmbeddedAsset) {
  const {width, height} = story.resolution;
  const cast = new Map(story.actors.map(actor => [actor.id, actor]));
  const travel = new Map(story.motions.filter(({type}) => type === 'run' || type === 'walk')
    .map(motion => [motion.actor, motion]));
  const brakes = new Map(story.motions.filter(({type}) => type === 'decelerate')
    .map(motion => [motion.actor, motion]));
  const hops = story.motions.filter(({type}) => type === 'jump');
  const finish = travel.get('green').to[0];
  const colors = {ink: '#142e3d', cream: '#fff5df', track: '#b95e4b', gold: '#ffe16f'};
  const labels = [['red', 'Extreme Effort'], ['green', 'Consistent Effort'], ['blue', 'Minimal Effort']];
  const smooth = (start, end, value) => easeMotion('ease-in-out', (value - start) / (end - start));
  const mix = (a, b, amount) => a + (b - a) * amount;
  const unit = value => Math.max(0, Math.min(1, value));
  let time, state, front, cosine, sine, cameraX, cameraLane, lens, panX;

  function prepare(seconds, overrides) {
    time = seconds;
    state = new Map(Array.from(cast, ([id, actor]) => [id, {x: 0, ...actor, ...overrides.get(id)}]));
    const focus = smooth(13.65, 14.45, time) * (1 - smooth(16.55, 17.35, time));
    const finishView = smooth(25.8, 26.6, time);
    front = Math.max(1 - smooth(2.77, 3.5, time), focus, finishView);
    const yaw = front * Math.PI / 2;
    cosine = Math.cos(yaw);
    sine = Math.sin(yaw);
    lens = 1 + .17 * front + .13 * focus;
    const positions = [...state.values()].map(actor => actor.x ?? 0);
    const tracking = (Math.min(...positions) + Math.max(...positions)) / 2;
    cameraX = mix(mix(tracking, state.get('red').x, focus), finish, finishView);
    cameraLane = -102 * focus;
    panX = 0;
    const frameMargin = 106;
    const anchors = () => [...state.values()].map(actor => project(actor.x, actor.y)[0]);
    const projected = anchors();
    const span = Math.max(...projected) - Math.min(...projected);
    lens *= Math.min(1, (width - 2 * frameMargin) / span);
    const framed = anchors();
    panX = Math.max(0, frameMargin - Math.min(...framed))
      + Math.min(0, width - frameMargin - Math.max(...framed));
  }

  function project(x, lane) {
    const forward = x - cameraX;
    const lateral = lane - cameraLane;
    return [width / 2 + panX + lens * (forward * cosine - lateral * 1.12 * sine),
      1130 + lens * (lateral * cosine + forward * 0.28 * sine)];
  }

  function polygon(ctx, points, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.closePath();
    ctx.fill();
  }

  function groundRect(ctx, x, lane, length, span, color) {
    polygon(ctx, [[x, lane], [x + length, lane], [x + length, lane + span], [x, lane + span]]
      .map(point => project(...point)), color);
  }

  function oval(ctx, x, y, rx, ry, fill) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, 2 * Math.PI);
    ctx.fill();
  }

  function stroke(ctx, points, color, weight) {
    ctx.strokeStyle = color;
    ctx.lineWidth = weight;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.stroke();
  }

  function drawGround(ctx) {
    const drift = cameraX * (0.16 * cosine + 0.04);
    for (const [x, y, size] of [[148, 430, 1], [726, 350, .85], [1160, 492, .76]]) {
      oval(ctx, x - drift, y, 87 * size, 19 * size, '#ffffffac');
      oval(ctx, x - drift - 30 * size, y - 15 * size, 33 * size, 24 * size, '#ffffffac');
      oval(ctx, x - drift + 13 * size, y - 21 * size, 45 * size, 33 * size, '#ffffffac');
    }
    ctx.fillStyle = '#a3c98a';
    ctx.beginPath();
    ctx.moveTo(0, 706);
    ctx.bezierCurveTo(220, 590, 335, 689, 516, 662);
    ctx.bezierCurveTo(765, 599, 846, 615, width, 680);
    ctx.lineTo(width, height);
    ctx.lineTo(0, height);
    ctx.fill();
    const grass = ctx.createLinearGradient(0, 705, 0, height);
    grass.addColorStop(0, '#85b975');
    grass.addColorStop(.58, '#639c65');
    grass.addColorStop(1, '#3d7559');
    ctx.fillStyle = grass;
    ctx.beginPath();
    ctx.moveTo(0, 735);
    ctx.bezierCurveTo(340, 682, 729, 739, width, 701);
    ctx.lineTo(width, height);
    ctx.lineTo(0, height);
    ctx.fill();

    const start = -180;
    const length = finish + 375;
    groundRect(ctx, start, -338, length, 676, '#7f5143');
    groundRect(ctx, start, -327, length, 654, colors.track);
    groundRect(ctx, start, -109, length, 218, '#c66a53');
    for (const boundary of [-327, -109, 109, 327]) {
      groundRect(ctx, start, boundary - 2.5, length, 5, '#ffeed1');
    }
    groundRect(ctx, -9, -327, 18, 654, colors.cream);
    for (let i = 0; i < 30; i++) {
      for (let row = 0; row < 2; row++) {
        const tile = (i + row) % 2 ? colors.ink : colors.cream;
        groundRect(ctx, finish - 16 + row * 16, -327 + i * 21.8, 16, 21.8, tile);
      }
    }
    for (const [i, lane] of [-218, 0, 218].entries()) {
      const [x, y] = project(-73, lane + 38);
      text(ctx, String(i + 1), x, y, 32, '#ffebc5', 800);
    }
    if (1 - front > .25) {
      const [x, y] = project(finish + 28, -366);
      ctx.save();
      ctx.globalAlpha = 1 - front;
      badge(ctx, 'FINISH', x, y, colors.ink, colors.cream, 29);
      ctx.restore();
    }
  }

  function drawAsset(ctx, alias, pose) {
    const [x, projectedY] = project(pose.x, pose.y);
    if (x < -160 || x > width + 160) return;
    const scale = pose.scale * mix(1, .83, front) * lens;
    const y = Math.max(735, projectedY + 166 * cosine * (pose.y < 0 ? 1 : 0));
    oval(ctx, x + 15, y + 8, scale * 14, scale * 3.6, '#305f464a');
    const tree = alias !== 'shrub';
    if (tree) stroke(ctx, [[x, y], [x + 2, y - 15 * scale]], '#72533e', 2.8 * scale);
    drawEmbeddedAsset(ctx, alias, {...pose, x, y: y - (tree ? 29 : 12) * scale, scale});
  }

  // While a foot is planted its world offset cancels the actor's forward travel.
  function gait(actor, motion, offset) {
    const running = motion.type === 'run';
    const stride = (motion.to[0] - motion.from[0]) / motion.duration * 2 / motion.rate;
    const phase = (Math.max(0, actor.x ?? 0) / stride + offset) % 1;
    const stance = running ? .44 : .58;
    const swing = unit((phase - stance) / (1 - stance));
    const reach = stride * stance / 2;
    const turn = swing * (1 - swing) * (1 - 2 * swing);
    const dx = phase <= stance ? reach - stride * phase :
      mix(-reach, reach, swing ** 2 * (3 - 2 * swing)) - stride * (1 - stance) * turn;
    const lift = Math.sin(Math.PI * swing) ** 2 * (running ? 29 : 16);
    return {dx, lift, arm: Math.cos(phase * 2 * Math.PI)};
  }

  function drawActor(ctx, id, pose) {
    const actor = state.get(id);
    const [x, y] = project((actor.x ?? 0) + pose.x, actor.y + pose.y);
    const elevation = actor.elevation ?? 0;
    const groundShadow = 1 + elevation / 155;
    oval(ctx, x + 6, y + 3, 41 * groundShadow * lens, 11 * groundShadow * lens,
      'rgba(54, 34, 31, ' + (.24 - elevation / 410) + ')');
    const motion = travel.get(id);
    const brake = brakes.get(id);
    const effort = actor.rotation ?? 0;
    const hop = id === 'red' && hops.find(clip => time >= clip.start && time < clip.start + clip.duration);
    const hopFlight = hop ? hop.duration - hop.landing.duration : 0;
    const airborne = hop ? unit((time - hop.start) / hopFlight) : 0;
    const recovery = hop ? time - hop.start - hopFlight : 0;
    const compression = hop && recovery >= 0 ? .8 * Math.sin(Math.PI * unit(recovery / hop.landing.duration)) ** 2 : 0;
    const prep = id === 'red' && (time < 3
      ? smooth(2.65, 2.96, time) * (1 - smooth(2.97, 3, time))
      : compression) || 0;
    const moving = motion ? smooth(3, 3.24, time) * (1 - smooth(brake.start, brake.start + brake.duration, time)) : 0;
    const flightTuck = Math.sin(Math.PI * airborne);
    const bodyLift = moving * (motion?.type === 'run' ? 4 : 2) * Math.cos(actor.x / 8);
    const hipY = -79 + 15 * prep + 12 * effort + bodyLift;
    const lean = (id === 'green' ? 16 * moving : 5 * moving) + 42 * effort + 16 * flightTuck + 10 * prep;
    const shoulderY = hipY - 53 + 27 * effort + 9 * prep;
    const headY = shoulderY - 28 + 11 * effort;
    const shirt = actor.appearance.clothing;
    const skin = actor.appearance.skin;
    const airScale = actor.visual?.scaleY ?? 1;
    const wave = actor.gesture === 'wave';
    const armRaise = wave ? (time >= 26 ? smooth(26, 26.65, time) :
      smooth(21.12, 21.45, time) * (1 - smooth(21.82, 22.2, time))) : 0;
    const limbX = (forward, lateral) => forward * cosine + lateral * mix(.26, 1, sine);
    const legs = [-1, 1].map((sign, i) => {
      const lateral = sign * 15;
      const step = motion ? gait(actor, motion, i / 2) : {dx: 0, lift: 0, arm: 0};
      const dx = step.dx + sign * 9 * flightTuck;
      const hopLift = (sign + 2) * 4 * flightTuck;
      const lift = step.lift * moving + hopLift;
      const foot = [limbX(dx, lateral), -lift + dx * .28 * sine];
      const hip = [limbX(-5 * effort, lateral * .7), hipY];
      const knee = [limbX(dx * .63 + 24 * effort + 31 * prep + 18 * flightTuck, lateral),
        mix(hipY, foot[1], .53) - 10 * flightTuck];
      const shoulder = [limbX(lean, sign * 26), shoulderY + sign * 2 * cosine];
      const swing = step.arm * moving * (id === 'green' ? 27 : 19);
      const liftArm = sign === 1 ? armRaise : 0;
      const armAngle = -1.4 + .24 * Math.sin(time * 9);
      const normalHand = [limbX(swing + 29 * flightTuck - 19 * prep, sign * 34), hipY + 9 - 37 * flightTuck];
      const wrist = [mix(normalHand[0], shoulder[0] + (20 + 16 * Math.cos(armAngle)) * (sine + .27), liftArm),
        mix(normalHand[1], shoulderY - 53 + 9 * Math.sin(armAngle), liftArm)];
      const hand = wrist.map((value, axis) => mix(value, knee[axis] - (axis ? 3 : 0), effort));
      const elbow = [mix(shoulder[0], hand[0], .56) - 10 * cosine * (1 - effort) + sign * 8 * sine,
        mix(shoulder[1], hand[1], .56) + 7 * moving - 11 * effort];
      return {hip, knee, foot, shoulder, elbow, hand};
    });

    ctx.save();
    ctx.translate(x, y - elevation * lens);
    ctx.scale(lens * (actor.visual?.scaleX ?? 1), lens * airScale);
    const drawLeg = ({hip, knee, foot}, near) => {
      const [fx, fy] = foot;
      stroke(ctx, [hip, knee, [fx, fy - 8]], near ? '#27364d' : '#39475d', 18);
      stroke(ctx, [[fx - 7 * cosine, fy - 6], [fx + 13 * cosine + 3, fy - 6]], colors.ink, 12);
      stroke(ctx, [[fx - 7 * cosine, fy - 2], [fx + 13 * cosine + 3, fy - 2]], '#e5e5dc', 3);
    };
    const drawArm = ({shoulder, elbow, hand}, near) => {
      stroke(ctx, [shoulder, elbow, hand], skin, 11);
      stroke(ctx, [shoulder, [mix(shoulder[0], elbow[0], .53), mix(shoulder[1], elbow[1], .53)]],
        near ? shirt : shirt + 'dd', 18);
      oval(ctx, ...hand, 7, 7.5, skin);
    };
    drawLeg(legs[0], false);
    drawLeg(legs[1], true);
    drawArm(legs[0], false);
    const upperX = lean * cosine;
    stroke(ctx, [[upperX, shoulderY - 6], [-5 * effort * cosine, hipY]], colors.ink, mix(48, 63, front));
    stroke(ctx, [[upperX, shoulderY - 6], [-5 * effort * cosine, hipY - 2]], shirt, mix(43, 58, front));
    drawArm(legs[1], true);

    const headX = (lean + 6 * effort) * cosine;
    stroke(ctx, [[upperX, shoulderY - 10], [headX, headY + 4]], skin, 17);
    drawHead(ctx, id, headX, headY, effort);
    if (effort > .15) drawSweat(ctx, headX, headY, effort);
    ctx.restore();
  }

  function drawHead(ctx, id, x, y, tired) {
    const scale = 7.5;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x - 36, y - 34, 72, 56);
    ctx.clip();
    const views = [['right', 1 - front], ['front', front]];
    for (const [view, opacity] of views) {
      if (opacity <= 0) continue;
      actors.renderActor(ctx, id, {x, y: y + 8.4 * scale, scale, opacity},
        {x: 0, y: 0, view});
    }
    if (id === 'green') {
      const brows = front > .5 ? [[-12, -1], [9, 1]] : [[11, -1]];
      for (const [offset, slant] of brows) {
        stroke(ctx, [[x + offset - 4, y - 6], [x + offset + 4, y - 6 - slant * 2]], '#2c302f', 2.2);
      }
    }
    if (tired > 0) {
      const skin = cast.get(id).appearance.skin;
      const face = x + 13 * cosine;
      ctx.globalAlpha = tired;
      oval(ctx, face, y + 10, 7, 6, skin);
      oval(ctx, face + 2, y + 11, 4.5, 1.6 + 2.9 * tired, '#553832');
      const brow = (eye) => stroke(ctx, [[eye - 4, y], [eye, y - 3], [eye + 4, y]], '#372d32', 2.6);
      brow(face + 4);
      if (front > .45) brow(face - 12);
    }
    ctx.restore();
  }

  function drawSweat(ctx, x, y, effort) {
    for (let i = 0; i < 3; i++) {
      const phase = (time * .95 + i / 3) % 1;
      const side = i % 2 ? -1 : 1;
      ctx.globalAlpha = effort * Math.sin(Math.PI * phase);
      const px = x + side * (26 + 23 * phase);
      const py = y - 13 + 39 * phase + i * 4;
      polygon(ctx, [[px, py - 8], [px - 5, py + 1], [px + 5, py + 1]], '#bbf4ff');
      oval(ctx, px, py + 1, 5, 5.5, '#bbf4ff');
    }
    ctx.globalAlpha = 1;
  }

  function text(ctx, value, x, y, size, color, weight = 900) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.font = weight + ' ' + size + 'px system-ui, sans-serif';
    ctx.fillText(value, x, y);
  }

  function badge(ctx, value, x, y, background, color, size) {
    ctx.font = '800 ' + size + 'px system-ui, sans-serif';
    const span = ctx.measureText(value).width + 36;
    ctx.fillStyle = background;
    ctx.beginPath();
    ctx.roundRect(x - span / 2, y - size * .8, span, size * 1.6, 18);
    ctx.fill();
    text(ctx, value, x, y, size, color, 800);
  }

  function drawOverlay(ctx) {
    ctx.save();
    if (time < 3.55) {
      ctx.globalAlpha = 1 - smooth(3.1, 3.55, time);
      text(ctx, 'CONSISTENCY BEATS', 540, 257, 71, colors.ink);
      text(ctx, 'SUDDEN HARD WORK', 540, 339, 70, colors.ink);
      const count = time < 2.74 ? String(3 - Math.floor(time / .92)) : 'GO!';
      badge(ctx, count, 540, 557, colors.ink, colors.gold, 93);
    } else if (time < 10) {
      ctx.globalAlpha = smooth(3.55, 3.9, time) * (1 - smooth(9.52, 10, time));
      labels.forEach(([id, label], i) =>
        badge(ctx, label, 230 + i * 310, 468, cast.get(id).appearance.clothing, '#ffffff', 28));
    }
    ctx.globalAlpha = 1;
    if (time >= 20.2 && time < 21.25) {
      ctx.globalAlpha = smooth(20.2, 20.45, time) * (1 - smooth(21.04, 21.25, time));
      badge(ctx, 'Consistency Wins!', 540, 434, colors.ink, colors.gold, 61);
    } else if (time >= 21.25 && time < 26) {
      ctx.globalAlpha = smooth(21.25, 21.65, time) * (1 - smooth(25.65, 26, time));
      badge(ctx, 'Slow progress is still progress.', 540, 434, colors.ink, colors.cream, 46);
    }
    if (time >= 26) {
      ctx.globalAlpha = smooth(26, 26.55, time);
      ctx.fillStyle = colors.ink;
      ctx.beginPath();
      ctx.roundRect(95, 1313, 890, 421, 38);
      ctx.fill();
      text(ctx, "Don't be too lazy.", 540, 1382, 45, colors.cream, 650);
      ctx.globalAlpha = smooth(26.62, 27.22, time);
      text(ctx, "Don't burn yourself out.", 540, 1449, 45, colors.cream, 650);
      ctx.globalAlpha = smooth(27.3, 27.9, time);
      text(ctx, 'BE CONSISTENT.', 540, 1540, 81, colors.cream);
      ctx.globalAlpha = smooth(28.05, 28.72, time);
      badge(ctx, 'Consistency beats sudden bursts of hard work.', 540, 1651, colors.gold, colors.ink, 32);
    }
    ctx.restore();
  }

  return {frameRate: 30, prepare, drawGround, drawAsset, drawActor, drawOverlay};
}
