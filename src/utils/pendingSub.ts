import { useEffect } from 'react';
/** Pending sub-tab intent: Boody navigation writes {tab,sub,at} to
 * sessionStorage + fires 'gluck-pending-sub'. A view already mounted
 * (e.g. Settings) consumes it via the event; a view mounting later
 * consumes it on mount. Intents older than 30s are dropped. */
export function usePendingSub(tab:string, apply:(sub:string)=>void, valid:string[]){
  useEffect(()=>{
    const clearGlobals=(forTab:string)=>{
      // One-shot globals must not leak into a later manual visit:
      // settings category + worship section ride alongside the sub.
      try{ if(forTab==='settings')delete (window as any).__glueckPendingSettingsCategory; }catch{}
      try{ if(forTab==='worship')sessionStorage.removeItem('gluck.worship.openSection'); }catch{}
    };
    const consume=()=>{
      try{ const raw=sessionStorage.getItem('gluck_pending_sub'); if(!raw)return;
        const v=JSON.parse(raw);
        if(Date.now()-v.at>30000){sessionStorage.removeItem('gluck_pending_sub');clearGlobals(v.tab);return;}
        if(v.tab!==tab)return;
        sessionStorage.removeItem('gluck_pending_sub'); clearGlobals(tab);
        if(valid.includes(v.sub))apply(v.sub);
      }catch{}
    };
    consume(); window.addEventListener('gluck-pending-sub',consume);
    return ()=>window.removeEventListener('gluck-pending-sub',consume);
  },[tab]);
}
export function requestPendingSub(tab:string, sub:string){
  try{sessionStorage.setItem('gluck_pending_sub',JSON.stringify({tab,sub,at:Date.now()}))}catch{}
  window.dispatchEvent(new CustomEvent('gluck-pending-sub',{detail:{tab,sub}}));
}
