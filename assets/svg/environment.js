export function building(p,{rect,ellipse,path,line,ink,glass}) {
  const {kind,color,trim,buildingWidth:w,buildingHeight:h}=p, x=(120-w)/2,y=(120-h)/2;
  const wall=rect(x,y+3,w,h,9,ink)+rect(x+2,y,w-4,h-4,8,trim)+rect(x+7,y+5,w-14,h-14,5,color);
  const skylight=(a,b)=>rect(a,b,14,9,2,glass)+line(`M ${a+3} ${b+3} h 8`,'#99c5d9',1.5);
  let details;
  switch(kind){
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
