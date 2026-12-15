export function goldCoin(_config, {ellipse, line}) {
  return ellipse(21, 22, 16, 16, '#a56524') +
    ellipse(19, 18, 16, 16, '#f5be47', '#a56524', 2) +
    ellipse(19, 18, 11.5, 11.5, 'none', '#ffe399', 1.5) +
    line('M 19 12 V 24 M 15 16 L 19 12', '#805522', 2);
}

export function object(p,{rect,ellipse,path,line,ink,glass}) {
  const {kind,color}=p;
  switch(kind){
    case 'mobile-phone': return rect(33,12,54,96,10,ink)+rect(37,16,46,86,7,color)+
      rect(41,24,38,63,4,'#b4daeb')+line('M 46 69 L 73 36 M 58 73 L 74 55','#dff2f7',3)+
      rect(53,91,14,5,2,ink)+rect(56,18,9,3,1,ink);
    case 'helmet': return path('M 20 67 C 20 38 36 20 62 20 C 85 20 103 40 102 61 L 94 89 H 40 L 24 78 Z',color,ink,3)+
      path('M 29 56 Q 59 43 92 58 L 87 72 Q 55 68 30 74 Z',glass,ink,2)+
      line('M 38 53 Q 51 48 68 50','#a1c4da',2)+line('M 53 89 Q 59 101 72 91',ink,4);
    case 'seat-belt': return line('M 26 22 L 81 84 L 97 103',ink,14)+line('M 26 22 L 81 84',color,9)+
      rect(72,69,25,29,5,'#a6bac9',ink,2)+rect(78,74,13,8,2,ink)+rect(82,84,11,7,2,'#f76865');
    case 'water-puddle': return path('M 13 64 Q 18 50 39 47 Q 49 24 66 37 Q 73 45 89 43 Q 110 49 108 62 Q 110 80 81 78 Q 59 93 39 83 Q 14 87 13 64 Z',color,'#4182a3',2)+
      line('M 34 60 Q 50 50 62 58 M 61 73 Q 72 67 87 68','#e2f7fa',2)+ellipse(99,89,8,3,color);
    case 'pothole': return path('M 12 62 L 26 48 L 42 49 L 50 32 L 66 42 L 86 39 L 109 57 L 101 73 L 83 78 L 73 90 L 55 85 L 39 94 L 20 78 Z',color,ink,2)+
      path('M 29 64 L 46 54 L 64 52 L 83 55 L 93 63 L 78 72 L 58 74 L 42 76 Z','#283141','none')+
      line('M 20 48 L 10 39 M 79 78 L 91 91 M 45 87 L 37 100','#53647c',2);
    case 'garbage-bag': return path('M 55 34 L 45 18 L 58 21 L 64 16 L 70 20 L 66 34 C 84 40 92 55 96 77 Q 101 99 82 104 H 40 Q 18 99 23 79 C 27 54 40 41 55 34 Z',color,ink,3)+
      line('M 50 34 Q 60 39 71 34 M 44 63 Q 38 76 42 90 M 76 57 Q 85 69 82 84','#ffffff66',2);
    case 'shopping-bag': return path('M 41 43 V 33 Q 41 18 60 18 Q 79 18 79 33 V 43','none',ink,4)+
      path('M 27 40 H 93 L 100 104 H 20 Z',color,ink,3)+
      path('M 81 42 H 93 L 100 103 H 83 Z','#00000018','none')+
      ellipse(42,46,3,3,ink)+ellipse(78,46,3,3,ink);
    default: return rect(47,11,26,98,6,color,ink,2)+ellipse(60,60,25,25,ink)+
      ellipse(60,60,19,19,'#f3f4e7')+line('M 60 47 V 60 L 69 66',ink,3)+
      ellipse(60,60,2.5,2.5,ink)+rect(84,56,5,8,2,ink);
  }
}

export function characterAccessory({kind,color},{rect,path,line,ellipse,ink}) {
  switch (kind) {
    case 'glasses':
      return rect(11,43,42,32,12,'none',color,5)+rect(67,43,42,32,12,'none',color,5)+
        line('M 53 53 Q 60 47 67 53 M 9 49 L 3 45 M 111 49 L 117 45',color,4);
    case 'cap':
      return path('M 19 69 Q 19 29 58 28 Q 93 28 97 68 Z',color,ink,3)+
        path('M 46 70 H 98 Q 119 71 114 80 Q 85 87 50 76 Z',color,ink,3)+
        line('M 58 31 Q 77 41 79 68','#ffffff80',2);
    case 'backpack':
      return line('M 43 29 V 23 Q 60 6 77 23 V 29',ink,6)+
        rect(23,26,74,78,18,color,ink,4)+rect(33,61,54,32,9,color,ink,3)+
        line('M 39 68 H 78 M 72 68 V 76','#f7e5b2',3);
    case 'walking-stick':
      return line('M 85 30 C 84 10 53 9 51 30 L 50 111',ink,9)+
        line('M 85 30 C 84 10 53 9 51 30 L 50 107',color,5);
    case 'sunglasses':
      return rect(8,42,46,34,11,color,ink,3)+rect(66,42,46,34,11,color,ink,3)+
        line('M 54 52 Q 60 47 66 52 M 19 51 L 31 48 M 77 51 L 89 48','#d8eaf0',3);
    case 'police-cap':
      return path('M 12 61 Q 12 40 36 32 Q 65 22 106 45 L 108 65 Z',color,ink,4)+
        path('M 17 64 H 107 Q 103 81 67 84 Q 32 85 17 64 Z',ink,ink,2)+
        ellipse(60,53,7,8,'#f3cb66',ink,2);
    case 'handbag':
      return path('M 37 52 V 42 Q 38 23 60 23 Q 84 23 85 52','none',ink,5)+
        rect(19,47,84,51,14,color,ink,3)+line('M 23 66 H 99',ink,2)+
        rect(55,63,13,12,3,'#edcc75',ink,2);
    case 'book':
      return rect(28,21,67,82,6,color,ink,4)+rect(29,22,11,79,3,ink)+
        rect(51,42,33,19,3,'#f5e9cd')+line('M 49 92 H 88','#fff5e3',4);
    case 'umbrella':
      return line('M 60 45 V 93 Q 60 107 72 104 Q 80 103 80 95',ink,5)+
        path('M 10 52 Q 60 -13 110 52 Q 96 42 84 53 Q 71 43 60 53 Q 47 43 35 53 Q 22 43 10 52 Z',color,ink,3);
    case 'briefcase':
      return line('M 43 44 V 30 H 77 V 44',ink,5)+
        rect(11,40,98,57,9,color,ink,4)+line('M 12 65 H 108',ink,3)+
        rect(48,60,24,14,3,'#f3d792',ink,2);
    case 'wheelchair':
      return ellipse(42,75,27,27,'none',ink,7)+ellipse(42,75,19,19,'none',color,4)+
        ellipse(94,93,9,9,ink)+line('M 36 30 L 48 61 H 79 L 92 84 H 103 M 42 53 H 75 V 67',color,8);
  }
}

export function woodenPlank({color, trim, plankWidth: w, plankHeight: h, plankRotation, weathering}, {rect, line, ellipse}) {
  const x = 112 - w / 2, y = 112 - h / 2;
  const grain = line(`M ${x + 18} ${y + h * .33} q ${w * .21} -4 ${w * .42} 0 t ${w * .36} 0
    M ${x + 18} ${y + h * .71} q ${w * .16} 3 ${w * .35} 0 t ${w * .43} 1`, trim, 2);
  const marks = line(`M ${x + w * .26} ${y + 5} l 9 ${h * .26} -4 ${h * .15} 13 ${h * .24}
    M ${x + w * .74} ${y + h - 4} l -8 ${-h * .28} 6 ${-h * .21}`, '#322a27', 3);
  return `<g transform="rotate(${plankRotation} 112 112)">${rect(x, y, w, h, Math.min(h / 4, 9), color, '#422e26', 2.5)}
    ${grain}<g opacity="${weathering}">${marks}</g>
    ${ellipse(x + 9, 112, 2.5, 2.5, '#49362e')}${ellipse(x + w - 9, 112, 2.5, 2.5, '#49362e')}</g>`;
}

export function hammer({color, trim}, {rect, path}) {
  return rect(33, 23, 10, 48, 4, color, '#4c3e34', 3) +
    path('M 12 12 H 33 L 39 16 L 66 13 V 29 L 39 27 L 33 31 H 12 Z', trim, '#2b3b47', 3) +
    rect(14, 13, 16, 4, 1, '#bfd3cc');
}

export function woodenPlankStack({color, trim}, {rect, line}) {
  return rect(8, 99, 226, 24, 4, '#665244') +
    rect(13, 9, 216, 98, 7, trim, '#4b3c31', 4) +
    rect(22, 17, 198, 73, 3, color) +
    line('M 24 30 H 215 M 24 46 H 215 M 24 61 H 215 M 24 76 H 215', trim, 3) +
    rect(44, 15, 9, 79, 2, '#5e4737') + rect(185, 15, 9, 79, 2, '#5e4737');
}

export function iceCreamCone({color, trim}, {ellipse, line, path}) {
  return path('M 22 63 H 78 L 55 124 Q 50 132 45 124 Z', trim, '#795745', 3) +
    line('M 31 69 L 59 94 M 36 88 L 55 105 M 64 72 L 39 94 M 58 96 L 44 109', '#976b4e', 2.3) +
    path('M 21 61 Q 16 54 19 48 Q 15 34 29 25 Q 31 11 48 11 Q 64 11 72 24 Q 86 32 83 47 Q 88 53 82 61 Q 78 67 70 65 Q 61 76 50 68 Q 40 77 31 67 Q 23 68 21 61 Z',
      color, '#685263', 3.4) +
    ellipse(39, 27, 10, 4, '#ffffff70') +
    line('M 34 53 Q 42 48 50 54', '#ffffff75', 2.4);
}

export function paintingStudioProp({kind, color, trim, weathering}, {rect, path, line, ellipse, text}) {
  const ink = '#303344';
  const paper = '#fff4da';
  switch (kind) {
    case 'canvas': {
      const landscape = rect(20, 14, 80, 63, 3, '#f4d199') +
        ellipse(73, 35, 12, 12, '#ed9668') +
        path('M 20 55 L 39 31 L 63 58 L 78 43 L 100 64 V 77 H 20 Z', '#8e9383', 'none') +
        path('M 20 67 Q 41 45 61 58 Q 81 67 100 60 V 77 H 20 Z', '#4d817a', 'none') +
        path('M 65 77 Q 75 70 100 67 V 77 Z', paper, 'none') +
        line('M 24 70 Q 35 62 49 65 M 32 74 Q 44 69 56 70', '#abd0a5', 1.6);
      const dust = ellipse(29, 24, 2, 1, '#a99e8b') + ellipse(47, 31, 1.6, 1, '#a99e8b') +
        ellipse(78, 25, 2.6, 1.5, '#a99e8b') + ellipse(87, 67, 3, 1.5, '#a99e8b') +
        ellipse(54, 68, 1.7, 1, '#a99e8b');
      return line('M 38 66 L 24 116 M 82 66 L 98 116 M 63 74 L 65 113', '#8b5b48', 5) +
        rect(15, 9, 90, 73, 4, '#996c54', ink, 1.8) + landscape +
        `<g opacity="${weathering}">${rect(20, 14, 80, 63, 3, '#b8b2a280')}${dust}</g>` +
        line('M 16 83 H 104', '#855741', 5);
    }
    case 'brush':
      return line('M 43 76 L 70 54', '#8b573f', 5) + line('M 69 55 L 75 50', '#d7b995', 6) +
        path('M 73 48 Q 80 38 88 40 Q 86 47 79 54 Z', color, ink, 1);
    case 'palette':
      return path('M 21 53 C 27 24 70 22 95 45 Q 116 71 80 89 Q 55 99 45 79 Q 43 72 32 77 Q 14 79 21 53 Z',
        '#eed3a3', '#835c49', 2) + ellipse(39, 56, 7, 5, '#865c49') +
        ellipse(57, 42, 8, 5, '#ec9668') + ellipse(78, 48, 8, 5, '#c65f61') +
        ellipse(89, 61, 8, 5, '#4d817a') + ellipse(75, 75, 8, 5, '#e6ad50');
    case 'desk':
      return rect(11, 57, 8, 34, 2, trim) + rect(100, 57, 8, 34, 2, trim) +
        rect(75, 61, 29, 28, 2, color) + line('M 76 75 H 102 M 85 68 H 94 M 85 82 H 94', trim, 1.5) +
        rect(5, 51, 110, 12, 3, color, trim, 2);
    case 'chair':
      return rect(27, 28, 31, 44, 9, color, trim, 2) + line('M 34 69 L 46 80 H 82 M 57 80 V 105 M 43 106 H 74', trim, 4) +
        rect(40, 72, 45, 9, 4, color, trim, 2);
    case 'computer':
      return rect(27, 26, 66, 46, 4, ink) + rect(32, 31, 56, 33, 2, color) +
        line('M 39 39 H 75 M 39 45 H 81 M 39 51 H 67', '#dce8ed', 1.6) +
        line('M 60 72 V 83 M 45 84 H 75 M 35 94 H 84', trim, 4);
    case 'envelope':
      return rect(15, 31, 90, 57, 6, color, ink, 2) + line('M 17 36 L 60 64 L 103 36 M 17 86 L 47 61 M 103 86 L 73 61', trim, 2);
    case 'jar':
      return path('M 39 24 H 81 V 35 Q 94 42 94 57 V 94 Q 94 103 84 103 H 36 Q 26 103 26 94 V 57 Q 26 43 39 35 Z',
        '#d6e8df', '#557b77', 2.5) + rect(32, 97 - weathering * 55, 56, 55 * weathering, 3, '#d7a855') +
        line('M 33 53 V 70 M 80 44 Q 88 48 88 57', '#faf8e8', 3) +
        rect(36, 19, 48, 12, 3, '#6f9389', '#557b77', 2) + rect(39, 56, 42, 20, 3, paper) +
        text('SAVINGS', 60, 69, 8);
    case 'calendar-page':
      return rect(19, 22, 82, 80, 5, '#fbecd6', trim, 2) +
        line('M 32 48 H 88 M 32 63 H 88 M 32 78 H 88', '#c5a99b', 1.4);
    case 'calendar':
      return rect(19, 22, 82, 80, 7, '#fbecd6', trim, 2) + rect(19, 22, 82, 22, 5, color) +
        line('M 40 17 V 29 M 80 17 V 29', trim, 4) +
        line('M 31 57 H 88 M 31 70 H 88 M 31 83 H 88 M 44 51 V 88 M 60 51 V 88 M 76 51 V 88', '#c5a99b', 1.4) +
        ellipse(68, 76, 5.5, 5.5, color);
    case 'clock':
      return ellipse(60, 60, 43, 43, paper, trim, 4) +
        line('M 60 26 V 31 M 60 89 V 94 M 26 60 H 31 M 89 60 H 94 M 60 40 V 60 L 75 71', trim, 3);
    case 'document':
      return rect(19, 15, 82, 90, 5, paper, trim, 2) +
        rect(26, 22, 68, 76, 2, 'none', color, 2) +
        line('M 35 37 H 85 M 35 47 H 85 M 35 57 H 75', trim, 2) +
        path('M 76 78 L 71 93 L 80 89 L 86 92 L 86 78 Z', '#b36558', 'none') +
        ellipse(81, 77, 9, 9, color, trim, 1);
    case 'cover':
      return path('M 14 31 Q 18 10 33 10 H 87 Q 104 11 107 28 L 111 87 Q 97 98 85 88 Q 68 98 55 89 Q 38 98 23 88 L 12 91 Z',
        '#a49490', '#756d76', 2) + line('M 31 19 Q 26 62 30 88 M 54 18 L 54 87 M 79 17 Q 91 55 86 87', '#bcafa4', 2);
  }
}

export function farmWaterSource({kind, color, trim}, {path, line, ellipse, rect}) {
  if (kind === 'bucket') {
    return path('M 32 57 Q 32 26 60 26 Q 88 26 88 57', 'none', trim, 5) +
      path('M 27 58 L 36 101 Q 60 108 84 101 L 93 58 Z', color, trim, 3) +
      ellipse(60, 58, 33, 9, trim) + ellipse(60, 59, 27, 5, '#96D6E4') +
      line('M 35 80 Q 60 87 85 80 M 39 94 Q 60 100 81 94', trim, 2);
  }
  return ellipse(60, 107, 52, 8, '#51484240') +
    path('M 14 72 V 100 Q 60 120 106 100 V 72 Z', color, trim, 2) +
    line('M 15 87 Q 60 106 105 87 M 34 79 V 93 M 75 85 V 100 M 51 99 V 108', trim, 2) +
    ellipse(60, 72, 46, 16, color, trim, 2) + ellipse(60, 72, 36, 10, '#2C5362') +
    ellipse(61, 76, 24, 4, '#76BBC9') +
    rect(17, 29, 6, 48, 2, trim) + rect(97, 29, 6, 48, 2, trim) +
    path('M 7 36 L 18 28 L 59 6 L 111 31 L 114 38 Z', '#915239', '#644334', 2) +
    line('M 23 28 L 61 12 L 98 30 M 60 36 V 67', '#C79B72', 2);
}

export function gardenObject({kind, color, trim}, {ellipse, line, path, rect}) {
  const stem = '#396744';
  const leaf = (outline) => path(outline, color, stem, 2);
  const bloom = (x, y) => ellipse(x, y - 9, 7, 10, '#fff1b5') +
    ellipse(x - 9, y - 1, 9, 6, '#fee298') + ellipse(x + 9, y - 1, 9, 6, '#ffd074') +
    ellipse(x, y + 7, 7, 8, '#ffdc89') + ellipse(x, y, 5, 5, '#ac7025');

  switch (kind) {
    case 'pot':
      return path('M 19 37 L 28 89 Q 60 101 92 89 L 101 37 Z', color, '#894c3d', 2) +
        path('M 80 43 L 98 38 L 90 87 Q 79 94 67 94 Z', '#723d36', 'none') +
        ellipse(60, 34, 44, 12, trim, '#894c3d', 2) +
        ellipse(60, 33, 36, 8, '#4c342a') +
        path('M 37 33 Q 45 29 53 33 M 68 31 L 77 33 M 46 36 H 52', 'none', '#9f7151', 1.5);
    case 'seed':
      return ellipse(60, 60, 32, 23, color, '#5e3624', 5) +
        path('M 41 68 Q 57 54 76 52', 'none', '#fada9e', 5);
    case 'can':
      return path('M 42 51 C 28 29 42 18 63 24 Q 76 28 78 46', 'none', trim, 8) +
        path('M 51 60 L 25 58 L 9 43 L 4 51 L 22 76 L 50 82', color, trim, 3) +
        rect(4, 42, 12, 12, 3, '#c4d1a3', trim, 2) +
        path('M 40 46 H 90 L 96 88 Q 95 99 84 99 H 44 Q 34 97 35 87 Z', color, trim, 3) +
        ellipse(64, 47, 23, 5, '#c9d9a8', trim, 2) +
        path('M 49 60 L 45 82', 'none', '#edf1d2', 4);
    case 'stream':
      return path('M 60 7 C 64 29 51 44 55 63 M 67 14 Q 71 36 65 56', 'none', color, 5) +
        ellipse(53, 77, 4, 6, color) + ellipse(63, 86, 3, 5, color) +
        ellipse(58, 99, 3, 5, color) + ellipse(72, 71, 3, 5, color);
    case 'sprout':
      return line('M 60 106 Q 57 91 64 74', stem, 3) +
        leaf('M 62 89 Q 43 91 41 76 Q 57 74 62 89 Z') +
        leaf('M 62 83 Q 63 67 81 67 Q 79 82 62 83 Z');
    case 'young':
    case 'bloom':
      return line('M 60 106 Q 57 73 65 38 M 61 68 L 44 55 M 60 82 Q 77 75 84 62', stem, 4) +
        leaf('M 57 70 Q 30 70 31 49 Q 48 47 57 70 Z') +
        leaf('M 64 79 Q 73 59 94 58 Q 92 78 64 79 Z') +
        leaf('M 63 51 Q 49 45 51 32 Q 66 33 63 51 Z') +
        (kind === 'bloom' ? bloom(67, 29) + bloom(88, 53) :
          leaf('M 65 45 Q 63 27 77 22 Q 84 37 65 45 Z'));
    case 'broken':
      return line('M 60 106 Q 58 96 64 83 L 59 78 L 66 74', stem, 4) +
        leaf('M 61 92 Q 48 91 42 80 Q 57 77 61 92 Z');
    case 'stem-tip':
      return line('M 60 106 Q 54 85 63 63 L 73 41', stem, 4) +
        leaf('M 63 71 Q 37 72 37 54 Q 55 51 63 71 Z') +
        leaf('M 67 62 Q 68 44 88 43 Q 85 61 67 62 Z');
    case 'wilt':
      return line('M 60 106 Q 52 80 64 73 Q 75 66 83 82', '#76553c', 4) +
        leaf('M 62 90 Q 40 79 41 102 Q 52 107 62 90 Z') +
        leaf('M 80 75 Q 98 75 95 98 Q 84 96 80 75 Z');
    case 'sun':
      return ellipse(60, 60, 52, 52, '#ffe5a1', 'none') + ellipse(60, 60, 39, 39, color, '#e7a94d', 2);
    default:
      return '';
  }
}
