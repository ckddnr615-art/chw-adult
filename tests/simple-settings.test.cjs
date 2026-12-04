const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),Store=require('../site/domain.js');
const source=fs.readFileSync(require.resolve('../site/usability.js'),'utf8');
const choose=vm.runInNewContext(source.slice(source.indexOf('function scheduleEditDate('),source.indexOf('function programStaffQuickEditor('))+';scheduleEditDate');
const update=vm.runInNewContext(source.slice(source.indexOf('function updateScheduleStaff('),source.indexOf('function bindProgramStaffQuickEditors('))+';updateScheduleStaff');
test('간단 설정의 기본 적용일은 오늘이며 미래·종료 일정에서는 운영 기간을 벗어나지 않는다',()=>{
 const schedule={validFrom:'2026-10-01',validTo:'2026-12-31'};
 assert.equal(choose(schedule,'2026-11-27'),'2026-11-27');assert.equal(choose(schedule,'2026-09-01'),'2026-10-01');assert.equal(choose(schedule,'2027-01-01'),'2026-12-31');assert.equal(choose({...schedule,date:'2026-10-19'},'2026-11-27'),'2026-10-19');
});
test('담당자를 바꿨다가 원래 직원으로 되돌려 저장하면 일정과 명단을 불필요하게 나누지 않는다',()=>{
 const store=new Store(Store.seed(['대기실'],[{id:'p1',name:'참여자',group:'대기실'}],[['10:00','11:30','프로그램','대기실','활동실','직원']],{}));
 const schedule=store.find('schedules','schedule-1');schedule.validFrom='2026-10-01';schedule.validTo='2026-12-31';const staff=store.list('staff')[0].id,mapping=Object.fromEntries(schedule.weekdays.map(day=>[day,staff]));
 const before=JSON.stringify(store.data),saved=update(store,schedule.id,mapping,'2026-11-27');assert.equal(saved.id,schedule.id);assert.equal(JSON.stringify(store.data),before);
});
