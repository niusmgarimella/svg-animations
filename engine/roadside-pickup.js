// @include streets
// @include vehicles
// @include typography

const REWIND_START = 20;
const REWIND_END = 22;
const DECISION = 4.9;
const END_CARD = 25;
const LANE = 270;
const BAY = 166;
const STOP = 250;
const SPEED = 99;
const BRAKE_START = 5.15;
const BRAKE_END = 6.05;
const BAY_BRAKE_START = 5.5;
const BAY_BRAKE_END = 7;
const START_Y = STOP + SPEED * (BRAKE_START + BRAKE_END) / 2;
const BLUE = '#3a86ff';
const GREEN = '#3ddc84';
const RED = '#ff4848';
const drawStoryPng = typeof drawEmbeddedPng === 'function' ? drawEmbeddedPng : () => false;
const drawStoryVehicle = typeof drawEmbeddedVehicle === 'function' ? drawEmbeddedVehicle : () => false;
const drawStoryAsset = typeof drawEmbeddedAsset === 'function' ? drawEmbeddedAsset : () => false;

const queue = [
  ['car', '#e63946'], ['bike', '#7b2cbf'], ['auto'], ['car', '#2ec4b6'],
  ['bike', '#ff6b35'], ['car', '#f4a261'], ['auto'], ['car', '#d66dc5']
].map(([type, col], k) => ({type, col, k, x: LANE, start: START_Y + 220 + k * 245}));

// @include braking

let queueTail = {type: 'car', stop: STOP};
for (const vehicle of queue) {
  vehicle.stop = queueTail.stop + hlen(queueTail) + hlen(vehicle) + 25;
  vehicle.arrival = (vehicle.start - vehicle.stop) / SPEED;
  vehicle.brakeAt = vehicle.arrival - .55;
  vehicle.stoppedAt = vehicle.arrival + .55;
  queueTail = vehicle;
}

function traffic(good, s) {
  const brakeAt = good ? BAY_BRAKE_START : BRAKE_START;
  const stoppedAt = good ? BAY_BRAKE_END : BRAKE_END;
  const turn = good ? sm(5.16, 6.72, s) : 0;
  const lead = {
    type: 'car', col: BLUE, x: LANE + (BAY - LANE) * turn,
    y: brakingY(START_Y, s, brakeAt, stoppedAt), brk: s >= brakeAt,
    angle: good ? -.68 * Math.sin(Math.PI * turn) : 0
  };
  const followers = queue.map(vehicle => ({
    ...vehicle,
    y: good ? vehicle.start - SPEED * s
      : brakingY(vehicle.start, s, vehicle.brakeAt, vehicle.stoppedAt),
    brk: !good && s >= vehicle.brakeAt,
    blocked: !good && s >= vehicle.stoppedAt
  }));
  const ahead = [
    {type: 'auto', x: LANE, y: START_Y - 170 - SPEED * s},
    {type: 'bike', col: '#f4a261', x: LANE, y: START_Y - 345 - SPEED * s},
    {type: 'car', col: '#2ec4b6', x: LANE, y: START_Y - 530 - SPEED * s}
  ];
  return {lead, followers, ahead};
}

function pickupBay() {
  if (drawStoryPng(g, 'pickupBay', 88, 56, 130, 318)) return;
  g.save();
  // The footpath continues behind the recessed pickup bay on the driver's left.
  fr(91, 60, 53, 310, 12, '#8a8f98');
  g.fillStyle = '#424e53';
  g.beginPath();
  g.moveTo(126, 67); g.lineTo(193, 67); g.lineTo(214, 106);
  g.lineTo(214, 296); g.lineTo(193, 354); g.lineTo(126, 306);
  g.closePath(); g.fill();
  g.strokeStyle = '#b3e3cb'; g.lineWidth = 3;
  g.beginPath();
  g.moveTo(193, 67); g.lineTo(126, 67); g.lineTo(126, 306); g.lineTo(193, 354);
  g.stroke();
  g.setLineDash([9, 8]); g.strokeStyle = '#a0adac';
  g.beginPath(); g.moveTo(211, 113); g.lineTo(211, 292); g.stroke();
  g.setLineDash([]);
  fr(122, 75, 90, 32, 5, '#176147');
  g.fillStyle = '#fff'; g.font = '800 12px system-ui,sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('PICKUP ONLY', 167, 91);
  g.restore();
}

function pedestrian(good, s) {
  const walk = good ? sm(6.85, 7.57, s) : sm(6.3, 10.8, s);
  const enter = good ? sm(7.48, 7.85, s) : 0;
  const waving = s >= 4.25 && s < 5.95;
  const greeting = !good && s >= 10.8 && s < 13.7;
  const x = 109 + (good ? 20 : 118) * walk + 29 * enter;
  const y = 206 + (good ? 0 : 51) * walk + (good ? 0 : 13 * Math.sin(Math.PI * walk));
  const step = Math.sin(s * 18) * Math.sin(Math.PI * walk);
  const slot = waving || greeting ? 'friendWave'
    : Math.abs(step) > .22 ? (step > 0 ? 'friendStepLeft' : 'friendStepRight') : 'friend';
  const pose = {x, y: y + 2, rotation: waving || greeting ? .12 * Math.sin(s * 15) : 0, opacity: 1 - enter};
  if (drawStoryAsset(g, slot, pose) || (slot !== 'friend' && drawStoryAsset(g, 'friend', pose))) return;
  g.save();
  g.translate(x, y); g.globalAlpha = 1 - enter;
  g.strokeStyle = '#2f344e'; g.lineWidth = 5; g.lineCap = 'round';
  g.beginPath();
  g.moveTo(-5, 8); g.lineTo(-6, 15 + 6 * step);
  g.moveTo(5, 8); g.lineTo(6, 15 - 6 * step); g.stroke();
  fr(-9, -3, 18, 15, 6, '#e88b36');
  g.strokeStyle = '#b6724e'; g.lineWidth = 4;
  g.beginPath();
  g.moveTo(6, 2);
  g.lineTo(13, waving || greeting ? -9 + 6 * Math.sin(s * 15) : 6);
  g.stroke();
  dot(0, -6, 7, '#b6724e');
  fr(-6, -13, 11, 5, 2, '#292028');
  g.restore();
}

function leadCar(lead, good, s) {
  g.save();
  g.translate(lead.x, lead.y); g.rotate(lead.angle);
  const signaling = good && s >= 4.95 && s < 6.85;
  const sprite = drawStoryVehicle(g, 'leadCar', {
    x: 0, y: 0, brake: lead.brk, indicator: signaling ? 'left' : undefined, time: s - 4.95
  });
  if (!sprite && drawStoryPng(g, 'leadCar', -44, -64, 88, 128, 'up')) {
    if (lead.brk) {
      tl(-21, 46, 12, true);
      tl(21, 46, 12, true);
    }
  } else if (!sprite) {
    dCar(lead.col, lead.brk);
  }
  const blink = !sprite && signaling && Math.floor((s - 4.95) / .28) % 2 === 0;
  if (blink) {
    dot(-25, -45, 5, '#ffbd29');
    dot(-25, 46, 5, '#ffbd29');
  }
  if (good && s >= 7.2 && s < 7.85) {
    const door = sm(7.2, 7.43, s) * (1 - sm(7.65, 7.85, s));
    g.save();
    g.translate(-31, 7); g.rotate(door * 1.05);
    fr(-2, -22, 5, 23, 2, '#69aeff');
    g.restore();
  }
  if (s >= (good ? 5.15 : BRAKE_START)) {
    g.globalAlpha = good ? .9 : .65 + .3 * Math.sin(s * 8);
    g.strokeStyle = good ? GREEN : RED; g.lineWidth = 3.5; g.setLineDash([8, 5]);
    rr(-39, -59, 78, 118, 19); g.stroke();
  }
  g.restore();
}

function drawTrafficVehicle(vehicle, s) {
  const slot = {car: 'trafficCar', auto: 'rickshaw', bike: 'motorcycle'}[vehicle.type];
  const drawn = drawStoryVehicle(g, slot, {
    x: vehicle.x, y: vehicle.y, rotation: vehicle.down ? Math.PI : 0, brake: vehicle.brk, time: s
  });
  if (!drawn) drawV(vehicle, s);
}

function pickupArrows(s) {
  g.save();
  for (let i = 0; i < 3; i++) {
    const progress = sm(4.95, 5.3, s) * (1 - sm(6.35, 6.85, s));
    g.globalAlpha = progress * (.66 + .29 * Math.sin(s * 10 - i));
    g.translate(-23, -27);
    g.strokeStyle = GREEN; g.lineWidth = 4; g.lineCap = 'round'; g.lineJoin = 'round';
    const x = 250, y = 387;
    g.beginPath();
    g.moveTo(x + 10, y + 17); g.lineTo(x - 4, y); g.lineTo(x + 12, y + 1);
    g.moveTo(x - 4, y); g.lineTo(x - 5, y + 16); g.stroke();
  }
  g.restore();
}

function expressions(good, s, lead, followers, zoom) {
  const radius = 19 / Math.sqrt(zoom);
  if (!good && s >= 10.8) {
    bubble(lead.x + 86, lead.y - 6, radius, 'happy', -1, (s - 10.8) * 3);
    if (s >= 15) {
      g.save();
      g.translate(lead.x + 113, lead.y + 4);
      g.rotate(.28 * Math.sin(s * 10)); g.strokeStyle = '#ffd36b';
      g.lineWidth = 4; g.lineCap = 'round';
      g.beginPath();
      for (let i = 0; i < 4; i++) {
        g.moveTo(-5 + 3 * i, 1); g.lineTo(-5 + 3 * i, -7 - (i % 2) * 2);
      }
      g.stroke(); fr(-8, -1, 15, 12, 5, '#ffd36b'); g.restore();
    }
  }
  for (const vehicle of followers) {
    if (good && s >= 6.4 && vehicle.k < 2) {
      bubble(vehicle.x + 75, vehicle.y, radius, 'happy', -1, (s - 6.4) * 4);
    } else if (!good && vehicle.brk && (vehicle.k === 0 || s >= 10)) {
      const mood = s < 10 ? 'worry' : 'angry';
      const reveal = (s - Math.max(vehicle.brakeAt, vehicle.k === 0 ? 0 : 10)) * 3;
      const shown = mood === 'worry' && drawStoryAsset(g, 'alertFace', {
        x: vehicle.x + 78, y: vehicle.y, scale: radius / 19 * ez(cl(reveal, 0, 1))
      });
      if (!shown) bubble(vehicle.x + 78, vehicle.y, radius, mood, -1, reveal);
      if (s >= 15 && vehicle.k === 1 && vehicle.blocked) {
        // Animate the rider lifting their wrist toward the helmet and looking down.
        const lift = sm(15.25, 15.8, s) * (1 - sm(17.1, 17.65, s));
        if (lift > 0) {
          const x = vehicle.x + 13 * (1 - lift), y = vehicle.y + 5 - 20 * lift;
          g.strokeStyle = '#2a3a5e'; g.lineWidth = 5; g.lineCap = 'round';
          g.beginPath(); g.moveTo(vehicle.x + 9, vehicle.y + 6); g.lineTo(x, y); g.stroke();
          dot(x, y, 8, '#161a23'); dot(x, y, 5, '#e6e8ee');
          g.strokeStyle = '#292c32'; g.lineWidth = 1.2;
          g.beginPath(); g.moveTo(x, y - 3); g.lineTo(x, y); g.lineTo(x + 2, y); g.stroke();
        }
      }
    }
  }
}

function counters(s, followers) {
  if (s < 10) return;
  const blocked = followers.filter(vehicle => vehicle.blocked).length;
  chip(`VEHICLES BLOCKED: ${blocked}`, RED, 54);
  if (s >= 15) chip(`WAITING: ${fmt(s - followers[0].stoppedAt)}`, RED, 92);
}

// @include awareness-card

function pickupIllustration(t) {
  g.save();
  g.translate(W / 2, 187);
  g.rotate(-Math.PI / 2); g.scale(.58, .58);
  fr(-49, -217, 98, 434, 17, '#303644');
  g.strokeStyle = '#ff4848'; g.lineWidth = 5;
  rr(-38, -200, 76, 119, 18); g.stroke();
  if (!drawStoryVehicle(g, 'leadCar', {x: 0, y: -141, brake: true})) {
    drawV({type: 'car', col: BLUE, x: 0, y: -141, brk: true});
  }
  drawTrafficVehicle({type: 'car', col: '#e63946', x: 0, y: -23, brk: true}, t);
  drawTrafficVehicle({type: 'auto', x: 0, y: 82, brk: true}, t);
  drawTrafficVehicle({type: 'bike', col: '#7b2cbf', x: 0, y: 168, brk: true}, t);
  g.restore();
}

function render(t) {
  const rewinding = t >= REWIND_START && t < REWIND_END;
  const good = t >= REWIND_END;
  const s = rewinding
    ? REWIND_START + (DECISION - REWIND_START) * ez((t - REWIND_START) / 2)
    : good ? DECISION + Math.min(t, END_CARD) - REWIND_END : t;
  const {lead, followers, ahead} = traffic(good, s);
  const crowd = good ? 0 : sm(10, 15, s);
  const zoom = .94 - .32 * crowd;
  const follow = Math.max(247, lead.y - 35);
  const cy = follow + (680 - follow) * crowd;
  const top = cy - H / (2 * zoom) - 100;
  const bot = cy + H / (2 * zoom) + 100;
  g.setTransform(2, 0, 0, 2, 0, 0);
  g.fillStyle = '#6d7380'; g.fillRect(0, 0, W, H);
  g.save();
  g.translate(W / 2, H / 2); g.scale(zoom, zoom); g.translate(-270, -cy);
  buildings(top, bot); road(top, bot); pickupBay();
  drawStoryAsset(g, 'sceneTree', {x: 370, y: 178});
  drawStoryAsset(g, 'pickupSign', {x: 105, y: 87, scale: .78});
  if (good) pickupArrows(s);
  pedestrian(good, s);
  for (const vehicle of [...ahead, ...followers]) {
    if (vehicle.y >= top && vehicle.y <= bot) drawTrafficVehicle(vehicle, s);
  }
  leadCar(lead, good, s);
  if (!good) {
    for (const [time, index] of horns) {
      if (s >= time && s < time + .34) honkArc({...followers[index], k: 0}, (s - time) * .9);
    }
  }
  expressions(good, s, lead, followers, zoom);
  g.restore();

  if (t < END_CARD + .35) {
    if (t >= 15 && t < 20) {
      g.fillStyle = `rgba(185,18,42,${.14 * sm(15, 15.6, t)})`;
      g.fillRect(0, 0, W, H);
    }
    if (t < END_CARD) {
      const scene = SC[Math.min(Math.floor(t / 5), SC.length - 1)];
      chip(scene[1], scene[2], 16);
      if (!good && !rewinding) counters(s, followers);
    }
// @include rewind-overlay
    if (good && t < 22.25) {
      g.fillStyle = `rgba(255,255,255,${1 - sm(22, 22.25, t)})`;
      g.fillRect(0, 0, W, H);
    }
  }
  endCard(t, pickupIllustration);
  subtitle(t);
}

let AC, master, ambG, engineG, nb;
let muted = false;
const SOUND_LEVEL = .29;
// @include sound-effects
// @include narration

const horns = [[6.35, 0], [10.5, 0], [11.3, 1], [12.25, 2], [13.5, 3],
  [14.6, 0], [15.75, 2], [16.6, 1], [17.5, 3], [18.6, 2]];
const clicks = [22.05, 22.61, 23.17, 23.73];
const cues = [
  [BRAKE_START, fx.screech],
  ...horns.map(([time]) => [time, fx.honk]),
  [REWIND_START, fx.rewind],
  ...clicks.map(time => [time, () => tone(850, 0, .055, 'triangle', .11, 400)]),
  [25.05, () => {
    for (const [i, note] of [130.81, 196, 261.63].entries()) {
      tone(note, i * .12, 4.55 - i * .12, 'sine', .15);
    }
  }]
];

// @include timeline-audio
// @include player-controls
