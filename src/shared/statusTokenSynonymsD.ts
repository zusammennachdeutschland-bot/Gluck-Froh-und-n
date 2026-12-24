// Shared recorded-status token synonyms (bundle team D, 2026-12-23).
//
// PaymentAlertsCard, TodaysProgressTimeline, timelineCardUtils,
// dailyLessonUtils, dashboardStatsUtils and widgetService each carried
// their own ~44 KB copy of the same R34-R35 synonym dictionary
// (~1,680 entries) in the entry chunk. The copies are identical except
// for the small per-consumer deltas below (a delta value of null means
// that consumer's copy did NOT have the key, so lookup must stay
// identity for it). The shared part lives here ONCE, grouped by
// canonical value with keys joined by '\n' (no key contains a
// newline), decoded into a Map lazily on first lookup. Lookup stays
// synchronous and returns undefined for unknown tokens, exactly like
// the original `TABLE[t]` reads.
//
// Integrator note: bundle teams B/C created
// src/shared/recordedTokenSynonyms.ts for the payment/finance/lesson
// copies of this stack. This file is deliberately separate to avoid an
// add/add conflict; fold these lookups into that module (same grouped
// format) and delete this file when merging.

const GROUPS: Record<string, string> = {
  "absent": "absent_today\nabsentee\nabwesend\ndid_not_attend\ndid_not_show\ndid_not_show_up\nentschuldigt\nexcused\nexcused_absence\nfailed_to_attend\nfehlend\nfehlte\nfehlte_heute\nkrank\nmissed_the_lesson\nnicht_anwesend\nnicht_da\nnicht_erschienen\nnicht_teilgenommen\nno_show\nshe_was_away\nsick\nskipped_the_lesson\nstunde_verpasst\nunentschuldigt\nunexcused\nwar_abwesend\nwar_nicht_da\nwas_absent\nاعتذار\nاعتذر\nالغائب\nالغائبه\nبدون_عذر\nبعذر\nتغيب\nتغيبت\nعيان\nعيانة\nعيانه\nغائب\nغائب_بعذر\nغائبة\nغائبة_بعذر\nغائبه\nغائبه_بعذر\nغائبين\nغاب\nغاب_عن_الحصه\nغابت\nغابت_النهارده\nغابت_عن_الحصة\nغابت_عن_الحصه\nغابت_عن_السيشن\nغايب\nغايب_بعذر\nغايبة\nغايبه\nغايبه_النهارده\nغياب\nغياب_بعذر\nغياب_مبرر\nغير_حاضر\nغير_معذور\nفاتته_الحصة\nفاتته_الحصه\nفاتتها_الحصة\nفاتتها_الحصه\nكان_غائب\nلم_تحضر\nلم_يحضر\nلم_يحضر_الحصه\nما_جاتش\nما_جاتش_النهارده\nما_جاش\nما_جتش_الحصة\nما_جتش_الحصه\nما_حضرتش\nما_حضرتش_الدرس\nما_حضرتش_السيشن\nما_حضرش\nما_حضرش_الحصه\nما_دخلتش_الحصة\nما_دخلتش_الحصه\nما_ظهرتش\nما_وصلتش\nماجاش\nمتغيب\nمتغيبة\nمتغيبه\nمجاش\nمحضرش\nمريض\nمريضة\nمريضه\nمش_حاضر\nمش_موجود\nمش_موجوده_النهارده\nمعذور\nمعذورة\nمعذوره\nهي_غايبه\nهي_ما_جاتش",
  "active": "النشط\nنشط\nنشطة\nنشطه",
  "adjustment": "تسويه",
  "advance_payment": "advance\nanzahlung\nanzahlung_geleistet\ndeposit\ndeposit_paid\nتحت_الحساب\nدفع_العربون\nدفعة_أولى\nدفعة_اولى\nدفعة_مقدمة\nدفعه_أولي\nدفعه_اولي\nدفعه_مقدمه\nرصيد_مقدم\nعربون\nقسط_مقدم\nمقدم\nمقدم_الحجز\nمقدما\nمقدماً",
  "archived": "أرشفت\nارشفت\nالمؤرشف\nفي_الأرشيف\nمؤرشف\nمؤرشفة\nمؤرشفه",
  "bank": "بنك",
  "biweekly": "14_tägig\nalle_2_wochen\nalle_zwei_wochen\nevery_2_weeks\nevery_fortnight\nevery_other_week\nevery_two_weeks\nfortnightly\nأسبوع_وأسبوع_لا\nكل_أسبوعين\nكل_أسبوعين_مره\nكل_اسبوعين",
  "cancelled": "abgesagt\nausgefallen\ncalled_off\ncanceled\ncanceled_by_parent\ncanceled_by_student\ncanceled_by_teacher\ncancelled_by_parent\ncancelled_by_student\ncancelled_by_teacher\nfaellt_aus\nfindet_nicht_statt\nfällt_aus\nlesson_called_off\nlesson_cancelled\nlesson_cancelled_today\nlesson_dropped\nlesson_got_cancelled\nlesson_was_cancelled\nlesson_will_not_take_place\nno_lesson\nno_lesson_this_week\nsession_cancelled\nsession_was_cancelled\nstunde_abgesagt\nstunde_ausgefallen\nstunde_entfällt\nstunde_fällt_aus\nstunde_wurde_abgesagt\nunterricht_abgesagt\nunterricht_fällt_aus\nwurde_abgesagt\nألغيت\nألغيت_الحصة\nألغيت_الحصه\nألغيتها\nإلغاء\nاتكنسلت\nاتكنسلت_الحصة\nاتكنسلت_الحصه\nاتلغت\nاتلغت_الحصة\nاتلغت_الحصه\nاتلغت_حصة_النهاردة\nاتلغت_حصه_النهارده\nالحصة_اتكنسلت\nالحصة_اتلغت_من_عندي\nالحصة_مش_هتتعمل\nالحصه_اتكنسلت\nالحصه_اتلغت\nالحصه_اتلغت_من_عندي\nالحصه_مش_هتتعمل\nالدرس_اتكنسل\nالدرس_اتلغى_النهاردة\nالدرس_اتلغي\nالدرس_اتلغي_النهارده\nالدرس_مش_هيتعمل\nالغاء\nالغيت\nالغيت_الحصة\nالغيت_الحصه\nالملغاة\nالملغاه\nالملغية\nالملغيه\nتم_إلغاء_الحصه\nتم_إلغاؤها\nتم_الإلغاء\nتم_الالغاء\nتم_الغاؤها\nكنسلت\nلغيت\nلغيتها\nما_فيش_حصه\nمفيش_حصه\nمفيش_حصه_النهارده\nمفيش_درس_الأسبوع_ده\nملغاة\nملغاه\nملغي\nملغية\nملغيه\nملغيين",
  "cash": "bar\nكاش\nنقدي",
  "completed": "abgeschlossen\nconducted\ndelivered\ndone\ndurchgeführt\nended\nfertig\nfinished\ngehalten\nheld\nlesson_done\nlesson_finished\nlesson_held\nlesson_over\nsession_completed\nstattgefunden\nstunde_beendet\nstunde_gehalten\nstunde_stattgefunden\nstunde_vorbei\ntaught\nunterricht_gehalten\nwrapped_up\nأنجزت\nاكتمل\nاكتملت\nالحصة_خلصت\nالحصه_اتعملت\nالحصه_انتهت\nالحصه_تمت\nالحصه_خلصت\nالحصه_فاتت\nالدرس_اتعمل\nالدرس_خلص\nالمكتمله\nالمنتهية\nالمنتهيه\nانتهت\nانتهت_الحصه\nانجزت\nتم_عقد_الحصه\nتمت\nتمت_الحصة\nتمت_الحصه\nتمت_الحصه_بنجاح\nخلصت\nخلصت_الحصة\nخلصت_الحصه\nخلصنا\nخلصنا_الحصة\nخلصنا_الحصه\nمكتمل\nمكتملة\nمكتمله\nمكتملين\nمنتهية\nمنتهيه\nمنجزة\nمنجزه",
  "daily": "every_day\njeden_tag\ntäglich\nكل_يوم\nيومي\nيوميا\nيومياً",
  "deleted": "اتحذفت\nالمحذوف\nانحذفت\nحذفت\nمحذوف\nمحذوفة\nمحذوفه",
  "every_10_days": "alle_zehn_tage\nevery_ten_days\nكل_عشر_أيام\nكل_عشر_ايام\nكل_عشره_أيام\nكل_عشره_ايام",
  "every_10_months": "alle_zehn_monate\nevery_ten_months\nكل_عشر_شهور",
  "every_11_days": "alle_elf_tage\nevery_eleven_days\nكل_حداشر_يوم",
  "every_11_months": "alle_elf_monate\nevery_eleven_months\nكل_حداشر_شهر",
  "every_12_months": "alle_zwölf_monate\nevery_twelve_months\nكل_اتناشر_شهر",
  "every_13_days": "alle_dreizehn_tage\nevery_thirteen_days\nكل_تلاتاشر_يوم",
  "every_13_months": "alle_dreizehn_monate\nevery_thirteen_months\nكل_تلاتاشر_شهر",
  "every_14_days": "alle_vierzehn_tage\nevery_fourteen_days\nكل_أربعتاشر_يوم\nكل_اربعتاشر_يوم",
  "every_14_months": "alle_vierzehn_monate\nevery_fourteen_months\nكل_أربعتاشر_شهر\nكل_اربعتاشر_شهر",
  "every_15_days": "alle_fünfzehn_tage\nevery_fifteen_days\nكل_خمستاشر_يوم",
  "every_16_days": "alle_sechzehn_tage\nevery_sixteen_days\nكل_ستاشر_يوم",
  "every_17_days": "alle_siebzehn_tage\nevery_seventeen_days\nكل_سبعتاشر_يوم",
  "every_17_months": "alle_siebzehn_monate\nevery_seventeen_months\nكل_سبعتاشر_شهر",
  "every_18_days": "alle_achtzehn_tage\nevery_eighteen_days\nكل_تمنتاشر_يوم",
  "every_18_months": "every_eighteen_months",
  "every_2_days": "alle_zwei_tage\nevery_other_day\nevery_two_days\njeden_zweiten_tag\nكل_يومين\nيوم_ويوم_لا",
  "every_2_months": "alle_zwei_monate\nevery_other_month\nevery_two_months\nكل_شهرين",
  "every_2_years": "alle_zwei_jahre\nonce_every_two_years\nكل_سنتين",
  "every_3_days": "alle_drei_tage\nevery_three_days\nكل_3_أيام\nكل_3_ايام\nكل_تلات_أيام\nكل_تلات_ايام\nكل_ثلاثه_أيام\nكل_ثلاثه_ايام\nكل_٣_أيام\nكل_٣_ايام",
  "every_3_months": "once_every_three_months\nكل_ثلاثه_شهور",
  "every_3_weeks": "alle_drei_wochen",
  "every_40_days": "alle_vierzig_tage\nevery_forty_days\nكل_أربعين_يوم\nكل_اربعين_يوم",
  "every_4_days": "كل_أربع_أيام\nكل_اربع_ايام",
  "every_4_months": "alle_vier_monate\nevery_four_months\nكل_أربع_شهور\nكل_اربع_شهور",
  "every_50_days": "alle_fünfzig_tage\nevery_fifty_days\nكل_خمسين_يوم",
  "every_5_days": "alle_fünf_tage\nevery_five_days\nكل_خمس_أيام\nكل_خمس_ايام",
  "every_5_months": "alle_fünf_monate\nevery_five_months\nكل_خمس_شهور",
  "every_5_weeks": "alle_fünf_wochen",
  "every_60_days": "alle_sechzig_tage\nevery_sixty_days\nكل_ستين_يوم",
  "every_6_days": "alle_sechs_tage\nevery_six_days\nكل_ست_أيام\nكل_ست_ايام",
  "every_6_months": "alle_sechs_monate\nevery_six_months",
  "every_70_days": "alle_siebzig_tage\nevery_seventy_days\nكل_سبعين_يوم",
  "every_7_days": "alle_sieben_tage\nevery_seven_days\nكل_سبع_أيام\nكل_سبع_ايام",
  "every_7_months": "alle_sieben_monate\nevery_seven_months\nكل_سبع_شهور",
  "every_8_days": "alle_acht_tage\nevery_eight_days\nكل_تمن_أيام\nكل_تمن_ايام",
  "every_8_months": "alle_acht_monate\nevery_eight_months\nكل_تمن_شهور",
  "every_9_days": "alle_neun_tage\nevery_nine_days\nكل_تسع_أيام\nكل_تسع_ايام",
  "every_9_months": "alle_neun_monate\nevery_nine_months\nكل_تسع_شهور",
  "exempted": "befreit\ncomped\ncompletely_free\ncomplimentary\ncourtesy\nerste_stunde_gratis\nfee_exempt\nfee_free\nfee_waived\nfirst_lesson_free\nfree\nfree_lesson\nfree_of_charge\ngebührenfrei\ngratis\ngratis_stunde\nintro_lesson_free\nkostenfrei\nkostenlos\nkostenlose_stunde\nno_charge\nno_charge_for_this_lesson\nno_charge_lesson\nno_fee\nohne_bezahlung\nohne_gebühr\non_the_house\nschnupperstunde_kostenlos\nscholarship\ntrial_lesson_free\nwaived\nwaived_fee\nwithout_payment\nأول_حصة_مجانا\nأول_حصه_مجانا\nإعفاء_كامل\nاعفاء_كامل\nالحصة_دي_من_غير_حساب\nالحصة_دي_هدية\nالحصه_دي_من_غير_حساب\nالحصه_دي_هديه\nالمعفي\nبدون_دفع\nبدون_رسوم\nبدون_فلوس\nبدون_مقابل\nبدون_مقابل_مادي\nبلا_مقابل\nحصة_تعارف_مجانية\nحصه_تجريبيه_مجانيه\nحصه_تعارف_مجانيه\nحصه_مجانيه\nخصم_كامل\nضيافه\nعلى_حسابي\nعلي_حسابي\nلا_يوجد_مبلغ_مستحق\nمجامله\nمجانا\nمجانا_بالكامل\nمجاناً\nمجاني\nمجاني_تماما\nمجانية\nمجانيه\nمعفاة\nمعفاه\nمعفى\nمعفي\nمعفي_من_الدفع\nمعفية\nمعفيه\nمعفيه_من_الدفع\nمعفيين\nمن_غير_فلوس\nمن_غير_ما_يدفع\nمن_غير_مقابل\nمنحه\nمنحه_كامله",
  "exemption": "إعفاء\nاعفاء",
  "expense": "abo\napotheke\narzt\nausgabe\nausgaben\nautokosten\nbankgebühren\nbenzin\nbill\nbooks\nbus_fare\nbücher\nbüromaterial\ncar_expenses\ncar_repair\ncharity\nchildcare\nclothes\nclothing\ncoffee\ndoctor\ndoctor_visit\ndonation\ndruckkosten\neducation\nelectricity\nelectricity_bill\nentertainment\nessen\nfahrkarte\nfahrtkosten\nfees\nfitnessstudio\nfood\nfriseur\nfuel\ngasrechnung\ngeschenke\ngifts\ngroceries\ngym\ngym_membership\nhaircut\nhandy\nhandyreparatur\nhandyvertrag\nhaushaltskosten\nhealth\nhospital\nhotel\nhousehold_expenses\ninsurance\ninternet_bill\ninternet_subscription\nkaffee\nkleidung\nlaptop_repair\nlaptopreparatur\nlebensmittel\nloan_repayment\nmaintenance\nmarketing\nmedical\nmedicine\nmedikamente\nmiete\nmobile_recharge\nmortgage\nparking\npenalty\npetrol\npharmacy\nphone_bill\nphone_repair\nprinting\nreise\nreisekosten\nrent\nrent_payment\nrepair\nreparatur\nrestaurant\nschool_fees\nschulgeld\nschulmaterial\nshoes\nshopping\nspende\nstationery\nsteuer\nstromrechnung\nsubscription\nsupermarket\nsupermarkt\ntax\ntaxes\ntaxi\ntransport\ntransportation\ntravel\ntravel_expenses\ntuition\nuber\nutilities\nversicherung\nversicherungsbeitrag\nwartung\nwasserrechnung\nwater_bill\nweiterbildung\nwerbung\nwithdrawal\nzakat\nأدوات_مدرسيه\nأدوات_مكتبيه\nأدويه\nأكل\nأكل_وشرب\nأوبر\nإعلانات\nإيجار\nإيجار_شقه\nادويه\nاشتراك\nاشتراك_إنترنت\nاشتراك_جيم\nاشتراك_شهري\nاشتراك_موبايل\nاشتراك_نت\nايجار\nبقاله\nبنزين\nتأمين\nتاكسي\nتبرع\nترفيه\nتسوق\nتسويق\nتصليح\nتصليح_العربيه\nتصليح_موبايل\nجيم\nحذاء\nحضانه\nحلاقه\nخساره\nدفع_الإيجار\nدكتور\nدواء\nرسوم\nرسوم_بنكيه\nزكاه\nسحب\nسداد_قرض\nسفر\nسوبر_ماركت\nشحن_موبايل\nصدقه\nصيانة_لابتوب\nصيانه\nصيانه_لابتوب\nصيدليه\nضرائب\nضرايب\nضريبه\nطباعه\nطبيب\nطعام\nعلاج\nغاز\nغرامه\nفاتوره\nفاتوره_الغاز\nفاتوره_الكهربا\nفاتوره_الموبايل\nفاتوره_المياه\nفاتوره_الميه\nفاتوره_النت\nفندق\nفواتير\nقسط\nقهوه\nكتب\nكهربا\nكهرباء\nكورسات\nمرافق\nمستشفي\nمصاريف\nمصاريف_أكل\nمصاريف_اكل\nمصاريف_المدرسه\nمصاريف_بيت\nمصاريف_سفر\nمصاريف_عربية\nمصاريف_عربيه\nمصاريف_علاج\nمصاريف_مدرسه\nمصروف\nمصروفات\nمصروفات_دراسيه\nمطعم\nملابس\nمواصلات\nموبايل\nمياه\nنفقات\nهدايا\nوقود",
  "four_times_monthly": "4_times_a_month\nfour_times_a_month\nأربع_مرات_في_الشهر\nاربع_مرات_في_الشهر",
  "four_times_weekly": "four_times_a_week\nviermal_pro_woche\nأربع_مرات_أسبوعيا\nاربع_مرات_اسبوعيا",
  "in_progress": "in_session\nlive\nongoing\nstarted\nالجاريه\nبدأت\nبدأنا\nبدات\nجاري\nجارية\nجاريه\nشغالة\nشغاله\nشغالين\nفي_الحصة\nفي_الحصه\nقيد_التنفيذ",
  "income": "bank_interest\nbonus\nbonus_payment\nbook_sales\nbuchverkauf\ncash_gift\ncashback\ncommission\ndividend\ndividende\neinnahme\neinnahmen\nextra_income\nfreelance_income\ngehalt\ngehaltseingang\ngeldgeschenk\ngeschenk\ngewinn\ngift\nhonorar\ninterest\nmieteinnahme\nnachhilfeeinnahmen\nnebeneinkommen\nnotes_sales\npension\nprivate_lessons_income\nprovision\nprämie\nrefund_received\nrent_income\nrental_income\nrückerstattung\nsalary\nsalary_payment\nsales\nside_income\nskriptverkauf\nverkauf\nzinsen\nzuschuss\nأتعاب\nأرباح\nأرباح_أسهم\nإيجار_وارد\nإيداع\nإيراد\nإيرادات\nارباح\nاسترداد\nايجار_وارد\nايداع\nايراد\nبيع\nبيع_كتب\nبيع_مذكرات\nدخل\nدخل_إضافي\nدخل_جانبي\nدخل_شهري\nدروس_خصوصية\nدروس_خصوصيه\nدعم\nراتب\nراتب_شهري\nراتب_وارد\nعائد\nعموله\nفوائد\nفوايد\nفوايد_بنك\nمدخول\nمرتب\nمرتب_شهري\nمعاش\nمقبوضات\nمكافأة_مالية\nمكافأه\nمكافأه_شهريه\nمكافأه_ماليه\nهدية_مالية\nهديه\nهديه_ماليه\nهديه_وارده",
  "investment": "استثمار",
  "late": "arrived_late\ncame_late\nkam_zu_spät\nlate_arrival\ntardy\nverspätet\nverspätet_gekommen\nzu_spät\nالمتأخر\nتأخر\nتأخر_عن_الحصه\nتأخرت\nتأخرت_عن_الحصه\nتاخر\nجاء_متأخر\nجت_متأخرة\nجت_متأخره\nجه_متأخر\nحاضر_متأخر\nدخل_متأخر\nدخلت_متأخرة\nدخلت_متأخره\nمتأخر\nمتأخرة\nمتأخره\nمتأخرين\nمتاخر\nمتاخرة\nمتاخره\nوصل_متأخر\nوصلت_متأخره\nوصلت_متاخره",
  "monthly": "einmal_im_monat\nevery_month\njeden_monat\nmonatlich\nonce_a_month\nشهري\nشهريا\nشهرياً\nكل_شهر\nمره_في_الشهر",
  "no": "لا",
  "none": "بدون",
  "not_paid": "amount_due\namount_still_pending\nausstehend\nausstehende_zahlung\nawaiting_payment\nawaiting_transfer\nbalance_due\nbalance_outstanding\nbalance_still_due\nbalance_still_owed\nbetrag_fällig\nbetrag_offen\nbill_still_open\nbilled\ncharged\ndue_now\nfaellig\nfällig\nin_arrears\ninvoice_unpaid\ninvoiced\nnicht_bezahlt\nno_payment_yet\nnoch_offen\nnoch_zu_zahlen\nnot_received_yet\noffen\noffene_rechnung\noffener_betrag\noffener_posten\noutstanding\noutstanding_amount\noutstanding_balance\noverdue\nowes_money\npay_later\npayment_not_yet_received\npayment_outstanding\npayment_overdue\npayment_still_outstanding\npending_payment\npromised_to_pay\nrechnung_noch_offen\nrechnung_offen\nrefunded\nrefunded_to_parent\nstill_owes\nstill_to_pay\nstill_waiting_for_payment\nto_be_paid\nueberfaellig\nunbezahlt\nunpaid\nunpaid_balance\nunsettled\nvoid\nvoided\nwaiting_for_payment\nwill_pay\nyet_to_pay\nzahlung_ausstehend\nüberfällig\nآجل\nاجل\nالتحويل_ما_وصلش\nالدفع_لم_يصل\nالدفع_متأخر\nالرصيد_لسه_مفتوح\nالفاتورة_غير_مدفوعة\nالفاتوره_غير_مدفوعه\nالفاتوره_مفتوحه\nالفلوس_ما_وصلتش\nالمبلغ_لسه_ما_وصلش\nالمبلغ_لسه_معلق\nالمبلغ_لم_يصل\nالمبلغ_مستحق\nالمديونية_لسه_قائمة\nالمديونيه_لسه_قائمه\nباقي_عليه\nبالآجل\nبانتظار_الدفع\nتم_الاسترداد\nعليه_فلوس\nعليه_مبلغ\nعليها_فلوس\nعليها_مبلغ_لسه\nغير مدفوع\nغير_مدفوع\nغير_مدفوعة\nغير_مدفوعه\nغير_مسدد\nغير_مسدد_بعد\nغير_مسددة\nغير_مسدده\nفي_انتظار_التحويل\nفي_ذمته\nفي_ذمته_مبلغ\nفي_ذمتها_مبلغ\nلسا_مدفعش\nلسه_الحساب_مفتوح\nلسه_الفاتوره_مفتوحه\nلسه_الفلوس_ما_وصلتش\nلسه_عليه\nلسه_عليه_فلوس\nلسه_عليها\nلسه_عليها_حساب\nلسه_عليهم_فلوس\nلسه_ما_خلصش_الحساب\nلسه_ما_دفعتش\nلسه_ما_دفعش\nلسه_ما_دفعوش\nلسه_ما_سددتش\nلسه_ما_سددش\nلسه_ما_وصلش\nلسه_مدفعش\nلسه_مديون\nلسه_مديونه\nلسه_مفيش_دفع\nلسه_هيدفع\nلم_تسدد_بعد\nلم_يتم_الدفع\nلم_يتم_الدفع_بعد\nلم_يتم_السداد\nلم_يدفع\nلم_يسدد\nلم_يسدد_بعد\nما_دفعش\nما_دفعش_لسه\nما_دفعوش_لسه\nما_سددتش\nما_سددش\nما_وصلش_الدفع\nمادفعش\nمبلغ_مستحق\nمتأخر_في_الدفع\nمتبقي_عليه\nمتبقي_عليها\nمديون\nمديونة\nمديونه\nمستحق\nمستحقة\nمستحقه\nمستني_الدفع\nمش_دافع\nمش_مدفوعة\nمش_مدفوعه\nمش_مسدد\nهيدفع_بعدين\nوعد_يدفع\nوعدت_تدفع",
  "offline": "at_center\nat_centre\nat_school_lesson\nclassroom\nface_to_face\nface_to_face_lesson\nim_klassenzimmer\nim_zentrum\nin_centre\nin_der_schule\nin_person\nin_person_lesson\nin_the_classroom\noffline_lesson\non_campus\nonsite\npraesenz\npräsenz\npräsenzunterricht\nvor_ort\nvor_ort_stunde\nvor_ort_unterricht\nبالحضور\nبالسنتر\nبالمدرسه\nحصة_في_السنتر\nحصة_في_المدرسة\nحصة_في_المركز\nحصة_وجها_لوجه\nحصه_حضوريه\nحصه_في_السنتر\nحصه_في_المدرسه\nحصه_في_المركز\nحصه_وجها_لوجه\nحضور_شخصي\nحضور_فعلي\nحضور_في_السنتر\nحضور_في_المدرسه\nحضوري\nحضوري_في_السنتر\nحضورية\nحضوريه\nسنتر\nشخصيا\nشخصياً\nفي_السنتر\nفي_الفصل\nفي_المدرسه\nفي_المركز\nوجه_لوجه\nوجها_لوجه\nوجهاً_لوجه",
  "online": "discord_lesson\ndistance_learning\ne_learning\nfacebook_live_lesson\nfernunterricht\ngoogle_meet\ngoogle_meet_lesson\nim_online_unterricht\ninternet\nmeet_unterricht\nmicrosoft_teams\nonline_class\nonline_lesson\nonline_unterricht\nonline_via_zoom\nper_signal\nper_skype\nper_telegram\nper_video\nper_webex\nper_whatsapp\nper_zoom\nremote\nremote_lesson\nsignal_lesson\nskype\nskype_lesson\nteams\nteams_lesson\nteams_unterricht\ntelegram_lesson\nvia_internet\nvia_meet\nvia_zoom\nvideo\nvideo_call\nvideo_lesson\nvirtual\nvirtuell\nwebex_lesson\nwebinar\nwhatsapp_call_lesson\nzoom\nzoom_lesson\nzoom_unterricht\nüber_zoom\nأون_لاين\nأونلاين\nإنترنت\nانترنت\nاون_لاين\nاونلاين\nبالزوم\nتيمز\nجوجل_ميت\nحصة_أونلاين_على_زووم\nحصة_تيليجرام\nحصة_تيمز\nحصة_ديسكورد\nحصة_سكايب\nحصة_سيجنال\nحصة_واتساب\nحصة_ويبكس\nحصه_أونلاين\nحصه_أونلاين_علي_زووم\nحصه_اونلاين_علي_زووم\nحصه_تيليجرام\nحصه_تيمز\nحصه_جوجل_ميت\nحصه_ديسكورد\nحصه_سكايب\nحصه_سيجنال\nحصه_فيديو\nحصه_فيس_تايم\nحصه_واتساب\nحصه_ويبكس\nزوم\nسكايب\nعبر_الإنترنت\nعلى_الزوم\nعلي_الزوم\nعلي_زوم\nعلي_زووم\nعن_بعد\nعن_طريق_الإنترنت\nعن_طريق_الزوم\nعن_طريق_النت\nفيديو\nمكالمة\nمكالمة_صوتية\nمكالمة_فيديو\nمكالمه\nمكالمه_صوتيه\nمكالمه_فيديو\nمن_البيت\nهاتفي",
  "package": "باقة\nباقه",
  "paid": "all_paid\nall_paid_up\nalles_bezahlt\namount_received\namount_received_in_full\nausgeglichen\nbalance_cleared\nbeglichen\nbetrag_beglichen\nbetrag_eingezahlt\nbetrag_erhalten\nbetrag_überwiesen\nbezahlt\nbezahlt_worden\ncash_deposited\ncash_handed_over\ncash_paid\ncash_received\ncleared\ncollected\neingegangen\nerfolgreich_bezahlt\nerhalten\nfully_paid\nfully_paid_up\nfully_settled\ngeld_eingegangen\ngeld_erhalten\ngeld_ist_da\ngeld_überwiesen\nmoney_arrived\nmoney_is_in\nmoney_received\nmoney_transferred\nno_balance_due\nnothing_due\noverpaid\npaid_completely\npaid_in_cash\npaid_in_full\npaid_in_full_today\npaid_off\npaid_successfully\npaid_the_amount\npaid_the_full_amount\npaid_up\npaid_via_instapay\npayment_cleared\npayment_complete\npayment_completed\npayment_confirmed\npayment_done\npayment_received\npayment_went_through\nprepaid\nreceived\nreceived_the_money\nrechnung_beglichen\nrechnung_bezahlt\nsettled\nsettled_up\ntransfer_arrived\ntransfer_completed\ntransfer_received\nvollständig_bezahlt\nvorausbezahlt\nzahlung_bestätigt\nzahlung_eingegangen\nzahlung_erhalten\nzahlung_erledigt\nzero_balance\nüberweisung_erhalten\nüberwiesen\nأنهت_الدفع\nأودعت_المبلغ\nاتحصل_المبلغ\nاتسدد\nاتسددت\nاستلمت\nاستلمت_الفلوس\nاستلمت_المبلغ\nاستلمت_كاش\nالتحويل_تم\nالفلوس_اتحولت\nالفلوس_جت\nالفلوس_وصلت\nالمبلغ_وصل\nالمدفوع\nالمدفوعة\nالمدفوعه\nالمسدد\nالمسددة\nالمسدده\nانهت_الدفع\nاودعت_المبلغ\nتم_إرسال_المبلغ\nتم_استلام_الدفع\nتم_استلام_الكاش\nتم_استلام_المبلغ\nتم_استلام_المبلغ_كاملا\nتم_الاستلام\nتم_التحصيل\nتم_الدفع\nتم_الدفع_بالكامل\nتم_الدفع_بنجاح\nتم_السداد\nتم_القبض\nتم_تأكيد_الدفع\nتم_تحويل_الفلوس\nتم_تحويل_المبلغ\nتم_دفع_المبلغ\nتمت_التسويه\nتمت_المحاسبه\nتمت_عملية_الدفع\nتمت_عمليه_الدفع\nحسابه_خالص\nحسابها_اتسدد\nحسابها_خلص\nحول_المبلغ\nحولت_الفلوس\nحولت_المبلغ_كامل\nحولت_انستاباي\nخالص\nخالصة\nخالصه\nخدت_الفلوس\nخلاص_دفعت\nخلص_الحساب\nخلص_اللي_عليه\nخلص_حسابه\nخلصت_اللي_عليها\nخلصت_حسابها\nدفع_اللي_عليه_كله\nدفع_المبلغ_كامل\nدفع_بالكامل\nدفع_زياده\nدفع_كامل\nدفعت\nدفعت_الحساب_كله\nدفعت_زياده\nدفعت_كاش_النهارده\nدفعت_كله\nدفعته_خلاص\nدفعها\nرصيده_صفر\nسداد_كامل\nسدد\nسدد_اللي_عليه\nسدد_المبلغ_بالكامل\nسدد_بالكامل\nسددت\nسددت_الحساب\nسددت_حسابها\nسددها\nقبضت\nقبضت_الفلوس\nما_عليهوش_حاجه\nمحصل\nمحصلة\nمحصله\nمدفوع\nمدفوع_بالكامل\nمدفوع_مقدما\nمدفوع_مقدماً\nمدفوعا\nمدفوعاً\nمدفوعة\nمدفوعه\nمدفوعين\nمسدد\nمسددة\nمسدده\nمسددين\nمفيش_عليه_حاجه\nمفيش_عليها_حاجه\nوصل_التحويل\nوصل_المبلغ\nوصلني\nوصلني_التحويل\nوصلني_المبلغ",
  "partial": "a_third_paid\nein_drittel_bezahlt\nein_viertel_bezahlt\neinen_teil_bezahlt\nfifty_percent_paid\nfünfzig_prozent_bezahlt\nhalf_of_it_paid\nhalf_paid\nhalf_payment\nmost_of_it_paid\npaid_a_fifth\npaid_a_little_of_it\npaid_a_portion\npaid_a_third\npaid_half\npaid_half_the_amount\npaid_one_third\npaid_part\npaid_partly\npaid_some\npaid_two_thirds\npart_paid\npartial_payment\npartial_payment_made\npartially\npartially_paid\npartially_refunded\npartly_paid\npartly_settled\nquarter_paid\nsmall_part_paid\nteilbetrag_bezahlt\nteilweise_bezahlt\nteilzahlung\nten_percent_paid\ntwenty_percent_paid\nzehn_prozent_bezahlt\nzwanzig_prozent_bezahlt\nzwei_drittel_bezahlt\nالجزئي\nجزء_اتدفع\nجزء_صغير_اتدفع\nجزء_مدفوع\nجزء_من_المبلغ\nجزء_من_المبلغ_اتدفع\nجزئي\nجزئيا\nجزئياً\nجزئية\nجزئيه\nدفع_النص\nدفع_النصف\nدفع_جزء\nدفع_جزء_من_الفلوس\nدفع_جزء_من_المبلغ\nدفع_جزء_وباقي_جزء\nدفع_جزئي\nدفع_جزئي_من_المبلغ\nدفع_نص\nدفع_نصف_المبلغ\nدفعة_جزئية\nدفعت_التلت\nدفعت_الخمس\nدفعت_الربع\nدفعت_النص\nدفعت_تلت_المبلغ\nدفعت_جزء\nدفعت_جزء_بسيط\nدفعت_جزء_من_المبلغ\nدفعت_حتة_صغيرة\nدفعت_حتة_منها\nدفعت_حته_صغيره\nدفعت_حته_منها\nدفعت_ربع_المبلغ\nدفعت_شوية_منها\nدفعت_شويه\nدفعت_شويه_من_الحساب\nدفعت_شويه_منها\nدفعت_عشرة_في_المية\nدفعت_عشره_في_الميه\nدفعت_معظم_المبلغ\nدفعت_معظمها\nدفعت_نص_الحساب\nدفعه_جزئيه\nسداد_جزئي\nسدد_جزء\nسدد_نصف_المبلغ\nسدد_نصها\nسددت_جزء\nسددت_نص\nسددت_نصف_الحساب\nسددت_نصها\nمدفوع_جزئيا\nمدفوع_جزئياً\nنص_المبلغ\nنصف_مدفوع",
  "pending": "frozen\non_hold\npaused\npayment_pending\nالمعلق\nبانتظار\nقيد_الانتظار\nقيد_التحصيل\nمجمده\nمعلق\nمعلقه\nموقوفه",
  "per_lesson": "بالجلسة\nبالجلسه\nبالحصة\nبالحصه\nكل_حصة\nكل_حصه",
  "present": "am_unterricht_teilgenommen\nanwesend\nanwesend_gewesen\narrived_on_time\nattended\nattended_fully\nattended_the_class\nattended_the_session\nattended_today\nentered_the_lesson\njoined\njoined_the_lesson\njoined_the_session\nleft_early\non_time\npartial_attendance\npresent_today\npuenktlich\npünktlich\nshe_attended\nshe_showed_up\nshowed_up\nshowed_up_for_class\nsie_war_da\nwar_anwesend\nwar_da\nwar_im_unterricht\nwar_in_der_stunde\nwas_in_the_session\nwas_present\nwas_there\nالحاضر\nالحاضره\nانضم\nانضمت\nجات_النهارده\nحاضر\nحاضر_النهارده\nحاضرة\nحاضره\nحاضره_النهارده\nحاضره_معانا\nحاضرين\nحضر\nحضر_الحصة\nحضر_الحصه\nحضر_في_الوقت\nحضر_في_معاده\nحضر_نص_الحصه\nحضرت\nحضرت_الحصة_كلها\nحضرت_الحصه\nحضرت_الحصه_كلها\nحضرت_الدرس\nحضرت_السيشن\nحضرت_النهارده\nحضرت_من_أول_الحصه\nحضرت_من_اول_الحصه\nحضور\nدخل_الحصة\nدخل_الحصه\nدخلت\nدخلت_الحصة\nدخلت_الحصه\nكان_حاضر\nكانت_حاضرة_في_الحصة\nكانت_حاضره\nكانت_حاضره_في_الحصه\nكانت_في_السيشن\nكانت_موجودة_في_الحصة\nكانت_موجوده_النهارده\nكانت_موجوده_في_الحصه\nمشي_بدري\nموجود\nموجودة\nموجوده\nهي_موجوده\nوصلت_الحصه",
  "quarterly": "every_quarter\nvierteljährlich\nربع_سنوي\nكل_تلات_شهور\nكل_ربع_سنه",
  "scheduled": "bevorstehend\nbooked\ndeferred\ngebucht\ngeplant\nlesson_booked\nlesson_postponed\nlesson_scheduled\nnächste_stunde\nplanned\npostponed\nrescheduled\nsteht_an\nterminiert\nto_be_held\nupcoming\nupcoming_lesson\nverlegt\nverschoben\nاتأجلت\nاتأجلت_الحصه\nالجايه\nالحصه_اتأجلت_لبكره\nالحصه_الجايه\nالحصه_القادمه\nالمؤجله\nالمجدوله\nتأجيل\nتأجيل_الحصه\nحصه_مجدوله\nحصه_محجوزه\nقادمة\nقادمه\nلسه_هتتاخد\nلسه_هيتاخد\nمؤجل\nمؤجله\nمجدول\nمجدولة\nمجدوله\nمحجوزة\nمحجوزه\nمحددة\nمحدده\nمخططة\nمخططه\nمعاد_الحصه_الجايه\nمقررة\nمقرره",
  "semiannual": "every_half_year\nhalbjährlich\nhalf_yearly\nsemi_annual\nsemi_annually\nsemiannually\ntwice_a_year\ntwice_yearly\nكل_ست_شهور\nكل_نصف_سنه\nمرتين_في_السنه\nنص_سنوي\nنصف_سنوي",
  "semimonthly": "semi_monthly\ntwice_a_month\ntwice_monthly\nzweimal_im_monat\nzweimal_monatlich\nكل_نص_شهر\nمرتين_شهريا\nمرتين_في_الشهر\nنصف_شهري",
  "three_times_monthly": "3_times_a_month\ndreimal_im_monat\nthree_times_a_month\nثلاث_مرات_شهريا\nثلاث_مرات_في_الشهر",
  "thrice_weekly": "3_times_a_week\ndreimal_pro_woche\nthree_times_a_week\nثلاث_مرات_أسبوعيا\nثلاث_مرات_اسبوعيا\n٣_مرات_أسبوعيا",
  "transfer": "ueberweisung\nüberweisung\nتحويل\nتحويل_بنكي\nحوالة\nحواله",
  "twice_weekly": "twice_a_week\nzweimal_pro_woche\nمرتين_أسبوعيا\nمرتين_اسبوعيا\nمرتين_في_الأسبوع\nمرتين_في_الاسبوع",
  "wallet": "محفظة\nمحفظه",
  "weekly": "einmal_pro_woche\nevery_week\njede_woche\nonce_a_week\nwöchentlich\nأسبوعي\nأسبوعيا\nأسبوعياً\nاسبوعيا\nكل_أسبوع\nكل_اسبوع\nمره_في_الأسبوع\nمره_في_الاسبوع",
  "yearly": "annually\neinmal_pro_jahr\nevery_year\njedes_jahr\njährlich\nonce_a_year\nسنوي\nسنويا\nسنوياً\nكل_سنه",
  "yes": "أيوه\nايوه\nنعم",
};

let baseMap: Map<string, string> | null = null;
const getBaseMap = (): Map<string, string> => {
  if (!baseMap) {
    baseMap = new Map();
    for (const [value, keys] of Object.entries(GROUPS)) {
      for (const key of keys.split('\n')) baseMap.set(key, value);
    }
  }
  return baseMap;
};

type Delta = Record<string, string | null>;

const makeLookup = (delta: Delta) => (token: string): string | undefined => {
  if (Object.prototype.hasOwnProperty.call(delta, token)) {
    return delta[token] ?? undefined;
  }
  return getBaseMap().get(token);
};

export const lookupPaymentAlertsToken = makeLookup({});
export const lookupTimelineCardToken = makeLookup({"أيوه": null, "ايوه": null, "لا": null, "نعم": null});
export const lookupTodaysTimelineToken = makeLookup({"استثمار": null, "غير مدفوع": null, "محفظة": null});
export const lookupDailyLessonToken = makeLookup({"أونلاين": null, "إعفاء": null, "اسبوعي": "weekly", "استثمار": null, "اعفاء": null, "باقة": null, "بالحصة": null, "بالحصه": null, "بدون": null, "تم_الدفع": null, "جزئي": null, "حاضر": null, "حاضرة": null, "حضور": null, "حضوري": null, "شهري": null, "غائب": null, "غائبة": null, "غياب": null, "غير مدفوع": null, "غير_مدفوع": null, "قيد_الانتظار": null, "مؤرشف": null, "متأخر": null, "متأخرة": null, "محذوف": null, "محفظة": null, "مدفوع": null, "مدفوعة": null, "معفية": null, "معلق": null, "مقدم": null, "نشط": null, "نشطة": null});
export const lookupDashboardStatsToken = makeLookup({"canceled": null, "أسبوعي": null, "استثمار": null, "باقة": null, "بالحصة": null, "بالحصه": null, "بدون": null, "حاضر": null, "حضور": null, "شهري": null, "غائب": null, "غياب": null, "غير مدفوع": null, "قيد_الانتظار": null, "متأخر": null, "متأخرة": null, "مجدول": null, "محفظة": null, "مقدم": null, "نشط": null, "نشطة": null});
export const lookupWidgetToken = makeLookup({"أسبوعي": null, "أيوه": null, "استثمار": null, "ايوه": null, "باقة": null, "بالحصة": null, "بالحصه": null, "بدون": null, "تمت": null, "جزئي": null, "شهري": null, "غير مدفوع": null, "غير_مدفوع": null, "قيد_الانتظار": null, "لا": null, "مجدول": null, "محفظة": null, "مدفوع": null, "معفى": null, "معفي": null, "مكتمل": null, "ملغي": null, "نعم": null});
