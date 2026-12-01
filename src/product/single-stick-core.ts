// Proposed one-stick controller interaction. Pure navigation/intent policy;
// platform input routing, rendering and IME submission are deliberately separate.
export type NavDirection="left"|"right"|"up"|"down";
export type Surface="text"|"expanded"|"digits"|"symbols"|"alphabet"|"menu"|"refine";
export type Physical="A"|"B"|"X"|"Y"|"LB"|"RB"|"LT"|"RT";
export type Intent="confirm"|"backspace"|"return"|"space"|"confirmSpace"|"enter"|"code"|"language"|"panel"|"refine"|"menu"|"retry"|"none";
export type IntentContext={surface:Surface;composing:boolean;english:boolean;busy:boolean;waiting:boolean;canContinueCode:boolean;spellFocused:boolean};
export function resolveSingleStickIntent(button:Physical,c:IntentContext):Intent{
  if(c.busy)return button==="LT"&&c.surface==="text"&&c.canContinueCode&&!c.waiting?"code":"none";
  if(c.waiting)return button==="A"?"retry":button==="B"?"backspace":"none";
  if(c.surface==="menu"||c.surface==="expanded"){
    return button==="A"?"confirm":button==="B"?"return":"none";
  }
  if(c.surface!=="text"){
    if(button==="A")return "confirm";
    if(button==="B")return "backspace";
    if(button==="Y")return "return";
    if(c.surface==="refine")return "none";
    if(button==="RB")return "space";
    if(button==="RT")return "enter";
    return "none";
  }
  switch(button){
    case "A":return c.composing?"confirm":"none";
    case "B":return "backspace";
    case "LT":return "code";
    case "RB":return c.spellFocused?"none":c.composing?"confirmSpace":"space";
    case "RT":return c.composing?"none":"enter";
    case "X":return c.composing?"none":"language";
    case "Y":return c.composing?(c.english?"refine":"none"):"panel";
    case "LB":return "menu";
  }
}
// Navigation uses stable engine-local indices. Returning a page command never
// authorizes a selection; the recipient and new page must be verified first.
export type CandidateNav={index:number;command?:"prev"|"next";tail?:boolean};
export function candidateMove(index:number,count:number,page:number,lastPage:boolean,delta:number):CandidateNav{
  if(!Number.isInteger(count)||count<=0)return {index:0};
  const at=Math.max(0,Math.min(count-1,Math.trunc(index)));
  const next=at+delta;
  if(next>=count&&!lastPage)return {index:0,command:"next"};
  if(next<0&&page>0)return {index:0,command:"prev",tail:true};
  return {index:Math.max(0,Math.min(count-1,next))};
}
// Grid navigation works for 10 digits, 26 letters, variable symbol menus and
// partially filled final rows. No wrapping or phantom blank targets.
export function gridMove(index:number,count:number,columns:number,dir:NavDirection):number{
  if(!Number.isInteger(count)||count<=0||!Number.isInteger(columns)||columns<=0)return 0;
  const i=Math.max(0,Math.min(count-1,Math.trunc(index)));
  const row=Math.floor(i/columns),col=i%columns;
  if(dir==="left")return col>0?i-1:i;
  if(dir==="right")return col<columns-1&&i+1<count?i+1:i;
  if(dir==="up")return row>0?i-columns:i;
  const nextRow=(row+1)*columns;
  return nextRow<count?Math.min(count-1,nextRow+col):i;
}
// Explicit identity, not rank alone. Any asynchronous engine generation or
// recipient change invalidates a previously highlighted candidate.
export type CandidateTicket={recipient:number;generation:number;page:number;index:number;label:string};
export function canConfirmCandidate(ticket:CandidateTicket,current:CandidateTicket):boolean{
  return ticket.recipient===current.recipient&&ticket.generation===current.generation&&
    ticket.page===current.page&&ticket.index===current.index&&ticket.label===current.label;
}

// QWERTY rows are not ten-column chunks: preserve the familiar staggered
// letter order and keep Shift reachable without creating phantom keys.
export const qwertyRows=[10,9,7] as const;
export function alphabetMove(index:number,dir:NavDirection,shift:boolean):number{
  const lengths=shift?[10,9,8]:[10,9,7],starts=[0,10,19];
  const i=Math.max(0,Math.min(shift?26:25,Math.trunc(index)));
  const row=i>=19?2:i>=10?1:0,col=i-starts[row];
  if(dir==="left")return starts[row]+Math.max(0,col-1);
  if(dir==="right")return starts[row]+Math.min(lengths[row]-1,col+1);
  const r=Math.max(0,Math.min(2,row+(dir==="up"?-1:1)));
  return starts[r]+Math.min(col,lengths[r]-1);
}
