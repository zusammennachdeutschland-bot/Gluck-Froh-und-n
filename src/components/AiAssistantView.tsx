
import React,{useMemo,useRef,useState} from 'react';
import {Sparkles,Send,Check,X,Brain,Lightbulb} from 'lucide-react';
import {useApp} from '../context/AppContext';
import {generateAiText} from '../services/aiLogicService';
import {buildAssistantSnapshot,buildAssistantPrompt,parseAssistantReply,proactiveBriefing,type AssistantAction} from '../utils/aiAssistant';
const MEM='gluck_assistant_memory';const HIST='gluck_assistant_history';
const load=(k:string,f:any)=>{try{return JSON.parse(localStorage.getItem(k)||'')??f}catch{return f}};
export const AiAssistantView:React.FC=()=>{
 const app:any=useApp();const [msgs,setMsgs]=useState<any[]>(()=>load(HIST,[]));const [input,setInput]=useState('');const [busy,setBusy]=useState(false);const [pending,setPending]=useState<AssistantAction|null>(null);const [memory,setMemory]=useState<string[]>(()=>load(MEM,[]));
 const snapshot=useMemo(()=>buildAssistantSnapshot(app),[app.students,app.groups,app.lessons,app.payments,app.todos]);
 const brief=useMemo(()=>proactiveBriefing(snapshot),[snapshot]);
 const save=(m:any[])=>{setMsgs(m);try{localStorage.setItem(HIST,JSON.stringify(m.slice(-40)))}catch{}};
 const ask=async(q:string)=>{if(!q.trim()||busy)return;setBusy(true);const next=[...msgs,{role:'user',text:q}];save(next);setInput('');
  try{const raw=await generateAiText(buildAssistantPrompt(q,snapshot,memory,next));const r=parseAssistantReply(raw,snapshot);
   save([...next,{role:'assistant',text:r.reply,thinking:r.thinking,followUps:r.followUps}]);if(r.action)setPending(r.action);
  }catch(e:any){save([...next,{role:'assistant',text:e?.message?.includes('quota')||e?.name?.includes('Quota')?'حصة جيميناي المجانية خلصت دلوقتي، جرب بعدين.':'معرفتش أوصل لجيميناي، اتأكد من النت وتسجيل الدخول وجرب تاني.'}]);}
  setBusy(false);};
 const execute=()=>{if(!pending)return;const a:any=pending;
  if(a.type==='navigate')app.setActiveTab(a.tab);
  if(a.type==='add_todo')app.addTodo(a.text,{dueDate:a.dueDate});
  if(a.type==='cancel_lesson')app.cancelLesson(a.lessonId);
  if(a.type==='add_lesson'){const g=app.groups.find((x:any)=>x.id===a.groupId);if(g)app.addLesson({groupId:g.id,groupName:g.name,title:g.name,date:a.date,time:a.time,durationMinutes:g.durationMinutes||60,type:g.type,grade:g.grade,status:'scheduled',paymentStatus:'pending',amountDue:0,amountPaid:0});}
  if(a.type==='record_payment')app.recordPayment(a.paymentId,a.amount,a.method||'cash');
  if(a.type==='remember'){const m=[...memory,a.text].slice(-60);setMemory(m);try{localStorage.setItem(MEM,JSON.stringify(m))}catch{}}
  save([...msgs,{role:'assistant',text:`تمام، نفذت: ${a.label||a.type}`}]);setPending(null);};
 const chips=['إيه أهم حاجة النهاردة؟','مين عليه فلوس؟','حضرلي حصة بكرة','اكتب تقرير آخر حصة','إيه اللي ناقص أتابعه؟'];
 return <div dir="rtl" className="max-w-3xl mx-auto space-y-2 pb-4">
  <div className="flex items-center gap-2 px-1"><Sparkles className="w-5 h-5 text-primary"/><h2 className="font-black">المساعد الذكي</h2><span className="text-[11px] text-text-muted">عارف بيانات البرنامج • ذاكرة {memory.length}</span></div>
  {brief.length>0&&<div className="rounded-2xl bg-primary/10 p-3 space-y-1">{brief.map((b,i)=><p key={i} className="text-sm flex gap-1"><Lightbulb className="w-4 h-4 shrink-0 text-primary"/>{b}</p>)}</div>}
  <div className="flex flex-wrap gap-1">{chips.map(c=><button key={c} onClick={()=>ask(c)} className="text-xs px-2 py-1 rounded-full bg-surface border border-surface-border">{c}</button>)}</div>
  <div className="space-y-2 min-h-[40vh]">{msgs.map((m,i)=><div key={i} className={m.role==='user'?'flex justify-start':'flex justify-end'}><div className={`max-w-[88%] rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap ${m.role==='user'?'bg-primary text-white':'bg-surface border border-surface-border'}`}>{m.text}{m.thinking&&<p className="mt-1 text-[11px] opacity-70 flex gap-1"><Brain className="w-3 h-3"/>{m.thinking}</p>}{m.followUps?.map((f:string)=><button key={f} onClick={()=>ask(f)} className="block mt-1 text-xs text-primary underline">{f}</button>)}</div></div>)}
  {busy&&<p className="text-sm text-text-muted animate-pulse">بيفكر ويراجع بيانات البرنامج…</p>}</div>
  {pending&&<div className="rounded-2xl border-2 border-primary p-3 bg-surface"><p className="font-bold text-sm">أنفذ ده؟</p><p className="text-sm">{(pending as any).label||pending.type}</p><div className="flex gap-1 mt-2"><button onClick={execute} className="flex-1 h-9 rounded-xl bg-primary text-white font-bold flex items-center justify-center gap-1"><Check className="w-4 h-4"/>نفذ</button><button onClick={()=>setPending(null)} className="flex-1 h-9 rounded-xl border border-surface-border font-bold flex items-center justify-center gap-1"><X className="w-4 h-4"/>لأ</button></div></div>}
  <div className="sticky bottom-20 flex gap-1"><input value={input} onChange={e=>setInput(e.target.value)} onKeyDown={e=>e.key==='Enter'&&ask(input)} placeholder="اسأل أو اطلب أي حاجة…" className="flex-1 h-11 rounded-2xl bg-surface border border-surface-border px-3 text-sm outline-none"/><button onClick={()=>ask(input)} disabled={busy} className="w-11 h-11 rounded-2xl bg-primary text-white flex items-center justify-center disabled:opacity-50"><Send className="w-5 h-5 -scale-x-100"/></button></div>
 </div>;};
