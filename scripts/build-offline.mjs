// Reproducible offline fallback. Reuses RC.1's unmodified Decky API 1.1.3 bridge.
// No network, node runtime dependency, or replacement of Decky/Steam runtime globals.
import ts from 'typescript';
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)), '..');
function files(dir) {return readdirSync(join(root,dir),{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(posix.join(dir,e.name)):/\.tsx?$/.test(e.name)?[posix.join(dir,e.name)]:[]);}
export function compileModules({entry=true}={}) {
 const sections=[]; let output=''; let lines=0;
 function append(s){output+=s; lines+=(s.match(/\n/g)||[]).length;}
 if(entry) {
  const prefix=readFileSync(join(root,'scripts/decky-bridge-rc1.js'),'utf8'); append(prefix);
 }
 append(`const __dfModules = Object.create(null);\nconst __dfCache = Object.create(null);\nfunction __dfRequire(id) {\n  if (id === '@decky/api') return { callable, definePlugin, openFilePicker };\n  if (id === '@decky/ui') return DFL;\n  if (id === 'react') return SP_REACT;\n  if (id === 'react/jsx-runtime') return SP_JSX;\n  if (__dfCache[id]) return __dfCache[id].exports;\n  if (!__dfModules[id]) throw new Error('Missing DeckFloat module: '+id);\n  const m={exports:{}}; __dfCache[id]=m; __dfModules[id](m,m.exports); return m.exports;\n}\n`);
 for(const file of files('src').sort()) {
  if(!entry && file==='src/index.tsx') continue;
  const code=readFileSync(join(root,file),'utf8');
  const compiled=ts.transpileModule(code,{fileName:file,reportDiagnostics:true,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,sourceMap:true,inlineSources:true,esModuleInterop:false}});
  const failures=(compiled.diagnostics||[]).filter(d=>d.category===ts.DiagnosticCategory.Error);
  if(failures.length) throw new Error(ts.formatDiagnosticsWithColorAndContext(failures,{getCurrentDirectory:()=>root,getCanonicalFileName:x=>x,getNewLine:()=>"\n"}));
  const mapping={}; for(const match of compiled.outputText.matchAll(/require\("([^"\n]+)"\)/g)) {
   const spec=match[1]; mapping[spec]=spec.startsWith('.')?posix.normalize(posix.join(posix.dirname(file),spec)):spec;
  }
  append(`__dfModules[${JSON.stringify(file)}] = function(module,exports) {\nconst require = name => __dfRequire((${JSON.stringify(mapping)})[name]);\n`);
  const map=JSON.parse(compiled.sourceMapText); map.sources=[`decky://decky/plugin/DeckFloat%20Keyboard%20M0/${file}`]; delete map.sourceRoot;
  sections.push({offset:{line:lines,column:0},map});
  append(compiled.outputText.replace(/\/\/# sourceMappingURL=.*(?:\n|$)/,'')+'\n};\n');
 }
 if(entry) append(`const index = __dfRequire('src/index.tsx').default;\nexport { index as default };\n//# sourceMappingURL=index.js.map\n`);
 else append('window.__dfRequire = __dfRequire;\n');
 return {output,map:{version:3,file:'index.js',sections}};
}
if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const {output,map}=compileModules(); mkdirSync(join(root,'dist'),{recursive:true}); writeFileSync(join(root,'dist/index.js'),output); writeFileSync(join(root,'dist/index.js.map'),JSON.stringify(map)); console.log('PASS offline build:',map.sections.length,'project modules');
}
