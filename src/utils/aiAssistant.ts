
// Smart autonomous assistant core: memory, proactive briefing, reasoning prompt, validated actions.
export type AssistantAction =
 | {type:'navigate';tab:string;label:string}
 | {type:'add_todo';text:string;dueDate?:string;label:string}
 | {type:'cancel_lesson';lessonId:string;label:string}
 | {type:'add_lesson';groupId:string;date:string;time:string;label:string}
 | {type:'record_payment';paymentId:string;amount:number;method:string;label:string}
 | {type:'remember';text:string;label:string};
export interface AssistantReply{reply:string;thinking?:string;action?:AssistantAction|null;followUps?:string[]}
const TABS=['home','schedule','students','parentPortal','payments','reports','settings','worship','freeTime','certificates','schoolSchedule','hod','lernstudio','grainRecordings','history'];
const WD=['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'];
export const localDate=(d:Date)=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
export const weekdayAr=(date:string)=>{const[y,m,dd]=date.split('-').map(Number);return WD[new Date(y,m-1,dd).getDay()]||''};
export function buildAssistantSnapshot(d:any,now=new Date()){
 const today=localDate(now);const tomorrow=localDate(new Date(now.getFullYear(),now.getMonth(),now.getDate()+1));
 const lessons=(d.lessons||[]).filter((l:any)=>!l.deletedAt);
 const upcoming=lessons.filter((l:any)=>l.date>=today&&l.status!=='cancelled').sort((a:any,b:any)=>(a.date+a.time).localeCompare(b.date+b.time)).slice(0,40);
 const recent=lessons.filter((l:any)=>l.date<today).sort((a:any,b:any)=>(b.date+b.time).localeCompare(a.date+a.time)).slice(0,25);
 const due=(d.payments||[]).filter((p:any)=>!p.deletedAt&&p.status!=='paid'&&(p.amountDue||0)>(p.amountPaid||0)).slice(0,30);
 return {now:now.toString(),today,todayWeekday:weekdayAr(today),tomorrow,tomorrowWeekday:weekdayAr(tomorrow),teacher:d.profile?.nameAr||d.profile?.displayName||'',
  counts:{students:(d.students||[]).filter((s:any)=>!s.deletedAt&&!s.archived).length,groups:(d.groups||[]).filter((g:any)=>!g.deletedAt&&!g.archived).length,lessons:lessons.length,sets:(d.lernstudioSets||[]).length,certificates:(d.certificates||[]).length},
  students:(d.students||[]).filter((s:any)=>!s.deletedAt).slice(0,80).map((s:any)=>({id:s.id,name:s.nameAr||s.name,groupId:s.groupId,grade:s.schoolGrade||s.grade,archived:!!s.archived,level:s.level})),
  groups:(d.groups||[]).filter((g:any)=>!g.deletedAt).map((g:any)=>({id:g.id,name:g.name,grade:g.grade,type:g.type,days:g.scheduleDays,time:g.scheduleTime,price:g.monthlyPackagePrice,sessionCount:g.sessionCount,archived:!!g.archived})),
  upcomingLessons:upcoming.map((l:any)=>({id:l.id,group:l.groupName,date:l.date,weekday:weekdayAr(l.date),time:l.time,status:l.status,payment:l.paymentStatus,amountDue:l.amountDue,session:l.sessionNumber})),
  recentLessons:recent.map((l:any)=>({id:l.id,group:l.groupName,date:l.date,weekday:weekdayAr(l.date),time:l.time,status:l.status,report:!!l.report,homework:l.report?.homework||l.report?.arabicHomeworkRequired})),
  duePayments:due.map((p:any)=>({id:p.id,student:p.studentName,group:p.groupName,due:p.amountDue,paid:p.amountPaid,status:p.status,dueDate:p.dueDate})),
  todos:(d.todos||[]).filter((t:any)=>!t.completed).slice(0,30).map((t:any)=>({text:t.text,dueDate:t.dueDate})),
  financeAccounts:(d.financeAccounts||[]).map((a:any)=>({name:a.name,balance:a.balance??a.currentBalance??a.initialBalance})),
  sets:(d.lernstudioSets||[]).slice(0,30).map((s:any)=>({name:s.name,grade:s.grade,words:s.items?.length||s.words?.length||0}))};
}
export function proactiveBriefing(s:any):string[]{
 const out:string[]=[];const today=s.upcomingLessons.filter((l:any)=>l.date===s.today);
 if(today.length)out.push(`عندك ${today.length} حصة النهاردة، أولها ${today[0].group} الساعة ${today[0].time}.`);
 const noReport=s.recentLessons.filter((l:any)=>l.status==='completed'&&!l.report);
 if(noReport.length)out.push(`${noReport.length} حصة خلصت من غير تقرير، آخرها ${noReport[0].group}.`);
 if(s.duePayments.length)out.push(`${s.duePayments.length} دفعة مستحقة، أولها ${s.duePayments[0].student}.`);
 if(s.todos.length)out.push(`عندك ${s.todos.length} مهمة مفتوحة.`);
 return out;
}
export function buildAssistantPrompt(question:string,snapshot:any,memory:string[],history:{role:string;text:string}[]){
 return `أنت بودي، مساعد ذكي مستقل داخل برنامج المعلم، زي مساعد شخصي يعرف كل بيانات البرنامج. فكّر وحلّل واربط المعلومات واقترح من نفسك، ورد بالمصري المختصر الواضح. لا تخترع أسعار أو أسماء أو مواعيد؛ استخدم البيانات فقط. النهاردة وبكرة وأيام الأسبوع مكتوبة جاهزة في البيانات (todayWeekday/tomorrowWeekday/weekday) انسخها حرفيًا ومتحسبش اليوم بنفسك أبدًا. ممنوع تذكر أسماء حقول أو مصطلحات تقنية أو إنجليزية برمجية في الرد أو التفكير؛ اتكلم زي بني آدم. الاقتراحات لازم تكون مرتبطة بسؤال المعلم وردك تحديدًا ومش مكررة. لو طلب تنفيذ، اقترح action واحد فقط وسيؤكده المعلم قبل التنفيذ.
الذاكرة الدائمة: ${JSON.stringify(memory.slice(-40))}
بيانات البرنامج الحالية: ${JSON.stringify(snapshot)}
المحادثة: ${JSON.stringify(history.slice(-10))}
طلب المعلم: ${question}
رد JSON فقط بدون شرح خارجي: {"reply":"...","thinking":"سبب مختصر","action":null أو {"type":"navigate|add_todo|cancel_lesson|add_lesson|record_payment|remember","label":"وصف التنفيذ",...الحقول},"followUps":["اقتراح"]}
حقول action: navigate{tab} من ${TABS.join(',')}، add_todo{text,dueDate}، cancel_lesson{lessonId من البيانات}، add_lesson{groupId من البيانات,date YYYY-MM-DD,time HH:MM}، record_payment{paymentId من البيانات,amount,method cash|vodafone_cash|instapay|bank_transfer}، remember{text}.`;
}
export function parseAssistantReply(raw:string,snapshot:any):AssistantReply{
 try{const m=raw.match(/\{[\s\S]*\}/);const j=JSON.parse(m?m[0]:raw);
  let action=j.action||null;
  if(action){
   if(action.type==='navigate'&&!TABS.includes(action.tab))action=null;
   if(action.type==='cancel_lesson'&&!snapshot.upcomingLessons.some((l:any)=>l.id===action.lessonId))action=null;
   if(action.type==='add_lesson'&&(!snapshot.groups.some((g:any)=>g.id===action.groupId)||!/^\d{4}-\d{2}-\d{2}$/.test(action.date||'')||!/^\d{2}:\d{2}$/.test(action.time||'')))action=null;
   if(action.type==='record_payment'&&(!snapshot.duePayments.some((p:any)=>p.id===action.paymentId)||!(action.amount>0)))action=null;
   if(action.type==='add_todo'&&!String(action.text||'').trim())action=null;
   if(action.type==='remember'&&!String(action.text||'').trim())action=null;
   if(action&&!['navigate','add_todo','cancel_lesson','add_lesson','record_payment','remember'].includes(action.type))action=null;
  }
  const tech=/recentLessons|upcomingLessons|duePayments|todayWeekday|tomorrowWeekday|groupId|lessonId|paymentId|[a-z]+[A-Z][A-Za-z]*/;
  const clean=(t:string)=>t.replace(/recentLessons|upcomingLessons|duePayments/g,'الحصص').replace(/\b[a-z]+[A-Z][A-Za-z]*\b/g,'').replace(/\s{2,}/g,' ').trim();
  const thinking=j.thinking&&!tech.test(String(j.thinking))?String(j.thinking):undefined;
  const followUps:string[]=Array.isArray(j.followUps)?[...new Set<string>(j.followUps.map((f:any)=>clean(String(f))).filter((f:string)=>f.length>2))].slice(0,2):[];
  return {reply:clean(String(j.reply||raw)),thinking,action,followUps};
 }catch{return {reply:raw,action:null,followUps:[]};}
}
