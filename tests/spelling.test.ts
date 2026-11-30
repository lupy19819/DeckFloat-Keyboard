import assert from "node:assert/strict";
import { test } from "node:test";
import { digitCode, spellingOptions } from "../src/product/spelling.ts";

test("44 offers abbreviated initials and explicit syllable expansions",()=>{
  const options=spellingOptions("4 4");
  assert.equal(options.find(x=>x.label==="g")?.command,"spell g'4");
  assert.equal(options.find(x=>x.label==="ge")?.command,"spell ge'4");
  assert.equal(options.find(x=>x.label==="ge")?.expanded,true);
  assert.equal(spellingOptions("ge'4").find(x=>x.label==="ge")?.command,"spell ge'ge");
});
test("exact full syllables preserve the unresolved numeric suffix",()=>{
  const options=spellingOptions("43 43");
  assert.equal(digitCode("gege"),"4343");
  assert.equal(options.find(x=>x.label==="ge")?.command,"spell ge'43");
  assert.equal(options.find(x=>x.label==="he")?.expanded,false);
  assert.equal(spellingOptions("ge'43").find(x=>x.label==="ge")?.command,"spell ge'ge");
});
test("partial commits, literal content and completed locks do not replay",()=>{
  for(const value of ["","ge'ge","你 426","123", "0", "4".repeat(49)]) assert.deepEqual(spellingOptions(value),[]);
});
test("all generated spelling commands are bounded and unique",()=>{
  for(const digit of "23456789"){
    const options=spellingOptions(digit.repeat(20));
    assert.equal(new Set(options.map(x=>x.label)).size,options.length);
    assert.ok(options.every(x=>/^spell [a-z2-9']{1,64}$/.test(x.command)));
  }
});
test("common short alternatives are reachable in the first visible rail rows",()=>{
  assert.deepEqual(spellingOptions("4 4").slice(0,2).map(x=>x.label),["ge","he"]);
  assert.equal(spellingOptions("ge'4")[0].label,"ge");
});
