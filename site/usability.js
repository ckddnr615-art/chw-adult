/* The kiosk offers photo-first check-in and a program-by-program roster. */
let participantSearchQuery='',participantSearchOpen=false,kioskScheduleKey='',kioskPeriod='';
const kioskTime=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
function kioskProgramKey(schedule){return ManagementStore.programAttendanceKey(schedule.id,schedule.program.id)}
function photoFirstSchedule(items,time){
 const running=items.filter(item=>item.start<=time&&time<item.end);
 if(running.length)return running.length===1?running[0]:null;
 const upcoming=items.filter(item=>item.start>time&&(time<'13:00'?item.start<'13:00':item.start>='13:00'));
 return upcoming.length===1?upcoming[0]:null;
}
function publicProgramRoster(schedule,schedules){
 const confirmed=new Set(kioskProgramCheckins[kioskProgramKey(schedule)]||[]);
 const members=management.eligibleMembers(schedule,date,schedules);
 const assigned=new Set(members.map(member=>member.id));
 for(const id of confirmed){
  if(assigned.has(id))continue;
  const member=management.find('members',id);
  if(member&&member.active!==false&&status(member)==='출석')members.push(member);
 }
 const present=members.filter(member=>confirmed.has(member.id)&&status(member)==='출석');
 const absent=members.filter(member=>status(member)==='결석');
 const waiting=members.filter(member=>status(member)!=='결석'&&!(status(member)==='출석'&&confirmed.has(member.id)));
 return {members,present,absent,waiting};
}
function selectedKioskProgram(){return management.schedulesOn(date).find(schedule=>kioskProgramKey(schedule)===kioskScheduleKey)}
function activeKioskPeriod(schedules){
 if(kioskPeriod&& (kioskPeriod!=='all-day'||schedules.some(item=>ManagementStore.scheduleSlot(item)==='all-day')))return kioskPeriod;
 return kioskTime.format(new Date())<'13:00'?'morning':'afternoon';
}
function kioskProgramChoices(schedules,period){
 const slots=ManagementStore.timeSlots().filter(({id})=>id!=='all-day'||schedules.some(item=>ManagementStore.scheduleSlot(item)===id));
 const icons={morning:'☀',afternoon:'◑','all-day':'◷'};
 const tabs='<div class="kiosk-period-controls" role="group" aria-label="프로그램 시간대">'+slots.map(({id,name})=>'<button type="button" class="secondary" data-kiosk-period="'+id+'" aria-pressed="'+(id===period)+'" aria-controls="kioskPeriodPrograms"><span aria-hidden="true">'+icons[id]+'</span> '+name+'</button>').join('')+'</div>';
 const items=schedules.filter(schedule=>ManagementStore.scheduleSlot(schedule)===period);
 return `${tabs}<div id="kioskPeriodPrograms">${items.length?`<div class="kiosk-program-grid">${items.map(schedule=>{
   const {members,present}=publicProgramRoster(schedule,schedules);
   const key=kioskProgramKey(schedule),index=[...schedule.program.id].reduce((n,c)=>(31*n+c.charCodeAt(0))%AFFILIATION_SHAPES.length,0);
   return `<button class="kiosk-program-card" type="button" data-kiosk-program="${esc(key)}" aria-pressed="${key===kioskScheduleKey}" aria-expanded="${key===kioskScheduleKey}"><span class="communityicon ${['green','blue','orange','purple'][index%4]}">${groupIcon(index,AFFILIATION_SHAPES[index][0])}</span><span><strong>${esc(schedule.program.name)}</strong><small>${esc(schedule.start)} ~ ${esc(schedule.end)} · ${esc(schedule.location||'장소 미정')}</small><span class="kiosk-program-count">총원 ${members.length}명 / 출석 ${present.length}명</span></span></button>`;
 }).join('')}</div>`:'<p>이 시간대에는 프로그램이 없어요.</p>'}</div>`;
}
function kioskProgramSummary(schedule){
 const {members,present,absent,waiting}=publicProgramRoster(schedule);
 const waitingList=(title,list)=>`<div><h4>${title} <strong>${list.length}명</strong></h4><p>${list.map(member=>esc(member.name)).join(' · ')||'없어요'}</p></div>`;
 return `<section class="kiosk-program-summary" aria-labelledby="kioskProgramSummaryTitle"><div class="kiosk-program-summary-head"><div><h3 id="kioskProgramSummaryTitle" tabindex="-1">${esc(schedule.program.name)}</h3><p>총원 ${members.length}명 / <strong>출석 ${present.length}명</strong></p></div>${members.length?'<button type="button" class="primary" id="programPhotoPicker"><span aria-hidden="true">▣</span> 이 프로그램에서 내 사진 찾기</button>':''}</div><div class="kiosk-program-status">${waitingList('◷ 아직 안 왔어요',waiting)}${waitingList('− 오늘 못 와요',absent)}</div></section>`;
}
function replaceKioskDialog(content){
 if($('#dialog').open)$('#dialogcontent').innerHTML=content;
 else modal(content);
 $('#closeDialog').textContent='닫기';
 $('#dialog').scrollTop=0;$('#dialogcontent').scrollTop=0;
}
function kioskPhotoCheckinLabel(member,schedule){
 if(status(member)!=='출석')return '';
 if(!schedule)return '✓ 출석 기록 있음';
 return (kioskProgramCheckins[kioskProgramKey(schedule)]||[]).includes(member.id)?'✓ 출석 완료':'';
}
function showKioskPhotoPicker(schedule,page=0,communityId=''){
 const members=(schedule?publicProgramRoster(schedule).members:management.list('members').filter(member=>!communityId||management.memberGroupAt(member,date)===communityId)).slice().sort((a,b)=>a.name.localeCompare(b.name,'ko'));
 const continuous=!!communityId&&!schedule;
 const pageSize=continuous?Math.max(1,members.length):matchMedia('(max-width:620px)').matches?8:12,start=continuous?0:page*pageSize;
 replaceKioskDialog(`<h2 id="kioskPhotoTitle" tabindex="-1">내 사진을 눌러 주세요</h2>${schedule?'<p>'+esc(schedule.program.name)+'</p>':communityId?'<p>'+esc(management.communityName(communityId))+'</p>':''}<div class="kiosk-photo-grid">${members.slice(start,start+pageSize).map(member=>`<div class="kiosk-photo-option"><button type="button" class="personcard ${kioskPhotoCheckinLabel(member,schedule)?'has-checkin':''}" data-kiosk-person="${esc(member.id)}">${photoMarkup(member)}<b>${esc(member.name)}</b>${kioskPhotoCheckinLabel(member,schedule)?`<span class="kiosk-photo-completed">${kioskPhotoCheckinLabel(member,schedule)}</span>`:''}</button><button type="button" class="secondary" aria-label="${esc(member.name)} 이름 듣기" data-kiosk-read="${esc(member.name)}">🔊</button></div>`).join('')||'<p>오늘 등록된 참여자가 없어요.</p>'}</div>${members.length>pageSize?`<div class="kiosk-photo-pages"><button type="button" class="secondary" id="previousPhotos" ${page===0?'disabled':''}>← 이전 사진</button><button type="button" class="secondary" id="nextPhotos" ${start+pageSize>=members.length?'disabled':''}>다음 사진 →</button></div>`:''}`);
 $('#kioskPhotoTitle').focus();
 $('#dialogcontent').querySelectorAll('[data-kiosk-person]').forEach(button=>button.onclick=()=>openPublicCheckin(button.dataset.kioskPerson,schedule,communityId));
 $('#dialogcontent').querySelectorAll('[data-kiosk-read]').forEach(button=>button.onclick=()=>say(button.dataset.kioskRead,true));
 if($('#previousPhotos'))$('#previousPhotos').onclick=()=>{showKioskPhotoPicker(schedule,page-1,communityId);say('이전 사진이에요.')};
 if($('#nextPhotos'))$('#nextPhotos').onclick=()=>{showKioskPhotoPicker(schedule,page+1,communityId);say('다음 사진이에요.')};
 void hydratePhotos();
}
function openPublicCheckin(id,requestedSchedule,communityId=''){
 const member=management.find('members',id);
 if(!team.active||!team.programCheckin||!member||member.active===false)return;
 if(status(member)==='결석'){showAbsenceNotice();return}
 const assigned=management.personalSchedules(id,date);
 const schedule=requestedSchedule||photoFirstSchedule(assigned,kioskTime.format(new Date()));
 const agenda=assigned.length?'<section class="kiosk-person-agenda" aria-label="오늘 내 프로그램"><h3>오늘 내 프로그램</h3><ul>'+assigned.map(item=>{
  const checked=(kioskProgramCheckins[kioskProgramKey(item)]||[]).includes(id)&&status(member)==='출석';
  return '<li><button type="button" class="secondary" data-person-schedule="'+esc(kioskProgramKey(item))+'"><strong>'+esc(item.program.name)+'</strong><span>'+esc(item.start)+' ~ '+esc(item.end)+' · '+esc(item.location||'장소 미정')+'</span><span>'+(checked?'✓ 출석했어요':'출석 확인하기 →')+'</span></button></li>';
 }).join('')+'</ul></section>':'<p>오늘 배정된 프로그램이 없어요. 직원에게 알려 주세요.</p>';
 const key=schedule&&kioskProgramKey(schedule);
 const completed=key&&(kioskProgramCheckins[key]||[]).includes(id)&&status(member)==='출석';
 const instruction=!schedule?'지금 출석할 프로그램을 확인하기 어려워요. 가까운 직원에게 알려 주세요.':completed?'이 프로그램은 이미 출석했어요.':'내 사진이 맞으면 초록색 출석 버튼을 눌러 주세요.';
 const spoken=member.name+' 님. '+(schedule?schedule.program.name+'. ':'')+instruction;
 replaceKioskDialog(photoMarkup(member,'confirm-portrait')+`<h2>${esc(member.name)} 님이 맞나요?</h2>${schedule?`<p class="kiosk-confirm-program"><strong>${esc(schedule.program.name)}</strong><span>${esc(schedule.start)} ~ ${esc(schedule.end)} · ${esc(schedule.location||'장소 미정')}</span></p>`:''}<p>${instruction}</p><div class="kiosk-confirm-actions">${schedule&&!completed?'<button type="button" class="primary" id="confirmProgramCheckin">✓ 출석하기</button>':!schedule?'<button type="button" class="primary" id="kioskAskStaff">직원에게 도움 요청하기</button>':''}<button type="button" class="secondary" id="kioskReadConfirm">🔊 안내 듣기</button><button type="button" class="secondary" id="kioskBackToPhotos">← 사진으로 돌아가기</button></div>${agenda}`);
 void hydratePhotos();
 say(spoken);
 $('#kioskReadConfirm').onclick=()=>say(spoken,true);
 if($('#kioskAskStaff'))$('#kioskAskStaff').onclick=()=>say(member.name+' 님의 프로그램 출석 확인을 도와주세요.',true);
 $('#kioskBackToPhotos').onclick=()=>showKioskPhotoPicker(requestedSchedule,0,communityId);
 $('#dialogcontent').querySelectorAll('[data-person-schedule]').forEach(button=>button.onclick=()=>{
  const item=assigned.find(row=>kioskProgramKey(row)===button.dataset.personSchedule);
  if(item)openPublicCheckin(id,item,communityId);
 });
 const confirm=$('#confirmProgramCheckin');
 if(!confirm)return;
 confirm.onclick=async()=>{
  if(status(member)==='결석'){showAbsenceNotice();return}
  const tappedAt=Date.now();globalThis.recordCheckinEvent?.('시도');
  replaceKioskDialog('<div role="status" aria-live="polite"><span class="saving-spinner" aria-hidden="true"></span><h2>출석을 기록하고 있어요</h2><p>'+esc(member.name)+' 님 · '+esc(schedule.program.name)+'</p><p>잠시 기다려 주세요. 여러 번 누르지 않아도 돼요.</p></div>');
  const spinner=$('#dialogcontent .saving-spinner'),dialog=$('#dialog');
  const isCurrent=()=>dialog.open&&dialog.contains(spinner);
  try{
   await commitAttendance(member.id,date,'출석',true,undefined,schedule);
   globalThis.recordCheckinEvent?.('저장 성공');
   refreshKioskAfterDialog();
   if(!isCurrent()){globalThis.recordCheckinEvent?.('완료 전 닫기');return}
   if(status(member)==='결석'){showAbsenceNotice();return}
   replaceKioskDialog(`<div role="status" class="kiosk-checkin-success"><span class="successmark" aria-hidden="true">✓</span><h2 tabindex="-1" id="kioskCheckinComplete">${esc(member.name)} 님,<br>출석이 완료됐어요.</h2><p>${esc(schedule.program.name)}</p><p>${esc(prettyDate)}</p></div>`);
   globalThis.recordAttendanceTiming?.('출석 완료',Date.now()-tappedAt);
   $('#closeDialog').textContent='확인했어요';
   $('#kioskCheckinComplete').focus({preventScroll:true});
   say(member.name+' 님, '+schedule.program.name+' 출석이 완료됐어요.');
  }catch(error){
   globalThis.recordCheckinEvent?.('저장 실패');
   if(error.currentStatus!==undefined)refreshKioskAfterDialog();
   if(!isCurrent()){globalThis.recordCheckinEvent?.('완료 전 닫기');return}
   if(error.code==='ABSENCE_LOCKED'){showAbsenceNotice();return}
   replaceKioskDialog('<h2>출석을 확인해 주세요</h2><p>'+esc(error.message)+'</p><button type="button" class="secondary" id="kioskRetry">다시 확인</button>');
   $('#kioskRetry').onclick=()=>openPublicCheckin(id,requestedSchedule,communityId);
   say(error.message);
  }
 };
}
function bindParticipantSearch(){
 const search=$('#participantSearch'),results=$('#participantSearchResults');
 const paint=()=>{
  participantSearchQuery=search.value;
  const query=participantSearchQuery.normalize('NFKC').trim().replace(/\s/g,'');
  results.replaceChildren();
  if(!query)return;
  const matches=people.filter(person=>person.name.normalize('NFKC').replace(/\s/g,'').includes(query));
  if(!matches.length){results.textContent='일치하는 이름이 없어요.';return}
  for(const person of matches){
   const button=document.createElement('button');
   button.type='button';button.className='secondary';button.textContent=person.name;
   button.onclick=()=>openPublicCheckin(person.id);
   results.append(button);
  }
 };
 search.oninput=paint;paint();
}
function kioskAffiliationChoices(){
 const groups=management.kioskAffiliations(),counts=new Map();
 for(const member of management.list('members')){
  const id=management.memberGroupAt(member,date);
  if(!counts.has(id))counts.set(id,{total:0,present:0});
  const count=counts.get(id);count.total++;
  if(['출석','지각','조퇴'].includes(status(member)))count.present++;
 }
 return '<section class="kiosk-affiliation-entry" aria-labelledby="kioskAffiliationTitle"><h2 id="kioskAffiliationTitle">내 대기실에서 찾기</h2><p class="kiosk-waiting-room-help">활동 전후에 기다리는 곳을 골라 주세요.</p><div class="kiosk-program-grid">'+groups.map((community,index)=>{
  const count=counts.get(community.id)||{total:0,present:0};
  return '<button type="button" class="kiosk-program-card" data-kiosk-affiliation="'+esc(community.id)+'" aria-label="'+esc(community.name)+' 출석 '+count.present+'명, 전체 '+count.total+'명"><span class="communityicon '+['green','blue','orange','purple'][index%4]+'">'+groupIcon(index,community.shape)+'</span><span class="kiosk-room-label"><strong>'+esc(community.name)+'</strong><span class="kiosk-room-count">출석 '+count.present+' / '+count.total+'명</span></span></button>';
 }).join('')+'</div></section>';
}
kiosk=function(){
 const closed=management.holidayName(date),holidayPending=!holidayYears.has(date.slice(0,4));
 const ready=team.active&&(!team.dataDate||team.dataDate===date)&&team.programCheckin&&!holidayPending&&!closed;
 const schedules=ready?management.schedulesOn(date):[],period=activeKioskPeriod(schedules);
 const selected=ready?selectedKioskProgram():null;
 const schedule=selected&&ManagementStore.scheduleSlot(selected)===period?selected:null;
 const message=team.error?'공동 저장을 연결하려면 직원에게 알려 주세요.':closed?`오늘은 ${esc(closed)}입니다.`:team.active&&!team.programCheckin?'프로그램 출석을 사용하려면 직원이 서버를 업데이트해야 해요.':!ready?'오늘 프로그램을 확인하고 있어요.':management.afternoonClosed(date)?'오늘은 오후 프로그램이 없어요.':'';
 return `<div class="kiosk-flow"><div class="welcome-line"><span>성인지원팀 · 출석하기</span>${clockMarkup()}</div>${message?`<p class="public-service-notice" role="status">${message}</p>`:''}<div class="compact-welcome">${bannerMarkup('kiosk')}</div>${!ready&&team.loading?window.KioskStartupPreview?.markup(date)||'':''}${ready?`<section class="kiosk-photo-entry"><button type="button" class="primary" id="startNameSearch" aria-controls="participantSearchPanel" aria-expanded="${participantSearchOpen}">이름으로 찾기</button><button type="button" class="secondary" id="kioskReadHelp">🔊 방법 듣기</button></section><section class="participant-search" id="participantSearchPanel" ${participantSearchOpen?'':'hidden'}><label for="participantSearch">참여자 이름</label><input type="search" id="participantSearch" autocomplete="off" value="${esc(participantSearchQuery)}"><div id="participantSearchResults" class="participant-search-results"></div></section>${kioskAffiliationChoices()}<section class="kiosk-program-section"><h2>오늘 프로그램</h2>${kioskProgramChoices(schedules,period)}${schedule?kioskProgramSummary(schedule):''}</section>`:''}<div class="bottomhelp"><button id="askStaff" class="secondary">직원에게 도움 요청하기</button></div></div>`;
};
const previousPickerBind=bindManagement;
bindManagement=function(page){
 previousPickerBind(page);
 if(page!=='kiosk'||!$('#startNameSearch'))return;
 $('#startNameSearch').onclick=()=>{
  participantSearchOpen=!participantSearchOpen;
  $('#participantSearchPanel').hidden=!participantSearchOpen;
  $('#startNameSearch').setAttribute('aria-expanded',String(participantSearchOpen));
  if(participantSearchOpen){$('#participantSearch').focus();say('이름을 입력해 주세요.')}
 };
 $('#kioskReadHelp').onclick=()=>say('이름으로 찾기를 누르거나, 아래에서 활동 전후에 기다리는 대기실을 골라 내 사진을 눌러 주세요.',true);
 bindParticipantSearch();
 document.querySelectorAll('[data-kiosk-affiliation]').forEach(button=>button.onclick=()=>{
  showKioskPhotoPicker(undefined,0,button.dataset.kioskAffiliation);
  say(management.communityName(button.dataset.kioskAffiliation)+'. 내 사진을 눌러 주세요.');
 });
 document.querySelectorAll('[data-kiosk-period]').forEach(button=>button.onclick=()=>{
  kioskPeriod=button.dataset.kioskPeriod;kioskScheduleKey='';render();
  $('[data-kiosk-period="'+kioskPeriod+'"]')?.focus({preventScroll:true});
  say(button.textContent.trim()+' 프로그램이에요.');
 });
 document.querySelectorAll('[data-kiosk-program]').forEach(button=>button.onclick=()=>{
  const key=button.dataset.kioskProgram;
  kioskScheduleKey=kioskScheduleKey===key?'':key;
  render();
  if(!kioskScheduleKey){
   [...document.querySelectorAll('[data-kiosk-program]')].find(item=>item.dataset.kioskProgram===key)?.focus({preventScroll:true});
   say('프로그램 명단을 접었어요.');
   return;
  }
  const schedule=selectedKioskProgram();
  if(!schedule)return;
  const roster=publicProgramRoster(schedule);
  $('#kioskProgramSummaryTitle')?.focus();
  say(schedule.program.name+'. '+roster.present.length+'명 출석했어요. '+roster.waiting.length+'명은 아직 안 왔어요. 이 프로그램에 출석하려면 내 사진 찾기를 눌러 주세요.');
 });
 if($('#programPhotoPicker'))$('#programPhotoPicker').onclick=()=>{showKioskPhotoPicker(selectedKioskProgram());say('내 사진을 눌러 주세요.')};
};

const usabilityDashboard=dashboard;
dashboard=function(){
 const output=usabilityDashboard().replaceAll('예시 일정','오늘 일정');
 const sessions=management.schedulesOn(date),timesByPerson=new Map(),overlapping=new Set();
 let unassigned=0;
 for(const session of sessions){
  const members=management.eligibleMembers(session,date,sessions);
  if(session.audienceMode==='individual'&&!members.length)unassigned++;
  for(const member of members){
   const previous=timesByPerson.get(member.id)||[];
   if(previous.some(s=>s.start<session.end&&session.start<s.end))overlapping.add(member.id);
   previous.push(session);timesByPerson.set(member.id,previous);
  }
 }
 const overlaps=overlapping.size;
 const failed=management.data.entries.filter(e=>e.sync==='error').length;
 const tasks=[[overlaps,'시간이 겹치는 참여자','timetable/personal','명'],[unassigned,'참여자 미배정 일정','programs/schedules','건'],[failed,'실적 전송 오류','workspace','건']].filter(x=>x[0]);
 if(!tasks.length)return output;
 const html=`<section class="attention-strip" aria-labelledby="attentionTitle"><h2 id="attentionTitle">오늘 확인할 일</h2><div>${tasks.map(([count,label,route,unit])=>`<a href="#${route}"><span>${label}</span><strong>${count}${unit} ↗</strong></a>`).join('')}</div><p>시간 중복은 개인별 시간표에서 확인해 주세요. 전송 오류는 조회된 실적 자료 기준입니다.</p></section>`;
 return output.replace('<section class="metrics">',html+'<section class="metrics">');
};
render();

/* The session clock never navigates away from an unfinished editor. */
function adminSessionClock(now,info){
 if(!info?.authenticated)return {text:'로그인 만료 · 다시 로그인',warning:true};
 if(!info.expiresAt)return {text:'로그인 남은 시간 확인 필요 · 다시 로그인',warning:true};
 const seconds=Math.max(0,Math.ceil((info.expiresAt-now)/1000));
 if(!seconds)return {text:'로그인 시간 만료 · 다시 로그인',warning:true};
 const h=Math.floor(seconds/3600),m=Math.floor(seconds%3600/60),s=seconds%60;
 return {text:'로그인 남은 시간 '+[h,m,s].map(n=>String(n).padStart(2,'0')).join(':'),warning:seconds<=300};
}
function updateAdminSessionClock(){
 const header=document.querySelector('.headeractions');if(!header)return;
 let node=document.querySelector('#adminSessionClock');
 const info=window.googleSessionInfo?.();
 if(document.body.classList.contains('participant-mode')||(!adminSession&&!info?.authenticated)){if(node)node.remove();return}
 if(!node){node=document.createElement('a');node.id='adminSessionClock';node.href='#login';node.title='관리자 비밀번호로 다시 로그인하면 시간이 새로 시작됩니다.';header.append(node)}
 const clock=adminSessionClock(Date.now(),info);node.textContent=clock.text;node.classList.toggle('session-warning',clock.warning);
}
window.addEventListener('ch-session-change',updateAdminSessionClock);
setInterval(updateAdminSessionClock,1000);
const previousSessionBind=bindManagement;
bindManagement=function(page){previousSessionBind(page);updateAdminSessionClock();bindProgramStaffQuickEditors()};

const programStaffDrafts=new Map();
function scheduleEditDate(schedule,today){
 if(schedule.date)return schedule.date;
 if(schedule.validFrom&&today<schedule.validFrom)return schedule.validFrom;
 if(schedule.validTo&&today>schedule.validTo)return schedule.validTo;
 return today;
}
function programStaffQuickEditor(schedule){
 if(schedule.reportAssignmentMode==='participant'){
 const start=scheduleEditDate(schedule,date);
 const weekday=new Date(start+'T12:00:00Z').getUTCDay();
 const labels=(schedule.date?[weekday]:schedule.weekdays).map(day=>{
  let when=ManagementStore.addDays(start,(day-weekday+7)%7);
  if(schedule.validTo&&when>schedule.validTo)when=ManagementStore.addDays(when,-7);
  return '일월화수목금토'[day]+'요일 담당 · '+scheduledStaffLabel(schedule,when);
 });
 return `<div class="program-staff-quick"><strong>${labels.map(esc).join('<br>')}</strong><p class="formhint">각 담당 직원에게 맡은 이용인의 실적만 기록합니다.</p><button class="secondary" data-assign="${esc(schedule.id)}">참여자별 담당 설정</button><details class="simple-advanced"><summary>기존 기록 변경</summary><button type="button" class="secondary" data-owner-history="${esc(schedule.id)}">기존 실적 담당자 변경</button></details></div>`;
 }
 const draft=programStaffDrafts.get(schedule.id),program=management.find('programs',schedule.programId),ids=schedule.facilitatorIds||program?.facilitatorIds||[];
 const days=schedule.date?[new Date(schedule.date+'T12:00:00Z').getUTCDay()]:schedule.weekdays;
 return `<details class="program-staff-quick compact-owner" ${draft?'open':''} data-quick-schedule="${esc(schedule.id)}"><summary>담당 · ${esc([...new Set(days.map(day=>management.find('staff',schedule.reportStaffByWeekday?.[day]||schedule.reportStaffId||(ids.length===1?ids[0]:''))?.name||'미지정'))].join(' · '))} 변경</summary>${days.map(day=>{
 const selected=draft?.assignments?.[day]??schedule.reportStaffByWeekday?.[day]??schedule.reportStaffId??(ids.length===1?ids[0]:'');
 const staff=management.data.staff.filter(staff=>staff.active!==false||staff.id===selected);
 return `<label>${schedule.date?'당일 담당': '일월화수목금토'[day]+'요일 담당'}<select data-quick-staff="${day}" aria-label="${esc(program?.name||'프로그램')} ${'일월화수목금토'[day]}요일 담당"><option value="">담당 직원 선택</option>${sortedOpts(staff,selected,staff=>staff.name+(staff.active===false?' (삭제)':''))}</select></label>`;
 }).join('')}<p class="quick-apply-summary">${esc(draft?.from||scheduleEditDate(schedule,date))}부터 적용</p><details class="simple-advanced" ${draft?.from&&draft.from!==scheduleEditDate(schedule,date)?'open':''}><summary>적용 날짜 변경</summary><label>언제부터 담당하나요?<input type="date" data-quick-from value="${esc(draft?.from||scheduleEditDate(schedule,date))}" ${schedule.date?'readonly':''} ${schedule.validFrom?'min="'+esc(schedule.validFrom)+'"':''} ${schedule.validTo?'max="'+esc(schedule.validTo)+'"':''}></label><p class="formhint">평소에는 그대로 저장하세요. 과거부터 담당했다면 날짜를 바꿔 주세요. 프로그램 운영 시작일은 바뀌지 않으며 이전 실적은 유지합니다.</p><button type="button" class="secondary" data-owner-history="${esc(schedule.id)}">기존 실적 담당자 변경</button></details><button type="button" class="primary" data-quick-staff-save ${!draft||draft.saving?'disabled':''}>${draft?.saving?'저장 중…':'담당자 저장'}</button><small data-quick-staff-error role="status">${esc(draft?.error||'')}</small></details>`;
}
function updateScheduleStaff(store,scheduleId,assignments,from){
 const schedule=store.find('schedules',scheduleId);if(!schedule||schedule.active===false)throw Error('변경할 일정을 다시 확인해 주세요.');
 const days=schedule.date?[new Date(schedule.date+'T12:00:00Z').getUTCDay()]:schedule.weekdays;
 if(!/^\d{4}-\d{2}-\d{2}$/.test(from))throw Error('변경 적용일을 선택해 주세요.');
 const mapping={};for(const day of days){const id=assignments[day];if(!store.list('staff').some(staff=>staff.id===id))throw Error('운영 요일별 담당 직원을 선택해 주세요.');mapping[day]=id}
 const previousIds=schedule.facilitatorIds||store.find('programs',schedule.programId)?.facilitatorIds||[];
 if(days.every(day=>mapping[day]===(schedule.reportStaffByWeekday?.[day]||schedule.reportStaffId||(previousIds.length===1?previousIds[0]:''))))return schedule;
 const fields={facilitatorIds:[...new Set(Object.values(mapping))],reportStaffByWeekday:mapping,reportStaffId:''};
 return schedule.date?store.save('schedules',scheduleId,fields,from):store.reviseSchedule(scheduleId,fields,from);
}
function scheduleChangeSummary(id,from){
 const schedule=management.find('schedules',id);
 if(!schedule||!/^\d{4}-\d{2}-\d{2}$/.test(from))return '적용 날짜를 선택해 주세요.';
 const weekdays=schedule.date?'':(schedule.weekdays||[]).map(d=>'일월화수목금토'[d]).join('·')+'요일';
 const label=[management.find('programs',schedule.programId)?.name,weekdays,from+'부터 적용'].filter(Boolean).join(' · ');
 for(let offset=0;offset<7;offset++){
  const day=ManagementStore.addDays(from,offset),occurrences=management.schedulesOn(day),item=occurrences.find(s=>s.id===id);
  if(item)return label+' · '+day+' 배정 '+management.eligibleMembers(item,day,occurrences).length+'명';
 }
 return label+' · 적용일부터 7일 내 운영 회차 없음';
}
function bindProgramStaffQuickEditors(){
 document.querySelectorAll('[data-owner-history]').forEach(button=>button.onclick=()=>openReportOwnerHistory(button.dataset.ownerHistory));
 document.querySelectorAll('[data-program-start-edit]').forEach(button=>button.onclick=()=>openScheduleStartEditor(button.dataset.programStartEdit));
 document.querySelectorAll('[data-program-add-schedule]').forEach(button=>button.onclick=()=>openProgramRegistration(button.dataset.programAddSchedule,'new'));
 document.querySelectorAll('[data-split-weekdays]').forEach(button=>button.onclick=()=>{
  const id=button.dataset.splitWeekdays,schedule=management.find('schedules',id),from=programStaffDrafts.get(id)?.from||scheduleEditDate(schedule,date);
  modal('<h2>요일별 일정으로 나누기</h2><p>'+esc(management.find('programs',schedule.programId)?.name||'프로그램')+' · '+esc(from)+'부터 각 요일을 별도 일정으로 관리합니다.</p><p>현재 참여자 명단은 각 요일에 유지됩니다. 나눈 뒤 요일별 담당자와 참여자를 각각 수정해 주세요. 이전 기록은 보관합니다.</p><button type="button" class="primary" id="confirmSplitWeekdays">요일별로 나누기</button>');
  $('#confirmSplitWeekdays').onclick=async()=>{
   const confirm=$('#confirmSplitWeekdays');confirm.disabled=true;
   if(transaction(()=>management.splitScheduleWeekdays(id,from))){if(team.active){clearTimeout(configTimer);await saveTeamConfig()}$('#dialog').close();programStaffDrafts.delete(id);render();toast(team.error||'요일별로 나눴습니다. 각 행에서 담당자와 참여자를 수정해 주세요.')}else confirm.disabled=false;
  };
 });
 document.querySelectorAll('[data-program-schedule-edit]').forEach(button=>button.onclick=()=>{const schedule=management.find('schedules',button.dataset.programScheduleEdit);if(schedule)openProgramRegistration(schedule.programId,schedule.id)});
 document.querySelectorAll('[data-quick-schedule]').forEach(box=>{
 const id=box.dataset.quickSchedule,button=box.querySelector('[data-quick-staff-save]'),feedback=box.querySelector('[data-quick-staff-error]');
 const capture=()=>{const pending=programStaffDrafts.get(id);if(pending?.applied){feedback.textContent='앞선 변경을 서버에 저장한 뒤 다시 수정해 주세요.';return pending}const draft={assignments:Object.fromEntries([...box.querySelectorAll('[data-quick-staff]')].map(input=>[input.dataset.quickStaff,input.value])),from:box.querySelector('[data-quick-from]').value,error:''};programStaffDrafts.set(id,draft);button.disabled=false;feedback.textContent='';box.querySelector('.quick-apply-summary').textContent=scheduleChangeSummary(id,draft.from);return draft};
 box.querySelectorAll('input,select').forEach(input=>input.onchange=capture);
 button.onclick=async()=>{
  const draft=programStaffDrafts.get(id)||capture();draft.saving=true;button.disabled=true;button.textContent='저장 중…';box.querySelectorAll('input,select').forEach(input=>input.disabled=true);
  try{
   if(team.error){if(draft.applied&&configRetryable){team.error='';configRetryable=false}else throw Error(team.error)}
   if(team.active&&!team.weekdayReportTabs)throw Error('요일별 담당 배정용 Apps Script 서버를 먼저 적용해 주세요.');
   let saved;const before=JSON.stringify(management.data);
   try{if(draft.applied)saved=management.find('schedules',draft.savedId);else{saved=updateScheduleStaff(management,id,draft.assignments,draft.from);if(!persist())throw Error('기기에 저장하지 못했습니다.');draft.applied=true;draft.savedId=saved.id}}catch(error){management.data=JSON.parse(before);throw error}
   refreshCollections();
   if(team.active){clearTimeout(configTimer);await saveTeamConfig();if(team.error)throw Error(team.error)}
   programStaffDrafts.delete(id);if(saved.id!==id)programStaffDrafts.delete(saved.id);render();toast('요일별 담당자를 저장했습니다. 이전 출석·실적은 보관합니다.');
  }catch(error){draft.saving=false;draft.error=error.message;feedback.textContent=error.message;button.disabled=false;button.textContent='담당자 저장';box.querySelectorAll('input,select').forEach(input=>input.disabled=false)}
 };
 });
}
