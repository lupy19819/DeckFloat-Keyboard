// Normalize the Steam client controller-state stream to the existing standard gamepad model.
// Steam's controller state uses signed 16-bit sticks (positive Y up) and Valve button masks.
// References: docsForSteamClientAPI Input.md; SDL hidapi steam controller state masks.
// The browser API remains a compatibility fallback, not the SteamOS primary input source.
export type PadFrame={id:string;axes:number[];buttons:boolean[]};
export type SteamInputSource={
  RegisterForControllerStateChanges?:(callback:(changes:unknown)=>void)=>{unregister():void}|undefined;
};
const masks=[0x80,0x20,0x40,0x10,0x08,0x04,0x02,0x01,0x1000,0x4000,0x400000,0,0x100,0x800,0x400,0x200,0x2000];
export function steamFrame(value:unknown):PadFrame|undefined{
  if(!value||typeof value!=="object")return;
  const s=value as Record<string,unknown>;
  const index=s.unControllerIndex,mask=s.ulButtons;
  if(typeof index!=="number"||!Number.isInteger(index)||index<0||typeof mask!=="number"||!Number.isInteger(mask))return;
  const raw=[s.sLeftStickX,s.sLeftStickY,s.sRightStickX,s.sRightStickY];
  if(!raw.every(x=>typeof x==="number"&&Number.isFinite(x)&&x>=-32768&&x<=32767))return;
  const axes=(raw as number[]).map((x,i)=>Math.max(-1,Math.min(1,x/32767))*(i%2?-1:1));
  const buttons=masks.map(bit=>!!(mask&bit));
  return {id:"steam:"+index,axes,buttons};
}
export function browserFrames(win:Window):PadFrame[]{
  try{return Array.from(win.navigator.getGamepads?.()??[]).filter((g):g is Gamepad=>!!g&&g.connected&&g.mapping==="standard"&&g.axes.length>=4&&g.buttons.length>=16).map(g=>({id:"browser:"+g.index+":"+g.id,axes:Array.from(g.axes).slice(0,4),buttons:Array.from(g.buttons,b=>b.pressed||b.value>=.65)}));}catch{return [];}
}
export function controllerSource(win:Window,signal:AbortSignal,input?:SteamInputSource){
  let pending:PadFrame[]=[],latest:PadFrame|undefined,invalid=false,registered=false,closed=false,source:"steam"|"browser"|undefined;
  const started=win.performance.now();
  let registration:{unregister():void}|undefined;
  if(typeof input?.RegisterForControllerStateChanges==="function"){
    try{
      registration=input.RegisterForControllerStateChanges(changes=>{
        if(closed||signal.aborted||source==="browser")return;
        if(!Array.isArray(changes)) {invalid=true;return;}
        for(const change of changes){
          const frame=steamFrame(change);
          if(!frame){invalid=true;continue;}
          // Never blend reports from different controllers into one gesture.
          if(latest&&latest.id!==frame.id){invalid=true;continue;}
          latest=frame;
          if(pending.length>=128){pending=[];invalid=true;continue;}
          pending.push(frame);
        }
      });
      registered=!!registration&&typeof registration.unregister==="function";
    }catch{}
  }
  signal.addEventListener("abort",()=>{closed=true;pending=[];latest=undefined;try{registration?.unregister();}catch{}},{once:true});
  return {
    reset(){pending=[];latest=undefined;invalid=false;source=undefined;},
    poll():{frames:PadFrame[];status:"steam"|"browser"|"waiting"|"multiple"|"invalid"|"missing"}{
      if(invalid){
        invalid=false;pending=[];latest=undefined;source=undefined;
        // A broken native stream must not starve a working browser controller.
        // The source ID changes, so the view disarms and requires neutral before input.
        const pads=browserFrames(win);
        if(pads.length===1){source="browser";return {frames:pads,status:"browser"};}
        return {frames:[],status:pads.length>1?"multiple":"invalid"};
      }
      if(source!=="browser"&&latest){source="steam";const frames=pending;pending=[];return {frames:frames.length?frames:[latest],status:"steam"};}
      if(registered&&source!=="browser"&&win.performance.now()-started<1200)return {frames:[],status:"waiting"};
      const pads=browserFrames(win);
      if(pads.length===1){source="browser";return {frames:pads,status:"browser"};}
      if(source==="browser")source=undefined;
      return {frames:[],status:pads.length>1?"multiple":registered?"waiting":"missing"};
    }
  };
}
