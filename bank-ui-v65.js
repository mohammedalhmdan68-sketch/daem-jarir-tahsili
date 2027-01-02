'use strict';
const choiceLetters=['أ','ب','ج','د'];
const bankGrades={'1':'الأول الثانوي','2':'الثاني الثانوي','3':'الثالث الثانوي'};
const bankDifficulty={easy:'سهل',medium:'متوسط',hard:'صعب'};
const bankLevels={understand:'فهم',apply:'تطبيق',analyze:'تحليل',reason:'استدلال'};
const mathNS='http://www.w3.org/1998/Math/MathML';
function mathNode(tag,t){const n=document.createElementNS(mathNS,tag);if(t!==undefined)n.textContent=t;return n;}
function formulaToken(token){if(token==='-')token='−';if(token==='¬'||token==='~')token='∼';if(/^[A-Za-zα-ωΑ-Ωℝℕℤℚℂ]$/u.test(token)){const n=mathNode('mi',token);if(/[ℝℕℤℚℂ]/u.test(token))n.setAttribute('mathvariant','normal');return n;}const operator=mathNode('mo',token);if(token==='∫'){operator.setAttribute('largeop','true');operator.setAttribute('movablelimits','false');}if(token==='′'){operator.setAttribute('lspace','0em');operator.setAttribute('rspace','0em');}if(/^[()\[\]]$/.test(token))operator.setAttribute('stretchy','false');return operator;}
function mathSpacing(r,node,previous,equationSeparator=false){const op=node.localName==='mo'?node.textContent:null;if(!op){const matrix=node.classList.contains('matrix-group');const gap=matrix && previous === 'matrix' ? 0.42 : ((matrix && previous === 'term') || (!matrix && previous === 'matrix')) ? 0.20 : previous==='function' ? .16 : node.classList.contains('math-function')&&['term','°',')',']'].includes(previous) ? .24 : 0;if(gap){const space=mathNode('mspace');space.setAttribute('width',gap+'em');r.append(space);}r.append(node);return;}const relations=/^[=≠≤≥<>≈≡∝∈∉⊂⊆⊥∥≅→↔⇌←⇒⇔∣]$/u;const binary=/^[+−±×÷·∧∨∪∩]$/u;const prefix=(!previous||/^[([{,;:=≠≤≥<>≈≡∈∉+−±×÷·∧∨∪∩→↔⇌←⇒⇔]$/u.test(previous));let left=0,right=0;if(relations.test(op)){left=right=.21;}else if(binary.test(op)){if(!(/[+−±]/u.test(op)&&prefix))left=right=.16;}else if(op===','||op===';'){right=equationSeparator?.38:.25;}else if(op===':'){right=.12;}else if(op==='∼'){right=.03;node.setAttribute('form','prefix');}node.setAttribute('lspace','0em');node.setAttribute('rspace','0em');const space=w=>{const n=mathNode('mspace');n.setAttribute('width',w+'em');return n;};if(left)r.append(space(left));r.append(node);if(right)r.append(space(right));}
// Group matched fences around their own content so fractions stretch their brackets,
 // without stretching ordinary function parentheses to the height of neighboring terms.
function groupMathFences(r){
 const tokens=Array.from(r.children||[]);if(!tokens.some(n=>n.localName==='mo'&&['(','['].includes(n.textContent)))return r;
 const stack=[{nodes:[],open:null}];
 const matching={'(':')','[':']'};
 for(const n of tokens){
  const op=n.localName==='mo'?n.textContent:'';
  if(matching[op]){stack.push({nodes:[n],open:op});continue;}
  const top=stack.at(-1);
  if(stack.length>1&&op===matching[top.open]){
   stack.pop();top.nodes.push(n);
   const group=mathNode('mrow');const first=top.nodes[0];
   first.setAttribute('stretchy','true');n.setAttribute('stretchy','true');
   first.setAttribute('fence','true');n.setAttribute('fence','true');
   group.append(...top.nodes);stack.at(-1).nodes.push(group);
  }else top.nodes.push(n);
 }
 while(stack.length>1){const top=stack.pop();stack.at(-1).nodes.push(...top.nodes);}
 r.replaceChildren(...stack[0].nodes);return r;
}
function renderFormula(source){
 source=normalizeEquationArrows(source);
 const math=mathNode('math');math.setAttribute('dir','ltr');math.setAttribute('aria-label',source.replace(/¬/g,'∼'));let i=0;
 const commands={times:'×',cdot:'·',div:'÷',pm:'±',le:'≤',ge:'≥',neq:'≠',infty:'∞',pi:'π',theta:'θ',alpha:'α',beta:'β',Delta:'Δ',circ:'°',angle:'∠',parallel:'∥',perp:'⊥',to:'→',rightarrow:'→',leftarrow:'←',leftrightarrow:'↔',rightleftharpoons:'⇌',rightleftarrows:'⇄',equiv:'≡',approx:'≈',sum:'∑',int:'∫',ldots:'…',sim:'∼',neg:'∼',lnot:'∼'};
 function atom(depth,grouped=false){if(depth>20||i>=source.length)return mathNode('mrow');
  // The empty TeX base in nuclear notation is a prescript marker, not an empty set.
  // Match only paired scripts immediately followed by an element/placeholder symbol.
  const isotope=source.slice(i).match(/^\{\}\s*(?:\^\{([+-]?\d+|[A-Za-z])\}\s*_\{([+-]?\d+|[A-Za-z])\}|_\{([+-]?\d+|[A-Za-z])\}\s*\^\{([+-]?\d+|[A-Za-z])\})\s*(?:\\(?:mathrm|chem|text)\{([A-Za-z][a-z]?)\}|([A-Z][a-z]?)(?![A-Za-z]))/);
  if(isotope){
   i+=isotope[0].length;
   const mass=isotope[1]||isotope[4],atomic=isotope[2]||isotope[3];
   const base=mathNode('mi',isotope[5]||isotope[6]);base.setAttribute('mathvariant','normal');
   const script=v=>/^[+-]?\d+$/.test(v)?mathNode('mn',v.replace(/^-/, '−')):mathNode('mi',v);
   const n=mathNode('mmultiscripts');n.append(base,mathNode('mprescripts'),script(atomic),script(mass));return n;
  }
  const ch=source[i++];if(ch==='{'){if(grouped)return row('}',depth+1);const set=mathNode('mrow');set.append(formulaToken('{'),row('}',depth+1,true),formulaToken('}'));return set;}if(ch==='\\'){const m=source.slice(i).match(/^[A-Za-z]+/);if(!m)return mathNode('mo',source[i++]||'\\');const cmd=m[0];i+=cmd.length;if(cmd==='matrix'){const start=i;if(source[i]!=='{')return mathNode('mo','matrix');let depthBrace=1;i++;const open=i;while(i<source.length&&depthBrace){if(source[i]==='{')depthBrace++;if(source[i]==='}')depthBrace--;i++;}if(depthBrace)return mathNode('mtext','[?]');const body=source.slice(open,i-1);const outer=mathNode('mrow'),table=mathNode('mtable');table.setAttribute('columnspacing','0.45em');table.setAttribute('rowspacing','0.12em');for(const line of body.split(';')){const tr=mathNode('mtr');for(const cell of line.split(',')){const td=mathNode('mtd');td.append(renderFormula(cell).firstChild);tr.append(td);}table.append(tr);}table.classList.add('matrix-bracket');outer.classList.add('matrix-group');outer.append(table);return outer;}if(cmd==='frac'){const n=mathNode('mfrac');n.append(atom(depth+1,true),atom(depth+1,true));return n;}if(cmd==='sqrt'){const n=mathNode('msqrt');n.append(atom(depth+1,true));return n;}if(cmd==='chem'){const node=atom(depth+1,true);const upright=n=>{if(n.localName==='mi')n.setAttribute('mathvariant','normal');for(const child of n.children||[])upright(child);};upright(node);return node;}if(cmd==='unit'||cmd==='mathrm'){const match=source.slice(i).match(/^\{(g\/mol|g\/L|kJ\/mol|L·atm\/\(mol·K\)|atm|kJ|N·m²\/C²|N\/C|kWh|kW|μA|mA|MeV|keV|u|km\/s|J·s|kg·m\/s|kg·m|N·s|N\/s|N\/m|kg\/m|lx|lm|J\/\(kg·°C\)|kg\/m³|rad\/s|N·m|m\/s²|m\/s|m²|m³|kg|km|cm|mm|Pa|kPa|MPa|Hz|kHz|MHz|GHz|mol|mL|J|W|K|N|s|m|g|A|V|Ω|C|F|T|H|eV|L|°C)\}/);if(match){i+=match[0].length;const n=mathNode('mrow'),gap=mathNode('mspace'),unit=mathNode('mtext',match[1]);gap.setAttribute('width','.22em');n.append(gap,unit);return n;}}if(cmd==='text'||cmd==='mathrm'){return atom(depth+1,true);}return formulaToken(commands[cmd]||'\\'+cmd);}
 if(ch==='d'&&source[i]==='x'&&source.slice(0,i-1).includes('∫')&&i+1===source.length){i++;const n=mathNode('mrow');const space=mathNode('mspace');space.setAttribute('width','.22em');const d=mathNode('mi','d');d.setAttribute('mathvariant','normal');n.append(space,d,mathNode('mi','x'));return n;}const fn=source.slice(i-1).match(/^(sin|cos|tan|cot|sec|csc|log|ln|lim)(?![A-Za-z])/);if(fn){i+=fn[0].length-1;const n=mathNode('mi',fn[0]);n.setAttribute('mathvariant','normal');n.classList.add('math-function');return n;}if(/[0-9.]/.test(ch)){const rest=source.slice(i).match(/^[0-9.]*/)[0];i+=rest.length;return mathNode('mn',ch+rest);}return formulaToken(ch);}
 function row(end='',depth=0,setBody=false){const r=mathNode('mrow');let previous=null;if(depth>20)return r;while(i<source.length){if(end&&source[i]===end){i++;break;}if(/\s/.test(source[i])){i++;continue;}const start=i;let a=atom(depth);if(i===start)break;if(setBody&&a.localName==='mo'&&a.textContent==='|'){a=formulaToken('∣');setBody=false;}let sub=null,sup=null;while(i<source.length&&['_','^'].includes(source[i])){const op=source[i++];const v=atom(depth+1,true);if(op==='^')sup=v;else sub=v;}if(sub||sup){const isLim=a.localName==='mi'&&a.textContent==='lim';const b=mathNode(isLim&&sub&&!sup?'munder':sub&&sup?'msubsup':sub?'msub':'msup');b.append(a,...(sub?[sub]:[]),...(sup?[sup]:[]));if(a.classList.contains('math-function'))b.classList.add('math-function');a=b;}const equationSeparator=a.localName==='mo'&&a.textContent===','&&r.textContent.includes('=')&&/^\s*[A-Za-z]\s*=/.test(source.slice(i));mathSpacing(r,a,previous,equationSeparator);previous=a.localName==='mo'?a.textContent:a.classList.contains('matrix-group')?'matrix':a.classList.contains('math-function')?'function':'term';}return groupMathFences(r);}
 math.append(row());return math;
}
// Keep a pair of prose-level fences and its formula in one LTR MathML box.
function normalizeEquationArrows(value){
 return value.replace(/<\s*[-−–—]+\s*>/g,'↔').replace(/[-−–—]+\s*>/g,'→');
}
// Separate standalone balanced brackets from adjacent quantity runs. A group
// such as (Z = 92) must follow the isotope in RTL reading order, but the
// bracketed expression itself stays LTR and moves to the next line intact.
function appendRichParts(n,value){
 const text=String(value??'');
 const fence={'(':')','[':']'};
 const ar=/[\u0600-\u06FF]/u;
 const op=/[+−±×÷·*/=≠≤≥<>≈≡∝→↔⇌←⇒⇔⇄^_\-]/u;
 function atomic(body,dir,cls){
  const span=el('bdi');span.className=cls;span.dir=dir;
  Object.assign(span.style,{unicodeBidi:'isolate',display:'inline-block',maxWidth:'100%',whiteSpace:'nowrap',verticalAlign:'baseline',overflowWrap:'normal'});
  return span;
 }
 let last=0;
 for(let i=0;i<text.length;i++){
  if(text[i]==='$'){const end=text.indexOf('$',i+1);if(end>i){i=end;continue;}}
  if(!fence[text[i]])continue;
  const prev=text[i-1]||'';
  // Attached functions, chemical phases and denominator brackets belong to
  // their surrounding formula (e.g. H2O(g), F/(4πr²), sin(30)).
  if(prev&&/[A-Za-z0-9α-ωΑ-Ω₀-₉⁰¹²³⁴⁵⁶⁷⁸⁹\])]/u.test(prev))continue;
  if(op.test(prev))continue;
  const stack=[fence[text[i]]];let end=-1;
  for(let j=i+1;j<text.length;j++){
   if(text[j]==='$'){const close=text.indexOf('$',j+1);if(close>j){j=close;continue;}}
   if(fence[text[j]])stack.push(fence[text[j]]);
   else if(text[j]===stack.at(-1)){stack.pop();if(!stack.length){end=j;break;}}
   else if(text[j]==='\n')break;
  }
  if(end<0)continue;
  const body=text.slice(i,end+1),inside=body.slice(1,-1);
  const tail=text.slice(end+1).trimStart();
  // Preserve existing complete mathematical expressions and fenced MathML.
  if(!inside.trim()||/^\s*\$[^$\n]+\$\s*$/u.test(inside)||op.test(tail[0]||'')){i=end;continue;}
  const arabic=ar.test(inside.replace(/\$[^$\n]*\$/g,''));
  const mixedMath=inside.includes('$');
  if(arabic||mixedMath){
   // Prose parentheses may be very long; keep the original text and line
   // wrapping. Short mixed labels receive their own RTL isolate.
   if(!mixedMath&&inside.length>30){i=end;continue;}
   if(mixedMath&&inside.length>42){i=end;continue;}
   appendRichCore(n,text.slice(last,i));
   const span=atomic(body,'rtl','parenthesis-prose');
   span.append(document.createTextNode(body[0]));appendRichParts(span,inside);span.append(document.createTextNode(body.at(-1)));n.append(span);
  }else{
   // Keep abbreviations already rendered as MathML by the existing path.
   if(/^[A-Z][A-Z0-9]{1,11}$/.test(inside)){i=end;continue;}
   appendRichCore(n,text.slice(last,i));
   const span=atomic(body,'ltr','scientific-ltr parenthesis-ltr');span.textContent=normalizeEquationArrows(body);n.append(span);
  }
  last=end+1;i=end;
 }
 appendRichCore(n,text.slice(last));
}
function appendRichCore(n,value){
 const parts=String(value??'').split(/(\$[^$\n]{1,1000}\$)/g);
 const enclosed=new Set();
 for(let i=1;i<parts.length;i+=2){
  const open=parts[i-1].match(/([(\[])[ \t]*$/);
  const close=parts[i+1].match(/^[ \t]*([)\]])/);
  if(!open||!close||({ '(':')','[':']' })[open[1]]!==close[1])continue;
  parts[i-1]=parts[i-1].slice(0,-open[0].length);
  parts[i+1]=parts[i+1].slice(close[0].length);
  let body=open[1]+parts[i].slice(1,-1)+close[1];
  // A directly attached numeric coefficient, e.g. 2($+1$), belongs to the expression.
  const coefficient=parts[i-1].match(/(?:^|[^A-Za-z0-9_.])(\d+(?:\.\d+)?)$/);
  if(coefficient){body=coefficient[1]+body;parts[i-1]=parts[i-1].slice(0,-coefficient[1].length);}
  parts[i]='$'+body+'$';enclosed.add(i);
 }
 const appendFormula=source=>{const span=el('span');span.className='formula-ltr';span.dir='ltr';span.append(renderFormula(source));n.append(span);};
 const appendPlain=source=>{
  // Arabic prose remains RTL; isolate each complete Latin/scientific run, including
  // its units, exponent signs, parentheses and operators. Never reverse stored text.
  const appendLiteral=text=>{
   if(!text)return;
   // In Arabic isotope names the hyphen before the mass is a separator,
   // not a unary minus. Hold the name and its suffix together in RTL.
   let last=0;
   for(const m of text.matchAll(/[\u0621-\u064A\u064B-\u0652]+-\d+(?![\d.])/gu)){
    appendLiteralCore(text.slice(last,m.index));
    const label=el('bdi',m[0]);label.className='scientific-ltr isotope-label';label.dir='rtl';
    Object.assign(label.style,{unicodeBidi:'isolate',display:'inline-block',maxWidth:'100%',whiteSpace:'nowrap',verticalAlign:'baseline',overflowWrap:'normal'});
    n.append(label);last=m.index+m[0].length;
   }
   appendLiteralCore(text.slice(last));
  };
  const appendLiteralCore=text=>{
   if(!text)return;
   const run=/[A-Za-z0-9α-ωΑ-ΩµμΩ°ℝℕℤℚℂ₀-₉⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾₊₋₌₍₎+−±×÷·*/=≠≤≥<>≈≡∝∈∉⊥∥→↔⇌←⇒⇔⇄√∑∫%‰()[\].,:;|\-]+(?:[ \t]+[A-Za-z0-9α-ωΑ-ΩµμΩ°ℝℕℤℚℂ₀-₉⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾₊₋₌₍₎+−±×÷·*/=≠≤≥<>≈≡∝∈∉⊥∥→↔⇌←⇒⇔⇄√∑∫%‰()[\].,:;|\-]+)*/gu;
   let last=0;
   for(const match of text.matchAll(run)){
    let body=match[0],left=match.index,right=left+body.length;
    // Leave prose punctuation and numbered solution prefixes in the RTL flow.
    const step=body.match(/^\d+\.[ \t]+(?=[A-Za-zα-ωΑ-Ω])/u);
    if(step){left+=step[0].length;body=body.slice(step[0].length);}
    const leading=body.match(/^[.,:;]+[ \t]*/);if(leading){left+=leading[0].length;body=body.slice(leading[0].length);}
    const trailing=body.match(/[ \t]*[.,:;]+$/);if(trailing){right-=trailing[0].length;body=body.slice(0,-trailing[0].length);}
    // Unmatched fences belong to surrounding Arabic text, not to the isolated run.
    while(/^[([]/.test(body)&&((body[0]==='('&&!body.includes(')'))||(body[0]==='['&&!body.includes(']')))){left++;body=body.slice(1);}
    while(/[)\]]$/.test(body)&&((body.endsWith(')')&&!body.includes('('))||(body.endsWith(']')&&!body.includes('[')))){right--;body=body.slice(0,-1);}
    const scientific=/[A-Za-zα-ωΑ-ΩµμΩℝℕℤℚℂ]/u.test(body)||/[×÷·=≠≤≥<>≈≡∝→↔⇌←⇒⇔⇄√∑∫⁺⁻⁰¹²³⁴⁵⁶⁷⁸⁹%‰°]/u.test(body)||/^[+−±\-]\d/.test(body)||/\d\s*[+−\-*/]\s*\d/.test(body);
    if(!body||!scientific)continue;
    n.append(document.createTextNode(text.slice(last,left)));
    const span=el('bdi',body);span.className='scientific-ltr';span.dir='ltr';
    Object.assign(span.style,{unicodeBidi:'isolate',display:'inline-block',maxWidth:'100%',whiteSpace:'nowrap',verticalAlign:'baseline'});
    n.append(span);last=right;
   }
   if(last<text.length)n.append(document.createTextNode(text.slice(last)));
  };
  // Keep existing MathML treatment of bracketed abbreviations.
  const chunks=normalizeEquationArrows(source).split(/(\([A-Z][A-Z0-9]{1,11}\)|\[[A-Z][A-Z0-9]{1,11}\])/g);
  chunks.forEach((chunk,i)=>{if(i%2)appendFormula('\\chem{'+chunk+'}');else appendLiteral(chunk);});
 };
 for(let i=0;i<parts.length;i++){
  if(i%2===0){appendPlain(parts[i]);continue;}
  let body=parts[i].slice(1,-1);
  // Keep an attached phase marker or an arrow between formula spans in the same LTR run.
  while(i+2<parts.length){
   const connector=normalizeEquationArrows(parts[i+1]);
   if(!(connector===''&&enclosed.has(i+2))&&!/^[ \t]*[→↔⇌⇒⇔][ \t]*$/.test(connector))break;
   body+=connector+parts[i+2].slice(1,-1);i+=2;
  }
  appendFormula(body);
 }
}
function richText(value,cls='question-rich'){const n=el('div');n.className=cls;const content=String(value??'');const lines=content.split('\n');if(cls==='question-rich question-prompt'&&lines.length>1&&/^\s*\$[^$]+\$\s*[؟?]\s*$/.test(lines.at(-1))){lines[lines.length-1]=lines.at(-1).replace(/[؟?]\s*$/,'').trim();lines[lines.length-2]=lines.at(-2).trimEnd().replace(/[:：]$/,'')+'؟';}const definition=/^\$([A-Za-z]):\$\s*(.+)$/;if(lines.some(line=>definition.test(line))){for(const line of lines){const match=line.match(definition);if(!match){const row=el('div');appendRichParts(row,line);n.append(row);continue;}const row=el('div');row.className='logic-definition';row.dir='rtl';const label=el('span');label.className='logic-definition-label';label.dir='rtl';appendRichParts(label,'$'+match[1]+'$');label.append(el('span',':'));const statement=el('span');statement.className='logic-definition-statement';statement.dir='rtl';appendRichParts(statement,match[2]);row.append(label,statement);n.append(row);}return n;}const equationPair=cls==='question-rich question-prompt'&&content.match(/^(إذا كان(?:ت)?)\s+(\$[^$\n]+\$)\s*[,،]\s*و\s*(\$[^$\n]+\$)\s*[,،]?\s*(ف(?:أوجد|جد|ما).+)$/u);if(equationPair){const lead=el('div',equationPair[1]+':'),pair=el('div');pair.className='equation-pair';pair.dir='rtl';for(const [index,exp] of [equationPair[2],equationPair[3]].entries()){const unit=el('div');unit.className='equation-pair-item';if(index===1){unit.classList.add('equation-pair-joined');unit.dir='rtl';unit.append(el('span','و'));}appendRichParts(unit,exp);pair.append(unit);}const request=el('div');appendRichParts(request,equationPair[4]);n.append(lead,pair,request);return n;}if(lines.length>1){for(const line of lines){const row=el('div');if(/^\s*\$[^$]+\$\s*$/.test(line))row.className='standalone-formula';appendRichParts(row,line);n.append(row);}return n;}appendRichParts(n,content);return n;}
function domainParts(value){const parts=String(value??'').match(/^\s*(\$[^$\n]+\$)\s*[,،]\s*(\$[^$\n]+\$)\s*$/);return parts&&/[∈∉≠]/.test(parts[2])?parts.slice(1):null;}
function optionRichText(value){const content=String(value??'');const domain=domainParts(content);if(domain){const wrap=el('div');wrap.className='question-rich domain-option';for(const text of domain){const line=el('div');line.className='domain-line';line.dir='ltr';appendRichParts(line,text);wrap.append(line);}return wrap;}const match=content.match(/^(إذا كان(?:ت)?)\s+(.+?)\s+(فإن)\s+(.+)$/s);if(!match||!match[2].includes('$')||!match[4].includes('$'))return richText(content);const wrap=el('div');wrap.className='question-rich conditional-option';wrap.dir='rtl';for(const [label,expression] of [[match[1],match[2]],[match[3],match[4]]]){const row=el('div');row.className='conditional-clause';row.dir='rtl';const text=el('span',label);text.className='conditional-label';const math=richText(expression);math.classList.add('conditional-expression');row.append(text,math);wrap.append(row);}return wrap;}
function questionDiagram(uri){if(!uri||!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(uri))return null;const img=el('img');img.className='question-diagram';img.alt='الرسم المرفق بالسؤال';img.src=uri;return img;}
const bioCourse21=new Set(['شوكيات الجلد واللافقاريات الحبلية','الأسماك والبرمائيات','الزواحف والطيور','الثدييات','مقدمة في النباتات','تركيب النبات ووظائف أجزائه','التكاثر في النباتات الزهرية','تركيب الخلية ووظائفها','الطاقة الخلوية']);
const bioCourse22=new Set(['الجهاز الهيكلي والجهاز العضلي','الجهاز العصبي','أجهزة الدوران والتنفس والإخراج','الجهاز الهضمي وجهاز الغدد الصم','التكاثر والنمو في الإنسان','جهاز المناعة','التكاثر الخلوي','التكاثر الجنسي والوراثة','الوراثة المعقدة والوراثة البشرية','الوراثة الجزيئية']);
function bankCourse(subject,m){if(subject==='ecology')return 'علم البيئة';if(subject!=='biology')return '';if(String(m.grade)==='1')return 'الأحياء 1';if(bioCourse21.has(m.unit))return 'الأحياء 2-1';if(bioCourse22.has(m.unit))return 'الأحياء 2-2';return 'الأحياء';}
function bankCardChips(q,m){const base=[['المهارة',m.subskill,'skill'],['الصعوبة',bankDifficulty[m.difficulty],'difficulty'],['المستوى',bankLevels[m.level],'level']];const course=bankCourse(q.subject,m);return course?[['المقرر',course,'subject'],['الفصل',m.unit,'unit'],...base]:[['المادة',names[q.subject]||q.subject||'السؤال','subject'],['الصف',bankGrades[m.grade],'grade'],['الوحدة',m.unit,'unit'],['الدرس',m.lesson,'lesson'],...base];}
function questionCard(q,choose=null,showAnswer=false){const card=el('article');card.className='question-v3';const m=q.bank_meta||q.meta||{};const top=el('div');top.className='question-v3-top';for(const [label,value,kind] of bankCardChips(q,m)){if(!value)continue;const chip=el('div');chip.className='question-chip chip-'+kind;chip.title=label+': '+value;chip.setAttribute('aria-label',label+': '+value);chip.append(el('span',value));top.append(chip);}card.append(top,richText(q.prompt,'question-rich question-prompt'));const img=questionDiagram(q.diagram||m.diagram);if(img)card.append(img);
 const grid=el('div');grid.className='question-options-ltr';grid.dir='rtl';if(q.options?.some(o=>domainParts(o)||String(o).length>75||(/\\chem\{/.test(String(o))&&/[→↔⇌←]/.test(normalizeEquationArrows(String(o)))))){grid.classList.add('wide-options');grid.dataset.fixedWide='true';}for(let i=0;i<4;i++){const b=el(choose?'button':'div');b.className='question-option';b.dir='rtl';if(choose){b.type='button';b.disabled=!!q.feedbackOpened;b.addEventListener('click',()=>choose(i+1));b.setAttribute('aria-pressed',String(q.answer===i+1));}const letter=el('span',choiceLetters[i]);letter.className='question-letter';b.append(letter,optionRichText(q.options?.[i]||''));if(showAnswer&&i+1===q.correct)b.classList.add('question-correct');if(showAnswer&&q.answer===i+1&&q.answer!==q.correct)b.classList.add('question-wrong');grid.append(b);}card.append(grid);scheduleMathFit();return card;}
function fitQuestionOptions(grid){if(!grid.isConnected||grid.dataset.fixedWide==='true'||!grid.clientWidth)return;grid.classList.remove('wide-options');const clipped=[...grid.querySelectorAll('.formula-ltr, .scientific-ltr, .parenthesis-prose')].some(span=>span.scrollWidth>span.clientWidth+1||span.querySelector('math')?.getBoundingClientRect().width>span.clientWidth-3);if(clipped)grid.classList.add('wide-options');}
function fitAllQuestionOptions(){document.querySelectorAll('.question-options-ltr').forEach(fitQuestionOptions);}

// Every displayed expression remains one intact MathML element.
function solutionRichText(value,emphasis=false){const body=richText(value);if(emphasis){for(const math of body.querySelectorAll('math')){math.style.fontWeight='600';}for(const run of body.querySelectorAll('.scientific-ltr')){if(/[=÷×≈∝]/u.test(run.textContent))run.style.fontWeight='700';}}for(const span of body.querySelectorAll('.formula-ltr')){if((span.querySelector('math')?.getAttribute('aria-label')||'').length>=24)span.classList.add('solution-full-line');const next=span.nextSibling;if(next?.nodeType===3&&/^\s*\.\s*$/.test(next.textContent))next.remove();}return body;}

// Fit all mathematical expressions to their actual available width, with no sideways scrolling.
let mathFitPending=false;
function fitAllMath(){
 mathFitPending=false;
 const all=Array.from(document.querySelectorAll('.formula-ltr > math'));
 const literalRuns=Array.from(document.querySelectorAll('.scientific-ltr, .parenthesis-prose'));
 literalRuns.forEach(n=>n.style.removeProperty('font-size'));
 all.forEach(m=>{m.style.removeProperty('font-size');for(const sp of m.querySelectorAll('mspace[data-original-width]'))sp.setAttribute('width',sp.dataset.originalWidth);});
 fitAllQuestionOptions();
 for(const n of literalRuns){
  const base=parseFloat(getComputedStyle(n).fontSize);
  if(n.clientWidth>0&&n.scrollWidth>n.clientWidth+1&&base>0){
   n.style.fontSize=(base*Math.max(1,n.clientWidth-1)/n.scrollWidth)+'px';
  }
 }
 for(const math of all){
  const host=math.parentElement;if(!host?.clientWidth)continue;
  const style=getComputedStyle(host),available=host.clientWidth-parseFloat(style.paddingLeft||'0')-parseFloat(style.paddingRight||'0');
  let width=math.getBoundingClientRect().width;
  if(available<=0||width<=available+1&&host.scrollWidth<=host.clientWidth+1)continue;
  // For long equations, reclaim a little operator spacing before reducing type size.
  for(const sp of math.querySelectorAll('mspace[width]')){const original=sp.dataset.originalWidth||sp.getAttribute('width');if(!/^\d*\.?\d+em$/.test(original))continue;sp.dataset.originalWidth=original;sp.setAttribute('width',(parseFloat(original)*.64)+'em');}
  width=math.getBoundingClientRect().width;
  if(width<=available-1&&host.scrollWidth<=host.clientWidth+1)continue;
  const base=parseFloat(getComputedStyle(math).fontSize);
  if(!Number.isFinite(base)||base<=0)continue;
  const target=Math.max(1,available-2);
  let size=base*target/width;
  math.style.fontSize=size+'px';
  // Re-measure actual MathML geometry; large operators and nested fractions round differently.
  for(let pass=0;pass<3;pass++){
   width=math.getBoundingClientRect().width;if(width<=target+0.2)break;
   size*=target/width;math.style.fontSize=size*.995+'px';
  }
 }
 for(const group of document.querySelectorAll('.parenthesis-prose')){
  for(let pass=0;pass<4&&group.clientWidth>0&&group.scrollWidth>group.clientWidth+1;pass++){
   const base=parseFloat(getComputedStyle(group).fontSize);
   if(!Number.isFinite(base)||base<=0)break;
   group.style.fontSize=(base*(group.clientWidth-3)/group.scrollWidth*.98)+'px';
  }
 }
}
function scheduleMathFit(){if(mathFitPending)return;mathFitPending=true;requestAnimationFrame(fitAllMath);}
window.addEventListener('resize',scheduleMathFit,{passive:true});
document.addEventListener('toggle',scheduleMathFit,true);
document.fonts?.ready.then(scheduleMathFit);
if(typeof MutationObserver!=='undefined'){
 const watch=new MutationObserver(records=>{if(records.some(record=>[...record.addedNodes].some(n=>n.nodeType===1&&(n.matches?.('.formula-ltr, .scientific-ltr, .parenthesis-prose, .question-options-ltr')||n.querySelector?.('.formula-ltr, .scientific-ltr, .parenthesis-prose, .question-options-ltr')))))scheduleMathFit();});
 const startWatch=()=>{if(document.body){watch.observe(document.body,{childList:true,subtree:true});scheduleMathFit();}};
 if(document.body)startWatch();else document.addEventListener('DOMContentLoaded',startWatch,{once:true});
}
function numberedSolution(value,emphasis=false){const wrap=el('div');wrap.className='solution-steps';const lines=String(value).trim().split(/\n(?=\s*[0-9]+[.)-]\s*)/);const ordinals=['الأولى','الثانية','الثالثة','الرابعة','الخامسة','السادسة','السابعة','الثامنة'];for(let i=0;i<lines.length;i++){const step=el('div');step.className='solution-step';const number=el('span',String(i+1));number.className='step-number';const body=el('div'),heading=el('strong','الخطوة '+(ordinals[i]||String(i+1)));const header=el('div');header.className='solution-step-heading';header.append(number,heading);body.append(solutionRichText(lines[i].replace(/^\s*[0-9]+[.)-]\s*/,''),emphasis));step.append(header,body);wrap.append(step);}return wrap;}
let solutionSequence=0;
function solutionCards(q){
 const m=q.bank_meta||q.meta||{},container=el('div');container.className='question-solutions';
 const paths=[['التلميح الذكي',m.hint||q.hint,'hint'],['القاعدة الذهنية',m.mental,'mental'],['الحل العلمي',q.explanation,'scientific'],['الحل الإبداعي',m.creative,'creative'],['الخطأ الشائع',m.mistake,'mistake']].filter(([,v])=>typeof v==='string'&&v.trim());
 if(!paths.length)return container;
 const tabs=el('div');tabs.className='solution-tabs';tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','مسارات الحل');
 const panel=el('section'),uid='solution-'+(++solutionSequence);panel.id=uid+'-panel';panel.setAttribute('role','tabpanel');panel.tabIndex=0;
 const buttons=[];let current=0;
 function select(i,focus=false){
  current=i;const [label,val,kind]=paths[i];buttons.forEach((b,j)=>{b.setAttribute('aria-selected',String(i===j));b.tabIndex=i===j?0:-1;});
  panel.className='solution-part solution-'+kind;panel.setAttribute('aria-labelledby',buttons[i].id);panel.replaceChildren(el('h4',label),kind==='scientific'?numberedSolution(val,q.subject==='physics'):solutionRichText(val,q.subject==='physics'));if(focus)buttons[i].focus();
 }
 paths.forEach(([label,,kind],i)=>{const b=el('button',label);b.type='button';b.id=uid+'-tab-'+i;b.className='solution-tab solution-tab-'+kind;b.setAttribute('role','tab');b.setAttribute('aria-controls',panel.id);b.addEventListener('click',()=>select(i));b.addEventListener('keydown',e=>{let next;if(e.key==='ArrowLeft')next=(current+1)%paths.length;else if(e.key==='ArrowRight')next=(current+paths.length-1)%paths.length;else if(e.key==='Home')next=0;else if(e.key==='End')next=paths.length-1;else return;e.preventDefault();select(next,true);});buttons.push(b);tabs.append(b);});
 container.append(tabs,panel);select(Math.max(0,paths.findIndex(([, ,k])=>k==='mental')));return container;
}
function collapsedSolutions(q,label='عرض الحلول'){const d=el('details');d.className='bank-solution-toggle';d.append(el('summary',label),solutionCards(q));return d;}
function bankForm(target,q=null,after=()=>{}){const f=el('form');f.className='bank-form-v3';const m=q?.bank_meta||{};const fields={};function input(key,label,value='',max=300,required=true,area=false){const l=el('label',label),n=el(area?'textarea':'input');n.maxLength=max;n.required=required;n.value=value??'';if(area)n.rows=3;l.append(n);f.append(l);fields[key]=n;return n;}function select(key,label,values,value){const l=el('label',label),n=el('select');for(const [k,v] of Object.entries(values)){const o=el('option',v);o.value=k;n.append(o);}if(value)n.value=value;l.append(n);f.append(l);fields[key]=n;}
 select('subject','المادة',names,q?.subject);select('grade','الصف',bankGrades,m.grade);input('unit','الوحدة',m.unit);input('lesson','الدرس',m.lesson);input('skill','المهارة الرئيسية',q?.skill,150);input('subskill','المهارة الفرعية',m.subskill);select('difficulty','الصعوبة',bankDifficulty,m.difficulty||'medium');select('level','المستوى المعرفي',bankLevels,m.level||'apply');input('source','المصدر',m.source);const guide=el('p','للرموز الرياضية اكتب بين علامتي $، مثل $x^2$ أو $\\frac{3}{4}$ أو $\\sqrt{16}$.');guide.className='bank-math-note';f.append(guide);
 input('prompt','نص السؤال',q?.prompt,10000,true,true);let diagram=m.diagram||'';const dl=el('label','رسم السؤال (PNG / JPEG / WebP، حتى 29 KB)'),file=el('input');file.type='file';file.accept='image/png,image/jpeg,image/webp';dl.append(file);const imgBox=el('div');function showImage(){imgBox.replaceChildren();const img=questionDiagram(diagram);if(img)imgBox.append(img,btn('إزالة الرسم',()=>{diagram='';file.value='';showImage();}));}f.append(dl,imgBox);file.addEventListener('change',()=>{const v=file.files?.[0];if(!v)return;if(v.size>29000||!['image/png','image/jpeg','image/webp'].includes(v.type)){file.value='';msg.textContent='اختر صورة لا تتجاوز 29 KB.';return;}const fr=new FileReader();fr.onload=()=>{diagram=String(fr.result);showImage();};fr.readAsDataURL(v);});showImage();
 for(let i=0;i<4;i++)input('option'+i,'الخيار '+choiceLetters[i],q?.options?.[i],2000,true,true);select('correct','الإجابة الصحيحة',Object.fromEntries(choiceLetters.map((x,i)=>[String(i+1),x])),String(q?.correct||1));input('hint','التلميح الذكي',m.hint,4000,false,true);input('mental','القاعدة الذهنية',m.mental,4000,false,true);input('explanation','الحل العلمي (رقّم كل خطوة في سطر مستقل: 1. ثم 2. ثم 3.)',q?.explanation,10000,true,true);input('creative','الحل الإبداعي',m.creative,4000,false,true);input('mistake','الخطأ الشائع',m.mistake,4000,false,true);
 function payload(){const val=k=>fields[k].value.trim();return{subject:val('subject'),skill:val('skill'),prompt:val('prompt'),options:[0,1,2,3].map(i=>val('option'+i)),correct:Number(val('correct')),explanation:val('explanation'),meta:{...Object.fromEntries(['grade','unit','lesson','subskill','difficulty','level','source','hint','mental','creative','mistake'].map(k=>[k,val(k)])),diagram},...(q?{questionId:q.id}:{})};}
 const preview=el('div'),msg=el('p');msg.setAttribute('role','status');const save=el('button','حفظ للمراجعة');save.type='submit';f.append(btn('معاينة بطاقة السؤال',()=>{const data=payload();preview.replaceChildren(questionCard(data,null,true),solutionCards(data));}),save,msg,preview);f.addEventListener('submit',async e=>{e.preventDefault();save.disabled=true;try{await learning(q?'bank_edit':'bank_create',payload());msg.textContent='تم حفظ المسودة. لا تظهر للطلاب حتى اعتمادها.';if(!q){f.reset();diagram='';showImage();preview.replaceChildren();}after();}catch(e){msg.textContent=e.message;}finally{save.disabled=false;}});target.replaceChildren(el('h3',q?'تعديل السؤال':'إضافة سؤال'),f);}
function bankListV3(target,initial={}){const g=generation;let seq=0,searchTimer;const live=()=>g===generation&&staffView==='bank'&&target.isConnected;const filters=el('div');filters.className='bank-filters-v3';function filter(label,values){const l=el('label',label),s=el('select'),all=el('option','الكل');all.value='';s.append(all);for(const [k,v] of Object.entries(values)){const o=el('option',v);o.value=k;s.append(o);}l.append(s);filters.append(l);return s;}
 const sub=filter('المادة',names),grade=filter('الصف / المقرر',bankGrades),state=filter('الحالة',{draft:'مسودة',approved:'معتمد',retired:'مستبعد'});const [ql,query]=field('بحث برقم السؤال أو نصه','search');query.maxLength=100;query.placeholder='مثال: 40 أو المتباينات';filters.append(ql);const list=el('div'),editor=el('div');target.replaceChildren(el('h3','سجل الأسئلة والتحكيم'),filters,btn('بحث',()=>load()),list,editor);
 async function load(offset=0){clearTimeout(searchTimer);let id=++seq;list.replaceChildren(adminEmpty('جارٍ جلب الأسئلة…'));try{const courseFilter=grade.value.startsWith('course:')?grade.value.slice(7):'';const gradeValue=courseFilter?(courseFilter==='الأحياء 1'||courseFilter==='علم البيئة'?1:2):Number(grade.value);const params={...(sub.value?{subject:sub.value}:{}),...(gradeValue?{grade:gradeValue}:{}),...(state.value?{state:state.value}:{}),...(query.value.trim()?{query:query.value.trim()}: {})};const r=await learning('bank_list',{...params,...(courseFilter?{course:courseFilter}:{}),offset});if(!live()||id!==seq)return;list.replaceChildren(el('p','عدد الأسئلة: '+r.total));if(!r.questions.length){list.append(emptyState('لا توجد أسئلة','أضف سؤالًا جديدًا أو غيّر عوامل البحث.','book'));return;}for(const q of r.questions){const article=el('article');article.className='bank-record-v3';const meta=q.bank_meta||{};const header=el('div');header.className='bank-record-heading';const no=meta.source?.match(/سؤال\s+([0-9]+)\s*$/)?.[1];header.append(el('h4',no?'السؤال '+no:'بطاقة السؤال'),badge({draft:'مسودة',approved:'معتمد',retired:'مستبعد'}[q.status],q.status==='approved'?'active':''));article.append(header,questionCard(q,null,true));const d=el('details');d.className='bank-solution-toggle';d.append(el('summary','عرض الحلول والتحكيم'),solutionCards(q));article.append(d);const actions=el('div');actions.className='controls';actions.append(btn('تعديل',()=>{bankForm(editor,q,()=>load(offset));editor.scrollIntoView({block:'start'});}));if(q.status==='draft')actions.append(btn('اعتماد السؤال',()=>review(q,'approved',offset)));if(q.status==='approved')actions.append(btn('إعادته للمراجعة',()=>review(q,'draft',offset)));if(q.status==='retired')actions.append(btn('إعادته للمراجعة',()=>review(q,'draft',offset)));article.append(actions);list.append(article);}list.append(btn('السابق',()=>load(Math.max(0,offset-20)),!offset),btn('التالي',()=>load(offset+20),offset+20>=r.total));}catch(e){if(live()&&id===seq)list.replaceChildren(adminEmpty(e.message));}}
 async function review(q,state,offset){if(!confirm(state==='approved'?'هل تحققت من السؤال والإجابة والحل والمصدر وتوافقه مع المنهج؟':'إعادة السؤال إلى المسودة؟'))return;try{await learning('bank_review',{questionId:q.id,state});load(offset);}catch(e){list.prepend(adminEmpty(e.message));}}function refreshCourseFilter(){const choices=sub.value==='biology'?{'course:الأحياء 1':'الأحياء 1','course:الأحياء 2-1':'الأحياء 2-1','course:الأحياء 2-2':'الأحياء 2-2'}:sub.value==='ecology'?{'course:علم البيئة':'علم البيئة'}:bankGrades;grade.replaceChildren();const all=el('option','الكل');all.value='';grade.append(all);for(const [key,val] of Object.entries(choices)){const option=el('option',val.replace(/2-[12]/g,m=>isolateLTR(m)));option.value=key;grade.append(option);}}sub.addEventListener('change',()=>{refreshCourseFilter();load();});for(const s of [grade,state])s.addEventListener('change',()=>load());query.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();load();}});query.addEventListener('search',()=>load());query.addEventListener('input',()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>{if(live())load();},350);});if(initial.subject&&Object.hasOwn(names,initial.subject)){sub.value=initial.subject;refreshCourseFilter();}if(initial.grade&&Array.from(grade.options).some(o=>o.value===initial.grade))grade.value=initial.grade;if(initial.state&&Array.from(state.options).some(o=>o.value===initial.state))state.value=initial.state;load();}
let bankCoverageRequest=0;
function summarizeBankCoverage(rows){
 const definitions={math:['الأول الثانوي','الثاني الثانوي','الثالث الثانوي'],physics:['الأول الثانوي','الثاني الثانوي','الثالث الثانوي'],chemistry:['الأول الثانوي','الثاني الثانوي','الثالث الثانوي'],biology:['الأحياء 1','الأحياء 2-1','الأحياء 2-2'],ecology:['علم البيئة']};
 const empty=label=>({label,approved:0,draft:0,retired:0});
 const subjects=Object.keys(definitions).map(key=>({key,rows:definitions[key].map(empty)}));const totals={approved:0,draft:0,retired:0};
 for(const entry of rows){const subject=subjects.find(s=>s.key===entry.subject);if(!subject||!Object.hasOwn(totals,entry.status))continue;const n=Number(entry.total);if(!Number.isSafeInteger(n)||n<0)throw Error('تعذر قراءة إحصاءات البنك');const course=entry.subject==='biology'?bankCourse('biology',entry):entry.subject==='ecology'?'علم البيئة':bankGrades[entry.grade];const label=course&&course!=='الأحياء'?course:'غير محدد';let row=subject.rows.find(r=>r.label===label);if(!row){row=empty(label);subject.rows.push(row);}row[entry.status]+=n;totals[entry.status]+=n;}
 for(const s of subjects){s.approved=s.rows.reduce((n,r)=>n+r.approved,0);s.draft=s.rows.reduce((n,r)=>n+r.draft,0);s.retired=s.rows.reduce((n,r)=>n+r.retired,0);}
 return {subjects,totals};
}
function renderBankCoverage(target,rows){
 const {subjects,totals}=summarizeBankCoverage(rows),make=(tag,cls,t)=>{const n=el(tag,t);if(cls)n.className=cls;return n;},num=(n,cls)=>{const b=make('b',cls,String(n));b.dir='ltr';return b;},label=t=>{const n=el('bdi',t);return n;};
 const root=make('section','bank-coverage-dashboard'),heading=make('h3','bank-coverage-title','التغطية حسب المادة والمقرر'),summary=make('div','bank-coverage-summary');summary.setAttribute('aria-label','إحصاءات بنك الأسئلة');
 const top=[['إجمالي الأسئلة',totals.approved+totals.draft+totals.retired],['معتمد',totals.approved],['مسودة',totals.draft]];if(totals.retired)top.push(['مستبعد',totals.retired]);
 for(const [title,value] of top){const item=make('div','bank-coverage-stat');item.append(num(value,'bank-coverage-stat-value'),make('span','',title));summary.append(item);}
 const grid=make('div','bank-coverage-grid'),detail=make('section','bank-coverage-detail');detail.id='bank-course-details';detail.hidden=true;detail.setAttribute('aria-live','polite');
 let selected=null;const cards=[];
 function close(){if(selected){selected.setAttribute('aria-expanded','false');selected.querySelector('.bank-coverage-foot span').textContent='عرض التفاصيل';}detail.hidden=true;selected=null;}
 function open(card,subject,index){if(card===selected){close();return;}close();selected=card;card.setAttribute('aria-expanded','true');card.querySelector('.bank-coverage-foot span').textContent='إخفاء التفاصيل';const header=make('div','bank-coverage-detail-head');const closeBtn=make('button','bank-coverage-close','إغلاق');closeBtn.type='button';closeBtn.addEventListener('click',()=>{const prev=selected;close();if(prev)prev.focus();});header.append(el('h4','تفاصيل '+names[subject.key]),closeBtn);const table=make('table','bank-coverage-details-table'),thead=el('thead'),tr=el('tr');tr.append(el('th',subject.key==='biology'||subject.key==='ecology'?'المقرر':'الصف'),el('th','معتمد'),el('th','مسودة'));if(subject.retired)tr.append(el('th','مستبعد'));thead.append(tr);const tbody=el('tbody');for(const r of subject.rows){const row=el('tr'),th=el('td');th.append(label(r.label));row.append(th);for(const val of [r.approved,r.draft,...(subject.retired?[r.retired]:[])]){const td=el('td');td.append(num(val));row.append(td);}tbody.append(row);}table.append(thead,tbody);detail.replaceChildren(header,table);const align=index<4?cards[index%2===0?index+1:index]:card;align.after(detail);detail.hidden=false;}
 subjects.forEach((subject,index)=>{const card=make('button','bank-coverage-card bank-coverage-'+subject.key);card.type='button';card.setAttribute('aria-expanded','false');card.setAttribute('aria-controls',detail.id);const head=make('span','bank-coverage-card-head'),ico=make('span','bank-coverage-icon');ico.append(lineIcon(subject.key));head.append(ico,make('span','bank-coverage-subject',names[subject.key]));const total=make('span','bank-coverage-total');total.append(num(subject.approved,'bank-coverage-card-value'),make('span','','سؤال معتمد'));
 if(subject.key==='ecology'){const line=make('span','bank-coverage-eco-head');line.append(head,total);card.append(line);}else{card.append(head,total);const counts=make('span','bank-coverage-counts');for(const r of subject.rows){const row=make('span','bank-coverage-count'+(r.approved===0?' bank-coverage-zero':''));row.append(label(r.label),num(r.approved));counts.append(row);}card.append(counts);}
 const foot=make('span','bank-coverage-foot');foot.append(el('span','عرض التفاصيل'),el('span','‹'));card.append(foot);card.addEventListener('click',()=>open(card,subject,index));cards.push(card);grid.append(card);});
 grid.append(detail);root.append(heading,summary,grid,make('p','bank-coverage-note','الأعداد تبيّن حجم البنك، ولا تقيس اكتمال التغطية العلمية.'));target.replaceChildren(root);
}
async function bankCoverageV3(target){const g=generation,seq=++bankCoverageRequest;target.replaceChildren(adminEmpty('جارٍ جلب التغطية…'));try{const r=await learning('bank_coverage');if(g!==generation||seq!==bankCoverageRequest||!target.isConnected)return;if(!Array.isArray(r.coverage))throw Error('تعذر قراءة إحصاءات البنك');renderBankCoverage(target,r.coverage);}catch(e){if(g===generation&&seq===bankCoverageRequest&&target.isConnected)target.replaceChildren(adminEmpty(e.message));}}

let notebookRequest=0;
async function loadNotebook(view,offset=0){
 const g=generation,seq=++notebookRequest,target=$(view+'-content');
 if(!target)return;
 target.replaceChildren(el('p','جارٍ تحميل سجلك…'));
 if(currentAttempt||learningState?.openAttempt){target.replaceChildren(el('p','أكمل المحاولة الحالية قبل مراجعة سجلك.'));return;}
 try{
  const data=await learning(view==='mistakes'?'study_mistakes':'study_rules',{offset});
  if(g!==generation||seq!==notebookRequest||$(view).hidden)return;
  target.replaceChildren(el('p',(view==='mistakes'?'أخطاء تحتاج مراجعة: ':'القواعد التي تعلمتها: ')+data.total));
  if(!data.items.length){target.append(emptyState(view==='mistakes'?'لا أخطاء متبقية':'لم تظهر قواعد بعد',view==='mistakes'?'تظهر هنا أخطاؤك من آخر إجابة مكتملة لكل سؤال.':'تظهر القواعد بعد إكمال الاختبارات والتدريبات.','book'));return;}
  for(const q of data.items){
   const d=el('details');d.className='notebook-item';d.append(el('summary',(names[q.subject]||q.subject)+' · '+(q.meta?.subskill||q.subskill||q.skill)));
   if(view==='mistakes')d.append(questionCard(q,null,true),el('p','إجابتك: '+choiceLetters[q.answer-1]+' · الصواب: '+choiceLetters[q.correct-1]),collapsedSolutions(q));
   else{const rule=el('div');rule.className='solution-part solution-mental';rule.append(solutionRichText(q.mental,q.subject==='physics'));d.append(rule);}
   target.append(d);
  }
  const step=view==='mistakes'?10:15;const controls=el('div');controls.className='controls';controls.append(btn('السابق',()=>loadNotebook(view,Math.max(0,offset-step)),offset===0),btn('التالي',()=>loadNotebook(view,offset+step),offset+step>=data.total));target.append(controls);
 }catch(e){if(g===generation&&seq===notebookRequest)target.replaceChildren(el('p',e.message));}
}
async function loadStudySummary(g,av){
 try{const r=await learning('study_summary');if(g!==generation)return;
 const guide=$('guide-content'),chosen=r.recommendedSubject;
 guide.replaceChildren(el('h3','أولوية التدريب الآن: '+(names[chosen]||'—')),el('p','توصية مبنية على أحدث إجابة مكتملة لكل سؤال.'));
 if(r.recommendedSkill)guide.append(el('p','المهارة التي تحتاج دعمًا: '+r.recommendedSkill));
 if(chosen)guide.append(btn('ابدأ التدريب الموصى به',()=>start('practice',chosen),(av[chosen]||0)<10));
 const grid=el('div');grid.className='report-grid';grid.append(metric('أخطاء تحتاج مراجعة',r.mistakes),metric('قواعد تعلمتها',r.rules));guide.append(grid,btn('راجع دفتر أخطائك',()=>setPanel('mistakes')),btn('مكتبة القواعد الذهنية',()=>setPanel('rules')));
 $('skills-content').replaceChildren(...(r.skills||[]).map(x=>metric((names[x.subject]||x.subject)+' · '+x.subskill,x.correct+' / '+x.total)));
 }catch(e){if(g===generation)$('guide-content').append(el('p',e.message));}
}



