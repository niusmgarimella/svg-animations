export function expression(p,{rect,ellipse,path,line,ink}) {
  const mood=p.mood, eyes=(y=51)=>ellipse(45,y,3.7,4.2,ink)+ellipse(75,y,3.7,4.2,ink);
  const frame=path('M 77 96 Q 69 101 60 101 C 34 101 17 84 17 60 S 34 18 60 18 S 103 35 103 60 Q 103 79 92 89 L 97 103 Z','#fffdf5',ink,3)+
    ellipse(60,59,34,34,p.color,ink,1.4)+ellipse(47,37,11,4,'#ffffff32');
  let features;
  switch(mood){
    case 'happy': features=line('M 40 51 Q 45 44 50 51 M 70 51 Q 75 44 80 51')+
      path('M 44 64 Q 60 72 76 64 Q 72 82 60 81 Q 49 82 44 64 Z',ink);break;
    case 'angry': features=eyes(54)+line('M 38 43 L 50 49 M 82 43 L 70 49 M 49 74 Q 60 63 71 74');break;
    case 'frustrated': features=line('M 39 44 L 51 51 L 40 55 M 81 44 L 69 51 L 80 55')+
      rect(48,64,24,11,4,'#fff6e7',ink,3)+line('M 55 65 V 73 M 64 65 V 73',ink,1.4);break;
    case 'worried': features=eyes()+line('M 38 45 Q 43 40 50 41 M 70 41 Q 77 40 82 45 M 49 74 Q 60 67 71 74')+
      path('M 85 52 Q 93 63 84 67 Q 76 63 85 52 Z','#4aa8db','none');break;
    case 'shocked': features=ellipse(45,49,7,8,'#fff',ink,2)+ellipse(75,49,7,8,'#fff',ink,2)+eyes(51)+ellipse(60,70,8,10,ink);break;
    case 'sad': features=eyes(53)+line('M 39 46 L 50 42 M 70 42 L 81 46 M 49 74 Q 60 63 71 74')+
      path('M 42 58 Q 49 69 42 72 Q 35 69 42 58 Z','#4aa8db','none');break;
    case 'confused': features=eyes()+line('M 39 43 Q 46 36 52 45 M 68 45 H 81 M 50 73 Q 57 67 70 72');break;
    case 'relaxed': features=line('M 39 50 Q 45 57 51 50 M 69 50 Q 75 57 81 50 M 51 66 Q 60 74 69 66');break;
    case 'sleepy': features=line('M 38 51 H 52 M 68 51 H 82')+ellipse(61,69,5,6,ink)+line('M 85 30 H 95 L 85 39 H 95', '#35618b',2);break;
    default: features=eyes()+line('M 50 70 H 70');
  }
  return frame+features;
}
