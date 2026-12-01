import { englishBuckets } from "./english-words.ts";
export const englishGroups=["","abc","def","ghi","jkl","mno","pqrs","tuv","wxyz"];
const codeOf=(c:string)=>"22233344455566677778889999"[c.charCodeAt(0)-97]??"";
type Entry={word:string;code:string};
const cache=new Map<string,Entry[]>();
function index(key:string):Entry[]{
  const existing=cache.get(key);if(existing)return existing;
  const list=(englishBuckets[key]??"").split(" ").filter(Boolean).map(word=>({word,code:Array.from(word,codeOf).join("")}));
  cache.set(key,list);return list;
}
export function predictEnglish(sequence:string,limit=90):string[]{
  if(!/^[2-9a-z]{1,48}$/.test(sequence))return [];
  const first=/[2-9]/.test(sequence[0])?sequence[0]:codeOf(sequence[0]);
  const exact:string[]=[],prefix:string[]=[];
  for(const {word,code} of index(first)){
    if(word.length<sequence.length)continue;
    let match=true;
    for(let i=0;i<sequence.length;i++){const c=sequence[i];if(c!==word[i]&&c!==code[i]){match=false;break;}}
    if(!match)continue;
    if(word.length===sequence.length){if(exact.length<limit)exact.push(word);}
    else if(prefix.length<limit)prefix.push(word);
    if(exact.length>=limit)break;
  }
  return exact.concat(prefix).slice(0,limit);
}
