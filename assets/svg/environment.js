export function farmLandscape({kind, color, trim}, {path, line, ellipse}) {
  if (kind === 'ridge') {
    return '<g transform="translate(0 108) scale(1 .55)">' +
      path('M 0 166 L 78 115 L 168 153 L 283 59 L 374 124 L 459 20 L 552 128 L 615 91 L 720 164 V 240 H 0 Z', color, 'none') +
      path('M 421 65 L 459 20 L 501 68 L 468 59 L 456 75 L 446 61 Z M 259 79 L 283 59 L 310 78 L 292 75 L 279 87 Z', '#DEE3DB', 'none') +
      path('M 0 180 Q 165 141 328 182 T 720 158 V 240 H 0 Z', trim, 'none') + '</g>';
  }
  if (kind === 'plot') {
    return path('M 111 47 Q 360 35 609 47 L 706 226 Q 360 247 14 226 Z', color, trim, 3) +
      line('M 90 89 Q 360 81 630 89 M 64 134 Q 360 128 656 134 M 38 182 Q 360 175 682 182', trim, 4) +
      line('M 115 66 Q 360 57 605 66 M 83 111 Q 360 101 637 111 M 57 156 Q 360 147 663 156 M 29 203 Q 360 195 691 203', '#FFFFFF30', 2);
  }
  if (kind === 'cracks') {
    return line('M 162 79 l 18 16 -9 17 22 18 m -13 -35 23 -11 m -32 28 -24 6 M 398 58 l -21 17 15 19 -12 16 m -3 -35 -26 -8 M 520 119 l 29 11 -8 28 34 12 m -26 -40 21 -17 M 301 158 l 16 11 -8 18 23 15 m -23 -15 -26 6 M 111 184 l 22 -14 22 10 16 -10', trim, 4);
  }
  return ellipse(120, 120, 113, 113, color, trim, 1.5);
}

export function building(p,{rect,ellipse,path,line,ink,glass}) {
  const {kind,color,trim,buildingWidth:w,buildingHeight:h}=p, x=(120-w)/2,y=(120-h)/2;
  const wall=rect(x,y+3,w,h,9,ink)+rect(x+2,y,w-4,h-4,8,trim)+rect(x+7,y+5,w-14,h-14,5,color);
  const skylight=(a,b)=>rect(a,b,14,9,2,glass)+line(`M ${a+3} ${b+3} h 8`,'#99c5d9',1.5);
  let details;
  switch(kind){
    case 'house-front':
      return rect(23,48,74,52,3,color,ink,2) +
        rect(75,25,12,30,1,trim,ink,2) +
        path('M 11 53 L 60 17 L 109 53 L 102 60 L 60 29 L 18 60 Z',trim,ink,2) +
        rect(51,66,20,34,2,trim,ink,2) +
        rect(30,64,14,15,2,'#f5d28f',ink,2) + rect(78,64,12,15,2,'#f5d28f',ink,2) +
        line('M 15 101 H 105',ink,2);
    case 'house':
      details=path(`M ${x+8} ${y+17} L 60 ${y+7} L ${120-x-8} ${y+17} V ${y+h-16} H ${x+8} Z`,color,trim,3)+
        Array.from({length:4},(_,i)=>line(`M ${x+12} ${y+22+i*10} H ${120-x-12}`,trim,1.3)).join('')+
        line(`M 60 ${y+11} V ${y+h-18}`,ink,2)+rect(62,y+15,9,12,2,trim);
      break;
    case 'apartment':
      details=rect(x+13,y+12,w-26,h-32,4,trim)+rect(x+18,y+17,w-36,h-42,4,color)+
        ellipse(x+27,y+28,10,10,glass)+ellipse(x+25,y+26,5,5,'#9dc4da')+
        skylight(61,y+19)+skylight(61,y+34)+rect(x+13,y+h-22,w-26,9,3,'#669f69');
      break;
    case 'office-building':
      details=rect(x+12,y+12,w-24,h-31,5,glass)+
        Array.from({length:3},(_,i)=>line(`M ${x+17} ${y+19+i*12} H ${120-x-17}`,'#92bdcf',2)).join('')+
        line(`M 60 ${y+15} V ${y+h-22}`,'#92bdcf',2)+rect(x+18,y+h-24,18,12,3,'#dce8eb');
      break;
    case 'hospital':
      details=rect(39,37,42,42,8,'#f3f7fb')+
        path('M 55 43 H 65 V 53 H 75 V 63 H 65 V 73 H 55 V 63 H 45 V 53 H 55 Z','#df5260','none')+
        skylight(x+12,y+11)+skylight(120-x-26,y+11);
      break;
    case 'school':
      details=rect(x+11,y+11,w-22,h-32,5,trim)+rect(38,40,44,33,5,'#f8e6a9')+
        line('M 60 44 V 70 M 46 49 H 55 M 65 49 H 74 M 46 55 H 55 M 65 55 H 74',glass,2)+
        rect(x+14,y+h-22,w-28,9,3,'#318267');
      break;
    case 'petrol-station':
      details=rect(x+9,y+14,w-18,h-36,4,'#e9eff0')+
        rect(42,37,25,39,5,trim)+rect(46,41,17,11,2,glass)+
        line('M 66 48 Q 83 48 77 64 H 72',ink,3)+rect(x+8,y+15,w-16,6,2,'#f6c34c');
      break;
    default:
      details=skylight(x+13,y+15)+skylight(120-x-27,y+15)+
        Array.from({length:6},(_,i)=>rect(x+8+i*(w-16)/6,y+h-23,(w-16)/6+0.2,17,2,i%2?trim:'#fff1d3')).join('');
      if(kind==='restaurant') details+=ellipse(60,55,14,14,'#f6e4b8',trim,2)+
        line('M 46 42 V 68 M 74 42 V 68 M 70 46 H 77',ink,2);
  }
  return wall+details;
}

export function greenery(p,{ellipse,path,ink}) {
  const {kind,color,trim,size}=p;
  const art=kind==='bush'
    ? ellipse(59,65,42,26,trim)+ellipse(40,58,23,19,color)+ellipse(71,54,25,23,color)+
      ellipse(84,69,16,13,color)
    : ellipse(60,61,43,43,trim,ink,2)+ellipse(45,44,25,24,color)+
      ellipse(75,46,25,22,color)+ellipse(48,75,20,18,color)+ellipse(76,69,22,23,color)+
      path('M 58 78 Q 56 62 66 53 M 58 72 L 46 62', 'none',trim,2.5);
  return `<g transform="translate(60 60) scale(${size}) translate(-60 -60)">${art}
    ${ellipse(48,43,11,7,'#ffffff20')}${ellipse(75,60,8,6,'#ffffff18')}</g>`;
}

export function streetFurniture(p,{rect,ellipse,path,line,ink,glass}) {
  const {kind,color,trim}=p;
  switch(kind){
    case 'bus-stop': return rect(18,33,84,52,8,ink)+rect(21,28,78,49,7,color)+
      rect(25,31,70,8,3,'#ffffff60')+rect(31,53,58,12,3,trim)+
      rect(22,77,7,13,2,ink)+rect(91,77,7,13,2,ink)+line('M 40 59 H 80',ink,2);
    case 'street-light': return ellipse(60,96,14,10,trim,ink,2)+line('M 60 94 V 33 Q 60 22 76 22 H 91',ink,6)+
      rect(79,14,24,17,6,color,ink,2)+rect(84,18,14,8,3,'#fff3c2');
    case 'bench': return rect(18,44,84,33,6,trim,ink,2)+rect(23,47,74,20,3,color)+
      line('M 26 53 H 94 M 26 61 H 94',trim,2)+rect(22,39,7,42,2,ink)+rect(91,39,7,42,2,ink);
    default: return rect(40,36,40,51,10,color,ink,2)+ellipse(60,38,22,16,trim,ink,2)+
      ellipse(60,38,13,7,glass)+path('M 51 61 H 69 L 65 72 H 55 Z','#dce9ce','none');
  }
}

export function woodenShipFrame({color, trim}, {path, line, ellipse}) {
  return path('M 24 39 Q 66 57 132 51 L 665 51 Q 756 47 805 5 L 771 113 Q 721 189 631 209 Q 468 236 232 217 Q 139 205 83 147 Z',
    color, '#302b29', 9) +
    path('M 69 62 L 741 58 Q 724 92 696 119 L 633 188 Q 451 217 226 194 Q 148 173 108 128 Z', '#423228', 'none') +
    line('M 43 43 Q 83 57 137 54 L 674 54 Q 747 49 798 12', trim, 10) +
    line('M 105 147 Q 161 198 244 212 Q 471 234 636 202 Q 716 182 756 122', trim, 5) +
    ellipse(734, 77, 6, 6, '#e9ae65') + ellipse(92, 78, 6, 6, '#e9ae65');
}

export function shipMast({color, trim}, {line, path, rect}) {
  return line('M 28 286 L 28 24 M 27 56 L 56 73 M 26 226 L 4 284', '#4b3931', 7) +
    line('M 25 285 V 26', color, 4) +
    rect(18, 61, 20, 8, 2, trim) + rect(17, 272, 23, 12, 2, trim) +
    path('M 28 28 V 9 Q 43 19 55 10 L 48 27 Q 38 30 28 24 Z', trim, '#3d3830', 2);
}

export function shipSail({color, trim}, {path, line}) {
  return path('M 16 20 Q 93 59 175 49 Q 180 117 226 209 Q 138 183 12 222 Q 42 125 16 20 Z',
    trim, '#786857', 5) +
    path('M 26 36 Q 99 73 165 61 Q 172 125 203 193 Q 126 179 27 207 Q 47 124 26 36 Z',
      color, 'none') +
    line('M 48 47 Q 72 115 57 194 M 105 60 Q 118 124 120 183 M 154 58 Q 156 114 180 189', trim, 3) +
    line('M 11 225 L 224 213 M 12 20 L 177 50', '#795f48', 4);
}

export function woodenDock({color, trim}, {path, rect, line, ellipse}) {
  const boards = Array.from({length: 10}, (_, index) => {
    const x = index * 124 + 30;
    return line(`M ${x} 47 L ${x - 28} 302`, trim, 3) +
      line(`M ${x + 15} 150 l -12 86`, '#e4ad77', 2);
  }).join('');
  return path('M 28 52 L 1234 39 L 1248 301 L 10 309 Z', color, '#3d3c35', 6) +
    boards + path('M 10 307 L 1248 300 L 1244 336 L 14 337 Z', trim, '#4b4337', 4) +
    rect(105, 326, 24, 30, 4, '#674c39') + rect(1122, 325, 24, 30, 4, '#674c39') +
    line('M 33 56 L 1233 43', '#e4ad77', 5) +
    ellipse(53, 80, 8, 8, '#826044') + ellipse(1192, 79, 8, 8, '#826044');
}

export function oceanSurface({color, trim}, {path, line}) {
  const ripples = Array.from({length: 21}, (_, index) => {
    const x = (index * 131 + 43) % 1160, y = 38 + index * 32;
    return line(`M ${x} ${y} q 30 -8 58 0 t 58 0`, index % 3 === 0 ? '#def5e8' : trim, index % 3 === 0 ? 4 : 3);
  }).join('');
  return path('M 0 40 Q 310 5 620 34 T 1240 31 V 720 H 0 Z', color, 'none') + ripples;
}

export function displayPanel({color, trim, panelWidth: w, panelHeight: h, panelRows, panelStyle}, {rect, ellipse, line}) {
  const x = (1000 - w) / 2, y = (1320 - h) / 2;
  const body = rect(x, y, w, h, panelStyle === 'thought' ? 35 : 29, color, trim, 4);
  if (panelStyle === 'thought') {
    return body + ellipse(494, y + h + 16, 11, 9, color, trim, 3) +
      ellipse(508, y + h + 38, 5, 5, color, trim, 2.5);
  }
  const shelves = Array.from({length: panelRows - 1}, (_, index) => {
    const top = Math.round(y + h * (index + 1) / panelRows);
    return line(`M ${x + 25} ${top} H ${x + w - 25}`, trim, 2);
  });
  return body + shelves.join('');
}

export function shopDoor({color, trim}, {rect, line, ellipse}) {
  return rect(6, 4, 226, 443, 17, trim, '#50415b', 5) +
    rect(24, 23, 190, 407, 11, color, '#50415b', 5) +
    rect(43, 46, 152, 264, 9, '#c3e2df', '#5b5463', 4) +
    line('M 58 130 L 114 74 M 130 123 L 165 88 M 47 188 H 192', '#f8fbef', 5) +
    rect(45, 345, 145, 62, 8, color, trim, 4) +
    ellipse(183, 329, 9, 9, '#f1c37b', '#6f5862', 3) +
    line('M 14 446 H 225', '#514459', 7);
}
export function destinationFlag(_config, {ellipse, line, path}) {
  return ellipse(29, 194, 24, 5, '#d4d4bd') +
    path('M 31 15 C 56 4 76 28 109 14 L 109 61 C 78 75 60 52 31 64 Z', '#398263', '#275941', 3) +
    path('M 34 49 C 59 40 79 64 107 51 V 60 C 79 72 59 50 34 62 Z', '#2c6c4e', 'none') +
    line('M 29 191 V 12', '#33463b', 6) + ellipse(29, 10, 5, 5, '#33463b');
}

export function walkingRoad(_config, {rect, line}) {
  return rect(0, 7, 2400, 66, 0, '#eeeadc') +
    line('M 0 7 H 2400', '#b6ad96', 3) +
    line('M 0 73 H 2400', '#e1d9c6', 2) +
    line(Array.from({length: 34}, (_, i) => `M ${i * 72} 48 h 22`).join(' '), '#d9d0b9', 2);
}
