const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto'),zlib=require('node:zlib');

test('직원 출결은 저장 후 당일 이용인 자료만 응답하고 설치된 실적 처리 작업에 전송을 맡긴다',()=>{
 const e=environment();e.login();e.call('/api/team/initialize',{management:e.model().data,records:{}});
 e.context.sharedCanDeferReports_=()=>true;e.context.sharedFlushMonth_=()=>{throw Error('저장 응답 전에 시트 전송을 기다리면 안 됨')};
 const input={memberId:'person-1',date:'2026-10-29',status:'출석',participation:'both',deferReports:true,refreshPrograms:true,requestId:crypto.randomUUID()};
 const saved=e.call('/api/team/attendance',input);assert.equal(saved.status,200);assert.equal(saved.body.attendanceState.memberId,'person-1');assert.equal(saved.body.attendanceState.entries.length,1);assert.equal(saved.body.attendanceState.entries[0].checked,true);assert.equal(saved.body.reportReceipt.pending,1);assert.equal(e.sheets.has('검증 실적'),false);
 const replay=e.call('/api/team/attendance',input);assert.equal(replay.body.replayed,true);assert.equal(replay.body.attendanceState.entries.length,1);
 e.logout();const publicResponse=e.call('/api/team/checkin',{memberId:'person-1',requestId:crypto.randomUUID()});assert.equal(publicResponse.body.attendanceState,undefined);
});

test('시작일을 앞당긴 뒤 동일 출결을 다시 확인하면 새로 유효해진 프로그램 실적을 연결한다',()=>{
 const e=environment();e.login();const model=e.model();model.data.schedules[0].validFrom='2026-11-01';e.call('/api/team/initialize',{management:model.data,records:{}});e.context.sharedCanDeferReports_=()=>true;
 const input={memberId:'person-1',date:'2026-10-29',status:'출석',participation:'both',deferReports:true,refreshPrograms:true};
 const first=e.call('/api/team/attendance',{...input,requestId:crypto.randomUUID()});assert.equal(first.body.reportReceipt.noSchedule,true);
 const state=e.call('/api/team/state',{},'GET').body,before=state.config.schedules[0],after={...before,validFrom:'2026-10-01'};
 assert.equal(e.call('/api/team/config',{changes:[{type:'schedules',id:before.id,before,after}]}).status,200);
 const repaired=e.call('/api/team/attendance',{...input,expectedStatus:'출석',expectedParticipation:'both',requestId:crypto.randomUUID()});assert.equal(repaired.status,200);assert.equal(repaired.body.generated,1);assert.equal(repaired.body.attendanceState.entries.filter(e=>e.checked).length,1);
 const again=e.call('/api/team/attendance',{...input,requestId:crypto.randomUUID()});assert.equal(again.body.generated,0);assert.equal(again.body.attendanceState.entries.length,1);
 const saved=e.call('/api/team/state?month=2026-10',{},'GET').body,reportStore=new e.context.ManagementStore({...saved.config,days:saved.days,entries:saved.entries}),Reports=require('../site/program-report-model.js');
 assert.equal(Reports.buildAll(reportStore,saved.records,{from:'2026-10-01',to:'2026-10-31',today:'2026-10-29',scope:'all'}).totals.present,1);
 assert.equal(Reports.buildAll(reportStore,saved.records,{from:'2026-11-01',to:'2026-11-30',today:'2026-11-26',scope:'all'}).totals.present,0);
});

test('프로그램 목록 제외·복원은 공유되며 출결·실적·운영 일정과 시트 기록은 유지된다',()=>{
 const e=environment();e.login();e.call('/api/team/initialize',{management:e.model().data,records:{}});
 e.call('/api/team/checkin',{memberId:'person-1',requestId:crypto.randomUUID()});
 const before=e.call('/api/team/state',{},'GET').body,program=before.config.programs[0],sheet=JSON.stringify(e.sheets.get('검증 실적').rows);
 const hidden={...program,selectionHidden:true},saved=e.call('/api/team/config',{changes:[{type:'programs',id:program.id,before:program,after:hidden}]});
 assert.equal(saved.status,200);assert.equal(saved.body.reconcile,false);
 let after=e.call('/api/team/state',{},'GET').body;assert.equal(after.config.programs[0].selectionHidden,true);assert.deepEqual(after.records,before.records);assert.deepEqual(after.entries,before.entries);assert.deepEqual(after.config.schedules,before.config.schedules);assert.deepEqual(after.config.enrollments,before.config.enrollments);assert.equal(JSON.stringify(e.sheets.get('검증 실적').rows),sheet);
 e.logout();const kiosk=e.call('/api/team/bootstrap',{},'GET').body;assert.equal(kiosk.config.programs.length,1);assert.equal(kiosk.records['2026-10-29:person-1'],'출석');
 e.login();assert.equal(e.call('/api/team/state',{},'GET').body.config.programs[0].selectionHidden,true);
 assert.equal(e.call('/api/team/config',{changes:[{type:'programs',id:program.id,before:hidden,after:{...hidden,selectionHidden:false}}]}).status,200);
 after=e.call('/api/team/state',{},'GET').body;assert.equal(after.config.programs[0].selectionHidden,false);assert.deepEqual(after.entries,before.entries);assert.equal(JSON.stringify(e.sheets.get('검증 실적').rows),sheet);
});

test('버전별 압축 읽기 캐시는 시트 재조회를 줄이고 읽은 객체의 변경을 격리한다',()=>{
 const e=environment(),book=e.context.SpreadsheetApp.openById('test-book');
 const first=e.context.sharedWrite_(book,'CACHE',null,{name:'이전'});
 const sheet=e.sheets.get(first.sheet),range=sheet.getRange.bind(sheet);let reads=0;
 sheet.getRange=(...args)=>{reads++;return range(...args)};
 const changed=e.context.sharedRead_(book,first,null);changed.name='저장되지 않은 수정';
 assert.equal(e.context.sharedRead_(book,first,null).name,'이전');assert.equal(reads,0);
 const second=e.context.sharedWrite_(book,'CACHE',first,{name:'최신'});
 assert.equal(e.context.sharedRead_(book,second,null).name,'최신');assert.equal(e.context.sharedRead_(book,first,null).name,'이전');
});

test('읽기 캐시 손상·장애는 검증된 시트 원본으로 복구한다',()=>{
 const e=environment(),book=e.context.SpreadsheetApp.openById('test-book'),descriptor=e.context.sharedWrite_(book,'CACHE',null,{value:7});
 e.context.CacheService.getScriptCache=()=>({get:()=> 'corrupt',put(){throw Error('quota')}});
 assert.equal(e.context.sharedRead_(book,descriptor,null).value,7);
 e.context.CacheService.getScriptCache=()=>({get(){throw Error('unavailable')},put(){throw Error('unavailable')}});
 assert.equal(e.context.sharedRead_(book,descriptor,null).value,7);
});

test('연결 페이지 선조회는 공개 권한으로만 전달하고 HTML 삽입 문자열을 이스케이프한다',()=>{
 const e=environment();e.login();const model=e.model();model.data.programs[0].name='</script><script>unsafe</script>';e.call('/api/team/initialize',{management:model.data,records:{}});
 let template;
 e.context.HtmlService={XFrameOptionsMode:{ALLOWALL:1},createHtmlOutput:text=>({text}),createTemplateFromFile(){template={evaluate:()=>({setTitle(){return this},setXFrameOptionsMode(){return this}})};return template}};
 e.context.doGet({parameter:{mode:'bridge',origin:'https://test.pages.dev',channel:crypto.randomUUID(),bootstrap:'1'}});
 const data=JSON.parse(template.bootstrapJson);assert.equal(data.body.team.authenticated,false);assert.equal(data.body.scope,'today');assert.equal(data.body.config.staff.length,0);assert.doesNotMatch(template.bootstrapJson,/<script|<\/script/);
 e.context.doGet({parameter:{mode:'bridge',origin:'https://test.pages.dev',channel:crypto.randomUUID()}});assert.equal(template.bootstrapJson,'null');
});
test('Apps Script 서버 파일은 논리 대입 문법과 최신 내장 메서드에 의존하지 않는다',()=>{
 const dir=require('node:path').join(__dirname,'../apps-script');
 for(const name of fs.readdirSync(dir).filter(n=>n.endsWith('.gs'))){const source=fs.readFileSync(require('node:path').join(dir,name),'utf8');assert.doesNotMatch(source,/\|\|=|&&=|\?\?=|Object\.hasOwn\(|\.at\(/,name);new vm.Script(source,{filename:name})}
 const e=environment();vm.runInContext('Object.hasOwn=undefined;Array.prototype.at=undefined;',e.context);
 const model=e.model();assert.equal(model.memberGroupAt(model.data.members[0],'2026-10-29'),'community-1');assert.equal(model.caseManagerAt(model.data.members[0].id,'2026-10-29'),'');assert.equal(model.programEnabled('program-1','2026-10-29'),true);
});
function environment(){
 const sheets=new Map(),cache=new Map(),files=new Map(),props=new Map([['SPREADSHEET_ID','test-book'],['STAFF_PASSWORD','test-password-123'],['SITE_ORIGINS','["https://test.pages.dev"]'],['HOLIDAY_API_KEY','test-only-holiday-key'],['SHEET_TAB_MAP','{"community-1":"검증 실적"}'],['PHOTOS_FOLDER_ID','private-test-folder']]);let failNext=false;
 class Sheet{
  constructor(name){this.name=name;this.rows=[];this.id=sheets.size+1}
  getSheetId(){return this.id}setName(name){if(sheets.has(name)&&sheets.get(name)!==this)throw Error('Duplicate sheet');sheets.delete(this.name);this.name=name;sheets.set(name,this);return this}
  getName(){return this.name}getLastColumn(){return Math.max(0,...this.rows.map(row=>row.length))}getLastRow(){return this.rows.length}getMaxRows(){return 10000}hideSheet(){}appendRow(row){this.rows.push(row)}insertRowsAfter(){}
  getRange(row,col,height=1,width=1){const sheet=this;return {sort(specs){const range=sheet.rows.slice(row-1,row-1+height);range.sort((a,b)=>{for(const spec of specs){const x=String(a[spec.column-1]??''),y=String(b[spec.column-1]??'');const cmp=!x&&y?1:x&&!y?-1:x.localeCompare(y,'ko');if(cmp)return spec.ascending?cmp:-cmp}return 0});sheet.rows.splice(row-1,height,...range);return this},getValue(){return sheet.rows[row-1]?.[col-1]||''},getValues(){return Array.from({length:height},(_,i)=>Array.from({length:width},(_,j)=>sheet.rows[row+i-1]?.[col+j-1]??''))},getDisplayValues(){return this.getValues().map(r=>r.map(String))},getFormulas(){return this.getValues().map(r=>r.map(v=>typeof v==='string'&&v.startsWith('=')?v:''))},setNumberFormat(){return this},setValue(v){return this.setValues([[v]])},setValues(values){if(failNext&&sheet.name.includes('_M_')){failNext=false;throw Error('모의 저장 실패')}values.forEach((r,i)=>r.forEach((v,j)=>{sheet.rows[row+i-1]??=[];sheet.rows[row+i-1][col+j-1]=v}));return this},clearContent(){return this.setValues(Array.from({length:height},()=>Array(width).fill('')))}}}
 }
 const book={getSheetByName:n=>sheets.get(n),getSheets:()=>[...sheets.values()],insertSheet:n=>{const sheet=new Sheet(n);sheets.set(n,sheet);return sheet}};
 function blob(data,type){const buffer=typeof data==='string'?Buffer.from(data):Buffer.from(data);return {getBytes:()=>[...buffer],getDataAsString:()=>buffer.toString('utf8'),getContentType:()=>type}}
 const context=vm.createContext({console,SpreadsheetApp:{openById:()=>book,flush(){}},PropertiesService:{getScriptProperties:()=>({getProperty:n=>props.get(n)||null,setProperty:(n,v)=>props.set(n,v)})},CacheService:{getScriptCache:()=>({get:n=>cache.get(n)||null,put:(n,v)=>cache.set(n,v),remove:n=>cache.delete(n)})},LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},Utilities:{getUuid:()=>crypto.randomUUID(),formatDate:()=> '2026-10-29',DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'utf8'},computeDigest:(a,v)=>[...crypto.createHash('sha256').update(typeof v==='string'?v:Buffer.from(v)).digest()],base64Encode:b=>Buffer.from(b).toString('base64'),base64Decode:s=>[...Buffer.from(s,'base64')],newBlob:blob,gzip:b=>{if(!b.getContentType())throw Error('Blob content type must not be null');return blob(zlib.gzipSync(Buffer.from(b.getBytes())),'application/x-gzip')},ungzip:b=>{if(!b.getContentType())throw Error('Blob content type must not be null');assert.equal(b.getContentType(),'application/x-gzip');return blob(zlib.gunzipSync(Buffer.from(b.getBytes())),'application/json')}},UrlFetchApp:{fetch:()=>({getResponseCode:()=>200,getContentText:()=>JSON.stringify({response:{header:{resultCode:'00'},body:{totalCount:1,items:{item:{locdate:20260101,isHoliday:'Y',dateName:'신정'}}}}})})},DriveApp:{getFolderById:()=>({createFile:b=>{const id=crypto.randomUUID();files.set(id,b);return {getId:()=>id}}}),getFileById:id=>({getBlob:()=>files.get(id)})}});
 for(const name of ['Domain.gs','ReportProjection.gs','Holidays.gs','ReportWriter.gs','SharedServer.gs'])vm.runInContext(fs.readFileSync(require.resolve('../apps-script/'+name),'utf8'),context,{filename:name});
 const channel=crypto.randomUUID();let token='';const call=(path,input={},method='POST',origin='https://test.pages.dev')=>JSON.parse(JSON.stringify(context.sharedRpc({path,input,method,token},origin,channel)));
 const login=()=>{const r=call('/api/integration-login',{password:'test-password-123'});assert.equal(r.status,200);token=r.body.token};
 const model=()=>{const Store=context.ManagementStore;return new Store(Store.seed(['검증 소속'],[{id:'person-1',name:'검증 이용인',group:'검증 소속'}],[['10:00','11:30','첫 활동','검증 소속','실','직원1']],{}))};
 return {call,login,model,sheets,files,props,context,fail:()=>{failNext=true},logout:()=>{call('/api/integration-logout');token=''}};
}
test('저장 자료를 복원할 때 gzip 콘텐츠 유형을 지정하고 기존 한글 자료를 그대로 읽는다',()=>{
 const e=environment(),book=e.context.SpreadsheetApp.openById('test-book'),data={name:'충현복지관',count:0,active:false,labels:['출석','결석']};
 const descriptor=e.context.sharedWrite_(book,'TEST',null,data);
 assert.deepEqual(JSON.parse(JSON.stringify(e.context.sharedRead_(book,descriptor,null))),data);
 assert.equal(e.sheets.size,1);
});
test('웹앱 초기 설정 오류는 주소 설정과 HTML 파일 오류를 구분하고 HTML을 이스케이프한다',()=>{
 const e=environment();e.context.HtmlService={createHtmlOutput:text=>({text}),createTemplateFromFile:()=>{throw Error('Missing <Bridge>')}};
 const input={parameter:{mode:'bridge',origin:'https://test.pages.dev',channel:'diagnostic-valid-channel-20261030'}};
 e.props.set('SITE_ORIGINS','https://test.pages.dev');assert.match(e.context.doGet(input).text,/오류 위치: 허용 사이트 설정/);
 e.props.set('SITE_ORIGINS','["https://test.pages.dev"]');const result=e.context.doGet(input).text;assert.match(result,/Bridge.html 파일 불러오기/);assert.match(result,/Missing &lt;Bridge&gt;/);assert.doesNotMatch(result,/<Bridge>/);
});
test('Google 공동 저장은 허용 사이트와 직원 인증을 검사한다',()=>{const e=environment();assert.equal(e.call('/api/team/status',{},'GET','https://evil.test').status,403);assert.equal(e.call('/api/team/config',{changes:[]}).status,401);assert.equal(e.call('/api/integration-login',{password:'wrong'}).status,401);e.login();assert.equal(e.call('/api/team/status',{},'GET').body.authenticated,true);e.logout();assert.equal(e.call('/api/team/status',{},'GET').body.authenticated,false)});
test('정적 사이트 출석은 공유 저장·영역 중복 제거·담당자·취소까지 이어진다',()=>{const e=environment();e.login();const model=e.model(),staff=model.save('staff','',{name:'오후직원'},'2026-10-29'),program=model.save('programs','',{name:'두번째 활동',areaId:'area-1',facilitatorIds:[staff.id]},'2026-10-29');model.save('schedules','',{programId:program.id,communityId:'community-1',start:'13:00',end:'14:30',location:'실',weekdays:[1,2,3,4,5],facilitatorIds:[staff.id],audienceMode:'community'},'2026-10-29');assert.equal(e.call('/api/team/initialize',{management:model.data,records:{}}).status,200);
 const command={memberId:'person-1',requestId:crypto.randomUUID()};assert.equal(e.call('/api/team/checkin',command).status,200);assert.equal(e.call('/api/team/checkin',command).body.replayed,true);let state=e.call('/api/team/state?month=2026-10&since=0',{},'GET').body;assert.equal(state.records['2026-10-29:person-1'],'출석');assert.equal(state.entries.filter(r=>r.checked).length,2);let sheet=e.sheets.get('검증 실적');assert.equal(sheet.getLastRow(),2);assert.equal(sheet.rows[1][11],'직원1');assert.equal(sheet.rows[1][7],'신체적 건강');assert.equal(e.call('/api/team/attendance',{memberId:'person-1',date:'2026-10-29',status:'결석',requestId:crypto.randomUUID()}).status,200);assert.equal(sheet.rows[1][0],'');state=e.call('/api/team/state?month=2026-10',{},'GET').body;assert.equal(state.entries.some(r=>r.checked),false);
});
test('저장 중 실패하면 이전 월 자료 포인터가 유지되고 같은 요청 재시도로 복구한다',()=>{const e=environment();e.login();e.call('/api/team/initialize',{management:e.model().data,records:{}});const command={memberId:'person-1',requestId:crypto.randomUUID()};e.fail();assert.equal(e.call('/api/team/checkin',command).status,500);assert.equal(e.call('/api/team/state?month=2026-10',{},'GET').body.records['2026-10-29:person-1'],undefined);assert.equal(e.call('/api/team/checkin',command).status,200);assert.equal(e.call('/api/team/state?month=2026-10',{},'GET').body.records['2026-10-29:person-1'],'출석')});
test('같은 항목 동시 수정은 덮어쓰지 않고 충돌로 반환한다',()=>{const e=environment();e.login();const model=e.model();e.call('/api/team/initialize',{management:model.data,records:{}});const before=JSON.parse(JSON.stringify(model.data.communities[0])),after={...before,name:'새 소속'};assert.equal(e.call('/api/team/config',{changes:[{type:'communities',id:before.id,before,after}]}).status,200);assert.equal(e.call('/api/team/config',{changes:[{type:'communities',id:before.id,before,after:{...before,name:'다른 변경'}}]}).status,409)});
test('사진 저장 기준의 속성 순서가 바뀌어도 같은 참여자 자료를 다른 직원 수정으로 판정하지 않는다',()=>{
 const e=environment();e.login();const model=e.model();e.call('/api/team/initialize',{management:model.data,records:{}});
 function reorder(value){if(Array.isArray(value))return value.map(reorder);if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).reverse().map(k=>[k,reorder(value[k])]));return value}
 const before=reorder(model.data.members[0]),after={...before,photo:{id:'test-photo',url:'/api/team/photos/test-photo/v1',bytes:12000,x:50,y:50,zoom:1,cropVersion:2}};
 assert.equal(e.call('/api/team/config',{changes:[{type:'members',id:before.id,before,after}]}).status,200);
 const state=e.call('/api/team/state?month=2026-10',{},'GET').body;assert.equal(state.config.members[0].photo.id,'test-photo');
});
test('설정 저장 응답을 놓쳐 같은 요청을 반복해도 자기 수정 충돌이나 추가 쓰기가 생기지 않는다',()=>{
 const e=environment();e.login();const model=e.model();e.call('/api/team/initialize',{management:model.data,records:{}});
 const before=JSON.parse(JSON.stringify(model.data.communities[0])),after={...before,name:'재전송 검증 소속'},request={changes:[{type:'communities',id:before.id,before,after}]};
 assert.equal(e.call('/api/team/config',request).status,200);const revision=e.call('/api/team/state?month=2026-10',{},'GET').body.revision;
 assert.equal(e.call('/api/team/config',request).status,200);assert.equal(e.call('/api/team/state?month=2026-10',{},'GET').body.revision,revision);
});
test('Drive 사진은 공개 파일 URL 대신 저장 API로 전달하며 반복 업로드는 재사용한다',()=>{const e=environment();e.login();const id=crypto.randomUUID(),dataUrl='data:image/jpeg;base64,'+Buffer.from([255,216,255,217]).toString('base64'),first=e.call('/api/team/photo',{id,dataUrl});assert.equal(first.status,200);const second=e.call('/api/team/photo',{id,dataUrl});assert.equal(second.body.url,first.body.url);assert.equal(e.files.size,1);const get=e.call(first.body.url,{},'GET');assert.equal(get.mime,'image/jpeg');assert.equal(get.binary,dataUrl.split(',')[1])});
function enableSharedDrive(e){
 const created=[],reads=[];let status=200;
 e.context.Drive={Files:{create(metadata,blob,options){assert.equal(options.supportsAllDrives,true);assert.equal(options.fields,'id');const id=crypto.randomUUID();created.push({metadata,options,id});e.files.set(id,blob);return {id}}}};
 e.context.ScriptApp={getOAuthToken:()=> 'private-test-only-token'};
 e.context.UrlFetchApp.fetch=(url,options)=>{
  const match=/^https:\/\/www\.googleapis\.com\/drive\/v3\/files\/([^?]+)\?alt=media&supportsAllDrives=true$/.exec(url);assert.ok(match);assert.equal(options.headers.Authorization,'Bearer private-test-only-token');assert.equal(options.followRedirects,false);
  const id=decodeURIComponent(match[1]);reads.push(id);return {getResponseCode:()=>status,getBlob:()=>e.files.get(id),getContentText:()=> 'private failure body'};
 };
 e.context.DriveApp={getFolderById(){throw Error('Must use shared-drive API')},getFileById(){throw Error('Must use shared-drive API')}};
 return {created,reads,setStatus:v=>{status=v}};
}
test('공유 드라이브 지정 폴더에 비공개 축소본을 저장하고 중복 전송을 재사용한다',()=>{
 const e=environment(),drive=enableSharedDrive(e),id=crypto.randomUUID(),dataUrl='data:image/jpeg;base64,/9j/2Q==';e.props.set('PHOTOS_FOLDER_ID','institution-shared-folder');
 assert.equal(e.call('/api/team/photo',{id,dataUrl}).status,401);assert.equal(drive.created.length,0);
 e.login();const first=e.call('/api/team/photo',{id,dataUrl});assert.equal(first.status,200);assert.equal(drive.created.length,1);assert.deepEqual(Array.from(drive.created[0].metadata.parents),['institution-shared-folder']);assert.equal(drive.created[0].metadata.mimeType,'image/jpeg');assert.equal(drive.created[0].metadata.permissions,undefined);
 assert.equal(e.call('/api/team/photo',{id,dataUrl}).body.url,first.body.url);assert.equal(drive.created.length,1);assert.equal(e.call(first.body.url,{},'GET').binary,'/9j/2Q==');
});
test('공유 드라이브 전환 뒤에도 기존 사진 파일 ID를 유지하고 새 사진만 새 폴더에 저장한다',()=>{
 const e=environment();e.login();const old=e.call('/api/team/photo',{id:crypto.randomUUID(),dataUrl:'data:image/jpeg;base64,/9j/2Q=='}),oldId=[...e.files.keys()][0];
 const drive=enableSharedDrive(e);e.props.set('PHOTOS_FOLDER_ID','new-shared-folder');assert.equal(e.call(old.body.url,{},'GET').binary,'/9j/2Q==');assert.equal(drive.reads[0],oldId);
 assert.equal(e.call('/api/team/photo',{id:crypto.randomUUID(),dataUrl:'data:image/jpeg;base64,/9j/2Q=='}).status,200);assert.equal(drive.created.length,1);assert.equal(drive.created[0].metadata.parents[0],'new-shared-folder');assert.equal(e.files.has(oldId),true);assert.equal(e.files.size,2);
});
test('공유 사진 접근 권한 오류는 OAuth 토큰과 응답 본문을 노출하지 않는다',()=>{
 const e=environment(),drive=enableSharedDrive(e);e.login();const photo=e.call('/api/team/photo',{id:crypto.randomUUID(),dataUrl:'data:image/jpeg;base64,/9j/2Q=='});drive.setStatus(403);
 const response=e.call(photo.body.url,{},'GET');assert.equal(response.status,500);assert.match(response.body.error,/접근 권한.*HTTP 403/);assert.doesNotMatch(JSON.stringify(response),/private-test-only-token|private failure body/);
});
test('기존 자료 초기화 덮어쓰기와 관리자 미인증 출결 정정을 차단한다',()=>{const e=environment();e.login();e.call('/api/team/initialize',{management:e.model().data,records:{}});assert.equal(e.call('/api/team/initialize',{management:e.model().data,records:{}}).status,409);e.logout();assert.equal(e.call('/api/team/attendance',{memberId:'person-1',date:'2026-10-29',status:'결석',requestId:crypto.randomUUID()}).status,401)});
test('공개 출석 응답은 숨긴 상세 실적 대신 실제 시트 저장 건수를 반환한다',()=>{
 const e=environment();e.login();e.call('/api/team/initialize',{management:e.model().data,records:{}});e.logout();
 const request={memberId:'person-1',requestId:crypto.randomUUID()},result=e.call('/api/team/checkin',request);
 assert.deepEqual(result.body.reportReceipt,{areaCount:1,synced:1,pending:0,failed:0,mappingMissing:false,noSchedule:false});
 assert.deepEqual(e.call('/api/team/state?month=2026-10',{},'GET').body.entries,[]);
 assert.deepEqual(e.call('/api/team/checkin',request).body.reportReceipt,result.body.reportReceipt);
});
test('실적 탭 미설정은 출석을 보존하고 연결 복구 뒤 재전송으로 기존 실적을 저장한다',()=>{
 const e=environment();e.props.delete('SHEET_TAB_MAP');e.login();e.call('/api/team/initialize',{management:e.model().data,records:{}});
 const request={memberId:'person-1',requestId:crypto.randomUUID()},result=e.call('/api/team/checkin',request);
 assert.equal(result.body.reportReceipt.mappingMissing,true);assert.equal(result.body.reportReceipt.pending,1);assert.equal(result.body.reportReceipt.synced,0);
 assert.equal(e.call('/api/team/state?month=2026-10',{},'GET').body.records['2026-10-29:person-1'],'출석');
 e.props.set('SHEET_TAB_MAP','{"community-1":"검증 실적"}');assert.equal(e.call('/api/team/sync').status,200);
 assert.equal(e.sheets.get('검증 실적').rows[1][0],'검증 이용인');assert.equal(e.call('/api/team/checkin',request).body.reportReceipt.synced,1);
});
test('프로그램 미배정과 시트 쓰기 실패를 출석 성공 뒤 별도로 구분한다',()=>{
 const e=environment();e.login();const model=e.model();model.data.schedules=[];e.call('/api/team/initialize',{management:model.data,records:{}});
 const result=e.call('/api/team/checkin',{memberId:'person-1',requestId:crypto.randomUUID()});assert.equal(result.body.reportReceipt.noSchedule,true);assert.equal(result.body.reportReceipt.synced,0);
 const other=environment();other.login();other.call('/api/team/initialize',{management:other.model().data,records:{}});other.context.writeProjectedPerformance_=()=>{throw Error('모의 시트 쓰기 실패')};
 const failed=other.call('/api/team/checkin',{memberId:'person-1',requestId:crypto.randomUUID()});assert.equal(failed.body.reportReceipt.failed,1);assert.equal(failed.body.reportReceipt.synced,0);
});
test('실적 연결 준비는 실제 소속 ID로 탭을 생성하고 보관된 대기 실적을 전송할 수 있다',()=>{
 const e=environment();e.props.delete('SHEET_TAB_MAP');e.login();const model=e.model();e.call('/api/team/initialize',{management:model.data,records:{}});e.call('/api/team/checkin',{memberId:'person-1',requestId:crypto.randomUUID()});
 const result=e.context.configurePerformanceSheets_('test-book');assert.equal(result.queued,1);assert.equal(result.mapping[0].tab,'검증 소속 실적 기록');assert.equal(JSON.parse(e.props.get('SHEET_TAB_MAP'))['community-1'],'검증 소속 실적 기록');
 assert.equal(e.sheets.get('검증 소속 실적 기록').rows[0][11],'담당자');e.call('/api/team/sync');assert.equal(e.sheets.get('검증 소속 실적 기록').rows[1][0],'검증 이용인');
 assert.equal(e.context.configurePerformanceSheets_('test-book').queued,0);assert.equal(e.sheets.get('검증 소속 실적 기록').getLastRow(),2);
});
test('실적 연결 준비는 다른 시트와 미초기화 자료 또는 기존 열이 다른 탭을 변경하지 않는다',()=>{
 const e=environment();assert.throws(()=>e.context.configurePerformanceSheets_('wrong-book'),/SPREADSHEET_ID/);assert.throws(()=>e.context.configurePerformanceSheets_('test-book'),/공동 자료가 없습니다/);
 e.login();const model=e.model();model.save('communities','',{name:'두번째 소속'},'2026-10-29');e.call('/api/team/initialize',{management:model.data,records:{}});e.props.set('SHEET_TAB_MAP','{"community-1":"정상 탭"}');
 const book=e.context.SpreadsheetApp.openById('test-book'),bad=book.insertSheet('두번째 소속 실적 기록');bad.appendRow(['수기 자료']);
 assert.throws(()=>e.context.configurePerformanceSheets_('test-book'),/기존 열 배치/);assert.equal(e.sheets.has('정상 탭'),false);assert.equal(bad.rows[0][0],'수기 자료');assert.equal(e.props.get('SHEET_TAB_MAP'),'{"community-1":"정상 탭"}');
});
test('소속 이름 변경은 같은 시트 탭을 바꾸고 기존 행·수기 자료·취소 연결을 유지한다',()=>{
 const e=environment();e.login();const model=e.model();e.call('/api/team/initialize',{management:model.data,records:{}});e.call('/api/team/checkin',{memberId:'person-1',requestId:crypto.randomUUID()});
 const sheet=e.sheets.get('검증 실적'),sheetId=sheet.getSheetId();sheet.getRange(2,2).setValue('수기 내용');const before=JSON.parse(JSON.stringify(model.data.communities[0])),after={...before,name:'새 이름'};
 const request={changes:[{type:'communities',id:before.id,before,after}]};assert.equal(e.call('/api/team/config',request).status,200);
 assert.equal(e.sheets.has('검증 실적'),false);assert.equal(e.sheets.get('새 이름 실적 기록').getSheetId(),sheetId);assert.equal(sheet.rows[1][1],'수기 내용');assert.equal(sheet.rows[1][0],'검증 이용인');
 assert.equal(e.call('/api/team/config',request).body.replayed,true);
 assert.equal(e.call('/api/team/attendance',{memberId:'person-1',date:'2026-10-29',status:'결석',requestId:crypto.randomUUID()}).body.reportReceipt.failed,0);assert.equal(sheet.rows[1][0],'');assert.equal(sheet.rows[1][1],'수기 내용');
});
test('중복 탭 이름은 기존 소속과 실적을 변경하지 않고 거절한다',()=>{
 const e=environment();e.login();const model=e.model();e.call('/api/team/initialize',{management:model.data,records:{}});e.call('/api/team/checkin',{memberId:'person-1',requestId:crypto.randomUUID()});e.context.SpreadsheetApp.openById('test-book').insertSheet('이미 있는 소속 실적 기록');
 const before=JSON.parse(JSON.stringify(model.data.communities[0]));const response=e.call('/api/team/config',{changes:[{type:'communities',id:before.id,before,after:{...before,name:'이미 있는 소속'}}]});assert.equal(response.status,500);assert.match(response.body.error,/이미 있습니다/);
 assert.equal(e.sheets.get('검증 실적').rows[1][0],'검증 이용인');assert.equal(e.call('/api/team/state?month=2026-10',{},'GET').body.config.communities[0].name,before.name);
});
test('탭 변경 중 응답 오류가 나도 안정된 시트 ID로 재시도하고 중복 탭 없이 복구한다',()=>{
 const e=environment();e.login();const model=e.model();e.call('/api/team/initialize',{management:model.data,records:{}});e.call('/api/team/checkin',{memberId:'person-1',requestId:crypto.randomUUID()});
 const sheet=e.sheets.get('검증 실적'),rename=sheet.setName.bind(sheet);let once=true;sheet.setName=name=>{rename(name);if(once){once=false;throw Error('모의 응답 유실')}return sheet};
 const before=JSON.parse(JSON.stringify(model.data.communities[0])),request={changes:[{type:'communities',id:before.id,before,after:{...before,name:'복구된 소속'}}]};
 assert.equal(e.call('/api/team/config',request).status,500);assert.equal(e.call('/api/team/config',request).status,200);assert.equal(e.sheets.get('복구된 소속 실적 기록'),sheet);assert.equal(sheet.getLastRow(),2);
 assert.equal(e.call('/api/team/attendance',{memberId:'person-1',date:'2026-10-29',status:'결석',requestId:crypto.randomUUID()}).body.reportReceipt.failed,0);
});
test('참여자 소속 이동 뒤 새 출석은 새 탭으로 가고 이전 출석 취소는 이전 탭에만 적용한다',()=>{
 const e=environment();e.login();const Store=e.context.ManagementStore,model=new Store(Store.seed(['첫 소속','둘째 소속'],[{id:'person-1',name:'이동 이용인',group:'첫 소속'}],[['10:00','11:30','첫 활동','첫 소속','실','직원1'],['10:00','11:30','다른 활동','둘째 소속','실','직원2']],{}));
 e.props.set('SHEET_TAB_MAP','{"community-1":"첫 실적","community-2":"둘째 실적"}');e.call('/api/team/initialize',{management:model.data,records:{}});assert.equal(e.call('/api/team/checkin',{memberId:'person-1',requestId:crypto.randomUUID()}).body.reportReceipt.synced,1);
 const before=JSON.parse(JSON.stringify(model.data.members[0]));model.save('members','person-1',{name:before.name,communityId:'community-2'},'2026-10-30');const after=JSON.parse(JSON.stringify(model.data.members[0]));assert.equal(e.call('/api/team/config',{changes:[{type:'members',id:before.id,before,after}]}).status,200);
 e.context.Utilities.formatDate=()=> '2026-10-30';assert.equal(e.call('/api/team/checkin',{memberId:'person-1',requestId:crypto.randomUUID()}).body.reportReceipt.synced,1);
 assert.equal(e.sheets.get('첫 실적').rows[1][6],'2026-10-29');assert.equal(e.sheets.get('둘째 실적').rows[1][6],'2026-10-30');
 assert.equal(e.call('/api/team/attendance',{memberId:'person-1',date:'2026-10-29',status:'결석',requestId:crypto.randomUUID()}).body.reportReceipt.failed,0);assert.equal(e.sheets.get('첫 실적').rows[1][0],'');assert.equal(e.sheets.get('둘째 실적').rows[1][0],'이동 이용인');
});
test('74명 출석도 원본·월 저장·소속별 영역 출력이 누락 없이 유지된다',()=>{const e=environment();e.login();const model=e.model();for(let i=2;i<=74;i++)model.save('members','',{name:'검증 이용인 '+i,communityId:'community-1'},'2026-01-01');assert.equal(e.call('/api/team/initialize',{management:model.data,records:{}}).status,200);for(const member of model.data.members)assert.equal(e.call('/api/team/checkin',{memberId:member.id,requestId:crypto.randomUUID()}).status,200);const state=e.call('/api/team/state?month=2026-10',{},'GET').body;assert.equal(Object.values(state.records).filter(v=>v==='출석').length,74);assert.equal(state.entries.filter(e=>e.checked).length,74);assert.equal(e.sheets.get('검증 실적').getLastRow(),75)});

function variableScheduleFixture(e){
 const model=e.model(),d='2026-11-04';
 const first=model.data.schedules[0];
 const staff=model.data.staff[0];
 const other=model.save('programs','',{name:'오후 활동',areaId:model.data.areas[0].id,facilitatorIds:[staff.id]},d);
 const afternoon=model.save('schedules','',{programId:other.id,weekdays:[3],start:'13:00',end:'14:30',
  location:'활동실',communityId:'community-1',audienceMode:'community',facilitatorIds:[staff.id]},d);
 return {model,first,other,afternoon,staff};
}

test('첫째 수요일 오후 일정은 시간표와 자동 시트 실적에서 함께 제외된다',()=>{
 const e=environment();e.login();
 const {model,first,afternoon}=variableScheduleFixture(e);
 assert.equal(model.schedulesOn('2026-11-04').some(s=>s.id===afternoon.id),false);
 assert.equal(model.schedulesOn('2026-11-11').some(s=>s.id===afternoon.id),true);
 assert.equal(model.schedulesOn('2026-11-04').some(s=>s.id===first.id),true);
 e.context.Utilities.formatDate=()=> '2026-11-04';
 assert.equal(e.call('/api/team/initialize',{management:model.data,records:{}}).status,200);
 assert.equal(e.call('/api/team/checkin',{memberId:'person-1',requestId:crypto.randomUUID()}).body.reportReceipt.synced,1);
 const state=e.call('/api/team/state?month=2026-11',{},'GET').body;
 assert.deepEqual(state.entries.map(x=>x.scheduleId),[first.id]);
 assert.equal(e.sheets.get('검증 실적').getLastRow(),2);
});

test('프로그램별 회차 모아보기와 오후 불참 정정은 같은 영역의 오전 실적을 보존한다',()=>{
 const groups=require('../site/program-attendance.js'),e=environment();e.login();
 const {model,first,afternoon,staff}=variableScheduleFixture(e),d='2026-11-11';
 const second=model.save('schedules','',{programId:first.programId,weekdays:[3],start:'14:30',end:'15:40',location:'활동실',
  communityId:'community-1',audienceMode:'community',facilitatorIds:[staff.id]},d);
 e.context.Utilities.formatDate=()=>d;
 assert.equal(e.call('/api/team/initialize',{management:model.data,records:{}}).status,200);
 const check=()=>e.call('/api/team/checkin',{memberId:'person-1',requestId:crypto.randomUUID()});
 assert.equal(check().body.reportReceipt.synced,1);
 const read=()=>e.call('/api/team/state?month=2026-11',{},'GET').body;
 const before=read();
 const view=groups(new e.context.ManagementStore({...before.config,entries:before.entries}),before.records,d,staff.id);
 const grouped=view.find(g=>g.id===first.programId);
 assert.equal(grouped.count,1);assert.equal(grouped.sessions.map(item=>item.scheduleId).join(','),[first.id,second.id].join(','));
 for(const schedule of [afternoon,second]){
  const entry=read().entries.find(x=>x.scheduleId===schedule.id);
  const update={memberId:'person-1',date:d,scheduleId:schedule.id,entryId:entry.id,expectedVersion:entry.version,checked:false};
  assert.equal(e.call('/api/team/program-attendance',update).body.reportReceipt.synced,1);
  assert.equal(e.call('/api/team/program-attendance',{...update,checked:true}).status,409);
 }
 assert.equal(check().body.replayed,true);
 const after=read();assert.equal(after.records[d+':person-1'],'출석');
 assert.deepEqual(after.entries.filter(x=>x.checked).map(x=>x.scheduleId),[first.id]);
 const sheet=e.sheets.get('검증 실적'); assert.equal(sheet.getLastRow(),2);assert.equal(sheet.rows[1][0],'검증 이용인');
});

test('일정 변경과 출석 요청이 교차해도 기본 보존과 선택 재계산이 구분되고 동시 변경이 감지된다',()=>{
 const e=environment();e.login();
 const {model,first,other,staff}=variableScheduleFixture(e),d='2026-11-11';
 e.context.Utilities.formatDate=()=>d;
 e.call('/api/team/initialize',{management:model.data,records:{}});
 const request={memberId:'person-1',requestId:crypto.randomUUID()};
 const check=()=>e.call('/api/team/checkin',request);
 assert.equal(check().status,200);
 let lockBusy=true;
 e.context.LockService.getScriptLock=()=>({tryLock:()=>!lockBusy,releaseLock(){}});
 assert.equal(check().body.busy,true);lockBusy=false;
 const state=()=>e.call('/api/team/state?month=2026-11',{},'GET').body;
 const schedule={kind:'replace',programId:other.id,start:'10:40',end:'11:30',location:'새 장소',facilitatorIds:[staff.id],reason:'장소 변경'};
 const original=JSON.parse(JSON.stringify(model.setDayOverride(first.id,d,schedule)));
 const change=(before,after)=>e.call('/api/team/config',{changes:[{type:'scheduleOverrides',id:after.id,before,after}]});
 assert.equal(change(null,original).body.reconcile,false);
 assert.equal(change(null,{...original,reason:'다른 직원 변경'}).status,409);
 assert.equal(check().body.replayed,true);
 assert.equal(state().entries.find(x=>x.checked&&x.scheduleId===first.id).start,'10:00');
 assert.equal(change(original,{...original,recalculateAttendance:true}).body.reconcile,true);
 e.call('/api/team/maintenance');
 const current=state().entries.filter(x=>x.checked&&x.scheduleId===first.id);
 assert.equal(current.length,1);assert.equal(current[0].start,'10:40');assert.equal(current[0].programId,other.id);
 const edit={memberId:'person-1',date:d,status:'결석',expectedStatus:'출석',requestId:crypto.randomUUID()};
 assert.equal(e.call('/api/team/attendance',edit).status,200);
 assert.equal(check().body.currentStatus,'결석');
 assert.equal(e.call('/api/team/attendance',{...edit,status:'',requestId:crypto.randomUUID()}).status,409);
});

test('직원 9명의 개별 세션이 서로 구분되고 변경 이력에 수정자가 기록된다',()=>{
 const e=environment(),model=e.model();e.login();
 const accounts={},password='test-only-personal-password';
 for(let i=1;i<=9;i++){
  const staff=model.save('staff','',{name:'검증 직원 '+i},'2026-10-29');
  const salt=crypto.randomUUID();
  accounts['staff'+i]={staffId:staff.id,salt,passwordHash:crypto.createHash('sha256').update(salt+':'+password).digest('hex')};
 }
 e.props.set('STAFF_ACCOUNTS',JSON.stringify(accounts));
 e.call('/api/team/initialize',{management:model.data,records:{}});
 const client=(username)=>{
  const channel=crypto.randomUUID(),origin='https://test.pages.dev';
  const rpc=(path,input,token,method='POST')=>e.context.sharedRpc({path,input,token,method},origin,channel);
  const login=rpc('/api/integration-login',{username,password});
  assert.equal(login.status,200);
  assert.equal(rpc('/api/team/status',{},login.body.token,'GET').body.staffId,accounts[username].staffId);
  return (path,input,method)=>rpc(path,input,login.body.token,method);
 };
 const clients=Object.keys(accounts).map(client);
 const member=JSON.parse(JSON.stringify(model.data.members[0]));
 assert.equal(clients[8]('/api/team/config',{changes:[{type:'members',id:member.id,before:member,after:{...member,name:'수정된 이름'}}]}).status,200);
 assert.equal(clients[0]('/api/team/state?month=2026-10',{},'GET').body.audit.slice(-1)[0].actor,'검증 직원 9');
});
test('서로 다른 개인 배정과 대체 참여를 프로그램별로 모아 별도 영역을 기록한다',()=>{
 const e=environment();e.login();
 const {model,first,staff}=variableScheduleFixture(e),day='2026-11-11';
 const second=model.save('members','',{name:'오후 참여자',communityId:'community-1'},day);
 const area=model.save('areas','',{name:'창작 활동'},day);
 const program=model.save('programs','',{name:'오후 창작',areaId:area.id,facilitatorIds:[staff.id]},day);
 const session=model.save('schedules','',{date:day,programId:program.id,start:'14:30',end:'15:40',
  location:'활동실',audienceMode:'individual',facilitatorIds:[staff.id]},day);
 model.assignParticipants(first.id,['person-1'],day,'individual');
 model.assignParticipants(session.id,[second.id],day,'individual');
 e.context.Utilities.formatDate=()=>day;
 assert.equal(e.call('/api/team/initialize',{management:model.data,records:{}}).status,200);
 for(const memberId of ['person-1',second.id])assert.equal(e.call('/api/team/checkin',{memberId,requestId:crypto.randomUUID()}).status,200);
 const state=()=>e.call('/api/team/state?month=2026-11',{},'GET').body;
 const secondReport=state().entries.find(r=>r.memberId===second.id&&r.scheduleId===session.id);
 assert.ok(secondReport);
 const add={memberId:'person-1',date:day,scheduleId:session.id,expectedVersion:0,checked:true};
 assert.equal(e.call('/api/team/program-attendance',add).body.reportReceipt.synced,2);
 assert.equal(e.call('/api/team/program-attendance',add).status,409);
 const current=state();
 const groups=require('../site/program-attendance.js')(new e.context.ManagementStore({...current.config,entries:current.entries}),current.records,day);
 assert.equal(groups.find(group=>group.id===program.id).count,2);
 assert.equal(groups.find(group=>group.id===program.id).sessions[0].rows.map(row=>row.memberId).sort().join(','),['person-1',second.id].sort().join(','));
 const rows=e.sheets.get('검증 실적').rows.slice(1);
 assert.equal(rows.filter(row=>row[7]==='창작 활동').length,2);
});

test('출석 확정이 실적 전송보다 먼저 반환되고 자동 작업이 대기 실적을 한 번만 입력한다',()=>{
 const e=environment();e.login();
 assert.equal(e.call('/api/team/initialize',{management:e.model().data,records:{}}).status,200);
 e.context.ScriptApp={getProjectTriggers:()=>[{getHandlerFunction:()=>'flushSharedReportQueue_'}]};
 const request={memberId:'person-1',requestId:crypto.randomUUID(),deferReports:true};
 const saved=e.call('/api/team/checkin',request);
 assert.equal(saved.status,200);
 assert.equal(saved.body.reportReceipt.pending,1);
 assert.equal(saved.body.reportReceipt.synced,0);
 assert.equal(e.sheets.has('검증 실적'),false);
 const state=e.call('/api/team/state?month=2026-10',{},'GET').body;
 assert.equal(saved.body.revision,state.revision);
 assert.equal(state.records['2026-10-29:person-1'],'출석');
 e.context.flushSharedReportQueue_();
 e.context.flushSharedReportQueue_();
 const replay=e.call('/api/team/checkin',request);
 assert.equal(replay.body.replayed,true);
 assert.equal(replay.body.reportReceipt.synced,1);
 assert.equal(e.sheets.get('검증 실적').getLastRow(),2);
});

test('자동 작업이 없으면 출석 중 실적 전송으로 돌아간다',()=>{
 const e=environment();e.login();e.context.ScriptApp={getProjectTriggers:()=>[]};
 e.call('/api/team/initialize',{management:e.model().data,records:{}});
 assert.equal(e.call('/api/team/checkin',{memberId:'person-1',requestId:crypto.randomUUID(),deferReports:true}).body.reportReceipt.synced,1);
});

test('관리자가 기록한 결석은 오래된 출석 버튼과 이전 요청 재전송으로 바뀌지 않는다',()=>{
 const e=environment(),day='2026-10-29',memberId='person-1';
 e.login();
 assert.equal(e.call('/api/team/initialize',{management:e.model().data,records:{}}).status,200);
 const oldRequest={memberId,requestId:crypto.randomUUID()};
 assert.equal(e.call('/api/team/checkin',oldRequest).body.reportReceipt.synced,1);
 assert.equal(e.call('/api/team/attendance',{memberId,date:day,status:'결석',expectedStatus:'출석',requestId:crypto.randomUUID()}).status,200);
 const read=()=>e.call('/api/team/state?month=2026-10',{},'GET').body;
 const revision=read().revision;
 e.logout();
 for(const request of [oldRequest,{memberId,expectedStatus:'',deferReports:true,requestId:crypto.randomUUID()}]){
  const denied=e.call('/api/team/checkin',request);
  assert.equal(denied.status,409);
  assert.equal(denied.body.code,'ABSENCE_LOCKED');
  assert.equal(denied.body.currentStatus,'결석');
  assert.equal(denied.body.revision,revision);
 }
 assert.equal(read().records[day+':'+memberId],'결석');
 assert.equal(read().revision,revision);
 assert.equal(e.sheets.get('검증 실적').rows[1][0],'');
 assert.equal(e.call('/api/team/attendance',{memberId,date:day,status:'출석',requestId:crypto.randomUUID()}).status,401);
 e.login();
 assert.equal(e.call('/api/team/attendance',{memberId,date:day,status:'출석',expectedStatus:'결석',requestId:crypto.randomUUID()}).body.reportReceipt.synced,1);
 assert.equal(read().records[day+':'+memberId],'출석');
 assert.equal(e.sheets.get('검증 실적').getLastRow(),2);
 assert.equal(e.sheets.get('검증 실적').rows[1][0],'검증 이용인');
});

test('사진 조회는 출석 저장 잠금과 운영 자료를 기다리지 않는다',()=>{
 const e=environment(),dataUrl='data:image/jpeg;base64,/9j/2Q==';
 assert.equal(e.call('/api/team/photos/missing/abcdef',{},'GET').status,404);
 assert.equal(e.sheets.has('__CH_APP_PHOTOS'),false);
 e.login();
 const photo=e.call('/api/team/photo',{id:crypto.randomUUID(),dataUrl}).body;
 e.logout();
 e.context.LockService.getScriptLock=()=>({tryLock:()=>false});
 assert.equal(e.call(photo.url,{},'GET').binary,'/9j/2Q==');
 assert.equal(e.call(photo.url,{},'GET','https://evil.test').status,403);
 assert.equal(e.call('/api/team/checkin',{memberId:'person-1',requestId:crypto.randomUUID()}).body.busy,true);
});

test('오전·오후 출석을 합산하고 같은 영역의 다른 프로그램을 별도 실적으로 기록한다',()=>{
 const e=environment(),day='2026-11-11',memberId='person-1',key=day+':'+memberId;
 const {model,first,other,staff}=variableScheduleFixture(e);
 const programId=first.programId;
 model.save('schedules','',{programId,date:day,start:'11:35',end:'12:00',location:'활동실',communityId:'community-1',facilitatorIds:[staff.id]},day);
 e.context.Utilities.formatDate=()=>day;
 e.login();assert.equal(e.call('/api/team/initialize',{management:model.data,records:{}}).status,200);
 const check=participation=>({memberId,participation,requestId:crypto.randomUUID()});
 const am=check('am'),pm=check('pm');
 const firstCheck=e.call('/api/team/checkin',am);
 assert.equal(firstCheck.status,200);assert.equal(firstCheck.body.participation,'am');assert.equal(firstCheck.body.reportReceipt.synced,1);
 const secondCheck=e.call('/api/team/checkin',pm);
 assert.equal(secondCheck.status,200);assert.equal(secondCheck.body.participation,'both');assert.equal(secondCheck.body.reportReceipt.synced,2);
 assert.equal(e.call('/api/team/checkin',am).body.participation,'both');
 const sheet=e.sheets.get(staff.name+' 실적');
 assert.equal(sheet.rows[0][7],'프로그램명');
 assert.equal(sheet.rows.slice(1).filter(r=>r[0]).map(r=>r[7]).sort().join('|'),[model.find('programs',programId).name,other.name].sort().join('|'));
 const state=()=>e.call('/api/team/state?month=2026-11',{},'GET').body;
 assert.equal(state().days[key].participation,'both');
 const change=(status,expectedStatus,participation,expectedParticipation)=>e.call('/api/team/attendance',{memberId,date:day,status,expectedStatus,participation,expectedParticipation,requestId:crypto.randomUUID()});
 assert.equal(change('출석','출석','am','both').body.reportReceipt.synced,1);
 assert.equal(change('출석','출석','pm','both').status,409);
 assert.equal(e.call('/api/team/checkin',check('pm')).body.code,'PERIOD_LOCKED');
 assert.equal(change('결석','출석',undefined,'am').status,200);
 assert.equal(e.call('/api/team/checkin',check('am')).body.code,'ABSENCE_LOCKED');
 assert.equal(state().records[key],'결석');
 assert.equal(sheet.rows.slice(1).filter(r=>r[0]).length,0);
});

test('공개 프로그램 출석은 배정된 일정 한 건만 저장하고 해당 프로그램 명단에만 반영한다',()=>{
 const e=environment(),day='2026-11-11',memberId='person-1';
 const {model,first,other,afternoon,staff}=variableScheduleFixture(e);
 const parallel=model.save('schedules','',{programId:other.id,start:'10:30',end:'11:25',location:'공간',weekdays:[3],communityId:'community-1',facilitatorIds:[staff.id]},day);
 const excluded=model.save('schedules','',{programId:other.id,start:'11:35',end:'12:00',location:'공간',weekdays:[3],audienceMode:'individual',communityId:'',facilitatorIds:[staff.id]},day);
 e.context.Utilities.formatDate=()=>day;
 e.login();assert.equal(e.call('/api/team/initialize',{management:model.data,records:{}}).status,200);
 e.logout();
 const input=schedule=>({date:day,memberId,scheduleId:schedule.id,programId:schedule.programId,requestId:crypto.randomUUID()});
 const post=command=>e.call('/api/team/checkin',command);
 assert.equal(post(input(excluded)).status,422);
 assert.equal(post({...input(first),programId:other.id}).status,422);
 const checkin=input(first),firstResult=post(checkin);
 assert.equal(firstResult.status,200);assert.equal(firstResult.body.reportReceipt.synced,1);
 assert.equal(post(checkin).body.replayed,true);
 const key=schedule=>JSON.stringify([schedule.id,schedule.programId]);
 const state=()=>e.call('/api/team/state?month=2026-11',{},'GET').body;
 const publicState=state();
 assert.deepEqual(publicState.programCheckins,{[key(first)]:[memberId]});
 assert.deepEqual(publicState.entries,[]);
 assert.equal(publicState.records[day+':'+memberId],'출석');
 assert.equal(post(input(afternoon)).status,200);
 assert.deepEqual(state().programCheckins,{[key(first)]:[memberId],[key(afternoon)]:[memberId]});
 e.login();
 const before=state().entries.find(entry=>entry.scheduleId===first.id);
 const cancelled=e.call('/api/team/program-attendance',{date:day,memberId,scheduleId:first.id,entryId:before.id,expectedVersion:before.version,checked:false});
 assert.equal(cancelled.status,200);
 assert.equal(post(checkin).body.code,'PROGRAM_LOCKED');
 assert.equal(post(input(first)).body.code,'PROGRAM_LOCKED');
 assert.equal(state().programCheckins[key(first)],undefined);
 assert.equal(state().programCheckins[key(parallel)],undefined);
 const absence=e.call('/api/team/attendance',{date:day,memberId,status:'결석',requestId:crypto.randomUUID()});
 assert.equal(absence.status,200);
 assert.equal(post(input(parallel)).body.code,'ABSENCE_LOCKED');
 assert.deepEqual(state().programCheckins,{});
});

test('월간 메모는 기존 자료에 추가되며 관리자 간 충돌을 검사하고 공개 화면에서 숨긴다',()=>{
 const e=environment();e.login();
 e.call('/api/team/initialize',{management:e.model().data,records:{}});
 const saved={id:'2026-11-19',text:'오후 회의\n준비물 확인'};
 assert.equal(e.call('/api/team/config',{changes:[{type:'calendarNotes',id:saved.id,before:null,after:saved}]}).status,200);
 assert.equal(e.call('/api/team/state',{},'GET').body.config.calendarNotes[0].text,saved.text);
 const conflict=e.call('/api/team/config',{changes:[{type:'calendarNotes',id:saved.id,before:null,after:{...saved,text:'동시 수정'}}]});
 assert.equal(conflict.status,409);
 e.logout();e.login();
 const shared=e.call('/api/team/state',{},'GET').body.config.calendarNotes[0];
 assert.equal(shared.text,saved.text);
 const edited={...shared,text:shared.text+'\n다른 직원이 추가한 일정'};
 assert.equal(e.call('/api/team/config',{changes:[{type:'calendarNotes',id:shared.id,before:shared,after:edited}]}).status,200);
 assert.equal(e.call('/api/team/state',{},'GET').body.config.calendarNotes[0].text,edited.text);
 assert.equal(e.call('/api/team/config',{changes:[{type:'calendarNotes',id:'2026-02-30',before:null,after:{id:'2026-02-30',text:'잘못된 날짜'}}]}).status,500);
 e.logout();
 assert.equal(e.call('/api/team/state',{},'GET').body.config.calendarNotes,undefined);
 assert.equal(e.call('/api/team/config',{changes:[]}).status,401);
});

test('여러 직원이 같은 날짜에 일정을 각각 추가하고 개별 수정·삭제한다',()=>{
 const e=environment();e.login();e.call('/api/team/initialize',{management:e.model().data,records:{}});
 const first={id:crypto.randomUUID(),date:'2026-11-19',staffName:'직원 가',time:'10:00',text:'회의',active:true};
 const second={id:crypto.randomUUID(),date:'2026-11-19',staffName:'직원 나',time:'14:00',text:'외부 방문',active:true};
 const write=(after,before=null)=>e.call('/api/team/config',{changes:[{type:'calendarNotes',id:after.id,before,after}]});
 assert.equal(write(first).status,200);e.logout();e.login();assert.equal(write(second).status,200);
 const changed={...first,text:'회의 장소 변경'};
 assert.equal(write(changed,first).status,200);
 assert.equal(write({...first,text:'오래된 수정'},first).status,409);
 assert.equal(write({...second,active:false},second).status,200);
 const notes=e.call('/api/team/state',{},'GET').body.config.calendarNotes;
 assert.equal(notes.length,2);assert.equal(notes.find(row=>row.id===first.id).text,changed.text);
 assert.equal(notes.find(row=>row.id===second.id).active,false);
});

test('같은 프로그램도 요일별 담당 한 직원의 탭에만 기록하고 미지정이면 대기한다',()=>{
 const e=environment(),model=e.model(),first=model.data.staff[0];
 const second=model.save('staff','',{name:'금요일 담당 직원'},'2026-11-19'),caseManager=model.save('staff','',{name:'사례관리 전용 직원'},'2026-11-19');
 model.save('programs','program-1',{facilitatorIds:[first.id,second.id]},'2026-11-19');
 model.save('schedules','schedule-1',{facilitatorIds:[first.id,second.id],reportStaffByWeekday:{4:first.id,5:second.id}},'2026-11-19');
 model.assignCaseManager('person-1',caseManager.id,'2026-11-19');
 e.props.set('SHEET_TAB_MAP','{}');e.login();e.call('/api/team/initialize',{management:model.data,records:{}});
 const input=day=>({date:day,memberId:'person-1',scheduleId:'schedule-1',programId:'program-1',requestId:crypto.randomUUID()});
 e.context.Utilities.formatDate=()=> '2026-11-19';
 const firstCheck=input('2026-11-19');
 assert.equal(e.call('/api/team/checkin',firstCheck).body.reportReceipt.synced,1);
 assert.equal(e.call('/api/team/checkin',firstCheck).body.replayed,true);
 assert.equal(e.sheets.has(second.name+' 실적'),false);
 e.context.Utilities.formatDate=()=> '2026-11-20';
 assert.equal(e.call('/api/team/checkin',input('2026-11-20')).body.reportReceipt.synced,1);
 const a=e.sheets.get(first.name+' 실적'),b=e.sheets.get(second.name+' 실적');
 assert.equal(a.getLastRow(),2);assert.equal(b.getLastRow(),2);
 assert.equal(a.rows[1][6],'2026-11-19');assert.equal(b.rows[1][6],'2026-11-20');
 assert.equal(a.rows[1][11],first.name);assert.equal(b.rows[1][11],second.name);
 assert.equal(e.sheets.has(caseManager.name+' 실적'),false);
 assert.equal(e.sheets.has('검증 실적'),false);
 e.context.Utilities.formatDate=()=> '2026-11-23';
 const pending=e.call('/api/team/checkin',input('2026-11-23'));
 assert.equal(pending.body.reportReceipt.failed,1);assert.equal(pending.body.reportReceipt.mappingMissing,true);
 assert.equal(a.getLastRow(),2);assert.equal(b.getLastRow(),2);
 const cancel=e.call('/api/team/attendance',{date:'2026-11-19',memberId:'person-1',status:'결석',requestId:crypto.randomUUID()});
 assert.equal(cancel.body.reportReceipt.failed,0);assert.equal(a.rows[1][0],'');assert.equal(b.rows[1][0],'검증 이용인');
});

test('참여자 이름 수정은 변경 필드만 병합하며 월 자료·공휴일 조회 없이 저장한다',()=>{
 const e=environment();e.login();const model=e.model();e.call('/api/team/initialize',{management:model.data,records:{}});
 const member=model.data.members[0];
 const before={name:member.name,communityId:member.communityId,caseManagerId:'',photo:null};
 const updatedPhoto={id:'test-photo',url:'/api/team/photos/test-photo/abcdef',bytes:500,zoom:1,x:50,y:50};
 const serverMember={...member,photo:updatedPhoto,serverOnlyField:'보존'};
 assert.equal(e.call('/api/team/config',{changes:[{type:'members',id:member.id,before:member,after:serverMember}]}).status,200);
 e.context.sharedMonth_=()=>{throw Error('참여자 수정 중 월 자료를 읽으면 안 됨')};
 e.context.sharedHolidays_=()=>{throw Error('참여자 수정 중 공휴일을 읽으면 안 됨')};
 const after={...before,name:'수정한 이름'};
 const command={memberId:member.id,before,after};
 const saved=e.call('/api/team/member',command);
 assert.equal(saved.status,200);assert.equal(saved.body.member.name,after.name);
 assert.deepEqual(saved.body.member.photo,updatedPhoto);assert.equal(saved.body.member.serverOnlyField,'보존');
 const replay=e.call('/api/team/member',command);
 assert.equal(replay.status,200);assert.equal(replay.body.unchanged,true);assert.equal(replay.body.revision,saved.body.revision);
 const conflict=e.call('/api/team/member',{...command,after:{...after,name:'오래된 화면의 이름'}});
 assert.equal(conflict.status,409);assert.deepEqual(conflict.body.conflict.fields,['name']);assert.equal(conflict.body.currentFields.name,after.name);
 const confirmed=e.call('/api/team/member',{...command,before:conflict.body.currentFields,after:{...conflict.body.currentFields,name:'확인 후 수정'}});
 assert.equal(confirmed.status,200);assert.equal(confirmed.body.member.name,'확인 후 수정');
 assert.deepEqual(confirmed.body.member.photo,updatedPhoto);
 e.logout();assert.equal(e.call('/api/team/member',command).status,401);
});

test('참여자의 소속·사례관리 담당 변경은 원래 이력을 보존하고 누락된 필드 요청을 차단한다',()=>{
 const e=environment();e.login();const model=e.model(),day='2026-10-29';
 const staff=model.save('staff','',{name:'새 사례 담당'},day),community=model.save('communities','',{name:'새 소속'},day);
 e.call('/api/team/initialize',{management:model.data,records:{}});
 const before={name:'검증 이용인',communityId:'community-1',caseManagerId:'',photo:null};
 const result=e.call('/api/team/member',{memberId:'person-1',before,after:{...before,communityId:community.id,caseManagerId:staff.id}});
 assert.equal(result.status,200);assert.equal(result.body.member.history.length,2);assert.equal(result.body.caseAssignments[0].staffId,staff.id);
 assert.equal(e.call('/api/team/member',{memberId:'person-1',before:{name:before.name},after:{name:'불완전'}}).status,400);
});

test('참여자별 담당 분배는 사례관리 담당과 무관하게 각 직원 시트에 맡은 인원만 기록한다',()=>{
 const e=environment(),model=e.model(),first=model.data.staff[0];
 const second=model.save('staff','',{name:'분배 담당 나'},'2026-10-29');
 const person2=model.save('members','',{name:'다른 이용인',communityId:'community-1'},'2026-10-29');
 model.save('programs','program-1',{facilitatorIds:[first.id,second.id]},'2026-10-29');
 model.save('schedules','schedule-1',{facilitatorIds:[first.id,second.id],audienceMode:'individual',reportAssignmentMode:'participant',reportStaffByWeekday:{}},'2026-10-29');
 model.assignParticipants('schedule-1',['person-1',person2.id],'2026-10-29','individual',{'person-1':first.id,[person2.id]:second.id});
 model.assignCaseManager('person-1',second.id,'2026-10-29');model.assignCaseManager(person2.id,first.id,'2026-10-29');
 e.props.set('SHEET_TAB_MAP','{}');e.login();assert.equal(e.call('/api/team/initialize',{management:model.data,records:{}}).status,200);
 const check=id=>e.call('/api/team/checkin',{memberId:id,date:'2026-10-29',scheduleId:'schedule-1',programId:'program-1',requestId:crypto.randomUUID()});
 assert.equal(check('person-1').status,200);assert.equal(check(person2.id).status,200);
 const a=e.sheets.get(first.name+' 실적'),b=e.sheets.get(second.name+' 실적');assert.ok(a);assert.ok(b);
 assert.equal(a.getLastRow(),2);assert.equal(b.getLastRow(),2);assert.equal(a.rows[1][0],model.find('members','person-1').name);assert.equal(b.rows[1][0],person2.name);
 const state=e.call('/api/team/state',{},'GET').body;assert.equal(state.entries.filter(entry=>entry.checked).length,2);
 assert.ok(state.entries.every(entry=>entry.reportStaff.length===1));assert.equal(state.entries.find(entry=>entry.memberId==='person-1').reportStaff[0].id,first.id);
});

test('참여자별 실적 담당이 없으면 다른 직원에게 대신 기록하지 않고 대기한다',()=>{
 const e=environment(),model=e.model(),first=model.data.staff[0];
 model.save('schedules','schedule-1',{audienceMode:'individual',reportAssignmentMode:'participant'},'2026-10-29');
 model.data.enrollments.push({id:'missing-owner',scheduleId:'schedule-1',memberId:'person-1',from:'2026-10-29',to:'',active:true});
 e.props.set('SHEET_TAB_MAP','{}');e.login();e.call('/api/team/initialize',{management:model.data,records:{}});
 const result=e.call('/api/team/checkin',{memberId:'person-1',date:'2026-10-29',scheduleId:'schedule-1',programId:'program-1',requestId:crypto.randomUUID()});
 assert.equal(result.status,200);assert.equal(result.body.reportReceipt.mappingMissing,true);assert.equal(e.sheets.has(first.name+' 실적'),false);
});

test('같은 날 실적 담당을 바꾼 후 출석을 재확인해도 두 직원에게 중복 기록되지 않는다',()=>{
 const e=environment(),model=e.model(),first=model.data.staff[0],second=model.save('staff','',{name:'변경 받을 직원'},'2026-10-29');
 model.save('programs','program-1',{facilitatorIds:[first.id,second.id]},'2026-10-29');
 model.save('schedules','schedule-1',{facilitatorIds:[first.id,second.id],audienceMode:'individual',reportAssignmentMode:'participant'},'2026-10-29');
 model.assignParticipants('schedule-1',['person-1'],'2026-10-29','individual',{'person-1':first.id});
 e.props.set('SHEET_TAB_MAP','{}');e.login();e.call('/api/team/initialize',{management:model.data,records:{}});
 const check=()=>e.call('/api/team/checkin',{memberId:'person-1',date:'2026-10-29',scheduleId:'schedule-1',programId:'program-1',requestId:crypto.randomUUID()});
 assert.equal(check().status,200);
 const state=e.call('/api/team/state',{},'GET').body,old=state.config.enrollments.find(row=>row.active!==false),next={...old,reportStaffId:second.id};
 assert.equal(e.call('/api/team/config',{changes:[{type:'enrollments',id:old.id,before:old,after:next}]}).status,200);
 assert.equal(check().status,200);
 const latest=e.call('/api/team/state',{},'GET').body.entries.filter(entry=>entry.checked);
 assert.equal(latest.length,1);assert.equal(latest[0].reportStaff[0].id,second.id);
 assert.equal(e.sheets.get(second.name+' 실적').getLastRow(),2);
});

test('선택한 인원의 사례관리 담당만 일괄 변경하고 과거 이력과 프로그램 배정은 보존한다',()=>{
 const e=environment(),model=e.model(),first=model.data.staff[0],second=model.save('staff','',{name:'새 사례관리 담당'},'2026-10-01');
 const m2=model.save('members','',{name:'두 번째 인원',communityId:'community-1'},'2026-10-01'),m3=model.save('members','',{name:'미선택 인원',communityId:'community-1'},'2026-10-01');
 for(const id of ['person-1',m2.id,m3.id])model.assignCaseManager(id,first.id,'2026-10-01');
 const program=JSON.stringify(model.data.programs),enrollments=JSON.stringify(model.data.enrollments),members=JSON.stringify(model.data.members);
 e.login();const initialized=e.call('/api/team/initialize',{management:model.data,records:{}});assert.equal(initialized.status,200,JSON.stringify(initialized.body));
 assert.equal(e.call('/api/team/attendance',{memberId:'person-1',date:'2026-10-28',status:'출석',requestId:crypto.randomUUID()}).status,200);
 assert.equal(e.call('/api/team/status',{},'GET').body.caseManagerBatch,true);
 const request={members:[{memberId:'person-1',beforeStaffId:first.id},{memberId:m2.id,beforeStaffId:first.id}],staffId:second.id};
 const result=e.call('/api/team/case-managers',request);assert.equal(result.status,200,JSON.stringify(result.body));assert.equal(result.body.memberIds.length,2);
 const state=e.call('/api/team/state',{},'GET').body,next=new e.context.ManagementStore({...state.config,days:{},entries:[]});
 assert.equal(next.caseManagerAt('person-1','2026-10-28'),first.id);assert.equal(next.caseManagerAt('person-1','2026-10-29'),second.id);assert.equal(next.caseManagerAt(m2.id,'2026-10-29'),second.id);assert.equal(next.caseManagerAt(m3.id,'2026-10-29'),first.id);
 assert.equal(JSON.stringify(state.config.members),members);assert.equal(JSON.stringify(state.config.programs),program);assert.equal(JSON.stringify(state.config.enrollments),enrollments);assert.equal(state.records['2026-10-28:person-1'],'출석');
 const replay=e.call('/api/team/case-managers',request);assert.equal(replay.status,200);assert.equal(replay.body.unchanged,true);assert.equal(replay.body.revision,result.body.revision);
});

test('사례관리 일괄 저장은 한 인원만 동시 변경돼도 다른 선택 인원까지 일부 저장하지 않는다',()=>{
 const e=environment(),model=e.model(),first=model.data.staff[0],second=model.save('staff','',{name:'다른 직원 변경'},'2026-10-01'),third=model.save('staff','',{name:'일괄 변경 대상'},'2026-10-01');
 const person=model.save('members','',{name:'경합 인원',communityId:'community-1'},'2026-10-01');model.assignCaseManager('person-1',first.id,'2026-10-01');model.assignCaseManager(person.id,first.id,'2026-10-01');
 e.login();e.call('/api/team/initialize',{management:model.data,records:{}});
 assert.equal(e.call('/api/team/case-managers',{members:[{memberId:person.id,beforeStaffId:first.id}],staffId:second.id}).status,200);
 const result=e.call('/api/team/case-managers',{members:[{memberId:'person-1',beforeStaffId:first.id},{memberId:person.id,beforeStaffId:first.id}],staffId:third.id});
 assert.equal(result.status,409);assert.equal(result.body.conflicts.length,1);
 const state=e.call('/api/team/state',{},'GET').body,next=new e.context.ManagementStore({...state.config,days:{},entries:[]});assert.equal(next.caseManagerAt('person-1','2026-10-29'),first.id);assert.equal(next.caseManagerAt(person.id,'2026-10-29'),second.id);
 assert.equal(e.call('/api/team/case-managers',{members:[{memberId:'person-1',beforeStaffId:first.id}],staffId:'없는직원'}).status,400);
});

test('변경 없는 최신 조회는 설정 및 월별 압축 자료를 다시 읽지 않는다',()=>{
 const e=environment();e.login();e.call('/api/team/initialize',{management:e.model().data,records:{}});
 const state=e.call('/api/team/state?month=2026-10',{},'GET').body;
 let configReads=0,monthReads=0;const originalConfig=e.context.sharedConfig_,originalMonth=e.context.sharedMonth_;
 e.context.sharedConfig_=function(...args){configReads++;return originalConfig(...args)};
 e.context.sharedMonth_=function(...args){monthReads++;return originalMonth(...args)};
 for(let i=0;i<10;i++){const r=e.call('/api/team/state?month=2026-10&since='+state.revision,{},'GET');assert.equal(r.status,200);assert.equal(r.body.unchanged,true)}
 assert.equal(configReads,0);assert.equal(monthReads,0);
 const full=e.call('/api/team/state?month=2026-10&since=0',{},'GET');assert.equal(full.status,200);assert.equal(configReads,1);assert.equal(monthReads,1);
 assert.equal(e.call('/api/team/state?month=invalid&since='+state.revision,{},'GET').status,500);
});

test('70명 출석과 10명 직원의 일정 저장이 교차해도 기록과 실적 대기열이 유지된다',()=>{
 const e=environment(),Store=e.context.ManagementStore;
 const people=Array.from({length:70},(_,i)=>({id:'load-person-'+i,name:'검증 인원 '+i,group:'검증 소속'}));
 const model=new Store(Store.seed(['검증 소속'],people,[['10:00','11:30','검증 프로그램','검증 소속','검증실','직원1']],{}));
 for(let i=2;i<=10;i++)model.save('staff','',{name:'직원'+i},'2026-10-29');
 e.context.ScriptApp={getProjectTriggers:()=>[{getHandlerFunction:()=> 'flushSharedReportQueue_'}]};
 e.login();assert.equal(e.call('/api/team/initialize',{management:model.data,records:{}}).status,200);
 const commands=[];
 for(let i=0;i<70;i++){
  const command={memberId:people[i].id,date:'2026-10-29',scheduleId:'schedule-1',programId:'program-1',requestId:crypto.randomUUID(),deferReports:true};commands.push(command);
  assert.equal(e.call('/api/team/checkin',command).status,200);
  if(i%7===0){const note={id:'load-note-'+i,date:'2026-10-29',text:'직원 일정 '+i,active:true};assert.equal(e.call('/api/team/config',{changes:[{type:'calendarNotes',id:note.id,before:null,after:note}]}).status,200)}
 }
 for(const command of commands.slice(0,10))assert.equal(e.call('/api/team/checkin',command).body.replayed,true);
 const state=e.call('/api/team/state?month=2026-10',{},'GET').body;
 assert.equal(Object.values(state.records).filter(s=>s==='출석').length,70);assert.equal(state.entries.filter(e=>e.checked).length,70);assert.equal(state.config.staff.length,10);assert.equal(state.config.calendarNotes.length,10);
 const maintenance=e.call('/api/team/maintenance');assert.equal(maintenance.status,200);assert.equal(maintenance.body.remaining,0);assert.equal(maintenance.body.remainingReports,58);
});

test('실적 반영이 끝난 과거 월은 예약 작업이 다시 읽지 않고 정정 시 대기 월로 돌아온다',()=>{
 const e=environment();e.login();const model=e.model();e.call('/api/team/initialize',{management:model.data,records:{}});e.call('/api/team/checkin',{memberId:'person-1',requestId:crypto.randomUUID()});
 e.call('/api/team/maintenance');let reads=0;const original=e.context.sharedMonth_;e.context.sharedMonth_=function(...args){reads++;return original(...args)};
 assert.equal(e.call('/api/team/maintenance').status,200);assert.equal(reads,0);
 const book=e.context.SpreadsheetApp.openById('test-book'),manifest=e.context.sharedManifest_(book),month=original(book,manifest,'2026-10');
 month.reconcile=['2026-10-29:person-1'];e.context.sharedSaveMonth_(book,manifest,'2026-10',month);e.context.sharedCommit_(book,manifest);
 assert.equal(e.context.sharedManifest_(book).months['2026-10'].pending,true);
 e.call('/api/team/maintenance');assert.ok(reads>0);
});
test('이전 버전의 대기 표시 없는 월도 한 번 확인 후 다음 예약 작업에서는 건너뛴다',()=>{
 const e=environment();e.login();e.call('/api/team/initialize',{management:e.model().data,records:{}});
 const book=e.context.SpreadsheetApp.openById('test-book'),manifest=e.context.sharedManifest_(book);e.context.sharedSaveMonth_(book,manifest,'2025-01',{records:{},days:{},entries:[],requests:{},reports:{},reconcile:[],audit:[]});delete manifest.months['2025-01'].pending;e.context.sharedCommit_(book,manifest);
 let reads=0;const original=e.context.sharedMonth_;e.context.sharedMonth_=function(...args){reads++;return original(...args)};
 e.call('/api/team/maintenance');assert.equal(reads,1);reads=0;e.call('/api/team/maintenance');assert.equal(reads,0);
});

function purgeFixture(){
 const e=environment();e.login();const model=e.model();e.call('/api/team/initialize',{management:model.data,records:{}});e.call('/api/team/checkin',{memberId:'person-1',requestId:crypto.randomUUID()});
 const state=e.call('/api/team/state',{},'GET').body,before=state.config.programs[0];e.call('/api/team/config',{changes:[{type:'programs',id:before.id,before,after:{...before,active:false}}]});return e;
}
function previewPurge(e){const plan=e.call('/api/team/program-purge',{action:'preview',programId:'program-1'});assert.equal(plan.status,200);for(const month of plan.body.months)assert.equal(e.call('/api/team/program-purge',{action:'backup',programId:'program-1',ticket:plan.body.ticket,month}).status,200);return plan.body}
function startPurge(e,plan){return e.call('/api/team/program-purge',{action:'start',programId:'program-1',ticket:plan.ticket,confirmName:plan.program.name,backupAcknowledged:true})}
function finishPurge(e){let result;for(let i=0;i<20;i++){result=e.call('/api/team/program-purge',{action:'step',programId:'program-1'});assert.equal(result.status,200);if(result.body.done)return result}throw Error('purge did not finish: '+JSON.stringify(result))}
test('완전 삭제는 관리자·종료 상태·백업·프로그램명·미리보기 최신 여부를 확인한다',()=>{
 const unauth=environment();assert.equal(unauth.call('/api/team/program-purge',{action:'preview',programId:'program-1'}).status,401);
 const e=purgeFixture(),plan=e.call('/api/team/program-purge',{action:'preview',programId:'program-1'}).body;assert.equal(startPurge(e,plan).status,400);
 const p=previewPurge(e);assert.equal(e.call('/api/team/program-purge',{action:'start',programId:'program-1',ticket:p.ticket,confirmName:'다른 이름',backupAcknowledged:true}).status,400);
 e.call('/api/team/config',{changes:[{type:'calendarNotes',id:'new-note',before:null,after:{id:'new-note',date:'2026-10-29',text:'다른 수정',active:true}}]});assert.equal(startPurge(e,p).status,409);
});
test('완전 삭제는 센터 일출결과 이용인·수동 시트 칸을 보존하고 프로그램 연결을 실제 제거한다',()=>{
 const e=purgeFixture(),sheet=e.sheets.get('검증 실적');sheet.rows[1][1]='기관 수동 기록';const plan=previewPurge(e);assert.equal(startPurge(e,plan).status,200);finishPurge(e);
 const state=e.call('/api/team/state',{},'GET').body;assert.equal(state.config.programs.length,0);assert.equal(state.config.schedules.length,0);assert.equal(state.entries.length,0);assert.equal(state.config.members.length,1);assert.equal(state.records['2026-10-29:person-1'],'출석');assert.deepEqual(state.purgedProgramIds,['program-1']);assert.equal(sheet.rows[1][0],'');assert.equal(sheet.rows[1][1],'기관 수동 기록');
 assert.equal(e.call('/api/team/config',{changes:[{type:'programs',id:'program-1',before:null,after:plan.program}]}).status,409);
});
test('삭제 도중 저장 실패하면 진행 원본을 유지하며 같은 작업을 재개한다',()=>{
 const e=purgeFixture(),plan=previewPurge(e);startPurge(e,plan);e.fail();assert.equal(e.call('/api/team/program-purge',{action:'step',programId:'program-1'}).status,500);
 const state=e.call('/api/team/state',{},'GET').body;assert.equal(state.entries.length,1);assert.equal(state.entries[0].checked,true);finishPurge(e);assert.equal(e.call('/api/team/state',{},'GET').body.entries.length,0);
});
test('시트 충돌이 있으면 원본 실적 제거를 보류하고 오류를 고친 뒤 다시 처리한다',()=>{
 const e=purgeFixture(),plan=previewPurge(e);startPurge(e,plan);e.call('/api/team/program-purge',{action:'step',programId:'program-1'});const sheet=e.sheets.get('검증 실적'),name=sheet.rows[1][0];sheet.rows[1][0]='시트 수동 변경';
 const blocked=e.call('/api/team/program-purge',{action:'step',programId:'program-1'});assert.match(blocked.body.error,/시트/);assert.equal(e.call('/api/team/state',{},'GET').body.entries.length,1);sheet.rows[1][0]=name;finishPurge(e);
});
test('삭제 진행 중 다른 직원의 복구·일정 추가·프로그램 정정을 막는다',()=>{
 const e=purgeFixture(),plan=previewPurge(e);startPurge(e,plan);
 assert.equal(e.call('/api/team/config',{changes:[{type:'programs',id:'program-1',before:plan.program,after:{...plan.program,active:true}}]}).status,409);
 assert.equal(e.call('/api/team/config',{changes:[{type:'schedules',id:'late',before:null,after:{id:'late',programId:'program-1',active:true}}]}).status,409);
 const state=e.call('/api/team/state',{},'GET').body;assert.equal(e.call('/api/team/program-attendance',{date:'2026-10-29',memberId:'person-1',scheduleId:'schedule-1',entryId:state.entries[0].id,checked:true,expectedVersion:state.entries[0].version}).status,409);
});

test('같은 영역의 다른 프로그램 실적은 완전 삭제로 지워지지 않는다',()=>{
 const e=environment();e.login();const model=e.model(),p=model.save('programs','',{name:'보존 프로그램',areaId:'area-1',facilitatorIds:model.data.programs[0].facilitatorIds},'2026-10-29');model.save('schedules','',{programId:p.id,communityId:'community-1',weekdays:[1,2,3,4,5],start:'13:00',end:'14:30',location:'다른 방',audienceMode:'community'},'2026-10-29');e.call('/api/team/initialize',{management:model.data,records:{}});e.call('/api/team/checkin',{memberId:'person-1',requestId:crypto.randomUUID()});
 let state=e.call('/api/team/state',{},'GET').body;const before=state.config.programs.find(p=>p.id==='program-1');e.call('/api/team/config',{changes:[{type:'programs',id:'program-1',before,after:{...before,active:false}}]});const plan=previewPurge(e);startPurge(e,plan);finishPurge(e);state=e.call('/api/team/state',{},'GET').body;
 assert.equal(state.config.programs.length,1);assert.equal(state.config.programs[0].id,p.id);assert.equal(state.entries.length,1);assert.equal(state.entries[0].checked,true);assert.equal(e.sheets.get('검증 실적').rows[1][0],'검증 이용인');
});
test('삭제 월의 이전 저장 뱅크를 정리한 뒤 완료하며 예약 작업으로도 마무리된다',()=>{
 const e=purgeFixture(),plan=previewPurge(e);startPurge(e,plan);
 for(let i=0;i<20;i++){e.call('/api/team/maintenance');if(!e.call('/api/team/program-purge',{action:'status'}).body.jobs.length)break}
 assert.equal(e.call('/api/team/program-purge',{action:'status'}).body.jobs.length,0);
 const book=e.context.SpreadsheetApp.openById('test-book'),manifest=e.context.sharedManifest_(book),current=manifest.months['2026-10'];
 assert.equal(e.context.sharedMonth_(book,manifest,'2026-10').entries.length,0);
 const oldName=current.sheet.endsWith('_A')?current.sheet.slice(0,-1)+'B':current.sheet.slice(0,-1)+'A',old=e.sheets.get(oldName);
 assert.ok(old.rows.every(row=>!row[0]));
});

test('한 번도 시트에 전송되지 않은 담당 미지정 실적도 안전하게 완전 삭제한다',()=>{
 const e=environment();e.login();const model=e.model();model.data.programs[0].active=false;e.call('/api/team/initialize',{management:model.data,records:{}});
 const book=e.context.SpreadsheetApp.openById('test-book'),manifest=e.context.sharedManifest_(book),entry={id:'never-sent',programId:'program-1',scheduleId:'schedule-1',memberId:'person-1',name:'검증 이용인',date:'2026-10-29',start:'10:00',end:'11:30',area:'신체적 건강',program:'첫 활동',communityId:'community-1',community:'검증 소속',staff:'',reportMode:'program',reportStaff:[],checked:true,version:1};
 const month={records:{'2026-10-29:person-1':'출석'},days:{},entries:[entry],requests:{},reports:{},reconcile:[],audit:[]};e.context.sharedQueueReports_(month,'person-1','2026-10-29');Object.values(month.reports).forEach(r=>{r.sync='error';r.error='실적 담당 미지정'});e.context.sharedSaveMonth_(book,manifest,'2026-10',month);e.context.sharedCommit_(book,manifest);
 const plan=previewPurge(e);startPurge(e,plan);finishPurge(e);assert.equal(e.call('/api/team/state',{},'GET').body.entries.length,0);
});

test('공용 관리자와 공개 연결 상태는 운영 설정을 읽지 않고 개별 직원 상태는 검증한다',()=>{
 const e=environment();e.login();e.call('/api/team/initialize',{management:e.model().data,records:{}});
 let reads=0;const original=e.context.sharedConfig_;e.context.sharedConfig_=function(...args){reads++;return original(...args)};
 assert.equal(e.call('/api/team/status',{},'GET').body.authenticated,true);assert.equal(e.call('/api/integration-status',{},'GET').body.authenticated,true);assert.equal(reads,0);
 e.logout();assert.equal(e.call('/api/team/status',{},'GET').body.authenticated,false);assert.equal(reads,0);
 e.context.sharedSession_=()=> 'staff:removed-staff';assert.equal(e.call('/api/team/status',{},'GET').body.authenticated,false);assert.equal(reads,1);
});
test('12건 일괄 반영은 문서를 다시 열지 않고 전송 이력 전체는 한 번만 읽는다',()=>{
 const e=environment(),book=e.context.SpreadsheetApp.openById('test-book'),props=e.context.sharedProps_(),month={entries:[],reports:{}};
 // Seed one confirmed row so the batch has an existing journal to load.
 const source={id:'seed',memberId:'m-seed',name:'초기',date:'2026-10-28',area:'신체적 건강',communityId:'community-1',staff:'직원',start:'10:00',checked:true,version:1};e.context.writeProjectedPerformance_(source,props);
 for(let i=0;i<12;i++){const entry={...source,id:'entry-'+i,memberId:'m-'+i,name:'이용인 '+i,date:'2026-10-29'};month.entries.push(entry);e.context.sharedQueueReports_(month,entry.memberId,entry.date)}
 let opens=0,ledgerReads=0;const open=e.context.SpreadsheetApp.openById;e.context.SpreadsheetApp.openById=(...args)=>{opens++;return open(...args)};
 const ledger=e.sheets.get('__CH_PERFORMANCE_V1'),get=ledger.getRange.bind(ledger);ledger.getRange=(row,col,height,width)=>{const range=get(row,col,height,width),read=range.getValues;range.getValues=function(){if(row===2&&col===1&&width===7)ledgerReads++;return read.call(this)};return range};
 assert.equal(e.context.sharedFlushMonth_(month,12,undefined,book),12);assert.equal(opens,0);assert.equal(ledgerReads,1);
 const destinations=ledger.rows.slice(1).map(row=>row[3]);assert.equal(new Set(destinations).size,13);assert.equal(month.entries.filter(e=>e.sync==='synced').length,12);
});
test('빈 실적 대기열은 시트와 전송 이력을 읽거나 행별 해시를 계산하지 않는다',()=>{
 const e=environment();e.context.sharedReportsConfigured_=()=>{throw Error('unnecessary properties read')};e.context.sharedBook_=()=>{throw Error('unnecessary open')};e.context.sharedHash_=()=>{throw Error('unnecessary hash')};assert.equal(e.context.sharedFlushMonth_({entries:[{id:'e'}],reports:{}},12),0);
});
test('새 실적 동기화 상태는 원본 ID 연결로 갱신하고 다른 기록은 건드리지 않는다',()=>{
 const e=environment(),month={entries:[{id:'one',sync:'pending'},{id:'two',sync:'pending'},{id:'other',sync:'error',error:'기존 오류'}]};e.context.sharedHash_=()=>{throw Error('unnecessary hash')};e.context.sharedApplyReportSync_(month,[{entry:{id:'r',allSourceIds:['one','two']},sync:'synced',error:''}]);assert.equal(month.entries[0].sync,'synced');assert.equal(month.entries[1].sync,'synced');assert.equal(month.entries[2].error,'기존 오류');
});
test('다음 처리의 캐시는 새로 만들고 외부 수동 변경 충돌을 계속 감지한다',()=>{
 const e=environment(),props=e.context.sharedProps_(),entry={id:'one',memberId:'m',name:'이용인',date:'2026-10-29',area:'건강',communityId:'community-1',staff:'직원',checked:true,version:1};
 e.context.writeProjectedPerformance_(entry,props);e.sheets.get('검증 실적').rows[1][0]='외부 수동 변경';assert.throws(()=>e.context.writeProjectedPerformance_({...entry,checked:false,version:2},props),/수동 이동·변경/);assert.equal(e.sheets.get('검증 실적').rows[1][0],'외부 수동 변경');
});

test('공개 초기화 한 요청에 인증 상태·검증된 공휴일·오늘 자료를 함께 반환한다',()=>{
 const e=environment();e.login();const model=e.model();model.data.calendarNotes=[{id:'note',date:'2026-10-29',text:'비공개 직원 일정'}];model.data.schedules.push({...model.data.schedules[0],id:'old',validTo:'2025-12-31'});model.data.enrollments.push({id:'old-enrollment',scheduleId:'old',memberId:'person-1',from:'2025-01-01',to:'2025-12-31',active:true});
 e.call('/api/team/initialize',{management:model.data,records:{}});e.logout();const response=e.call('/api/team/bootstrap',{},'GET');assert.equal(response.status,200);const data=response.body;assert.equal(data.team.service,'ch-team-api');assert.equal(data.team.authenticated,false);assert.equal(data.holidays.ok,true);assert.equal(data.scope,'today');assert.equal(data.config.schedules.length,1);assert.equal(data.config.enrollments.length,0);assert.equal(data.config.staff.length,0);assert.equal(data.config.calendarNotes,undefined);assert.equal(data.entries.length,0);assert.ok(data.timing.totalMs>=0);
});
test('초기 공개 스냅샷 캐시는 설정·월 자료를 다시 읽지 않으며 새 출석 후 즉시 무효화된다',()=>{
 const e=environment();e.login();e.call('/api/team/initialize',{management:e.model().data,records:{}});e.logout();e.call('/api/team/bootstrap',{},'GET');let configReads=0,monthReads=0;const config=e.context.sharedConfig_,month=e.context.sharedMonth_;e.context.sharedConfig_=function(...args){configReads++;return config(...args)};e.context.sharedMonth_=function(...args){monthReads++;return month(...args)};
 const warm=e.call('/api/team/bootstrap',{},'GET');assert.equal(warm.body.timing.cacheHit,true);assert.equal(configReads,0);assert.equal(monthReads,0);
 assert.equal(e.call('/api/team/checkin',{memberId:'person-1',requestId:crypto.randomUUID()}).status,200);configReads=0;monthReads=0;
 const fresh=e.call('/api/team/bootstrap',{},'GET');assert.equal(fresh.body.records['2026-10-29:person-1'],'출석');assert.equal(configReads,1);assert.equal(monthReads,1);assert.notEqual(fresh.body.timing.cacheHit,true);
});
test('관리자 초기화는 공개 캐시를 재사용하지 않고 직원 일정과 전체 자료를 유지한다',()=>{
 const e=environment();e.login();const model=e.model();model.data.calendarNotes=[{id:'note',date:'2026-10-29',text:'직원 일정'}];e.call('/api/team/initialize',{management:model.data,records:{}});e.logout();e.call('/api/team/bootstrap',{},'GET');e.login();const data=e.call('/api/team/bootstrap',{},'GET').body;assert.equal(data.scope,'admin');assert.equal(data.team.authenticated,true);assert.equal(data.config.calendarNotes.length,1);assert.ok(data.config.staff.length>0);
});
test('공개 오늘 자료의 배정은 원본의 당일 대체·개별 배정·소속 이력과 동일하다',()=>{
 const e=environment(),model=e.model(),second=model.save('members','',{name:'다른 사람',communityId:'community-1'},'2026-10-01'),schedule=model.data.schedules[0];schedule.audienceMode='individual';model.data.enrollments=[{id:'today',memberId:'person-1',scheduleId:schedule.id,from:'2026-10-01',active:true},{id:'future',memberId:second.id,scheduleId:schedule.id,from:'2027-01-01',active:true}];model.setDayOverride(schedule.id,'2026-10-29',{kind:'replace',programId:'program-1',start:'10:30',end:'11:40',location:'대체 장소',reason:'일정 변경'});
 const month={records:{},days:{},entries:[]},holiday={ok:true,year:'2026',dates:{},fetchedAt:1},data=e.context.sharedPublicToday_(model.data,month,'2026-10-29',holiday,1),projected=new e.context.ManagementStore({...data.config,days:data.days,entries:[]});projected.holidays={};
 const original=model.schedulesOn('2026-10-29'),actual=projected.schedulesOn('2026-10-29');assert.equal(actual.length,original.length);assert.equal(actual[0].start,'10:30');assert.equal(actual[0].location,'대체 장소');assert.deepEqual([...projected.eligibleMembers(actual[0],'2026-10-29').map(m=>m.id)],[...model.eligibleMembers(original[0],'2026-10-29').map(m=>m.id)]);
});
test('공휴일 외부 확인은 잠금 밖에서 수행하고 실패한 초기화는 출석 준비로 반환하지 않는다',()=>{
 const e=environment();let locks=0;e.context.LockService.getScriptLock=()=>{locks++;throw Error('must not reach lock')};e.context.sharedHolidays_=()=>{throw Error('공휴일 서버 연결 실패')};const result=e.call('/api/team/bootstrap',{},'GET');assert.equal(result.status,503);assert.equal(locks,0);assert.equal(result.body.initialized,undefined);
});
test('공개 스냅샷 캐시 저장이 실패해도 검증된 원본 응답을 반환한다',()=>{
 const e=environment();e.login();e.call('/api/team/initialize',{management:e.model().data,records:{}});e.logout();const original=e.context.CacheService.getScriptCache;e.context.CacheService.getScriptCache=()=>{const cache=original();return {...cache,put:(key,...args)=>{if(key.startsWith('kiosk:v1:'))throw Error('cache unavailable');return cache.put(key,...args)}}};assert.equal(e.call('/api/team/bootstrap',{},'GET').status,200);
});

test('첫 수요일의 공개 초기 자료는 오후를 제외하고 종일 일정을 오전으로 유지한다',()=>{
 const e=environment(),model=e.model();model.data.schedules[0].start='10:00';model.data.schedules[0].end='15:40';model.data.schedules[0].slotId='all-day';
 model.data.schedules.push({...model.data.schedules[0],id:'pm-only',start:'13:00',end:'15:40'});
 const data=e.context.sharedPublicToday_(model.data,{records:{},days:{},entries:[]},'2026-11-04',{dates:{}},1),projected=new e.context.ManagementStore({...data.config,days:{},entries:[]}),actual=projected.schedulesOn('2026-11-04');assert.equal(actual.length,1);assert.equal(actual[0].end,'13:00');
});
test('공개 오늘 자료는 원본 소속 이력을 오늘 기준으로 반영하며 미래 이동을 앞당기지 않는다',()=>{
 const e=environment(),model=e.model();model.data.communities.push({id:'next',name:'미래 대기실',active:true});const member=model.data.members[0];member.communityId='next';member.history=[{from:'2020-01-01',communityId:'community-1'},{from:'2027-01-01',communityId:'next'}];
 const data=e.context.sharedPublicToday_(model.data,{records:{},days:{},entries:[]},'2026-10-29',{dates:{}},1);assert.equal(data.config.members[0].communityId,'community-1');
});

test('과거 운영 자료가 많아도 공개 첫 화면에는 오늘 프로그램과 일정만 담는다',()=>{
 const e=environment(),model=e.model();
 for(let i=0;i<100;i++){model.data.programs.push({id:'past-p-'+i,name:'과거 프로그램 '+i,areaId:'area-1',active:false,facilitatorIds:[]});model.data.schedules.push({id:'past-s-'+i,programId:'past-p-'+i,start:'10:00',end:'11:30',weekdays:[1,2,3,4,5],validFrom:'2020-01-01',validTo:'2025-12-31',active:true,communityId:'community-1'});model.data.enrollments.push({id:'past-e-'+i,scheduleId:'past-s-'+i,memberId:'person-1',from:'2020-01-01',to:'2025-12-31',active:false})}
 const data=e.context.sharedPublicToday_(model.data,{records:{},days:{},entries:[]},'2026-10-29',{dates:{}},1);
 assert.equal(data.config.programs.length,1);assert.equal(data.config.schedules.length,1);assert.equal(data.config.enrollments.length,0);assert.ok(JSON.stringify(data.config).length<JSON.stringify(model.data).length*.3);
});
test('초기 캐시에 잘못된 내용이 있으면 원본을 다시 읽어 화면을 준비한다',()=>{
 const e=environment();e.login();e.call('/api/team/initialize',{management:e.model().data,records:{}});e.logout();e.call('/api/team/bootstrap',{},'GET');const original=e.context.CacheService.getScriptCache;e.context.CacheService.getScriptCache=()=>{const cache=original();return {...cache,get:key=>key.startsWith('kiosk:v1:')?'{}':cache.get(key)}};
 const data=e.call('/api/team/bootstrap',{},'GET').body;assert.equal(data.initialized,true);assert.equal(data.config.members.length,1);assert.notEqual(data.timing.cacheHit,true);
});

test('기존 실적 담당자 변경은 확인한 기간·요일의 실적만 옮기고 출석과 참여 상태를 보존한다',()=>{
 const e=environment();e.login();const model=e.model(),first=model.list('staff')[0],second=model.save('staff','',{name:'새 담당'},'2026-10-01'),s=model.data.schedules[0];
 s.facilitatorIds=[first.id];s.reportStaffByWeekday={4:first.id};s.weekdays=[4];s.validFrom='2026-10-01';s.validTo='2026-12-31';model.data.programs[0].facilitatorIds=[first.id];
 e.call('/api/team/initialize',{management:model.data,records:{}});e.call('/api/team/checkin',{memberId:'person-1',participation:'both',requestId:crypto.randomUUID()});
 const before=e.call('/api/team/state',{month:'2026-10'},'GET').body;
 const command={scheduleId:s.id,previousStaffId:first.id,staffId:second.id,from:'2026-10-01',to:'2026-10-29',month:'2026-10'};
 const preview=e.call('/api/team/report-owner-history',{...command,preview:true});assert.equal(preview.status,200);assert.equal(preview.body.count,1);
 assert.equal(e.call('/api/team/report-owner-history',{...command,token:'stale'}).status,409);
 assert.equal(e.call('/api/team/report-owner-history',{...command,token:preview.body.token}).body.changed,1);
 const after=e.call('/api/team/state',{month:'2026-10'},'GET').body;assert.deepEqual(after.records,before.records);assert.deepEqual(after.days,before.days);assert.equal(after.entries[0].checked,true);assert.equal(after.entries[0].reportStaff[0].id,second.id);assert.deepEqual(after.config.schedules,before.config.schedules);
 e.call('/api/team/maintenance');assert.equal(e.sheets.get(first.name+' 실적').rows[1][0],'');assert.equal(e.sheets.get(second.name+' 실적').rows[1][0],'검증 이용인');
 const retry=e.call('/api/team/report-owner-history',{...command,preview:true});assert.equal(retry.body.count,0);
 e.logout();assert.equal(e.call('/api/team/report-owner-history',{...command,preview:true}).status,401);
});

test('실적 이름 정렬·빈 행 정리 후에도 수기 열과 재시도·취소·재출석의 행 연결이 유지된다',()=>{
 const e=environment(),props=e.context.PropertiesService.getScriptProperties(),book=e.context.SpreadsheetApp.openById('test-book');
 const staff={id:'sort-staff',name:'정렬 직원'},entry=(id,name,checked=true,version=1)=>({id,memberId:id,name,date:'2026-10-29',area:'영역',program:'프로그램',reportMode:'program',reportKey:'key-'+id,destinationStaff:staff,staff:staff.name,checked,version});
 let ctx=e.context.performanceWriteContext_(book);e.context.writePerformanceToTab_(entry('z','최이용'),props,ctx);e.context.writePerformanceToTab_(entry('a','강이용'),props,ctx);
 const sheet=e.sheets.get('정렬 직원 실적');sheet.rows[1][1]='최 수기';sheet.rows[1][9]='=1+2';sheet.rows[2][1]='강 수기';e.context.performanceSortTabs_(ctx);
 assert.equal(sheet.rows[1][0],'강이용');assert.equal(sheet.rows[1][1],'강 수기');assert.equal(sheet.rows[2][1],'최 수기');assert.equal(sheet.rows[2][9],'=1+2');
 // Simulate a lost journal update after sorting: the old row index points at another person.
 const ledger=e.sheets.get('__CH_PERFORMANCE_V1');ledger.rows[1][3]=2;
 ctx=e.context.performanceWriteContext_(book);e.context.writePerformanceToTab_(entry('z','최이용',false,2),props,ctx);e.context.performanceSortTabs_(ctx);
 assert.equal(sheet.rows[1][0],'강이용');assert.equal(sheet.rows[2][0],'');assert.equal(sheet.rows[2][1],'최 수기');assert.equal(sheet.rows[2][9],'=1+2');
 ctx=e.context.performanceWriteContext_(book);e.context.writePerformanceToTab_(entry('z','최이용',true,3),props,ctx);e.context.performanceSortTabs_(ctx);assert.equal(sheet.rows.filter(r=>r[13]==='key-z').length,1);assert.equal(sheet.rows[2][0],'최이용');
 ctx=e.context.performanceWriteContext_(book);e.context.writePerformanceToTab_(entry('a','강이용',false,2),props,ctx);sheet.rows[1][1]='';e.context.performanceSortTabs_(ctx);assert.equal(sheet.rows[1][0],'최이용');
});

test('연간 집계는 월별 중복과 미래 참여를 제외하고 과거 정정 후 해당 월만 다시 읽는다',()=>{
 const e=environment(),report=()=>e.call('/api/team/annual-counts',{year:'2026',scope:'all'});
 assert.equal(report().status,401);e.login();const model=e.model();
 e.call('/api/team/initialize',{management:model.data,records:{}});
 const c=e.context,book=c.sharedBook_(),manifest=c.sharedManifest_(book);
 function put(key,entries){const month=c.sharedMonth_(book,manifest,key);month.entries=entries;c.sharedSaveMonth_(book,manifest,key,month);c.sharedCommit_(book,manifest)}
 const entry={programId:'program-1',memberId:'m',date:'2026-09-01',checked:true};
 put('2026-09',[entry,{...entry,scheduleId:'another'}]);
 put('2026-10',[{...entry,date:'2026-10-01'},{...entry,date:'2026-10-30'}]);
 const reads=[],read=c.sharedMonth_;c.sharedMonth_=(book,m,k)=>{reads.push(k);return read(book,m,k)};
 const first=report();assert.equal(first.status,200);assert.equal(first.body.totals.present,2);assert.equal(first.body.months.length,12);
 assert.deepEqual(reads,['2026-09','2026-10']);reads.length=0;
 assert.equal(report().body.rows[0].monthly['2026-09'],1);assert.deepEqual(reads,[]);
 put('2026-09',[{...entry,checked:false}]);reads.length=0;
 assert.equal(report().body.totals.present,1);assert.deepEqual(reads,['2026-09']);
});
test('검증된 공개 초기 자료와 변경 없는 조회는 저장 잠금 중에도 반환한다',()=>{
 const e=environment();e.login();e.call('/api/team/initialize',{management:e.model().data,records:{}});e.logout();
 const first=e.call('/api/team/bootstrap',{},'GET').body;
 e.context.LockService.getScriptLock=()=>({tryLock:()=>false});
 const warm=e.call('/api/team/bootstrap',{},'GET');
 assert.equal(warm.status,200);assert.equal(warm.body.timing.lockMs,0);assert.equal(warm.body.scope,'today');
 assert.equal(e.call('/api/team/state?since='+first.revision,{},'GET').body.unchanged,true);
 assert.equal(e.call('/api/team/checkin',{memberId:'person-1',requestId:crypto.randomUUID()}).status,409);
});

test('시트 전송 대기 진단은 인증 후 대기 건수와 처리 시각을 보여준다',()=>{
 const e=environment();e.login();e.call('/api/team/initialize',{management:e.model().data,records:{}});
 e.context.sharedCanDeferReports_=()=>true;
 const input={memberId:'person-1',date:'2026-10-29',status:'출석',participation:'both',deferReports:true,requestId:crypto.randomUUID()};
 assert.equal(e.call('/api/team/attendance',input).status,200);
 const pending=e.call('/api/team/queue-status').body;
 assert.equal(pending.count,1);assert.ok(Date.parse(pending.oldest));
 e.call('/api/team/maintenance');const done=e.call('/api/team/queue-status').body;
 assert.equal(done.count,0);assert.ok(Date.parse(done.last));
 e.logout();assert.equal(e.call('/api/team/queue-status').status,401);
});
test('새 소속 저장 시 실적 탭을 만들지 않고 월간 일정 수정 계정을 서버에서 붙인다',()=>{
 const e=environment();e.login();e.call('/api/team/initialize',{management:e.model().data,records:{}});
 const changes=[{type:'communities',id:'room-new',before:null,after:{id:'room-new',name:'새 대기실',active:true}},
 {type:'calendarNotes',id:'event-1',before:null,after:{id:'event-1',date:'2026-10-29',text:'검증 일정',staffName:'담당자',time:'',active:true}}];
 const result=e.call('/api/team/config',{changes});assert.equal(result.status,200,JSON.stringify(result.body));
 assert.equal(e.sheets.has('새 대기실 실적 기록'),false);
 const meta=result.body.calendarEdits['event-1'];assert.equal(meta.actor,'공용 관리자');assert.ok(Date.parse(meta.time));
 assert.deepEqual(e.call('/api/team/state?month=2026-10',{},'GET').body.config.calendarEdits['event-1'],meta);
 e.logout();assert.equal(e.call('/api/team/bootstrap',{},'GET').body.config.calendarEdits,undefined);
});
test('휴관일을 이전 달에서 옮기면 두 달만 재집계 대상이 된다',()=>{
 const e=environment(),match=e.context.sharedChangedDates_([{type:'closures',before:{date:'2026-08-31'},after:{date:'2026-10-01'}}]);
 assert.deepEqual(['2026-07','2026-08','2026-09','2026-10','2026-11'].filter(match.month),['2026-08','2026-10']);
});

test('직원이 다음 달 출석을 입력·취소·재입력하면 운영일 전 시트 전송과 실적 집계는 대기한다',()=>{
 const e=environment();e.login();e.call('/api/team/initialize',{management:e.model().data,records:{}});
 const date='2026-11-05',save=status=>e.call('/api/team/attendance',{memberId:'person-1',date,status,requestId:crypto.randomUUID()});
 assert.equal(save('출석').status,200);assert.equal(save('결석').status,200);assert.equal(save('출석').status,200);
 assert.equal(e.call('/api/team/state?month=2026-11',{},'GET').body.records[date+':person-1'],'출석');
 assert.equal(e.call('/api/team/annual-counts',{year:'2026',scope:'all'}).body.totals.present,0);
 e.call('/api/team/maintenance');assert.equal(e.sheets.has('검증 실적'),false);
 e.context.sharedToday_=()=>date;
 e.call('/api/team/maintenance');assert.ok(e.sheets.has('검증 실적'));
 assert.equal(e.call('/api/team/annual-counts',{year:'2026',scope:'all'}).body.totals.present,1);
});

test('관리자 로그인 성공 시 요청한 월 자료를 한 응답에 보내고 인증 실패와 일반 로그인은 자료를 보내지 않는다',()=>{
 const e=environment();e.login();e.call('/api/team/initialize',{management:e.model().data,records:{}});
 const expected=e.call('/api/team/state?month=2026-10',{},'GET').body;e.logout();
 const login=(password,extra)=>e.call('/api/integration-login',{password,...extra});
 const failed=login('bad',{dashboardMonth:'2026-10'});assert.equal(failed.status,401);assert.equal(failed.body.dashboard,undefined);
 assert.equal(login('test-password-123',{}).body.dashboard,undefined);
 const result=login('test-password-123',{dashboardMonth:'2026-10'});assert.equal(result.status,200);
 assert.equal(result.body.dashboard.month,'2026-10');assert.deepEqual(result.body.dashboard.state,expected);
});
test('화요일 그룹활동 참여자를 네 직원에게 개별 배정하면 각 시트에는 담당 인원만 한 번씩 기록한다',()=>{
 const e=environment(),model=e.model(),day='2026-10-27';e.context.sharedToday_=()=>day;
 const names=['직원1','직원2','직원3','직원4'],staff=[model.data.staff[0],...names.slice(1).map(name=>model.save('staff','',{name},day))];
 const ids=staff.map(s=>s.id),members=Array.from({length:8},(_,i)=>model.save('members','',{name:'참여자'+i,communityId:'community-1'},day));
 model.save('programs','program-1',{name:'그룹활동',facilitatorIds:ids},day);
 model.save('schedules','schedule-1',{weekdays:[2],validFrom:day,facilitatorIds:ids,audienceMode:'individual',reportAssignmentMode:'participant',reportStaffByWeekday:{}},day);
 model.assignParticipants('schedule-1',members.map(m=>m.id),day,'individual',Object.fromEntries(members.map((m,i)=>[m.id,ids[i%4]])));
 e.props.set('SHEET_TAB_MAP','{}');e.login();assert.equal(e.call('/api/team/initialize',{management:model.data,records:{}}).status,200);
 for(const m of members){
  const input={memberId:m.id,date:day,scheduleId:'schedule-1',programId:'program-1',requestId:crypto.randomUUID()};
  assert.equal(e.call('/api/team/checkin',input).status,200);assert.equal(e.call('/api/team/checkin',input).status,200);
 }
 staff.forEach((s,i)=>assert.deepEqual(e.sheets.get(s.name+' 실적').rows.slice(1).map(r=>r[0]).sort(),[members[i].name,members[i+4].name].sort()));
});
