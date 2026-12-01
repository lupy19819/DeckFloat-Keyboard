import test from "node:test";
import assert from "node:assert/strict";
import {direction,transition} from "../src/product/controller-core.ts";
import type {State} from "../src/product/controller-core.ts";
const frame=(left=4,right=4,...held:number[])=>({left,right,buttons:Array.from({length:17},(_,i)=>held.includes(i))});
const initial=():State=>({armed:false,buttons:[],action:null});
test("nine spatial positions",()=>{for(const [x,y,n] of [[-1,-1,0],[0,-1,1],[1,-1,2],[-1,0,3],[0,0,4],[1,0,5],[-1,1,6],[0,1,7],[1,1,8]])assert.equal(direction(x,y,4),n);});
test("radial hysteresis and invalid axis",()=>{assert.equal(direction(.5,0,4),4);assert.equal(direction(.5,0,5),5);assert.equal(direction(.3,0,5),4);assert.equal(direction(NaN,0,5),4);});
test("held triggers do not commit on entry, neutral arms",()=>{let s=transition(initial(),frame(4,4,6),true);assert.equal(s.armed,false);s=transition(s,frame(),true);assert.equal(s.armed,true);s=transition(s,frame(5,4,6),true);assert.equal(s.action,"digit");s=transition(s,frame(5,4,6),true);assert.equal(s.action,null);});
test("same direction repeats without recenter after busy",()=>{let s=transition(initial(),frame(),true);s=transition(s,frame(5,4,6),true);assert.equal(s.action,"digit");s=transition(s,frame(5,4),true,true);assert.equal(s.action,null);s=transition(s,frame(5,4,6),true);assert.equal(s.action,"digit");});
test("busy candidate selection not replayed",()=>{let s=transition(initial(),frame(),true);s=transition(s,frame(4,1,7),true,true);assert.equal(s.action,null);s=transition(s,frame(4,1,7),true);assert.equal(s.action,null);s=transition(s,frame(4,1),true);s=transition(s,frame(4,1,7),true);assert.equal(s.action,"candidate");});
test("simultaneous presses and disabled state do not commit",()=>{let s=transition(initial(),frame(),true);s=transition(s,frame(4,4,6,7),true);assert.equal(s.action,null);s=transition(s,frame(4,4,0),false);assert.equal(s.armed,false);s=transition(s,frame(4,4,0),true);assert.equal(s.action,null);});

test("legacy settings unchanged; controller opt-in persisted and invalid mode ignored",async()=>{const {defaults,loadSettings,saveSettings}=await import("../src/product/settings.ts");let raw="";const storage={getItem:()=>raw,setItem:(_k:string,v:string)=>{raw=v}};const legacy={...defaults,enabled:true,layout:"t9" as const};saveSettings(storage,legacy);assert.deepEqual(loadSettings(storage),legacy);saveSettings(storage,{...legacy,interaction:"controller"});assert.equal(loadSettings(storage).interaction,"controller");saveSettings(storage,{...legacy,layout:"native",interaction:"controller"});assert.equal(loadSettings(storage).interaction,undefined);});
