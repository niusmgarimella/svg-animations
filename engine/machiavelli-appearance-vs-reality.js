// @include streets
// @include narration
// @include typography

const paper = '#fff2dc', ink = '#151b27', gold = '#f0c47e';
const SOUND_LEVEL = .24;
let AC, master, nb, ambG, engineG, muted = false;
// @include sound-effects

function chord(notes) {
  notes.forEach((note, i) => tone(note, i * .14, 2.35, 'sine', .11));
}

const phrases = [
  [130.81, 196, 261.63], [110, 164.81, 261.63], [116.54, 174.61, 233.08],
  [130.81, 174.61, 220], [98, 146.83, 196], [130.81, 196, 329.63]
];
const cues = [
  ...Array.from({length: 25}, (_, i) => {
    const time = .15 + i * 2.4;
    const harmony = time < 16 ? i % 2 : time < 40 ? 2 + i % 2 : time < 50 ? 4 : 5;
    return [time, () => chord(phrases[harmony])];
  }),
  [1, () => noise(1.1, 'lowpass', 550, 145, .15)],
  [3.35, () => tone(830, 0, .28, 'sine', .12, 600)],
  [19, () => {
    noise(.28, 'bandpass', 1000, 370, .18);
    [155, 218, 174].forEach((note, i) => tone(note, .09 * i, .16, 'sine', .14, note * .65));
  }],
  [43.2, () => noise(1.1, 'lowpass', 840, 100, .2)]
];
const sceneAmbience = time => .72 * (1 - sm(27, 28, time));
// @include timeline-audio

const mix = (a, b, p) => a + (b - a) * p;
const art = (slot, x, y, scale = 1, rotation = 0, opacity = 1) =>
  drawEmbeddedAsset(g, slot, {x, y, scale, rotation, opacity});
const vehicle = (slot, x, y, rotation, scale, lights = {}) =>
  drawEmbeddedVehicle(g, slot, {x, y, rotation, scale, ...lights});

function wash(top, bottom) {
  const gradient = g.createLinearGradient(0, 0, 0, H);
  gradient.addColorStop(0, top);
  gradient.addColorStop(1, bottom);
  g.fillStyle = gradient;
  g.fillRect(0, 0, W, H);
}

function text(value, x, y, size, color = paper, options = {}) {
  const {width = 450, serif = false, align = 'center', weight = 750} = options;
  g.font = weight + ' ' + size + 'px ' + (serif ? 'Georgia, serif' : 'system-ui, sans-serif');
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.fillStyle = color;
  wrap(value, width).forEach((line, i) => g.fillText(line, x, y + i * size * 1.19));
}

function line(points, color, width) {
  g.beginPath();
  points.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
  g.lineWidth = width;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.strokeStyle = color;
  g.stroke();
}

function shape(points, color) {
  g.beginPath();
  points.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
  g.closePath();
  g.fillStyle = color;
  g.fill();
}

function person(slot, x, y, size, rotation = 0, stride = 0) {
  const step = Math.sin(stride * 16);
  const pose = stride ? (step < 0 ? 'Left' : 'Right') : '';
  art(slot + pose, x, y - Math.abs(step) * size * .35, size, rotation + .035 * step);
}

function bicycle(x, y, angle, size, time, occupied = true) {
  vehicle('bicycle', x, y, angle, size);
  if (!occupied) return;
  person('rider', x, y, size * .86, angle);
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  g.scale(size, size);
  for (const side of [-1, 1]) {
    const pedal = 8 + side * Math.sin(time * 16) * 5;
    line([[side * 3, 4], [side * 6, pedal]], '#30384a', 2.6);
  }
  g.restore();
}

function framedScene(x, y, w, h, radius, draw) {
  g.save();
  rr(x, y, w, h, radius);
  g.clip();
  draw();
  g.restore();
}

function street(time, crossing = false) {
  wash('#163339', '#101e26');
  framedScene(22, 178, 496, 616, 24, () => {
    fr(22, 178, 496, 616, 0, '#85918a');
    fr(22, 178, 496, 205, 0, '#a1a69a');
    art('office', 160, 256, 1.74);
    art('shop', 365, 254, 1.60);
    art('tree', 47, 306, 1.35);
    art('tree', 490, 335, 1.55);
    art('bench', 433, 755, 1.45);
    art('tree', 67, 748, 1.65);

    for (let x = 24; x < 518; x += 48) line([[x, 350], [x, 387]], '#b3b6a7', 1);
    for (let x = 24; x < 518; x += 48) line([[x, 628], [x, 737]], '#a3a99e', 1);
    line([[25, 737], [515, 737]], '#a3a99e', 1);
    fr(22, 390, 496, 230, 0, '#343e49');
    line([[22, 391], [518, 391]], '#dec6a3', 4);
    line([[22, 619], [518, 619]], '#dec6a3', 4);
    for (let x = 30; x < 518; x += 52) {
      if (x >= 240 && x < 380) continue;
      fr(x, 503, 24, 3, 1, '#acaa98');
    }
    for (let y = 407; y < 610; y += 22) fr(277, y, 74, 10, 2, '#d5d4c3');
    art('crossing', 367, 649, .76);

    if (crossing) {
      const stop = 1 - (1 - cl(time / 3.8, 0, 1)) ** 2;
      const brake = time >= 2;
      vehicle('trafficCar', mix(-72, 191, stop), 449, Math.PI / 2, .86, {brake});
      vehicle('trafficCar', mix(608, 438, stop), 561, -Math.PI / 2, .8, {brake});
    } else {
      const x = (time * 113 + 50) % 690 - 74;
      vehicle('trafficCar', x, 450, Math.PI / 2, .78);
      if (time < 8) vehicle('leadCar', mix(613, 169, sm(.3, 3.05, time)), 574, -Math.PI / 2, .95);
      else vehicle('leadCar', 169, 574, -Math.PI / 2, .95);
    }
  });
}

function bystanders(time, react) {
  const turn = sm(2, 4.55, time);
  person('observer', 105, 708, 2.03, mix(-.43, .48, turn));
  person('neighbor', 225, 735, 1.94, mix(.42, -.41, turn));
  if (react) {
    art('happy', 63, 668, .6, -.09, turn);
    art('happy', 235, 687, .56, .08, turn);
  }
}

function arrivals(time) {
  street(time);
  const exit = sm(2.65, 4.4, time);
  const entry = sm(3.35, 6.6, time);
  const bikeX = mix(581, 423, entry);
  bicycle(bikeX, 661, -Math.PI / 2, 1.72, time, time < 6.6);
  if (time >= 6.6) person('rider', mix(423, 422, sm(6.6, 7.7, time)),
    mix(661, 706, sm(6.6, 7.7, time)), 2.24, Math.PI, time < 7.7 ? time : 0);
  if (exit > 0) person('suited', 169, mix(610, 669, exit), 2.32, Math.PI, exit < 1 ? time : 0);
  bystanders(time, true);
  for (let i = 0; i < 4; i++) {
    const pulse = Math.max(0, Math.sin(time * 4.2 - i * 1.6)) * sm(2.1, 3.2, time) * (1 - sm(5, 6.3, time));
    const x = 115 + i * 35, y = 549 + 9 * Math.sin(i * 7);
    const size = pulse * 12;
    shape([[x, y - size], [x + size / 3, y - size / 3], [x + size, y], [x + size / 3, y + size / 3],
      [x, y + size], [x - size / 3, y + size / 3], [x - size, y], [x - size / 3, y - size / 3]], '#fff0b1');
  }
}

function thoughtCloud(center, tail, labels, phase, color) {
  g.save();
  g.globalAlpha = phase;
  for (let i = 0; i < 3; i++) dot(mix(center, tail, i / 2), 522 + i * 35, 11 - i * 3, color);
  fr(center - 105, 344, 210, 151, 40, color);
  labels.split(', ').forEach((label, i) => {
    g.globalAlpha = phase * sm(i * .23, i * .23 + .32, phase * 1.22);
    text(label, center, 382 + i * 37, 21, ink, {width: 188});
  });
  g.restore();
}

function perceptions(time) {
  street(time + 8);
  bicycle(423, 661, -Math.PI / 2, 1.72, time, false);
  person('suited', 169, 669, 2.32, Math.PI);
  person('rider', 422, 706, 2.24, Math.PI);
  bystanders(time + 8, false);
  thoughtCloud(143, 99, STORY.text.suitImpressions, sm(.35, 1.75, time), '#ffe1a4');
  thoughtCloud(397, 219, STORY.text.riderImpressions, sm(2.75, 4.05, time), '#dae8ed');
}

function groceries(time, gather) {
  const pieces = [[-27, 10, '#cc634d'], [25, 24, '#efb957'], [8, -26, '#84ab64'], [-36, -15, '#e59c62']];
  pieces.forEach(([dx, dy, color], i) => {
    const spread = sm(3 + i * .09, 3.55 + i * .09, time);
    const collect = sm(6.65 + i * .27, 7.15 + i * .3, time);
    if (!spread || collect === 1) return;
    const phase = spread * (1 - collect);
    const x = 314 + dx * phase, y = 641 + dy * phase - 22 * Math.sin(spread * Math.PI);
    dot(x, y, 7, color);
    line([[x, y - 7], [x + 3, y - 10]], '#466b43', 2);
  });
  if (gather < 1) art('bag', 314, 641, 1.12, (1 - sm(7, 8.35, time)) * sm(2.85, 3.2, time) * 1.2);
}

function crossing(time) {
  street(time, true);
  const walk = sm(8.05, 11.52, time);
  const oldY = mix(mix(715, 670, sm(.25, 2.85, time)), 362, walk);
  const suitExit = sm(3.8, 6.9, time);
  const watch = sm(2.4, 2.85, time) * (1 - sm(3.64, 4.05, time));
  const approach = sm(4.25, 6.55, time);
  const retrieving = sm(6.5, 6.9, time) * (1 - sm(7.7, 8.13, time));
  const bagY = mix(oldY - 24, 641, sm(2.45, 3.32, time));
  const riderX = mix(mix(455, 281, approach), 282, walk);
  const riderY = mix(mix(650, 670 - retrieving * 11, approach), 373, walk);
  const oldMoving = time > .25 && time < 2.85 || time > 8.05 && time < 11.52;

  if (time < 3) art('bag', 314, bagY, 1.12, sm(2.55, 3, time) * 1.2);
  else groceries(time, sm(7.9, 8.15, time));
  person('elder', 314, oldY, 2.55, 0, oldMoving ? time : 0);
  if (time >= 3 && time <= 6.1) art('worried', 352, oldY - 21, .64, 0,
    sm(3, 3.4, time) * (1 - sm(5.6, 6.1, time)));
  if (suitExit < 1) person('suited', mix(209, -60, suitExit), 664, 2.25,
    mix(.7, -Math.PI / 2, suitExit), suitExit > 0 ? time : 0);
  if (watch > 0) {
    dot(225, 611, 29 * watch, '#fff0ca');
    art('watch', 225, 611, 1.35 * watch, .2);
  }
  const parkX = mix(603, 455, sm(.25, 4.25, time));
  bicycle(parkX, 650, -Math.PI / 2, 1.7, time, time < 4.25);
  if (time >= 4.25) {
    const walking = time < 6.55 || (time > 8.05 && time < 11.52);
    person(retrieving > .3 ? 'riderReach' : 'rider', riderX, riderY, 2.3 - .37 * retrieving,
      mix(-Math.PI / 2, 0, walk), walking ? time : 0);
  }
  if (time >= 7.9) {
    art('bag', riderX - 16, riderY - 11, .78, .19, sm(7.9, 8.2, time));
    line([[295, oldY - 1], [303, oldY - 1]], '#c28460', 4);
  }
}

function dog(x, y, time) {
  g.save();
  g.translate(x, y);
  const wag = Math.sin(time * 19) * 10;
  line([[-23, 3], [-36, -6], [-42, -16 + wag]], '#aa724d', 7);
  fr(-28, -8, 56, 24, 11, '#ba8257');
  line([[-17, 9], [-18, 24], [16, 24], [18, 9]], '#a06b47', 7);
  dot(25, -7, 13, '#d89a66');
  fr(18, -18, 9, 17, 4, '#835839');
  dot(31, -9, 2, ink);
  fr(29, -6, 13, 8, 4, '#efd5ac');
  dot(41, -3, 2.4, ink);
  g.restore();
}

function behindAppearance(time) {
  wash('#19222f', '#131b25');
  framedScene(22, 191, 238, 602, 18, () => {
    fr(22, 191, 238, 602, 0, '#4b4057');
    fr(22, 626, 238, 168, 0, '#3a303f');
    for (let x = 29; x < 260; x += 45) line([[x, 626], [x - 22, 793]], '#554157', 2);
    fr(49, 298, 182, 339, 79, '#c89a66');
    fr(57, 306, 166, 322, 72, '#718895');
    framedScene(57, 306, 166, 322, 72, () => {
      line([[79, 477], [195, 359]], '#e8efed48', 15);
      line([[86, 514], [207, 393]], '#e8efed36', 7);
      const adjust = Math.sin(time * 4);
      person('suited', 141, 548 + 3 * adjust, 4.1, Math.PI + adjust * .11);
      line([[123, 570], [134, 553 - adjust * 7]], '#d29b75', 6);
      line([[159, 570], [148, 553 - adjust * 7]], '#d29b75', 6);
      art('happy', 144, 412, 1.02, .05, sm(.9, 1.5, time));
    });
    person('suited', 133, 701, 4.05, Math.sin(time * 4) * .11);
    art('watch', 154, 685, .47, .33);
  });

  const vignette = Math.min(2, Math.floor(time / 4));
  const local = time - vignette * 4;
  const offer = sm(.45, 2.65, local);
  framedScene(280, 191, 238, 602, 18, () => {
    fr(280, 191, 238, 602, 0, ['#54837b', '#5c816b', '#4c737b'][vignette]);
    fr(280, 624, 238, 170, 0, '#aead96');
    art('tree', 478, 343, 2.25);
    art('bench', 460, 741, 1.85);
    for (let x = 280; x < 518; x += 40) line([[x, 624], [x - 24, 794]], '#c0bc9c', 2);
    const subjects = ['neighbor', null, 'observer'];
    if (subjects[vignette]) person(subjects[vignette], 453, vignette === 0 ? mix(595, 491, offer) : 541, 3.62, -Math.PI / 2);
    else dog(448, 581, local);

    const y = vignette === 0 ? mix(603, 500, offer) : mix(636, 588, offer);
    person(offer >= .84 ? 'riderReach' : 'rider', mix(317, 395, offer), y, 3.46,
      Math.PI / 2, offer > 0 && offer < .84 ? time : 0);
    const x = mix(341, 427, offer);
    if (vignette === 0) {
      line([[414, y - 2], [438, y - 5]], '#c49572', 5 * Math.max(.1, offer));
    } else if (vignette === 1) {
      fr(x - 17, 608, 32, 13, 5, '#48718c');
      for (let i = 0; i < 4; i++) dot(x - 9 + i * 5, 608 - 2 * Math.sin(i * 2), 2.5, '#c18b52');
    } else {
      fr(x - 15, y - 35, 29, 19, 4, '#f2cb86');
      line([[x, y - 35], [x, y - 17]], '#9e5e44', 2);
    }
    g.globalAlpha = .57 * (1 - sm(0, .32, local) + sm(3.78, 4, local));
    g.fillStyle = ink;
    g.fillRect(280, 191, 238, 602);
    g.globalAlpha = 1;
  });
  line([[270, 205], [270, 777]], '#f5d1a466', 1);
}

function theaterMask(x, y, size, angle = 0, opacity = 1) {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  g.scale(size, size);
  g.globalAlpha *= opacity;
  g.beginPath();
  g.moveTo(-32, -23);
  g.quadraticCurveTo(0, -37, 32, -23);
  g.bezierCurveTo(31, 11, 21, 33, 0, 36);
  g.bezierCurveTo(-21, 33, -31, 11, -32, -23);
  g.fillStyle = '#fff0d7';
  g.fill();
  g.lineWidth = 2;
  g.strokeStyle = '#c29573';
  g.stroke();
  for (const side of [-1, 1]) {
    const eye = 12 * side;
    g.beginPath();
    g.moveTo(eye - 7, -5);
    g.quadraticCurveTo(eye, -14, eye + 7, -5);
    g.quadraticCurveTo(eye, 1, eye - 7, -5);
    g.fillStyle = '#303341';
    g.fill();
  }
  g.beginPath();
  g.moveTo(-15, 11);
  g.quadraticCurveTo(0, 21, 15, 11);
  g.quadraticCurveTo(0, 37, -15, 11);
  g.fill();
  g.restore();
}

function masks(time) {
  wash('#2d2439', '#10141e');
  framedScene(22, 184, 496, 606, 22, () => {
    const glow = g.createRadialGradient(270, 462, 14, 270, 462, 324);
    glow.addColorStop(0, '#735468');
    glow.addColorStop(1, '#1c1a2a');
    g.fillStyle = glow;
    g.fillRect(22, 184, 496, 606);
    g.save();
    const zoom = 1 + .72 * sm(.2, 4.6, time);
    g.translate(270, 466);
    g.scale(zoom, zoom);
    g.translate(-270, -466);
    const crowd = [[83, 365, .8], [198, 325, .75], [330, 335, .82], [455, 371, .81],
      [102, 537, 1.12], [430, 542, 1.13], [55, 679, 1.48], [481, 685, 1.45]];
    crowd.forEach(([x, y, scale], i) => {
      const bob = Math.sin(time * 2.2 + i * 2) * 4;
      fr(x - 45 * scale, y + 19 * scale, 90 * scale, 78 * scale, 30, i % 2 ? '#523c53' : '#3e4558');
      theaterMask(x, y + bob, scale, Math.sin(i * 7) * .13);
    });
    fr(184, 501, 172, 158, 61, '#7e536a');
    dot(270, 461, 62, '#4e354b');
    art('worried', 270, 459, 2.5);
    const lift = sm(3.2, 5.25, time);
    theaterMask(270 + 102 * lift, 459 + 93 * lift, 1.84, lift * .42, 1 - sm(5.45, 6.4, time));
    g.restore();
  });
  const fade = sm(5.6, 7.1, time);
  g.save();
  g.globalAlpha = fade;
  g.fillStyle = '#0e131e';
  g.fillRect(0, 150, W, 666);
  text(STORY.text.warning, 270, 395, 43, '#f39388');
  line([[101, 470], [439, 470]], '#dbb37e', 2);
  dot(270, 470, 5, gold);
  text(STORY.text.headline, 270, 548, 54, paper);
  g.restore();
}

function portrait(time) {
  wash('#352637', '#15232b');
  framedScene(36, 187, 468, 429, 18, () => {
    fr(36, 187, 468, 429, 0, '#be8c67');
    fr(54, 205, 432, 408, 150, '#816477');
    fr(68, 222, 404, 389, 138, '#dad1a2');
    framedScene(68, 222, 404, 389, 138, () => {
      fr(68, 222, 404, 389, 0, '#cebd99');
      dot(365, 346, 61, '#edd8a7');
      shape([[68, 446], [168, 401], [242, 446], [382, 419], [472, 455], [472, 611], [68, 611]], '#80948b');
      shape([[68, 468], [177, 455], [294, 487], [403, 450], [472, 466], [472, 611], [68, 611]], '#536f72');
      for (let i = 0; i < 5; i++) {
        const x = 115 + i * 65;
        const height = 24 + i % 3 * 12;
        fr(x, 492 - height, 19, height, 1, '#d1b187');
        shape([[x - 3, 492 - height], [x + 9, 482 - height], [x + 22, 492 - height]], '#a76c54');
      }
      g.save();
      g.translate(0, 2 * Math.sin(time * .7));
      shape([[145, 611], [157, 517], [220, 485], [326, 490], [389, 527], [407, 611]], '#292333');
      shape([[172, 611], [181, 534], [229, 503], [319, 507], [353, 553], [371, 611]], '#8d3541');
      shape([[234, 475], [301, 469], [301, 521], [271, 552], [230, 516]], '#b97464');
      shape([[225, 505], [268, 542], [308, 505], [321, 528], [270, 563], [208, 529]], '#dfc6aa');
      g.beginPath();
      g.moveTo(209, 359);
      g.bezierCurveTo(210, 304, 319, 284, 335, 369);
      g.lineTo(319, 443);
      g.bezierCurveTo(313, 504, 259, 514, 228, 484);
      g.bezierCurveTo(197, 449, 198, 399, 209, 359);
      g.fillStyle = '#d89e7b';
      g.fill();
      shape([[213, 352], [208, 403], [219, 445], [204, 439], [190, 395], [195, 350]], '#423137');
      shape([[321, 346], [342, 370], [335, 426], [315, 456], [325, 402]], '#493239');
      shape([[183, 347], [197, 312], [241, 286], [301, 293], [335, 315], [344, 356], [273, 340], [219, 349]], '#3a2b35');
      line([[194, 346], [241, 329], [284, 329], [335, 348]], '#713d49', 9);
      line([[224, 387], [237, 383], [250, 385]], '#523238', 4);
      line([[278, 381], [293, 377], [309, 381]], '#523238', 4);
      line([[271, 396], [277, 430], [264, 436]], '#a66457', 3);
      line([[249, 457], [267, 460], [288, 453]], '#7a4247', 3);
      dot(240, 397, 3.4, '#292632');
      dot(290, 391, 3.4, '#292632');
      g.restore();
    });
  });

  const quote = STORY.subtitles[5][2];
  const pause = quote.indexOf(',');
  const first = pause >= 0 ? quote.slice(0, pause + 1) : quote;
  const second = pause >= 0 ? quote.slice(pause + 1).trim() : '';
  g.save();
  g.globalAlpha = sm(.3, 1.15, time);
  text('“' + first + (second ? '' : '”'), 270, 656, 33, paper, {serif: true, width: 456});
  g.globalAlpha = sm(2.8, 3.75, time);
  if (second) text(second + '”', 270, 738, 33, paper, {serif: true, width: 456});
  g.globalAlpha = sm(4.5, 5.25, time);
  text(STORY.text.tagline, 270, 817, 18, gold, {serif: true});
  g.restore();
}

function sunset(time) {
  wash('#26324d', '#dc8368');
  dot(371, 416, 99, '#ffc281');
  shape([[0, 507], [100, 461], [235, 500], [398, 468], [540, 495], [540, H], [0, H]], '#78566b');
  shape([[0, 585], [210, 506], [392, 493], [540, 528], [540, H], [0, H]], '#3d5763');
  shape([[15, H], [100, 728], [353, 520], [377, 513], [222, 757], [177, H]], '#4d505d');
  line([[116, 822], [191, 715], [312, 567]], '#eac19c8a', 3);
  art('tree', 55, 572, 2.4);
  art('tree', 485, 577, 2.7);
  const ride = sm(0, 1.84, time);
  bicycle(mix(171, 346, ride), mix(716, 536, ride), .7, mix(2.6, .73, ride), time + FINAL_START);
  const fade = sm(.88, 1.72, time);
  g.save();
  g.globalAlpha = fade;
  g.fillStyle = '#101521';
  g.fillRect(0, 0, W, H);
  g.globalAlpha = sm(1.17, 1.93, time);
  vehicle('bicycle', 270, 333, Math.PI / 2, 3);
  fr(46, 468, 448, 122, 14, '#ffd16d');
  text(STORY.text.banner, 270, 508, 28, '#20202a', {width: 402, weight: 850});
  text(STORY.text.hashtags, 270, 643, 18, '#d6d9e0');
  g.restore();
}

const scenes = [arrivals, perceptions, crossing, behindAppearance, masks, portrait, sunset];

function overlay(time, index) {
  const [start, title, color] = SC[index];
  const next = SC[index + 1]?.[0] ?? DURATION;
  const transition = Math.max(index ? .57 * (1 - sm(start, start + .22, time)) : 0,
    index < scenes.length - 1 ? .57 * sm(next - .22, next, time) : 0);
  if (transition) {
    g.fillStyle = 'rgba(12,17,27,' + transition + ')';
    g.fillRect(0, 0, W, H);
  }
  if (index < 6) {
    text(index === 0 ? STORY.text.intro : title, 36, 104, index === 0 ? 38 : 33,
      paper, {align: 'left', serif: true});
    line([[38, 147], [105, 147]], color, 3);
  }
  if (index === 5) return; // The timed quote doubles as the caption.
  const caption = STORY.subtitles[index][2];
  g.font = '700 20px system-ui, sans-serif';
  const lines = wrap(caption, 440).length;
  const height = lines * 24 + 22;
  fr(30, 916 - height, 480, height, 14, '#10151ef2');
  text(caption, 270, 916 - height + 22, 20, paper, {width: 440, weight: 700});
}

function render(time) {
  g.setTransform(cv.width / W, 0, 0, cv.height / H, 0, 0);
  const index = SC.findLastIndex(([start]) => time >= start);
  scenes[index](time - SC[index][0]);
  overlay(time, index);
}

// @include player-controls
