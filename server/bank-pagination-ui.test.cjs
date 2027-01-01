'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
class Node {
 constructor(tag,text=''){this.tag=tag;this.text=text;this.children=[];this.handlers={};this.value='';this.isConnected=true;}
 append(...nodes){this.children.push(...nodes);}
 replaceChildren(...nodes){this.children=nodes;}
 prepend(...nodes){this.children.unshift(...nodes);}
 addEventListener(name,fn){this.handlers[name]=fn;}
 scrollIntoView(){}
}
const el=(tag,text)=>new Node(tag,text);
function btn(text,fn,disabled){const n=el('button',text);n.click=fn;n.disabled=disabled;return n;}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test('course selection and next page each send one scoped request, not the full bank',async()=>{
 const code=fs.readFileSync('bank-ui-v57.js','utf8');
 const part=code.slice(code.indexOf('function bankListV3('),code.indexOf('let bankCoverageRequest='));
 const calls=[];
 const context={generation:1,staffView:'bank',names:{biology:'الأحياء',ecology:'علم البيئة'},bankGrades:{'1':'الأول','2':'الثاني','3':'الثالث'},el,btn,
 field:(label)=>[el('label',label),el('input')],adminEmpty:text=>el('p',text),emptyState:()=>el('p','empty'),
 badge:()=>el('span'),questionCard:()=>el('div'),solutionCards:()=>el('div'),bankForm:()=>{},clearTimeout,setTimeout,
 learning:async(action,payload)=>{calls.push({action,...payload});return {total:204,questions:[{id:'q',status:'approved',bank_meta:{source:'سؤال 454'}}]};}};
 vm.createContext(context);vm.runInContext(part,context);
 const target=el('section');context.bankListV3(target);await tick();
 const filters=target.children[1],subject=filters.children[0].children[0],grade=filters.children[1].children[0];
 subject.value='biology';subject.handlers.change();await tick();
 calls.length=0;grade.value='course:الأحياء 2-2';grade.handlers.change();await tick();
 assert.equal(calls.length,1);assert.equal(calls[0].course,'الأحياء 2-2');assert.equal(calls[0].subject,'biology');assert.equal(calls[0].grade,2);assert.equal(calls[0].offset,0);
 const list=target.children[3];assert.equal(list.children[0].text,'عدد الأسئلة: 204');
 calls.length=0;list.children.find(n=>n.text==='التالي').click();await tick();assert.equal(calls.length,1);assert.equal(calls[0].offset,20);assert.equal(calls[0].course,'الأحياء 2-2');
});
