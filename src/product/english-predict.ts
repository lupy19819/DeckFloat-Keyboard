import { englishBuckets } from "./english-words.ts";
export const englishGroups=["","abc","def","ghi","jkl","mno","pqrs","tuv","wxyz"];
const codeOf=(c:string)=>"22233344455566677778889999"[c.charCodeAt(0)-97]??"";
type Entry={word:string;code:string;frequency:number;logFrequency:number};
const cache=new Map<string,Entry[]>();
function index(key:string):Entry[]{
  const existing=cache.get(key);if(existing)return existing;
  const list=(englishBuckets[key]??"").split(" ").filter(Boolean).map(token=>{
    const [word,raw]=token.split(":");const frequency=Number(raw);
    return {word,code:Array.from(word,codeOf).join(""),frequency,logFrequency:Math.log2(frequency)};
  });
  cache.set(key,list);return list;
}
export function predictEnglish(sequence:string,limit=90):string[]{
  if(!/^[2-9a-z]{1,48}$/.test(sequence)||!Number.isFinite(limit)||limit<1)return [];
  const n=Math.min(90,Math.floor(limit));
  const first=/[2-9]/.test(sequence[0])?sequence[0]:codeOf(sequence[0]);
  const results:{entry:Entry;score:number}[]=[];
  for(const entry of index(first)){
    const {word,code,logFrequency}=entry;if(word.length<sequence.length)continue;
    let match=true;
    for(let i=0;i<sequence.length;i++){const c=sequence[i];if(c!==word[i]&&c!==code[i]){match=false;break;}}
    if(!match)continue;
    // Fourfold bonus for complete words, gentle length cost for completions.
    // Rare short tokens no longer automatically outrank frequent useful prefixes.
    const remaining=word.length-sequence.length;
    const score=logFrequency+(remaining===0?2:-Math.min(2,remaining*.12));
    results.push({entry,score});
  }
  results.sort((a,b)=>b.score-a.score||b.entry.frequency-a.entry.frequency||a.entry.word.localeCompare(b.entry.word,"en"));
  return results.slice(0,n).map(x=>x.entry.word);
}
