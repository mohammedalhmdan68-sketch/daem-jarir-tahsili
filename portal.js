'use strict';
const $=id=>document.getElementById(id);
const roles={student:'طالب',teacher:'معلم',admin:'مدير المنصة',deputy:'النائب الأول'};
async function api(body){const r=await fetch('/api/auth',body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});return {status:r.status,data:await r.json()};}
function show(actor){$('login').hidden=!!actor;$('account').hidden=!actor;$('logout').hidden=!actor;if(!actor){clearLearning();return;}$('role').textContent=roles[actor.role]||'حساب معتمد';$('welcome').textContent=actor.role==='student'?'أهلًا بك في رحلتك':'أهلًا بك في لوحة الإدارة';$('lead').textContent=actor.role==='student'?'ابدأ بالتشخيص عند إتاحة البنك، ثم تابع تقدمك خطوة بخطوة.':'تظهر صلاحيات حسابك المعتمدة من الخادم.';$('student-area').hidden=actor.role!=='student';$('staff-area').hidden=actor.role==='student';loadLearning(actor);}
$('form').addEventListener('submit',async e=>{e.preventDefault();$('submit').disabled=true;$('status').textContent='جارٍ التحقق…';try{const r=await api({action:'login',email:$('email').value.trim(),password:$('password').value});if(r.status===200&&roles[r.data.account?.role]){$('status').textContent='';show(r.data.account);}else $('status').textContent=r.status===401?'بيانات الدخول غير صحيحة أو الحساب غير معتمد.':r.status===400?'نسخة المراجعة مخصصة للحسابات الاصطناعية.':'تعذر الاتصال. حاول لاحقًا.';}catch{$('status').textContent='تعذر الاتصال.';}finally{$('password').value='';$('submit').disabled=false;}});
$('logout').addEventListener('click',async()=>{try{const r=await api({action:'logout'});show(null);$('status').textContent=r.status===200?'تم تسجيل الخروج.':'أُغلقت الواجهة؛ تعذر تأكيد إبطال الجلسة.';}catch{show(null);$('status').textContent='تعذر تأكيد تسجيل الخروج؛ أعد المحاولة.';}});
document.querySelectorAll('[data-panel]').forEach(b=>b.addEventListener('click',()=>{document.querySelectorAll('[data-panel]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));document.querySelectorAll('.view').forEach(x=>x.hidden=x.id!==b.dataset.panel);}));
queueMicrotask(()=>api().then(r=>{if(r.status===200&&roles[r.data.account?.role])show(r.data.account);}).catch(()=>{}));
const names={math:'الرياضيات',physics:'الفيزياء',chemistry:'الكيمياء',biology:'الأحياء'};
const messages={class_exists:'هذا الفصل موجود بالفعل.',not_found:'السجل غير موجود أو خارج صلاحيتك.',bank_not_ready:'لم يكتمل بنك الأسئلة المعتمدة لهذا الاختبار.',diagnostic_required:'أكمل التشخيص أولًا.',diagnostic_completed:'سبق أن أكملت التشخيص.',unfinished:'أجب عن جميع الأسئلة قبل التسليم.',attempt_closed:'انتهت هذه المحاولة.',forbidden:'لا تملك الصلاحية.',unauthorized:'انتهت الجلسة؛ سجّل الدخول مجددًا.'};
let generation=0,learningState=null,currentAttempt=null,position=0,pending=false;
function el(tag,text){const x=document.createElement(tag);if(text!==undefined)x.textContent=String(text);return x;}
function btn(text,action,disabled=false){const b=el('button',text);b.type='button';b.disabled=disabled;b.addEventListener('click',action);return b;}
function clearLearning(){generation++;learningState=null;currentAttempt=null;pending=false;$('assessment').hidden=true;$('staff-directory').hidden=true;$('staff-detail').hidden=true;$('staff-directory').replaceChildren();$('staff-detail').replaceChildren();for(const id of ['assessment','guide-content','practice-content','skills-content','achievements-content','staff-content'])$(id).replaceChildren();$('journey-feedback').textContent='';$('start-diagnostic').disabled=true;$('start-mock').disabled=true;}
async function learning(action,payload={}){
 const r=await fetch('/api/learning',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...payload})});
 const data=await r.json();if(!r.ok){const e=Error(messages[data.error]||'تعذر جلب البيانات؛ حاول مرة أخرى.');e.code=data.error;throw e;}return data;
}
function alertLearning(e){$('journey-feedback').textContent=e.message;if(e.code==='unauthorized'){show(null);$('status').textContent=e.message;}}
function metric(label,value){const a=el('article');a.append(el('span',label),el('strong',value??'—'));return a;}
function renderResult(r,target,review=false){target.replaceChildren();const percent=r.total?Math.round(100*r.correct/r.total):0;target.append(el('h3','نتيجتك: '+r.correct+' / '+r.total+' ('+percent+'%)'));const grid=el('div');grid.className='report-grid';for(const s of r.subjects||[])grid.append(metric(names[s.subject]||s.subject,s.correct+' / '+s.total));target.append(grid);
 if(review){const d=el('details');d.append(el('summary','مراجعة الأسئلة والحلول'));for(const q of r.review||[]){const a=el('article');a.className='review-item';a.append(el('h3','سؤال '+q.position),el('p',q.prompt),el('p','إجابتك: '+q.options[q.answer-1]),el('p','الإجابة الصحيحة: '+q.options[q.correct-1]),el('p',q.explanation));d.append(a);}target.append(d);}
}
async function loadLearning(actor){clearLearning();const g=generation;try{
 if(actor.role!=='student'){const r=await learning('staff_report');if(g!==generation)return;const grid=el('div');grid.className='report-grid';grid.append(metric('الطلاب النشطون',r.students),metric('أكملوا التشخيص',r.diagnosed),metric('متوسط التشخيص',r.averagePercent==null?'—':r.averagePercent+'%'),metric('الفصول المصرح بها',r.classes));$('staff-content').replaceChildren(grid);await renderDirectory(actor,g);return;}
 const s=await learning('status');if(g!==generation)return;learningState=s;
 $('diagnostic-state').textContent=s.diagnosticCompleted?'مكتمل':s.openAttempt?'محاولة قائمة':s.diagnosticReady?'متاح الآن':'بانتظار اعتماد الأسئلة';
 $('start-diagnostic').disabled=!!s.diagnosticCompleted||(!s.diagnosticReady&&!s.openAttempt);$('start-diagnostic').textContent=s.openAttempt?'استئناف المحاولة':'ابدأ التشخيص';$('start-mock').disabled=!s.diagnosticCompleted||!s.diagnosticReady;
 const av=Object.fromEntries((s.subjects||[]).map(x=>[x.subject,x.available]));$('practice-content').append(el('h3',s.diagnosticCompleted?'اختر المادة':'التدريب بعد التشخيص'));
 for(const [key,name] of Object.entries(names)){$('practice-content').append(btn(name,()=>start('practice',key),!s.diagnosticCompleted||(av[key]||0)<10));$('skills-content').append(metric(name,'لم تُقَس بعد'));}
 $('achievements-content').append(metric('المحاولات المكتملة',s.completedCount));
 if(s.diagnosticId){const r=await learning('result',{attemptId:s.diagnosticId});if(g!==generation)return;$('guide-content').replaceChildren(el('h3','أولوية التدريب: '+(names[r.recommendedSubject]||'—')),el('p','بناءً على أقل نسبة صحيحة في التشخيص.'));$('guide-content').append(btn('ابدأ التدريب الموصى به',()=>start('practice',r.recommendedSubject),(av[r.recommendedSubject]||0)<10));
 $('skills-content').replaceChildren(...(r.skills||[]).map(x=>metric((names[x.subject]||x.subject)+' · '+x.skill,x.correct+' / '+x.total)));
 const result=el('div');renderResult(r,result,true);$('achievements-content').append(result);
 }else $('guide-content').append(el('h3','لم يكتمل التشخيص'),el('p','تظهر توصيتك استنادًا إلى نتيجتك الفعلية.'));
 if(s.openAttempt)await resume(s.openAttempt,g);
 }catch(e){if(g===generation){alertLearning(e);if(actor.role!=='student')$('staff-content').textContent=e.message;}}}
async function start(kind,subject){if(pending)return;pending=true;const g=generation;try{const r=await learning('start',{kind,...(subject?{subject}:{})});if(g===generation)await resume(r.attemptId,g);}catch(e){if(g===generation)alertLearning(e);}finally{if(g===generation)pending=false;}}
async function resume(attemptId,g=generation){const r=await learning('attempt',{attemptId});if(g!==generation)return;currentAttempt=r;position=Math.max(0,r.items.findIndex(x=>x.answer==null));renderQuestion();}
function renderQuestion(){if(!currentAttempt)return;const panel=$('assessment'),q=currentAttempt.items[position];panel.hidden=false;panel.replaceChildren(el('div',(names[q.subject]||q.subject)+' · '+(position+1)+' / '+currentAttempt.items.length),el('h3',q.prompt));const choices=el('div');choices.className='choices';
 q.options.forEach((x,i)=>{const b=btn(String.fromCharCode(65+i)+'. '+x,async()=>{if(pending)return;pending=true;const g=generation;try{await learning('answer',{attemptId:currentAttempt.attemptId,position:q.position,choice:i+1});if(g===generation){q.answer=i+1;renderQuestion();}}catch(e){if(g===generation)alertLearning(e);}finally{if(g===generation)pending=false;}});b.setAttribute('aria-pressed',String(q.answer===i+1));choices.append(b);});panel.append(choices);
 const controls=el('div');controls.className='controls';controls.append(btn('السابق',()=>{if(!pending){position--;renderQuestion();}},position===0),btn('التالي',()=>{if(!pending){position++;renderQuestion();}},position===currentAttempt.items.length-1),btn('تسليم الاختبار',finish,currentAttempt.items.some(x=>x.answer==null)),btn('إغلاق مؤقت',()=>{panel.hidden=true;}));panel.append(controls);
}
async function finish(){if(pending||!currentAttempt)return;pending=true;const g=generation;const attemptId=currentAttempt.attemptId;try{await learning('finish',{attemptId});const r=await learning('result',{attemptId});if(g!==generation)return;currentAttempt=null;renderResult(r,$('assessment'),true);$('assessment').append(btn('العودة إلى رحلتي',()=>loadLearning({role:'student'})));}catch(e){if(g===generation)alertLearning(e);}finally{if(g===generation)pending=false;}}
$('start-diagnostic').addEventListener('click',()=>start('diagnostic'));$('start-mock').addEventListener('click',()=>start('mock'));

const statusLabels={active:'نشط',pending:'بانتظار الاعتماد',disabled:'معطّل'};
const kinds={diagnostic:'تشخيصي',practice:'تدريب',mock:'شامل'};
function field(caption,type='text'){const l=el('label',caption),i=el('input');i.type=type;l.append(i);return [l,i];}
function staffError(e,g){if(g!==generation)return;if(e.code==='unauthorized'){alertLearning(e);return;}const p=$('staff-message');if(p)p.textContent=e.message;}
async function renderDirectory(actor,g=generation,offset=0,query=''){
 const r=await learning('staff_directory',{offset,query});if(g!==generation)return;
 const box=$('staff-directory');box.hidden=false;box.replaceChildren(el('h2','إدارة الطلاب والفصول'));
 const message=el('p');message.id='staff-message';message.setAttribute('role','status');box.append(message);
 const canEdit=['admin','deputy'].includes(actor.role);
 const classGrid=el('div');classGrid.className='class-grid';for(const c of r.classes){const a=el('article');a.append(el('h3','الفصل '+c.code),el('p','الصف '+c.grade+' · '+c.year),el('strong',c.students+' طالب نشط'));classGrid.append(a);}box.append(classGrid);
 if(!r.classes.length)box.append(el('p','لا توجد فصول ضمن صلاحيتك.'));
 if(canEdit){const f=el('form');f.className='staff-form';const [lc,code]=field('رمز الفصل');code.required=true;code.maxLength=40;const [lg,grade]=field('الصف','number');grade.min=1;grade.max=3;grade.required=true;const [ly,year]=field('السنة الدراسية (مثال: 2026-2027)');year.required=true;year.pattern='[0-9]{4}(-[0-9]{4})?';const b=el('button','إنشاء فصل');b.type='submit';f.append(lc,lg,ly,b);f.addEventListener('submit',async e=>{e.preventDefault();b.disabled=true;try{await learning('staff_create_class',{code:code.value,grade:Number(grade.value),year:year.value});if(g===generation)await renderDirectory(actor,g,offset,query);}catch(e){staffError(e,g);}finally{b.disabled=false;}});box.append(f);}
 const search=el('form');search.className='staff-form';const [ls,input]=field('البحث باسم الطالب');input.value=query;input.maxLength=100;const submit=el('button','بحث');submit.type='submit';search.append(ls,submit);search.addEventListener('submit',e=>{e.preventDefault();renderDirectory(actor,g,0,input.value.trim()).catch(e=>staffError(e,g));});box.append(search,el('p','عدد الطلاب المطابقين: '+r.total));
 const grid=el('div');grid.className='student-grid';for(const st of r.students){const a=el('article');a.append(el('h3',st.name),el('p',statusLabels[st.status]||'—'),el('p',st.classes.join('، ')||'غير موزع'),el('p',st.diagnosed?'أكمل التشخيص':'لم يكمل التشخيص'),btn('عرض الأداء',()=>studentDetail(st.id,g).catch(e=>staffError(e,g))));
 if(canEdit&&st.status==='active'&&r.classes.length){const l=el('label','إضافة إلى فصل');const sel=el('select');const placeholder=el('option','اختر الفصل');placeholder.value='';sel.append(placeholder);for(const c of r.classes){const o=el('option',c.code+' · '+c.year);o.value=c.id;sel.append(o);}l.append(sel);const b=btn('إسناد',async()=>{if(!sel.value)return;b.disabled=true;try{await learning('staff_assign',{studentId:st.id,classId:sel.value});if(g===generation)await renderDirectory(actor,g,offset,query);}catch(e){staffError(e,g);}finally{b.disabled=false;}});a.append(l,b);}
 grid.append(a);}box.append(grid);if(!r.students.length)box.append(el('p','لا توجد سجلات مطابقة.'));
 const nav=el('div');nav.className='controls';nav.append(btn('السابق',()=>renderDirectory(actor,g,Math.max(0,offset-50),query).catch(e=>staffError(e,g)),offset===0),btn('التالي',()=>renderDirectory(actor,g,offset+50,query).catch(e=>staffError(e,g)),offset+50>=r.total));box.append(nav);
}
async function studentDetail(studentId,g){const r=await learning('staff_student',{studentId});if(g!==generation)return;const box=$('staff-detail');box.hidden=false;box.replaceChildren(btn('إغلاق التقرير',()=>{box.hidden=true;box.replaceChildren();}),el('h2',r.name),el('p',statusLabels[r.status]||'—'),metric('المحاولات المكتملة',r.completedCount));
 const grid=el('div');grid.className='report-grid';for(const x of r.subjects)grid.append(metric(names[x.subject],x.correct+' / '+x.total));box.append(grid,el('h3','أحدث المحاولات'));
 for(const x of r.history)box.append(el('p',(kinds[x.kind]||x.kind)+' · '+x.correct+' / '+x.total+' · '+new Date(x.completed_at).toLocaleDateString('en-GB')));
 if(!r.history.length)box.append(el('p','لا توجد محاولات مكتملة.'));box.scrollIntoView({block:'start',behavior:'smooth'});
}
