const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),Store=require('../site/domain.js');
const layout=fs.readFileSync(require.resolve('../site/responsive-layout.js'),'utf8');
const plan=vm.runInNewContext(layout.slice(0,layout.indexOf('(function(){'))+';responsiveTablePlan');
test('모바일 카드가 rowspan으로 합쳐진 프로그램명·영역을 다음 일정에도 전달하고 열 라벨을 유지한다',()=>{
 const headers=['프로그램','영역','운영일','시간','직원','관리'];
 const cell=(text,rowSpan=1,safe=true)=>({text,rowSpan,safe});
 const result=plan(headers,[[cell('건강활동',2),cell('건강관리',2),cell('화'),cell('10:00'),cell('담당1'),cell('수정',2,false)],[cell('수'),cell('13:00'),cell('담당2')]]);
 assert.equal(result[1].context,'건강활동 · 건강관리');assert.deepEqual(Array.from(result[1].labels),['운영일','시간','직원']);assert.doesNotMatch(result[1].context,/수정/);
});
test('월별 출석부의 주간·하루 보기에서 실제 날짜 인덱스와 월 경계를 보존한다',()=>{
 const source=fs.readFileSync(require.resolve('../site/admin.js'),'utf8');
 const ctx=vm.createContext({date:'2026-11-26',ManagementStore:Store,registerDates:month=>Array.from({length:new Date(Number(month.slice(0,4)),Number(month.slice(5)),0).getDate()},(_,i)=>month+'-'+String(i+1).padStart(2,'0'))});
 vm.runInContext(source.slice(source.indexOf('let registerView='),source.indexOf('monthTable=function')),ctx);
 assert.deepEqual(Array.from(ctx.registerViewDates('2026-11','week')),['2026-11-23','2026-11-24','2026-11-25','2026-11-26','2026-11-27','2026-11-28','2026-11-29']);
 assert.deepEqual(Array.from(ctx.registerViewDates('2026-11','day')),['2026-11-26']);assert.equal(ctx.registerViewDates('2026-11','month').length,30);
 vm.runInContext("registerFocusDate='2026-11-01'",ctx);assert.deepEqual(Array.from(ctx.registerViewDates('2026-11','week')),['2026-11-01']);
 vm.runInContext("registerFocusDate='2026-12-31'",ctx);assert.deepEqual(Array.from(ctx.registerViewDates('2026-12','week')),['2026-12-28','2026-12-29','2026-12-30','2026-12-31']);
});
test('대기실 사진 선택은 70명 모두 페이지 구분 없이 표시하고 프로그램 선택은 8명씩 표시한다',()=>{
 const source=fs.readFileSync(require.resolve('../site/usability.js'),'utf8'),members=Array.from({length:70},(_,i)=>({id:'m'+i,name:'참여자 '+i}));let markup='';
 const ctx=vm.createContext({management:{list:()=>members,memberGroupAt:()=> 'room',communityName:()=> '401호'},date:'2026-11-26',matchMedia:()=>({matches:true}),publicProgramRoster:()=>({members}),replaceKioskDialog:s=>markup=s,esc:String,photoMarkup:()=>'',kioskPhotoCheckinLabel:()=>'',hydratePhotos(){},$:(s)=>({focus(){},querySelectorAll:()=>[],querySelector:()=>({focus(){}})}),document:{querySelectorAll:()=>[]}});
 vm.runInContext(source.slice(source.indexOf('function showKioskPhotoPicker('),source.indexOf('function openPublicCheckin(')),ctx);
 ctx.showKioskPhotoPicker(null,0,'room');assert.equal((markup.match(/data-kiosk-person=/g)||[]).length,70);assert.doesNotMatch(markup,/nextPhotos|previousPhotos/);
 ctx.showKioskPhotoPicker({program:{name:'프로그램'}},0);assert.equal((markup.match(/data-kiosk-person=/g)||[]).length,8);assert.match(markup,/nextPhotos/);
});
