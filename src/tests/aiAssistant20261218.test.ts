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
assert.equal(act({type:'add_student',name:'عمر سامي',groupId:'g1',label:'إضافة'}),1);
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
// Hang hunt 2026-12-24: geometry cached (dockSizeRef, no per-frame
// offsetHeight/offsetWidth layout reads) and var writes deduped via
// setDockVar — top offset still published whenever its value changes.
assert.ok(navSrc.includes("setDockVar('--gluck-dock-top-offset'"),'dock publishes top offset per frame');
assert.ok(navSrc.includes('dockSizeRef.current.h')&&navSrc.includes('dockVarsRef.current[name] === value'),'dock geometry cached + var writes deduped');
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
// Body layer is a Tailwind arbitrary value (underscores for spaces),
// hands layer an inline style (real spaces) — same inset either way.
assert.ok((viewSrc.match(/max\(calc\(4%[\s_]\+[\s_]26px\),\s?calc\(50%[\s_]?-[\s_]218px\)\)/g)||[]).length===2,'both peek layers inset so outer hand rests on dock edge, not past its corner');
assert.ok((viewSrc.match(/w-\[52px\] h-\[76px\]/g)||[]).length===2&&!viewSrc.includes('w-[60px] h-[88px]'),'peek Boody shrunk a bit more (52x76, was 60x88) on both layers, hands stay aligned');
assert.ok(!viewSrc.includes('justify-center [&>span]:w-full')&&viewSrc.includes('boody-badge-pulse absolute'),'float button must not stretch direct span children: badge is one, it covered Boody as a green arch (2026-12-20)');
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
assert.equal(parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'add_student',name:'عمر سامي',label:'a'},{type:'add_student',name:'عمر سامي',label:'b'}]}),r21).actions?.length,1,'duplicate add_student deduped');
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
assert.ok(viewSrc.includes('const closeChat=()=>{stopCamera();'),'closing stops camera stream');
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
assert.equal(parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'add_student',name:'عمر سامي',grade:'5',label:'a'},{type:'add_student',name:'عمر سامي',grade:'6',label:'b'}]}),crossSnap).actions?.length,1,'same-name add_student twice deduped');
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

// --- Boody full control (2026-12-19 evening) ---
import {parseLocalCommand,normalizeTab} from '../utils/aiAssistant';
const malekSnap=buildAssistantSnapshot({students:[{id:'sM',name:'Malek Fawzan',nameEn:'Malek Fawzan',groupId:'gMF',schoolGrade:'Grade 9'}],groups:[{id:'gMF',name:'Malek Fawzan',grade:'Grade 9',scheduleDays:['Saturday'],scheduleTime:'17:00'}],lessons:[],payments:[],todos:[]},new Date(2026,11,19,20,0));
const addLocal:any=parseLocalCommand('ضيف عبد الرحمن مدحت جريد 9 لجروب مالك صفوان',malekSnap);
assert.equal(addLocal?.kind,'actions'); assert.equal(addLocal.actions[0].type,'add_student');
assert.equal(addLocal.actions[0].groupId,'gMF'); assert.equal(addLocal.actions[0].grade,'Grade 9');
const addParsed=parseAssistantReply(JSON.stringify({reply:'x',actions:addLocal.actions}),malekSnap,'ضيف عبد الرحمن مدحت جريد 9 لجروب مالك صفوان');
assert.ok(addParsed.actions?.[0].label.includes('عبد الرحمن مدحت')); assert.ok(addParsed.actions?.[0].label.includes('Grade 9'));
assert.ok(addParsed.actions?.[0].label.includes('Malek Fawzan'));
const navOnly=parseAssistantReply(JSON.stringify({reply:'فتحت',actions:[{type:'navigate',tab:'students',label:'x'}]}),malekSnap,'ضيف عبد الرحمن مدحت لجروب مالك صفوان');
assert.equal(navOnly.actions?.length,0,'mutation never downgrades to navigate');
const repaired=parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'navigate',tab:'students',label:'x'},{type:'add_student',name:'عبد الرحمن مدحت',groupId:'Malek Fawzan',grade:'تاسع',label:'x'}]}),malekSnap,'ضيف عبد الرحمن مدحت تاسع لجروب مالك صفوان');
assert.equal(repaired.actions?.length,1); assert.equal((repaired.actions?.[0] as any).groupId,'gMF'); assert.equal((repaired.actions?.[0] as any).grade,'Grade 9');
let clar:any=parseLocalCommand('عايز اضيف طالب لجروب مالك صفوان',malekSnap);
assert.equal(clar?.kind,'clarify'); assert.ok(clar.reply.includes('اسمه إيه'));
clar=parseLocalCommand('اسمه عبد الرحمن مدحت',malekSnap,clar.pending);
assert.equal(clar?.kind,'actions'); assert.equal(clar.actions[0].name,'عبد الرحمن مدحت');
const priceLocal:any=parseLocalCommand('خلي سعر الجروب مالك صفوان 150',malekSnap);
assert.equal(priceLocal.actions[0].type,'update_group'); assert.equal(priceLocal.actions[0].pricePerSession,150);
assert.equal(normalizeTab('finance'),'payments'); assert.equal(normalizeTab('ParentPortal'),'parentPortal');
const navLocal:any=parseLocalCommand('وديني صفحة المالية الحسابات',malekSnap);
assert.equal(navLocal.actions[0].tab,'payments'); assert.equal(navLocal.actions[0].sub,'accounts');
const modalLocal:any=parseLocalCommand('افتح إضافة طالب',malekSnap);
assert.equal(modalLocal.actions[0].type,'open_modal');
assert.ok(viewSrc.includes('parseLocalCommand')&&viewSrc.includes('gluck_assistant_pending_command'),'slot filling persisted');
assert.ok(viewSrc.includes('getLocalAssignments()'),'homework snapshot fed');
const appSrc=readFs2(new URL('../App.tsx',import.meta.url),'utf8');
assert.ok(!appSrc.includes("activeTab === 'home' && <React.Suspense fallback={null}><AiAssistantView"),'Boody mounted on every page, not home only');
console.log('boody full control ok');
const navRT=parseAssistantReply(JSON.stringify({reply:'x',actions:navLocal.actions}),malekSnap,'وديني صفحة المالية الحسابات');
assert.equal(navRT.actions?.length,1,'pure navigate survives validation'); assert.equal((navRT.actions?.[0] as any).tab,'payments');
const priceRT=parseAssistantReply(JSON.stringify({reply:'x',actions:priceLocal.actions}),malekSnap,'خلي سعر الجروب مالك صفوان 150');
assert.equal(priceRT.actions?.length,1,'pricePerSession survives validation');
const noGrade:any=parseLocalCommand('ضيف أحمد علي لجروب مالك صفوان',malekSnap);
const noGradeRT=parseAssistantReply(JSON.stringify({reply:'x',actions:noGrade.actions}),malekSnap,'ضيف أحمد علي لجروب مالك صفوان');
assert.ok(!(noGradeRT.actions?.[0] as any).grade,'no invented grade');
assert.equal((parseLocalCommand('افتح المالية',malekSnap,clar.pending) as any)?.actions?.[0]?.type,'navigate','pending does not hijack navigation');
console.log('boody full control cross-fix ok');

// --- 8-team full-control partials 2026-12-19 (report/portal/sets/grain/nav/NLU/safety) ---
import {parseWeekdayClock,TAB_SUBS,normalizeSub,ALL_ACTION_TYPES,summarizeGrainFetch,isMutationRequest,isNavigateRequest,reportActionLabel} from '../utils/aiAssistant';
const full=buildAssistantSnapshot({
 students:[
  {id:'judy',name:'Judy Hossam El-Din',nameAr:'جودي حسام الدين',groupId:'gJ',parentPhone:'+201001234567'},
  {id:'karma',name:'Karma Amir',nameAr:'كارما أمير',groupId:'gJ'},
  {id:'malek',name:'Malek Fawzan',nameAr:'مالك فوزان',groupId:'gM'},
  {id:'arch',name:'Archived Kid',status:'archived',groupId:'gJ'},
 ],
 groups:[
  {id:'gJ',name:'Judy Hossam El-Din',type:'offline',pricePerSession:150,sessionCount:4,monthlyPackagePrice:600,schedules:[{day:'Saturday',time:'09:00'}]},
  {id:'gM',name:'Malek Fawzan',type:'online',sessionCount:8,monthlyPackagePrice:800,schedules:[{day:'Saturday',time:'17:00'}]},
 ],
 lessons:[
  {id:'les1',groupId:'gJ',groupName:'Judy Hossam El-Din',date:'2026-12-19',time:'09:00',status:'scheduled',type:'offline',sessionNumber:2,totalSessionsInPackage:4,
   report:{studentAttendance:{karma:'present'},studentPayments:{karma:{status:'pending',amount:150}}}},
  {id:'les2',groupId:'gM',groupName:'Malek Fawzan',date:'2026-12-18',time:'17:00',status:'completed',type:'online',sessionNumber:8,totalSessionsInPackage:8},
  {id:'les3',groupId:'gM',groupName:'Malek Fawzan',date:'2026-12-25',time:'17:00',status:'scheduled',type:'online'},
  {id:'les4',groupId:'gJ',groupName:'Judy Hossam El-Din',date:'2026-12-19',time:'20:00',status:'scheduled',type:'offline'},
 ],
 payments:[{id:'p9',studentId:'judy',studentName:'Judy Hossam El-Din',amountDue:600,amountPaid:0,status:'pending'}],
 todos:[],
 lernstudioSets:[
  {id:'set1',title:'Tiere',level:'A1',setKind:'vocab',contentOrigin:'teacher_created',grade:'Grade 5',topic:'Animals',
   items:[{id:'w1',german:'Hund',arabic:'كلب',article:'der'},{id:'w2',german:'Katze',arabic:'قطة',article:'die'}]},
  {id:'setB',title:'Builtin Set',level:'B1',setKind:'vocab',contentOrigin:'builtin',items:[{id:'wb1',german:'Haus',arabic:'بيت'}]},
  {id:'setDel',title:'Deleted',level:'A1',deleted:true,items:[]},
 ],feeForStudent:(st:any,grp:any)=>grp?.pricePerSession||0},new Date(2026,11,19,12,0));
// Snapshot: roster/fee/pay, archived id+name only, sets title fix, missingLessons
const les1=full.upcomingLessons.find((l:any)=>l.id==='les1');
assert.ok(les1.roster.some((r:any)=>r.id==='judy'&&r.fee===150),'roster fee from pricing');
assert.equal(les1.roster.find((r:any)=>r.id==='karma')?.pay,'pending','roster explicit pending');
assert.ok(!les1.roster.some((r:any)=>r.id==='arch'),'archived not in roster');
assert.equal(les1.offline,true);assert.equal(les1.groupId,'gJ');
const archSnap=full.students.find((x:any)=>x.id==='arch');
assert.deepEqual(Object.keys(archSnap).sort(),['archived','id','name'],'archived snapshot id+name only');
assert.equal(full.sets.find((x:any)=>x.id==='set1')?.name,'Tiere','set title not name bug');
assert.ok(!full.sets.some((x:any)=>x.id==='setDel'),'deleted set filtered');
assert.ok(full.recordings.missingLessons.some((l:any)=>l.id==='les2'),'grain missingLessons');
// Report action: parse + deterministic label + stripping
const rep1=parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'save_lesson_report',lessonId:'les1',attendance:{judy:'present',karma:'absent'},taught:'Präteritum',homework:'صفحة ٥',label:'x'}]}),full,'سجل تقرير حصة جودي حسام الدين غابت كارما شرحنا Präteritum الواجب صفحة 5');
assert.equal(rep1.actions?.length,1,'report action accepted');
assert.ok(rep1.actions?.[0].label.includes('غايب: كارما أمير'),'report label absent names');
assert.ok(rep1.actions?.[0].label.includes('اللي اتشرح: Präteritum'),'report label taught verbatim');
assert.ok(rep1.actions?.[0].label.includes('مدفوعين تلقائيًا (جودي حسام الدين) بإجمالي 150'),'offline auto-paid total, pending absent excluded');
assert.ok(rep1.actions?.[0].label.includes('تحديث تقرير'),'existing report update wording');
for(const bad of [
 {type:'save_lesson_report',lessonId:'les3',taught:'x',label:'x'}, // future
 {type:'save_lesson_report',lessonId:'les4',taught:'x',label:'x'}, // today not started
 {type:'save_lesson_report',lessonId:'les1',attendance:{malek:'present'},label:'x'}, // not roster
 {type:'save_lesson_report',lessonId:'les1',taught:'x',paymentStatus:'paid',label:'x'}, // payment field
 {type:'save_lesson_report',lessonId:'les1',label:'x'}, // empty payload
 {type:'save_lesson_report',lessonId:'nope',taught:'x',label:'x'},
]) assert.equal(parseAssistantReply(JSON.stringify({reply:'x',actions:[bad]}),full,'سجل تقرير').actions?.length,0,'report strip '+JSON.stringify(bad).slice(0,60));
const repOnline=parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'save_lesson_report',lessonId:'les2',taught:'Wohnen',label:'x'}]}),full,'سجل تقرير حصة مالك فوزان شرحنا Wohnen');
assert.ok(repOnline.actions?.[0].label.includes('مفيش دفع تلقائي'),'online no-payment claim');
assert.ok(repOnline.actions?.[0].label.includes('آخر حصة في الدورة'),'cycle-end due warning');
assert.equal(classifyIntent('سجل تقرير الحصة وحضور الطلاب'),'report');
assert.equal(localReportDraft('سجل تقرير آخر حصة شرحنا كذا والواجب كذا',full),null,'save request not swallowed by draft');
assert.ok(localReportDraft('اكتب تقرير آخر حصة',sat),'bare draft still drafts');
// Portal: parse strips token fields, archived refused, local parser + clarify + bulk
const por1=parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'portal_link',op:'whatsapp',studentId:'judy',token:'SECRETTOKEN123',url:'https://x/#/parent/SECRET',phone:'0100',label:'x'}]}),full,'ابعت رابط بوابة جودي حسام الدين واتساب');
assert.equal(por1.actions?.length,1);assert.ok(!JSON.stringify(por1.actions).includes('SECRET'),'portal token stripped from action');
assert.ok(!por1.actions?.[0].label.includes('SECRET'),'portal label token-free');
assert.equal(parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'portal_link',op:'create',studentId:'arch',label:'x'}]}),full,'اعمل رابط بوابة').actions?.length,0,'archived portal create refused');
assert.equal(parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'portal_link',op:'revoke',studentId:'arch',label:'x'}]}),full,'اوقف رابط بوابة Archived Kid').actions?.length,1,'archived portal revoke allowed');
assert.ok(sanitizeAssistantText('الرابط https://example.com/#/parent/abcDEF123456 هنا').includes('محجوب'),'portal url scrubbed');
assert.ok(sanitizeAssistantText('شوف https://example.com/some/long/path1234567890').includes('https://example.com'),'real URL preserved');
const porLocal:any=parseLocalCommand('ابعت رابط بوابة جودي حسام الدين واتساب',full);
assert.equal(porLocal?.actions?.[0]?.type,'portal_link');assert.equal(porLocal.actions[0].op,'whatsapp');assert.equal(porLocal.actions[0].studentId,'judy');
const porClarify:any=parseLocalCommand('ابعت رابط البوابة واتساب',full);
assert.equal(porClarify?.kind,'clarify','portal slot-fill missing student');
const porFilled:any=parseLocalCommand('جودي حسام الدين',full,porClarify.pending);
assert.equal(porFilled?.actions?.[0]?.studentId,'judy','portal slot filled');
const porBulk:any=parseLocalCommand('اعمل روابط بوابة كل الطلاب',full);
assert.ok(porBulk.reply.includes('صفحة بوابة'),'bulk portal refused pointing to page');
// Sets: parse/labels/stripping
const setAdd=parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'add_set_words',setId:'set1',words:[{german:'Vogel',arabic:'طائر',article:'der'}],label:'x'}]}),full,'ضيف كلمة Vogel لسيت Tiere');
assert.equal(setAdd.actions?.length,1);assert.ok(setAdd.actions?.[0].label.includes('Vogel'));
assert.equal(parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'add_set_words',setId:'setB',words:[{german:'x'}],label:'x'}]}),full,'ضيف كلمة').actions?.length,0,'word add into B1 set refused');
assert.equal(parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'add_set_words',setId:'set1',words:Array.from({length:21},(_,i)=>({german:'w'+i})),label:'x'}]}),full,'ضيف كلمات').actions?.length,0,'words cap 20');
const setUpd=parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'update_set_word',setId:'set1',wordId:'w1',german:'Hund',arabic:'كلب كبير',label:'x'}]}),full,'عدل كلمة Hund في سيت Tiere');
assert.ok(setUpd.actions?.[0].label.includes('der Hund'),'set word old label');
assert.equal(parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'update_set',setId:'set1',grade:'B1',label:'x'}]}),full,'عدل سيت Tiere').actions?.length,0,'update_set B1 rejected not clamped');
const setRename=parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'update_set',setId:'set1',name:'Tiere 2',label:'x'}]}),full,'غير اسم سيت Tiere');
assert.ok(setRename.actions?.[0].label.includes('Tiere ← Tiere 2'),'update_set old->new label');
assert.equal(classifyIntent('ضيف كلمة لسيت الحيوانات'),'sets','sets intent before students');
// Grain: local parser + summary + validation
const grainLocal:any=parseLocalCommand('هات التسجيلات الجديدة من Grain',full);
assert.equal(grainLocal?.actions?.[0]?.type,'fetch_grain_recordings');
const grainSync:any=parseLocalCommand('زامن التسجيلات',full);
assert.equal(grainSync?.actions?.[0]?.type,'fetch_grain_recordings','زامن التسجيلات is Grain not sync_now');
const grainOpen:any=parseLocalCommand('افتح التسجيلات',full);
assert.equal(grainOpen?.actions?.[0]?.type,'navigate','افتح التسجيلات stays navigate');
assert.equal(parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'fetch_grain_recordings',lessonId:'les1',label:'x'}]}),full,'هات تسجيل الحصة').actions?.length,0,'grain offline lesson stripped');
assert.ok(summarizeGrainFetch({success:true,newCount:2,autoMatchedLessonIds:['les2'],recordings:[]},{lessonsById:{les2:{group:'Malek Fawzan',date:'2026-12-18'}}}).includes('2 تسجيل جديد'));
assert.ok(summarizeGrainFetch({success:true,newCount:0,autoMatchedLessonIds:[],recordings:[]}).includes('مفيش تسجيلات جديدة'));
assert.ok(summarizeGrainFetch({success:false,errorCode:'RATE_LIMITED'}).includes('استنى'));
assert.ok(summarizeGrainFetch({success:false,errorCode:'PLAN_QUOTA_RESTRICTED'}).includes('خطة Grain'));
assert.ok(!summarizeGrainFetch({success:false,errorCode:'NETWORK_ERROR'}).includes('خطة Grain'),'quota wording only for quota code');
assert.ok(summarizeGrainFetch({success:true,newCount:1,autoMatchedLessonIds:[],truncated:true,recordings:[]}).includes('⚠️'),'truncated warning');
// Navigation: anti-downgrade open_*, TAB_SUBS, aliases longest-first
for(const openA of [{type:'open_modal',modal:'add_student',label:'x'},{type:'open_student',studentId:'judy',label:'x'},{type:'open_group',groupId:'gJ',label:'x'},{type:'navigate',tab:'students',label:'x'}])
 assert.equal(parseAssistantReply(JSON.stringify({reply:'x',actions:[openA]}),full,'ضيف طالب جديد لجروب مالك فوزان').actions?.length,0,'anti-downgrade '+openA.type);
assert.equal(normalizeSub('payments','accounts'),'accounts');
assert.equal(normalizeSub('payments','banana'),undefined,'unknown sub normalized away');
assert.equal(normalizeSub('payments','student_payments'),'student-payments');
assert.ok(TAB_SUBS.settings.includes('about')&&TAB_SUBS.worship.includes('prayer'));
const navSchool:any=parseLocalCommand('افتح جدول المدرسة',full);
assert.equal(navSchool?.actions?.[0]?.tab,'schoolSchedule','جدول المدرسة before الجدول');
const navPrayer:any=parseLocalCommand('افتح مواقيت الصلاة',full);
assert.equal(navPrayer?.actions?.[0]?.tab,'worship');assert.equal(navPrayer.actions[0].sub,'prayer');
const navArchive:any=parseLocalCommand('افتح الأرشيف',full);
assert.equal(navArchive?.actions?.[0]?.tab,'students');assert.equal(navArchive.actions[0].sub,'archive');
const navUpdate:any=parseLocalCommand('افتح التحديث',full);
assert.equal(navUpdate?.actions?.[0]?.tab,'settings');assert.equal(navUpdate.actions[0].sub,'about');
const navFin:any=parseLocalCommand('وديني صفحة المالية الحسابات',full);
assert.equal(navFin.actions[0].sub,'accounts');
assert.equal(isNavigateRequest('عدل صفحة الطالب جودي'),false,'صفحة+mutation not navigate');
assert.ok(!parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'navigate',tab:'payments',sub:'banana',label:'x'}]}),full,'افتح المالية').actions?.[0].label.includes('banana'),'unknown sub not in label');
// Prompt contains every action type + subs
const fullPrompt=buildAssistantPrompt('سجل تقرير وابعت رابط وضيف كلمة وهات التسجيلات',full,[],[]);
for(const ty of ALL_ACTION_TYPES) assert.ok(fullPrompt.includes(ty),'prompt lists '+ty);
assert.ok(fullPrompt.includes('student-payments')&&fullPrompt.includes('prayer'),'prompt lists subs');
// NLU: Malek exact, garbage clarify, Judy Wed 9am, weekday/clock parser
const malekExact:any=parseLocalCommand('ضيف عبد الرحمن مدحت جريد 9 لجروب مالك فوزان',full);
assert.equal(malekExact?.actions?.[0]?.name,'عبد الرحمن مدحت','Malek exact name extraction');
assert.equal(malekExact.actions[0].groupId,'gM');
const garbage1:any=parseLocalCommand('تعرف مالك فوزان عايز اضيف طالب للجروب بتاعه',full);
assert.equal(garbage1?.kind,'clarify','تعرف مالك… clarifies, no garbage student');
assert.ok(garbage1.reply.includes('اسمه إيه'),'clarify asks student name');
const garbageFilled:any=parseLocalCommand('لا اسمه عبد الرحمن مدحت جريد 9',full,garbage1.pending);
assert.equal(garbageFilled?.actions?.[0]?.name,'عبد الرحمن مدحت','لا اسمه correction + name/grade answer');
assert.equal(garbageFilled.actions[0].grade,'Grade 9');
const judyMove:any=parseLocalCommand('غير ميعاد جودي حسام الدين من السبت للأربع الساعة 9 الصبح',full);
assert.equal(judyMove?.actions?.[0]?.type,'change_group_time');
assert.equal(judyMove.actions[0].weekday,3,'Judy target Wednesday');
assert.equal(judyMove.actions[0].time,'09:00','Judy 9am not 9pm');
assert.equal(judyMove.actions[0].groupId,'gJ');
assert.deepEqual(parseWeekdayClock('من السبت للتلات الساعة ٩ ونص بليل'),{weekday:2,fromWeekday:6,time:'21:30'});
assert.equal(parseWeekdayClock('يوم الحد الساعة 4 العصر').weekday,0);
assert.equal(parseWeekdayClock('يوم الحد الساعة 4 العصر').time,'16:00');
assert.equal(parseWeekdayClock('الاتنين الساعة 12 الضهر').time,'12:00');
assert.equal(parseWeekdayClock('الخميس الساعة 6 المغرب').time,'18:00');
assert.equal(parseWeekdayClock('الجمعة الساعة 7 إلا ربع مساءا').time,'18:45');
assert.equal(isMutationRequest('مين اللي دفع؟'),false,'question not mutation');
assert.equal(isPaymentMessagesQuestion('مين اللي سدد؟'),true);
assert.equal(isPaymentMessagesQuestion('مين اللي حول؟'),true);
assert.ok(localInstantAnswer('مين عليه فلوس؟',full)?.includes('ليك'),'مين عليه فلوس wording ليك');
assert.ok(localInstantAnswer('مين عليه فلوس؟',full)?.includes('Judy'),'debtors listed');
// Pending traps: unrelated escapes, correction not cancel
const pendAdd:any=parseLocalCommand('عايز اضيف طالب لجروب مالك فوزان',full);
const escaped:any=parseLocalCommand('افتح المالية الحسابات',full,pendAdd.pending);
assert.equal(escaped?.actions?.[0]?.type,'navigate','unrelated command escapes pending');
// Safety: price grounding, zero wipe, conflicts, model phone strip, clarify preserve
assert.equal(parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'update_group',groupId:'gM',price:999,label:'x'}]}),full,'غير سعر جروب مالك فوزان').actions?.length,0,'invisible price stripped');
assert.equal(parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'update_group',groupId:'gM',price:0,label:'x'}]}),full,'خلي سعر جروب مالك فوزان 0').actions?.length,1,'explicit zero allowed');
assert.equal(parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'update_group',groupId:'gM',pricePerSession:0,label:'x'}]}),full,'عدل جروب مالك فوزان').actions?.length,0,'invisible zero wipe rejected');
const conflict=parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'cancel_lesson',lessonId:'les3',label:'x'},{type:'delete_lesson',lessonId:'les3',label:'x'}]}),full,'الغي وامسح حصة مالك فوزان');
assert.equal(conflict.actions?.length,1,'same-target conflict drops later');
assert.ok(conflict.reply.includes('متعارضة'),'conflict reported honestly');
const modelPhone=parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'add_student',name:'عمر سامي',groupId:'gM',parentPhone:'01001234567',notes:'سر',label:'x'}]}),full,'ضيف عمر سامي لجروب مالك فوزان');
assert.ok(!(modelPhone.actions?.[0] as any).parentPhone,'model parentPhone stripped');
assert.ok(!(modelPhone.actions?.[0] as any).notes,'model notes stripped');
const clarifyKeep=parseAssistantReply(JSON.stringify({reply:'تقصد جودي حسام ولا جودي محمد؟',actions:[]}),full,'غير ميعاد جودي');
assert.ok(clarifyKeep.reply.includes('تقصد'),'clarifying question preserved');
// View wiring pins
for(const pin of ['executeTeacherCommand','execPortalLink','fetch_grain_recordings','save_lesson_report','gluck-open-notifications','goToTabWhenPagesClosed','whitespace-pre-wrap','portalNotes','restore_set','summarizeGrainFetch','validateSetWordsInput'])
 assert.ok(viewSrc.includes(pin),'view wiring '+pin);
assert.ok(!viewSrc.includes("notifications:()=>app.setActiveTab('home')"),'notifications modal not home landing');
const appSrc2=readFs2(new URL('../App.tsx',import.meta.url),'utf8');
assert.ok(appSrc2.includes('gluck-open-notifications')&&appSrc2.includes('NotificationsModal'),'App global notifications opener');
const execSrc=readFs2(new URL('../services/teacherCommandExecutors.ts',import.meta.url),'utf8');
assert.ok(execSrc.includes('isStudentMatchingLessonWeek(s.scheduleRecurrence, lesson.date)'),'executor roster recurrence filter');
assert.ok(execSrc.includes("homeworkStatus: 'assigned'"),'executor homeworkStatus assigned');
console.log('boody 8-team partials ok');

// --- cross-review 2026-12-19 (19 P1 findings) ---
import {isPlausibleName,isNegatedRequest,isQuestionOnlyRequest,portalVerbOk,parseWeekdayClock as pwc2,localReportDraft as lrd2} from '../utils/aiAssistant';
const cross2=buildAssistantSnapshot({
 students:[
  {id:'judyH',name:'Judy Hossam El-Din',nameAr:'جودي حسام الدين',groupId:'gJ',parentPhone:'+201001234567',notes:'رقم 01001234567 ورابط https://example.com/#/parent/SECRET123'},
  {id:'judyM',name:'Judy Mahmoud',nameAr:'جودي محمود',groupId:'gM'},
  {id:'karma2',name:'Karma Amir',nameAr:'كارما أمير',groupId:'gJ'},
  {id:'sara',name:'Sara Khaled',nameAr:'سارة خالد',groupId:'gJ',scheduleRecurrence:'biweekly_b'},
  {id:'omar2',name:'Omar Samy',nameAr:'عمر سامي',groupId:'gJ'},
  {id:'archJudy',name:'Judy Archived',nameAr:'جودي أرشيف',groupId:'gJ',status:'archived'},
 ],
 groups:[
  {id:'gJ',name:'Judy Hossam El-Din',type:'offline',pricePerSession:150,sessionCount:4,monthlyPackagePrice:600,schedules:[{day:'Saturday',time:'09:00'}]},
  {id:'gM',name:'Judy Mahmoud',type:'online',pricePerSession:100,sessionCount:8,monthlyPackagePrice:800,schedules:[{day:'Saturday',time:'17:00'}]},
  {id:'gEmpty',name:'Malek Fawzan',nameAr:'مالك فوزان',type:'online',schedules:[{day:'Friday',time:'17:00'}]},
 ],
 lessons:[
  {id:'lesOff',groupId:'gJ',groupName:'Judy Hossam El-Din',date:'2026-12-19',time:'09:00',status:'scheduled',type:'offline',
   report:{studentAttendance:{karma2:'present'},studentPayments:{karma2:{status:'pending',amount:150},omar2:{status:'paid',amount:150}}}},
  {id:'lesOn',groupId:'gM',groupName:'Judy Mahmoud',date:'2026-12-18',time:'17:00',status:'completed',type:'online',sessionNumber:8,totalSessionsInPackage:8,
   report:{paymentStatus:'paid',amountPaid:300,arabicTopicsExplained:'Wohnen'}},
  {id:'lesInPerson',groupId:'gM',groupName:'Judy Mahmoud',date:'2026-12-19',time:'11:00',status:'scheduled',type:'in_person'},
  {id:'lesJudyH',groupId:'gJ',groupName:'Judy Hossam El-Din',date:'2026-12-18',time:'09:00',status:'completed',type:'offline',
   report:{arabicTopicsExplained:'Wohnen',homework:'صفحة 5'}},
 ],
 payments:[{id:'pJ',studentId:'judyH',studentName:'Judy Hossam El-Din',amountDue:600,amountPaid:0,status:'pending'}],
 todos:[],
 lernstudioSets:[{id:'setX',title:'Tiere',level:'A2',grade:'Grade 9',topic:'Animals',items:[{id:'w1',german:'Hund',arabic:'كلب',article:'der'}]}],
 feeForStudent:(st:any,grp:any)=>grp?.pricePerSession||0,
 matchingWeek:(rec:any)=>rec!=='biweekly_b',
},new Date(2026,11,19,12,0));
const act2=(a:any,q='')=>parseAssistantReply(JSON.stringify({reply:'x',actions:[a]}),cross2,q);
const loc2=(q:string,pend?:any)=>parseLocalCommand(q,cross2,pend) as any;
// 1 portal whatsapp phone
assert.equal(act2({type:'portal_link',op:'whatsapp',studentId:'judyM',label:'x'},'ابعت رابط بوابة جودي محمود واتساب').actions?.length,0,'1 whatsapp no phone dropped');
assert.equal(loc2('ابعت رابط بوابة جودي محمود واتساب')?.actions?.length,0,'1 local whatsapp no phone refused');
assert.ok(loc2('ابعت رابط بوابة جودي محمود واتساب')?.reply.includes('اختيار مشاركة'),'1 no share picker wording');
assert.ok(viewSrc.includes('formatWhatsAppPhone')&&viewSrc.includes('^\\d{10,15}$'),'1 executor phone validity');
// 2 offline stamp disclosure incl non-roster biweekly, already-paid excluded
const repOff=act2({type:'save_lesson_report',lessonId:'lesOff',attendance:{judyH:'present'},taught:'Wohnen',label:'x'},'سجل تقرير حصة جودي حسام الدين الحضور تمام شرحنا Wohnen');
assert.equal(repOff.actions?.length,1,'2 report accepted');
assert.ok(repOff.actions?.[0].label.includes('سارة خالد'),'2 non-roster biweekly disclosed');
assert.ok(repOff.actions?.[0].label.includes('بإجمالي 300'),'2 total judy+sara, paid omar excluded');
assert.ok(repOff.actions?.[0].label.includes('مدفوعين أصلًا')&&repOff.actions?.[0].label.includes('عمر سامي'),'2 already-paid named');
assert.ok(repOff.actions?.[0].label.includes('مستثنى')&&repOff.actions?.[0].label.includes('كارما أمير'),'2 pending excluded named');
const repInPerson=act2({type:'save_lesson_report',lessonId:'lesInPerson',taught:'Wohnen',label:'x'},'سجل تقرير حصة جودي محمود شرحنا Wohnen');
assert.ok(repInPerson.actions?.[0].label.includes('مفيش دفع تلقائي'),'2 in_person not offline auto-pay');
const repPaidWarn=act2({type:'save_lesson_report',lessonId:'lesOn',taught:'Wohnen',label:'x'},'سجل تقرير حصة جودي محمود شرحنا Wohnen');
assert.ok(repPaidWarn.actions?.[0].label.includes('مدفوعة أصلًا بمبلغ 300'),'2 online re-save paid warning');
const noFeeSnap=buildAssistantSnapshot({students:[{id:'a',name:'A B',groupId:'g'}],groups:[{id:'g',name:'G',type:'offline',monthlyPackagePrice:600,sessionCount:4}],lessons:[{id:'l',groupId:'g',groupName:'G',date:'2026-12-19',time:'09:00',status:'scheduled',type:'offline'}]},new Date(2026,11,19,12,0));
assert.equal(noFeeSnap.upcomingLessons[0].roster[0].fee,0,'2 no monthly/sessionCount fee fallback');
// 3 same-set one mutation
const twoSet=parseAssistantReply(JSON.stringify({reply:'x',actions:[
 {type:'add_set_words',setId:'setX',words:[{german:'Vogel'}],label:'x'},
 {type:'update_set',setId:'setX',name:'Tiere 2',label:'x'}]}),cross2,'ضيف كلمة Vogel لسيت Tiere وغير اسمه');
assert.equal(twoSet.actions?.length,1,'3 one set mutation per batch');
assert.ok(twoSet.reply.includes('متعارضة'),'3 dropped set step reported');
// 4 negation/question gate
for(const q of ['مش عايز اغير ميعاد جودي حسام الدين','مش عايز الغي حصة جودي حسام الدين','مش عايز اوقف رابط بوابة جودي حسام الدين','متجددش رابط بوابة جودي حسام الدين','مش عايز اخلي سعر جروب جودي حسام الدين 800','مش عايزك تجيب التسجيلات','متروحش للمالية','اوعى تروح للمالية'])
 assert.equal(loc2(q)?.actions?.length,0,'4 negation local: '+q);
assert.equal(loc2('هل ألغي حصة جودي حسام الدين؟'),null,'4 question local falls through');
assert.equal(act2({type:'cancel_lesson',lessonId:'lesOff',label:'x'},'هل ألغي حصة جودي حسام الدين؟').actions?.length,0,'4 question model action stripped');
assert.equal(act2({type:'navigate',tab:'payments',label:'x'},'متروحش للمالية').actions?.length,0,'4 negated navigate stripped');
const pendAdd2={kind:'add_student',slots:{groupId:'gM',groupName:'Judy Mahmoud'},missing:['name']};
assert.equal(loc2('أنا مش عايز اضيف طالب',pendAdd2)?.actions?.length,0,'4 negation no pending hijack');
assert.ok(!loc2('شروحات المالية')?.actions?.length,'4 شروحات روح substring no navigate');
assert.ok(isNegatedRequest('مش عايز اغير')&&isQuestionOnlyRequest('هل ألغي حصة؟'),'4 gate helpers');
// 5 portal verb binding
assert.equal(act2({type:'portal_link',op:'revoke',studentId:'judyH',label:'x'},'ابعت رابط بوابة جودي حسام الدين واتساب').actions?.length,0,'5 revoke needs revoke verb');
assert.equal(act2({type:'portal_link',op:'regenerate',studentId:'judyH',label:'x'},'اوقف رابط بوابة جودي حسام الدين').actions?.length,0,'5 regenerate needs renew verb');
assert.equal(act2({type:'portal_link',op:'whatsapp',studentId:'judyH',label:'x'},'جدد رابط بوابة جودي حسام الدين').actions?.length,0,'5 whatsapp needs send verb');
assert.equal(act2({type:'portal_link',op:'create',studentId:'judyH',label:'x'},'ابعت رابط بوابة جودي حسام الدين واتساب').actions?.length,0,'5 create needs create verb');
assert.equal(act2({type:'portal_link',op:'status',studentId:'judyH',label:'x'},'اعمل رابط بوابة جودي حسام الدين').actions?.length,0,'5 status needs status question');
assert.equal(act2({type:'portal_link',op:'whatsapp',studentId:'judyH',label:'x'},'ابعت رابط البوابة واتساب').actions?.length,0,'5 guessed student no name stripped');
assert.equal(loc2('احذف طالبة جودي حسام الدين وابعت رابط بوابتها واتساب'),null,'5 delete+send-link: whole message to model (round-22/24 routing, supersedes local whatsapp)');
assert.ok(portalVerbOk('revoke','احذف رابط بوابة جودي')&&!portalVerbOk('revoke','احذف طالبة جودي وابعت رابط'),'5 verb helper');
// 6 ambiguity holes
assert.equal(ambiguousNamesIn('لجودي حصة امتى',cross2).length,1,'6 لجودي clitic ambiguous');
assert.equal(ambiguousNamesIn('بجودي حسام حصة امتى',cross2).length,0,'6 بجودي حسام disambiguated');
assert.equal(loc2('ابعت رابط بوابة جودي حسام واتساب')?.actions?.[0]?.studentId,'judyH','6 distinguishing token resolves');
assert.equal(act2({type:'add_lesson',groupId:'gJ',date:'2026-12-25',time:'09:00',label:'x'},'ضيف حصة لجودي يوم الجمعة').actions?.length,0,'6 add_lesson ambiguous group dropped');
assert.equal(act2({type:'add_student',name:'ليان سامي',groupId:'gJ',label:'x'},'ضيف ليان سامي لجروب جودي').actions?.length,0,'6 add_student ambiguous group dropped');
const porClarify2=loc2('ابعت رابط البوابة واتساب');
assert.ok(!porClarify2.reply.includes('أرشيف'),'6 archived excluded from clarify list');
// 7 garbage names
for(const badName of ['123','!!!!','a','أحمد 150','جدا','طالب جديد','مش عارف','لسه معرفش','اسمه أحمد'])
 assert.equal(act2({type:'add_student',name:badName,groupId:'gM',label:'x'},'ضيف طالب لجروب جودي محمود').actions?.length,0,'7 garbage name: '+badName);
assert.equal(isPlausibleName('عمر سامي'),true,'7 plausible name');
assert.equal(loc2('123',pendAdd2)?.kind,'clarify','7 pending garbage answer re-asks');
assert.equal(loc2('مش عارف',pendAdd2)?.kind,'clarify','7 pending مش عارف re-asks');
assert.equal(act2({type:'add_student',name:'عمر سامي',groupId:'gM',label:'x'},'ضيف عمر سامي لجروب جودي محمود').actions?.length,1,'7 namesake different group allowed');
assert.equal(act2({type:'add_student',name:'عمر سامي',groupId:'gJ',label:'x'},'ضيف عمر سامي لجروب جودي حسام الدين').actions?.length,0,'7 namesake same group dup');
const gradeLocal=loc2('ضيف عبدالرحمن مدحت تاسع لجروب جودي محمود');
assert.equal(gradeLocal?.actions?.[0]?.name,'عبدالرحمن مدحت','7 تاسع not part of name');
assert.equal(gradeLocal?.actions?.[0]?.grade,'Grade 9','7 تاسع extracted as grade');
assert.equal(act2({type:'update_student',studentId:'judyH',name:'123',label:'x'},'غير اسم جودي حسام الدين').actions?.length,0,'7 rename garbage rejected');
assert.equal(act2({type:'add_group',name:'!!!!',days:[5],time:'18:00',label:'x'},'اعمل جروب يوم الجمعة الساعة 6').actions?.length,0,'7 group garbage rejected');
// 8 money grounding meaning
const bundlePrice=act2({type:'update_group',groupId:'gJ',pricePerSession:800,label:'x'},'خلي سعر باقة جروب جودي حسام الدين 800');
assert.equal((bundlePrice.actions?.[0] as any)?.price,800,'8 باقة price is bundle field');
assert.equal((bundlePrice.actions?.[0] as any)?.pricePerSession,undefined,'8 باقة not per-session');
assert.equal(act2({type:'update_group',groupId:'gJ',price:9,label:'x'},'خلي سعر جروب جودي حسام الدين اللي في جريد 9').actions?.length,0,'8 grade number not price context');
assert.equal(act2({type:'update_group',groupId:'gJ',pricePerSession:150,label:'x'},'خلي سعر جروب جودي حسام الدين -150').actions?.length,0,'8 negative sign flip rejected');
assert.equal(act2({type:'record_payment',paymentId:'pJ',amount:100,label:'x'},'سجل دفع جودي حسام الدين').actions?.length,0,'8 record_payment amount grounded');
assert.equal(act2({type:'record_payment',paymentId:'pJ',amount:100,label:'x'},'سجل دفع جودي حسام الدين 100').actions?.length,1,'8 record_payment amount in question');
assert.equal(act2({type:'advance_payment',studentId:'judyH',amount:800,lessons:4,label:'x'},'سجل دفع مقدم لجودي حسام الدين').actions?.length,0,'8 advance amount grounded');
assert.equal(act2({type:'add_finance',kind:'expense',amount:50,label:'x'},'سجل مصروف كتب').actions?.length,0,'8 add_finance amount grounded');
assert.equal(act2({type:'add_finance',kind:'expense',amount:50,label:'x'},'سجل مصروف 50 كتب').actions?.length,1,'8 add_finance amount in question');
const inventedCount=act2({type:'add_group',name:'مجموعة النور',days:[5],time:'18:00',sessionCount:8,label:'x'},'اعمل جروب مجموعة النور يوم الجمعة الساعة 6 المغرب');
assert.equal((inventedCount.actions?.[0] as any)?.sessionCount,undefined,'8 invented sessionCount stripped');
const inventedBundle=act2({type:'update_payment_plan',studentId:'judyH',plan:'custom_bundle',bundleSize:8,label:'x'},'غير خطة دفع جودي حسام الدين لباقة مخصصة');
assert.equal((inventedBundle.actions?.[0] as any)?.bundleSize,undefined,'8 invented bundleSize stripped');
assert.equal(act2({type:'update_payment_plan',studentId:'judyH',plan:'8_lessons',label:'x'},'غير خطة دفع جودي حسام الدين').actions?.length,0,'8 invented bundle plan dropped');
// 9 report grounding/draft
assert.equal(act2({type:'save_lesson_report',lessonId:'lesOff',attendance:{karma2:'absent'},taught:'Wohnen',homework:'صفحة 5',label:'x'},'سجل تقرير').actions?.length,0,'9 bare report invented content stripped');
const futureDraft=buildAssistantSnapshot({students:[],groups:[{id:'g',name:'G'}],lessons:[{id:'l',groupId:'g',groupName:'G',date:'2026-12-20',time:'09:00',status:'completed',report:{arabicTopicsExplained:'Wohnen'}}]},new Date(2026,11,19,12,0));
assert.equal(lrd2('اكتب تقرير آخر حصة',futureDraft),null,'9 draft only date<=today');
assert.equal(lrd2('اكتب تقرير آخر حصة مالك فوزان',cross2),null,'9 named group mismatch no fallback');
assert.ok(lrd2('اكتب تقرير آخر حصة جودي حسام',cross2)?.draft.text.includes('Judy Hossam'),'9 جودي حسام exact draft');
// 10 weekday binding + word numeral
assert.equal(act2({type:'add_lesson',groupId:'gJ',date:'2026-12-20',time:'09:00',label:'x'},'ضيف حصة جروب جودي حسام الدين يوم الجمعة الساعة 9 الصبح').actions?.length,0,'10 add_lesson weekday mismatch');
assert.equal(act2({type:'add_lesson',groupId:'gJ',date:'2026-12-25',time:'09:00',label:'x'},'ضيف حصة جروب جودي حسام الدين يوم الجمعة الساعة 9 الصبح').actions?.length,1,'10 add_lesson weekday match');
assert.equal(act2({type:'add_group',name:'مجموعة النور',days:[5],time:'18:00',label:'x'},'اعمل جروب مجموعة النور يوم السبت الساعة 6').actions?.length,0,'10 add_group weekday mismatch');
assert.equal(pwc2('يوم الجمعة تسعة الصبح').time,'09:00','10 تسعة الصبح word numeral');
// 11 portal slot-fill keeps action through re-parse
const porFilled2=loc2('جودي حسام الدين',porClarify2.pending);
assert.equal(porFilled2?.actions?.[0]?.type,'portal_link','11 slot filled');
const porReparsed=parseAssistantReply(JSON.stringify({reply:'x',actions:porFilled2.actions}),cross2,`${porClarify2.pending.slots.originalQuestion} جودي حسام الدين`,{local:true});
assert.equal(porReparsed.actions?.length,1,'11 re-parse with original question keeps portal');
assert.ok(viewSrc.includes('pendingOriginal'),'11 view carries original question');
// 12 stale card fail-closed
for(const pin of ['cardAt','expired','labelsChanged','setPendingBoth(freshActions)','مش هنفذ حاجة قديمة','أكتر من ١٠ دقايق'])
 assert.ok(viewSrc.includes(pin),'12 stale card pin '+pin);
// 13 archived executor guards
assert.ok(viewSrc.includes("a.op!=='revoke'")&&viewSrc.includes('مؤرشف — رابط البوابة'),'13 portal archived executor guard');
assert.ok(viewSrc.includes('مش هحفظ تقريرها'),'13 report archived view guard');
assert.ok(execSrc.includes('لا يمكن حفظ تقريرها'),'13 report archived executor guard');
// 14 scrub portal URLs / notes
const judySnap2=cross2.students.find((x:any)=>x.id==='judyH');
assert.ok(!judySnap2.notes.includes('SECRET123')&&!judySnap2.notes.includes('01001234567'),'14 student notes scrubbed before prompt');
const taughtScrub=act2({type:'save_lesson_report',lessonId:'lesOff',taught:'Wohnen https://example.com/#/parent/SECRET123',label:'x'},'سجل تقرير حصة جودي حسام الدين شرحنا Wohnen https://example.com/#/parent/SECRET123');
assert.ok(!JSON.stringify(taughtScrub.actions).includes('SECRET123'),'14 taught portal URL scrubbed');
// 15 local navigate downgrade
assert.equal(loc2('افتح صفحة الطلاب وضيف طالب ليان سامي لجروب جودي محمود')?.actions?.[0]?.type,'add_student','15 open+add keeps mutation');
assert.equal(loc2('افتح التسجيلات وهات تسجيلات Grain')?.actions?.[0]?.type,'fetch_grain_recordings','15 open+fetch keeps mutation');
// 16 open_group / settings school / hod students
assert.equal(loc2('افتح جروب جودي حسام الدين')?.actions?.[0]?.type,'open_group','16 group named after student');
assert.equal(loc2('افتح جروب جودي حسام الدين')?.actions?.[0]?.groupId,'gJ','16 open_group target');
const navSchoolSettings=loc2('افتح إعدادات المدرسة');
assert.equal(navSchoolSettings?.actions?.[0]?.tab,'settings','16 إعدادات المدرسة tab');
assert.equal(navSchoolSettings?.actions?.[0]?.sub,'school','16 إعدادات المدرسة sub');
const navHodStudents=loc2('افتح طلاب الإشراف');
assert.equal(navHodStudents?.actions?.[0]?.tab,'hod','16 طلاب الإشراف tab');
assert.equal(navHodStudents?.actions?.[0]?.sub,'students','16 طلاب الإشراف sub');
// 17 set undo freshness + cap
for(const pin of ['post:any','freshOk','stripPrev','اتغيرت بعد تنفيذي'])
 assert.ok(viewSrc.includes(pin),'17 set undo pin '+pin);
// 18 update_set grade stripped
const updSetGrade=act2({type:'update_set',setId:'setX',name:'Tiere 2',grade:'Grade 9',label:'x'},'غير اسم سيت Tiere');
assert.equal((updSetGrade.actions?.[0] as any)?.grade,undefined,'18 update_set grade stripped');
assert.equal(act2({type:'update_set',setId:'setX',grade:'Grade 9',label:'x'},'غير صف سيت Tiere').actions?.length,0,'18 grade-only update_set dropped');
// 19 pending-sub leak / re-stamp
const pendingSubSrc=readFs2(new URL('../utils/pendingSub.ts',import.meta.url),'utf8');
assert.ok(pendingSubSrc.includes('clearGlobals')&&pendingSubSrc.includes('__glueckPendingSettingsCategory')&&pendingSubSrc.includes('gluck.worship.openSection'),'19 pending-sub clears globals');
assert.ok(viewSrc.includes('const land=')&&viewSrc.includes('goToTabWhenPagesClosed(a.tab,land)'),'19 pending sub re-stamped on tab landing');
console.log('cross-review 19 P1 ok');
// --- cute animation polish 2026-12-19 ---
for(const pin of ['boody-blush','boodyBlushPop','boodyHeartFloat','boody-overlay-heart-float','miniHeart'])
 assert.ok(cssSrc.includes(pin)||viewSrc.includes(pin),'cute pin '+pin);
assert.ok(viewSrc.includes('className="boody-blush"'),'blush cheeks rendered');
assert.ok(cssSrc.includes('scale(1.012, .988)')&&cssSrc.includes('scale(.994, 1.018)'),'soft squash breathe');
assert.ok(cssSrc.includes('93.5%'),'cute double-blink flutter');
assert.ok(cssSrc.includes('.boody-mood-clap .boody-blush')&&cssSrc.includes('.boody-mood-cry .boody-blush'),'blush happy + sad variants');
assert.ok(cssSrc.includes('prefers-reduced-motion')&&cssSrc.includes('.boody-blush, .boody-overlay-heart-float'),'reduced motion covers cute layers');
console.log('boody cute animations ok');
// GSAP living character (Abdo 2026-12-20: feel alive with me)
const livingSrc=readFs2(new URL('../components/boodyLiving.ts',import.meta.url),'utf8');
for(const pin of ["from 'gsap'",'quickTo','pointermove','Double blink','elastic.out','prefers-reduced-motion','boody-live-hands'])
 assert.ok(livingSrc.includes(pin)||viewSrc.includes(pin),'living boody pin '+pin);
assert.ok(viewSrc.includes('useBoodyLiving(rootRef,mood,peek')&&viewSrc.includes('className="boody-live '),'living hook wired into Character');
const pkgSrc=readFs2(new URL('../../package.json',import.meta.url),'utf8');
assert.ok(pkgSrc.includes('"gsap"'),'gsap dependency declared');
console.log('boody living gsap ok');

// --- Zod validation gate 2026-12-20 ---
const aiSrcZod=readFs2(new URL('../utils/aiAssistantCore.ts',import.meta.url),'utf8');
assert.ok(aiSrcZod.includes("from 'zod'")&&aiSrcZod.includes('boodyActionSchema')&&aiSrcZod.includes('safeParse'),'zod gate wired');
assert.ok(pkgSrc.includes('"zod"'),'zod dependency declared');
assert.equal(act2({type:'record_payment',paymentId:'pJ',amount:'100',label:'x'}).actions?.length,0,'zod string amount rejected');
assert.equal(act2({type:'change_group_time',groupId:'gJ',weekday:'3',time:'09:00',label:'x'}).actions?.length,0,'zod string weekday rejected');
assert.equal(act2({type:'add_group',name:'جديدة',days:['1'],time:'10:00',label:'x'}).actions?.length,0,'zod string day rejected');
assert.equal(act2({type:'nuke_everything',label:'x'}).actions?.length,0,'zod unknown action type rejected');
assert.equal(act2({type:'add_finance',kind:'expense',amount:-50,label:'x'}).actions?.length,0,'zod negative amount rejected');
assert.equal(act2({type:'save_lesson_report',lessonId:'lesOff',taught:'Wohnen',performance:{judyH:{level:'excellent',skills:{reading:10}}},label:'x'},'سجل تقرير شرحنا Wohnen مستوى ممتاز').actions?.length,0,'zod report performance extra field rejected');
const zodSibling=parseAssistantReply(JSON.stringify({reply:'x',actions:[{type:'add_todo',text:42,label:'x'},{type:'add_todo',text:'تابع الواجب',evil:'drop-me'}]}),cross2);
assert.equal(zodSibling.actions?.length,1,'zod bad sibling dropped, good survives');
assert.ok(!JSON.stringify(zodSibling.actions).includes('drop-me'),'zod unknown field stripped');
assert.ok(zodSibling.actions?.[0].label.includes('إضافة مهمة'),'zod missing label still deterministic');
const zodGrade=act2({type:'add_student',name:'ليان سامي',groupId:'gEmpty',grade:9,label:'x'},'ضيف ليان سامي جريد 9 لجروب مالك فوزان');
assert.equal((zodGrade.actions?.[0] as any)?.grade,'Grade 9','zod numeric grade normalized');
assert.equal(parseAssistantReply(JSON.stringify({reply:'x',draft:{kind:'evil',text:'hi'}}),cross2).draft,null,'zod bad draft kind dropped');
assert.equal(parseAssistantReply(JSON.stringify({reply:'x',draft:{kind:'parent_message',text:42}}),cross2).draft,null,'zod non-string draft text dropped');
assert.deepEqual(parseAssistantReply(JSON.stringify({reply:'تمام',followUps:[42,'متابعة المدفوعات']}),cross2).followUps,[],'zod non-string followUps dropped');
console.log('boody zod validation ok');

// --- background tasks + proactive thinking 2026-12-20 ---
import {normalizeBoodyTasks,parseBoodyTaskRequest,isBoodyTaskListRequest,parseBoodyTaskCancel,addBoodyTask,cancelBoodyTask,formatBoodyTasks,isBoodyQuietTime,shouldRunBoodyBackgroundCheck,boodyBackgroundCheck,boodyTaskFinding} from '../utils/aiAssistant';
const bgNow=new Date(2026,11,20,10,0);
assert.equal(parseBoodyTaskRequest('تابع التسجيلات الناقصة',bgNow)?.kind,'follow');
assert.equal(parseBoodyTaskRequest('راقب مين دفع',bgNow)?.kind,'watch');
assert.equal(parseBoodyTaskRequest('فكر في تحضير حصة بكرة',bgNow)?.kind,'think');
const remind=parseBoodyTaskRequest('فكرني بكرة أكلم ولي أمر جودي',bgNow);
assert.equal(remind?.kind,'remind');assert.ok(remind?.dueAt&&new Date(remind.dueAt).getDate()===21&&new Date(remind.dueAt).getHours()===9,'remind tomorrow 09:00');
assert.ok(Math.abs((parseBoodyTaskRequest('فكرني بعد ساعتين بالواجب',bgNow)?.dueAt||0)-(bgNow.getTime()+7200e3))<1000,'after two hours');
assert.equal(parseBoodyTaskRequest('تابع التسجيلات؟',bgNow),null,'question is not a task');
assert.equal(parseBoodyTaskRequest('متتابعش التسجيلات',bgNow),null,'negation is not a task');
assert.ok(isBoodyTaskListRequest('إيه مهامك؟'));assert.ok(isBoodyTaskListRequest('وريني المتابعات'));
let bg=addBoodyTask([],parseBoodyTaskRequest('تابع التسجيلات الناقصة',bgNow)!,bgNow.getTime());
assert.equal(bg.tasks.length,1);
assert.ok(addBoodyTask(bg.tasks,parseBoodyTaskRequest('تابع التسجيلات الناقصة',bgNow)!,bgNow.getTime()).duplicate,'duplicate task not stored twice');
bg=addBoodyTask(bg.tasks,parseBoodyTaskRequest('راقب الفلوس المستحقة',bgNow)!,bgNow.getTime()+1);
assert.ok(formatBoodyTasks(bg.tasks).includes('2 مهمة'));
assert.equal(parseBoodyTaskCancel('الغي مهمة 1',bg.tasks)?.text,'التسجيلات الناقصة');
assert.equal(parseBoodyTaskCancel('الغي متابعة الفلوس',bg.tasks)?.text,'الفلوس المستحقة');
assert.equal(cancelBoodyTask(bg.tasks,bg.tasks[0].id).length,1);
assert.equal(parseBoodyTaskCancel('الغي حصة جودي',bg.tasks),null,'lesson cancel is never a task cancel');
assert.equal(normalizeBoodyTasks([{text:'x',status:'done'},{text:'y',kind:'evil'},{nope:1}]).length,1,'only active valid tasks survive reload');
assert.equal(normalizeBoodyTasks('garbage').length,0);
// Quiet hours are Cairo wall-clock (UTC+2 in Dec): 04:00Z=06:00 quiet, 05:00Z=07:00 ok, 20:00Z=22:00 quiet.
assert.ok(isBoodyQuietTime(new Date('2026-12-20T04:00:00Z')));
assert.ok(!isBoodyQuietTime(new Date('2026-12-20T05:00:00Z')));
assert.ok(isBoodyQuietTime(new Date('2026-12-20T20:00:00Z')));
assert.ok(shouldRunBoodyBackgroundCheck(0));assert.ok(!shouldRunBoodyBackgroundCheck(Date.now()));
const bgSnap=buildAssistantSnapshot({
 students:[{id:'s1',name:'جودي',groupId:'g1'}],groups:[{id:'g1',name:'Judy'}],
 lessons:[{id:'l1',groupName:'Judy',date:'2026-12-18',time:'10:00',status:'completed',type:'online'}],
 payments:[{id:'p1',studentName:'جودي',amountDue:300,amountPaid:0,status:'pending'}],
 homeworkAssignments:[{id:'h1',title:'واجب',groupName:'Judy',dueDate:'2026-12-19',isActive:true}],
},new Date('2026-12-20T08:00:00Z')); // 10:00 Cairo
const check1=boodyBackgroundCheck(bgSnap,bg.tasks,{now:new Date('2026-12-20T08:00:00Z'),pendingConfirmations:1});
assert.ok(check1.fresh.some(a=>a.key.startsWith('due:')),'due money alert');
assert.ok(check1.fresh.some(a=>a.key.startsWith('hw-overdue:')),'overdue homework alert');
assert.ok(check1.fresh.some(a=>a.key.startsWith('pending:')),'pending confirmation alert');
assert.ok(check1.tasks.every(t=>t.lastCheckedAt),'tasks stamped as checked');
assert.ok(check1.tasks.some(t=>t.lastFinding?.includes('تسجيل')||t.lastFinding?.includes('مستحقة')),'watch/follow findings from real data');
const check2=boodyBackgroundCheck(bgSnap,check1.tasks,{now:new Date('2026-12-20T08:20:00Z'),seenKeys:check1.seenKeys,pendingConfirmations:1});
assert.equal(check2.fresh.length,0,'nothing changed -> no new alerts');
const night=boodyBackgroundCheck(bgSnap,bg.tasks,{now:new Date('2026-12-20T21:00:00Z'),seenKeys:[]});
assert.equal(night.fresh.length,0,'quiet hours suppress fresh alerts');
assert.equal(night.seenKeys.length,0,'night change stays unseen for the morning');
assert.ok(boodyTaskFinding(bg.tasks[1],bgSnap)?.includes('300'),'money finding quotes real total, never invented');
const dueCheck=boodyBackgroundCheck(bgSnap,[{id:'t9',text:'أكلم ولي الأمر',kind:'remind',createdAt:1,dueAt:Date.parse('2026-12-20T07:00:00Z'),status:'active'}],{now:new Date('2026-12-20T08:00:00Z')});
assert.equal(dueCheck.dueTasks.length,1);assert.ok(dueCheck.fresh.some(a=>a.text.includes('فكرتك')));
console.log('boody background tasks ok');

// --- internet-connected smartness 2026-12-20 ---
import {normalizeEgyptianText,isLiveDataQuestion,needsWebKnowledge,WEB_GROUNDING_STATUS,collectLiveProgramData,boodyLiveAnswer,extractBoodyEntities,resolveFollowUpQuestion} from '../utils/aiAssistant';
// Egyptian normalisation: alef/ya/ta-marbuta, digits, stretched letters.
assert.equal(normalizeEgyptianText('الإسكندرية ٩٥'),normalizeEgyptianText('الاسكندريه 95'));
assert.equal(normalizeEgyptianText('جووودي حسام'),'جودي حسام');
assert.equal(normalizeEgyptianText('مدرسةٌ'),'مدرسه');
// Live buckets + web honesty (grounding NOT faked).
assert.equal(isLiveDataQuestion('الجو عامل إيه النهاردة؟'),'weather');
assert.equal(isLiveDataQuestion('المغرب امتى؟'),'prayer');
assert.equal(isLiveDataQuestion('المزامنة شغالة؟'),'sync');
assert.equal(isLiveDataQuestion('افتح مواقيت الصلاة'),null,'navigate is not a live answer');
assert.equal(isLiveDataQuestion('هات التسجيلات'),null,'fetch command stays an action');
assert.ok(needsWebKnowledge('سعر الدولار النهاردة كام؟'));
assert.equal(WEB_GROUNDING_STATUS,'not-enabled-free-tier-unverified');
const webSnap=buildAssistantSnapshot({},new Date(2026,11,20,19,0));
assert.ok(localInstantAnswer('إيه آخر الأخبار؟',webSnap)?.includes('مش موصول ببحث ويب'));
// Snapshot carries live data with asOf; prayer computed, weather honest-null offline cache.
assert.ok(webSnap.live.asOf&&webSnap.dataAsOf===webSnap.live.asOf);
assert.ok(webSnap.live.prayer.nextLabelAr&&/^\d{2}:\d{2}$/.test(webSnap.live.prayer.nextTime));
const prayerAns=localInstantAnswer('الصلاة الجاية إيه؟',webSnap);
assert.ok(prayerAns?.includes(webSnap.live.prayer.nextLabelAr)&&prayerAns.includes('بعد'));
assert.ok(localInstantAnswer('المغرب امتى؟',webSnap)?.includes('المغرب النهاردة'));
// Weather: injected fresh value quoted with age; stale labelled stale.
const nowMs=Date.now();
const wSnap=buildAssistantSnapshot({weatherNow:{cityId:'cairo',temperature:21.4,apparentTemperature:20.1,humidity:40,windKmh:12,weatherCode:0,isDay:false,kind:'clear-night',todayMax:25,todayMin:14,fetchedAt:nowMs-5*60000},online:true},new Date(nowMs));
const wAns=localInstantAnswer('الجو عامل إيه؟',wSnap);
assert.ok(wAns?.includes('21°')&&wAns.includes('آخر تحديث من 5 دقيقة'),String(wAns));
const staleSnap=buildAssistantSnapshot({weatherNow:{cityId:'cairo',temperature:21,apparentTemperature:20,humidity:40,windKmh:12,weatherCode:0,isDay:false,kind:'clear-night',todayMax:25,todayMin:14,fetchedAt:nowMs-90*60000},online:false},new Date(nowMs));
assert.ok(localInstantAnswer('الجو عامل إيه؟',staleSnap)?.includes('أوفلاين'));
// Async live answer really re-fetches (fake fetch, city coords only in URL).
let fetchedUrl='';
const fakeFetch=async(url:any)=>{fetchedUrl=String(url);return{ok:true,json:async()=>({current:{temperature_2m:19,apparent_temperature:18,relative_humidity_2m:50,wind_speed_10m:9,weather_code:2,is_day:0},daily:{temperature_2m_max:[24],temperature_2m_min:[13]}})};};
const liveAns=await boodyLiveAnswer('الجو عامل إيه؟',webSnap,fakeFetch as any);
assert.ok(fetchedUrl.startsWith('https://api.open-meteo.com/')&&!fetchedUrl.includes('01'),'only city coords leave the device');
assert.ok(liveAns?.includes('19°'),String(liveAns));
// Sync + recordings status from snapshot, honest ages.
const syncSnap=buildAssistantSnapshot({autoSyncEnabled:true,isSyncReady:true,lastBackupTime:nowMs-2*3600000,lessons:[{id:'lx',groupName:'Judy',date:'2026-12-19',time:'10:00',status:'completed',type:'online'}]},new Date(2026,11,20,19,0));
assert.ok(localInstantAnswer('المزامنة شغالة؟',syncSnap)?.includes('آخر نسخة احتياطية من 2 ساعة'));
assert.ok(localInstantAnswer('التسجيلات ناقصة كام؟',syncSnap)?.includes('مش مربوط'));
// Entities: unique student, group, Arabic-Indic amount, grade, clock.
const entSnap=buildAssistantSnapshot({students:[{id:'s9',name:'جودي حسام',groupId:'g9'}],groups:[{id:'g9',name:'Judy Hossam'}]},new Date(2026,11,20));
const ent=extractBoodyEntities('جودي حسام دفعت ٥٠٠ جنيه جريد ٩؟',entSnap);
assert.equal(ent.student?.name,'جودي حسام');assert.equal(ent.amount,500);assert.equal(ent.grade,'Grade 9');
assert.equal(extractBoodyEntities('غير ميعاد جروب Judy Hossam للأربع ٩ بليل',entSnap).time,'21:00');
// Follow-up + correction learning supersedes the stale fact.
assert.equal(resolveFollowUpQuestion('طب وهي؟',[{role:'user',text:'جودي دفعت؟'}]),'جودي دفعت؟ طب وهي؟');
assert.equal(resolveFollowUpQuestion('عندي إيه بكرة في الجدول كله؟',[{role:'user',text:'جودي دفعت؟'}]),'عندي إيه بكرة في الجدول كله؟');
assert.equal(learnFromUserText('قصدي جودي حصتها 10 بالليل')?.kind,'remember');
let cm=applyMemory([],'remember','جودي حسام حصتها 9 بالليل');
cm=applyMemory(cm,'remember','تصحيح: جودي حسام حصتها 10 بالليل');
assert.equal(cm.length,1);assert.ok(cm[0].text.includes('10'));
assert.equal(classifyIntent('الجو عامل إيه؟'),'live');
console.log('boody internet smart ok');

// --- Boody verified-findings fix batch 2026-12-20 ---
import {parseLocalCommand as plc3,isPoliteCommand,scrubPortalUrls} from '../utils/aiAssistant';
import {readFileSync} from 'node:fs';
const fx=buildAssistantSnapshot({
 students:[{id:'sj',name:'جودي حسام',groupId:'gj',schoolGrade:'Grade 5',notes:'ملاحظة قديمة'}],
 groups:[{id:'gj',name:'Judy Hossam',grade:'Grade 5',type:'online',scheduleDays:['Saturday'],scheduleTime:'09:00',monthlyPackagePrice:600,pricePerSession:150,sessionCount:4}],
 lessons:[
  {id:'lSat',groupId:'gj',groupName:'Judy Hossam',date:'2026-12-19',time:'09:00',status:'scheduled'},
  {id:'lSun',groupId:'gj',groupName:'Judy Hossam',date:'2026-12-20',time:'10:00',status:'scheduled'},
  {id:'lFri',groupId:'gj',groupName:'Judy Hossam',date:'2026-12-18',time:'09:00',status:'scheduled'},
  {id:'lThu',groupId:'gj',groupName:'Judy Hossam',date:'2026-12-17',time:'10:00',status:'scheduled'}],
},new Date(2026,11,19,7,0));
const fxAct=(a:any,q='')=>parseAssistantReply(JSON.stringify({reply:'x',actions:[a]}),fx,q);
// P1 cancel/complete honour named weekday+clock; card names the lesson
assert.equal((plc3('الغي حصة جودي حسام يوم الحد الساعة 10 الصبح',fx) as any)?.actions?.[0]?.lessonId,'lSun','cancel filters weekday+clock');
assert.equal((plc3('كمل حصة جودي حسام يوم الخميس الساعة 10 الصبح',fx) as any)?.actions?.[0]?.lessonId,'lThu','complete filters weekday+clock');
assert.equal(fxAct({type:'cancel_lesson',lessonId:'lSat',label:'x'},'الغي حصة جودي حسام يوم الحد الساعة 10 الصبح').actions?.length,0,'model cancel wrong weekday dropped');
const cancelOk=fxAct({type:'cancel_lesson',lessonId:'lSun',label:'x'},'الغي حصة جودي حسام يوم الحد الساعة 10 الصبح');
assert.ok(cancelOk.actions?.[0]?.label.includes('الأحد')&&cancelOk.actions?.[0]?.label.includes('2026-12-20')&&cancelOk.actions?.[0]?.label.includes('10:00'),'cancel label weekday+date+time');
assert.equal(fxAct({type:'delete_lesson',lessonId:'lSat',label:'x'},'امسح حصة جودي حسام يوم الحد').actions?.length,0,'delete weekday guard');
assert.equal(fxAct({type:'exempt_lesson',lessonId:'lSat',label:'x'},'اعفي حصة جودي حسام يوم الحد').actions?.length,0,'exempt weekday guard');
assert.equal(fxAct({type:'complete_lesson',lessonId:'lFri',label:'x'},'كمل حصة جودي حسام يوم الخميس الساعة 10 الصبح').actions?.length,0,'complete weekday guard');
assert.equal(fxAct({type:'reschedule_lesson',lessonId:'lSat',date:'2026-12-21',time:'09:00',label:'x'},'اجل حصة جودي حسام من السبت للحد الساعة 9 الصبح').actions?.length,0,'reschedule target weekday guard');
const resOk=fxAct({type:'reschedule_lesson',lessonId:'lSat',date:'2026-12-20',time:'09:00',label:'x'},'اجل حصة جودي حسام من السبت للحد الساعة 9 الصبح');
assert.ok(resOk.actions?.[0]?.label.includes('السبت')&&resOk.actions?.[0]?.label.includes('الأحد'),'reschedule label old+new weekday');
// P1 portal token never reaches Gemini prompt (soul/memory/history/question)
const fxPrompt=buildAssistantPrompt('شوف https://x.example/#/parent/SECRETTOKEN123',fx,[{text:'رابط https://x.example/#/parent/SECRETTOKEN123',at:0}],[{role:'user',text:'https://x.example/?token=SECRETTOKEN123'}],'روح https://x.example/#/parent/SECRETTOKEN123');
assert.ok(!fxPrompt.includes('SECRETTOKEN123'),'portal token scrubbed from whole prompt');
assert.ok(!scrubPortalUrls('https://x.example/parent/SECRETTOKEN123').includes('SECRETTOKEN123'),'bare /parent/ scrubbed');
// P1 confirmation card disclosure
const updSt=fxAct({type:'update_student',studentId:'sj',name:'جودي حسام الدين',grade:'Grade 6',notes:'ملاحظة جديدة',label:'x'},'غير اسم جودي حسام الدين وصفها لجريد 6 وملاحظاتها');
assert.ok(updSt.actions?.[0]?.label.includes('جودي حسام ← جودي حسام الدين')&&updSt.actions?.[0]?.label.includes('Grade 5 ← Grade 6')&&updSt.actions?.[0]?.label.includes('ملاحظة قديمة ← ملاحظة جديدة'),'update_student old->new bits');
const addGr=fxAct({type:'add_group',name:'مجموعة النور',grade:'Grade 9',groupType:'offline',days:[5],time:'18:00',label:'x'},'اعمل جروب مجموعة النور يوم الجمعة الساعة 6 المغرب');
assert.equal((addGr.actions?.[0] as any)?.groupType,undefined,'add_group invented type stripped');
assert.equal((addGr.actions?.[0] as any)?.grade,undefined,'add_group invented grade stripped');
assert.ok(addGr.actions?.[0]?.label.includes('الافتراضي أونلاين')&&addGr.actions?.[0]?.label.includes('الافتراضي 4 حصص')&&addGr.actions?.[0]?.label.includes('هيبقى صفر')&&addGr.actions?.[0]?.label.includes('الصف: مش مذكور'),'add_group defaults disclosed');
const updGr=fxAct({type:'update_group',groupId:'gj',pricePerSession:200,label:'x'},'خلي سعر حصة جروب جودي حسام 200');
assert.ok(updGr.actions?.[0]?.label.includes('سعر الباقة هيبقى 800'),'update_group bundle effect shown');
// P2 negation + polite
for(const q of ['لا تلغي حصة جودي حسام','إياك تلغي حصة جودي حسام','اوعى تلغي حصة جودي حسام'])
 assert.ok(isNegatedRequest(q),'negation: '+q);
for(const q of ['مش عايز أتأخر، الغي حصة جودي حسام','الطالب مش عايز يحضر، سجل غيابه','مش عايزك تنسى تبعت رابط جودي حسام'])
 assert.ok(!isNegatedRequest(q),'subordinate مش عايز not refusal: '+q);
assert.ok(isPoliteCommand('ممكن تلغي حصة جودي حسام؟')&&!isQuestionOnlyRequest('ممكن تلغي حصة جودي حسام؟')&&isMutationRequest('تقدر تضيف طالب؟')&&isPoliteCommand('عايزك تسجل دفع جودي حسام'),'polite commands are commands');
assert.ok(isQuestionOnlyRequest('ممكن أعرف مين دفع؟'),'polite info question stays question');
assert.equal((plc3('ممكن تلغي حصة جودي حسام يوم الحد الساعة 10 الصبح؟',fx) as any)?.actions?.[0]?.lessonId,'lSun','polite cancel executes locally');
// P2 no navigation downgrade + bulk portal plain can't
for(const v of ['اجل حصة جودي حسام','اعمل نسخة احتياطية','احفظ تقرير حصة جودي حسام','كمل حصة جودي حسام','بدل ميعاد جروب جودي حسام','زود طالب لجروب جودي حسام'])
 assert.notEqual((plc3(`افتح الجدول و${v}`,fx) as any)?.actions?.[0]?.type,'navigate','no nav downgrade: '+v);
const bulk3:any=plc3('اعمل روابط بوابة كل الطلاب',fx);
assert.equal(bulk3?.actions?.length,0,'bulk portal no navigate');assert.ok(bulk3?.reply.includes('مش هقدر'),'bulk portal plainly says cant');
// P2 price old vs new
assert.equal((plc3('خلي سعر جروب Judy Hossam كان 200 خليه 150',fx) as any)?.actions?.[0]?.pricePerSession,150,'price after خليه wins over old');
assert.equal((plc3('غير سعر جروب Judy Hossam من 200 ل 150',fx) as any)?.actions?.[0]?.pricePerSession,150,'price من..ل wins');
// P2 add_student model group + grade grounding
assert.equal(fxAct({type:'add_student',name:'عمر سامي',label:'x'},'ضيف عمر سامي').actions?.length,0,'model add_student without group dropped');
const invGrade=fxAct({type:'add_student',name:'عمر سامي',groupId:'gj',grade:'Grade 9',label:'x'},'ضيف عمر سامي لجروب جودي حسام');
assert.equal((invGrade.actions?.[0] as any)?.grade,undefined,'invented grade stripped');
assert.equal((fxAct({type:'add_student',name:'عمر سامي',groupId:'gj',grade:'Grade 9',label:'x'},'ضيف عمر سامي جريد 9 لجروب جودي حسام').actions?.[0] as any)?.grade,'Grade 9','said grade kept');
// P2 pending originalQuestion scrubbed before persist
const pend3:any=plc3('ضيف طالب عمر سامي رقم ولي الأمر 01001234567',fx);
assert.equal(pend3?.kind,'clarify');assert.ok(!String(pend3.pending.slots.originalQuestion).includes('01001234567'),'pending originalQuestion phone scrubbed');
// P2/P3 clock + sanitizer + ambiguity
assert.equal(parseWeekdayClock('الساعة 12 بليل').time,'00:00','12 بليل midnight');
assert.equal(parseWeekdayClock('الساعة اتناشر بليل').time,'00:00','اتناشر بليل midnight');
assert.equal(parseWeekdayClock('الساعة 12 الضهر').time,'12:00','12 الضهر noon');
const san3=sanitizeAssistantText('شوف https://example.com/x?token=abc123secret والطالب l_ab12 وكود abc1234567');
assert.ok(!san3.includes('abc123secret')&&!san3.includes('l_ab12')&&!san3.includes('abc1234567'),'sanitizer token url + short ids');
const amb3=buildAssistantSnapshot({students:[{id:'a',name:'جودي حسام',groupId:'g1'},{id:'b',name:'جودي حسام',groupId:'g2'}],groups:[{id:'g1',name:'Kinda und Judy'},{id:'g2',name:'Judy Hossam'}]},new Date(2026,11,19));
assert.equal(ambiguousNamesIn('جودي حسام عندها حصة امتى',amb3).length,1,'same full name ambiguous alone');
assert.equal(ambiguousNamesIn('جودي حسام في جروب Kinda und Judy عندها حصة امتى',amb3).length,0,'same full name + group disambiguated');
// View/CSS pins: canonical stale compare, pending expiry, badge, memory scrub, gradient uid, clap sync, reduced motion
const view3=readFileSync(new URL('../components/AiAssistantView.tsx',import.meta.url),'utf8');
const css3=readFileSync(new URL('../index.css',import.meta.url),'utf8');
assert.ok(view3.includes('canon(a)!==canon(todo[i])'),'stale card canonical payload compare');
assert.ok(view3.includes('livePending')&&view3.includes('10*60*1000'),'pending in-session expiry in ask');
assert.ok(view3.includes('(bgAlertsRead?0:bgAlerts.length)+transfers.length')&&view3.includes('briefKept'),'badge read/dismiss + new transfer');
assert.ok(view3.includes("scrubMsgText(memDraft.trim())"),'memory editor scrubbed');
assert.ok(view3.includes('useId')&&view3.includes('url(#${uid}-'),'unique SVG gradient ids');
assert.ok(css3.includes('.boody-hands-mood-clap')&&css3.includes('GSAP-only'),'clap hands sync with body (GSAP)');
assert.ok(css3.includes('.boody-overlay { opacity: 0; }'),'reduced-motion overlays hidden');
console.log('boody verified-findings fix ok');

// --- wider action set 2026-12-20 (24 new actions) ---
const wide=buildAssistantSnapshot({
 students:[{id:'sW',name:'جودي',groupId:'gW'}],groups:[{id:'gW',name:'Judy'}],
 lessons:[{id:'lToday',groupId:'gW',groupName:'Judy',date:'2026-12-20',time:'20:00',durationMinutes:60,status:'scheduled',type:'online'}],
 todos:[{id:'todo1',text:'راجع الواجب',dueDate:'2026-12-21'}],
 financeAccounts:[{id:'acc1',name:'كاش',currentBalance:1000,currency:'EGP'}],
 financeCategories:[{id:'cat1',name:'مواصلات',type:'expense'}],
 financeTransactions:[{id:'tx1',type:'expense',amount:200,date:'2026-12-19',note:'بنزين',accountId:'acc1'}],
 financeRecurring:[{id:'rec1',name:'نت',amount:300,type:'expense',frequency:'monthly',nextDueDate:'2027-01-01'}],
 financeInstallments:[{id:'inst1',name:'لابتوب',installmentAmount:1000,remainingAmount:5000,status:'active',nextDueDate:'2027-01-01'}],
 certificates:[{id:'cert1',studentName:'جودي',title:'شهادة تفوق'}],
 schoolNotes:[{id:'note1',text:'اجتماع بكرة'}],
 notifications:[{id:'n1',title:'تنبيه',message:'حصة قربت',read:false}],
 lernstudioSets:[
  {id:'set1',title:'Wohnen',level:'A1',topic:'السكن',contentOrigin:'teacher_created',items:[{id:'w1',german:'das Haus'}]},
  {id:'setB',title:'Builtin Set',level:'A1',topic:'x',contentOrigin:'builtin',items:[]}],
 boodyTasks:[{id:'task1',text:'تابع التسجيلات',kind:'follow',status:'active'}],
 activeLessonSession:{lessonId:'lToday',groupName:'Judy',isRunning:true},
 autoSyncEnabled:false,reportLanguage:'ar',
},new Date(2026,11,20,19,0));
assert.equal(wide.financeTransactions[0].account,'كاش');
assert.equal(wide.tasks[0].id,'task1');assert.equal(wide.activeTimer.running,true);
const actW=(a:any,q:string)=>parseAssistantReply(JSON.stringify({reply:'x',actions:[a]}),wide,q);
const okW=(a:any,q:string,part='')=>{const r=actW(a,q);assert.equal(r.actions?.length,1,a.type+' accepted');if(part)assert.ok(r.actions[0].label.includes(part),a.type+' label: '+r.actions[0].label);return r;};
const noW=(a:any,q:string,why:string)=>assert.equal(actW(a,q).actions?.length,0,why);
okW({type:'update_todo',todoId:'todo1',text:'راجع واجب جودي',dueDate:'2026-12-22',label:'x'},'عدل مهمة راجع الواجب','راجع واجب جودي');
noW({type:'update_todo',todoId:'fake',text:'x',label:'x'},'عدل المهمة','fake todo rejected');
okW({type:'add_finance_category',name:'كتب',kind:'expense',label:'x'},'ضيف تصنيف مصروف كتب','كتب');
noW({type:'add_finance_category',name:'مواصلات',kind:'expense',label:'x'},'ضيف تصنيف مواصلات','duplicate category rejected');
okW({type:'add_finance_recurring',name:'كهربا',kind:'expense',amount:450,frequency:'monthly',dueDayOfMonth:5,label:'x'},'ضيف مصروف متكرر كهربا 450 جنيه كل شهر','450');
noW({type:'add_finance_recurring',name:'كهربا',kind:'expense',amount:999,frequency:'monthly',label:'x'},'ضيف مصروف متكرر كهربا','invented recurring amount rejected');
okW({type:'delete_finance_recurring',recurringId:'rec1',label:'x'},'امسح المتكرر نت','نت');
okW({type:'add_finance_installment',name:'موبايل',originalAmount:12000,installmentAmount:1000,totalInstallments:12,firstDueDate:'2027-01-05',label:'x'},'ضيف قسط موبايل 12000 على 12 قسط القسط 1000 أول قسط يوم 5','12000');
noW({type:'add_finance_installment',name:'موبايل',originalAmount:12000,installmentAmount:1000,totalInstallments:12,firstDueDate:'2027-01-05',label:'x'},'ضيف قسط موبايل 12000 القسط 1000','invented installment count rejected');
noW({type:'add_finance_installment',name:'موبايل',originalAmount:12000,installmentAmount:1000,totalInstallments:12,firstDueDate:'2026-12-01',label:'x'},'ضيف قسط موبايل 12000 على 12 قسط القسط 1000','past first due rejected');
okW({type:'delete_finance_installment',installmentId:'inst1',label:'x'},'امسح قسط اللابتوب','لابتوب');
okW({type:'delete_finance_transaction',transactionId:'tx1',label:'x'},'امسح معاملة البنزين','بنزين');
noW({type:'delete_finance_transaction',transactionId:'fake',label:'x'},'امسح المعاملة','fake transaction rejected');
okW({type:'update_finance_account',accountId:'acc1',name:'كاش البيت',label:'x'},'غير اسم حساب كاش لكاش البيت','كاش البيت');
okW({type:'delete_certificate',certificateId:'cert1',label:'x'},'امسح شهادة جودي','شهادة تفوق');
okW({type:'update_school_note',noteId:'note1',text:'اجتماع الخميس',label:'x'},'عدل ملاحظة المدرسة','اجتماع الخميس');
okW({type:'delete_school_note',noteId:'note1',label:'x'},'امسح ملاحظة المدرسة','اجتماع بكرة');
okW({type:'mark_notification_read',notificationId:'n1',label:'x'},'علم الاشعار كمقروء','تنبيه');
okW({type:'clear_notifications',label:'x'},'امسح الاشعارات','1 إشعار');
okW({type:'rebuild_notifications',label:'x'},'جدد تنبيهات الحصص');
okW({type:'verify_backup',label:'x'},'اتحقق من سلامة البيانات');
okW({type:'start_lesson_timer',lessonId:'lToday',label:'x'},'شغل مؤقت الحصة','Judy');
okW({type:'lesson_timer',op:'pause',label:'x'},'وقف المؤقت','إيقاف مؤقت');
noW({type:'lesson_timer',op:'resume',label:'x'},'كمل المؤقت','resume while running rejected');
okW({type:'add_inspiration',text:'كل يوم خطوة',label:'x'},'ضيف رسالة الهام كل يوم خطوة','كل يوم خطوة');
okW({type:'set_auto_sync',enabled:true,label:'x'},'شغل المزامنة التلقائية','تشغيل');
noW({type:'set_auto_sync',enabled:false,label:'x'},'اقفل المزامنة التلقائية','already-off auto-sync rejected');
okW({type:'add_task',text:'راقب الدفعات المستحقة',kind:'watch',label:'x'},'راقب الدفعات المستحقة','الدفعات');
noW({type:'add_task',text:'تابع التسجيلات',kind:'follow',label:'x'},'تابع التسجيلات','duplicate task rejected');
okW({type:'cancel_task',taskId:'task1',label:'x'},'الغي مهمة التسجيلات','تابع التسجيلات');
okW({type:'complete_task',taskId:'task1',label:'x'},'انهي مهمة التسجيلات');
okW({type:'duplicate_set',setId:'set1',label:'x'},'كرر مجموعة Wohnen','Wohnen');
okW({type:'archive_set',setId:'set1',label:'x'},'ارشف مجموعة Wohnen');
noW({type:'archive_set',setId:'setB',label:'x'},'ارشف المجموعة الأساسية','builtin archive refused');
okW({type:'duplicate_set',setId:'setB',label:'x'},'انسخ المجموعة الأساسية','أساسية');
okW({type:'set_appearance',reportLanguage:'de',showAbsentNames:false,label:'x'},'خلي لغة التقارير ألماني واخفي أسماء الغايبين','ألماني');
// Local deterministic phrasings route to the new actions.
assert.equal((parseLocalCommand('وقف المؤقت',wide) as any)?.actions?.[0]?.type,'lesson_timer');
assert.equal((parseLocalCommand('امسح الاشعارات',wide) as any)?.actions?.[0]?.type,'clear_notifications');
assert.equal((parseLocalCommand('شغل المزامنة التلقائية',wide) as any)?.actions?.[0]?.type,'set_auto_sync');
assert.equal((parseLocalCommand('اتحقق من النسخة الاحتياطية',wide) as any)?.actions?.[0]?.type,'verify_backup');
assert.equal((parseLocalCommand('شغل مؤقت الحصة',wide) as any)?.actions?.[0]?.type,'start_lesson_timer');
// Executor wiring pins for every new branch.
for(const pin of ['update_todo','add_finance_category','add_finance_recurring','delete_finance_recurring','add_finance_installment','delete_finance_installment','delete_finance_transaction','update_finance_account','delete_certificate','update_school_note','delete_school_note','mark_notification_read','clear_notifications','rebuild_notifications','verify_backup','start_lesson_timer','lesson_timer','add_inspiration','set_auto_sync','add_task','cancel_task','complete_task','duplicate_set','archive_set','setReportLanguage','setShowAbsentNamesInGroupReport','boodyTasks:bgTasksRef.current'])
 assert.ok(viewSrc.includes(pin),'executor wiring '+pin);
console.log('boody wider actions ok');

// --- Boody online homework creation 2026-12-20 ---
okW({type:'create_homework',setId:'set1',groupId:'gW',dueDate:'2026-12-23',label:'x'},'اعمل واجب اونلاين من مجموعة Wohnen لجروب Judy تسليم 2026-12-23','واجب أونلاين');
okW({type:'create_homework',setId:'set1',studentIds:['sW'],label:'x'},'اعمل واجب من Wohnen لجودي','1 طالب');
noW({type:'create_homework',setId:'fake',groupId:'gW',label:'x'},'اعمل واجب','fake set rejected');
noW({type:'create_homework',setId:'set1',label:'x'},'اعمل واجب من Wohnen','no recipients rejected');
noW({type:'create_homework',setId:'set1',groupId:'gW',dueDate:'2026-12-01',label:'x'},'اعمل واجب تسليم فات','past due rejected');
assert.ok(viewSrc.includes("teacherCmd('create_homework'"),'homework executor wiring');
assert.ok(viewSrc.includes('inApp:true'),'homework inApp flag');
console.log('boody online homework ok');

// --- Boody core review 2026-12-20 (grounding/negation/tasks/memory) ---
import {scrubPortalUrls as scrub2,parseWeekdayClock as pwc3,resolveFollowUpQuestion as rfu3} from '../utils/aiAssistant';
const coreSnap=buildAssistantSnapshot({
 students:[{id:'sj',name:'جودي حسام',groupId:'gj',schoolGrade:'Grade 5',parentPhone:'01001234567'},{id:'sk',name:'كارما أمير',groupId:'gj'}],
 groups:[{id:'gj',name:'Judy Hossam',scheduleDays:['Saturday'],scheduleTime:'09:00',monthlyPackagePrice:600,pricePerSession:150,sessionCount:4}],
 lessons:[{id:'l1',groupId:'gj',groupName:'Judy Hossam',date:'2026-12-19',time:'05:00',status:'scheduled',type:'online'}],
 payments:[{id:'p1',studentId:'sj',studentName:'جودي حسام',amountDue:600,amountPaid:0,status:'pending'}],
 todos:[{id:'t1',text:'راجع'}],
 lernstudioSets:[{id:'set1',title:'Wohnen',level:'A1',items:[{id:'w1',german:'Haus'}]},{id:'set2',title:'Essen',level:'A1',items:[{id:'w2',german:'Brot'}]}],
},new Date(2026,11,19,7,0));
const coreAct=(a:any,q='')=>parseAssistantReply(JSON.stringify({reply:'x',actions:Array.isArray(a)?a:[a]}),coreSnap,q).actions;
// Invented grade/count/schedule/method never execute.
assert.equal(coreAct({type:'update_student',studentId:'sj',grade:'Grade 9',label:'x'},'غير صف جودي حسام')?.length,0,'invented update grade dropped');
assert.equal(coreAct({type:'advance_payment',studentId:'sj',amount:800,lessons:4,label:'x'},'سجل دفع مقدم 800 لجودي حسام')?.length,0,'invented advance lessons dropped');
assert.equal(coreAct({type:'advance_payment',studentId:'sj',amount:800,lessons:4,label:'x'},'سجل دفع مقدم 800 لجودي حسام مقابل 4 حصص')?.length,1,'said advance lessons kept');
assert.equal(coreAct({type:'add_group',name:'مجموعة النور',days:[5],time:'18:00',label:'x'},'اعمل جروب جديد اسمه مجموعة النور')?.length,0,'invented group days/time dropped');
assert.equal(coreAct({type:'add_lesson',groupId:'gj',date:'2026-12-25',time:'18:00',label:'x'},'ضيف حصة لجروب جودي حسام')?.length,0,'invented lesson date/time dropped');
assert.equal(coreAct({type:'add_lesson',groupId:'gj',date:'2026-12-19',time:'06:00',label:'x'},'ضيف حصة لجروب جودي حسام النهاردة الساعة 6 الصبح')?.length,0,'past lesson today dropped');
assert.equal((coreAct({type:'record_payment',paymentId:'p1',amount:600,method:'instapay',label:'x'},'جودي حسام دفعت 600 كاش')?.[0] as any)?.method,'cash','said payment method wins');
assert.equal(coreAct({type:'add_student',name:'عمر سامي',groupId:'gj',label:'x'},'ضيف طالب لجروب جودي حسام')?.length,0,'invented student name dropped');
assert.equal(coreAct({type:'update_group',groupId:'gj',pricePerSession:150,label:'x'},'جودي بتحضر 150 دقيقة في جروب جودي حسام')?.length,0,'duration number is not a price');
// Verb binding: a statement never deletes/exports on a model slip.
assert.equal(coreAct({type:'delete_student',studentId:'sj',label:'x'},'جودي حسام حضرت النهاردة')?.length,0,'unrelated delete dropped');
assert.equal(coreAct({type:'export_backup',label:'x'},'جودي حسام حضرت النهاردة')?.length,0,'unrelated export dropped');
assert.equal(coreAct({type:'delete_student',studentId:'sj',label:'x'},'امسح الطالب')?.length,0,'unnamed delete target dropped');
assert.ok(isNegatedRequest('مش هضيف طالب'),'future refusal is negation');
// Report cross-binding: Karma never inherits Judy's absence/level.
const coreReport:any=coreAct({type:'save_lesson_report',lessonId:'l1',attendance:{sj:'absent',sk:'absent'},performance:{sj:{level:'good'},sk:{level:'excellent'}},label:'x'},'سجل تقرير حصة جودي حسام جودي غابت ومستواها ممتاز')?.[0];
assert.deepEqual(coreReport?.attendance,{sj:'absent'},'report attendance named only');
assert.equal(coreReport?.performance,undefined,'report level must match said level+student');
// Two different sets in one batch both survive.
assert.equal(coreAct([{type:'add_set_words',setId:'set1',words:[{german:'Tür'}],label:'x'},{type:'add_set_words',setId:'set2',words:[{german:'Milch'}],label:'x'}],'ضيف كلمات للمجموعتين')?.length,2,'different sets not a conflict');
// Clock: night hours, مساء, last clock wins.
assert.equal(pwc3('الساعة واحدة بالليل').time,'01:00');
assert.equal(pwc3('الساعة 2 بالليل').time,'02:00');
assert.equal(pwc3('الساعة 9 مساء').time,'21:00');
assert.equal(pwc3('الساعة تسعة الصبح لا الساعة 10 بالليل').time,'22:00','last clock wins');
assert.equal(pwc3('يوم الاتنين بليل').time,undefined,'weekday name is not a clock');
// Portal token bare + free-text fields scrubbed.
assert.ok(!scrub2('الكود AbC3dEf7GhJk تمام').includes('AbC3dEf7GhJk'),'bare portal token scrubbed');
const coreTodo:any=coreAct({type:'add_todo',text:'ابعت https://x.example/#/parent/AbC3dEf7GhJk لولي الأمر 01001234567',label:'x'},'ضيف مهمة ابعت الرابط')?.[0];
assert.ok(!JSON.stringify(coreTodo).includes('AbC3dEf7GhJk')&&!JSON.stringify(coreTodo).includes('01001234567'),'todo text/label scrubbed');
// Memory: bare-name forget is not a wipe; correction command executes.
let coreMem=applyMemory([{text:'جودي حسام حصتها السبت',at:1},{text:'جودي بتحب الشاي',at:2}] as any,'forget','جودي');
assert.equal(coreMem.length,2,'bare-name forget keeps memories');
assert.equal(learnFromUserText('قصدي الغي حصة جودي حسام'),null,'correction command not swallowed as memory');
assert.ok(!learnFromUserText('افتكر إن رابط جودي https://x.example/#/parent/AbC3dEf7GhJk')?.text.includes('AbC3dEf7GhJk'),'learned memory scrubbed');
// Tasks: said clock/weekday honoured, ambiguous cancel cancels nothing.
const coreNow=new Date(2026,11,20,10,0);
assert.equal(new Date(parseBoodyTaskRequest('فكرني بكرة الساعة 8 بليل أكلم ولي الأمر',coreNow)?.dueAt||0).getHours(),20,'remind clock honoured');
assert.equal(new Date(parseBoodyTaskRequest('فكرني يوم الجمعة أكلم ولي الأمر',coreNow)?.dueAt||0).getDay(),5,'remind weekday honoured');
const coreTasks=[{id:'1',text:'تسجيلات جودي',kind:'follow',createdAt:1,status:'active'},{id:'2',text:'تسجيلات كارما',kind:'follow',createdAt:2,status:'active'}] as any;
assert.equal(parseBoodyTaskCancel('الغي متابعة تسجيلات',coreTasks),null,'ambiguous task cancel guesses nothing');
assert.equal(parseBoodyTaskCancel('الغي متابعة تسجيلات جودي',coreTasks)?.id,'1','specific task cancel works');
assert.equal(isBoodyTaskListRequest('اعرض المهام والغي مهمة التسجيلات'),false,'list+cancel is not list-only');
// Follow-up: short command stands alone; stale pending never fills.
assert.equal(rfu3('الغي حصة جودي',[{role:'user',text:'مين عليه فلوس؟'}]),'الغي حصة جودي','short command not a follow-up');
assert.equal(parseLocalCommand('عمر سامي',coreSnap,{kind:'add_student',slots:{groupId:'gj',groupName:'Judy Hossam'},missing:['name'],at:Date.now()-3600e3}),null,'stale pending ignored in core');
// Negated draft dropped; trailing prose after JSON still parses.
const negDraft=parseAssistantReply(JSON.stringify({reply:'جهزت',draft:{kind:'parent_report',title:'تقرير',text:'نص'},actions:[]}),coreSnap,'مش عايز تقرير');
assert.equal(negDraft.draft,null,'negated draft dropped');
assert.equal(parseAssistantReply('{"reply":"تمام","actions":[{"type":"add_todo","text":"راجع الواجب","label":"x"}]} وده شرح {إضافي}',coreSnap,'ضيف مهمة راجع الواجب').actions?.length,1,'balanced JSON extraction');
// Wider grounding: recurring frequency, installment date, todo/task due.
assert.equal(coreAct({type:'add_finance_recurring',name:'كهربا',kind:'expense',amount:450,frequency:'weekly',dueDayOfMonth:5,label:'x'},'ضيف مصروف متكرر كهربا 450 جنيه')?.length,0,'invented recurring frequency dropped');
assert.equal(coreAct({type:'add_finance_installment',name:'موبايل',originalAmount:12000,installmentAmount:1000,totalInstallments:12,firstDueDate:'2027-02-01',label:'x'},'ضيف قسط موبايل 12000 على 12 قسط القسط 1000')?.length,0,'invented installment date dropped');
assert.equal((coreAct({type:'add_task',text:'راقب الدفعات',kind:'watch',dueDate:'2026-12-25',label:'x'},'راقب الدفعات')?.[0] as any)?.dueDate,undefined,'invented task due stripped');
console.log('boody core review ok');
