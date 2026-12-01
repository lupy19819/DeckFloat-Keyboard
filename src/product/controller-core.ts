// Platform-independent controller state machine.
export type Frame = {left:number;right:number;buttons:boolean[]};
export type Action = "enter"|"cancel"|"touch"|"paste"|"back"|"space"|"digit"|"candidate"|"prev"|"next";
export type State = {armed:boolean;buttons:boolean[];action:Action|null};
export function direction(x:number,y:number,previous:number):number{
  if(!Number.isFinite(x)||!Number.isFinite(y))return 4;
  const radius=Math.hypot(x,y);
  if(radius<(previous===4?0.62:0.42))return 4;
  const a=Math.atan2(y,x);
  const dirs=[5,8,7,6,3,0,1,2];
  const current=dirs[(Math.round(a/(Math.PI/4))+8)%8];
  const old=dirs.indexOf(previous);
  if(old>=0&&current!==previous){
    const delta=Math.atan2(Math.sin(a-old*Math.PI/4),Math.cos(a-old*Math.PI/4));
    if(Math.abs(delta)<Math.PI/8+0.10)return previous;
  }
  return current;
}
export function transition(old:State,frame:Frame,enabled:boolean,busy=false):State{
  const neutral=frame.left===4&&frame.right===4&&frame.buttons.every(b=>!b);
  if(!enabled)return {armed:false,buttons:frame.buttons.slice(),action:null};
  if(busy)return {armed:old.armed,buttons:frame.buttons.slice(),action:null};
  if(!old.armed)return {armed:neutral,buttons:frame.buttons.slice(),action:null};
  const pressed=frame.buttons.map((b,i)=>b&&!old.buttons[i]);
  const count=pressed.filter(Boolean).length;
  const map:Partial<Record<number,Action>>={0:"enter",1:"cancel",2:"touch",3:"paste",4:"back",5:"space",6:"digit",7:"candidate",12:"prev",13:"next"};
  const index=pressed.findIndex(Boolean);
  return {armed:true,buttons:frame.buttons.slice(),action:count===1?map[index]??null:null};
}
