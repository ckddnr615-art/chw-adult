const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
const source=fs.readFileSync(require.resolve('../site/operations.js'),'utf8');
function environment(receipt=true){
 const records={},team={active:true,attendanceReceipt:true,participationPeriods:true},days={},entries=[{id:'other',memberId:'other',date:'2026-11-26'}],calls=[];let reads=0,renders=0;
 const ctx=vm.createContext({team,records,attendanceRequests:new Map(),attendanceRecordRevisions:new Map(),latestAttendanceRevision:0,monthRevisions:new Map(),kioskProgramCheckins:{},kioskProgramSnapshotRevision:0,management:{data:{days,entries}},programReportState:{result:{}},originalPersist(){},attendancePeriod:()=>'',ensureHolidayYear:async()=>{},teamRequest:async(path,input)=>{calls.push({path,input});return {date:input.date,status:'출석',participation:'both',revision:2,reportReceipt:{pending:1},...(receipt?{attendanceState:{memberId:input.memberId,date:input.date,day:{participation:'both'},entries:[{id:'new',memberId:input.memberId,date:input.date,checked:true}]}}:{})}},loadTeamMonth:async()=>{reads++},scheduleSharedMaintenance:delay=>calls.push({maintenance:delay}),render(){renders++},crypto,Math,setTimeout,Date});
 vm.runInContext(source.slice(source.indexOf('function applyAttendanceReceipt('),source.indexOf('function openConfigConflict(')),ctx);
 return {ctx,calls,records,days,counts:()=>({reads,renders})};
}
test('직원 저장은 추가 월 조회 없이 확인된 당일 자료를 적용하고 실적 전송은 뒤로 예약한다',async()=>{
 const e=environment();await e.ctx.commitAttendance('m','2026-11-26','출석',false,'both');assert.deepEqual(e.counts(),{reads:0,renders:1});assert.equal(e.records['2026-11-26:m'],'출석');assert.equal(e.ctx.management.data.entries.length,2);assert.equal(e.calls[0].input.deferReports,true);assert.equal(e.calls[0].input.refreshPrograms,true);assert.equal(e.calls[1].maintenance,5000);assert.equal(e.ctx.programReportState.result,null);
});
test('이전 서버 응답은 월 조회로 호환하고 다른 사람의 부분 자료는 적용하지 않는다',async()=>{
 const old=environment(false);await old.ctx.commitAttendance('m','2026-11-26','출석',false,'both');assert.equal(old.counts().reads,1);
 const e=environment(),result={revision:2,attendanceState:{memberId:'m',date:'2026-11-26',day:null,entries:[{memberId:'other',date:'2026-11-26'}]}};assert.equal(e.ctx.applyStaffAttendanceState(result,'m','2026-11-26'),false);assert.equal(e.ctx.management.data.entries.length,1);
});
test('늦게 도착한 이용인 부분 응답은 더 최신인 출결·실적을 덮어쓰지 않는다',()=>{
 const e=environment();e.ctx.attendanceRecordRevisions.set('2026-11-26:m',4);e.ctx.management.data.entries.push({id:'latest',memberId:'m',date:'2026-11-26'});
 assert.equal(e.ctx.applyStaffAttendanceState({revision:2,attendanceState:{memberId:'m',date:'2026-11-26',day:null,entries:[]}},'m','2026-11-26'),true);assert.equal(e.ctx.management.data.entries.length,2);
});

test('다른 월의 최신화 뒤에도 현재 날짜의 저장 확인을 반영한다',async()=>{
 const e=environment();e.ctx.monthRevisions.set('2026-12',5);
 await e.ctx.writeAttendance('m','2026-11-26','출석',false,'both');
 assert.equal(e.records['2026-11-26:m'],'출석');
 assert.equal(e.ctx.management.data.entries.some(row=>row.id==='new'),true);
});
