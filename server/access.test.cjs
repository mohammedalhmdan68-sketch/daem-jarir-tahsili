'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {authorize,createAccessGuard}=require('./access.cjs');
const a=(role,id=role,school_id='school-A',status='active')=>({id,school_id,role,status});
const student=a('student'), teacher=a('teacher'), deputy=a('deputy'), admin=a('admin'), other=a('student','other','school-B');
const cases=[
['student own report',student,'report:read',student,false,true],
['student another report',student,'report:read',a('student','another'),true,false],
['admin school report',admin,'report:read',student,false,true],
['admin cross-school report',admin,'report:read',other,true,false],
['deputy report',deputy,'report:read',student,false,true],
['deputy manages student',deputy,'student:manage',student,false,true],
['deputy cannot grant roles',deputy,'role:assign',student,false,false],
['deputy cannot manage security',deputy,'security:manage',student,false,false],
['teacher assigned report',teacher,'report:read',student,true,true],
['teacher unassigned report',teacher,'report:read',student,false,false],
['teacher other school',teacher,'report:read',other,true,false],
['teacher cannot manage bank',teacher,'bank:manage',student,true,false],
['admin own school bank',admin,'bank:manage',student,false,true],
['admin other school bank',admin,'bank:manage',other,false,false],
['student cannot manage bank',student,'bank:manage',student,false,false],
['student own assessment',student,'assessment:attempt',student,false,true],
['student another assessment',student,'assessment:attempt',a('student','another'),false,false],
['teacher cannot take student assessment',teacher,'assessment:attempt',student,true,false],
['disabled admin denied',a('admin','admin','school-A','disabled'),'bank:manage',student,false,false],
['pending account denied',a('student','student','school-A','pending'),'report:read',student,false,false],
['unknown action denied',admin,'anything',student,true,false],
['missing actor denied',null,'report:read',student,false,false],
['missing target denied',admin,'bank:manage',null,false,false],
['teacher cannot manage students',teacher,'student:manage',student,true,false],
];
for(const [name,actor,action,target,sharedClass,want] of cases)test(name,()=>assert.equal(authorize(actor,action,{target,sharedClass}),want));
const account={...student,auth_subject:'subject-A'};
const guard=(session,row=account)=>createAccessGuard({verifySession:async()=>session,findAccountBySubject:async()=>row});
test('verified subject maps to server account',async()=>assert.deepEqual(await guard({subject:'subject-A',verified:true})('token'),student));
test('unverified session rejected',async()=>assert.equal(await guard({subject:'subject-A',verified:false})('token'),null));
test('subject mismatch rejected',async()=>assert.equal(await guard({subject:'subject-B',verified:true})('token'),null));
test('disabled account rejected',async()=>assert.equal(await guard({subject:'subject-A',verified:true},{...account,status:'disabled'})('token'),null));
test('empty token rejected',async()=>assert.equal(await guard({subject:'subject-A',verified:true})(''),null));
test('adapter failure fails closed',async()=>assert.equal(await createAccessGuard({verifySession:async()=>{throw Error('unavailable')},findAccountBySubject:async()=>account})('token'),null));
