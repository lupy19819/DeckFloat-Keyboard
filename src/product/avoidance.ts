export type Rect = { left: number; top: number; width: number; height: number };
export function overlaps(a: Rect,b: Rect) {
  return a.left < b.left+b.width && a.left+a.width > b.left && a.top < b.top+b.height && a.top+a.height > b.top;
}
// Preserve the saved rectangle unless an actual collision occurs. Choose the
// nearest legal horizontal position; shrink only when no full-size slot exists.
export function avoidSidebars(base: Rect, viewport: {width:number;height:number}, blocks: Rect[], minimum: {width:number;height:number}, gap=8): Rect {
  const hits=blocks.filter(b=>b.top < base.top+base.height && b.top+b.height > base.top);
  if (!hits.some(b=>overlaps(base,b))) return base;
  let slots=[{left:0,right:viewport.width}];
  for (const b of hits) {
    const left=Math.max(0,b.left-gap),right=Math.min(viewport.width,b.left+b.width+gap);
    slots=slots.flatMap(s=>right<=s.left||left>=s.right?[s]:[
      ...(left>s.left?[{left:s.left,right:left}]:[]),
      ...(right<s.right?[{left:right,right:s.right}]:[])
    ]);
  }
  const options=slots.filter(s=>s.right-s.left>=Math.min(minimum.width,viewport.width)).map(s=>{
    const width=Math.min(base.width,s.right-s.left);
    return {...base,width,left:Math.max(s.left,Math.min(base.left,s.right-width))};
  });
  options.sort((a,b)=>b.width-a.width || Math.abs(a.left-base.left)-Math.abs(b.left-base.left));
  return options[0]??base;
}
