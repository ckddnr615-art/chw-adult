const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=file=>fs.readFileSync(require.resolve('../site/'+file+'.js'),'utf8');
test('출결 공지와 월간 일정 분리, 관리자 시트 바로가기',()=>{
 const notes=[
  {id:'one',date:'2026-12-08',text:'일반 일정'},
  {id:'two',date:'2026-12-08',kind:'attendanceNotice',deadline:'2026-12-10',text:'제출 기한'},
  {id:'three',date:'2026-12-08',kind:'attendanceNotice',active:false,text:'게시 종료'}
 ];
 const analytics=source('analytics');
 const ctx=vm.createContext({management:{data:{calendarNotes:notes}},esc:String,team:{authenticated:true,attendanceSheetId:'sheet_1'}});
 vm.runInContext(analytics.slice(analytics.indexOf('function attendanceSheetLink(')),ctx);
 vm.runInContext(analytics.slice(analytics.indexOf('function calendarEntries('),analytics.indexOf('function calendarEntryLabel(')),ctx);
 assert.match(ctx.attendanceNoticeBoard(),/제출 기한/);
 assert.doesNotMatch(ctx.attendanceNoticeBoard(),/일반 일정|게시 종료/);
 assert.equal(ctx.calendarEntries('2026-12-08').length,1);
 assert.match(ctx.attendanceSheetLink(),/spreadsheets\/d\/sheet_1\/edit/);
 ctx.team.authenticated=false;
 assert.doesNotMatch(ctx.attendanceSheetLink(),/sheet_1/);
});
test('같은 프로그램의 화요일과 금요일에 배정한 직원만 표시',()=>{
 const schedule={id:'tue',reportAssignmentMode:'participant'};
 const enrollments=[
  {scheduleId:'tue',memberId:'m1',from:'2026-12-01',reportStaffId:'A'},
  {scheduleId:'tue',memberId:'m2',from:'2026-12-01',reportStaffId:'B'},
  {scheduleId:'fri',memberId:'m3',from:'2026-12-01',reportStaffId:'C'}
 ];
 const ctx=vm.createContext({management:{data:{enrollments},reportOwnerFor:(s,m)=>enrollments.find(e=>e.scheduleId===s.id&&e.memberId===m).reportStaffId,staffNames:ids=>ids.join(' · ')}});
 const js=source('timetable');
 vm.runInContext(js.slice(js.indexOf('function scheduledStaffLabel('),js.indexOf('function occurrenceCard(')),ctx);
 assert.equal(ctx.scheduledStaffLabel(schedule,'2026-12-08'),'A · B');
 assert.equal(ctx.scheduledStaffLabel({...schedule,id:'fri'},'2026-12-11'),'C');
});
