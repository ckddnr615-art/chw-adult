const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const context=vm.createContext({});vm.runInContext(fs.readFileSync(require.resolve('../site/attendance-calendar.js'),'utf8'),context);
test('달력은 기간 휴관·공휴일·첫째 수요일 오후를 구분하며 삭제한 휴관은 제외한다',()=>{
 const store={holidays:{'2026-09-25':'추석'},data:{closures:[{date:'2026-09-14',endDate:'2026-09-16',name:'기관 교육'},{date:'2026-09-17',name:'삭제된 휴관',active:false}]},afternoonClosed:day=>day==='2026-09-02'};
 const result=context.attendanceCalendarDays('2026-09',store,'2026-11-26','2026-09-14');
 assert.equal(result.offset,2);assert.equal(result.days.length,30);
 assert.equal(result.days[13].closures[0],'기관 교육');assert.equal(result.days[15].closures[0],'기관 교육');assert.equal(result.days[16].closures.length,0);assert.equal(result.days[24].holiday,'추석');assert.equal(result.days[1].afternoon,true);assert.equal(result.days[13].selected,true);
});
test('윤년·연말·미래일 선택을 처리하고 휴일을 선택 불가로 막지 않는다',()=>{
 const store={holidays:{'2028-02-29':'휴일'},data:{closures:[]},afternoonClosed:()=>false};
 const result=context.attendanceCalendarDays('2028-02',store,'2028-02-29','2028-02-29');assert.equal(result.days.length,29);assert.equal(result.days[28].disabled,false);assert.equal(result.days[28].today,true);
 assert.equal(context.attendanceCalendarDays('2028-03',store,'2028-02-29','2028-02-29').days[0].disabled,false);
});
