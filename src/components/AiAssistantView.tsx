import React,{useEffect,useMemo,useRef,useState} from 'react';
import {Send,Check,X,Lightbulb} from 'lucide-react';
import {useApp} from '../context/AppContext';
import {generateAiText} from '../services/aiLogicService';
import {buildAssistantSnapshot,buildAssistantPrompt,parseAssistantReply,proactiveBriefing,type AssistantAction} from '../utils/aiAssistant';
const MEM='gluck_assistant_memory';const HIST='gluck_assistant_history';
const load=(k:string,f:any)=>{try{return JSON.parse(localStorage.getItem(k)||'')??f}catch{return f}};
// Flying character: little winged owl-bot, pure SVG in theme colours, bobbing + wing flap.
const Character:React.FC<{busy?:boolean}>=({busy})=>(
 <svg viewBox="0 0 64 64" className="w-12 h-12 drop-shadow-lg" aria-hidden="true">
  <style>{`@keyframes gluckFlap{0%,100%{transform:rotate(0deg)}50%{transform:rotate(-28deg)}}@keyframes gluckFlapR{0%,100%{transform:rotate(0deg)}50%{transform:rotate(28deg)}}.gwL{transform-origin:18px 34px;animation:gluckFlap .7s ease-in-out infinite}.gwR{transform-origin:46px 34px;animation:gluckFlapR .7s ease-in-out infinite}`}</style>
  <ellipse className="gwL" cx="13" cy="36" rx="10" ry="5" fill="var(--primary)" opacity=".55"/>
  <ellipse className="gwR" cx="51" cy="36" rx="10" ry="5" fill="var(--primary)" opacity=".55"/>
  <circle cx="32" cy="32" r="17" fill="var(--primary)"/>
  <circle cx="32" cy="35" r="12.5" fill="var(--color-surface,#fff)"/>
  <circle cx="26.5" cy="31" r="3.4" fill="#1f2937"/><circle cx="37.5" cy="31" r="3.4" fill="#1f2937"/>
  <circle cx="27.6" cy="29.8" r="1.1" fill="#fff"/><circle cx="38.6" cy="29.8" r="1.1" fill="#fff"/>
  <path d="M29 37 Q32 40 35 37" stroke="#1f2937" strokeWidth="1.8" fill="none" strokeLinecap="round"/>
  <path d="M32 15 L32 9" stroke="var(--primary)" strokeWidth="2.4" strokeLinecap="round"/>
  <circle cx="32" cy="7.5" r="3" fill={busy?'#f59e0b':'#facc15'}/>
  <ellipse cx="25" cy="50" rx="3.4" ry="2" fill="#f59e0b"/><ellipse cx="39" cy="50" rx="3.4" ry="2" fill="#f59e0b"/>
 </svg>);
export const AiAssistantView:React.FC=()=>{
 const app:any=useApp();const [open,setOpen]=useState(false);
 const [msgs,setMsgs]=useState<any[]>(()=>load(HIST,[]));const [input,setInput]=useState('');const [busy,setBusy]=useState(false);const [pending,setPending]=useState<AssistantAction|null>(null);const [memory,setMemory]=useState<string[]>(()=>load(MEM,[]));
 const scrollRef=useRef<HTMLDivElement>(null);
 const snapshot=useMemo(()=>buildAssistantSnapshot(app),[app.students,app.groups,app.lessons,app.payments,app.todos]);
 const brief=useMemo(()=>proactiveBriefing(snapshot),[snapshot]);
 useEffect(()=>{const el=scrollRef.current;if(el)el.scrollTop=el.scrollHeight;},[msgs,busy,open,pending]);
 const save=(m:any[])=>{setMsgs(m);try{localStorage.setItem(HIST,JSON.stringify(m.slice(-40)))}catch{}};
 const ask=async(q:string)=>{if(!q.trim()||busy)return;setBusy(true);const next=[...msgs,{role:'user',text:q}];save(next);setInput('');
  try{const raw=await generateAiText(buildAssistantPrompt(q,snapshot,memory,next));const r=parseAssistantReply(raw,snapshot);
   save([...next,{role:'assistant',text:r.reply,followUps:r.followUps}]);if(r.action)setPending(r.action);
  }catch(e:any){save([...next,{role:'assistant',text:e?.message?.includes('quota')||e?.name?.includes('Quota')?'حصة جيميناي المجانية خلصت دلوقتي، جرب بعدين.':'معرفتش أوصل لجيميناي، اتأكد من النت وتسجيل الدخول وجرب تاني.'}]);}
  setBusy(false);};
 const execute=()=>{if(!pending)return;const a:any=pending;
  if(a.type==='navigate'){app.setActiveTab(a.tab);setOpen(false);}
  if(a.type==='add_todo')app.addTodo(a.text,{dueDate:a.dueDate});
  if(a.type==='cancel_lesson')app.cancelLesson(a.lessonId);
  if(a.type==='add_lesson'){const g=app.groups.find((x:any)=>x.id===a.groupId);if(g)app.addLesson({groupId:g.id,groupName:g.name,title:g.name,date:a.date,time:a.time,durationMinutes:g.durationMinutes||60,type:g.type,grade:g.grade,status:'scheduled',paymentStatus:'pending',amountDue:0,amountPaid:0});}
  if(a.type==='record_payment')app.recordPayment(a.paymentId,a.amount,a.method||'cash');
  if(a.type==='remember'){const m=[...memory,a.text].slice(-60);setMemory(m);try{localStorage.setItem(MEM,JSON.stringify(m))}catch{}}
  save([...msgs,{role:'assistant',text:`تمام، نفذت: ${a.label||a.type}`}]);setPending(null);};
 const chips=['إيه أهم حاجة النهاردة؟','مين عليه فلوس؟','حضرلي حصة بكرة','إيه اللي ناقص أتابعه؟'];
 return <>
  <style>{`@keyframes gluckFloat{0%,100%{transform:translateY(0) rotate(-2deg)}50%{transform:translateY(-9px) rotate(2deg)}}`}</style>
  {!open&&<button onClick={()=>setOpen(true)} aria-label="بودي" title="بودي"
    className="fixed z-40 bottom-24 end-3 w-14 h-14 rounded-full bg-surface/90 backdrop-blur border border-surface-border shadow-xl flex items-center justify-center active:scale-95 transition-transform"
    style={{animation:'gluckFloat 2.6s ease-in-out infinite'}}>
    <Character busy={busy}/>
    {brief.length>0&&<span className="absolute -top-0.5 -start-0.5 min-w-5 h-5 px-1 rounded-full bg-primary text-white text-[11px] font-black flex items-center justify-center">{brief.length}</span>}
  </button>}
  {open&&<div dir="rtl" className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
   <div className="absolute inset-0 bg-black/45" onClick={()=>setOpen(false)}/>
   <div className="relative w-full sm:max-w-lg h-[86dvh] sm:h-[78dvh] bg-background rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden">
    <div className="shrink-0 flex items-center gap-2 px-3 py-2 border-b border-surface-border bg-surface">
     <span style={{animation:'gluckFloat 2.6s ease-in-out infinite'}} className="inline-flex"><Character busy={busy}/></span>
     <div className="flex-1 min-w-0"><p className="font-black text-sm leading-tight">بودي</p><p className="text-[11px] text-text-muted leading-tight">عارف بيانات البرنامج • ذاكرة {memory.length}</p></div>
     <button onClick={()=>setOpen(false)} aria-label="إغلاق" className="w-9 h-9 rounded-full border border-surface-border flex items-center justify-center"><X className="w-4 h-4"/></button>
    </div>
    <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto px-3 py-2 space-y-2">
     {brief.length>0&&<div className="rounded-2xl bg-primary/10 p-2.5 space-y-1">{brief.map((b,i)=><p key={i} className="text-[13px] flex gap-1"><Lightbulb className="w-4 h-4 shrink-0 text-primary"/>{b}</p>)}</div>}
     <div className="flex flex-wrap gap-1">{chips.map(c=><button key={c} onClick={()=>ask(c)} className="text-xs px-2 py-1 rounded-full bg-surface border border-surface-border">{c}</button>)}</div>
     {msgs.map((m,i)=><div key={i} className={m.role==='user'?'flex justify-start':'flex justify-end'}><div className={`max-w-[88%] rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap ${m.role==='user'?'bg-primary text-white':'bg-surface border border-surface-border'}`}>{m.text}{m.followUps?.map((f:string)=><button key={f} onClick={()=>ask(f)} className="block mt-1 text-xs text-primary underline text-start">{f}</button>)}</div></div>)}
     {busy&&<p className="text-sm text-text-muted animate-pulse">بيفكر…</p>}
     {pending&&<div className="rounded-2xl border-2 border-primary p-3 bg-surface"><p className="font-bold text-sm">أنفذ ده؟</p><p className="text-sm">{(pending as any).label||pending.type}</p><div className="flex gap-1 mt-2"><button onClick={execute} className="flex-1 h-9 rounded-xl bg-primary text-white font-bold flex items-center justify-center gap-1"><Check className="w-4 h-4"/>نفذ</button><button onClick={()=>setPending(null)} className="flex-1 h-9 rounded-xl border border-surface-border font-bold flex items-center justify-center gap-1"><X className="w-4 h-4"/>لأ</button></div></div>}
    </div>
    <div className="shrink-0 flex gap-1 p-2 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))] border-t border-surface-border bg-surface">
     <input value={input} onChange={e=>setInput(e.target.value)} onKeyDown={e=>e.key==='Enter'&&ask(input)} placeholder="اسأل أو اطلب أي حاجة…" className="flex-1 min-w-0 h-11 rounded-2xl bg-background border border-surface-border px-3 text-sm outline-none"/>
     <button onClick={()=>ask(input)} disabled={busy} aria-label="إرسال" className="w-11 h-11 shrink-0 rounded-2xl bg-primary text-white flex items-center justify-center disabled:opacity-50"><Send className="w-5 h-5 -scale-x-100"/></button>
    </div>
   </div>
  </div>}
 </>;};
