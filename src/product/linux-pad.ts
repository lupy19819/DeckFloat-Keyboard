import type {PadFrame} from "./controller-source.ts";
export type LinuxPadReply={status:string;reset?:boolean;frames?:PadFrame[];counts?:number[]};
export type LinuxPadRpc={start(token:string):Promise<LinuxPadReply>;poll(token:string):Promise<LinuxPadReply>;close(token:string):Promise<unknown>};
// RPC only while an active, focused controller keyboard exists. Backend owns a short lease.
export function linuxPadSource(win:Window,signal:AbortSignal,rpc?:LinuxPadRpc){
  let token="",generation=0,timer:number|undefined,frames:PadFrame[]=[],last=0,ready=false,reset=false;
  let status="missing",counts:number[]=[];
  function stop(){
    generation++;if(timer!==undefined)win.clearTimeout(timer);timer=undefined;
    const previous=token;token="";frames=[];ready=false;reset=false;status="missing";
    if(previous&&rpc)void rpc.close(previous).catch(()=>{});
  }
  async function pump(id:string,epoch:number,first:boolean){
    if(!rpc||epoch!==generation||signal.aborted)return;
    try{
      const reply=await (first?rpc.start(id):rpc.poll(id));
      if(epoch!==generation||signal.aborted){if(first)void rpc.close(id).catch(()=>{});return;}
      status=reply.status;
      if(Array.isArray(reply.counts)&&reply.counts.length===4&&reply.counts.every(n=>Number.isSafeInteger(n)&&n>=0))counts=reply.counts;
      last=win.performance.now();
      if(reply.status==="ready"&&Array.isArray(reply.frames)&&reply.frames.length&&reply.frames.every(f=>typeof f.id==="string"&&f.axes?.length===4&&f.axes.every(a=>Number.isFinite(a)&&Math.abs(a)<=1)&&f.buttons?.length===17&&f.buttons.every(b=>typeof b==="boolean"))){
        if(reply.reset||frames.length+reply.frames.length>128){frames=[];reset=true;}
        frames.push(...reply.frames);ready=true;
      }else{frames=[];ready=false;reset=true;}
      timer=win.setTimeout(()=>void pump(id,epoch,reply.status==="stale"),reply.status==="stale"?100:25);
    }catch{
      if(epoch!==generation)return;
      frames=[];ready=false;reset=true;status="error";
      timer=win.setTimeout(()=>void pump(id,epoch,true),500);
    }
  }
  signal.addEventListener("abort",stop,{once:true});
  return {
    active(value:boolean){
      if(!rpc||signal.aborted)return;
      if(!value){if(token)stop();return;}
      if(token)return;
      token=Array.from(win.crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,"0")).join("");
      const epoch=++generation;void pump(token,epoch,true);
    },
    take(){
      if(win.performance.now()-last>750){ready=false;frames=[];reset=true;}
      const out={ready,reset,frames,status,counts};frames=[];reset=false;return out;
    }
  };
}
