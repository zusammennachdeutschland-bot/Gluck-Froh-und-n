import assert from 'node:assert';
import {buildAssistantSnapshot,parseAssistantReply,proactiveBriefing} from '../utils/aiAssistant';
const s=buildAssistantSnapshot({students:[{id:'s1',name:'جودي',groupId:'g1'}],groups:[{id:'g1',name:'Judy'}],lessons:[{id:'l1',groupName:'Judy',date:'2099-01-01',time:'22:00',status:'scheduled'}],payments:[{id:'p1',studentName:'جودي',amountDue:200,amountPaid:0,status:'pending'}],todos:[{text:'x'}]},new Date('2099-01-01T10:00:00Z'));
assert.equal(s.counts.students,1);assert.ok(proactiveBriefing(s).length>=2);
assert.equal(parseAssistantReply('{"reply":"تمام","action":{"type":"cancel_lesson","lessonId":"fake","label":"x"}}',s).action,null);
assert.equal(parseAssistantReply('{"reply":"تمام","action":{"type":"cancel_lesson","lessonId":"l1","label":"إلغاء"}}',s).action?.type,'cancel_lesson');
const fri=buildAssistantSnapshot({lessons:[{id:'l2',groupName:'Judy',date:'2026-12-19',time:'08:00',status:'scheduled'}]},new Date(2026,11,18,23,9));
assert.equal(fri.today,'2026-12-18');assert.equal(fri.todayWeekday,'الجمعة');assert.equal(fri.tomorrowWeekday,'السبت');assert.equal(fri.upcomingLessons[0].weekday,'السبت');
const leak=parseAssistantReply(JSON.stringify({reply:'عندك حصص',thinking:'استرجاع من recentLessons',followUps:['عرض جدول حصص النهاردة','عرض جدول حصص النهاردة','متابعة المدفوعات']}),fri);
assert.equal(leak.thinking,undefined);assert.equal(leak.followUps?.length,2);
console.log('aiAssistant ok');
// --- intelligence upgrade 2026-12-19 ---
import {classifyIntent,buildAssistantContext,relevantMemory,learnFromUserText,applyMemory,normalizeMemory,correctWeekdays,buildAssistantPrompt} from '../utils/aiAssistant';
const rich=buildAssistantSnapshot({
 students:[{id:'s1',name:'جودي',groupId:'g1'}],groups:[{id:'g1',name:'Judy'}],
 lessons:[
  {id:'l1',groupName:'Judy',date:'2026-12-19',time:'08:00',durationMinutes:60,status:'scheduled'},
  {id:'l2',groupName:'Judy',date:'2026-12-19',time:'11:00',durationMinutes:60,status:'scheduled'},
  {id:'l3',groupName:'Judy',date:'2026-12-17',time:'10:00',status:'completed'}],
 payments:[{id:'p1',studentName:'جودي',amountDue:500,amountPaid:200,status:'pending'}],
 todos:[{text:'قديمة',dueDate:'2026-12-01'}],
 homeworkAssignments:[{id:'h1',title:'واجب',groupName:'Judy',dueDate:'2026-12-20',isActive:true}],
 financeTransactions:[{id:'t1',type:'income',amount:1000,date:'2026-12-05'},{id:'t2',type:'expense',amount:300,date:'2026-12-06'}],
},new Date(2026,11,19,7,0));
assert.equal(rich.todayWeekday,'السبت');
assert.equal(rich.insights.todayCount,2);
assert.equal(rich.insights.dueTotal,300);
assert.equal(rich.insights.completedWithoutReport,1);
assert.equal(rich.insights.monthNet,700);
assert.ok(rich.insights.freeGapsToday.length===1);
assert.equal(classifyIntent('مين عليه فلوس؟'),'money');
assert.equal(classifyIntent('بكرة عندي إيه'),'schedule');
const ctx=buildAssistantContext('مين عليه فلوس؟',rich,normalizeMemory(['بيحب الشاي','جودي بتدفع فودافون كاش']),[]);
assert.ok(ctx.context.duePayments&&!ctx.context.upcomingLessons);
assert.equal(ctx.memory[0],'جودي بتدفع فودافون كاش');
assert.deepEqual(learnFromUserText('افتكر إن جودي بتتأخر'),{kind:'remember',text:'جودي بتتأخر'});
let mem=applyMemory([],'remember','جودي بتتأخر');mem=applyMemory(mem,'remember','جودي بتتأخر');
assert.equal(mem.length,1);mem=applyMemory(mem,'forget','جودي بتتأخر');assert.equal(mem.length,0);
assert.equal(correctWeekdays('بكرة الجمعة 2026-12-20',rich),'بكرة الأحد 2026-12-20');
const leak2=parseAssistantReply(JSON.stringify({reply:'شفت recentLessons و lessonId l_abc123456',followUps:[]}),rich);
assert.ok(!/recentLessons|lessonId|l_abc/.test(leak2.reply));
assert.equal(parseAssistantReply(JSON.stringify({reply:'تمام',action:{type:'record_payment',paymentId:'p1',amount:9999,label:'دفع'}}),rich).action,null);
const prompt=buildAssistantPrompt('بكرة عندي إيه',rich,[],[]);
assert.ok(prompt.includes('السبت')&&prompt.includes('متحسبش'));
console.log('aiAssistant intelligence ok');
// --- full plan stages 2026-12-19 ---
import {localInstantAnswer,assistantCacheKey,ambiguousNamesIn,inferMemoryKind} from '../utils/aiAssistant';
assert.ok(rich.studentProfiles[0].dueRemaining===300);
assert.ok(rich.recordings.missing.length>=1);
assert.equal(inferMemoryKind('تصحيح: جودي 10 بالليل'),'correction');
assert.equal(learnFromUserText('لا، الصح جودي 10 بالليل')?.kind,'remember');
assert.ok(localInstantAnswer('بكرة عندي إيه',rich)?.includes('الأحد'));
assert.ok(localInstantAnswer('مين عليه فلوس؟',rich)?.includes('300'));
assert.ok(assistantCacheKey('مين عليه فلوس؟',rich).includes('300'));
const amb=buildAssistantSnapshot({students:[{id:'a',name:'جودي محمود'},{id:'b',name:'جودي حسام'}]},new Date(2026,11,19));
assert.equal(ambiguousNamesIn('جودي عندها حصة امتى',amb).length,1);
const plan=parseAssistantReply(JSON.stringify({reply:'جهزت',draft:{kind:'parent_message',title:'رسالة',text:'أهلاً بحضرتك'},actions:[{type:'add_todo',text:'تابع',label:'إضافة مهمة'},{type:'reschedule_lesson',lessonId:'l1',date:'2026-12-20',time:'09:00',label:'تأجيل'}]}),rich);
assert.equal(plan.draft?.kind,'parent_message');assert.equal(plan.actions?.length,2);
console.log('aiAssistant full plan ok');
// --- change times + add students/groups 2026-12-19 ---
const act=(a:any)=>parseAssistantReply(JSON.stringify({reply:'تمام',actions:[a]}),rich).actions?.length;
assert.equal(act({type:'change_group_time',groupId:'g1',weekday:5,time:'22:00',label:'نقل جودي'}),1);
assert.equal(act({type:'change_group_time',groupId:'nope',weekday:5,time:'22:00',label:'x'}),0);
assert.equal(act({type:'change_group_time',groupId:'g1',weekday:9,time:'22:00',label:'x'}),0);
assert.equal(act({type:'change_group_time',groupId:'g1',weekday:5,time:'25:00',label:'x'}),0);
assert.equal(act({type:'add_student',name:'طالب جديد',groupId:'g1',label:'إضافة'}),1);
assert.equal(act({type:'add_student',name:'',label:'x'}),0);
assert.equal(act({type:'add_student',name:'طالب',groupId:'nope',label:'x'}),0);
assert.equal(act({type:'add_group',name:'مجموعة جديدة',days:[5,1],time:'18:00',sessionCount:8,label:'إنشاء'}),1);
assert.equal(act({type:'add_group',name:'مجموعة',days:[],time:'18:00',label:'x'}),0);
assert.equal(act({type:'add_group',name:'مجموعة',days:[5],time:'18:00',price:-5,label:'x'}),0);
assert.ok(buildAssistantPrompt('ضيف طالب',rich,[],[]).includes('change_group_time'));
console.log('aiAssistant actions ok');
assert.equal(act({type:'delete_student',studentId:'s1',label:'حذف'}),1);
assert.equal(act({type:'delete_student',studentId:'fake',label:'x'}),0);
assert.equal(act({type:'move_student',studentId:'s1',groupId:'g1',label:'نقل'}),1);
assert.equal(act({type:'archive_group',groupId:'g1',label:'أرشفة'}),1);
assert.equal(act({type:'add_finance',kind:'expense',amount:50,label:'مصروف'}),1);
assert.equal(act({type:'add_finance',kind:'expense',amount:-1,label:'x'}),0);
assert.ok(buildAssistantPrompt('احذف طالب',rich,[],[]).includes('صلاحية كاملة'));
console.log('aiAssistant full access ok');
// --- payment messages + soul/memory 2026-12-19 ---
import {isPaymentMessagesQuestion,looksLikePastedTransfer,summarizeDetectedTransfers,DEFAULT_BOODY_SOUL} from '../utils/aiAssistant';
assert.equal(isPaymentMessagesQuestion('مين دفع؟ اقرأ الرسائل'),true);
assert.equal(isPaymentMessagesQuestion('اقرأ الرسائل وقولي مين دفع'),true);
assert.equal(isPaymentMessagesQuestion('بكرة عندي إيه'),false);
assert.equal(looksLikePastedTransfer('تم إضافة 800 جنيه إلى محفظة فودافون كاش من رقم 0100 ورصيدك الآن 900'),true);
assert.equal(looksLikePastedTransfer('مين دفع؟'),false);
const det=summarizeDetectedTransfers([
 {id:'instapay:abc',status:'pending',source:'instapay',amount:800,senderName:'أحمد',suggestedStudentId:'s1',confidence:'learned',matchedCycleIds:['c1'],transferDateIso:'2026-12-19'},
 {id:'vodafonecash:xyz',status:'pending',source:'vodafonecash',amount:300,senderName:'مجهول',confidence:'unknown'},
 {id:'instapay:done',status:'confirmed',source:'instapay',amount:100,senderName:'x'},
],[{id:'s1',name:'جودي'}]);
assert.equal(det.length,2);assert.equal(det[0].canConfirm,true);assert.ok(det[0].text.includes('جودي')&&det[0].text.includes('800'));
assert.equal(det[1].canConfirm,false);assert.ok(det[1].text.includes('مش عارف'));
assert.ok(DEFAULT_BOODY_SOUL.includes('بودي'));
assert.ok(buildAssistantPrompt('مين عليه فلوس؟',rich,[],[],'روح مخصصة للاختبار').includes('روح مخصصة للاختبار'));
assert.ok(buildAssistantPrompt('مين عليه فلوس؟',rich,[],[]).includes('ملف روحك'));
console.log('aiAssistant payments+soul ok');
// --- missing-capabilities audit 2026-12-19 ---
assert.equal(act({type:'set_appearance',theme:'dark',language:'ar',label:'مظهر'}),1);
assert.equal(act({type:'set_appearance',theme:'neon',label:'x'}),0);
assert.equal(act({type:'refresh_data',label:'فحص الحصص'}),1);
assert.equal(act({type:'sync_now',label:'مزامنة'}),1);
assert.equal(act({type:'backup_now',label:'نسخة'}),1);
assert.equal(act({type:'restore_item',itemType:'lesson',itemId:'fake',label:'x'}),0);
assert.equal(act({type:'add_certificate',studentId:'s1',title:'شهادة تقدير',label:'شهادة'}),1);
assert.equal(act({type:'advance_payment',studentId:'s1',amount:800,lessons:4,label:'مقدم'}),1);
assert.equal(act({type:'advance_payment',studentId:'s1',amount:0,lessons:4,label:'x'}),0);
assert.equal(act({type:'update_payment_plan',studentId:'s1',plan:'8_lessons',bundleSize:8,label:'خطة'}),1);
assert.ok(buildAssistantPrompt('اعمل نسخة احتياطية',rich,[],[]).includes('backup_now'));
console.log('aiAssistant missing-capabilities ok');
// 2026-12-19: full/distinguishing name is NOT ambiguous — answer, don't ask.
const amb2=buildAssistantSnapshot({students:[{id:'a',name:'Judy Mahmoud'},{id:'b',name:'Judy Hossam El-Din'},{id:'c',name:'Judy Mohamed Sayed'},{id:'d',name:'Karma Amir'},{id:'e',name:'Karma Malika'}]},new Date(2026,11,19));
assert.equal(ambiguousNamesIn('جودي حسام عندها حصة امتى',amb2).length,0,'Judy Hossam full name not ambiguous');
assert.equal(ambiguousNamesIn('Judy Hossam next lesson',amb2).length,0);
assert.equal(ambiguousNamesIn('كارما أمير دفعت؟',amb2).length,0,'Karma Amir full name not ambiguous');
assert.equal(ambiguousNamesIn('Karma Amir paid?',amb2).length,0);
assert.equal(ambiguousNamesIn('جودي عندها حصة امتى',amb2).length,1,'bare first name still ambiguous');
assert.equal(ambiguousNamesIn('كارما دفعت؟',amb2).length,1,'bare Karma still ambiguous');
assert.ok(buildAssistantPrompt('جودي حسام عندها حصة امتى',amb2,[],[]).includes('متسألش يقصد مين'),'prompt: full name answers directly');
import {readFileSync as readFs2} from 'node:fs';
const viewSrc=readFs2(new URL('../components/AiAssistantView.tsx',import.meta.url),'utf8');
assert.ok(viewSrc.includes('capture="environment"'),'plus menu camera capture fallback');
// 2026-12-19: Android WebView ignores <input capture> and opens gallery —
// camera button must open in-app getUserMedia camera, not the file input.
assert.ok(viewSrc.includes('getUserMedia'),'camera button opens native in-app camera');
assert.ok(viewSrc.includes('onClick={openCamera}'),'camera menu item wired to in-app camera');
assert.ok(!viewSrc.includes('cameraRef.current?.click();}} className="h-10'),'camera menu item does not open gallery file input');
assert.ok(viewSrc.includes('capturePhoto')&&viewSrc.includes('صوّر صفحة الكتاب'),'capture frame into image pipeline');
assert.ok(viewSrc.includes('كاميرا')&&viewSrc.includes('معرض الصور'),'plus menu camera/gallery choices');
assert.ok(viewSrc.includes('aria-label="ضيف صور"'),'plus button present');
console.log('aiAssistant full-name + plus camera/gallery ok');
// 2026-12-19: Boody static — no dancing/bobbing/flap; moves only with dock morph.
assert.ok(!viewSrc.includes('gluckFloat')&&!viewSrc.includes('gluckFlap'),'no bobbing/flap animation');
assert.ok(viewSrc.includes('translateY(var(--gluck-dock-top-offset,0px))'),'Boody rides dock morph offset');
const navSrc=readFs2(new URL('../components/BottomNav.tsx',import.meta.url),'utf8');
assert.ok(navSrc.includes("setProperty(\n        '--gluck-dock-top-offset'"),'dock publishes top offset per frame');
console.log('aiAssistant static + dock-ride ok');
// --- 48-team Boody upgrade 2026-12-19 ---
import {scrubPhones} from '../utils/aiAssistant';
assert.equal(parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'navigate',tab:'nope',label:'x'},{type:'cancel_lesson',lessonId:'l1',label:'غلط'}]}),rich).actions?.length,1,'bad action dropped, sibling survives');
assert.ok(parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'cancel_lesson',lessonId:'l1',label:'حاجة تانية'}]}),rich).actions?.[0].label.includes('إلغاء حصة'),'deterministic label');
assert.equal(parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'reschedule_lesson',lessonId:'l1',date:'2027-02-31',time:'25:99',label:'x'}]}),rich).actions?.length,0,'invalid date/time rejected');
assert.equal(parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'delete_student',studentId:'a',label:'احذف'}]}),amb2,'جودي احذفها').actions?.length,0,'ambiguous bare name strips student action');
assert.ok(scrubPhones('كلمني 01001234567').includes('محجوب'));
assert.equal(looksLikePastedTransfer('عايز تحويل ميعاد حصة جودي بكرة الساعة 10 عشان عندها امتحان مهم جدا في المدرسة'),false);
assert.ok(localInstantAnswer('عندي ايه النهاردة؟',rich)?.includes('حصة'));
assert.equal(assistantCacheKey('عندي ايه؟',rich),assistantCacheKey('عندي ايه',rich));
const canon=buildAssistantSnapshot({students:[{id:'s1',name:'جودي'}],dueCycles:[{id:'c1',studentId:'s1',studentName:'جودي',groupName:'G',amountDue:900,status:'due'}],todos:[{id:'t9',text:'محذوفة',deleted:true},{id:'t8',text:'حية'}]},new Date(2026,11,19));
assert.equal(canon.insights.dueTotal,900);assert.equal(canon.todos.length,1);
console.log('aiAssistant 48-team ok');
// --- 2026-12-19 screenshot fixes: briefing pinned, tomorrow date, report draft, clear chat ---
import {localReportDraft,cachedReplyStale} from '../utils/aiAssistant';
// Saturday 2026-12-19: «بكرة عندي إيه» must say الأحد 2026-12-20, never الجمعة 2026-12-19.
const sat=buildAssistantSnapshot({lessons:[
 {id:'a1',groupName:'Kinda und Judy',date:'2026-12-19',time:'09:00',status:'scheduled'},
 {id:'a2',groupName:'Cila und Hannah',date:'2026-12-20',time:'11:00',status:'scheduled'},
 {id:'a3',groupName:'Reem Nabil und Kinda Mohamed Ibrahim',date:'2026-12-17',time:'16:30',status:'completed',
  report:{arabicTopicsExplained:['Präteritum'],arabicHomeworkRequired:'Test 2 و teste 3'}},
]},new Date(2026,11,19,8,48));
assert.equal(sat.today,'2026-12-19');assert.equal(sat.todayWeekday,'السبت');
assert.equal(sat.tomorrow,'2026-12-20');assert.equal(sat.tomorrowWeekday,'الأحد');
const tom=localInstantAnswer('بكرة عندي إيه',sat)||'';
assert.ok(tom.includes('الأحد')&&tom.includes('2026-12-20')&&tom.includes('Cila und Hannah'),tom);
assert.ok(!tom.includes('الجمعة')&&!tom.includes('2026-12-19'),tom);
assert.equal(correctWeekdays('بكرة الجمعة 2026-12-19 عندك 12 حصة',sat),'بكرة السبت 2026-12-19 عندك 12 حصة');
assert.equal(cachedReplyStale('بكرة الجمعة 2026-12-19 عندك 12 حصة',sat),true,'stale cached tomorrow rejected');
assert.equal(cachedReplyStale('بكرة الأحد 2026-12-20 عندك حصة',sat),false);
const rd=localReportDraft('اكتب تقرير آخر حصة',sat);
assert.ok(rd&&rd.draft.kind==='parent_report','report draft produced locally');
assert.ok(rd!.draft.text.includes('Reem Nabil')&&rd!.draft.text.includes('2026-12-17')&&rd!.draft.text.includes('Test 2'),rd!.draft.text);
assert.equal(localReportDraft('مين عليه فلوس؟',sat),null);
assert.ok(viewSrc.includes('ملخص النهاردة')&&viewSrc.includes('briefOpen')&&viewSrc.includes('اخفي الملخص النهاردة'),'briefing collapsible + dismissible, not pinned');
assert.ok(viewSrc.includes('امسح المحادثة')&&viewSrc.includes('clearChat')&&viewSrc.includes('localStorage.removeItem(HIST)'),'clear chat button');
assert.ok(viewSrc.includes('localReportDraft(q,snapshot)')&&viewSrc.includes('cachedReplyStale(hit.reply,snapshot)'),'draft + stale-cache wired');
console.log('aiAssistant briefing/tomorrow/report/clear ok');
