export function signal(p,{rect,ellipse,ink}) {
  const colors=['#ff525d','#ffc742','#42df8e'], dim=['#753e4c','#775c36','#35665b'];
  return rect(33,11,54,98,12,ink)+rect(38,15,44,89,9,'#3f4f63')+
    ['red','yellow','green'].map((name,i)=>{
      const y=30+i*30, active=p.state===name;
      return ellipse(60,y,14,14,'#1b2534')+ellipse(60,y,10,10,active?colors[i]:dim[i])+
        (active?ellipse(57,y-3,4,2.5,'#ffffff85'):'');
    }).join('');
}

export function sign(p,{rect,ellipse,path,line,text,ink}) {
  const red='#ea4e56', white='#fff9ec', blue='#246bae';
  const ring=ellipse(60,60,48,48,red,ink,2)+ellipse(60,60,38,38,white);
  const slash=line('M 33 86 L 87 34',red,8);
  const panel=(fill=blue)=>rect(11,20,98,80,11,fill,ink,2)+rect(17,26,86,68,8,'none','#ffffff8c',2);
  const arrow=(fill=white)=>path('M 50 83 V 52 H 36 L 60 33 L 84 52 H 70 V 83 Z',fill,'none');
  const people=line('M 51 51 L 60 61 L 72 58 M 60 60 L 55 70 L 46 79 M 56 69 L 69 78',ink,5)+ellipse(55,43,5,5,ink);
  switch(p.kind){
    case 'no-parking': return ring+text('P',60,76,45)+slash;
    case 'no-stopping': return ellipse(60,60,48,48,red,ink,2)+ellipse(60,60,39,39,blue)+
      line('M 32 32 L 88 88 M 32 88 L 88 32',red,8);
    case 'no-entry': return ellipse(60,60,48,48,red,ink,2)+rect(30,53,60,14,3,white);
    case 'one-way': return panel()+arrow();
    case 'speed-limit': return ring+text(p.limit,60,74,p.limit>99?30:40);
    case 'no-horn': return ring+path('M 38 55 H 49 L 73 43 V 75 L 49 65 H 38 Z',ink)+
      line('M 46 66 L 51 77 M 80 54 Q 88 60 80 67',ink,3)+slash;
    case 'pedestrian-crossing': return panel()+path('M 60 31 L 94 84 H 26 Z',white,'none')+people+
      line('M 33 84 H 88',ink,2);
    case 'school-zone': return path('M 60 13 Q 64 12 68 21 L 111 91 Q 115 100 104 102 H 16 Q 5 100 9 91 L 52 21 Q 56 12 60 13 Z',red,ink,2)+
      path('M 60 30 L 97 91 H 23 Z',white,'none')+people+ellipse(75,60,4,4,ink)+line('M 77 67 L 80 77 L 75 85 M 80 77 L 87 85',ink,3);
    case 'parking-sign': return panel()+text('P',60,78,54,white);
    default: return panel('#187758')+text('P',45,74,44,white)+
      path('M 67 53 H 84 V 46 L 97 60 L 84 73 V 66 H 67 Z',white,'none');
  }
}

export function workZone(p,{rect,path,line,ink}) {
  const {color,kind}=p, white='#fff1dc';
  if(kind==='traffic-cone') return rect(26,85,68,18,5,ink)+
    path('M 34 89 L 54 21 Q 60 12 66 21 L 86 89 Z',color,ink,2)+
    path('M 49 42 H 71 L 76 57 H 44 Z M 41 66 H 79 L 83 78 H 37 Z',white,'none');
  return line('M 30 67 L 21 100 H 40 M 88 67 L 99 100 H 80',ink,6)+
    rect(10,38,100,32,6,color,ink,2)+
    path('M 15 65 L 35 42 H 48 L 28 65 Z M 47 65 L 67 42 H 80 L 60 65 Z M 79 65 L 99 42 H 107 V 48 L 92 65 Z',white,'none');
}
