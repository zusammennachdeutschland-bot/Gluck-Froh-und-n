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
assert.ok(viewSrc.includes('var(--gluck-dock-top-offset,0px)')&&viewSrc.includes('var(--gluck-dock-edge-x,0px)'),'Boody rides dock morph top+edge offsets');
const navSrc=readFs2(new URL('../components/BottomNav.tsx',import.meta.url),'utf8');
assert.ok(navSrc.includes("setProperty(\n        '--gluck-dock-top-offset'"),'dock publishes top offset per frame');
console.log('aiAssistant static + dock-ride ok');
// 2026-12-19: tucked robot (no raised arm/flying book) + avatar life:
// blinking eyelids, antenna glow, breathing — in place only.
assert.ok(viewSrc.includes('boody-eyelid')&&viewSrc.includes('boody-antenna-glow')&&viewSrc.includes('boody-breathe'),'Boody blink/glow/breathe wired');
const cssSrc=readFs2(new URL('../index.css',import.meta.url),'utf8');
assert.ok(cssSrc.includes('@keyframes boodyBlink')&&cssSrc.includes('@keyframes boodyGlow'),'blink/glow keyframes in css');
const robotSrc=readFs2(new URL('../assets/boodyRobot.ts',import.meta.url),'utf8');
assert.ok(robotSrc.includes('compact tucked pose')&&robotSrc.includes('no raised arm'),'tucked robot asset');
console.log('aiAssistant tucked robot + blink ok');
// 2026-12-19: Boody peeks from behind the dock, hands on its top edge.
assert.ok(viewSrc.includes('BOODY_PEEK_IMG')&&viewSrc.includes('peek float'),'peek pose wired on mobile float');
assert.ok(viewSrc.includes('z-[35]')&&viewSrc.includes('z-[41]')&&viewSrc.includes('BOODY_PEEK_HANDS_IMG')&&!viewSrc.includes('clipPath'),'body behind dock, hands-only layer in front of edge, no clipped torso rectangle');
assert.ok((viewSrc.match(/bottom-\[calc\(62px\+env\(safe-area-inset-bottom,0px\)\)\]/g)||[]).length===2,'both peek layers include safe-area inset like the dock, else hands land on dock icons');
assert.ok(robotSrc.includes('BOODY_PEEK_HANDS_IMG')&&cssSrc.includes('.boody-hands-img'),'hands asset + shadowless theme-hue class');
assert.ok(robotSrc.includes('BOODY_PEEK_IMG')&&robotSrc.includes('both hands leaning/gripping'),'peek asset present');
assert.ok(navSrc.includes("'--gluck-dock-edge-x'")&&navSrc.includes("'--gluck-dock-progress'"),'dock publishes edge-x + progress for peek ride/lean');
assert.ok(cssSrc.includes('.boody-peek-lean')&&cssSrc.includes('--gluck-dock-progress'),'peek lean follows dock shrink');
assert.ok((viewSrc.match(/max\(calc\(4% \+ 26px\), calc\(50% - 218px\)\)/g)||[]).length===2,'both peek layers inset so outer hand rests on dock edge, not past its corner');
assert.ok((viewSrc.match(/w-\[52px\] h-\[76px\]/g)||[]).length===2&&!viewSrc.includes('w-[60px] h-[88px]'),'peek Boody shrunk a bit more (52x76, was 60x88) on both layers, hands stay aligned');
console.log('aiAssistant peek-behind-dock ok');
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
assert.ok(viewSrc.includes('localReportDraft(q,snap)')&&viewSrc.includes('cachedReplyStale(hit.reply,snap)'),'draft + stale-cache wired');
console.log('aiAssistant briefing/tomorrow/report/clear ok');
// --- review21 team12 Boody regression hunt 2026-12-19 ---
import {buildAssistantContext as ctx21,correctWeekdays as cw21,cachedReplyStale as stale21,weekdayAr} from '../utils/aiAssistant';
const r21=buildAssistantSnapshot({
 students:[{id:'a',name:'ريتال طارق',nameEn:'Retal Tarek'},{id:'b',name:'ريتال محمد',nameEn:'Retal Mohamed'},
  {id:'c',name:'Judy Hossam El-Din'},{id:'d',name:'Judy Mahmoud'},{id:'e',name:'Karma Amir',archived:true}],
 groups:[{id:'g1',name:'Judy',scheduleDays:['Friday'],scheduleTime:'22:00'},
  {id:'g2',name:'Multi',schedules:[{day:'Monday',time:'10:00'},{day:'Wednesday',time:'10:00'}]}],
 lessons:[{id:'done',groupName:'Judy',date:'2026-12-19',time:'09:00',status:'completed'},
  {id:'next1',groupName:'Judy',date:'2026-12-20',time:'11:00',status:'scheduled'}],
 payments:[{id:'p1',studentName:'Judy Hossam El-Din',amountDue:500,amountPaid:0,status:'pending'}],
 todos:[{id:'t1',text:'اتصل بولي الأمر'}],
},new Date(2026,11,19,8,0));
// Ambiguity: bare Latin first name with Arabic nameAr; two full names; El-Din.
assert.equal(ambiguousNamesIn('Retal paid?',r21).length,1,'bare Retal (Latin) ambiguous');
assert.equal(ambiguousNamesIn('Retal Tarek paid?',r21).length,0,'full Retal Tarek not ambiguous');
assert.equal(ambiguousNamesIn('قارن جودي حسام وجودي محمود',r21).length,0,'two full names not ambiguous');
assert.equal(ambiguousNamesIn('جودي حسام وجودي',r21).length,1,'full + bare mention still ambiguous');
assert.equal(ambiguousNamesIn('جودي الدين عندها حصة امتى',r21).length,0,'El-Din distinguishing part matches');
// Ambiguous bare name strips group/lesson/payment targets too, not only student.
assert.equal(parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'change_group_time',groupId:'g1',weekday:5,time:'21:00',label:'x'}]}),r21,'جودي غيري ميعادها').actions?.length,0,'ambiguous group target stripped');
assert.equal(parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'record_payment',paymentId:'p1',amount:100,label:'x'}]}),r21,'جودي دفعت سجلها').actions?.length,0,'ambiguous payment target stripped');
// Weekday without date + stale cache + invalid date.
assert.equal(cw21('بكرة الجمعة عندك حصة',r21),'بكرة الأحد عندك حصة');
assert.equal(cw21('النهاردة الجمعة عندك حصة',r21),'النهاردة السبت عندك حصة');
assert.equal(stale21('بكرة الجمعة عندك حصة',r21),true,'weekday-only stale cache rejected');
assert.equal(weekdayAr('2026-02-31'),'','invalid date has no weekday');
// Duplicate actions deduped; completed lesson cannot be cancelled/completed/exempted.
assert.equal(parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'add_student',name:'جديد',label:'a'},{type:'add_student',name:'جديد',label:'b'}]}),r21).actions?.length,1,'duplicate add_student deduped');
assert.equal(parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'add_finance',kind:'expense',amount:50,label:'a'},{type:'add_finance',kind:'expense',amount:50,label:'a'}]}),r21).actions?.length,1,'duplicate finance deduped');
for(const ty of ['cancel_lesson','complete_lesson','exempt_lesson','reschedule_lesson'])
 assert.equal(parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:ty,lessonId:'done',date:'2026-12-21',time:'10:00',label:'x'}]}),r21).actions?.length,0,ty+' on completed lesson stripped');
// change_group_time MOVE semantics: new weekday replaces the only slot.
const mv=parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'change_group_time',groupId:'g1',weekday:6,time:'10:00',label:'x'}]}),r21).actions?.[0] as any;
assert.equal(mv?.moveFromWeekday,5,'new weekday moves from the single existing slot');
assert.ok(mv?.label.includes('نقل من الجمعة'),'move shown on confirmation card');
assert.equal(parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'change_group_time',groupId:'g2',weekday:6,time:'10:00',label:'x'}]}),r21).actions?.length,0,'multi-slot group, new day, no source = refused');
assert.equal(parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'change_group_time',groupId:'g1',weekday:6,time:'10:00',moveFromWeekday:2,label:'x'}]}),r21).actions?.length,0,'moveFrom a day the group does not have refused');
// Validation hardening.
assert.equal(parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'record_payment',paymentId:'p1',amount:100,method:'bitcoin',label:'x'}]}),r21).actions?.length,0,'unknown payment method stripped');
assert.ok(parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'record_payment',paymentId:'p1',amount:100,label:'x'}]}),r21).actions?.[0].label.includes('كاش'),'default method shown on card');
assert.equal(parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'set_appearance',accent:'red;evil',label:'x'}]}),r21).actions?.length,0,'non-hex accent stripped');
assert.equal(parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'add_group',name:'جديدة',days:[1],time:'10:00',groupType:'banana',label:'x'}]}),r21).actions?.length,0,'bad groupType stripped');
assert.equal(parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'update_student',studentId:'c',label:'x'}]}),r21).actions?.length,0,'empty update_student stripped');
assert.equal(parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'advance_payment',studentId:'e',amount:100,lessons:4,label:'x'}]}),r21).actions?.length,0,'advance for archived student stripped');
assert.equal(parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'advance_payment',studentId:'c',amount:100,lessons:2.5,label:'x'}]}),r21).actions?.length,0,'fractional advance lessons stripped');
assert.equal(parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'update_payment_plan',studentId:'c',plan:'custom_bundle',bundleSize:-3,label:'x'}]}),r21).actions?.length,0,'negative bundleSize stripped');
const longTodo=parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'add_todo',text:'x'.repeat(500),label:'x'}]}),r21).actions?.[0] as any;
assert.ok(longTodo.text.length<=200&&longTodo.label.includes('إضافة مهمة'),'todo capped + deterministic label');
// Deterministic confirmation labels carry the payload.
assert.ok(parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'add_finance',kind:'income',amount:50,note:'حصة خاصة',label:'مصروف'}]}),r21).actions?.[0].label.includes('تسجيل دخل'),'income not labelled expense by model');
assert.ok(parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'delete_todo',todoId:'t1',label:'x'}]}),r21).actions?.[0].label.includes('اتصل بولي الأمر'),'todo text on card');
// Context: short follow-up inherits previous intent; history not duplicated;
// action requests carry the ids they need whatever the intent.
const fu=ctx21('طب وهي؟',r21,[],[{role:'user',text:'مين عليه فلوس؟'},{role:'assistant',text:'...'},{role:'user',text:'طب وهي؟'}]);
assert.equal(fu.context.intent,'money','follow-up inherits money intent');
assert.equal(fu.history.length,2,'current question not duplicated in history');
const actCtx=ctx21('الغي حصة جودي حسام وسجل دفعها',r21,[],[]);
assert.ok(actCtx.context.duePayments&&actCtx.context.upcomingLessons&&actCtx.context.students,'mixed action context has payment+lesson+student ids');
// Cache key changes when todos/groups change (same counts).
const r21b=buildAssistantSnapshot({students:[{id:'a',name:'ريتال طارق'}],todos:[{id:'t1',text:'مهمة جديدة'}]},new Date(2026,11,19));
const r21c=buildAssistantSnapshot({students:[{id:'a',name:'ريتال طارق'}],todos:[{id:'t1',text:'مهمة قديمة'}]},new Date(2026,11,19));
assert.notEqual(assistantCacheKey('إيه اللي ناقص؟',r21b),assistantCacheKey('إيه اللي ناقص؟',r21c),'todo change busts cache');
// Local answers: tomorrow-money not hijacked; question is not a memory.
assert.equal(localInstantAnswer('بكرة مين عليه فلوس؟',r21),null,'tomorrow money goes to model, not schedule/due shortcut');
assert.equal(learnFromUserText('افتكر إن جودي عندها حصة امتى؟'),null,'question not saved as memory');
assert.equal(isPaymentMessagesQuestion('شوف الرسائل'),true);
assert.ok(buildAssistantPrompt('شيل جودي حسام',r21,[],[]).includes('actions لحد 3'),'شيل is an action verb');
// View wiring: double-tap guard, camera stops on close, images survive a
// failed extraction, soul/memory edits bust the reply cache, midnight snap.
assert.ok(viewSrc.includes('busyRef'),'double-tap busy ref');
assert.ok(viewSrc.includes('stopCamera();setOpen(false)'),'closing stops camera stream');
assert.ok(viewSrc.indexOf('setImages([]);setPendingSet(draft)')>0,'images cleared only after extraction succeeds');
assert.ok(viewSrc.includes('dropCache()'),'soul/memory edits drop cached replies');
assert.ok(viewSrc.includes('snapshot.today===localDate(new Date())'),'midnight-fresh snapshot in ask');
assert.ok(viewSrc.includes('refreshCalendarAndDashboard'),'group time change refreshes calendar');
console.log('aiAssistant review21 team12 ok');

// --- Review21 CROSS A neighbours ---
const crossSnap=buildAssistantSnapshot({
 students:[{id:'arch1',name:'Archived Kid',status:'archived'},{id:'live1',name:'Live Kid'}],
 groups:[{id:'garch',name:'Archived Group',status:'archived',schedules:[{day:'Fr',time:'13:00'}]},
  {id:'gfr',name:'Friday Group',schedules:[{day:'Fr',time:'13:00'}]}],
 lessons:[{id:'archL',groupId:'garch',groupName:'Archived Group',date:'2026-12-20',time:'10:00',status:'scheduled'},
  {id:'tomCancel',groupId:'gfr',groupName:'Friday Group',date:'2026-12-20',time:'12:00',status:'cancelled'}],
},new Date(2026,11,19,8,0));
assert.equal(crossSnap.students.find((x:any)=>x.id==='arch1')?.archived,true,'status archived maps to archived flag');
assert.equal(crossSnap.counts.students,1,'archived student not counted');
assert.equal(crossSnap.groups.find((x:any)=>x.id==='garch')?.archived,true,'status archived group maps');
assert.ok(!crossSnap.upcomingLessons.some((x:any)=>x.id==='archL'),'archived group lesson not upcoming/next');
assert.equal(parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'advance_payment',studentId:'arch1',amount:100,lessons:4,label:'x'}]}),crossSnap).actions?.length,0,'advance for status-archived student stripped');
assert.equal(parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'add_lesson',groupId:'garch',date:'2026-12-21',time:'10:00',label:'x'}]}),crossSnap).actions?.length,0,'add_lesson to archived group stripped');
// German short slot day (Fr) still drives MOVE semantics.
const mvFr=parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'change_group_time',groupId:'gfr',weekday:6,time:'10:00',label:'x'}]}),crossSnap).actions?.[0] as any;
assert.equal(mvFr?.moveFromWeekday,5,'Fr slot recognised as Friday for move');
// Same-name add_student/add_group twice in one reply; infinite price.
assert.equal(parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'add_student',name:'جديد',grade:'5',label:'a'},{type:'add_student',name:'جديد',grade:'6',label:'b'}]}),crossSnap).actions?.length,1,'same-name add_student twice deduped');
assert.equal(parseAssistantReply('{"reply":"x","actions":[{"type":"add_group","name":"جديدة","days":[1],"time":"10:00","price":1e999,"label":"x"}]}',crossSnap).actions?.length,0,'infinite price stripped');
assert.equal(ambiguousNamesIn('جودي حسام وجودي حسام',r21).length,0,'repeated full name not ambiguous');
const tomCross=localInstantAnswer('بكرة عندي إيه',crossSnap)||'';
assert.ok(!tomCross.includes('Friday Group 12:00'),'cancelled tomorrow lesson not listed as happening');
console.log('aiAssistant review21 crossA ok');
// badge == briefing shown on open (no notification double-count, dismissed = 0)
import {boodyBadgeCount,sanitizeAssistantText} from '../utils/aiAssistant';
assert.equal(boodyBadgeCount(6,'','2026-12-19'),6);
assert.equal(boodyBadgeCount(6,'2026-12-19','2026-12-19'),0,'dismissed today: badge 0, opening shows nothing');
assert.equal(boodyBadgeCount(0,'','2026-12-19'),0);
console.log('aiAssistant badge ok');
// Screenshot 2026-12-19: verbose, ID leak, 9am/pm mixup, wrong Judy target.
const judySnap=buildAssistantSnapshot({
 students:[{id:'s1',name:'Judy Hossam El-Din',nameAr:'جودي حسام الدين',groupId:'g1'},{id:'s2',name:'Judy Mohamed',nameAr:'جودي محمد',groupId:'g2'}],
 groups:[{id:'g1',name:'Judy Hossam El-Din',schedules:[{day:'Saturday',time:'09:00'}]},{id:'g2',name:'Kinda und Judy',schedules:[{day:'Saturday',time:'09:00'}]}],
 lessons:[{id:'l_auto_g_123_2026-12-19_0900',groupId:'g2',groupName:'Kinda und Judy',date:'2026-12-19',time:'09:00',status:'scheduled'},
  {id:'l2',groupId:'g1',groupName:'Judy Hossam El-Din',date:'2026-12-23',time:'09:00',status:'scheduled'}],
},new Date(2026,11,19,12,0));
assert.ok(!sanitizeAssistantText('يا أستاذ عبدالرحمن، الحصة l_auto_g_798673675191_wukwm_2026-12-19_0900 تمام').includes('l_auto'),'lesson id never leaks');
assert.ok(!sanitizeAssistantText('يا أستاذ عبدالرحمن، تمام').startsWith('يا أستاذ'),'no honorific repetition');
assert.equal(parseAssistantReply(JSON.stringify({reply:'شرح طويل '.repeat(50),actions:[{type:'change_group_time',groupId:'g1',weekday:3,time:'21:00',label:'x'}]}),judySnap,'غير ميعاد جودي حسام الدين من السبت إلى الأربع الساعة 9 الصبح').actions?.length,0,'9 الصبح rejects 21:00');
const okMove=parseAssistantReply(JSON.stringify({reply:'شرح طويل '.repeat(50),actions:[{type:'change_group_time',groupId:'g1',weekday:3,time:'09:00',label:'x'}]}),judySnap,'غير ميعاد جودي حسام الدين من السبت إلى الأربع الساعة 9 الصبح');
assert.equal(okMove.actions?.length,1,'correct Wed 09:00 accepted'); assert.ok(okMove.reply.length<40,'action reply concise');
assert.equal(parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'delete_lesson',lessonId:'l_auto_g_123_2026-12-19_0900',label:'x'}]}),judySnap,'امسح حصة جودي حسام الدين الساعة 9 الصبح').actions?.length,0,'full name never deletes Kinda und Judy lesson');
assert.equal(parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'delete_group',groupId:'g1',label:'x'}]}),judySnap,'امسح حصة جودي حسام الدين').actions?.length,0,'delete lesson scope is not delete group');
console.log('aiAssistant screenshot-fix ok');
// Robot character (Abdo 2026-12-19): professional illustration, no owl/shapes.
assert.ok(viewSrc.includes('BOODY_ROBOT_IMG')&&viewSrc.includes("from '../assets/boodyRobot'"),'robot character image wired');
assert.ok(!viewSrc.includes('owl-bot'),'shape-built owl gone');
assert.ok(viewSrc.includes('boody-overlay-coin')&&viewSrc.includes('boody-confetti-ribbon')&&cssSrc.includes('boodyCoinSpin'),'mood overlays v2 glossy, not primitive flat icons');
assert.ok(viewSrc.includes('boody-robot-img'),'robot outfit theme class wired');
for(const a of ['pink','lime','darkblue','blue','green','purple','orange','red','teal','indigo','rose','amber','emerald','fuchsia','cyan','violet','slate','white','black']) assert.ok(cssSrc.includes(':root.accent-'+a+' { --boody-filter:'),'boody wears accent '+a);
const colorSrc=readFs2(new URL('../utils/colorUtils.ts',import.meta.url),'utf8');
assert.ok(colorSrc.includes("setProperty('--boody-filter'"),'boody filter derived from actual accent hex (shades/custom, not only preset classes)');
assert.ok(!viewSrc.includes('drop-shadow-lg'),'tailwind drop-shadow must not override boody hue filter');
console.log('aiAssistant robot character ok');

// --- Boody 28 animations (2026-12-19) ---
import {BOODY_ANIMATIONS,boodyCounts,boodyEventMood,boodyAmbientMood,isHardQuestion} from '../utils/boodyAnimations';
assert.equal(BOODY_ANIMATIONS.length,28);
const base=boodyCounts({lessons:[{date:'2026-12-19',status:'scheduled'},{date:'2026-12-19',status:'scheduled'}],payments:[],homeworkAssignments:[]},'2026-12-19');
assert.equal(boodyEventMood(null,base),null); // baseline never false-fires
assert.equal(boodyEventMood(base,{...base,completedToday:1}),'clap');
assert.equal(boodyEventMood(base,{...base,completedToday:2}),'celebrate');
assert.equal(boodyEventMood(base,{...base,cancelledToday:1}),'cry');
assert.equal(boodyEventMood(base,{...base,paidRecords:1}),'money');
assert.equal(boodyEventMood(base,{...base,homeworkSubmitted:1}),'check');
assert.equal(boodyEventMood(base,{...base,recordings:1}),'headphones');
assert.equal(boodyEventMood(base,{...base,completedToday:0,cancelledToday:0}),null);
const ambMood=(o:any)=>boodyAmbientMood({hour:12,weekday:6,hijriMonth:7,hijriDay:10,minutesToPrayer:120,lessonSoon:false,unread:0,online:true,idleMs:0,busy:false,updateReady:false,...o});
assert.equal(ambMood({}),'idle');assert.equal(ambMood({online:false}),'offline');
assert.equal(ambMood({busy:true}),'thinking');assert.equal(ambMood({idleMs:6*60000}),'sleep');
assert.equal(ambMood({minutesToPrayer:5}),'prayer');assert.equal(ambMood({lessonSoon:true}),'clock');
assert.equal(ambMood({updateReady:true}),'update');assert.equal(ambMood({unread:2}),'alert');
assert.equal(ambMood({hijriMonth:9}),'ramadan');assert.equal(ambMood({hijriMonth:10,hijriDay:1}),'eid');
assert.equal(ambMood({hijriMonth:12,hijriDay:10}),'eid');assert.equal(ambMood({hour:23}),'night');
assert.equal(ambMood({weekday:5}),'friday');
assert.ok(isHardQuestion('إيه؟ وليه؟'));assert.ok(!isHardQuestion('مين دفع؟'));
console.log('boody animations ok');
