const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),Store=require('../site/domain.js'),Reports=require('../site/program-report-model.js');
const admin=fs.readFileSync(require.resolve('../site/admin.js'),'utf8');
const selection=vm.runInNewContext(admin.slice(admin.indexOf('function programSelectionItems('),admin.indexOf('let showExcludedPrograms='))+';programSelectionItems');
test('새 선택에는 제외한 프로그램을 숨기고 기존 일정 수정과 명시적 복원 조회에는 유지한다',()=>{
 const items=[{id:'visible',name:'운영'},{id:'hidden',name:'기록 보관',selectionHidden:true}];
 assert.deepEqual(Array.from(selection(items),p=>p.id),['visible']);assert.deepEqual(Array.from(selection(items,'hidden'),p=>p.id),['visible','hidden']);assert.equal(selection(items,'',true).length,2);
});
test('프로그램 드롭다운에는 삭제된 커뮤니티 접두어 없이 프로그램명만 표시한다',()=>{
 const source=fs.readFileSync(require.resolve('../site/timetable.js'),'utf8');
 const ctx=vm.createContext({management:{list:()=>[{id:'p',name:'생활체육'}],communityName(){throw Error('이전 커뮤니티 표시를 사용하면 안 됨')}},programSelectionItems:selection,opts:(items,selected,label)=>items.map(label).join('|')});
 vm.runInContext(source.slice(source.indexOf('function programOptions('),source.indexOf('function timeFields(')),ctx);
 assert.equal(ctx.programOptions(''),'생활체육');
});
test('실적 조회에는 제외 항목 조회만 남기고 목록 제외·복원 버튼을 제공하지 않는다',()=>{
 const source=fs.readFileSync(require.resolve('../site/program-reports.js'),'utf8');
 const ctx=vm.createContext({date:'2026-11-26',programSelectionItems:selection,management:{data:{programs:[{id:'p',name:'활동'}]},programMatchesScope:()=>true},esc:String});
 vm.runInContext(source.slice(0,source.indexOf('function programReportWeeks(')),ctx);vm.runInContext("programReportState.programId='p'",ctx);
 const html=ctx.programReportFilters();assert.match(html,/programReportShowHidden/);assert.doesNotMatch(html,/programReportListToggle|<button[^>]*>목록에서 제외/);assert.match(html,/제외·복원은 프로그램 관리/);
});
test('등록 목록의 제외 항목은 보기 설정으로 복원할 수 있고 통합 실적 합계에는 계속 포함된다',()=>{
 const store=new Store(Store.seed(['대기실'],[{id:'m',name:'참여자',group:'대기실'}],[['10:00','11:30','보관할 활동','대기실','활동실','직원']],{}));
 store.data.programs[0].selectionHidden=true;
 store.data.entries=[{id:'e',programId:'program-1',scheduleId:'schedule-1',memberId:'m',name:'참여자',date:'2026-11-26',start:'10:00',end:'11:30',checked:true,staff:'직원',sync:'synced'}];
 const ctx=vm.createContext({management:store,showExcludedPrograms:false,programCatalogScope:'all',programCatalogSearch:'',programCatalogPageIndex:0,programAreaFilter:'',programStaffFilter:'',programStatusFilter:'',date:'2026-11-26',heading:()=>'',esc:String,opts:()=>'',programStaffQuickEditor:()=>''});
 vm.runInContext(admin.slice(admin.indexOf('function integratedProgramCatalog('),admin.indexOf('function programCatalogPage(')),ctx);
 assert.doesNotMatch(ctx.integratedProgramCatalog(),/<strong>보관할 활동<\/strong>/);ctx.showExcludedPrograms=true;const html=ctx.integratedProgramCatalog();assert.match(html,/<strong>보관할 활동<\/strong>/);assert.match(html,/목록에 다시 표시/);
 const r=Reports.buildAll(store,{'2026-11-26:m':'출석'},{from:'2026-11-26',to:'2026-11-26',today:'2026-11-26',scope:'all'});assert.equal(r.totals.present,1);assert.equal(r.rows.length,1);
});
