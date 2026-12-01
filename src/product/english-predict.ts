import { englishWords } from "./english-words.ts";
export const englishGroups=["","abc","def","ghi","jkl","mno","pqrs","tuv","wxyz"];
const codeOf=(c:string)=>String(englishGroups.findIndex(g=>g.includes(c))+1);
type Entry={word:string;code:string};
let buckets:Map<string,Entry[]>|undefined;
function index(){
  if(buckets)return buckets;
  buckets=new Map();
  for(const word of englishWords.split(" ")){
    const code=Array.from(word,codeOf).join("");
    const key=code[0];const list=buckets.get(key)??[];
    if(!buckets.has(key))buckets.set(key,list);
    list.push({word,code});
  }
  return buckets;
}
export function predictEnglish(sequence:string,limit=90):string[]{
  if(!/^[2-9a-z]{1,48}$/.test(sequence))return [];
  const first=/[2-9]/.test(sequence[0])?sequence[0]:codeOf(sequence[0]);
  const exact:string[]=[],prefix:string[]=[];
  for(const {word,code} of index().get(first)??[]){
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
