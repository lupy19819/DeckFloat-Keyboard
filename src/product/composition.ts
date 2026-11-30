import { emptyContext } from "./t9.ts";
import type { Context, Ime, KeypadMode } from "./t9.ts";

// Owned by the keyboard coordinator; DOM views only borrow it. A transfer
// is in memory, never written to settings or diagnostics.
export class CompositionSession {
  token?: string;
  startupOwner?: string;
  live=true;
  generation=0;
  clearComposition=false;
  queue:Promise<void>=Promise.resolve();
  pending=0;
  context:Context=emptyContext;
  notice="";
  pendingText="";
  mode:KeypadMode={mode:"中",mainMode:"中",uppercase:false,symbolPage:0};
  notify?:()=>void;
  fail?:(reason:"submit"|"input")=>void;
  constructor(readonly ime:Ime) {}
  close(warm=false) {
    if(!this.live) return;
    this.live=false; this.generation++;
    this.notify=undefined;this.fail=undefined;
    this.context=emptyContext;this.pendingText="";this.notice="";
    const token=this.token,owner=this.startupOwner;
    this.token=undefined;this.startupOwner=undefined;
    if(token) return this.ime.close(token,warm);
    if(owner) return this.ime.cancel(owner);
  }
}
