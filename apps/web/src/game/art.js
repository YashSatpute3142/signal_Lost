import { GAME } from '@signal-lost/shared';
const T=GAME.TILE_SIZE;
const r=(c,k,x,y,w,h)=>{c.fillStyle=k;c.fillRect(x,y,w,h)};
const O='#070908';
const box=(c,k,x,y,w,h,hi,lo)=>{r(c,O,x-1,y-1,w+2,h+2);r(c,k,x,y,w,h);if(hi)r(c,hi,x,y,w,2);if(lo)r(c,lo,x,y+h-2,w,2)};
const hash=(x,y)=>(((x*374761393)^(y*668265263))>>>0)%97;
export function floor(c,px,py,x,y){
  const h=hash(x,y);
  r(c,'#202823',px,py,T,T);r(c,'#2f3a33',px,py,T,1);r(c,'#2f3a33',px,py,1,T);r(c,'#0e1210',px,py+31,T,1);r(c,'#0e1210',px+31,py,1,T);
  for(let i=0;i<14;i++){const n=hash(x*7+i,y*13+i*3);r(c,n%2?'#171d19':'#2f3a33',px+2+(n*7)%28,py+2+(n*11+i*5)%28,1+n%2,1)}
  if(h%11===0){r(c,O,px+6,py+8,20,16);for(let i=10;i<23;i+=4){r(c,'#56665b',px+8,py+i,16,1);r(c,'#171d19',px+8,py+i+1,16,2)}}
  else if(h%7===0){let cx=px+5,cy=py+7;for(let i=0;i<9;i++){r(c,'#0e1210',cx,cy,3,1);cx+=2;cy+=hash(i,h)%3}}
  else for(const[a,b]of[[3,3],[27,3],[3,27],[27,27]]){r(c,'#0e1210',px+a,py+b+1,2,2);r(c,'#56665b',px+a,py+b,2,1)}
}
export function wall(c,px,py,x,y,face){
  r(c,'#2f3a33',px,py,T,T);r(c,'#56665b',px,py,T,2);r(c,'#171d19',px+31,py,1,T);
  if(!face){r(c,'#202823',px+4,py+6,24,20);r(c,'#56665b',px+4,py+6,24,1);return}
  r(c,'#a9b7a8',px,py+11,T,1);r(c,'#56665b',px,py+12,T,18);r(c,'#7d8c80',px,py+12,T,2);
  r(c,'#2f3a33',px+15,py+14,2,16);for(const a of[3,11,19,27]){r(c,'#a9b7a8',px+a,py+17,2,1);r(c,'#171d19',px+a,py+18,2,1)}
  r(c,O,px,py+30,T,2);
  if(hash(x,y)%5===0){box(c,'#171d19',px+4,py+21,9,6);for(let i=0;i<3;i++)r(c,'#56665b',px+5,py+22+i*2,7,1)}
  if(hash(x,y)%4===1){for(let i=0;i<32;i+=8){r(c,'#e8ac45',px+i,py+26,4,3);r(c,O,px+i+4,py+26,4,3)}}
}
const shadow=(c,x,y,w)=>{r(c,'rgba(0,0,0,.45)',x+4,y+27,w,4);r(c,'rgba(0,0,0,.25)',x+6,y+31,w-4,2)};
export const objects={
  generator(c,x,y,f){shadow(c,x,y,26);box(c,'#56665b',x+2,y+7,28,21,'#a9b7a8','#2f3a33');for(let i=6;i<18;i+=3)r(c,O,x+i,y+12,2,11);box(c,'#171d19',x+20,y+11,8,8);r(c,f%2?'#f6d58a':'#8a621f',x+22,y+13,4,4);box(c,'#7d8c80',x+6,y+2,6,4,'#d5e0d2');r(c,'#c4483b',x+21,y+22,6,3)},
  terminal(c,x,y,f){shadow(c,x,y,22);box(c,'#56665b',x+4,y+3,24,19,'#a9b7a8','#2f3a33');r(c,O,x+7,y+6,18,12);for(let i=0;i<4;i++)r(c,'#8fc58a',x+9,y+8+i*3,[11,7,13,5][(i+f)%4],1);if(f%2)r(c,'#f2f6ee',x+21,y+15,2,2);box(c,'#7d8c80',x+3,y+24,26,6,'#a9b7a8');for(let i=6;i<26;i+=3)r(c,'#2f3a33',x+i,y+26,2,2)},
  card(c,x,y,f){const b=f%4<2?0:1;shadow(c,x+4,y-6,14);box(c,'#d5e0d2',x+8,y+10-b,16,11,'#f2f6ee','#a9b7a8');r(c,'#c4483b',x+8,y+12-b,16,3);box(c,'#e8ac45',x+10,y+16-b,4,3)},
  battery(c,x,y){shadow(c,x+4,y-3,12);box(c,'#3f6b47',x+11,y+10,10,16,'#8fc58a','#171d19');r(c,'#a9b7a8',x+14,y+7,4,3);r(c,'#f6d58a',x+15,y+14,3,4);r(c,'#f6d58a',x+13,y+18,3,4)},
  hazard(c,x,y,f){r(c,'#0e1210',x+4,y+18,24,10);for(let i=0;i<22;i++){r(c,'#56665b',x+2+i,y+22+Math.round(Math.sin(i/3)*3),3,2)}let px=x+16,py=y+22;for(let i=0;i<6;i++){const n=hash(i+f*5,f)%11-5;r(c,'#8fb6d6',px-1,py-4,4,5);r(c,'#f2f6ee',px,py-3,2,3);px+=n;py-=3}},
  door(c,x,y,open,locked){r(c,O,x,y,T,T);const g=open?3:16;for(const a of [0,32-g]){box(c,'#7d8c80',x+a+1,y+1,g-2,29,'#a9b7a8','#56665b');if(g>6)for(let i=6;i<28;i+=7)r(c,'#2f3a33',x+a+2,y+i,g-4,2)}if(!open){box(c,'#171d19',x+11,y+11,10,10);r(c,locked?'#ff8a70':'#8fc58a',x+13,y+13,6,6);if(locked)r(c,O,x+15,y+15,2,3)}},

  research(c,x,y,f){shadow(c,x+2,y-4,18);box(c,'#171d19',x+8,y+22,16,6,'#56665b');box(c,'#2c5780',x+10,y+6,12,18,'#8fb6d6','#171d19');r(c,'#d5e0d2',x+12,y+8,2,12);const b=(f%6);r(c,'#f2f6ee',x+15+(b%3),y+20-b*2,2,2);r(c,'#8fb6d6',x+13,y+14,6,1);r(c,'#a9b7a8',x+9,y+4,14,3)},
  extraction(c,x,y,f){r(c,O,x+2,y+2,28,28);r(c,'#171d19',x+4,y+4,24,24);const on=f%4<2;for(let i=0;i<4;i++){const k=(i+f)%4;r(c,k===0?'#d5f0d0':'#8fc58a',x+9,y+22-i*5,14,2);r(c,k===0?'#d5f0d0':'#3f6b47',x+11,y+20-i*5,10,2)}for(const[a,b]of[[2,2],[26,2],[2,26],[26,26]]){r(c,on?'#e8ac45':'#8a621f',x+a,y+b,4,4)}},
  crate(c,x,y){shadow(c,x,y,25);box(c,'#8a621f',x+3,y+5,26,24,'#e8ac45','#6e4a37');r(c,'#6e4a37',x+3,y+14,26,2);for(let i=0;i<14;i++)r(c,'#6e4a37',x+9+i,y+27-i,2,2);for(const a of[4,26])r(c,'#f6d58a',x+a,y+7,2,2)},
};
// dir: down, up, left, right. frame 0-3 is a walk cycle.
export function explorer(c,x,y,dir,f){
  const bob=f%2,step=[0,3,0,-3][f],side=dir==='left'||dir==='right',m=dir==='left'?-1:1;
  r(c,'rgba(0,0,0,.5)',x-9,y+11,18,4);
  box(c,'#2c5780',x-6,y+5,5,7-Math.max(0,step));box(c,'#2c5780',x+1,y+5,5,7-Math.max(0,-step));
  r(c,'#171d19',x-6,y+10-Math.max(0,step),5,2);r(c,'#171d19',x+1,y+10-Math.max(0,-step),5,2);
  const ty=y-6+bob;
  if(dir==='down'){box(c,'#e8ac45',x-7,ty,14,12,'#f6d58a','#8a621f');r(c,'#8a621f',x-1,ty+2,2,9);box(c,'#e8ac45',x-10,ty+1,2,8);box(c,'#e8ac45',x+8,ty+1,2,8);box(c,'#d5e0d2',x+3,ty+3,3,3)}
  else if(dir==='up'){box(c,'#e8ac45',x-7,ty,14,12,'#f6d58a','#8a621f');box(c,'#56665b',x-5,ty+2,10,8,'#a9b7a8');r(c,'#8fc58a',x-1,ty+4,2,2)}
  else{box(c,'#e8ac45',x-5,ty,10,12,'#f6d58a','#8a621f');box(c,'#56665b',x-m*7-2,ty+1,4,9,'#a9b7a8');box(c,'#8a621f',x-2+step*m/3,ty+3,4,7);box(c,'#a9b7a8',x+m*6-2,ty+6,5,3)}
  const hy=y-17+bob;
  box(c,'#d9a27c',x-6,hy,12,10);box(c,'#7d8c80',x-7,hy-2,14,5,'#d5e0d2');
  if(dir==='down'){r(c,O,x-4,hy+5,2,2);r(c,O,x+2,hy+5,2,2);r(c,'#f6d58a',x-2,hy-1,4,3)}
  else if(dir==='up')r(c,'#6e4a37',x-6,hy+3,12,6);
  else if(side){r(c,O,x+m*3-1,hy+5,2,2);r(c,'#6e4a37',x-m*4-2,hy+3,4,5);r(c,'#f6d58a',x+m*6-1,hy-1,2,3)}
}

// The Operator at a desk, seen from the front: headset, a glowing screen. Used for the lobby portrait.
export function operator(c,x,y,f=0){
  r(c,'rgba(0,0,0,.5)',x-16,y+12,32,4);
  box(c,'#2c5780',x-13,y-2,26,16,'#8fb6d6','#163656');
  r(c,'#163656',x-1,y,2,13);
  box(c,'#d9a27c',x-6,y-16,12,13);
  r(c,'#6e4a37',x-6,y-16,12,4);r(c,'#6e4a37',x-7,y-14,2,6);r(c,'#6e4a37',x+5,y-14,2,6);
  r(c,O,x-4,y-9,2,2);r(c,O,x+2,y-9,2,2);r(c,'#8a621f',x-2,y-5,4,1);
  r(c,'#56665b',x-8,y-17,16,2);box(c,'#171d19',x-9,y-12,3,7,'#56665b');box(c,'#171d19',x+6,y-12,3,7,'#56665b');
  r(c,'#a9b7a8',x-9,y-6,1,6);r(c,'#a9b7a8',x-9,y-1,6,1);
  box(c,'#0d2238',x-24,y+3,14,10,'#2c5780');for(let i=0;i<3;i++)r(c,f%2?'#8fb6d6':'#2c5780',x-22,y+5+i*3,[8,5,9][(i+f)%3],1);
  box(c,'#171d19',x+10,y+4,14,9,'#56665b');r(c,f%3?'#8fc58a':'#3f6b47',x+13,y+7,3,3);r(c,'#e8ac45',x+19,y+7,3,3);
}
