// @include streets
// @include narration
// @include typography
// @include awareness-card

const CARD_START = 56.5;
const RED = '#ff4848', SOUND_LEVEL = .20;
let AC, master, nb, ambG, engineG, muted = false;
const cues = [];
const ok = () => AC?.state === 'running';
const sceneAmbience = () => 0;
// @include timeline-audio

const ink = '#243744', paper = '#fff7e4', mint = '#a7ebcc', gold = '#ffcd71';
const orange = '#ea9670', teal = '#6cc9ac', deep = '#173b3d', mutedInk = '#52636a';
const cheapPrice = 500, durablePrice = 1200, purchases = 4;
const raviTotal = cheapPrice * purchases;
const savings = raviTotal - durablePrice;
const reduction = Math.round(100 * savings / raviTotal);
const hoursPerDay = 4, tariff = 8;
const traditional = {name: 'Incandescent', prop: 'incandescent', price: 30, watts: 60, tone: orange};
const efficient = {name: 'LED', prop: 'led', price: 100, watts: 9, tone: teal};
const energy = (bulb, days) => bulb.watts * hoursPerDay * days / 1000;
const bill = (bulb, days) => energy(bulb, days) * tariff;
const paybackDay = Math.ceil((efficient.price - traditional.price) /
  (bill(traditional, 1) - bill(efficient, 1)));
const digits = new Intl.NumberFormat('en-IN');
const money = amount => '₹' + digits.format(Math.round(amount));
const preciseMoney = amount => '₹' + amount.toFixed(2);
const mix = (from, to, phase) => from + (to - from) * phase;

const props = new Map(Array.from(document.querySelectorAll('#savings-props symbol'), symbol =>
  [symbol.id, Array.from(symbol.querySelectorAll('path'), element => ({
    path: new Path2D(element.getAttribute('d')),
    fill: element.getAttribute('fill'),
    stroke: element.getAttribute('stroke'),
    width: Number(element.getAttribute('stroke-width'))
  }))]));

function prop(id, x, y, size, color = gold, rotation = 0) {
  g.save();
  g.translate(x, y);
  g.rotate(rotation);
  g.scale(size / 100, size / 100);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  for (const {path, fill, stroke, width} of props.get(id)) {
    if (fill !== 'none') {
      g.fillStyle = fill === 'currentColor' ? color : fill;
      g.fill(path);
    }
    if (stroke) {
      g.strokeStyle = stroke;
      g.lineWidth = width;
      g.stroke(path);
    }
  }
  g.restore();
}

const art = (slot, x, y, scale, rotation = 0) => drawEmbeddedAsset(g, slot, {x, y, scale, rotation});

function title(text, x, y, size, color = ink, align = 'left', weight = 800) {
  g.fillStyle = color;
  g.font = weight + ' ' + size + 'px system-ui,sans-serif';
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.fillText(text, x, y);
}

function center(text, x, y, size, color = ink, weight = 800) {
  title(text, x, y, size, color, 'center', weight);
}

function stroke(points, color, width) {
  g.beginPath();
  g.moveTo(...points[0]);
  for (const point of points.slice(1)) g.lineTo(...point);
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.stroke();
}

function backdrop() {
  const wash = g.createLinearGradient(0, 0, 0, H);
  wash.addColorStop(0, '#245a55');
  wash.addColorStop(1, '#173338');
  g.fillStyle = wash;
  g.fillRect(0, 0, W, H);
}

function panel(x, y, w, h, fill = paper) {
  fr(x, y + 7, w, h, 22, '#122e35');
  fr(x, y, w, h, 22, fill);
}

function pill(text, x, y, fill, color = ink, size = 18) {
  g.font = '800 ' + size + 'px system-ui,sans-serif';
  const width = g.measureText(text).width + 28;
  fr(x - width / 2, y - 17, width, 34, 17, fill);
  center(text, x, y, size, color);
}

function paragraph(text, x, y, width, size, color, lineHeight = size * 1.22, weight = 700) {
  g.font = weight + ' ' + size + 'px system-ui,sans-serif';
  wrap(text, width).forEach((line, i) => center(line, x, y + i * lineHeight, size, color, weight));
}

function ellipse(x, y, rx, ry, color) {
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, TAU);
  g.fillStyle = color;
  g.fill();
}

function coin(x, y, size, phase = 0) {
  g.save();
  g.translate(x, y);
  g.scale(.38 + .62 * Math.abs(Math.cos(phase)), 1);
  dot(0, 0, size, '#af6c35');
  dot(-1, -2, size - 2, gold);
  center('₹', -1, -1, size * 1.11, '#77431f');
  g.restore();
}

function person(slot, x, floor, size, time, walking = false, bag, mood, torn = false) {
  const step = walking ? (Math.sin(time * 18) >= 0 ? 'Left' : 'Right') : '';
  const sway = walking ? Math.sin(time * 18) : 0;
  const y = floor - size * .36 - Math.abs(sway) * 6;
  ellipse(x, floor + 4, size * .25, size * .055, '#233c4327');
  art(slot + step, x, y, size / 36, sway * .055);
  if (bag) {
    const bagX = x + size * .25, bagY = y + size * .15 + sway * 4;
    prop('backpack', bagX, bagY, size * .43, bag, sway * .12);
    if (torn) prop('tear', bagX, bagY, size * .43, bag, sway * .12);
  }
  if (mood) art(mood, x + size * .29, y - size * .28 - Math.sin(time * 5) * 3, size * .29 / 51);
}

function shopFixtures(selectedRavi = false, selectedArjun = false) {
  g.save();
  rr(26, 180, 488, 533, 22);
  g.clip();
  g.fillStyle = '#e8c9a2'; g.fillRect(26, 180, 488, 533);
  g.fillStyle = '#d8a884'; g.fillRect(26, 445, 488, 268);
  for (let x = -60; x <= 592; x += 93) stroke([[270 + (x - 270) * .59, 445], [x, 713]], '#c29478', 2);
  for (const y of [478, 543, 627, 710]) stroke([[26, y], [514, y]], '#c29478', 2);
  fr(44, 204, 277, 219, 13, '#a46c58');
  fr(55, 215, 255, 189, 8, '#694f50');
  for (const y of [268, 362]) {
    fr(54, y + 30, 258, 10, 4, '#d29f73');
    [orange, '#9d92c7', teal, '#e8b96d'].forEach((color, i) => {
      const selected = y === 268 && ((i === 0 && selectedRavi) || (i === 2 && selectedArjun));
      if (!selected) prop('backpack', 84 + i * 66, y - 4, 61, color);
    });
  }
  for (const [x, price] of [[84, cheapPrice], [216, durablePrice]]) {
    fr(x - 26, 296, 52, 20, 4, '#fff4ce');
    center(money(price), x, 306, 12);
  }
  fr(347, 215, 139, 136, 10, '#fff2d5');
  fr(355, 223, 123, 120, 6, '#a9dbe0');
  stroke([[416, 223], [416, 343]], '#fff2d5', 5);
  stroke([[355, 277], [478, 277]], '#fff2d5', 5);
  g.restore();
}

function counter(time, x, y, sale, buyers) {
  person('cashier', x + 43, y + 17, 131, time);
  fr(x - 74, y - 4, 151, 80, 8, '#a96551');
  fr(x - 81, y - 16, 165, 22, 8, '#e6af7a');
  fr(x + 32, y - 37, 31, 27, 4, ink);
  fr(x + 36, y - 33, 23, 13, 2, '#a7ebcc');
  center('CHECKOUT', x, y + 43, 16, paper);
  buyers();
  const {start, color, price, hand, stocked} = sale;
  const transfer = cl((time - start) / .85, 0, 1);
  if (time >= start || stocked) {
    const receipt = sm(.5, 1, transfer);
    const handoff = stocked ? 1 - receipt : sm(0, .5, transfer) - receipt;
    if (transfer < 1)
      prop('backpack', mix(hand[0], x - 49, handoff), mix(hand[1], y - 38, handoff), 59, color);
    if (time >= start && transfer < 1)
      coin(mix(hand[0], x + 28, transfer), mix(hand[1], y - 23, transfer) -
        Math.sin(transfer * Math.PI) * 53, 13, transfer * 4);
    if (transfer >= .64) pill(money(price) + ' paid', x, y - 79, mint, ink, 16);
  }
}

function shopping(u) {
  shopFixtures(u >= 1.55, u >= 1.85);
  const entrance = sm(0, 1.7, u);
  const xRavi = mix(-49, 110, entrance), xArjun = mix(-130, 205, sm(.35, 2, u));
  const moveRavi = sm(2.4, 3.6, u), moveArjun = sm(4.5, 5.29, u);
  const selectRavi = sm(1.55, 2.25, u), selectArjun = sm(1.85, 2.5, u);
  const raviX = mix(mix(xRavi, 269, moveRavi), 155, sm(4.55, 5.35, u));
  const raviFloor = 647 + 55 * (1 - sm(1.55, 2.5, u) + sm(4.5, 4.77, u));
  const arjunX = mix(xArjun, 304, moveArjun);
  const sale = u < 5.3 ? {start: 3.65, hand: [302, 619], price: cheapPrice, color: orange}
    : {start: 5.3, hand: [337, 583], price: durablePrice, color: teal};
  g.save();
  rr(26, 180, 488, 533, 22);
  g.clip();
  counter(u, 412, 556, sale, () => {
    person('ravi', raviX, raviFloor, 132, u, u < 3.6 || (u > 4.5 && u < 5.35),
      u >= 4.5 ? orange : undefined, u > 6.15 ? 'happy' : undefined);
    person('arjun', arjunX, 611, 133, u, (u > .35 && u < 2) || (u > 4.5 && u < 5.29),
      u >= 6.15 ? teal : undefined, u > 6.15 ? 'happy' : undefined);
    if (u >= 1.55 && u < 3.65)
      prop('backpack', mix(84, raviX + 33, selectRavi), mix(264, raviFloor - 28, selectRavi), 58, orange);
    if (u >= 1.85 && u < 5.3)
      prop('backpack', mix(216, arjunX + 33, selectArjun), mix(264, 583, selectArjun), 58, teal);
  });
  g.restore();
  panel(26, 732, 232, 96);
  panel(282, 732, 232, 96);
  dot(48, 758, 6, orange);
  dot(304, 758, 6, teal);
  title('Ravi · Budget', 63, 758, 18);
  title('Arjun · Durable', 319, 758, 18);
  title(money(cheapPrice), 44, 794, 31);
  title(money(durablePrice), 300, 794, 31);
  if (u > 6.15) pill('I saved ' + money(durablePrice - cheapPrice) + '!', 155, 591, '#fff4ca', ink, 17);
}

function calendar(month, progress, x, y) {
  fr(x - 91, y - 60, 182, 126, 14, '#173b3d');
  fr(x - 91, y - 65, 182, 126, 14, paper);
  fr(x - 91, y - 65, 182, 37, 12, orange);
  for (const offset of [-54, 54]) fr(x + offset - 4, y - 72, 8, 18, 4, ink);
  center('AFTER PURCHASE', x, y - 46, 13);
  center(month === 0 ? 'Day 1' : month + ' months', x, y + 6, 26);
  fr(x - 62, y + 32, 124, 7, 3.5, '#e8d8be');
  fr(x - 62, y + 32, 124 * progress, 7, 3.5, teal);
}

function threeMonths(u) {
  if (u < 1.3) {
    panel(26, 216, 488, 536, '#e0b780');
    const turn = sm(.15, 1.08, u);
    g.save();
    g.translate(270, 467);
    g.scale(1.63, 1.63 - .21 * Math.sin(turn * Math.PI));
    calendar(Math.min(3, Math.floor(turn * 4)), turn, 0, 0);
    g.restore();
    return;
  }
  const phase = u - 1.3;
  if (u >= 5.25) {
    shopFixtures();
    const sale = {start: 6.2, hand: [306, 607], price: cheapPrice, color: orange, stocked: true};
    counter(u, 409, 543, sale, () =>
      person('ravi', mix(123, 269, sm(5.3, 6.13, u)), 638, 147, u, u < 6.13,
        u >= 7.05 ? orange : undefined, 'sad'));
    panel(26, 734, 488, 94);
    center('Replacement backpack', 270, 758, 19);
    center('Another ' + money(cheapPrice), 270, 797, 33);
    return;
  }
  panel(26, 194, 488, 548, '#d6ecd6');
  g.save();
  rr(26, 194, 488, 548, 22);
  g.clip();
  fr(26, 507, 488, 235, 0, '#eacc9f');
  for (const y of [533, 614, 697]) stroke([[26, y], [514, y]], '#d5b589', 2);
  art('tree', 117, 370, 4.2);
  art('tree', 495, 350, 4.9, .14);
  art('bench', 344, 443, 3.2);
  const xRavi = mix(73, 224, sm(0, 1.28, phase));
  const xArjun = mix(229, 427, sm(0, 3.2, phase));
  const torn = phase >= 1.38;
  person('ravi', xRavi, 615, 150, phase, phase < 1.32, orange, torn ? 'sad' : undefined, torn);
  person('arjun', xArjun, 606, 150, phase, phase < 3.2, teal);
  if (torn) {
    for (const [i, id] of ['book', 'pencil', 'book'].entries()) {
      const fall = cl((phase - 1.38 - i * .07) / .61, 0, 1);
      if (fall <= 0) continue;
      prop(id, xRavi + 54 + (13 + i * 25) * fall,
        mix(581, 641 + i * 15, fall * fall), id === 'book' ? 37 : 45,
        i === 2 ? '#8a80bd' : '#6899bd', fall * (.34 - .75 * i));
    }
    if (phase < 2.05) pill('RIP!', xRavi + 57, 501, '#f7c28c', ink, 19);
  }
  g.restore();
  panel(26, 760, 488, 68);
  center(torn ? 'Ravi’s bag tears. Arjun’s bag is intact.' : 'Same bags, three months on', 270, 795, 19);
}

function comparisonBar(name, total, progress, y, tone) {
  title(name, 52, y, 21);
  title(money(total * progress), 488, y, 26, ink, 'right');
  fr(52, y + 22, 436, 20, 10, '#e9dfcc');
  const width = 436 * total / raviTotal * progress;
  if (width > 1) fr(52, y + 22, width, 20, Math.min(10, width / 2), tone);
}

function oneYear(u) {
  panel(26, 170, 488, 416);
  const page = Math.min(4, Math.floor(u / 1.12));
  const months = [0, 3, 6, 9, 12][page];
  const flip = page < 4 ? Math.sin((u % 1.12) / 1.12 * Math.PI) : 0;
  g.save();
  g.translate(270, 245);
  g.scale(1, 1 - flip * .12);
  calendar(months, months / 12, 0, 0);
  g.restore();

  person('ravi', 130, 436, 123, u, false, undefined, page >= 2 ? 'sad' : undefined);
  person('arjun', 402, 436, 123, u, false, undefined, 'happy');
  center('Ravi', 130, 455, 18);
  center('Arjun', 402, 455, 18);
  const paidCount = Math.min(purchases, page + 1);
  for (let i = 0; i < paidCount; i++) {
    const phase = sm(i * 1.12, i * 1.12 + .43, u);
    const x = 56 + i * 61;
    prop('backpack', x, 506 - 21 * (1 - phase), 53 * (.65 + .35 * phase), orange);
    if (i < paidCount - 1) prop('tear', x, 506, 53);
    center(money(cheapPrice), x, 547, 15);
    if (i > 0 && phase < 1)
      coin(x, 483 - Math.sin(phase * Math.PI) * 27, 13, phase * 4);
  }
  prop('backpack', 402, 506, 59, teal);
  center(money(durablePrice), 402, 547, 16);
  panel(26, 606, 488, 218);
  const added = sm(page * 1.12, page * 1.12 + .43, u);
  const counted = page === 4 ? purchases : paidCount - 1 + added;
  comparisonBar('Ravi’s total', raviTotal, counted / purchases, 636, orange);
  comparisonBar('Arjun’s total', durablePrice, sm(0, 1, u), 711, teal);
  if (u >= 4.48) pill(money(savings) + ' saved · ' + reduction + '% less', 270, 798, mint, ink, 21);
}

function room(bulb, owner, x, days) {
  const mid = x + 116;
  panel(x, 186, 232, 506);
  g.save();
  rr(x, 186, 232, 506, 22);
  g.clip();
  fr(x, 186, 232, 240, 0, '#d7d7b8');
  fr(x + 15, 231, 64, 83, 5, '#edf9e5');
  fr(x + 22, 238, 50, 69, 3, '#9ec4c3');
  stroke([[x + 47, 238], [x + 47, 306]], '#edf9e5', 4);
  stroke([[x + 23, 270], [x + 71, 270]], '#edf9e5', 4);
  fr(x + 149, 318, 63, 56, 5, '#9d715c');
  fr(x + 145, 312, 71, 11, 4, '#bc9572');
  prop('book', x + 187, 303, 34, '#7faeaf', .08);
  const glow = g.createRadialGradient(mid, 304, 4, mid, 304, 104);
  glow.addColorStop(0, '#fff5b9d9');
  glow.addColorStop(1, '#fff5b900');
  dot(mid, 304, 104, glow);
  stroke([[mid, 186], [mid, 248]], ink, 4);
  fr(mid - 11, 242, 22, 18, 4, ink);
  g.save();
  g.translate(mid, 288);
  g.rotate(Math.PI);
  prop(bulb.prop, 0, 0, 82);
  g.restore();
  // Both globes cast the same illustrative halo.
  for (const [dx, dy] of [[-48, 23], [0, 49], [48, 23]]) {
    stroke([[mid + dx * .84, 294 + dy * .84], [mid + dx, 294 + dy]], '#fff9d5', 4);
  }
  g.restore();
  pill(owner + '’s room', mid, 211, '#23494a', paper, 15);
  pill(bulb.name, mid, 391, bulb.tone, ink, 19);
  center(money(bulb.price) + ' upfront  ·  ' + bulb.watts + ' W', mid, 454, 19);
  fr(x + 17, 482, 198, 72, 12, '#233d44');
  const angle = -Math.PI / 2 + energy(bulb, days) * 2 * Math.PI;
  dot(x + 45, 518, 16, '#365d62');
  stroke([[x + 45, 518], [x + 45 + 12 * Math.cos(angle), 518 + 12 * Math.sin(angle)]], gold, 3);
  title('ENERGY METER', x + 72, 506, 12, mint);
  title(energy(bulb, days).toFixed(2) + ' kWh', x + 72, 531, 20, paper);
  const bills = Math.floor(days / 30);
  for (let i = 0; i < bills; i++)
    fr(x + 20 + i * 4, 570 + i * 5, 177, 58, 7, '#d6bd98');
  fr(x + 19 + bills * 4, 567 + bills * 5, 180, 60, 9, '#f4e1bc');
  center('Electricity ' + preciseMoney(bill(bulb, days)), mid, 597 + bills * 5, 15);
  center('Total ' + preciseMoney(bulb.price + bill(bulb, days)), mid, 663, 22);
}

function lighting(u) {
  const days = Math.round(60 * cl((u - 1.55) / 7.3, 0, 1));
  room(traditional, 'Ravi', 26, days);
  room(efficient, 'Arjun', 282, days);
  pill('About the same brightness', 270, 347, '#fff1bb', ink, 17);
  panel(26, 710, 488, 119);
  center('Day ' + days + ' · ' + hoursPerDay + ' hours/day · ' + money(tariff) + '/kWh', 270, 735, 19);
  fr(48, 755, 444, 10, 5, '#ded6c4');
  fr(48, 755, 444 * days / 60, 10, Math.min(5, 222 * days / 60), teal);
  dot(48 + 444 * paybackDay / 60, 760, 8, days >= paybackDay ? '#308a70' : '#ae8151');
  const message = days >= paybackDay ? 'LED pays back the ' + money(efficient.price - traditional.price) + ' extra in about ' + paybackDay + ' days'
    : 'The LED costs ' + money(efficient.price - traditional.price) + ' more upfront';
  center(message, 270, 799, 19);
}

function pigSavings(x, y, size, u) {
  ellipse(x, y + size * .41, size * .46, size * .067, '#152c3742');
  prop('piggy-bank', x, y, size);
  for (let i = 0; i < 5; i++) {
    const phase = (u - i * .49) / .63;
    if (phase >= 0 && phase < 1) {
      const pos = sm(0, 1, phase);
      coin(x + mix(-size * .61, -size * .08, pos), y - size * (.14 + .67 * (1 - pos)) -
        Math.sin(pos * Math.PI) * size * .1, size * .085, phase * 8);
    }
  }
}

function realization(u) {
  panel(26, 171, 488, 184);
  comparisonBar('Ravi’s backpacks', raviTotal, sm(0, 1.1, u), 201, orange);
  comparisonBar('Arjun’s backpack', durablePrice, sm(.13, 1.2, u), 282, teal);
  panel(26, 373, 488, 270, '#dcebd6');
  fr(39, 570, 462, 45, 12, '#b38973');
  const review = sm(.2, 1.1, u);
  person('ravi', 141, 577, 174, u, false, undefined, u > 1.15 ? 'shocked' : undefined);
  person('arjun', 345, 575, 174, u, false, undefined, 'happy');
  art('phone', 178, mix(525, 509, review), 1.07, -.23);
  pigSavings(428, 543, 104, u - 2);
  if (u > 2) pill(money(savings) + ' saved', 425, 614, '#fff4cc', ink, 17);
  panel(26, 661, 488, 166);
  title('Ravi’s next shopping checklist', 48, 690, 22);
  ['Durability', 'Quality', 'Running costs'].forEach((text, i) => {
    const phase = sm(4.55 + i * .66, 4.98 + i * .66, u);
    g.save();
    g.globalAlpha *= phase;
    dot(58, 729 + i * 34, 11, mint);
    stroke([[53, 729 + i * 34], [57, 733 + i * 34], [64, 725 + i * 34]], '#276c56', 2.3);
    title(text, 79, 729 + i * 34, 19);
    g.restore();
  });
}

function savingsChart(x, baseline, size, u) {
  const values = [.27, .44, .62, .82, 1];
  const width = size * .85;
  stroke([[x, baseline + 3], [x + width, baseline + 3]], '#79a99f', 2.5);
  values.forEach((value, i) => {
    const h = size * .62 * value * sm(i * .18, i * .18 + .9, u);
    if (h > 1) fr(x + i * width / 5 + 2, baseline - h, width / 7, h, Math.min(5, h / 2), i === 4 ? gold : teal);
  });
}

function finalIllustration(u, card = false) {
  const y = card ? 217 : 299;
  const size = card ? 108 : 162;
  pigSavings(card ? 219 : 203, y, size, u % 2.8);
  savingsChart(card ? 277 : 304, y + size * .40, size, u + (card ? .65 : 0));
  for (let i = 0; i < 3; i++) {
    const phase = u * 1.8 + i * 2;
    coin((card ? 142 : 83) + i * (card ? 31 : 43), y - size * (.44 + .1 * Math.sin(phase)), size * .087, phase);
  }
}

function takeaway(u) {
  g.fillStyle = '#090b13';
  g.fillRect(0, 0, W, H);
  finalIllustration(u);
  center('Spend wisely', 270, 144, 39, '#ffffff');
  for (const [i, text] of STORY.takeaways.entries()) {
    const alpha = sm(i * .87, i * .87 + .36, u);
    if (alpha <= 0) continue;
    const y = 450 + i * 75 + 8 * (1 - alpha);
    g.save();
    g.globalAlpha = alpha;
    fr(38, y, 464, 62, 12, i === 4 ? '#fce49f' : '#1f3c42');
    dot(60, y + 31, 5, i === 4 ? ink : mint);
    g.font = '800 20px system-ui,sans-serif';
    const lines = wrap(text, 400);
    lines.forEach((line, j) =>
      title(line, 76, y + 31 + (j - (lines.length - 1) / 2) * 22, 20, i === 4 ? ink : paper));
    g.restore();
  }
}

function overlay(time, scene) {
  const [start, heading, color] = SC[scene];
  const local = time - start;
  const end = SC[scene + 1]?.[0] ?? FINAL_START;
  fr(26, 52, 488, 96, 19, '#102d31');
  dot(46, scene === 0 ? 78 : 100, 5, color);
  title(scene === 0 ? STORY.text.intro : heading, 61, scene === 0 ? 79 : 101, 25, paper);
  if (scene === 0) title(heading, 46, 119, 17, '#b7d4c8', 'left', 650);

  fr(26, 852, 488, 72, 17, '#102d31');
  paragraph(STORY.subtitles[scene][2], 270, 876, 444, 22, paper, 25, 800);
  if (scene === 0 || scene === 2 || scene === 3)
    center('Illustrative example', 270, 943, 13, '#c4dcd2', 650);

  const shade = Math.max(scene === 0 ? 0 : .72 * (1 - sm(0, .24, local)),
    .72 * sm(end - .22, end, time));
  if (shade > 0) {
    g.fillStyle = 'rgba(11, 35, 37,' + shade + ')';
    g.fillRect(0, 0, W, H);
  }
}

const scenes = [shopping, threeMonths, oneYear, lighting, realization];

function render(time) {
  g.setTransform(cv.width / W, 0, 0, cv.height / H, 0, 0);
  if (time < FINAL_START) {
    const index = SC.findLastIndex(([start]) => time >= start);
    backdrop();
    scenes[index](time - SC[index][0]);
    overlay(time, index);
    return;
  }
  if (time < CARD_START + .35) takeaway(time - FINAL_START);
  if (time >= CARD_START)
    endCard(time - CARD_START + 25, cardTime => finalIllustration(cardTime - 25, true), [STORY.text.banner]);
}

// @include player-controls
