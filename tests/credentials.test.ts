import { strict as assert } from "node:assert";
import { test } from "node:test";
import { importCredential } from "../src/product/credentials.ts";
const fake="github_pat_"+"a".repeat(82);
test("only encrypted credential crosses RPC; decrypt actual RSA-OAEP ciphertext",async()=>{
  const keys=await crypto.subtle.generateKey({name:"RSA-OAEP",modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:"SHA-256"},true,["encrypt","decrypt"]);
  const pub=Buffer.from(await crypto.subtle.exportKey("spki",keys.publicKey)).toString("base64");
  let calls=0;
  const result=await importCredential(" "+fake+" ",crypto,async()=>({status:"ready",id:"test",publicKey:pub}),async(id,encrypted)=>{
    calls++;assert.equal(id,"test");assert.equal(encrypted.length,344);assert.ok(!encrypted.includes(fake));
    const data=await crypto.subtle.decrypt({name:"RSA-OAEP"},keys.privateKey,Buffer.from(encrypted,"base64"));
    assert.equal(new TextDecoder().decode(data),fake);return {status:"saved"};
  });
  assert.equal(result.status,"saved");assert.equal(calls,1);
});
test("no plaintext fallback when secure crypto unavailable or key malformed",async()=>{
  let calls=0;
  const begin=async()=>{calls++;return {status:"ready",id:"x",publicKey:"bad"}};
  const save=async()=>{throw Error("must not send")};
  assert.equal((await importCredential(fake,undefined,begin,save)).status,"crypto");
  assert.equal((await importCredential("ghp_wrong",crypto,begin,save)).status,"format");
  assert.equal(calls,0);
  assert.equal((await importCredential(fake,crypto,begin,save)).status,"encrypt");
});
test("credential failures preserve safe stage codes; no raw error leaks",async()=>{
  const blocked=async()=>{throw Error(fake)};
  for(const status of ["environment","openssl_missing","openssl_timeout","openssl_keygen"]) {
    assert.deepEqual(await importCredential(fake,crypto,async()=>({status}),blocked),{status});
  }
  assert.deepEqual(await importCredential(fake,crypto,blocked,blocked),{status:"begin_rpc"});
  assert.deepEqual(await importCredential(fake,crypto,async()=>({status:fake}),blocked),{status:"begin_response"});
  const keys=await crypto.subtle.generateKey({name:"RSA-OAEP",modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:"SHA-256"},true,["encrypt","decrypt"]);
  const publicKey=Buffer.from(await crypto.subtle.exportKey("spki",keys.publicKey)).toString("base64");
  const begin=async()=>({status:"ready",id:"test",publicKey});
  for(const status of ["decrypt","storage","permissions","network","auth","rate","expired","net_cert","net_tls","net_dns","net_timeout","net_connect","net_proxy","net_http","net_response"]) {
    assert.deepEqual(await importCredential(fake,crypto,begin,async()=>({status})),{status});
  }
  assert.deepEqual(await importCredential(fake,crypto,begin,blocked),{status:"save_rpc"});
  assert.deepEqual(await importCredential(fake,crypto,begin,async()=>({status:fake})),{status:"save_response"});
});
