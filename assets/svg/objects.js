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
