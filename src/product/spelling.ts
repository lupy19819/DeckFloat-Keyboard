// Syllable inventory and order derived from the bundled rime-ice 8105 dictionary.
// The runtime remains the authoritative candidate/word decoder; no words are hardcoded.
const syllables = ["de", "shi", "yi", "ji", "wo", "ta", "you", "zai", "zhi", "ren", "li", "zhe", "ge", "zi", "zhei", "qi", "xiang", "wei", "di", "da", "dao", "lai", "jiu", "zhong", "shang", "qing", "shen", "jian", "ye", "xiao", "ma", "huo", "guo", "na", "hui", "shuo", "mei", "jing", "xi", "he", "nei", "er", "wu", "sheng", "dan", "yao", "yu", "hai", "fang", "jin", "xia", "en", "si", "shou", "hou", "qu", "eng", "jie", "hao", "ba", "yan", "xing", "fu", "kan", "jia", "zuo", "hua", "dui", "ran", "tian", "yuan", "dei", "bu", "zhang", "xie", "chang", "cheng", "xian", "fa", "qian", "bei", "zhu", "zheng", "ming", "a", "lian", "jiao", "gong", "bian", "an", "liang", "chu", "dian", "yin", "ru", "ci", "wen", "xin", "wang", "dong", "tou", "shu", "bi", "zhen", "tong", "gan", "duo", "ying", "hu", "wan", "mian", "fan", "ju", "hen", "ke", "guan", "yang", "jiang", "kai", "ban", "xue", "yong", "jue", "bao", "cai", "le", "feng", "ting", "ling", "fen", "bai", "lao", "suo", "dang", "dai", "fei", "nan", "xu", "bing", "gao", "nian", "gu", "o", "mo", "la", "shan", "zhao", "mu", "liu", "ding", "shai", "zui", "tai", "cong", "shui", "lu", "ti", "que", "chi", "quan", "nv", "san", "ya", "zhan", "zou", "rang", "sui", "ben", "gei", "hang", "du", "tu", "deng", "huan", "yue", "shao", "man", "guang", "su", "ai", "kou", "zen", "han", "kong", "luo", "chen", "qiang", "gen", "chuan", "zu", "yun", "kuai", "qin", "gai", "wai", "tiao", "lin", "lei", "tan", "ping", "mi", "huang", "gui", "zao", "qie", "se", "ni", "e", "bie", "zhou", "chao", "duan", "cha", "hong", "zong", "gang", "qiu", "long", "ri", "xiu", "zhuan", "geng", "bo", "ku", "zhuang", "sha", "biao", "che", "meng", "chong", "pai", "tao", "dou", "xiong", "she", "hei", "xuan", "song", "ze", "po", "gou", "pa", "rong", "pi", "men", "diao", "pian", "bang", "suan", "mao", "tuo", "mang", "te", "tui", "kuang", "hun", "leng", "xun", "wa", "pao", "qiao", "jun", "mai", "lan", "guai", "shuang", "lun", "nao", "lv", "min", "can", "chan", "ruo", "lang", "shei", "chuang", "ceng", "cao", "pu", "cuo", "chou", "lou", "pin", "pang", "cun", "pei", "ha", "chun", "dun", "nu", "liao", "nai", "zhuo", "zhun", "pan", "piao", "nong", "tang", "peng", "re", "luan", "tie", "miao", "tuan", "lie", "shun", "zan", "heng", "cang", "ce", "zha", "juan", "mou", "niang", "kao", "zhui", "ning", "qun", "sun", "niu", "ken", "ao", "kang", "reng", "gua", "rou", "sai", "nin", "ka", "huai", "cui", "kui", "shuai", "fo", "ou", "die", "fou", "chui", "lve", "teng", "kun", "rao", "sao", "cu", "rui", "kuo", "sang", "mie", "zun", "kuan", "bin", "gun", "nuo", "zhai", "zeng", "ruan", "sa", "sou", "sen", "niao", "kua", "zang", "qiong", "chai", "diu", "ne", "ca", "za", "nie", "pen", "tun", "beng", "shua", "zei", "zhua", "nuan", "ga", "zuan", "jiong", "run", "ang", "cou", "weng", "keng", "cuan", "pie", "seng", "nang", "nen", "neng", "yo", "chuai", "zhuai", "chuo", "nve", "miu", "shuan", "cen", "pou", "qia", "tei", "me", "lo", "cei", "dia", "ei", "nou", "kei", "lia", "den", "chua", "biang", "fiao", "rua"] as readonly string[];
const groups = ["abc", "def", "ghi", "jkl", "mno", "pqrs", "tuv", "wxyz"];
export function digitCode(text: string) {
  return Array.from(text, char => { const index = groups.findIndex(group => group.includes(char)); return index < 0 ? char : String(index + 2); }).join("");
}
export type SpellOption = { label: string; command: string; expanded: boolean };
export function spellingOptions(preedit: string): SpellOption[] {
  // Rime inserts spaces for inferred segmentation. Never replay partially selected Chinese text.
  const raw = preedit.toLowerCase().replace(/\s/g, "");
  if (!raw || raw.length > 48 || !/^[a-z2-9']+$/.test(raw)) return [];
  const start = raw.search(/[2-9]/);
  if (start < 0) return [];
  const tail = raw.slice(start);
  const run = tail.match(/^[2-9]+/)![0];
  const prefix = raw.slice(0,start).replace(/'+$/, "");
  const seen = new Set<string>();
  const options: SpellOption[] = [];
  function add(label: string, consumed: number, expanded = false) {
    const suffix = tail.slice(consumed).replace(/^'+/, "");
    const spelling = [prefix, label, suffix].filter(Boolean).join("'");
    if (seen.has(label) || spelling.length > 64) return;
    seen.add(label);
    options.push({label, command: "spell " + spelling, expanded});
  }
  // Complete syllables matching typed digits, then abbreviated initials, then initial-only expansions.
  for (const py of syllables) {
    const code = digitCode(py);
    if (run.startsWith(code)) add(py, code.length);
  }
  for (const ch of groups[Number(run[0])-2]) add(ch, 1);
  for (const py of ["zh", "ch", "sh"]) if (run.startsWith(digitCode(py))) add(py, 2);
  // Expand a one-digit abbreviation into a precise syllable (e.g. 44 -> ge'4 -> ge'ge).
  for (const py of syllables) if (digitCode(py).startsWith(run[0])) add(py, 1, true);
  // Common short full-syllable interpretations first for abbreviated codes; exact matches retain priority.
  if (run.length > 1 || prefix) options.sort((a,b) => {
    const rank = (o: SpellOption) => !o.expanded && o.label.length > 1 ? 0 : o.expanded && o.label.length === 2 ? 1 : !o.expanded ? 2 : 3;
    return rank(a)-rank(b);
  });
  return options;
}
