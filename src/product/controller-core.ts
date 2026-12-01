// Platform-independent controller state machine.
export type Frame = {left:number;right:number;buttons:boolean[]};
export type Action = "enter"|"cancel"|"touch"|"paste"|"back"|"space"|"digit"|"candidate"|"prev"|"next"|"spell"|"mode"|"centerExact";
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
export function transition(old:State,frame:Frame,enabled:boolean,busy=false,allowDigit=false,allowCandidate=false):State{
  const neutral=frame.left===4&&frame.right===4&&frame.buttons.every(b=>!b);
  if(!enabled)return {armed:false,buttons:frame.buttons.slice(),action:null};
  if(busy&&!old.armed)return {armed:false,buttons:frame.buttons.slice(),action:null};
  if(!old.armed)return {armed:neutral,buttons:frame.buttons.slice(),action:null};
  const pressed=frame.buttons.map((b,i)=>b&&!old.buttons[i]);
  const count=pressed.filter(Boolean).length;
  const map:Partial<Record<number,Action>>={0:"enter",1:"cancel",2:"touch",3:"paste",4:"back",5:"space",6:"digit",7:"candidate",10:"centerExact",12:"prev",13:"next",14:"spell",15:"mode"};
  const index=pressed.findIndex(Boolean);
  const action=count===1?map[index]??null:null;
  return {armed:true,buttons:frame.buttons.slice(),action:busy&&!(allowDigit&&action==="digit")&&!(allowCandidate&&action==="candidate")?null:action};
}

// Rime can return 16 candidates in one page. Each visual bank maps nine positions,
// center first, and never sends an index outside the current engine page.
const candidateOrder=[1,2,3,4,0,5,6,7,8];
export function candidateIndex(bank:number,position:number,count:number):number|undefined {
  if(!Number.isInteger(bank)||bank<0||!Number.isInteger(position)||position<0||position>8)return;
  const index=bank*9+candidateOrder[position];return index<count?index:undefined;
}
export function bankStep(bank:number,count:number,page:number,lastPage:boolean,step:-1|1):{bank:number;command?:"prev"|"next";tail?:boolean}{
  const last=Math.max(0,Math.ceil(count/9)-1);
  if(step===1){if(bank<last)return {bank:bank+1};if(!lastPage)return {bank:0,command:"next"};}
  else {if(bank>0)return {bank:bank-1};if(page>0)return {bank:0,command:"prev",tail:true};}
  return {bank};
}

export type DirectMode="中文"|"英文"|"数字"|"符号";
export const inputModes:readonly DirectMode[]=["中文","英文","数字","符号"];
export function literalGroups(mode:DirectMode,upper:boolean,symbols:string):string[]{
  if(mode==="英文")return ["","abc","def","ghi","jkl","mno","pqrs","tuv","wxyz"].map(v=>upper?v.toUpperCase():v);
  if(mode==="数字")return ["10","2","3","4","5","6","7","8","9"];
  if(mode==="符号"){const chars=Array.from(symbols);return Array.from({length:9},(_,i)=>chars.slice(i*4,i*4+4).join(""));}
  return Array(9).fill("");
}

export const modeHoldMs=380;
export function modeAfter(language:"中文"|"英文",numeric:boolean,elapsed:number):{language:"中文"|"英文";numeric:boolean}{
  if(elapsed>=modeHoldMs)return {language,numeric:!numeric};
  return numeric?{language,numeric:false}:{language:language==="中文"?"英文":"中文",numeric:false};
}
export function exactSlots(group:string):string[]{const a=Array.from(group);return ["",a[1]??"","",a[0]??"","",a[2]??"","",a[3]??"",""];}
