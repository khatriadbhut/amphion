import { move, resize, type Layout } from '../shared/layout/index.js';

/** Builder controls travel over the original private port, never window messages. */
export function builderControls(send: (message: unknown) => void) {
  let layout: Layout | undefined;
  let cleanup: (() => void)[] = [];
  const report = (event: string, value: unknown) => send({ amphion: 1, kind: 'report', event, value });
  const clear = () => { for (const fn of cleanup.splice(0)) fn(); };
  const draw = () => {
    clear(); if (!layout) return;
    const grid = document.querySelector<HTMLElement>('.k-grid-squares'); if (!grid) return;
    const unit = (grid.clientWidth + 16) / 48;
    for (const el of grid.querySelectorAll<HTMLElement>('[data-area]')) {
      const id = el.dataset.area!; if (!layout.placed[id]) continue;
      const title = document.createElement('button'), handle = document.createElement('button');
      title.textContent = `Move ${id.replaceAll('_', ' ')}`; title.setAttribute('aria-label', title.textContent);
      handle.innerHTML = '<svg width=14 height=14 viewBox="0 0 24 24" fill=none stroke=currentColor stroke-width=1.6><path d="M6 18L18 6M6 10v8h8M10 6h8v8"/></svg>'; handle.setAttribute('aria-label', `Resize ${id.replaceAll('_', ' ')}`);
      title.type = handle.type = 'button';
      title.style.cssText = 'position:absolute;left:6px;top:6px;z-index:100;cursor:grab;background:#ececee;color:#09090a;border:1px solid #f2a24b;border-radius:6px;padding:5px 8px;font:12px system-ui;touch-action:none';
      handle.style.cssText = 'position:absolute;right:0;bottom:0;z-index:100;cursor:nwse-resize;background:#ececee;color:#09090a;border:1px solid #f2a24b;border-radius:6px;padding:5px 8px;touch-action:none';
      const oldOutline=el.style.outline; el.style.outline='1px dashed #f2a24b';
      el.append(title,handle); cleanup.push(()=>{title.remove();handle.remove();el.style.outline=oldOutline;});
      const apply = (result: ReturnType<typeof move>) => {
        if (!result.ok) { report('arrange_error', result.message); return; }
        layout = result.layout;
        const p=layout.placed[id];el.style.left=`${p.x*unit}px`;el.style.top=`${p.y*unit}px`;el.style.width=`${p.w*unit-16}px`;el.style.height=`${p.h*unit-16}px`;
        report('arranged', layout);
      };
      for (const [button, sizing] of [[title,false],[handle,true]] as const) {
        button.onpointerdown=e=>{
          e.preventDefault();e.stopPropagation();button.setPointerCapture(e.pointerId);
          const startX=e.clientX,startY=e.clientY, p={...layout!.placed[id]};
          const translate=(e:PointerEvent)=>{
            const dx=Math.round((e.clientX-startX)/unit),dy=Math.round((e.clientY-startY)/unit);
            button.style.transform=`translate(${dx*unit}px,${dy*unit}px)`;
            return sizing?resize(layout!,id,{w:p.w+dx,h:p.h+dy},{fine:true}):move(layout!,id,{x:p.x+dx,y:p.y+dy},{fine:true});
          };
          button.onpointermove=e=>{translate(e);};
          button.onpointerup=e=>{button.onpointermove=null;button.onpointerup=null;button.style.transform='';apply(translate(e));button.style.transform='';};
          button.onpointercancel=()=>{button.onpointermove=null;button.onpointerup=null;button.style.transform='';};
        };
        button.onkeydown=e=>{
          const delta:Record<string,[number,number]>={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};const d=delta[e.key];if(!d)return;
          e.preventDefault();const p=layout!.placed[id];apply(sizing?resize(layout!,id,{w:p.w+d[0],h:p.h+d[1]},{fine:true}):move(layout!,id,{x:p.x+d[0],y:p.y+d[1]},{fine:true}));
        };
      }
    }
  };
  return (msg: any) => {
    if (msg.action === 'highlight' && typeof msg.id === 'string' && /^[a-z][a-z0-9_]{0,47}$/.test(msg.id)) {
      const el = document.querySelector<HTMLElement>(`[data-area="${msg.id}"]`); if (!el) return;
      el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'instant' : 'smooth' });
      const old = el.style.outline; el.style.outline = '2px solid #f2a24b'; setTimeout(() => { el.style.outline = old; }, 2400);
    }
    if (msg.action === 'arrange') {
      layout = msg.layout?.placed && Array.isArray(msg.layout.order) ? structuredClone(msg.layout) : undefined;
      draw();
    }
  };
}
