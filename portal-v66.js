'use strict';
const $=id=>document.getElementById(id);
const roles={student:'طالب',teacher:'معلم',admin:'مدير المنصة',deputy:'وكيل المدرسة'};
async function api(body){const r=await fetch('/api/auth',body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});return {status:r.status,data:await r.json()};}
function show(actor){$('login').hidden=!!actor;$('account').hidden=!actor;$('logout').hidden=!actor;$('account-menu').hidden=!actor;$('account-menu').removeAttribute('open');if(!actor){clearLearning();return;}$('role').textContent=actor.jobTitle||roles[actor.role]||'حساب معتمد';$('welcome').textContent=actor.role==='student'?'أهلًا بك في رحلتك':'لوحة الإدارة';$('lead').textContent=actor.role==='student'?'خطوتك التالية نحو التحصيلي':'ثانوية جرير · التحصيلي';$('student-area').hidden=actor.role!=='student';$('staff-area').hidden=actor.role==='student';staffView='summary';$('account-nav').hidden=actor.role!=='admin';staffActor=actor;setStaffView('summary');const section=new URLSearchParams(location.search).get('section');setPanel(['journey','guide','practice','skills','achievements','mistakes','rules'].includes(section)?section:'journey');loadLearning(actor);}
let loginMode='student';
function changeLogin(mode){loginMode=mode;const student=mode==='student';$('login-title').textContent=student?'دخول الطالب':'دخول الكادر التعليمي';$('code-fields').hidden=!student;$('staff-fields').hidden=student;$('request-reset').hidden=student;$('student-code').required=student;$('student-grade').required=student;$('student-name').required=student;$('student-grade').disabled=!student;$('student-name').disabled=!student;$('student-code').disabled=!student;$('email').disabled=student;$('password').disabled=student;$('email').required=!student;$('password').required=!student;$('student-mode').setAttribute('aria-pressed',String(student));$('staff-mode').setAttribute('aria-pressed',String(!student));$('status').textContent='';$('password').value='';$('student-code').value='';resetCodeVisibility();resetPasswordVisibility();}
$('student-mode').addEventListener('click',()=>changeLogin('student'));$('staff-mode').addEventListener('click',()=>changeLogin('staff'));
function resetCodeVisibility(){$('student-code').type='password';$('toggle-code').setAttribute('aria-pressed','false');$('toggle-code').setAttribute('aria-label','إظهار رمز الدخول');}
$('toggle-code').addEventListener('click',()=>{const show=$('student-code').type==='password';$('student-code').type=show?'text':'password';$('toggle-code').setAttribute('aria-pressed',String(show));$('toggle-code').setAttribute('aria-label',show?'إخفاء رمز الدخول':'إظهار رمز الدخول');});
function resetPasswordVisibility(){$('password').type='password';$('toggle-password').setAttribute('aria-pressed','false');$('toggle-password').setAttribute('aria-label','إظهار كلمة المرور');}
$('toggle-password').addEventListener('click',()=>{const reveal=$('password').type==='password';$('password').type=reveal?'text':'password';$('toggle-password').setAttribute('aria-pressed',String(reveal));$('toggle-password').setAttribute('aria-label',reveal?'إخفاء كلمة المرور':'إظهار كلمة المرور');});
changeLogin(new URLSearchParams(location.search).get('mode')==='staff'?'staff':'student');
$('form').addEventListener('submit',async e=>{e.preventDefault();if(loginMode==='student'&&$('student-name').value.trim().split(/\s+/u).length<3){$('status').textContent='اكتب اسم الطالب الثلاثي كما هو مسجل في المدرسة.';$('student-name').focus();return;}$('submit').disabled=true;$('status').textContent='جارٍ التحقق…';try{const r=await api(loginMode==='student'?{action:'student_login',grade:3,classCode:$('student-grade').value,name:$('student-name').value.trim(),code:$('student-code').value}:{action:'login',email:$('email').value.trim(),password:$('password').value});if(r.status===200&&roles[r.data.account?.role]){$('status').textContent='';show(r.data.account);}else $('status').textContent=r.status===401?'بيانات الدخول غير صحيحة أو الحساب غير معتمد.':r.status===400?(loginMode==='student'?'تحقق من الفصل والاسم ورمز الدخول.':'تحقق من البريد الإلكتروني وكلمة المرور.'):'تعذر الاتصال. حاول لاحقًا.';}catch{$('status').textContent='تعذر الاتصال.';}finally{$('password').value='';$('student-code').value='';resetCodeVisibility();resetPasswordVisibility();$('submit').disabled=false;}});
$('logout').addEventListener('click',async()=>{try{const r=await api({action:'logout'});show(null);$('status').textContent=r.status===200?'تم تسجيل الخروج.':'أُغلقت الواجهة؛ تعذر تأكيد إبطال الجلسة.';}catch{show(null);$('status').textContent='تعذر تأكيد تسجيل الخروج؛ أعد المحاولة.';}});
function setPanel(v){document.querySelectorAll('[data-panel]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.panel===v)));document.querySelectorAll('.view').forEach(x=>x.hidden=x.id!==v);if(['mistakes','rules'].includes(v)&&learningState)loadNotebook(v);}
document.querySelectorAll('[data-panel]').forEach(b=>b.addEventListener('click',()=>setPanel(b.dataset.panel)));
document.querySelectorAll('[data-return]').forEach(b=>b.addEventListener('click',()=>setPanel(b.dataset.return)));
queueMicrotask(()=>{if(resetToken)return;return api().then(r=>{if(r.status===200&&roles[r.data.account?.role])show(r.data.account);}).catch(()=>{});});
const names={math:'الرياضيات',physics:'الفيزياء',chemistry:'الكيمياء',biology:'الأحياء',ecology:'علم البيئة'};
const symbols={math:'∑',physics:'⚛',chemistry:'⚗',biology:'⌬',ecology:'♧'};
function subjectCard(key,detail,action,disabled=false){const a=el('article');a.className='subject-card subject-'+key;const icon=el('span',symbols[key]);icon.className='subject-symbol';icon.setAttribute('aria-hidden','true');a.append(icon,el('h3',names[key]),el('p',detail));if(action)a.append(btn('ابدأ التدريب',action,disabled));return a;}
function sectionGrid(cls='subjects'){const x=el('div');x.className=cls;return x;}
function backAdmin(){const b=rosterIconButton('لوحة الإدارة','back',()=>setStaffView('summary'),'return-link');b.setAttribute('aria-label','العودة إلى لوحة الإدارة');return b;}
const messages={review_locked:'أكمل الاختبار الحالي أولًا؛ المراجعة مؤجلة حتى التسليم.',duplicate_question:'يوجد سؤال مطابق في هذه المادة بالفعل.',identity_missing:'تعذر العثور على هوية الحساب.',identity_unverified:'البريد مسجل سابقًا دون توثيق. اطلب من صاحبه إكمال توثيق بريده ثم أعد المحاولة.',identity_unavailable:'الحساب غير متاح.',provision_failed:'تعذر إنشاء هوية الدخول؛ تحقق من البريد وأعد المحاولة.',account_exists:'هذا الحساب مسجل مسبقًا.',deputy_exists:'يوجد نائب أول نشط بالفعل.',class_exists:'هذا الفصل موجود بالفعل.',duplicate_student:'يوجد اسم مكرر في الدفعة أو الفصل. لم يُضف أي طالب من الدفعة.',not_found:'السجل غير موجود أو خارج صلاحيتك.',bank_not_ready:'لم يكتمل بنك الأسئلة المعتمدة لهذا الاختبار.',diagnostic_required:'أكمل التشخيص أولًا.',diagnostic_completed:'سبق أن أكملت التشخيص.',unfinished:'أجب عن جميع الأسئلة قبل التسليم.',attempt_closed:'انتهت هذه المحاولة.',forbidden:'لا تملك الصلاحية.',unauthorized:'انتهت الجلسة؛ سجّل الدخول مجددًا.'};
let generation=0,learningState=null,currentAttempt=null,position=0,pending=false;
function el(tag,text){const x=document.createElement(tag);if(text!==undefined)x.textContent=String(text);return x;}
function btn(text,action,disabled=false){const b=el('button',text);b.type='button';b.disabled=disabled;b.addEventListener('click',action);return b;}
function clearLearning(){generation++;staffStats=null;rosterTab='registry';rosterTotal=null;$('account-management').replaceChildren();$('account-management').hidden=true;learningState=null;currentAttempt=null;pending=false;$('assessment').hidden=true;$('staff-directory').hidden=true;$('staff-detail').hidden=true;$('staff-directory').replaceChildren();$('staff-detail').replaceChildren();for(const id of ['assessment','journey-subjects','guide-content','practice-content','skills-content','achievements-content','mistakes-content','rules-content','staff-content'])$(id).replaceChildren();$('journey-feedback').textContent='';$('start-diagnostic').disabled=true;$('start-mock').disabled=true;$('journey-guide').disabled=true;$('journey-practice').disabled=true;}
async function learning(action,payload={}){
 const r=await fetch('/api/learning',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...payload})});
 const data=await r.json();if(!r.ok){const e=Error(messages[data.error]||'تعذر جلب البيانات؛ حاول مرة أخرى.');e.code=data.error;throw e;}return data;
}
function alertLearning(e){$('journey-feedback').textContent=e.message;if(e.code==='unauthorized'){show(null);$('status').textContent=e.message;}}
function metric(label,value){const a=el('article');a.append(el('span',label),el('strong',value??'—'));return a;}
function renderResult(r,target,review=false){target.replaceChildren();const percent=r.total?Math.round(100*r.correct/r.total):0;target.append(el('h3','نتيجتك: '+r.correct+' / '+r.total+' ('+percent+'%)'));const grid=el('div');grid.className='report-grid';for(const s of r.subjects||[])grid.append(metric(names[s.subject]||s.subject,s.correct+' / '+s.total));target.append(grid);
 if(review){const d=el('details');d.append(el('summary','مراجعة الأسئلة والحلول'));for(const q of r.review||[]){const a=el('article');a.className='review-item';a.append(el('h3','سؤال '+q.position),questionCard(q,null,true),el('p','إجابتك: '+choiceLetters[q.answer-1]+' · الإجابة الصحيحة: '+choiceLetters[q.correct-1]),collapsedSolutions(q));d.append(a);}target.append(d);}
}
async function loadLearning(actor){clearLearning();const g=generation;try{
 if(actor.role!=='student'){const r=await learning('staff_report');if(g!==generation)return;staffStats=r;renderStaffSummary();return;}
 const s=await learning('status');if(g!==generation)return;learningState=s;
 jr56JourneyState(s);
 const av=Object.fromEntries((s.subjects||[]).map(x=>[x.subject,Number(x.available)||0]));
 const practice=sectionGrid('subjects jr56-practice-grid');for(const key of Object.keys(names)){const available=av[key]||0;const detail=available?'الأسئلة المعتمدة: '+available:'بانتظار اعتماد الأسئلة';$('journey-subjects').append(subjectCard(key,detail));practice.append(subjectCard(key,detail,()=>start('practice',key),!s.diagnosticCompleted||!!s.openAttempt||available<10));}
 $('practice-content').append(...(!s.diagnosticCompleted?[jr56Node('p','jr56-note','يفتح التدريب بعد إكمال التشخيص.')]:s.openAttempt?[jr56Node('p','jr56-note','أكمل المحاولة الحالية أولًا.')]:[]),practice);
 $('achievements-content').append(metric('المحاولات المكتملة',s.completedCount));
 jr56RenderGuide(s,av);jr56RenderSkills([],s.diagnosticCompleted);
 if(s.diagnosticId&&!s.openAttempt){const r=await learning('result',{attemptId:s.diagnosticId});if(g!==generation)return;jr56RenderGuide(s,av,r);jr56RenderSkills(r.skills,true);
 const result=el('div');renderResult(r,result,true);$('achievements-content').append(result);
 await jr56LoadMentor(g,s,av,r);
 }
 if(s.diagnosticCompleted&&!s.diagnosticId&&!s.openAttempt){$('guide-content').replaceChildren(jr56Empty('لم تتوفر نتيجة التشخيص','تعذر العثور على نتيجة مكتملة. حاول التحديث لاحقًا.'));}
 if(s.openAttempt)await resume(s.openAttempt,g);
 for(const v of ['mistakes','rules'])if(!$(v).hidden)await loadNotebook(v);
 }catch(e){if(g===generation){alertLearning(e);if(e.code==='unauthorized')return;if(actor.role!=='student')$('staff-content').textContent=e.message;else if(!learningState?.openAttempt){const target=$('guide-content');target.replaceChildren(jr56Empty('تعذر تحميل خطتك',e.message));target.append(jr56Action('إعادة المحاولة','trend',()=>loadLearning(actor)));}}}}
async function start(kind,subject){if(pending)return;pending=true;const g=generation;try{const r=await learning('start',{kind,...(subject?{subject}:{})});if(g===generation)await resume(r.attemptId,g);}catch(e){if(g===generation)alertLearning(e);}finally{if(g===generation)pending=false;}}
async function resume(attemptId,g=generation){const r=await learning('attempt',{attemptId});if(g!==generation)return;currentAttempt=r;if(learningState){learningState={...learningState,openAttempt:attemptId};jr56JourneyState(learningState);jr56RenderGuide(learningState,{});$('practice-content').querySelectorAll('button').forEach(b=>b.disabled=true);$('achievements-content').querySelectorAll('details').forEach(d=>d.remove());}for(const v of ['mistakes-content','rules-content'])$(v).replaceChildren(el('p','أكمل المحاولة أولًا.'));setPanel('journey');position=Math.max(0,r.items.findIndex(x=>x.answer==null));renderQuestion();}
function renderQuestion(){if(!currentAttempt)return;const panel=$('assessment'),q=currentAttempt.items[position];panel.hidden=false;panel.replaceChildren(el('div',(names[q.subject]||q.subject)+' · '+(position+1)+' / '+currentAttempt.items.length),questionCard(q.feedback?{...q,...q.feedback}:q,async choice=>{if(pending||q.feedbackOpened)return;pending=true;const g=generation;try{await learning('answer',{attemptId:currentAttempt.attemptId,position:q.position,choice});if(g===generation){q.answer=choice;renderQuestion();}}catch(e){if(g===generation)alertLearning(e);}finally{if(g===generation)pending=false;}},!!q.feedback));
 if(currentAttempt.kind==='practice'){if(q.hint&&q.answer==null&&!q.feedback){const hint=el('details');hint.className='question-hint';hint.append(el('summary','أحتاج إلى تلميح'),richText(q.hint));panel.append(hint);}if(q.feedback){panel.append(solutionCards(q.feedback));}else if(q.answer!=null){const feedback=btn('تحقق من إجابتي واعرض الحل',async()=>{if(pending)return;pending=true;const g=generation;try{q.feedback=await learning('practice_feedback',{attemptId:currentAttempt.attemptId,position:q.position});q.feedbackOpened=true;if(g===generation)renderQuestion();}catch(e){if(g===generation)alertLearning(e);}finally{if(g===generation)pending=false;}});panel.append(feedback);}}
 const controls=el('div');controls.className='controls';controls.append(btn('السابق',()=>{if(!pending){position--;renderQuestion();}},position===0),btn('التالي',()=>{if(!pending){position++;renderQuestion();}},position===currentAttempt.items.length-1),btn('تسليم الاختبار',finish,currentAttempt.items.some(x=>x.answer==null)),btn('إغلاق مؤقت',()=>{panel.hidden=true;}));panel.append(controls);
}
async function finish(){if(pending||!currentAttempt)return;pending=true;const g=generation;const attemptId=currentAttempt.attemptId;try{await learning('finish',{attemptId});const r=await learning('result',{attemptId});if(g!==generation)return;currentAttempt=null;renderResult(r,$('assessment'),true);$('assessment').append(btn('العودة إلى رحلتي',()=>loadLearning({role:'student'})));}catch(e){if(g===generation)alertLearning(e);}finally{if(g===generation)pending=false;}}
$('start-diagnostic').addEventListener('click',()=>{if(learningState?.openAttempt)resume(learningState.openAttempt).catch(alertLearning);else if(learningState?.diagnosticPlan===20&&learningState.diagnosticReady&&!learningState.diagnosticCompleted)start('diagnostic').catch(alertLearning);});$('journey-guide').addEventListener('click',()=>setPanel('guide'));$('journey-practice').addEventListener('click',()=>setPanel('practice'));

const statusLabels={active:'نشط',pending:'بانتظار الاعتماد',disabled:'معطّل'};
const kinds={diagnostic:'تشخيصي',practice:'تدريب',mock:'شامل'};
function field(caption,type='text'){const l=el('label',caption),i=el('input');i.type=type;l.append(i);return [l,i];}
function staffError(e,g){if(g!==generation)return;if(e.code==='unauthorized'){alertLearning(e);return;}let p=$('staff-message');if(!p){p=el('p');p.id='staff-message';p.setAttribute('role','status');$('staff-directory').prepend(p);}p.textContent=e.message;}
function adminTitle(title,subtitle){const h=el('div');h.className='admin-heading';h.append(el('h2',title));if(subtitle)h.append(el('p',subtitle));return h;}
function adminEmpty(message){const d=el('div');d.className='admin-empty';d.append(el('p',message));return d;}
function collapseForm(title,form){const d=el('details');d.className='admin-disclosure';d.append(el('summary',title),form);return d;}
function badge(text,type=''){const b=el('span',text);b.className='account-state '+type;return b;}
function personHeader(name,status,subtitle){const row=el('div');row.className='person-heading';const i=el('span');i.className='person-icon';i.append(lineIcon('users'));const info=el('div');info.append(el('h3',name),el('p',subtitle));row.append(i,info,badge(statusLabels[status]||'—',status));return row;}
function printReport(target){const b=btn('طباعة التقرير',()=>{target.classList.add('report-printing');window.addEventListener('afterprint',()=>target.classList.remove('report-printing'),{once:true});window.print();target.classList.remove('report-printing');});b.className='secondary-action';return b;}
function reportTable(headers,rows){const wrap=el('div');wrap.className='report-table-wrap';const table=el('table'),head=el('thead'),tr=el('tr');for(const h of headers){const th=el('th',h);th.scope='col';tr.append(th);}head.append(tr);const body=el('tbody');for(const row of rows){const tr=el('tr');for(const v of row)tr.append(el('td',v));body.append(tr);}table.append(head,body);wrap.append(table);return wrap;}
function pendingCodeGuard(){return true;}
function showCodes(box,rows,classLabel='',mount=null){const existing=box.querySelector('.issued-code');if(existing)existing.remove();const card=el('section');card.className='issued-code';const status=el('p','الرموز محفوظة في المنصة. اطبعها وسلّمها للطلاب بشكل خاص.');const grid=el('div');grid.className='code-cards';for(const row of rows){const item=el('article');item.className='code-ticket';const value=el('code',row.code.match(/.{1,8}/g).join('-'));value.dir='ltr';item.append(el('strong',row.name),...(classLabel?[el('span',classLabel)]:[]),value,el('small','داعم جرير في التحصيلي'),btn('نسخ الرمز',async()=>{try{await navigator.clipboard.writeText(row.code);status.textContent='تم نسخ الرمز.';}catch{status.textContent='حدد الرمز وانسخه يدويًا.';}}));grid.append(item);}const print=btn('طباعة بطاقات الدخول',()=>{card.classList.add('code-printing');window.addEventListener('afterprint',()=>card.classList.remove('code-printing'),{once:true});window.print();card.classList.remove('code-printing');});card.append(el('h3','بطاقات الدخول ('+rows.length+')'),status,print,btn('إخفاء الرموز',()=>{card.remove();if(!mount)renderDirectory(staffActor,generation).catch(e=>staffError(e,generation));}),grid);if(mount){mount.append(card);card.querySelector('h3').scrollIntoView({block:'nearest'});}else{box.prepend(card);card.scrollIntoView({block:'start'});}}
function showCode(box,name,code){showCodes(box,[{name,code}]);}
const gradeNames={1:'الأول الثانوي',2:'الثاني الثانوي',3:'الثالث الثانوي'};
function isolateLTR(value){return '\u2066'+String(value)+'\u2069';}
function classSelect(classes){const cls=el('select');for(const c of classes){const o=el('option',(gradeNames[c.grade]||'الصف '+c.grade)+' · الفصل '+isolateLTR(c.code)+' · '+isolateLTR(c.year));o.value=c.id;cls.append(o);}return cls;}
function gradeSelect(initial=''){const sel=el('select');const p=el('option','اختر الصف');p.value='';sel.append(p);for(const n of [1,2,3]){const o=el('option',gradeNames[n]);o.value=String(n);sel.append(o);}sel.required=true;sel.value=String(initial);return sel;}
function rosterClassPicker(classes,classId=''){const wrap=sectionGrid('issue-fields');const lg=el('label','الصف'),lc=el('label','الفصل');const selected=classes.find(c=>c.id===classId);const uniqueGrades=[...new Set(classes.map(c=>String(c.grade)))];const grade=gradeSelect(selected?.grade||(uniqueGrades.length===1?uniqueGrades[0]:'')),cls=el('select');cls.required=true;function fill(){const choices=classes.filter(c=>String(c.grade)===grade.value);const p=el('option',choices.length?'اختر الفصل':'لا توجد فصول لهذا الصف');p.value='';cls.replaceChildren(p);for(const c of choices){const o=el('option','الفصل '+isolateLTR(c.code)+' · '+isolateLTR(c.year));o.value=c.id;cls.append(o);}cls.disabled=!choices.length;}grade.addEventListener('change',fill);fill();if(selected)cls.value=selected.id;lg.append(grade);lc.append(cls);wrap.append(lg,lc);return {wrap,cls};}
function rosterIconButton(text,icon,action,kind=''){const b=btn('',action);b.className=kind;b.append(lineIcon(icon),el('span',text));return b;}
function createStudentForm(classes,actor,g,classId=''){const f=el('form');f.className='staff-form';const [ln,n]=field('اسم الطالب');n.required=true;n.maxLength=120;n.placeholder='الاسم الكامل للطالب';const {wrap,cls}=rosterClassPicker(classes,classId);const b=el('button','إصدار رمز فردي');b.type='submit';f.append(ln,wrap,b);f.addEventListener('submit',async e=>{e.preventDefault();b.disabled=true;try{if(!cls.value)throw new Error('اختر الصف والفصل أولًا.');if(!pendingCodeGuard())return;const name=n.value.trim(),r=await learning('student_batch_create',{names:[name],classId:cls.value});if(g!==generation||staffView!=='students')return;n.value='';showCodes($('staff-directory'),r.students,cls.selectedOptions[0].textContent);}catch(e){staffError(e,g);}finally{b.disabled=false;}});return f;}
function batchStudentForm(classes,actor,g,classId=''){const details=el('details');details.className='batch-add';details.append(el('summary','إضافة مجموعة طلاب للفصل'));const f=el('form');f.className='staff-form batch-form';const {wrap,cls}=rosterClassPicker(classes,classId);const ln=el('label','الأسماء كاملة — اسم في كل سطر (حتى 40 طالبًا)'),namesInput=el('textarea');namesInput.rows=5;namesInput.required=true;namesInput.maxLength=5000;ln.append(namesInput);const b=el('button','إصدار بطاقات المجموعة');b.type='submit';const p=el('p');p.setAttribute('role','status');f.append(wrap,ln,b,p);f.addEventListener('submit',async e=>{e.preventDefault();if(!cls.value){p.textContent='اختر الصف والفصل أولًا.';return;}const list=namesInput.value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);if(list.length<1||list.length>40||list.some(x=>x.length>120)){p.textContent='أدخل من 1 إلى 40 اسمًا، بحد أقصى 120 حرفًا لكل اسم.';return;}if(!pendingCodeGuard()||!confirm('إضافة '+list.length+' طالبًا إلى '+cls.selectedOptions[0].textContent+' وإصدار الرموز؟'))return;b.disabled=true;try{const r=await learning('student_batch_create',{names:list,classId:cls.value});if(g!==generation||staffView!=='students')return;namesInput.value='';showCodes($('staff-directory'),r.students,cls.selectedOptions[0].textContent);}catch(e){if(g===generation)p.textContent=e.message;}finally{b.disabled=false;}});details.append(f);return details;}
let directoryRequest=0,rosterTab='registry',rosterTotal=null;
function rosterMetric(label,value,icon,kind){const a=el('article');a.className='roster-colour-metric '+kind;const row=el('div');row.className='roster-metric-value';const i=el('span');i.append(lineIcon(icon));row.append(el('strong',value??'—'),i);a.append(el('h3',label),row);return a;}
function profileField(label,value){const row=el('div');row.className='roster-profile-field';row.append(el('span',label),typeof value==='string'?el('strong',value):value);return row;}
function classCreateForm(actor,g,selectedGrade=''){const f=el('form');f.className='staff-form roster-issue-form';const [lc,code]=field('رمز الفصل');code.required=true;code.maxLength=40;code.placeholder='مثال: 3/1';const lg=el('label','الصف'),grade=gradeSelect(selectedGrade);lg.append(grade);const [ly,year]=field('السنة الدراسية');year.required=true;year.pattern='[0-9]{4}(-[0-9]{4})?';year.placeholder='2026-2027';const b=el('button','إنشاء فصل');b.type='submit';f.append(lg,lc,ly,b);f.addEventListener('submit',async e=>{e.preventDefault();if(!pendingCodeGuard())return;b.disabled=true;try{await learning('staff_create_class',{code:code.value,grade:Number(grade.value),year:year.value});if(g===generation&&staffView==='students'){rosterTab='issuance';await renderDirectory(actor,g);}}catch(e){staffError(e,g);}finally{b.disabled=false;}});return f;}
async function renderDirectory(actor,g=generation,offset=0,query='',classId=''){
 if(!pendingCodeGuard())return;const request=++directoryRequest;const r=await learning('staff_directory',{offset,query,...(classId?{classId}:{})});if(g!==generation||staffView!=='students'||request!==directoryRequest)return;
 if(!query&&!classId)rosterTotal=r.total;
 const box=$('staff-directory');box.hidden=false;box.classList.add('roster-workspace');box.replaceChildren(pageToolbar());
 const hero=el('div');hero.className='roster-hero';const hi=el('span');hi.append(lineIcon('users'));hero.append(el('h2','إدارة الطلاب'),hi);box.append(hero);
 const message=el('p');message.id='staff-message';message.setAttribute('role','status');box.append(message);
 const canEdit=['admin','deputy','teacher'].includes(actor.role);
 const overview=sectionGrid('roster-colour-metrics');overview.append(rosterMetric('طلاب المدرسة',rosterTotal??staffStats?.students??'—','users','teal'),rosterMetric('الفصول الدراسية',r.classes.length,'building','navy'));box.append(overview);
 const tabs=el('nav');tabs.className='roster-tabs';tabs.setAttribute('aria-label','أقسام إدارة الطلاب');
 const panels={};const buttons={};for(const [id,label,icon] of [['registry','سجل الطلاب','clipboard'],...(canEdit?[['issuance','إصدار الرموز','key']]:[]),['reports','تقارير الحسابات','chart']]){
 const panel=el('section');panel.className='roster-panel';panel.hidden=true;panels[id]=panel;
 const b=rosterIconButton(label,icon,()=>switchTab(id));b.setAttribute('aria-pressed','false');buttons[id]=b;tabs.append(b);
 }
 function switchTab(id,initial=false){if(!panels[id])id='registry';if(!initial&&id!==rosterTab){if(!pendingCodeGuard())return;box.querySelector('.issued-code')?.remove();}rosterTab=id;for(const key of Object.keys(panels)){panels[key].hidden=key!==id;buttons[key].setAttribute('aria-pressed',String(key===id));}}
 box.append(tabs,...Object.values(panels));const registry=panels.registry;
 const heading=el('div');heading.className='roster-registry-heading';heading.append(el('h3','سجل الطلاب'),badge(r.total+' طالب'));registry.append(heading);
 const search=el('form');search.className='roster-filters';const [ls,input]=field('البحث بالاسم','search');input.value=query;input.maxLength=100;input.placeholder='ابحث عن طالب';const submit=el('button','بحث');submit.type='submit';const lc=el('label','الصف والفصل'),filter=classSelect(r.classes);const opt=el('option','كل الصفوف والفصول');opt.value='';filter.prepend(opt);filter.value=classId;lc.append(filter);search.append(ls,lc,submit);search.addEventListener('submit',e=>{e.preventDefault();rosterTab='registry';renderDirectory(actor,g,0,input.value.trim(),filter.value).catch(e=>staffError(e,g));});registry.append(search);
 const gradeGrid=renderClassGroups(r.classes,classId,c=>{rosterTab='registry';renderDirectory(actor,g,0,'',c.id).catch(e=>staffError(e,g));});registry.append(gradeGrid);
 if(r.total){const count=el('p','عرض '+(offset+1)+'–'+Math.min(offset+r.students.length,r.total)+' من '+r.total);count.className='roster-count';registry.append(count);}

 const grid=sectionGrid('roster-student-list');
 for(const st of r.students){
 const a=el('article');a.className='roster-student-card';const info=el('div');info.className='roster-student-info';const name=el('div');name.append(el('h3',st.name),el('p',st.classes.join('، ')||'غير موزع على فصل'));info.append(name,badge(statusLabels[st.status]||'—',st.status));a.append(info);
 const profile=el('details');profile.className='roster-profile';const summary=el('summary');summary.append(lineIcon('clipboard'),el('span','الملف الإداري للطالب'));profile.append(summary,profileField('المعرّف الداخلي',st.id),profileField('الاسم',st.name),profileField('الفصل',st.classes.join('، ')||'غير موزع'),profileField('الحالة',badge(statusLabels[st.status]||'—',st.status)),profileField('التشخيص',st.diagnosed?'أكمل التشخيص':'لم يكمل التشخيص'));
 const view=rosterIconButton('عرض الأداء','chart',()=>studentDetail(st.id,g).catch(e=>staffError(e,g)),'roster-performance');profile.append(view);
 if(canEdit){const actions=sectionGrid('roster-account-actions'),edit=rosterIconButton('تعديل الحساب','edit',()=>{editBox.hidden=!editBox.hidden;},'roster-edit'),editBox=el('div');editBox.hidden=true;editBox.className='roster-edit-box';const statusBtn=btn(st.status==='active'?'تعطيل الحساب':'تفعيل الحساب',async()=>{if(!pendingCodeGuard()||!confirm('هل تعتمد تغيير حالة حساب '+st.name+'؟'))return;statusBtn.disabled=true;try{await learning('account_status',{targetId:st.id,status:st.status==='active'?'disabled':'active'});if(g===generation&&staffView==='students')await renderDirectory(actor,g,offset,query,classId);}catch(e){staffError(e,g);}finally{statusBtn.disabled=false;}});editBox.append(statusBtn);const [renameLabel,renameInput]=field('تعديل اسم الطالب');renameInput.value=st.name;renameInput.maxLength=120;const rename=btn('حفظ الاسم',async()=>{const name=renameInput.value.trim();if(!name||name===st.name||!pendingCodeGuard())return;rename.disabled=true;try{await learning('student_rename',{name,studentId:st.id});if(g===generation&&staffView==='students')await renderDirectory(actor,g,offset,query,classId);}catch(e){staffError(e,g);}finally{rename.disabled=false;}});editBox.append(renameLabel,rename);
 if(st.status==='active'&&r.classes.length){const {wrap,cls}=rosterClassPicker(r.classes);const assign=btn('إسناد فصل',async()=>{if(!cls.value||!pendingCodeGuard())return;assign.disabled=true;try{await learning('staff_assign',{studentId:st.id,classId:cls.value});if(g===generation&&staffView==='students')await renderDirectory(actor,g,offset,query,classId);}catch(e){staffError(e,g);}finally{assign.disabled=false;}});editBox.append(wrap,assign);}
 actions.append(edit);if(st.status==='active'){const reset=rosterIconButton('إعادة تعيين الرمز','key',async()=>{if(!pendingCodeGuard()||!confirm('إصدار رمز جديد يبطل الرمز السابق والجلسات الحالية. هل تعتمد؟'))return;reset.disabled=true;try{const result=await learning('student_rotate',{studentId:st.id});if(g===generation&&staffView==='students')showCode(box,st.name,result.code);}catch(e){staffError(e,g);}finally{reset.disabled=false;}},'roster-reset');actions.append(rosterIconButton('عرض رمز الدخول','key',async()=>{try{const result=await learning('student_code_view',{studentId:st.id});if(g===generation&&staffView==='students')showCode(box,st.name,result.code);}catch(e){staffError(e,g);}}),reset);}a.append(actions,editBox);}
 a.append(profile);grid.append(a);
 }
 registry.append(grid);if(!r.students.length){const empty=emptyState(query?'لا توجد نتائج مطابقة':classId?'لا يوجد طلاب في هذا الفصل':'لم تُضف حسابات طلاب بعد',query?'جرّب اسمًا آخر أو غيّر الفصل':'ابدأ بإصدار رموز الدخول للطلاب المسجلين في المدرسة.','users');if(canEdit&&!query)empty.append(rosterIconButton('إصدار رموز الطلاب','key',()=>switchTab('issuance'),'main-action'));registry.append(empty);}if(offset>0||offset+r.students.length<r.total){const nav=sectionGrid('controls');nav.append(btn('السابق',()=>renderDirectory(actor,g,Math.max(0,offset-50),query,classId).catch(e=>staffError(e,g)),offset===0),btn('التالي',()=>renderDirectory(actor,g,offset+50,query,classId).catch(e=>staffError(e,g)),offset+50>=r.total));registry.append(nav);}
 if(canEdit){const issuance=panels.issuance;issuance.append(el('h3','إصدار رموز الدخول'));if(r.classes.length){const saved=el('section');const {wrap,cls}=rosterClassPicker(r.classes,classId);const result=el('div');result.setAttribute('aria-live','polite');let classCodeRequest=0;wrap.addEventListener('change',()=>{classCodeRequest++;result.replaceChildren();});const open=btn('عرض وطباعة رموز الفصل',async()=>{if(!cls.value)return;const requestedClass=cls.value,label=cls.selectedOptions[0].textContent,request=++classCodeRequest;open.disabled=true;result.replaceChildren();try{const data=await learning('student_codes_view_class',{classId:requestedClass});if(g!==generation||staffView!=='students'||rosterTab!=='issuance'||request!==classCodeRequest||cls.value!==requestedClass||!result.isConnected)return;if(!data.students.length){result.append(el('p','لا توجد رموز محفوظة لهذا الفصل.'));return;}showCodes(box,data.students,label,result);}catch(e){staffError(e,g);}finally{open.disabled=false;}});saved.append(wrap,open,result);issuance.append(saved,createStudentForm(r.classes,actor,g,classId),batchStudentForm(r.classes,actor,g,classId));}else issuance.append(adminEmpty('أنشئ فصلًا دراسيًا أولًا لإضافة الطلاب وإصدار رموزهم.'));
 const create=collapseForm('إنشاء فصل دراسي',classCreateForm(actor,g));create.classList.add('class-create');create.open=!r.classes.length;issuance.append(create,el('p','تحقق من بيانات الطالب قبل الإصدار، وسلّم رمز الدخول للطالب فقط.'));}
 const reports=panels.reports;reports.append(el('h3','تقارير الحسابات'));for(const grade of [1,2,3]){const classes=r.classes.filter(c=>Number(c.grade)===grade);const row=el('article');row.className='roster-report-row';const title=el('div');title.append(el('h4',gradeNames[grade]),el('p',classes.length+' فصل'));row.append(title,el('strong',classes.length?classes.reduce((n,c)=>n+Number(c.students||0),0)+' عضوية طلاب نشطة':'—'));reports.append(row);for(const c of classes){const item=btn('الفصل '+c.code+' · '+c.students+' طالب نشط',()=>{rosterTab='registry';renderDirectory(actor,g,0,'',c.id).catch(e=>staffError(e,g));});item.className='roster-report-class';reports.append(item);}}reports.append(btn('التقارير والتحليلات',()=>setStaffView('reports')));
 switchTab(rosterTab,true);
}

async function studentDetail(studentId,g){if(!pendingCodeGuard())return;const r=await learning('staff_student',{studentId});if(g!==generation||staffView!=='students')return;const box=$('staff-detail');box.hidden=false;$('staff-directory').hidden=true;
 const back=btn('العودة إلى طلاب المدرسة ←',()=>{box.hidden=true;box.replaceChildren();$('staff-directory').hidden=false;window.scrollTo({top:0,behavior:'instant'});});back.className='return-link';
 box.replaceChildren(back);renderIndividualReport(box,r);

 window.scrollTo({top:0,behavior:'instant'});
}

let staffView='summary',staffStats=null,staffActor=null;
const adminCards=[
 ['students','إدارة الطلاب','الفصول ورموز الدخول','users','teal'],
 ['accounts','إدارة المعلمين','الحسابات والصلاحيات','teacher','violet'],
 ['reports','التقارير والتحليلات','شاملة وفردية','chart','blue'],
 ['performance','مؤشرات الأداء','الإنجاز والإتقان','trend','gold'],
 ['bank','بنك الأسئلة','المواد الخمس','book','gold'],
 ['information','إدارة المعلومات','الصفوف والفصول','building','blue'],
 ['tests','إدارة الاختبارات','التشخيص والمحاكاة','clipboard','blue'],
 ['mentor','مرشد جرير في التحصيلي','التوجيه والتوصيات','compass','teal']
];
const paths={back:'M9 6l6 6-6 6M4 12h11',math:'M18 4H6l8 8-8 8h12M18 4v3M18 20v-3',physics:'M12 12h.01M12 4c7 0 10 3 7 8s-10 10-14 7-2-11 2-14 11 2 14 7-4 9-11 8-10-4-6-10 12-8 16-4',chemistry:'M9 3h6M10 3v6l-6 9a2 2 0 0 0 2 3h12a2 2 0 0 0 2-3l-6-9V3M7 15h10M10 17h.01M15 18h.01',biology:'M7 3c0 5 10 6 10 9S7 16 7 21M17 3c0 5-10 6-10 9s10 4 10 9M8 6h8M9 18h6',ecology:'M4 19C3 8 10 3 20 4c1 9-5 17-13 15M4 21 16 9M9 16v-5M12 13h5',key:'M15 7a5 5 0 1 0-7 7l-2 2v5h5v-3h3v-3l1-1a5 5 0 0 0 0-7zM12 9h.01',edit:'M12 20h9M16.5 3.5 20.5 7.5 9 19l-5 1 1-5z',building:'M3 21h18M5 21V7l7-4 7 4v14M9 21v-4h6v4M9 10h.01M15 10h.01M9 13h.01M15 13h.01',book:'M12 6c-3-3-7-3-9-2v15c3-1 6-1 9 2 3-3 6-3 9-2V4c-2-1-6-1-9 2v15',users:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-4M16 3a4 4 0 0 1 0 8',teacher:'M3 3h18v13H11M7 12a3 3 0 1 0 0-6 3 3 0 0 0 0 6M2 22v-4a5 5 0 0 1 10 0v4M15 7h3M15 10h3',clipboard:'M9 4H5v17h14V4h-4M9 2h6v5H9zM8 12h8M8 16h5',compass:'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20M16 8l-3 5-5 3 3-5z',chart:'M3 3v18h18M7 17v-5M12 17V8M17 17V5',trend:'M3 18l6-6 4 4 8-10M15 6h6v6'};
function lineIcon(key){const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),p=document.createElementNS(ns,'path');for(const [k,v] of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.7','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(k,v);p.setAttribute('d',paths[key]);svg.append(p);return svg;}
function tile(item){const [view,title,detail,icon,color]=item,b=btn('',()=>setStaffView(view));b.className='admin-tile '+color;const i=el('span');i.className='tile-icon';i.append(lineIcon(icon));const label=el('span');label.className='tile-label';label.append(el('strong',title),el('small',detail));const arrow=el('span','‹');arrow.className='tile-arrow';arrow.setAttribute('aria-hidden','true');b.append(i,label,arrow);return b;}
function dashboardMetric(label,value,icon){const a=metric(label,value),i=el('span');i.className='metric-icon';i.append(lineIcon(icon));a.prepend(i);return a;}
function renderStaffSummary(bankSelection=null){if(!staffStats)return;const r=staffStats,box=$('staff-content'),grid=sectionGrid('report-grid dashboard-metrics');
 const bank=Object.fromEntries((r.bank||[]).map(x=>[x.subject,Number(x.available??x.approved??0)])),sum=Object.values(bank).reduce((a,b)=>a+b,0),ready=r.diagnosticPlan===20&&!!r.diagnosticReady;
 box.classList.toggle('dashboard-home',staffView==='summary');box.classList.toggle('admin-workspace',staffView!=='summary');
 if(staffView==='summary'){
 grid.classList.add('jr53-metrics');
 const isAdmin=staffActor?.role==='admin';
 grid.append(dashboardMetric('الطلاب',r.students,'users'),dashboardMetric('الفصول',r.classes,'building'));
 let teachers=null;
 if(isAdmin){teachers=dashboardMetric('المعلمون',null,'teacher');teachers.querySelector('strong').setAttribute('aria-label','جارٍ تحميل عدد المعلمين');grid.append(teachers);}
 grid.append(dashboardMetric('أكملوا التشخيص',r.diagnosed,'clipboard'),dashboardMetric('الأسئلة المعتمدة',sum,'book'));
 if(isAdmin)grid.classList.add('jr53-five');
 grid.lastElementChild.classList.add('jr53-bank-count');
 const cards=sectionGrid('admin-tiles jr53-tiles');
 for(const key of ['bank','tests','students','accounts','reports','performance','information','mentor']){
 const c=adminCards.find(x=>x[0]===key);if(!c||(key==='accounts'&&!isAdmin))continue;
 const item=tile(c);item.dataset.module=key;item.querySelector('.tile-label small')?.remove();cards.append(item);
 }
 box.replaceChildren(grid,adminTitle('إدارة المنصة'),cards);
 if(teachers){const g=generation;const count=teachers.querySelector('strong');learning('account_staff_list').then(data=>{
 if(g!==generation||staffView!=='summary'||!count.isConnected)return;
 if(!Array.isArray(data.staff))throw Error('invalid staff response');
 count.textContent=String(data.staff.filter(u=>u.role==='teacher').length);count.removeAttribute('aria-label');
 }).catch(()=>{if(g===generation&&count.isConnected)count.setAttribute('aria-label','عدد المعلمين غير متاح');});}
 return;
 }
 box.classList.add('admin-workspace');renderAdminSection(box,r,bank,staffView,bankSelection);

}
// All data remains scoped by the existing school/role API; tabs do not invent measurements.
function pageToolbar(...actions){const bar=el('div');bar.className='admin-topbar';bar.append(backAdmin());if(actions.length)bar.append(adminActions(...actions));return bar;}
function emptyState(title,detail,icon='clipboard'){const d=el('div');d.className='admin-empty-state';const i=el('span');i.className='empty-state-icon';i.append(lineIcon(icon));d.append(i,el('strong',title));if(detail)d.append(el('p',detail));return d;}
function classWord(n){return n===1?'فصل واحد':n===2?'فصلان':n>=3&&n<=10?n+' فصول':n+' فصلًا';}
function renderClassGroups(classes,selected,onSelect){const wrap=sectionGrid('class-groups-v2');const grades=[1,2,3].filter(n=>classes.some(c=>Number(c.grade)===n));if(!grades.length){wrap.append(emptyState('لا توجد فصول مضافة','أنشئ فصلًا دراسيًا أولًا.','building'));return wrap;}for(const grade of grades){const list=classes.filter(c=>Number(c.grade)===grade),group=el('section');group.className='class-group-v2';const h=el('div');h.className='class-group-heading';h.append(el('h4',gradeNames[grade]),badge(classWord(list.length)));const grid=sectionGrid('class-tiles-v2');for(const c of list){const b=btn('',()=>{for(const a of grid.querySelectorAll('button'))a.setAttribute('aria-pressed','false');b.setAttribute('aria-pressed','true');onSelect(c);});b.className='class-tile-v2';b.setAttribute('aria-pressed',String(c.id===selected));b.setAttribute('aria-label','الفصل '+c.code+' · '+c.students+' طالب نشط');const i=el('span');i.className='class-tile-icon';i.append(lineIcon('building'));const copy=el('span');copy.className='class-tile-label';const code=el('strong',c.code);code.dir='ltr';copy.append(code,el('small',c.students+' طالب نشط'));b.append(i,copy);grid.append(b);}group.append(h,grid);wrap.append(group);}return wrap;}
function adminHero(title,sub,icon){const h=el('div');h.className='admin-page-hero';const t=el('div');t.append(el('h2',title),el('p',sub));const i=el('span');i.append(lineIcon(icon));h.append(t,i);return h;}
function adminPanel(title){const p=el('section');p.className='admin-page-panel';if(title)p.append(el('h3',title));return p;}
function adminMetrics(items){const g=sectionGrid('admin-colour-metrics metrics-count-'+items.length);for(const [label,value,icon,tint] of items)g.append(rosterMetric(label,value,icon,tint||'teal'));return g;}
function adminTabs(parent,defs,initial=defs[0][0]){const nav=el('nav');nav.className='admin-page-tabs roster-tabs';nav.setAttribute('aria-label','أقسام الصفحة');const panels={},buttons={},loaders={},repeaters={};let active=null;function select(key){if(!panels[key])return;active=key;for(const k of Object.keys(panels)){panels[k].hidden=k!==key;buttons[k].setAttribute('aria-pressed',String(k===key));}if(repeaters[key])repeaters[key]();else if(loaders[key]){const run=loaders[key];delete loaders[key];run();}}for(const [key,label,icon] of defs){buttons[key]=rosterIconButton(label,icon,()=>select(key));buttons[key].setAttribute('aria-pressed','false');nav.append(buttons[key]);panels[key]=adminPanel();panels[key].hidden=true;}parent.append(nav,...Object.values(panels));select(initial);return{panels,select,onOpen(key,fn,repeat=false){if(repeat)repeaters[key]=fn;if(active===key)fn();else if(!repeat)loaders[key]=fn;}};}
function adminActions(...buttons){const d=sectionGrid('admin-page-actions');d.append(...buttons);return d;}
function pct(num,den){return Number(den)>0?Math.round(100*Number(num||0)/Number(den)):null;}
function ratioLabel(value){return value==null?'—':value+'%';}
function scoreLine(label,value,detail,kind=''){const row=el('article');row.className='score-line '+kind;const h=el('div');h.className='score-heading';h.append(el('strong',label),el('b',ratioLabel(value)));row.append(h);if(value!==null){const bar=el('progress');bar.max=100;bar.value=value;bar.setAttribute('aria-label',label+' '+value+'%');row.append(bar);}else{row.classList.add('score-unmeasured');}if(detail)row.append(el('small',detail));return row;}
function subjectScores(r){const p=adminPanel('أداء المواد الخمس في التشخيص'),by=Object.fromEntries((r.subjectPerformance||[]).map(x=>[x.subject,x]));const grid=sectionGrid('score-grid-v2');for(const key of Object.keys(names)){const x=by[key],total=Number(x?.total||0),a=scoreLine(names[key],pct(x?.correct,total),total?Number(x.correct)+' إجابة صحيحة من '+total:'بانتظار القياس','subject-'+key);const icon=el('span');icon.className='score-icon';icon.append(lineIcon(key));a.prepend(icon);grid.append(a);}p.append(grid);return p;}
function reportOverview(r){return adminMetrics([['الطلاب النشطون',r.students,'users','teal'],['أكملوا التشخيص',r.diagnosed,'clipboard','navy'],['نسبة الإنجاز',ratioLabel(pct(r.diagnosed,r.students)),'trend','gold'],['متوسط التشخيص',ratioLabel(r.averagePercent),'chart','violet']]);}
function classListPanel(target,view,mode='classes'){const g=generation;target.replaceChildren(el('h3',mode==='classes'?'تحليل الصفوف والفصول':'الطلاب الذين يحتاجون إلى متابعة'),adminEmpty('جارٍ جلب البيانات…'));const live=()=>g===generation&&staffView===view&&target.isConnected;async function load(){try{const r=await learning('staff_directory');if(!live())return;target.replaceChildren(el('h3','الصفوف والفصول'));const gradeGrid=renderClassGroups(r.classes,'',c=>selectClass(c));const detail=el('div');detail.className='class-analysis-detail';target.append(gradeGrid,detail);async function selectClass(c){detail.replaceChildren(adminEmpty('جارٍ تحليل الفصل…'));const marker=++selectClass.req;try{let rows=[],offset=0,total=0;do{const r=await learning('staff_directory',{classId:c.id,offset});if(!live()||marker!==selectClass.req)return;rows.push(...r.students);total=Number(r.total);offset+=50;}while(offset<total&&offset<=10000);const active=rows.filter(x=>x.status==='active'),done=active.filter(x=>x.diagnosed).length;detail.replaceChildren(adminTitle('الفصل '+isolateLTR(c.code),isolateLTR(c.year)),adminMetrics([['الطلاب النشطون',active.length,'users','teal'],['أكملوا التشخيص',done,'clipboard','navy'],['نسبة الإنجاز',ratioLabel(pct(done,active.length)),'trend','gold']]),el('p','نسبة الإنجاز مبنية على اكتمال التشخيص، وليست نسبة الإتقان.'));}catch(e){if(live()&&marker===selectClass.req)detail.replaceChildren(adminEmpty(e.message));}}selectClass.req=0;}catch(e){if(live())target.replaceChildren(adminEmpty(e.message),btn('إعادة المحاولة',load));}}load();}
function individualPicker(target,view){const g=generation;let seq=0;const live=()=>g===generation&&staffView===view&&target.isConnected;const header=el('h3','التقرير الفردي');const form=el('form');form.className='roster-filters';const [label,input]=field('البحث باسم الطالب','search');input.placeholder='ابحث عن طالب';input.maxLength=100;const cl=el('label','الفصل'),select=el('select');cl.append(select);const submit=el('button','بحث');submit.type='submit';form.append(label,cl,submit);const list=el('div'),report=el('div');report.className='individual-report';target.replaceChildren(header,form,list,report);let initial=true;async function load(offset=0){const key=++seq,query=input.value.trim(),classId=select.value;list.replaceChildren(adminEmpty('جارٍ البحث…'));report.replaceChildren();try{const r=await learning('staff_directory',{query,offset,...(classId?{classId}:{})});if(!live()||key!==seq)return;if(initial){const all=el('option','كل الفصول');all.value='';select.replaceChildren(all);for(const c of r.classes){const o=el('option',gradeNames[c.grade]+' · '+c.code);o.value=c.id;select.append(o);}initial=false;}list.replaceChildren();if(!r.students.length){list.append(emptyState('لا توجد نتائج فردية متاحة','تظهر التقارير بعد تسجيل الطلاب.','chart'));return;}const cards=sectionGrid('admin-person-list');for(const st of r.students){const card=el('article');card.className='admin-person-choice';card.append(personHeader(st.name,st.status,st.classes.join('، ')||'غير موزع'),rosterIconButton('عرض التقرير','chart',async()=>{const id=++seq;report.replaceChildren(adminEmpty('جارٍ جلب التقرير…'));try{const data=await learning('staff_student',{studentId:st.id});if(!live()||id!==seq)return;report.replaceChildren();renderIndividualReport(report,data);report.scrollIntoView({behavior:'smooth',block:'start'});}catch(e){if(live()&&id===seq)report.replaceChildren(adminEmpty(e.message));}}));cards.append(card);}list.append(el('p','عرض '+(offset+1)+'–'+Math.min(offset+r.students.length,r.total)+' من '+r.total),cards);if(offset||offset+r.students.length<r.total)list.append(adminActions(btn('السابق',()=>load(Math.max(0,offset-50)),offset===0),btn('التالي',()=>load(offset+50),offset+50>=r.total)));}catch(e){if(live()&&key===seq)list.replaceChildren(adminEmpty(e.message),btn('إعادة المحاولة',()=>load(offset)));}}form.addEventListener('submit',e=>{e.preventDefault();load();});load();}
function renderIndividualReport(target,r){const heading=el('div');heading.className='admin-report-head';heading.append(adminTitle('التقرير الفردي',r.name),badge(statusLabels[r.status]||'—',r.status),printReport(target));const subs=r.subjects||[],total=subs.reduce((n,x)=>n+Number(x.total),0),correct=subs.reduce((n,x)=>n+Number(x.correct),0);target.append(heading,adminMetrics([['المحاولات المكتملة',r.completedCount,'clipboard','navy'],['المواد المقاسة',subs.filter(x=>Number(x.total)>0).length,'book','teal'],['دقة التشخيص',ratioLabel(pct(correct,total)),'chart','gold']]));const score=subjectScores({subjectPerformance:subs});target.append(score);const history=adminPanel('تطور الأداء وأحدث المحاولات');if(r.history?.length){history.append(reportTable(['الاختبار','الصحيح / الإجمالي','النسبة','التاريخ'],r.history.map(x=>[kinds[x.kind]||x.kind,x.correct+' / '+x.total,ratioLabel(pct(x.correct,x.total)),new Date(x.completed_at).toLocaleDateString('en-GB')])));}else history.append(adminEmpty('لا توجد محاولات مكتملة.'));target.append(history);const support=adminPanel('الدعم التعليمي');const measured=subs.filter(x=>Number(x.total)>0).sort((a,b)=>Number(a.correct)/Number(a.total)-Number(b.correct)/Number(b.total));if(measured.length)support.append(el('p','أولوية الدعم: '+(names[measured[0].subject]||'—')+'، وفق أدنى دقة في التشخيص.'));else support.append(adminEmpty('تظهر توصية الدعم بعد إكمال التشخيص.'));target.append(support);}
function refreshStaff(view,button){const g=generation;button.disabled=true;learning('staff_report').then(r=>{if(g===generation&&staffView===view){staffStats=r;renderStaffSummary();}}).catch(e=>{if(g===generation&&staffView===view){button.after(adminEmpty(e.message));}}).finally(()=>button.disabled=false);}
function gradeBucket(k){
 const available=staffStats?.diagnosticPlan===20&&Array.isArray(staffStats.diagnosticCoverage);
 const rows=available?staffStats.diagnosticCoverage.filter(x=>x.subject===k):[];
 const n=key=>rows.filter(x=>x.bucket===key).reduce((sum,x)=>sum+Number(x.total),0);
 const total=rows.reduce((sum,x)=>sum+Number(x.total),0);
 const detail=k==='biology'?'أحياء 1: '+n('1')+' من 1 · أحياء '+isolateLTR('2-1')+': '+n('2-1')+' من 1 · أحياء '+isolateLTR('2-2')+': '+n('2-2')+' من 2':k==='ecology'?'وحدات مختلفة: '+new Set(rows.map(x=>x.bucket)).size+' من 4':'الأول: '+n('1')+' من 1 · الثاني: '+n('2')+' من 1 · الثالث: '+n('3')+' من 2';
 return {available,total,rows,ready:available&&total===4,percent:available?Math.min(100,total*25):null,detail:available?detail:'بانتظار تحديث خطة التشخيص'};
}
let subjectPanelSequence=0;
function bankAvailability(bank){
 const p=adminPanel('المواد العلمية'),grid=sectionGrid('subject-browser-grid');
 const panel=el('section');panel.className='subject-browser-details';panel.hidden=true;
 panel.id='subject-browser-'+(++subjectPanelSequence);
 const g=generation;let selected=null,request=0,coverage=null,pending=null;
 const loadCoverage=()=>coverage?Promise.resolve(coverage):(pending||(pending=learning('bank_coverage').then(r=>{
   if(!Array.isArray(r.coverage))throw Error('تعذر قراءة إحصاءات البنك');
   coverage=summarizeBankCoverage(r.coverage).subjects;return coverage;
 }).finally(()=>pending=null)));
 const openRegistry=(subject,grade='')=>setStaffView('bank',{subject,grade,state:'approved'});
 function close(restore=false){request++;if(selected){selected.setAttribute('aria-expanded','false');if(restore)selected.focus({preventScroll:true});}selected=null;panel.hidden=true;}
 function show(card,k){
  if(selected===card){close(true);return;}close();selected=card;card.setAttribute('aria-expanded','true');
  const token=++request;const h=el('div');h.className='subject-browser-detail-head';
  h.append(el('h4',names[k]+' · المقررات'),btn('إغلاق',()=>close(true)));
  const body=el('div');body.className='subject-browser-course-list';
  const all=btn('عرض جميع أسئلة '+names[k],()=>openRegistry(k));all.className='subject-browser-all';
  body.append(adminEmpty('جارٍ جلب أعداد الأسئلة…'));panel.replaceChildren(h,body,all);panel.hidden=false;
  panel.scrollIntoView({block:'nearest',behavior:'instant'});
  function live(){return g===generation&&token===request&&panel.isConnected;}
  function render(){loadCoverage().then(subjects=>{
   if(!live())return;const rows=subjects.find(s=>s.key===k)?.rows||[];body.replaceChildren();
   for(const row of rows){
    const label=row.label,grade=k==='biology'||k==='ecology'?'course:'+label:Object.keys(bankGrades).find(x=>bankGrades[x]===label);
    const item=grade&&label!=='غير محدد'?btn('',()=>openRegistry(k,grade)):el('div');
    item.className='subject-browser-course';item.append(el('span',label.replace(/2-[12]/g,m=>isolateLTR(m))),el('strong',String(row.approved)));
    if(item.tagName==='BUTTON'){const arrow=el('span','‹');arrow.setAttribute('aria-hidden','true');item.append(arrow);item.setAttribute('aria-label',label+'، '+row.approved+' سؤال معتمد، عرض الأسئلة');}
    body.append(item);
   }
   if(!rows.length)body.append(adminEmpty('لا توجد مقررات متاحة.'));
   requestAnimationFrame(()=>{if(live())panel.scrollIntoView({block:'nearest',behavior:'instant'});});
  }).catch(()=>{if(live())body.replaceChildren(adminEmpty('تعذر جلب أعداد المقررات.'),btn('إعادة المحاولة',render));});}
  render();
 }
 for(const k of Object.keys(names)){
  const n=bank[k]||0,ready=gradeBucket(k).ready,card=btn('',()=>show(card,k));card.className='subject-browser-card subject-'+k;
  card.setAttribute('aria-expanded','false');card.setAttribute('aria-controls',panel.id);
  card.setAttribute('aria-label',names[k]+'، '+n+' سؤال معتمد، عرض المقررات');
  const head=el('span');head.className='subject-browser-head';
  const icon=el('span');icon.className='subject-browser-icon';icon.append(lineIcon(k));
  head.append(icon,el('strong',names[k]));const total=el('span');total.className='subject-browser-count';total.append(el('b',String(n)),el('span','سؤال معتمد'));
  const foot=el('span');foot.className='subject-browser-foot';foot.append(el('span',ready?'جاهز للتشخيص':'بانتظار التوزيع'));
  const chev=el('span','⌄');chev.className='subject-browser-chevron';chev.setAttribute('aria-hidden','true');foot.append(chev);
  card.append(head,total,foot);grid.append(card);
 }
 p.append(grid,panel);return p;
}
function coveragePanel(bank){
 const p=adminPanel('جاهزية الاختبار التشخيصي'),grid=sectionGrid('diagnostic-readiness-grid');
 const keyOrder=Object.keys(names),cards=[];let selected=null;
 const details=el('section');details.className='diagnostic-readiness-details';details.hidden=true;
 details.id='diagnostic-readiness-'+(++coveragePanelSequence);
 details.setAttribute('aria-live','polite');
 function close(restore=false){
  if(selected){selected.setAttribute('aria-expanded','false');if(restore)selected.focus({preventScroll:true});}
  selected=null;details.hidden=true;
 }
 function open(card,k,b,index){
  if(selected===card){close();return;}close();selected=card;card.setAttribute('aria-expanded','true');
  const head=el('div');head.className='diagnostic-readiness-detail-head';const title=el('h4','توزيع '+names[k]);const hide=btn('إغلاق',()=>close(true));hide.className='diagnostic-readiness-close';head.append(title,hide);
  const list=el('div');list.className='diagnostic-readiness-breakdown';
  function line(label,actual,required){
   const row=el('div');row.className='diagnostic-readiness-breakdown-row';
   const value=el('span',b.available?actual+' من '+required:'—');
   if(b.available)value.dataset.complete=String(actual>=required);
   row.append(el('span',label),value);list.append(row);
  }
  const count=bucket=>b.rows.filter(r=>r.bucket===bucket).reduce((n,r)=>n+Number(r.total),0);
  if(k==='biology'){
   line('أحياء 1',count('1'),1);line('أحياء '+isolateLTR('2-1'),count('2-1'),1);line('أحياء '+isolateLTR('2-2'),count('2-2'),2);
  }else if(k==='ecology'){
   line('وحدات مختلفة',new Set(b.rows.map(r=>r.bucket)).size,4);
  }else{
   line('الأول الثانوي',count('1'),1);line('الثاني الثانوي',count('2'),1);line('الثالث الثانوي',count('3'),2);
  }
  details.replaceChildren(head,list);
  if(!b.available)details.append(el('p','بانتظار التحقق من الخطة.'));
  const end=index<4?cards[index%2===0?index+1:index]:card;
  end.after(details);details.hidden=false;
  requestAnimationFrame(()=>{if(selected===card){const nav=document.querySelector('.staff-nav'),limit=window.innerHeight-(nav?.getBoundingClientRect().height||0);if(details.getBoundingClientRect().bottom>limit)details.scrollIntoView({block:'nearest',behavior:'instant'});}});
 }
 for(const [index,k] of keyOrder.entries()){
  const b=gradeBucket(k),card=btn('',()=>open(card,k,b,index));
  card.className='diagnostic-readiness-card subject-'+k;
  card.setAttribute('aria-expanded','false');card.setAttribute('aria-controls',details.id);
  card.setAttribute('aria-label',names[k]+'، '+(b.available?b.total+' من 4 أسئلة جاهزة':'بانتظار التحقق')+'، عرض التفاصيل');
  const heading=el('div');heading.className='diagnostic-readiness-head';
  const subject=el('span');subject.className='diagnostic-readiness-subject';const icon=el('span');icon.className='diagnostic-readiness-icon';icon.append(lineIcon(k));subject.append(icon,el('strong',names[k]));
  const ratio=el('b',ratioLabel(b.percent));ratio.className='diagnostic-readiness-percent';ratio.dir='ltr';heading.append(subject,ratio);
  const bar=el('progress');bar.className='diagnostic-readiness-progress';bar.max=100;
  if(b.percent!==null)bar.value=b.percent;else{bar.value=0;bar.setAttribute('aria-label','لم تُقَس الجاهزية');}
  if(b.percent!==null)bar.setAttribute('aria-label','جاهزية '+names[k]+' '+b.percent+'%');
  const foot=el('span');foot.className='diagnostic-readiness-foot';
  foot.append(el('span',!b.available?'بانتظار التحقق':b.ready?'4 أسئلة جاهزة':b.total+' من 4 أسئلة جاهزة'));
  const chevron=el('span','⌄');chevron.className='diagnostic-readiness-chevron';chevron.setAttribute('aria-hidden','true');foot.append(chevron);
  card.append(heading,bar,foot);cards.push(card);grid.append(card);
 }
 grid.append(details);p.append(grid);return p;
}
let coveragePanelSequence=0;
function staffBankList(target){bankListV3(target);}
function bankDraftForm(target){bankForm(target);}
// Phase 54: approved assessment-management preview; no exam policy changes.
const examDesignIcons={timer:'M10 2h4M12 14l3-3M20.3 7.7l1.2-1.2M12 6a8 8 0 1 0 0 16 8 8 0 1 0 0-16',lock:'M6 11H18V21H6zM9 11V7a3 3 0 0 1 6 0v4M12 15v2',arrow:'M19 12H5m7-7-7 7 7 7',diagonal:'M17 17 7 7m0 10V7h10',hourglass:'M6 3h12M6 21h12M7 3v4l5 5-5 5v4M17 3v4l-5 5 5 5v4'};
function examDesignIcon(key){
 if(!examDesignIcons[key])return lineIcon(key);
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
 for(const [name,value] of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.65','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(name,value);
 path.setAttribute('d',examDesignIcons[key]);svg.append(path);return svg;
}
function diagnosticPreview(target,backToSettings){
 const g=generation;let request=0,items=[],index=0,showAnswer=false,loading=false;
 const active=()=>g===generation&&staffView==='tests'&&target.isConnected;
 const head=el('div');head.className='diagnostic-preview-toolbar';
 const back=btn('مواصفات الاختبار',()=>{request++;backToSettings();});back.className='diagnostic-preview-back';
 const regenerate=btn('توليد نموذج آخر',()=>load());regenerate.className='diagnostic-preview-generate';regenerate.disabled=true;
 head.append(back,regenerate);
 const status=el('p');status.className='diagnostic-preview-status';status.setAttribute('role','status');
 const body=el('div');body.className='diagnostic-preview-body';
 target.replaceChildren(head,status,body);
 function render(){
  if(!active()||!items.length)return;
  const q=items[index];const header=el('div');header.className='diagnostic-preview-question-head';
  const label=el('strong','السؤال '+(index+1)+' من '+items.length);
  const subject=el('span',names[q.subject]||q.subject);subject.className='diagnostic-preview-subject subject-'+q.subject;header.append(label,subject);
  const go=el('div');go.className='diagnostic-preview-picker';
  const selection=el('select');selection.setAttribute('aria-label','الانتقال إلى سؤال');
  for(const [i,item] of items.entries()){const option=el('option',(i+1)+' — '+(names[item.subject]||item.subject));option.value=String(i);selection.append(option);}
  selection.value=String(index);selection.addEventListener('change',()=>{index=Number(selection.value);render();});
  const previous=btn('السابق',()=>{index--;render();},index===0),next=btn('التالي',()=>{index++;render();},index===items.length-1);
  go.append(previous,selection,next);
  const reveal=btn(showAnswer?'إخفاء الإجابة':'عرض الإجابة',()=>{showAnswer=!showAnswer;render();});
  reveal.className='diagnostic-preview-answer';reveal.setAttribute('aria-pressed',String(showAnswer));
  const card=questionCard(q,null,showAnswer);
  body.replaceChildren(header,go,card,reveal);
 }
 async function load(){
  if(loading||!active())return;loading=true;const token=++request;regenerate.disabled=true;status.textContent='جارٍ توليد النموذج…';body.replaceChildren();
  try{
   const data=await learning('diagnostic_preview');if(!active()||token!==request)return;
   if(!Array.isArray(data.items)||data.items.length!==20||data.items.some((q,i)=>q.position!==i+1||!Array.isArray(q.options)||q.options.length!==4||!Object.hasOwn(names,q.subject)))throw Error('تعذر قراءة نموذج التشخيص.');
   items=data.items;index=0;showAnswer=false;status.textContent='معاينة إدارية · لا تُسجل محاولة';render();
  }catch(e){if(active()&&token===request){status.textContent=e.message;items=[];body.append(btn('إعادة المحاولة',()=>load()));}}
  finally{loading=false;if(active()&&token===request)regenerate.disabled=false;}
 }
 load();
}
function diagnosticSpecificationGrid(){
 const wrap=el('div');wrap.className='diagnostic-spec-grid';
 const distribution=el('section');distribution.className='diagnostic-spec-panel';
 distribution.append(el('h4','توزيع الأسئلة'));
 const table=el('table');table.className='diagnostic-spec-table';
 const thead=el('thead'),header=el('tr');
 const subjectHead=el('th','المادة');subjectHead.scope='col';
 const courseHead=el('th','الصف / المقرر');courseHead.colSpan=3;courseHead.scope='colgroup';
 header.append(subjectHead,courseHead);thead.append(header);
 const tbody=el('tbody');
 for(const k of Object.keys(names)){
  const row=el('tr');row.className='subject-'+k;
  const th=el('th',names[k]);th.scope='row';row.append(th);
  const values=k==='biology'?[['أحياء 1',1],['أحياء '+isolateLTR('2-1'),1],['أحياء '+isolateLTR('2-2'),2]]:k==='ecology'?[['وحدات مختلفة',4]]:[['الأول',1],['الثاني',1],['الثالث',2]];
  for(const [label,n] of values){const td=el('td');if(k==='ecology')td.colSpan=3;const cell=el('div');cell.className='diagnostic-spec-number';cell.append(el('strong',String(n)),el('span',label));td.append(cell);row.append(td);}
  tbody.append(row);
 }
 table.append(thead,tbody);distribution.append(table);
 const difficulty=el('section');difficulty.className='diagnostic-spec-panel';
 difficulty.append(el('h4','مستويات الصعوبة لكل مادة'));
 const levels=el('table');levels.className='diagnostic-level-table';
 const lh=el('thead'),lr=el('tr');
 for(const label of ['المواد','سهل','متوسط','صعب']){const th=el('th',label);th.scope='col';lr.append(th);}
 lh.append(lr);levels.append(lh);const lb=el('tbody');
 for(const [labels,counts,temporary] of [[['الرياضيات','الفيزياء','الكيمياء'],[1,2,1],false],[['الأحياء','علم البيئة'],[1,3,0],true]]){
  const row=el('tr'),th=el('th');th.scope='row';th.append(el('span',labels.join('، ')));if(temporary){const mark=el('small','مؤقتًا');mark.className='diagnostic-level-temporary';th.append(mark);}row.append(th);
  counts.forEach((n,i)=>{const td=el('td');const cell=el('strong',String(n));cell.className='diagnostic-level-count level-'+['easy','medium','hard'][i];td.append(cell);row.append(td);});lb.append(row);
 }
 levels.append(lb);difficulty.append(levels);
 const meta=el('div');meta.className='diagnostic-spec-meta';
 for(const [label,value,icon] of [['زمن الاختبار','دون مؤقت','timer'],['النماذج','متنوعة بالتوزيع نفسه','clipboard']]){const card=el('div');const heading=el('span');heading.append(examDesignIcon(icon),el('span',label));card.append(heading,el('strong',value));meta.append(card);}
 wrap.append(distribution,difficulty,meta);return wrap;
}
function renderExamManagement(box){
 const plan=staffStats?.diagnosticPlan===20,ready=plan&&staffStats.diagnosticReady===true;
 const bank=Object.fromEntries((staffStats?.bank||[]).map(x=>[x.subject,Number(x.available??x.approved??0)]));
 const practiceReady=Object.keys(names).some(k=>(bank[k]||0)>=10);
 const configs=[
 {id:'diagnostic',title:'الاختبار التشخيصي',desc:'20 سؤالًا · 4 لكل مادة',icon:'clipboard',state:ready?'جاهز':plan?'بانتظار التوزيع':'غير متاح',active:ready,
  rows:[['عدد الأسئلة','20 سؤالًا'],['الرياضيات والفيزياء والكيمياء','الأول: 1، الثاني: 1، الثالث: 2'],['الأحياء','أحياء 1: سؤال، أحياء '+isolateLTR('2-1')+': سؤال، أحياء '+isolateLTR('2-2')+': سؤالان'],['علم البيئة','4 أسئلة من 4 وحدات مختلفة'],['الصعوبة: الرياضيات والفيزياء والكيمياء','سهل، متوسطان، صعب'],['الصعوبة: الأحياء وعلم البيئة','سهل و3 متوسطة مؤقتًا'],['المدة','دون مؤقت حاليًا']],
  note:'نماذج مختلفة بالتوزيع نفسه، ومحاولة تشخيص واحدة لكل طالب.'},
 {id:'practice',title:'التدريب',detailTitle:'التدريب الموجه',desc:'10 أسئلة · بعد التشخيص',icon:'book',state:practiceReady?'متاح بعد التشخيص':'بانتظار الأسئلة',active:practiceReady,
  rows:[['عدد الأسئلة','10 لكل تدريب'],['المسار','حسب المادة وأولويات الطالب'],['التغذية الراجعة','الحل والتلميح والقاعدة الذهنية']],note:'تُحدّث توصيات المرشد من نتائج التدريبات المكتملة.'},
 {id:'mock',title:'المحاكاة',detailTitle:'الاختبار المحاكي',desc:'بانتظار اعتماد الخطة',icon:'timer',state:'مؤجل',active:false,
  rows:[['الحالة','لم يُعتمد نموذج المحاكاة بعد']],note:'المحاكاة غير مفعّلة للطلاب حاليًا.'}
 ];
 const root=el('section');root.className='jr54-exams';root.setAttribute('aria-label','إدارة الاختبارات');
 const overview=el('section');overview.className='jr54-overview';
 const heading=el('div');heading.className='jr54-heading';heading.append(el('h2','إدارة الاختبارات'),backAdmin());
 const status=el('div');status.className='jr54-status';status.dataset.ready=String(ready);
 const dot=el('span');dot.className='jr54-status-dot';dot.setAttribute('aria-hidden','true');
 status.append(dot,el('span',ready?'التشخيص جاهز للطلاب':plan?'التشخيص معتمد؛ بانتظار اكتمال التوزيع':'بانتظار التحقق من خطة التشخيص'),examDesignIcon(ready?'clipboard':'hourglass'));
 const grid=sectionGrid('jr54-grid');overview.append(heading,status,grid);
 const details=el('section');details.className='jr54-details';details.hidden=true;
 let selected=null;
 function overviewBack(){details.hidden=true;overview.hidden=false;selected?.focus({preventScroll:true});window.scrollTo({top:0,behavior:'instant'});}
 function showDetails(config,origin){
   selected=origin;const toolbar=el('div');toolbar.className='jr54-detail-toolbar';
   const back=rosterIconButton('إدارة الاختبارات','back',overviewBack,'jr54-back');back.setAttribute('aria-label','العودة إلى إدارة الاختبارات');
   const state=el('span');state.className='jr54-plan-badge';state.dataset.ready=String(config.active);state.append(examDesignIcon(config.active?'clipboard':'hourglass'),el('span',config.state));toolbar.append(back,state);
   const header=el('div');header.className='jr54-detail-heading';header.dataset.exam=config.id;
   const icon=el('span');icon.className='jr54-detail-icon';icon.append(examDesignIcon(config.icon));header.append(icon,el('h2',config.detailTitle||config.title));
   const settings=el('div');settings.className='jr54-settings';
   for(const [label,value] of config.rows){const row=el('div');row.className='jr54-setting';row.append(el('span',label),el('b',value));settings.append(row);}
   const note=el('p');note.className='jr54-detail-note';note.append(examDesignIcon(config.active?'clipboard':'lock'),el('span',config.note));
   if(config.id==='diagnostic'){
    const summary=el('div');summary.className='diagnostic-preview-summary';
    for(const [label,value] of [['سؤالًا','20'],['مواد','5'],['محاولة','1']]){const cell=el('div');cell.append(el('strong',value),el('span',label));summary.append(cell);}
    const preview=btn('معاينة نموذج الاختبار',()=>diagnosticPreview(content,()=>showDetails(config,origin)),!ready);preview.className='diagnostic-preview-open';
    const specs=el('details');specs.className='diagnostic-preview-specs';
    const title=el('summary','مواصفات الاختبار');specs.append(title,diagnosticSpecificationGrid());
    const content=el('div');content.className='diagnostic-preview-content';content.append(summary,preview,specs);
    details.replaceChildren(toolbar,header,content);
   }else details.replaceChildren(toolbar,header,settings,note);
   overview.hidden=true;details.hidden=false;back.focus({preventScroll:true});window.scrollTo({top:0,behavior:'instant'});
 }
 for(const config of configs){
   const button=btn('',()=>showDetails(config,button));button.className='jr54-tile';button.dataset.exam=config.id;
   const icon=el('span');icon.className='jr54-icon';icon.append(examDesignIcon(config.icon));
   const arrow=el('span');arrow.className='jr54-arrow';arrow.append(examDesignIcon(config.id==='diagnostic'?'arrow':'diagonal'));
   const copy=el('span');copy.className='jr54-copy';copy.append(el('strong',config.title),el('small',config.desc));
   button.setAttribute('aria-label',config.title);button.append(icon,copy,arrow);grid.append(button);
 }
 root.append(overview,details);box.replaceChildren(root);
}
// Phase 56 — student guidance based only on completed answers; no exam configuration changes.
const jr56Subjects=Object.keys(names);
function jr56Node(tag,cls,text){const node=el(tag,text);if(cls)node.className=cls;return node;}
function jr56Icon(key){const i=jr56Node('span','jr56-icon');i.append(lineIcon(key));return i;}
function jr56Action(label,icon,action,disabled=false,detail=''){const node=btn('',action,disabled);node.className='jr56-action';const copy=jr56Node('span','jr56-action-copy');copy.append(el('strong',label));if(detail)copy.append(el('small',detail));node.append(jr56Icon(icon),copy);return node;}
function jr56Empty(title,detail,icon='compass'){const card=jr56Node('div','jr56-empty');card.append(jr56Icon(icon),el('h3',title),el('p',detail));return card;}
function jr56Measurements(rows){return (Array.isArray(rows)?rows:[]).filter(x=>jr56Subjects.includes(x.subject)&&Number.isFinite(Number(x.total))&&Number(x.total)>0&&Number.isFinite(Number(x.correct))&&Number(x.correct)>=0&&Number(x.correct)<=Number(x.total));}
function jr56Score(x,label){const a=jr56Node('article','jr56-score subject-'+x.subject),head=jr56Node('div','jr56-score-head');head.append(el('strong',label),el('b',Math.round(100*Number(x.correct)/Number(x.total))+'%'));const bar=el('progress');bar.max=Number(x.total);bar.value=Number(x.correct);bar.setAttribute('aria-label',label);a.append(head,bar,el('small',x.correct+' صحيحة من '+x.total));return a;}
function jr56RenderSkills(rows,hasMeasured){const target=$('skills-content');target.className='jr56-content';const values=jr56Measurements(rows);target.replaceChildren();if(!values.length){target.append(jr56Empty(hasMeasured?'لا تتوفر نتائج تفصيلية للمهارات':'المهارات لم تُقَس بعد',hasMeasured?'ستظهر المهارات عند توفر بيانات القياس.':'تظهر نتائج كل مهارة بعد إكمال التشخيص.','chart'));return;}
 const filter=jr56Node('div','jr56-filter'),l=el('label','المادة'),select=el('select');select.id='jr56-skill-select';l.htmlFor=select.id;const all=el('option','جميع المواد');all.value='';select.append(all);for(const key of jr56Subjects){const o=el('option',names[key]);o.value=key;select.append(o);}filter.append(l,select);const content=jr56Node('div','jr56-skill-groups');const render=()=>{content.replaceChildren();for(const key of jr56Subjects){if(select.value&&select.value!==key)continue;const a=jr56Node('section','jr56-skill-group');const h=jr56Node('div','jr56-group-heading');h.append(jr56Icon(key),el('h3',names[key]));a.append(h);const list=values.filter(x=>x.subject===key).sort((x,y)=>Number(x.correct)/Number(x.total)-Number(y.correct)/Number(y.total));if(!list.length)a.append(el('p','لم تُقَس بعد'));else for(const x of list)a.append(jr56Score(x,x.subskill||x.skill||'مهارة'));content.append(a);}};select.addEventListener('change',render);target.append(filter,content);render();
}
function jr56JourneyState(s){const open=!!s.openAttempt,done=!!s.diagnosticCompleted;const state=$('diagnostic-state');state.textContent=done?'مكتمل':open?'محاولة قائمة':s.diagnosticPlan===20&&s.diagnosticReady?'متاح الآن':'بانتظار اكتمال التوزيع';
 // Diagnostic is enabled only when the new backend plan is verified. Mock remains deferred.
 const ready=s.diagnosticPlan===20&&s.diagnosticReady;
 $('start-diagnostic').disabled=!open&&(done||!ready);$('start-diagnostic').textContent=open?'استئناف المحاولة':done?'اكتمل التشخيص':ready?'ابدأ التشخيص':'غير متاح حاليًا';$('start-mock').disabled=true;
 const stages=$('journey').querySelectorAll('.stage');stages[0].classList.toggle('active',!done);stages[0].classList.toggle('complete',done);stages[1].classList.toggle('active',done);stages[2].classList.toggle('active',done);stages[1].querySelector('.state').textContent=done?'متاح':'بعد التشخيص';stages[2].querySelector('.state').textContent=done?'متاح حسب المادة':'بعد التشخيص';stages[3].querySelector('.state').textContent='بانتظار اعتماد الخطة';$('journey-guide').disabled=!done||open;$('journey-practice').disabled=!done||open;
}
function jr56RenderGuide(s,av,r=null,source='diagnostic'){const target=$('guide-content');target.className='jr56-content';target.replaceChildren();
 if(s.openAttempt){const card=jr56Empty('أكمل محاولتك الحالية','تُحدّث توصياتك بعد تسليم المحاولة.');card.append(jr56Action('استئناف المحاولة','clipboard',()=>resume(s.openAttempt).catch(alertLearning)));target.append(card);return;}
 if(!s.diagnosticCompleted){target.append(jr56Empty('ستبدأ خطتك بعد التشخيص','ابدأ التشخيص عند إتاحته. لن تُعطى توصية قبل قياس مستواك.'));return;}
 if(!r){target.append(jr56Empty('جارٍ إعداد خطتك','نعرض توصيتك وفق نتائجك المكتملة.'));return;}
 const measured=jr56Measurements(r.subjects);const lowest=measured.slice().sort((a,b)=>Number(a.correct)/Number(a.total)-Number(b.correct)/Number(b.total));const weak=lowest.filter(x=>Number(x.correct)<Number(x.total));const choice=weak.find(x=>x.subject===r.recommendedSubject&&Number(x.correct)/Number(x.total)===Number(weak[0].correct)/Number(weak[0].total))||weak[0];
 const hero=jr56Node('article','jr56-guide-hero'),lead=jr56Node('div','jr56-guide-lead');lead.append(jr56Icon('compass'),el('span',source==='latest'?'حسب أحدث الإجابات المكتملة':'حسب نتيجة التشخيص'));hero.append(lead);
 if(choice){const skills=jr56Measurements(r.skills).filter(x=>x.subject===choice.subject&&Number(x.correct)<Number(x.total)).sort((x,y)=>Number(x.correct)/Number(x.total)-Number(y.correct)/Number(y.total));const focus=skills.find(x=>(x.subskill||x.skill)===r.recommendedSkill&&Number(x.correct)/Number(x.total)===Number(skills[0].correct)/Number(skills[0].total))||skills[0];hero.append(el('h3','ابدأ بـ '+names[choice.subject]),el('p',choice.correct+' إجابات صحيحة من '+choice.total+' — أدنى دقة بين المواد المقاسة.'));if(focus)hero.append(jr56Node('div','jr56-focus','مهارة تحتاج إلى دعم: '+(focus.subskill||focus.skill||'غير محددة')));hero.append(jr56Action('ابدأ التدريب الموصى به','book',()=>start('practice',choice.subject),(av[choice.subject]||0)<10,(av[choice.subject]||0)<10?'بانتظار توفر أسئلة التدريب':'تدريب على المادة ذات الأولوية'));}
 else{hero.append(el('h3',measured.length?'أحسنت في الأسئلة المقاسة':'لا توجد نتائج كافية'),el('p',measured.length?'أجبت بصورة صحيحة عن جميع الأسئلة المقاسة. واصل التدريب لتوسيع القياس، فهذا لا يعني إتقان المنهج كله.':'تتوفر الأولوية عند وجود إجابات مكتملة قابلة للتحليل.'));if(measured.length)hero.append(jr56Action('اختر تدريبًا','book',()=>setPanel('practice')));}
 target.append(hero);
 if(measured.length){const panel=jr56Node('section','jr56-panel');panel.append(el('h3','أداء المواد المقاسة'));const grid=jr56Node('div','jr56-score-grid');for(const k of jr56Subjects){const x=measured.find(i=>i.subject===k);if(x)grid.append(jr56Score(x,names[k]));else{const a=jr56Node('article','jr56-score unmeasured');a.append(el('strong',names[k]),el('small','لم تُقَس بعد'));grid.append(a);}}panel.append(grid);target.append(panel);}
 const actions=jr56Node('div','jr56-actions');actions.append(jr56Action('دفتر أخطائي','clipboard',()=>setPanel('mistakes'),false,r.mistakes==null?'مراجعة الإجابات':r.mistakes+' سؤال يحتاج مراجعة'),jr56Action('قواعدي الذهنية','book',()=>setPanel('rules'),false,r.rules==null?'مراجعة القواعد':r.rules+' قاعدة متاحة'));target.append(actions);
}
async function jr56LoadMentor(g,s,av,diagnostic){try{const r=await learning('study_summary');if(g!==generation)return;jr56RenderGuide(s,av,r,'latest');jr56RenderSkills(r.skills,true);}catch(e){if(g!==generation)return;if(e.code==='unauthorized'){alertLearning(e);return;}jr56RenderGuide(s,av,diagnostic,'diagnostic');$('guide-content').append(jr56Node('p','jr56-note','تعذر تحديث التوصية من أحدث التدريبات. المعروض مبني على التشخيص فقط.'));}}
function jr56AdminMentor(box,r){const p=adminPanel('المتابعة التعليمية');const measured=Number(r.diagnosed||0),registered=Number(r.students||0);const header=jr56Node('div','jr56-admin-summary');header.append(jr56Icon('compass'),el('strong',measured?'تتوفر نتائج تشخيصية للمتابعة':'بانتظار نتائج التشخيص'));p.append(header,scoreLine('أكملوا التشخيص',pct(measured,registered),registered?measured+' من '+registered+' طالب نشط':'لا يوجد طلاب نشطون'));if(!measured)p.append(jr56Node('p','jr56-note','لا تظهر توصيات فردية قبل وجود نتائج فعلية.'));
 const cards=jr56Node('div','jr56-actions');cards.append(jr56Action('متابعة طالب','users',()=>{followStudent.hidden=!followStudent.hidden;if(!followStudent.hidden){if(!followStudent.dataset.loaded){followStudent.dataset.loaded='1';individualPicker(followStudent,'mentor');}followStudent.scrollIntoView({behavior:'smooth',block:'start'});}},false,'التقرير الفردي وأولوية الدعم'),jr56Action('مؤشرات الأداء','chart',()=>setStaffView('performance'),false,'المشاركة والدقة'));
 const followStudent=adminPanel();followStudent.hidden=true;box.append(p,cards,followStudent);
}

function renderAdminSection(box,r,bank,view,bankSelection=null){const item=adminCards.find(c=>c[0]===view);if(!item)return;if(view==='tests'){renderExamManagement(box);return;}const sum=Object.values(bank).reduce((a,b)=>a+b,0),ready=r.diagnosticPlan===20&&!!r.diagnosticReady;const refresh=rosterIconButton('تحديث','trend',()=>refreshStaff(view,refresh),'secondary-action');box.replaceChildren(pageToolbar(refresh,...(view==='reports'||view==='performance'?[printReport(box)]:[])),adminHero(item[1],item[2],item[3]));
 if(view==='reports'){const tabs=adminTabs(box,[['school','تحليل المدرسة','building'],['individual','تحليل الطالب','users'],['classes','تحليل الصفوف','clipboard'],['subjects','تحليل المواد','chart']]);const school=tabs.panels.school;school.append(el('h3','ملخص المدرسة'),reportOverview(r));if(!r.diagnosed)school.append(emptyState('لا توجد نتائج تشخيصية بعد','تظهر النتائج الفعلية بعد إكمال الاختبار التشخيصي.','chart'));tabs.panels.subjects.append(subjectScores(r));tabs.onOpen('individual',()=>individualPicker(tabs.panels.individual,view));tabs.onOpen('classes',()=>classListPanel(tabs.panels.classes,view));return;}
 if(view==='performance'){const tabs=adminTabs(box,[['participation','المشاركة والإنجاز','users'],['accuracy','دقة المواد','chart'],['improvement','التحسن والمتابعة','trend']]);const p=tabs.panels.participation;p.append(el('h3','الإنجاز التشخيصي'),r.students?scoreLine('أكملوا التشخيص',pct(r.diagnosed,r.students),r.diagnosed+' من '+r.students+' طالب نشط'):emptyState('بانتظار تسجيل الطلاب','تبدأ المؤشرات بعد إكمال الاختبار التشخيصي.','chart'),adminMetrics([['بانتظار التشخيص',Math.max(0,r.students-r.diagnosed),'users','gold'],['الفصول المتاحة',r.classes,'building','navy']]),adminActions(btn('التقارير الفردية',()=>setStaffView('reports')),btn('إدارة الطلاب',()=>setStaffView('students'))));tabs.panels.accuracy.append(subjectScores(r));const improvement=tabs.panels.improvement;improvement.append(el('h3','مؤشر التحسن التعليمي'),emptyState('لا توجد بيانات مقارنة','لم تتوافر قياسات قبلية وبعدية مجمعة حتى الآن.','trend'),el('h3','أولويات المتابعة'),adminActions(btn('التقارير الفردية',()=>setStaffView('reports')),btn('إدارة الطلاب',()=>setStaffView('students'))));return;}
 if(view==='bank'){box.append(adminMetrics([['الأسئلة المعتمدة',sum,'book','gold'],['المواد',5,'building','navy'],['مواد جاهزة للتشخيص',Object.keys(names).filter(k=>gradeBucket(k).ready).length,'clipboard','teal']]));const tabs=adminTabs(box,[['subjects','المواد العلمية','book'],['list','سجل الأسئلة','clipboard'],['add','إضافة سؤال','edit'],['coverage','التغطية والفجوات','chart']]);tabs.onOpen('list',()=>bankListV3(tabs.panels.list,bankSelection||{}));if(bankSelection)tabs.select('list');tabs.onOpen('add',()=>bankDraftForm(tabs.panels.add));tabs.panels.subjects.append(bankAvailability(bank));if(!sum)tabs.panels.subjects.append(emptyState('بنك الأسئلة فارغ','بانتظار ملفات الأسئلة المعتمدة.','book'));tabs.onOpen('coverage',()=>bankCoverageV3(tabs.panels.coverage),true);return;}
 if(view==='information'){box.append(adminMetrics([['الفصول المسجلة',r.classes,'building','navy'],['الطلاب النشطون',r.students,'users','teal'],['الأسئلة المعتمدة',sum,'book','gold']]));const tabs=adminTabs(box,[['school','الصفوف والفصول','building'],['coverage','التغطية والفجوات','chart'],['subjects','المواد والمراحل','book']]);tabs.onOpen('school',()=>classListPanel(tabs.panels.school,view));tabs.panels.coverage.append(coveragePanel(bank));tabs.panels.subjects.append(bankAvailability(bank));box.append(btn('إدارة الطلاب والفصول',()=>setStaffView('students')));return;}
 if(view==='mentor'){jr56AdminMentor(box,r);return;}
}
function setStaffView(v,bankSelection=null){if(staffView==='students'&&!pendingCodeGuard())return;if(staffView==='students'&&v!=='students'){$('staff-directory').querySelector('.issued-code')?.remove();rosterTab='registry';}if(v==='accounts'&&staffActor?.role!=='admin')return;if(v==='accounts'&&staffView!=='accounts')teacherTab='registered';staffView=v;document.querySelectorAll('[data-staff-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.staffView===v)));$('staff-content').hidden=v==='students'||v==='accounts';$('account-management').hidden=v!=='accounts';$('staff-directory').hidden=v!=='students';$('staff-detail').hidden=true;document.querySelector('.hero').classList.toggle('staff-hero',staffActor?.role!=='student');document.querySelector('.hero').classList.toggle('staff-subpage',staffActor?.role!=='student'&&v!=='summary');if(v==='accounts'&&staffActor?.role==='admin'){$('account-management').replaceChildren(pageToolbar(),emptyState('جارٍ تحميل المعلمين','','teacher'));renderAccounts(staffActor,generation).catch(e=>{if(staffView==='accounts')$('account-management').replaceChildren(backAdmin(),adminTitle('إدارة المعلمين'),adminEmpty(e.message),btn('إعادة المحاولة',()=>setStaffView('accounts')));});}else if(v==='students'&&staffActor){$('staff-directory').replaceChildren(pageToolbar(),emptyState('جارٍ تحميل الطلاب','','users'));renderDirectory(staffActor,generation).catch(e=>{if(staffView==='students')$('staff-directory').replaceChildren(backAdmin(),adminTitle('إدارة الطلاب'),adminEmpty(e.message),btn('إعادة المحاولة',()=>setStaffView('students')));});}else {renderStaffSummary(bankSelection);if(v==='summary'&&staffActor&&staffActor.role!=='student'&&staffStats){const g=generation;learning('staff_report').then(r=>{if(g===generation&&staffView==='summary'){staffStats=r;renderStaffSummary();}}).catch(e=>staffError(e,g));}}if(staffActor?.role!=='student')window.scrollTo({top:0,behavior:'instant'});}
document.querySelectorAll('[data-staff-view]').forEach(b=>b.addEventListener('click',()=>setStaffView(b.dataset.staffView)));
let resetToken=new URLSearchParams(location.search).get('token');
if(resetToken){history.replaceState(null,'',location.pathname);$('login').hidden=true;$('reset-panel').hidden=false;}
$('request-reset').addEventListener('click',async()=>{const email=$('email').value.trim();if(!$('email').checkValidity()||!email){$('email').reportValidity();return;}$('request-reset').disabled=true;try{const r=await api({action:'request_reset',email});$('status').textContent=r.status===200?'إذا كان حسابك معتمدًا، سيصلك رابط التعيين في بريدك. تحقق من البريد غير الهام أيضًا.':'تعذر الطلب، حاول لاحقًا.';}catch{$('status').textContent='تعذر الاتصال.';}finally{$('request-reset').disabled=false;}});
$('reset-form').addEventListener('submit',async e=>{e.preventDefault();if(!resetToken)return;$('reset-submit').disabled=true;try{const r=await api({action:'reset_password',token:resetToken,password:$('new-password').value});if(r.status===200){resetToken=null;$('reset-panel').hidden=true;$('login').hidden=false;changeLogin('staff');$('status').textContent='تم تعيين كلمة المرور. سجّل الدخول الآن.';}else $('reset-status').textContent='الرابط غير صالح أو انتهت صلاحيته. اطلب رابطًا جديدًا.';}catch{$('reset-status').textContent='تعذر الاتصال.';}finally{$('new-password').value='';$('reset-submit').disabled=false;}});

function approvalForm(refresh,g){const f=el('form');f.className='staff-form';const lk=el('label','نوع الحساب'),kind=el('select');for(const [val,label] of [['teacher','معلم'],['principal','مدير المدرسة'],['counselor','الموجه الطلابي'],['vice','وكيل المدرسة'],['other','مسمى آخر']]){const o=el('option',label);o.value=val;kind.append(o);}lk.append(kind);const [ln,n]=field('الاسم');n.required=true;n.maxLength=120;const [le,e]=field('البريد الإلكتروني','email');e.required=true;e.dir='ltr';const [lj,j]=field('المسمى الوظيفي (اختياري)');j.maxLength=100;j.placeholder='مثال: معلم الرياضيات أو الموجه الطلابي';const note=el('p','صلاحيات تشغيلية لجميع فصول المدرسة؛ إدارة حسابات الكادر والأمان لمدير المنصة فقط.');note.className='form-note';kind.addEventListener('change',()=>{const defaults={teacher:'',principal:'مدير المدرسة',counselor:'الموجه الطلابي',vice:'وكيل المدرسة',other:''};j.value=defaults[kind.value]||'';});const b=el('button','إنشاء الحساب');b.type='submit';const msg=el('p');msg.setAttribute('role','status');f.append(lk,ln,le,lj,note,b,msg);f.addEventListener('submit',async ev=>{ev.preventDefault();b.disabled=true;msg.textContent='جارٍ إنشاء الحساب…';try{const data=await learning('staff_provision',{name:n.value.trim(),email:e.value.trim(),schoolWide:true,...(j.value.trim()?{jobTitle:j.value.trim()}: {})});if(g===generation){const feedback=data.activationRequested?'تم إنشاء الحساب وطلب إرسال رابط تعيين كلمة المرور.':'تم إنشاء الحساب. يستطيع صاحبه طلب تعيين كلمة المرور من صفحة الدخول.';teacherTab='registered';await refresh();if(g===generation){const notice=el('p',feedback);notice.className='form-note';notice.setAttribute('role','status');const panel=$('account-management').querySelector('.admin-page-panel:not([hidden])');(panel||$('account-management')).prepend(notice);}}}catch(err){if(g===generation)msg.textContent=err.message;}finally{b.disabled=false;}});return f;}
let teacherTab='registered';
async function renderAccounts(actor,g,tab=teacherTab){const r=await learning('account_staff_list');if(g!==generation||staffView!=='accounts')return;const box=$('account-management');box.classList.add('admin-workspace');const teachers=r.staff.filter(u=>u.role==='teacher');const refresh=()=>renderAccounts(actor,g,teacherTab);box.replaceChildren(pageToolbar(),adminHero('إدارة المعلمين','حسابات الكادر التعليمي والصلاحيات','teacher'),adminMetrics([['المعلمون المسجلون',teachers.length,'teacher','navy'],['المعلمون النشطون',teachers.filter(u=>u.status==='active').length,'users','teal']]));
const tabs=adminTabs(box,[['approve','إضافة معلم','teacher'],['registered','المعلمون المسجلون','users']],tab);for(const k of ['approve','registered']){const button=box.querySelector('.admin-page-tabs button:nth-child('+(['approve','registered'].indexOf(k)+1)+')');if(button)button.addEventListener('click',()=>teacherTab=k);}teacherTab=tab;
const approve=tabs.panels.approve;approve.append(el('h3','إضافة معلم'),approvalForm(refresh,g),el('h3','صلاحيات المعلم الحالية'));const permissions=sectionGrid('teacher-permissions-v2');for(const [label,icon] of [['إدارة طلاب جميع الفصول','users'],['النتائج والتقارير','chart'],['مؤشرات الأداء','trend'],['بنك الأسئلة','book'],['إدارة الاختبارات','clipboard']]){const a=el('article');a.append(lineIcon(icon),el('strong',label));permissions.append(a);}approve.append(permissions);
const registered=tabs.panels.registered;registered.append(el('h3','المعلمون المسجلون'));const [sl,search]=field('البحث باسم المعلم','search');search.placeholder='ابحث عن معلم';registered.append(sl);const grid=sectionGrid('admin-person-list');registered.append(grid);
function card(u){const a=el('article');a.className='admin-person-choice';a.append(personHeader(u.name,u.status,u.jobTitle||roles[u.role]));const actions=el('details');actions.className='roster-profile';actions.append(el('summary','الملف الإداري والصلاحيات'),profileField('المسمى الوظيفي',u.jobTitle||'غير محدد'),profileField('نطاق الاطلاع','جميع فصول المدرسة'),profileField('الحالة',badge(statusLabels[u.status]||'—',u.status)),profileField('الفصول المسندة',u.classes.join('، ')||'لا توجد فصول'));const msg=el('p');msg.setAttribute('role','status');const b=btn(u.status==='active'?'تعطيل الحساب':'تفعيل الحساب',async()=>{if(!confirm('هل تعتمد تغيير حالة حساب '+u.name+'؟'))return;b.disabled=true;try{await learning('account_status',{targetId:u.id,status:u.status==='active'?'disabled':'active'});if(g===generation&&staffView==='accounts')await refresh();}catch(e){msg.textContent=e.message;}finally{b.disabled=false;}});actions.append(b);
if(u.role==='teacher'&&!u.schoolWide&&u.status==='active'&&r.classes.length){const l=el('label','إسناد فصل'),s=el('select');const opt=el('option','اختر الفصل');opt.value='';s.append(opt);for(const c of r.classes){const o=el('option',isolateLTR(c.code)+' · '+isolateLTR(c.year));o.value=c.id;s.append(o);}l.append(s);const assign=btn('إسناد الفصل',async()=>{if(!s.value){msg.textContent='اختر الفصل أولًا.';return;}assign.disabled=true;try{await learning('account_teacher_assign',{targetId:u.id,classId:s.value});if(g===generation&&staffView==='accounts')await refresh();}catch(e){msg.textContent=e.message;}finally{assign.disabled=false;}});actions.append(l,assign);}actions.append(msg);a.append(actions);return a;}
function renderList(){grid.replaceChildren();const matches=teachers.filter(u=>u.name.toLowerCase().includes(search.value.trim().toLowerCase()));if(!matches.length){const d=emptyState(teachers.length?'لا توجد نتائج مطابقة':'لم يُعتمد أي معلم بعد',teachers.length?'جرّب اسمًا آخر':'أضف حساب الكادر التعليمي ليتمكن من متابعة جميع الفصول.','teacher');if(!teachers.length)d.append(rosterIconButton('إضافة معلم','teacher',()=>{teacherTab='approve';tabs.select('approve');},'main-action'));grid.append(d);}else for(const u of matches)grid.append(card(u));}search.addEventListener('input',renderList);renderList();
}





