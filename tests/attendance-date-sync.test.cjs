const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../site/operations.js'),'utf8');
function setup(){
 const nodes=Object.fromEntries(['#filterDate','#programAttendanceDate'].map(id=>[id,{value:'2026-10-05',disabled:false,focus(){}}]));
 nodes['#main']={dataset:{},inert:false,setAttribute(){},removeAttribute(){}};nodes['#programAttendanceFeedback']={textContent:''};
 const calls=[],messages=[];let complete,fail,renders=0;
 const ctx=vm.createContext({selectedDate:'2026-10-05',programAttendanceDate:'2026-10-05',date:'2026-11-26',team:{active:true},commitAttendance:{pending:new Map()},$:id=>nodes[id],document:{activeElement:{id:'programAttendanceDate'}},Date,loadTeamMonth:(month,full)=>{calls.push({month,full});return new Promise((resolve,reject)=>{complete=resolve;fail=reject})},render(){renders++},toast:message=>messages.push(message)});
 vm.runInContext(source.slice(source.indexOf('async function changeAttendanceDate('),source.indexOf('bindManagement=function(page){',source.indexOf('async function changeAttendanceDate('))),ctx);
 return {ctx,nodes,calls,messages,complete:()=>complete(true),fail:()=>fail(Error('조회 실패')),renders:()=>renders};
}
test('기준일 변경 즉시 위아래 날짜를 맞추고 한 번 조회한 뒤 공통 날짜로 반영한다',async()=>{
 const e=setup(),work=e.ctx.changeAttendanceDate('2026-10-19');
 assert.equal(e.nodes['#filterDate'].value,'2026-10-19');assert.equal(e.nodes['#programAttendanceDate'].value,'2026-10-19');assert.equal(e.nodes['#main'].inert,true);assert.equal(e.ctx.selectedDate,'2026-10-05');assert.deepEqual(e.calls,[{month:'2026-10',full:false}]);
 await e.ctx.changeAttendanceDate('2026-10-20');assert.equal(e.calls.length,1);assert.equal(e.nodes['#filterDate'].value,'2026-10-19');
 e.complete();await work;assert.equal(e.ctx.selectedDate,'2026-10-19');assert.equal(e.ctx.programAttendanceDate,'2026-10-19');assert.equal(e.nodes['#main'].inert,false);assert.equal(e.nodes['#filterDate'].disabled,false);
});
test('조회 실패·잘못된 날짜·저장 중에는 두 날짜를 함께 복구하고 출결을 변경하지 않는다',async()=>{
 const e=setup(),work=e.ctx.changeAttendanceDate('2026-09-21');e.fail();await work;assert.equal(e.ctx.selectedDate,'2026-10-05');assert.equal(e.nodes['#filterDate'].value,'2026-10-05');assert.equal(e.nodes['#programAttendanceDate'].value,'2026-10-05');assert.match(e.messages[0],/조회 실패/);
 await e.ctx.changeAttendanceDate('2026-02-30');await e.ctx.changeAttendanceDate('2026-12-01');assert.equal(e.calls.length,1);
 e.ctx.commitAttendance.pending.set('saving',{});await e.ctx.changeAttendanceDate('2026-10-19');assert.equal(e.calls.length,1);assert.match(e.messages.at(-1),/저장/);
});
test('새로 확인만 전체 조회를 요청하고 다른 월 선택도 같은 동기화 경로를 사용한다',async()=>{
 const e=setup(),work=e.ctx.changeAttendanceDate('2026-09-21',true);assert.deepEqual(e.calls,[{month:'2026-09',full:true}]);e.complete();await work;assert.equal(e.ctx.programAttendanceDate,'2026-09-21');assert.equal(e.ctx.selectedDate,'2026-09-21');
});
