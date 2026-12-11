export function character(p,{rect,ellipse,line,path,ink}) {
  const {clothing,skin,hair,kind,pose,gesture}=p;
  const young=kind.startsWith('school-'), elderly=kind.startsWith('elderly-');
  const female=['woman','elderly-woman','school-girl'].includes(kind);
  const step=pose==='stride-left'?1:pose==='stride-right'?-1:0;
  const wave=gesture==='wave', stop=gesture==='stop';
  let extras='';
  if(kind==='wheelchair-person') extras=rect(33,29,54,65,12,'#587585',ink,3)+
    rect(27,41,10,50,5,ink)+rect(83,41,10,50,5,ink)+
    rect(38,83,44,17,4,'#9eb8c6',ink,2)+line('M 39 45 H 80 M 42 88 H 78','#c4dadf',2);
  const legs=kind==='wheelchair-person'
    ? line('M 53 63 L 53 88 M 67 63 L 67 88','#334762',8)
    : line(`M 53 67 L ${49-step*3} ${95-step*7} M 67 67 L ${71-step*3} ${95+step*7}`,'#344665',8)+
      rect(43-step*3,91-step*7,12,12,4,ink)+rect(65-step*3,91+step*7,12,12,4,ink);
  const rightX=wave?93:stop?96:85, rightY=wave?32:stop?53:73+step*6;
  const arms=line(`M 45 49 Q 37 55 35 ${73-step*6} M 75 49 Q 86 59 ${rightX} ${rightY}`,clothing,9)+
    ellipse(35,73-step*6,4.5,5,skin)+ellipse(rightX,rightY,4.5,5,skin);
  const torso=rect(44,38,32,37,young?8:12,clothing,ink,1.4)+
    path('M 49 66 Q 60 70 72 65 L 72 73 H 49 Z','#ffffff26','none');
  const head=(female?ellipse(60,34,15,18,hair):'')+
    ellipse(60,35,12,12,skin,ink,1)+ellipse(60,30,12,9,elderly?'#b6bac0':hair)+
    path('M 51 28 Q 61 23 71 28 Q 67 34 54 33 Z',elderly?'#d9d9dc':hair,'none');
  let kit='';
  if(young||kind==='delivery-person') kit=rect(49,56,22,18,5,kind==='delivery-person'?'#df9a43':'#416d9c',ink,1.5)+
    line('M 53 61 H 67','#ffffff80',2);
  if(kind==='traffic-police') kit=rect(49,25,22,12,4,'#f4efe1',ink,1.5)+
    line('M 47 55 L 72 59','#f6f4e6',4);
  if(kind==='office-worker') kit=rect(27,68,15,14,3,'#393e52',ink,1.5);
  if(elderly&&kind!=='wheelchair-person') kit+=line('M 35 76 L 31 103','#876245',3);
  if(kind==='school-girl') kit+=path('M 45 63 H 75 L 80 79 H 40 Z',clothing,ink,1.5);
  if(kind==='pedestrian') kit+=rect(77,68,16,19,4,'#eeb257',ink,1);
  return extras+legs+arms+torso+head+kit;
}
