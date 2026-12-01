// Normalize the Steam client controller-state stream to the existing standard gamepad model.
// Steam's controller state uses signed 16-bit sticks (positive Y up) and Valve button masks.
// References: docsForSteamClientAPI Input.md; SDL hidapi steam controller state masks.
// The browser API remains a compatibility fallback, not the SteamOS primary input source.
export type PadFrame={id:string;axes:number[];buttons:boolean[];time?:number;seq?:number};
export type SteamInputSource={
  RegisterForControllerStateChanges?:(callback:(changes:unknown)=>void)=>{unregister():void}|undefined;
};
const masks=[0x80,0x20,0x40,0x10,0x08,0x04,0x02,0x01,0x1000,0x4000,0x400000,0x4000000,0x100,0x800,0x400,0x200,0x2000];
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
  let started=win.performance.now(),generation=0;
  let registration:{unregister():void}|undefined;
  // The keyboard can live in a separate CEF window. Prefer its own SteamClient.
  let candidates:SteamInputSource[]=[],nextCandidate=0,attemptedAt=win.performance.now(),failed=0;
  function discover(){
    let local:SteamInputSource|undefined;
    try{local=(win as Window & {SteamClient?:{Input?:SteamInputSource}}).SteamClient?.Input;}catch{}
    candidates=[...new Set([local,input])].filter((s):s is SteamInputSource=>!!s&&typeof s.RegisterForControllerStateChanges==="function");
    nextCandidate=0;failed=0;attemptedAt=win.performance.now();
  }
  function unsubscribe(){
    generation++;registered=false;
    try{registration?.unregister();}catch{}
    registration=undefined;
  }
  function subscribeNext(){
    unsubscribe();pending=[];latest=undefined;invalid=false;
    while(!closed&&!signal.aborted&&nextCandidate<candidates.length){
      const client=candidates[nextCandidate++],token=++generation;
      started=win.performance.now();
      try{
        registration=client.RegisterForControllerStateChanges!(changes=>{
          if(closed||signal.aborted||token!==generation||source==="browser")return;
          if(!Array.isArray(changes)){invalid=true;return;}
          for(const change of changes){
            const frame=steamFrame(change);
            if(!frame){invalid=true;continue;}
            if(latest&&latest.id!==frame.id){invalid=true;continue;}
            latest=frame;
            if(pending.length>=128){pending=[];invalid=true;continue;}
            pending.push(frame);
          }
        });
        if(registration&&typeof registration.unregister==="function"){registered=true;return;}
      }catch{}
      failed++;unsubscribe();pending=[];latest=undefined;invalid=false;
    }
  }
  discover();subscribeNext();
  signal.addEventListener("abort",()=>{closed=true;pending=[];latest=undefined;unsubscribe();},{once:true});
  return {
    reset(){pending=[];latest=undefined;invalid=false;source=undefined;},
    poll():{frames:PadFrame[];status:"steam"|"browser"|"waiting"|"multiple"|"invalid"|"missing"|"unmapped"|"registrationFailed"}{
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
      if(source!=="browser"&&nextCandidate<candidates.length){
        subscribeNext();
        if(latest&&!invalid){source="steam";const frames=pending;pending=[];return {frames:frames.length?frames:[latest],status:"steam"};}
        if(registered)return {frames:[],status:"waiting"};
      }
      const pads=browserFrames(win);
      if(pads.length===1){source="browser";return {frames:pads,status:"browser"};}
      if(source==="browser")source=undefined;
      if(pads.length>1)return {frames:[],status:"multiple"};
      // SteamClient may be injected after the panel has mounted. Retry only
      // while there is no usable source; keep the last live subscription intact.
      if(!registered&&win.performance.now()-attemptedAt>=3000){
        discover();subscribeNext();
        if(latest&&!invalid){source="steam";const frames=pending;pending=[];return {frames:frames.length?frames:[latest],status:"steam"};}
      }
      if(registered)return {frames:[],status:"waiting"};
      let raw=false;
      try{raw=Array.from(win.navigator.getGamepads?.()??[]).some(p=>!!p&&p.connected);}catch{}
      return {frames:[],status:raw?"unmapped":failed?"registrationFailed":"missing"};
    }
  };
}
