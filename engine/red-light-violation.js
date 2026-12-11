// @include streets
// @include vehicles
// @include typography
// @include braking
// @include awareness-card

const REPLAY_START = 22;
const RESET_TIME = 4.9;
const MAIN_GREEN = 24.16;
const BRAKE_START = 11.3;
const NEAR_MISS = 12.25;
const AMBIENCE_FADE_START = 15.4;
const SPEED = 40;
const RED = '#ff4848';
const STRIPE = '#e7e4d9';
const ROAD_EDGE = 104;
const STOP_LINE = 154;
const CROSSING = 127;
const MAIN_LANE = -70;
const RIDER_LANE = -18;
const queue = [
  ['leadCar', 222], ['whiteCar', 354], ['motorcycle', 466], ['rickshaw', 558]
];
const silhouettes = {
  leadCar: [64,104,16], whiteCar: [64,104,16], motorcycle: [21,60,9], rickshaw: [47,76,12]
};
const sprite = typeof drawEmbeddedAsset === 'function' ? drawEmbeddedAsset : () => false;
const vehicleSprite = typeof drawEmbeddedVehicle === 'function' ? drawEmbeddedVehicle : () => false;

function signalPhase(time, corrected) {
  if (!corrected) return {main:'red', cross:'green', walk:time >= 8.4};
  return {
    main: time < MAIN_GREEN ? 'red' : 'green',
    cross: time < 22.19 ? 'green' : time < 22.8 ? 'yellow' : 'red',
    walk: time >= 22.18 && time < 24.05
  };
}

function departingDistance(elapsed) {
  const time = Math.max(elapsed, 0);
  const ramp = .56;
  return 153 * (time < ramp ? time * time / (2 * ramp) : time - ramp / 2);
}

function intersectionState(time, corrected) {
  const phase = signalPhase(time, corrected);
  const replay = Math.max(0, time - REPLAY_START);
  const vehicles = queue.map(([slot, parked], i) => {
    const departure = MAIN_GREEN + i * .12;
    return {slot, x:MAIN_LANE,
      y:parked - (corrected ? departingDistance(time - departure) : 0),
      rotation:0, brake:!corrected || time < departure};
  });
  const rider = vehicles[2];
  if (!corrected) {
    rider.x += (RIDER_LANE - MAIN_LANE) * sm(5.22, 6.53, time);
    // Slip out while still clear of the white car, then travel in the free
    // strip to its right. The rider never enters the oncoming main lane.
    rider.y -= 20 * sm(5.26, 6.53, time) + 455 * sm(6.53, NEAR_MISS, time);
    rider.rotation = .42 * Math.sin(Math.PI * sm(5.22, 6.53, time));
    rider.brake = time < 5.22 || time >= BRAKE_START;
  }

  const crossStart = -112 - SPEED * (BRAKE_START + NEAR_MISS) / 2;
  const eastbound = {
    slot:'leadCar', y:-54, rotation:Math.PI / 2,
    x:corrected
      ? -brakingY(-(crossStart + SPEED * RESET_TIME), replay, .19, .8, SPEED)
      : -brakingY(-crossStart, time, BRAKE_START, NEAR_MISS),
    brake:corrected ? replay >= .19 : time >= BRAKE_START
  };
  const westbound = {
    slot:'whiteCar', y:55, rotation:-Math.PI / 2,
    x:corrected ? 425 - 110 * (RESET_TIME + replay) : 425 - 110 * time,
    brake:false
  };
  const following = {
    ...westbound, slot:'leadCar',
    x:corrected ? brakingY(657 - 80 * RESET_TIME, replay, .19, .8, 80) : 657 - 80 * time,
    brake:corrected && replay >= .19
  };
  const walk = corrected ? sm(22.18, 24.04, time) : sm(8.4, 11.8, time);
  const pedestrian = {
    x: -121 + (corrected ? 247 : 87) * walk,
    y: CROSSING,
    moving: walk > 0 && walk < 1
  };
  return {phase, vehicles, rider, eastbound, westbound, following, pedestrian};
}

function zebraCrossing(position) {
  g.fillStyle = STRIPE;
  for (let x = -99; x < 101; x += 17) g.fillRect(x, position - 10, 10, 20);
}

function intersectionRoad() {
  g.fillStyle = '#737e88';
  g.fillRect(-600, -1000, 1200, 2400);
  g.fillStyle = '#a6a8a9';
  g.fillRect(-129, -1000, 258, 2400);
  g.fillRect(-600, -129, 1200, 258);
  g.fillStyle = '#3a3e49';
  g.fillRect(-ROAD_EDGE, -1000, 2 * ROAD_EDGE, 2400);
  g.fillRect(-600, -ROAD_EDGE, 1200, 2 * ROAD_EDGE);

  g.save();
  g.strokeStyle = '#ddd9ca'; g.lineWidth = 2.5;
  for (const turn of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    g.save(); g.rotate(turn);
    g.beginPath();
    g.moveTo(-ROAD_EDGE, ROAD_EDGE); g.lineTo(-ROAD_EDGE, 1100);
    g.moveTo(ROAD_EDGE, ROAD_EDGE); g.lineTo(ROAD_EDGE, 1100);
    g.stroke();
    g.setLineDash([18, 15]); g.strokeStyle = '#e7d297';
    g.beginPath(); g.moveTo(0, STOP_LINE + 10); g.lineTo(0, 1100); g.stroke();
    g.setLineDash([]);
    g.fillStyle = STRIPE;
    g.fillRect(-ROAD_EDGE, STOP_LINE, ROAD_EDGE - 3, 5);
    zebraCrossing(CROSSING);
    g.restore();
  }
  g.restore();
}

const streetscape = [
  ['house',-200,-233,1], ['apartment',192,-248,1.15], ['shop',-210,230,1.13],
  ['house',200,226,1], ['apartment',-208,411,1.14], ['shop',205,406,1.05],
  ['treeLarge',-161,-336,1], ['treeSmall',166,-358,1], ['treeSmall',-160,279,1],
  ['treeLarge',154,314,1], ['treeSmall',-154,505,1], ['treeSmall',159,479,1],
  ['streetLight',-123,-251,.78], ['streetLight',121,-275,.78],
  ['streetLight',-122,320,.78], ['streetLight',122,367,.78]
];

function signal(slot, x, y, scale = 1, emphasis = 0) {
  if (emphasis > 0) {
    g.save(); g.globalAlpha = emphasis;
    dot(x, y - 11 * scale, 16 * scale, '#ff3b4b75');
    g.restore();
  }
  if (!sprite(g, slot, {x,y,scale})) {
    fr(x - 8 * scale, y - 17 * scale, 16 * scale, 34 * scale, 4 * scale, '#26354b');
    const index = ['red','yellow','green'].indexOf(slot);
    dot(x, y + (index - 1) * 11 * scale, 4 * scale, ['#ff525d','#ffc742','#42df8e'][index]);
  }
}

function crossingPerson(person, time) {
  const slot = person.moving ? (Math.sin(time * 22) >= 0 ? 'walkLeft' : 'walkRight') : 'walkPerson';
  if (!sprite(g, slot, {x:person.x,y:person.y,rotation:Math.PI / 2})) {
    fr(person.x - 7,person.y - 6,14,12,4,'#678ab0');
    dot(person.x + 4,person.y,5,'#cb9069');
  }
}

function intersectionVehicle(vehicle) {
  g.save();
  g.translate(vehicle.x, vehicle.y); g.rotate(vehicle.rotation);
  shadow(...silhouettes[vehicle.slot]);
  g.restore();
  if (vehicleSprite(g, vehicle.slot, vehicle)) return;
  const type = vehicle.slot === 'motorcycle' ? 'bike' : vehicle.slot === 'rickshaw' ? 'auto' : 'car';
  g.save();
  g.translate(vehicle.x, vehicle.y); g.rotate(vehicle.rotation);
  drawV({type,x:0,y:0,brk:vehicle.brake,col:
    ({leadCar:'#3a86ff',whiteCar:'#edf1f5',motorcycle:'#f19b39'})[vehicle.slot]});
  g.restore();
}

function faceBubble(id, x, y, scale = .77) {
  if (!sprite(g,id,{x,y,scale})) {
    const mood = id === 'shocked' ? 'shock' : id === 'relaxed' ? 'happy' : id;
    bubble(x,y,15,mood,-1,1);
  }
}

function illustration() {
  g.save();
  g.shadowColor = '#ff4858'; g.shadowBlur = 36;
  signal('red',W / 2,174,5,.75);
  g.restore();
}

function statusText(text, x, y, color) {
  g.save(); g.translate(x, y);
  g.font = '800 13px system-ui,sans-serif';
  const width = g.measureText(text).width + 22;
  fr(-width / 2,-12,width,24,9,'#151e2bee');
  g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text,0,0); g.restore();
}

function render(t) {
  const corrected = t >= REPLAY_START;
  const rewind = t >= 20 && !corrected;
  const frozen = t >= 15 && t < 20;
  const s = rewind ? 15 + (RESET_TIME - 15) * ez((t - 20) / 2)
    : corrected ? Math.min(t, 25) : Math.min(t, 15);
  const state = intersectionState(s, corrected);
  const {rider,eastbound,pedestrian,phase} = state;
  const focus = corrected ? 1 - sm(22,22.45,t) : sm(5.6,10.8,s);
  const push = frozen ? sm(15,19.6,t) : 0;
  const zoom = .94 + .16 * focus + .17 * push;
  const cy = 182 - 85 * focus - 43 * push;
  g.setTransform(2,0,0,2,0,0);
  g.save();
  g.translate(W / 2,H / 2); g.scale(zoom,zoom); g.translate(0,-cy);
  intersectionRoad();
  for (const [id,x,y,scale] of streetscape) sprite(g,id,{x,y,scale});
  crossingPerson(pedestrian,s);
  const traffic = [...state.vehicles,state.eastbound,state.westbound,state.following];
  for (const vehicle of traffic) intersectionVehicle(vehicle);

  const redPulse = !corrected && s >= 5 && s < 10 ? .45 + .45 * Math.sin(s * 9) ** 2 : 0;
  signal(phase.main,-145,171,1.17,redPulse);
  signal(phase.main,141,-169,1.05);
  signal(phase.cross,-157,-144,1);
  signal(phase.cross,157,143,1);
  if (!corrected && s >= BRAKE_START && s < NEAR_MISS + .4) {
    g.save();
    g.translate(eastbound.x,eastbound.y); g.rotate(Math.PI / 2);
    honkArc({type:'car',x:0,y:0},(s - BRAKE_START) * .65);
    g.restore();
  }
  if (frozen) {
    g.fillStyle = 'rgba(9,11,21,.36)';
    g.fillRect(-800,-1200,1600,2800);
    for (const subject of [rider,eastbound,pedestrian]) {
      const radius = subject === rider ? 35 : subject === pedestrian ? 20 : 55;
      g.beginPath(); g.arc(subject.x,subject.y,radius,0,TAU);
      g.strokeStyle = '#ffd576'; g.lineWidth = 2; g.stroke();
    }
    intersectionVehicle(rider); intersectionVehicle(eastbound); crossingPerson(pedestrian,s);
    signal('red',-145,171,1.17,.8);
  }
  if (corrected) {
    faceBubble('relaxed',rider.x + 40,rider.y - 21);
  } else if (s < 5) {
    faceBubble('neutral',rider.x + 40,rider.y - 19,.66);
  } else if (s < 10) {
    faceBubble('frustrated',rider.x + 39,rider.y - 18);
  } else if (s >= BRAKE_START) {
    faceBubble('shocked',rider.x + 44,rider.y - 39);
    faceBubble('worried',pedestrian.x + 36,pedestrian.y - 33,.7);
    if (!frozen) faceBubble(s < 13.3 ? 'shocked' : 'angry',eastbound.x - 13,eastbound.y - 48,.72);
  }
  g.restore();

  if (t < 25) {
    const [,label,color] = SC[Math.min(4,Math.floor(t / 5))];
    label.split('\n').forEach((line,i) => chip(line,color,18 + i * 33));
    if (!rewind) {
      const colors = {red:'#ff6470',yellow:'#ffcd53',green:'#60e59b'};
      statusText('MAIN  ' + phase.main.toUpperCase(),102,124,colors[phase.main]);
      statusText('CROSS  ' + phase.cross.toUpperCase(),270,124,colors[phase.cross]);
      statusText(phase.walk ? 'PEDESTRIAN  WALK' : 'PEDESTRIAN  WAIT',435,124,phase.walk?'#60e59b':'#f3e8dd');
    }
  }
// @include rewind-overlay
  endCard(t, illustration, [STORY.text.banner]);
  subtitle(t);
}

let AC, master, ambG, engineG, nb;
let muted = false;
const SOUND_LEVEL = .29;
// @include sound-effects
// @include narration

const cues = [
  [5.35, () => tone(92,0,1.1,'sawtooth',.065,157,380)],
  [9.58, () => tone(125,0,.7,'sine',.085,65)],
  [BRAKE_START, fx.screech],
  [11.61, fx.honk],
  [12.05, () => tone(95,0,.9,'sine',.12,46)],
  [20, fx.rewind],
  [MAIN_GREEN, fx.ding],
  [25.05, () => {
    for (const [i,note] of [130.81,196,261.63].entries()) {
      tone(note,i * .12,4.55 - i * .12,'sine',.13);
    }
  }]
];

// @include timeline-audio
// @include player-controls
