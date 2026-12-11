const WORLD_WIDTH = 960, WORLD_HEIGHT = 540;
// @include streets
// @include narration
// @include typography
// @include awareness-card

const RED = '#ff4848', SOUND_LEVEL = .22;
let AC, master, nb, ambG, engineG, muted = false;
const cues = [];
const ok = () => AC?.state === 'running';
const sceneAmbience = time => (.78 - .52 * sm(8, 46, time)) * (1 - sm(54, 56, time));
// @include timeline-audio

const lerp = (a, b, phase) => a + (b - a) * phase;
const mod = (n, m) => (n % m + m) % m;
const color = (a, b, phase) => 'rgb(' + a.map((v, i) => Math.round(lerp(v, b[i], phase))).join(',') + ')';
const art = (slot, x, y, scale = 1, rotation = 0, opacity = 1) =>
  drawEmbeddedAsset(g, slot, {x, y, rotation, scale, opacity});
const vehicle = (slot, x, y, rotation, scale, lights = {}) =>
  drawEmbeddedVehicle(g, slot, {x, y, rotation, scale, ...lights});

function label(text, x, y, size, ink, align = 'left', weight = 700) {
  g.font = weight + ' ' + size + 'px system-ui,sans-serif';
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.fillStyle = ink;
  g.fillText(text, x, y);
}

function line(points, ink, width) {
  g.beginPath();
  g.moveTo(...points[0]);
  for (const point of points.slice(1)) g.lineTo(...point);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.lineWidth = width;
  g.strokeStyle = ink;
  g.stroke();
}

function move(ax, ay, bx, by, phase) {
  return {x:lerp(ax, bx, phase), y:lerp(ay, by, phase)};
}

function walking(person, time, moving) {
  if (!moving) return person;
  return (person === 'man' ? 'walk' : person) + (Math.sin(time * 22) >= 0 ? 'Right' : 'Left');
}

function smoke(x, y, time, amount, speed, count, size) {
  if (amount <= 0) return;
  for (let i = 0; i < count; i++) {
    const age = mod(time * speed + i / count, 1);
    g.save();
    g.globalAlpha *= amount * Math.sin(Math.PI * age) * .74;
    dot(x + age * size * 2.8, y - age * size * 3.8, size * (.28 + age * .91), '#3e4549');
    dot(x + age * size * 2.8 - size * .44, y - age * size * 3.8 + size * .28,
      size * (.18 + age * .63), '#53575a');
    g.restore();
  }
}

function sky(time, clean) {
  const gradient = g.createLinearGradient(0, 0, 0, 315);
  gradient.addColorStop(0, color([112, 124, 132], [97, 183, 219], clean));
  gradient.addColorStop(1, color([194, 196, 174], [221, 244, 224], clean));
  g.fillStyle = gradient;
  g.fillRect(0, 0, W, H);
  if (clean > 0) {
    g.save();
    g.globalAlpha = clean;
    const glow = g.createRadialGradient(803, 63, 21, 803, 63, 100);
    glow.addColorStop(0, '#fff0bca0'); glow.addColorStop(1, '#fff0bc00');
    dot(803, 63, 100, glow);
    dot(803, 63, 24, '#fff1bb');
    g.restore();
  }
  for (let i = 0; i < 4; i++) {
    const x = mod(175 + i * 275 + time * 5, W + 200) - 80;
    const y = 49 + (i % 2) * 43;
    g.save();
    g.globalAlpha = .24 + .56 * clean;
    fr(x - 25, y, 89, 16, 8, '#eff8ed');
    dot(x, y, 14, '#eff8ed'); dot(x + 19, y - 6, 19, '#eff8ed'); dot(x + 40, y + 1, 12, '#eff8ed');
    g.restore();
  }
}

function birds(time, opacity) {
  if (opacity <= 0) return;
  g.save();
  g.globalAlpha *= opacity;
  for (let i = 0; i < 4; i++) {
    const x = mod(445 + i * 38 + time * 28, 1090) - 55;
    const y = 65 + i % 2 * 22 + Math.sin(time * 2 + i) * 5;
    const wing = 4 + 5 * Math.sin(time * 10 + i);
    g.beginPath();
    g.moveTo(x - 10, y - wing);
    g.quadraticCurveTo(x - 4, y - 4, x, y);
    g.quadraticCurveTo(x + 4, y - 4, x + 10, y - wing);
    g.lineWidth = 2.2; g.strokeStyle = '#244749'; g.stroke();
  }
  g.restore();
}

function factory(time, clean) {
  fr(43, 184, 126, 90, 7, color([117, 111, 103], [102, 136, 128], clean));
  const roof = new Path2D('M43 198v-28l39 17v-17l39 17v-17l48 20v15H43Z');
  g.fillStyle = '#535e60'; g.fill(roof);
  for (const [x, y] of [[61, 142], [142, 122]]) {
    fr(x, y, 14, 59, 3, '#7d584c');
    fr(x - 2, y - 4, 18, 8, 2, '#443e3e');
    line([[x, y + 17], [x + 14, y + 17]], '#ba8771', 5);
    smoke(x + 7, y - 4, time, 1 - clean, .46, 8, 19);
  }
  for (let i = 0; i < 3; i++) fr(56 + i * 39, 218, 28, 16, 3, '#d8c59e');
  label('WORKS', 106, 251, 10, '#f6e6c8', 'center', 800);
}

function street(clean) {
  g.fillStyle = color([178, 171, 145], [174, 202, 156], clean);
  g.fillRect(-100, 270, W + 200, 330);
  for (const y of [297, 454]) {
    g.fillStyle = '#b8b9a4'; g.fillRect(-100, y, W + 200, 28);
    g.fillStyle = '#ddd7bc'; g.fillRect(-100, y + 4, W + 200, 19);
    for (let x = -100; x <= W + 100; x += 25) line([[x, y + 4], [x, y + 23]], '#c6c1aa', 1);
  }
  g.fillStyle = color([90, 109, 103], [64, 129, 110], clean);
  g.fillRect(-100, 325, W + 200, 19);
  g.fillStyle = '#3d4b53'; g.fillRect(-100, 344, W + 200, 110);
  for (const y of [347, 451]) line([[-100, y], [W + 100, y]], '#d6dcce', 2);
  for (let x = -90; x < W + 100; x += 53) {
    line([[x, 399], [x + 27, 399]], '#e6ca82', 2);
    if (x % 2 === 0) {
      dot(x, 334, 3.5, '#cee7d7');
      dot(x + 9, 334, 3.5, '#cee7d7');
      line([[x, 334], [x + 4, 329], [x + 9, 334], [x + 4, 334], [x + 2, 328]], '#cee7d7', 1.2);
    }
  }
  fr(214, 242, 111, 55, 8, '#bcb89d');
  fr(401, 242, 163, 55, 8, '#cbbba0');
  fr(642, 169, 248, 124, 18, color([151, 155, 115], [143, 195, 117], clean));
  rr(648, 175, 236, 112, 14); g.lineWidth = 1.5; g.strokeStyle = '#e5e1ac'; g.stroke();
}

function bike(slotX, y, angle, time, moving, scale = 1) {
  vehicle('bicycle', slotX, y, angle, .84 * scale);
  if (!moving) return;
  // In an overhead view the tire tread, rather than the sidewall, is visible.
  g.save();
  g.translate(slotX, y); g.rotate(angle); g.scale(scale, scale);
  const phase = time * 14;
  for (const wheel of [-19, 18]) {
    const tread = mod(time * 54, 3);
    for (let z = -5 + tread; z < 5; z += 3) {
      line([[-1, wheel + z], [1, wheel + z]], '#e5ece0', 1);
    }
  }
  art('man', 0, 3, .83);
  for (const side of [-1, 1]) {
    const pedal = 7 + side * Math.sin(phase) * 5;
    line([[side * 3, 4], [side * 6, pedal]], '#334762', 2.3);
    fr(side * 6 - 1.2, pedal - 1, 3, 4, 1, '#263139');
  }
  g.restore();
}

function traffic(time, clean) {
  const offset = mod(time * 83, 1140);
  const vehicles = [
    ['leadCar', 171, 370, 1, .54, 36],
    ['motorcycle', 416, 370, 1, .60, 22],
    ['trafficCar', 673, 370, 1, .54, 36],
    ['bus', 61, 423, -1, .55, 72],
    ['trafficCar', 373, 423, -1, .54, 36],
    ['leadCar', 795, 423, -1, .54, 36]
  ];
  for (const [slot, start, y, direction, scale, rear] of vehicles) {
    const x = mod(start + offset * direction, 1140) - 90;
    const electric = slot === 'bus' ? sm(46, 51, time) : 0;
    smoke(x - direction * rear, y + 6, time + start, (1 - clean) * (1 - electric) * .64, .9, 6, 6);
    vehicle(slot, x, y, direction * Math.PI / 2, scale);
    if (electric > 0) {
      g.save(); g.globalAlpha *= electric;
      fr(x - 34, y - 9, 68, 18, 5, '#195b4c');
      label('ELECTRIC BUS', x, y, 8, '#e6fff3', 'center', 900);
      g.restore();
    }
  }
}

function litter(time, clean) {
  const pieces = [[74, 287], [132, 470], [338, 287], [581, 472], [884, 286], [926, 478]];
  pieces.forEach(([x, y], i) => {
    const opacity = 1 - sm(.20 + i * .08, .43 + i * .088, clean);
    if (i % 2) art('plastic', x + Math.sin(time * .9 + i) * 11, y + Math.sin(time * 1.1 + i) * 4,
      .64, .24 * Math.sin(time * 1.3 + i), opacity);
    else {
      g.save(); g.globalAlpha *= opacity;
      line([[x - 5, y + 2], [x - 2, y - 3], [x + 5, y]], i === 2 ? '#c8a66c' : '#cfdac7', 3);
      g.restore();
    }
  });
}

function face(slot, x, y, opacity = 1) {
  g.save();
  g.globalAlpha *= opacity;
  dot(x, y, 11, '#fff4dd');
  art(slot, x, y, .72);
  g.restore();
}

function coughingPedestrian(time) {
  const approach = sm(.3, 3, time);
  const x = lerp(332, 402, approach) + 30 * sm(8, 10, time);
  const cough = Math.sin(time * 15) * (1 - sm(6.9, 7.7, time)) * sm(3.2, 3.7, time);
  g.save();
  g.globalAlpha *= 1 - sm(8.1, 9.8, time);
  art(walking('citizen', time, approach > 0 && approach < 1), x + cough, 311, 1.05, Math.PI / 2 + cough * .1);
  if (time > 3.1) {
    line([[x + 1, 315], [x + 8, 312], [x + 9, 310]], '#cb9069', 3);
    face('worried', x + 22, 284, sm(3.1, 3.6, time));
    for (let i = 0; i < 3; i++) {
      const p = mod(time * 2 + i / 3, 1);
      dot(x + 13 + p * 13, 310 - p * (i + 2), (1 - p) * 1.5, '#e4ebdd');
    }
  }
  g.restore();
}

const keyPath = new Path2D('M-2-6a3 3 0 1 1 0 5l-5 5h-3V1l6-6');
function key(x, y, opacity) {
  g.save(); g.translate(x, y); g.globalAlpha *= opacity;
  g.fillStyle = '#ffe28a'; g.fill(keyPath); g.restore();
}

function choice(time) {
  const age = time - 10;
  const towardCar = sm(.6, 2.9, age), towardBike = sm(4.15, 5.9, age);
  const ride = sm(6.2, 9.85, age);
  const person = towardBike > 0 ? {
    x:lerp(227, 321, sm(.18, 1, towardBike)),
    y:lerp(287, 308, sm(0, .28, towardBike))
  } :
    move(232, 246, 227, 287, towardCar);
  g.save();
  g.globalAlpha *= sm(0, .35, age) * (1 - sm(9.6, 10, age));
  if (age < 6.2) {
    const walkingNow = (towardCar > 0 && towardCar < 1) || (towardBike > 0 && towardBike < 1);
    bike(321, 309, Math.PI / 2, time, false);
    const heading = lerp(3.15, Math.PI / 2, sm(2.6, 3.15, age)) +
      Math.sin(Math.PI * sm(0, .45, towardBike)) * 1.1;
    art(walking('man', time, walkingNow), person.x, person.y, 1.21, heading);
    const pocket = sm(3.47, 4.05, age);
    key(person.x + 14 - 13 * pocket, person.y - 7 + 12 * pocket, sm(.6, 1.3, age) * (1 - pocket));
    face('worried', person.x + 15, person.y - 28, sm(2.2, 2.7, age) * (1 - sm(3.8, 4.4, age)));
  } else {
    const y = lerp(309, 334, sm(6.2, 6.85, age));
    const x = 321 + 154 * ride;
    const angle = Math.PI / 2 + .28 * Math.sin(Math.PI * sm(6.2, 6.85, age));
    bike(x, y, angle, time, true);
    face('happy', x + 8, y - 24, sm(6.4, 7, age) * (1 - sm(8.1, 8.7, age)));
  }
  g.restore();
}

function shopping(time) {
  const age = time - 20;
  const offer = sm(.65, 1.85, age) * (1 - sm(3.4, 4.1, age));
  const refuse = sm(1.85, 2.2, age) * (1 - sm(3.55, 4.05, age));
  const cloth = sm(3.7, 4.55, age);
  const grocery = sm(4.7, 6.15, age);
  const depart = sm(7.15, 9.8, age);
  const customer = move(484, 274, 526, 311, depart);
  const bag = {x:466 + 45 * depart, y:267 + 40 * depart};
  g.save();
  g.globalAlpha *= sm(0, .35, age) * (1 - sm(9.6, 10, age));
  art('vendor', 444, 252, 1.38, 2.5);
  const customerPose = refuse > .2 ? 'refuse' : walking('customer', time, depart > 0 && depart < 1);
  art(customerPose, customer.x, customer.y, 1.38, depart > .02 ? 2.17 : -Math.PI / 2);
  fr(435, 262, 28, 11, 3, '#915b3e');
  for (let i = 0; i < 3; i++) dot(441 + 7 * i, 266, 2.6, ['#e59855', '#d6c075', '#82aa55'][i]);
  if (offer > 0) {
    line([[450, 251], [454 + offer * 8, 252 + offer * 9]], '#c48661', 3);
    art('plastic', 454 + 8 * offer, 252 + 9 * offer, .95, .12 * Math.sin(time * 5), offer);
  }
  if (cloth > 0) {
    line([[customer.x - 6, customer.y - 3], [bag.x + 4, bag.y - 3]], '#bd825f', 3);
    if (grocery > 0 && depart < .01) {
      const produce = move(449, 264, bag.x, bag.y - 4, grocery);
      line([[452, 250], [produce.x, produce.y]], '#bd825f', 3);
      dot(produce.x, produce.y, 4, '#79a74a');
      dot(produce.x + 2, produce.y + 1, 3, '#dc8a45');
    }
    art('cloth', bag.x, bag.y, 1.1 * cloth);
  }
  const walk = sm(1.8, 4.7, age), toBin = sm(5.55, 8, age);
  const person = move(610, 309, 579, 309, walk);
  person.x += toBin * 27;
  const moving = (walk > 0 && walk < 1) || (toBin > 0 && toBin < 1);
  art(walking('citizen', time, moving), person.x, person.y, 1.18, toBin > 0 ? Math.PI / 2 : -Math.PI / 2);
  const pick = sm(4.7, 5.55, age), drop = sm(8, 8.65, age);
  const waste = move(566, 294, person.x + 5 + drop * 16, 300 - drop * 17, pick);
  if (pick > 0 && drop < 1) line([[person.x + 1, 303], [waste.x, waste.y]], '#cb9069', 2.8);
  art('plastic', waste.x, waste.y, .76, .18, 1 - drop);
  g.restore();
}

const plots = [[685, 217], [756, 206], [820, 224]];
const canPath = new Path2D('M-8-5h13v11H-8z M4 1l12-7 2 3L4 5Z');
function garden(time) {
  const grow = sm(35, 40, time);
  for (const [x, y] of plots) {
    if (time < 30) continue;
    g.save(); g.globalAlpha *= sm(30, 31, time);
    g.beginPath(); g.ellipse(x, y + 5, 22, 12, 0, 0, TAU);
    g.fillStyle = '#84614a'; g.fill();
    // Grow the existing canopy around its soil contact point.
    art('tree', x, y - 8 * grow, .19 + grow * 1.11, Math.sin(time * 1.7 + x) * .045);
    g.restore();
  }
  if (time < 30 || time >= 40) return;
  const age = time - 30, crouch = Math.sin(age * 3.3);
  g.save();
  g.globalAlpha *= sm(0, .5, age) * (1 - sm(9.25, 10, age));
  for (const [slot, x, y, targetX, targetY, skin] of [
    ['man', 674, 252, 684, 224, '#bd825f'], ['customer', 846, 254, 826, 231, '#ba805e']
  ]) {
    art(slot, x, y + crouch, 1.25, Math.atan2(targetX - x, y - targetY));
    if (age < 5.7) line([[x + 4, y - 6], [targetX, targetY + 6 + crouch]], skin, 3);
  }
  const approach = sm(.15, 2.1, age);
  const child = move(753, 269, 728, 245, approach);
  art(walking('child', time, approach > 0 && approach < 1), child.x, child.y, 1.22,
    lerp(-.77, .53, sm(1.65, 2.1, age)));
  const watering = sm(2.05, 2.5, age) * (1 - sm(5.5, 6.1, age));
  g.save(); g.translate(child.x + 10, child.y - 14); g.rotate(-watering * .29);
  g.strokeStyle = '#286275'; g.lineWidth = 2; g.beginPath(); g.arc(-7, 0, 5, 0, TAU); g.stroke();
  g.fillStyle = '#3e9eb9'; g.fill(canPath); g.restore();
  for (let i = 0; i < 8; i++) {
    const fall = mod(age * 2 + i / 8, 1);
    const water = move(child.x + 25, child.y - 24, 757 + (i % 3 - 1) * 4, 215, fall);
    if (watering > 0) dot(water.x, water.y, (1.9 - .8 * fall) * watering, '#a5e7ff');
  }
  if (age > 5.8) face('happy', child.x - 15, child.y - 23, sm(5.8, 6.2, age));
  g.restore();
}

function cleanCommute(time) {
  const opacity = sm(40.6, 44, time);
  if (!opacity) return;
  g.save(); g.globalAlpha *= opacity;
  for (let i = 0; i < 3; i++) {
    const x = mod((time - 40) * 54 + i * 341, 1020) - 32;
    bike(x, 334, Math.PI / 2, time + i, true, .86);
  }
  for (let i = 0; i < 4; i++) {
    const x = mod((time - 40) * 21 + i * 253, 1030) - 36;
    art(walking(i % 2 === 0 ? 'citizen' : 'man', time + i * .5, true), x, 470, 1.08, Math.PI / 2);
    if (i % 2 === 0) face('happy', x + 10, 446, sm(45, 47, time));
  }
  g.restore();
}

function city(time, scene) {
  const clean = .08 * sm(10, 20, time) + .14 * sm(30, 40, time) + .78 * sm(40, 54.5, time);
  sky(time, clean);
  const views = [[480, 270, 1], [293, 240, 1.77], [508, 240, 1.95], [759, 224, 1.92], [480, 270, 1]];
  const [tx, ty, tz] = views[scene];
  const [px, py, pz] = views[Math.max(0, scene - 1)];
  const blend = scene > 0 ? sm(SC[scene][0], SC[scene][0] + 1.35, time) : 0;
  const x = lerp(px, tx, blend), y = lerp(py, ty, blend);
  const zoom = lerp(pz, tz, blend) + .04 * Math.sin(Math.PI * clampScene(scene, time));
  g.save();
  g.translate(W / 2, H / 2); g.scale(zoom, zoom); g.translate(-x, -y);
  for (let i = 0; i < 13; i++) {
    const x = i * 81 - 8, height = 29 + R(i + 2) * 57;
    fr(x, 170 - height, 45 + R(i) * 30, height + 10, 3, color([132, 145, 144], [143, 186, 191], clean));
    for (let row = 0; row < 3; row++) for (let col = 0; col < 3; col++) {
      fr(x + 8 + col * 13, 176 - height + row * 9, 6, 3, 1, '#e8e7ce73');
    }
  }
  const ground = g.createLinearGradient(0, 160, 0, 344);
  ground.addColorStop(0, color([183, 182, 151], [181, 213, 155], clean));
  ground.addColorStop(1, color([199, 180, 148], [205, 218, 168], clean));
  g.fillStyle = ground; g.fillRect(-100, 164, W + 200, 330);
  street(clean);
  factory(time, clean);
  art('office', 365, 212, 1.17);
  art('house', 236, 207, 1.15);
  art('shop', 479, 195, 1.23);
  art('office', 595, 208, 1.08);
  label('GROCERY', 480, 239, 11, '#493c36', 'center', 900);
  vehicle('leadCar', 272, 271, Math.PI / 2, .49);
  art('stop', 573, 468, 1.1);
  art('bench', 866, 264, 1.08);
  for (const [i, x] of [17, 194, 341, 629, 900, 953].entries()) {
    art('tree', x, 258 - (i % 2) * 15, .78 + clean * .48, Math.sin(time * 1.4 + i) * .035);
    art('bush', x + 8, 284, .72 + clean * .27);
  }
  for (let i = 0; i < 10; i++) {
    const x = i * 109 + 12, y = 524 - i % 2 * 12;
    art('tree', x, y, .83 + clean * .45, .04 * Math.sin(time * 1.6 + i));
    art('bush', x + 31, y + 8, .72, 0, sm(.18, .8, clean));
  }
  litter(time, clean);
  garden(time);
  traffic(time, clean);
  if (scene === 0) coughingPedestrian(time);
  if (scene === 1) choice(time);
  if (scene === 2) shopping(time);
  cleanCommute(time);
  // Draw the bin rim in front of the discarded bag.
  art('bin', 627, 283, 1.35);
  birds(time, .64 * sm(34, 38, time));
  g.restore();
  g.fillStyle = 'rgba(115,110,95,' + .20 * (1 - clean) + ')'; g.fillRect(0, 0, W, H);
}

function clampScene(scene, time) {
  const end = SC[scene + 1]?.[0] ?? FINAL_START;
  return cl((time - SC[scene][0]) / (end - SC[scene][0]), 0, 1);
}

const continent = [
  new Path2D('M-64-32l17-13 15 3 7 7 18 3 4 11-18 15-5 12 10 7 5 17-9 23-8 8-8-23-8-18 6-14-20-12-10-14Z'),
  new Path2D('M8-35l11-8 12 7 13-6 29 11 8 15-13 8-14-2-8 15-8-10-12-4-3 13-9 11-9-1-10-16 2-14 12-5Z'),
  new Path2D('M52 28l10-9 16 4 9 15-7 6-21-2Z')
];

function earth(cardTime) {
  const time = cardTime + 30;
  const y = 137 + 5 * Math.sin(time * 2.2);
  const halo = g.createRadialGradient(W / 2, y, 38, W / 2, y, 248);
  halo.addColorStop(0, '#26705b88'); halo.addColorStop(1, '#090b1300');
  dot(W / 2, y, 248, halo);
  for (const [i, x] of [280, 333, 622, 673].entries()) {
    const scale = i % 3 ? 1.42 : 1.72;
    art('tree', x, 173 - i % 2 * 17, scale, Math.sin(time * 2 + i) * .09);
    art('bush', x + 18, 202 - i % 2 * 11, .86);
  }
  g.save(); g.translate(W / 2, y);
  dot(0, 0, 81, '#d4f8de24');
  dot(0, 0, 73, '#67c8da');
  g.clip();
  const ocean = g.createLinearGradient(-55, -68, 66, 80);
  ocean.addColorStop(0, '#6fd5df'); ocean.addColorStop(1, '#217b94');
  dot(0, 0, 73, ocean);
  g.translate(7 * Math.sin(time * 1.5), 0);
  g.fillStyle = '#a8d78a';
  for (const land of continent) g.fill(land);
  g.restore();
  for (let i = 0; i < 9; i++) {
    const angle = i * TAU / 9 + .13 * Math.sin(time + i);
    const x = W / 2 + Math.cos(angle) * 152, yy = y + Math.sin(angle) * 84;
    g.save(); g.translate(x, yy); g.rotate(angle);
    g.beginPath(); g.ellipse(0, 0, 7, 3.1, 0, 0, TAU);
    g.fillStyle = i % 2 ? '#a6df95' : '#63b78a'; g.fill();
    g.restore();
  }
}

function overlay(time, scene) {
  const [start, caption, accent] = SC[scene];
  const end = SC[scene + 1]?.[0] ?? FINAL_START;
  g.save();
  g.globalAlpha = 1 - sm(FINAL_START - .3, FINAL_START, time);
  fr(27, 24, 236, 44, 10, '#182e30ef');
  dot(43, 46, 4, accent);
  label(caption, 57, 46, 19, '#fff8e9', 'left', 800);

  const intro = (1 - sm(3.5, 4.5, time)) * sm(.05, .6, time);
  if (intro > 0) {
    g.save(); g.globalAlpha *= intro;
    fr(27, 77, 339, 38, 8, '#f4eed9ed');
    label(STORY.text.intro, 42, 96, 17, '#243936', 'left', 800);
    g.restore();
  }
  const text = STORY.subtitles[scene][2];
  g.globalAlpha *= (scene === 0 ? 1 : sm(start, start + .18, time)) * (1 - sm(end - .15, end, time));
  g.font = '700 20px system-ui,sans-serif';
  const lines = wrap(text, 818);
  const width = Math.max(...lines.map(line => g.measureText(line).width)) + 46;
  const height = 13 + lines.length * 24;
  fr((W - width) / 2, 523 - height, width, height, 9, '#142326f4');
  lines.forEach((line, i) => label(line, W / 2, 528 - height + 14 + i * 24, 20, '#fff9e9', 'center'));
  g.restore();
}

function render(time) {
  g.setTransform(cv.width / W, 0, 0, cv.height / H, 0, 0);
  if (time < FINAL_START + .35) {
    const scene = SC.findLastIndex(([start]) => time >= start);
    city(Math.min(time, FINAL_START), scene);
    if (time < FINAL_START) overlay(time, scene);
  }
  if (time >= FINAL_START) endCard(time - FINAL_START + 25, earth, [STORY.text.banner], true);
}

// @include player-controls
