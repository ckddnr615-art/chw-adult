/* A selection draft survives filtering; only submitting the form changes assignments. */
function assignmentCandidates(store,scheduleId,from){
 const base=store.find('schedules',scheduleId);
 if(!base||!/^\d{4}-\d{2}-\d{2}$/.test(from))return [];
 const start=base.validFrom&&base.validFrom>from?base.validFrom:from;
 const dates=base.date?[base.date]:Array.from({length:7},(_,i)=>ManagementStore.addDays(start,i));
 const targets=dates.filter(d=>d>=from).map(d=>({date:d,schedule:store.schedulesOn(d).find(s=>s.id===scheduleId)})).filter(x=>x.schedule);
 return store.list('members').slice().sort((a,b)=>a.name.localeCompare(b.name,'ko',{numeric:true})||a.id.localeCompare(b.id)).map(member=>{
  const conflicts=new Map();
  for(const target of targets)for(const other of store.personalSchedules(member.id,target.date)){
   if(other.id===scheduleId||other.start>=target.schedule.end||target.schedule.start>=other.end)continue;
   // Dated individual assignments already replace this person's overlapping recurring schedule.
   if(base.date&&!store.find('schedules',other.id)?.date)continue;
   conflicts.set(other.id,{name:other.program.name,start:other.start,end:other.end,date:target.date});
  }
  return {member,staffId:store.caseManagerAt(member.id,from),conflicts:[...conflicts.values()]};
 });
}
function saveAssignmentSelection(store,id,selected,from,audience,reportMode,owners,staffFields=null){
 const backup=JSON.stringify(store.data);
 try{
  let schedule=store.find('schedules',id);
  if(!schedule)throw Error('일정을 다시 확인해 주세요.');
  if(reportMode!=='weekday'&&reportMode!=='participant')throw Error('실적 배정 방식을 선택해 주세요.');
  if(staffFields||reportMode!==(schedule.reportAssignmentMode||'weekday')){
   if(reportMode==='weekday'&&(staffFields?.facilitatorIds||schedule.facilitatorIds||[]).length>1&&!Object.keys(staffFields?.reportStaffByWeekday||schedule.reportStaffByWeekday||{}).length)throw Error('요일별 한 직원 방식으로 바꾸려면 프로그램 수정에서 요일별 담당자를 먼저 선택해 주세요.');
   const fields={...staffFields,reportAssignmentMode:reportMode,...(reportMode==='participant'?{audienceMode:'individual',reportStaffByWeekday:{}}:{})};
   schedule=schedule.date?store.save('schedules',id,fields,from):store.reviseSchedule(id,fields,from);
  }
  store.assignParticipants(schedule.id,selected,from,reportMode==='participant'?'individual':audience,owners,{allowUnassignedReportOwners:true});
  return schedule;
 }catch(error){store.data=JSON.parse(backup);throw error}
}
function applyAssignmentOwner(owners,selected,visibleIds,staffId){
 if(!staffId)return 0;
 let count=0;for(const id of new Set(visibleIds))if(selected.has(id)){owners.set(id,staffId);count++}
 return count;
}
function openAssignmentPicker(id,d=date){
 const schedule=management.find('schedules',id),program=management.find('programs',schedule.programId);
 d=scheduleEditDate(schedule,d);
 let perParticipant=schedule.reportAssignmentMode==='participant';
 let reportStaff=management.list('staff').filter(staff=>(schedule.facilitatorIds||program.facilitatorIds||[]).includes(staff.id));
 const owners=new Map(management.data.enrollments.filter(e=>e.scheduleId===id&&e.active!==false&&e.from<=d&&(!e.to||e.to>=d)).map(e=>[e.memberId,e.reportStaffId||'']));
 // Community mode must start with its actual audience, so switching to individual mode does not drop everyone.
 const daysToCheck=schedule.date?[schedule.date]:Array.from({length:7},(_,index)=>ManagementStore.addDays(d,index));
 const nextProgram=daysToCheck.map(day=>({day,item:management.schedulesOn(day).find(s=>s.id===id)})).find(result=>result.item);
 const existing=nextProgram?.item;
 const selected=new Set(schedule.audienceMode==='individual'?management.data.enrollments.filter(e=>e.scheduleId===id&&e.active!==false&&e.from<=d&&(!e.to||e.to>=d)).map(e=>e.memberId):existing?management.eligibleMembers(existing,nextProgram.day).map(m=>m.id):[]);
 const activeIds=new Set(management.list('members').map(m=>m.id));for(const key of selected)if(!activeIds.has(key))selected.delete(key);
 const initialSelected=new Set(selected),initialOwners=new Map(owners),initialStaff=reportStaff.map(person=>person.id);
 const days=schedule.date?[new Date(schedule.date+'T12:00:00Z').getUTCDay()]:schedule.weekdays;
 const ownerDays=days.map(day=>`<label>${'일월화수목금토'[day]}요일 실적 담당<select data-day-owner="${day}"></select></label>`).join('');
 modal(`<h2>배정 관리</h2><p>${esc(program.name)} · ${days.map(day=>'일월화수목금토'[day]).join('·')}요일 · ${schedule.start} ~ ${schedule.end}</p><form id="assignmentForm" class="entityform"><fieldset id="assignmentInputs" class="assignment-inputs">${staffCheckboxes(initialStaff)}<div id="assignmentDayOwners">${ownerDays}</div><p class="assignment-apply-summary" id="assignmentApplySummary">${esc(d)}부터 명단 적용 · 사람을 선택하고 아래에서 저장하세요.</p><details class="simple-advanced assignment-settings"><summary>날짜·배정 방식 설정</summary><div class="assignment-headerfields"><label>참여 방식<select name="audienceMode" id="audienceMode"><option value="community" ${schedule.communityId||communityOf('schedules',schedule)?'':'disabled'}>소속 기준 배정</option><option value="individual" ${schedule.audienceMode==='individual'?'selected':''}>참여자 개별 배정</option></select></label>${field('명단 적용 시작일','from',d,'date')}</div><label>실적 배정 방식<select id="assignmentReportMode"><option value="weekday" ${!perParticipant?'selected':''}>요일별 한 직원에게 기록</option><option value="participant" ${perParticipant?'selected':''}>참여자별 담당 직원에게 나눠 기록</option></select></label><p class="formhint">위 날짜부터 명단을 적용합니다. 과거 출석에 명단을 연결하려면 그 날짜로 바꾼 뒤 저장하세요.</p></details><div id="assignmentMembers" class="assignment-picker"><div class="assignment-filters"><label>이름 검색<input id="assignmentSearch" type="search" placeholder="이름 일부로 찾기" autocomplete="off"></label><label>담당 사례관리자<select id="assignmentCaseStaff"><option value="">전체 직원</option><option value="unassigned">미지정</option>${opts(management.list('staff'),'')}</select></label></div><div class="assignment-options"><details class="assignment-extra-filters"><summary>추가 필터</summary><label class="checklabel"><input type="checkbox" id="assignmentAvailable">확인 범위에 시간 겹침 없는 사람만</label><label class="checklabel"><input type="checkbox" id="assignmentSelected">선택한 사람만 보기</label></details></div><p id="assignmentCount" role="status" aria-live="polite"></p><p id="assignmentOwnerCount" role="status"></p><div class="assignment-actions"><button type="button" class="secondary" id="assignmentSelectAll">검색 결과 전체 선택</button><button type="button" class="secondary" id="assignmentClearVisible">검색 결과 선택 해제</button></div><div id="assignmentOwnerFilters" class="assignment-actions"></div><div id="assignmentOwnerBulk" class="assignment-owner-bulk" ${perParticipant?'':'hidden'}><label>일괄 배정할 실적 담당 직원<select id="assignmentReportStaff"><option value="">직원 선택</option>${sortedOpts(reportStaff,'')}</select></label><button type="button" class="secondary" id="applyOwner">선택 인원 배정</button><p id="assignmentAutoStaffFeedback" class="formhint" role="status">변경할 사람의 ‘일괄 배정 대상’을 체크하고 배정 버튼을 누르세요.</p></div><p id="assignmentOwnerHelp" class="formhint" ${perParticipant?'':'hidden'}>한 사람만 변경하려면 이름 옆에서 실적 담당 직원을 고르세요. 미지정 인원은 시트 전송 대기 상태로 남습니다.</p><div id="assignmentList" class="member-checks"></div><details class="assignment-import"><summary>다른 일정의 참여자 불러오기</summary><label>가져올 일정<select id="assignmentSource"><option value="">일정을 선택해 주세요</option>${opts(management.list('schedules').filter(s=>s.id!==id),'',s=>{const p=management.find('programs',s.programId);return `${p?.name||'프로그램'} · ${s.date||s.weekdays.map(n=>'일월화수목금토'[n]).join('·')} ${s.start}~${s.end}`})}</select></label><button type="button" class="secondary" id="assignmentImport">현재 선택에 추가</button><p class="formhint">적용일 기준 배정 명단을 추가합니다. 기존 선택은 유지됩니다.</p></details><p class="formhint">검색·필터를 바꿔도 선택은 유지됩니다. 반복 일정의 시간 겹침은 적용일부터 7일간 확인하며 이후 변경까지 보장하지 않습니다. 날짜 지정 일정은 그날만 확인합니다.</p><p id="assignmentConflictNote" class="formhint"></p></div><p class="formhint">시간이 겹치는 참여자는 명단에서 확인할 수 있습니다.</p></fieldset><div class="assignment-save-bar"><div><span id="assignmentChanges"></span><p id="formError" class="formerror" role="alert"></p></div><button type="submit" class="primary">변경 저장</button></div></form>`);
 let candidates=[],visible=[],ownerFilter='all';
 const bulkTargets=new Set();
 const from=()=>$('#assignmentForm [name="from"]').value;
 const refresh=()=>{
  const query=$('#assignmentSearch').value.replace(/\s/g,'').toLocaleLowerCase(),staff=$('#assignmentCaseStaff').value;
  visible=candidates.filter(c=>(!query||c.member.name.replace(/\s/g,'').toLocaleLowerCase().includes(query))&&(!staff||(staff==='unassigned'?!c.staffId:c.staffId===staff))&&(!$('#assignmentAvailable').checked||!c.conflicts.length)&&(!perParticipant||ownerFilter==='all'||selected.has(c.member.id)&&(owners.get(c.member.id)||'missing')===ownerFilter)&&(!$('#assignmentSelected').checked||selected.has(c.member.id)));
  const targets=visible.filter(c=>selected.has(c.member.id)&&bulkTargets.has(c.member.id));
  const counts=new Map();
  for(const key of selected){const owner=owners.get(key)||'missing';counts.set(owner,(counts.get(owner)||0)+1)}
  $('#assignmentOwnerFilters').innerHTML=perParticipant?[['all','전체',selected.size],...reportStaff.map(person=>[person.id,person.name,counts.get(person.id)||0]),['missing','미지정',counts.get('missing')||0]].map(([key,name,count])=>`<button type="button" class="secondary" data-owner-filter="${esc(key)}" aria-pressed="${ownerFilter===key}">${esc(name)} ${count}명</button>`).join(''):'';
  $('#applyOwner').textContent='선택한 '+targets.length+'명 배정';
  $('#applyOwner').disabled=!targets.length||!$('#assignmentReportStaff').value;
  const changed=[...new Set([...selected,...initialSelected])].filter(key=>selected.has(key)!==initialSelected.has(key)||(perParticipant&&selected.has(key)&&owners.get(key)!==initialOwners.get(key))).length;
  const staffChanges=management.list('staff').filter(person=>initialStaff.includes(person.id)!==reportStaff.some(current=>current.id===person.id)).length;
  $('#assignmentChanges').textContent=from()+'부터 적용 · 진행 직원 '+staffChanges+'명 변경 · 참여자 '+changed+'명 변경';
  const missing=[...selected].filter(key=>!owners.get(key)).length;
  $('#assignmentOwnerCount').textContent=perParticipant?`담당 지정 ${selected.size-missing}명 · 미지정 ${missing}명 (전송 대기)`:'';
  $('#assignmentCount').textContent=`전체 ${candidates.length}명 · 화면에 보이는 ${visible.length}명 · 전체 선택 ${selected.size}명 (다른 검색 결과 포함)`;
  $('#assignmentList').innerHTML=visible.map(c=>`<div class="assignment-member-row"><label class="member-check ${selected.has(c.member.id)?'is-selected':''}"><input type="checkbox" name="memberId" value="${esc(c.member.id)}" ${selected.has(c.member.id)?'checked':''}>${photoMarkup(c.member,'assignment-photo')}<span class="assignment-person"><strong>${esc(c.member.name)}</strong><small>사례관리 · ${esc(management.find('staff',c.staffId)?.name||'미지정')}</small><small class="${c.conflicts.length?'assignment-overlap':'assignment-free'}">${c.conflicts.length?'시간 겹침 · '+c.conflicts.map(x=>`${esc(x.name)} (${x.start}~${x.end})`).join(', '):'확인 범위에 시간 겹침 없음'}</small></span></label>${perParticipant?`<label class="assignment-report-owner"><span><input type="checkbox" data-bulk-person="${esc(c.member.id)}" aria-label="${esc(c.member.name)} 일괄 배정 대상" ${bulkTargets.has(c.member.id)?'checked':''} ${selected.has(c.member.id)?'':'disabled'}> 일괄 배정 대상</span></label><label class="assignment-report-owner">실적 담당 직원<select data-assignment-owner="${esc(c.member.id)}" aria-label="${esc(c.member.name)} 실적 담당 직원" ${selected.has(c.member.id)?'':'disabled'}><option value="">담당 직원 선택</option>${sortedOpts(reportStaff,owners.get(c.member.id)||'')}</select></label>`:''}</div>`).join('')||'<p class="assignment-empty">조건에 맞는 참여자가 없습니다. 검색어나 필터를 바꿔 주세요.</p>';
  const overlaps=candidates.filter(c=>selected.has(c.member.id)&&c.conflicts.length).length;
  $('#assignmentConflictNote').textContent=overlaps?`선택한 사람 중 ${overlaps}명은 시간이 겹칩니다. 기존 프로그램과 배정을 확인해 주세요.`:schedule.date?'날짜 지정 개별 배정은 그날 겹치는 기존 반복 일정을 대신합니다.':'';
  $('#assignmentSelectAll').disabled=!visible.length;$('#assignmentClearVisible').disabled=!visible.some(c=>selected.has(c.member.id));void hydratePhotos();
 };
 const reload=()=>{$('#assignmentApplySummary').textContent=from()+'부터 명단 적용 · 사람을 선택하고 아래에서 저장하세요.';candidates=assignmentCandidates(management,id,from());refresh()};
 const toggle=()=>{$('#assignmentMembers').hidden=$('#audienceMode').value!=='individual';reload()};
 const switchReportMode=()=>{perParticipant=$('#assignmentReportMode').value==='participant';$('#assignmentOwnerBulk').hidden=!perParticipant;$('#assignmentOwnerHelp').hidden=!perParticipant;$('#assignmentDayOwners').hidden=perParticipant;if(perParticipant)$('#audienceMode').value='individual';toggle()};
 $('#assignmentReportMode').onchange=switchReportMode;
 $('#audienceMode').onchange=()=>{$('#assignmentDayOwners').hidden=perParticipant;if(perParticipant)$('#audienceMode').value='individual';toggle()};$('#assignmentForm [name="from"]').onchange=()=>{const chosen=from();if(chosen&&scheduleEditDate(schedule,chosen)===chosen)openAssignmentPicker(id,chosen);else reload()};
 $('#assignmentSearch').oninput=refresh;for(const key of ['assignmentCaseStaff','assignmentAvailable','assignmentSelected'])$('#'+key).onchange=refresh;
 $('#assignmentList').onchange=event=>{const box=event.target;if(box.dataset.bulkPerson){box.checked?bulkTargets.add(box.dataset.bulkPerson):bulkTargets.delete(box.dataset.bulkPerson);refresh();return}if(box.dataset.assignmentOwner){owners.set(box.dataset.assignmentOwner,box.value);refresh();return}if(box.name!=='memberId')return;box.checked?selected.add(box.value):selected.delete(box.value);refresh()};
 $('#assignmentSelectAll').onclick=()=>{visible.forEach(c=>selected.add(c.member.id));refresh()};
 $('#assignmentClearVisible').onclick=()=>{visible.forEach(c=>selected.delete(c.member.id));refresh()};
 $('#assignmentImport').onclick=()=>{const source=management.find('schedules',$('#assignmentSource').value);if(!source){$('#formError').textContent='가져올 일정을 선택해 주세요.';return}const day=from();const ids=source.audienceMode==='individual'?management.data.enrollments.filter(e=>e.scheduleId===source.id&&e.active!==false&&e.from<=day&&(!e.to||e.to>=day)).map(e=>e.memberId):management.list('members').filter(m=>management.memberGroupAt(m,day)===communityOf('schedules',source)).map(m=>m.id);ids.filter(key=>activeIds.has(key)).forEach(key=>selected.add(key));$('#formError').textContent='';refresh()};
 const autoAssign=ids=>{
  if(!perParticipant)return;
  const staff=$('#assignmentReportStaff').value;if(!staff)return;
  const count=applyAssignmentOwner(owners,selected,ids,staff),name=reportStaff.find(person=>person.id===staff)?.name||'';
  $('#assignmentAutoStaffFeedback').textContent=count?name+' 직원에게 '+count+'명을 자동 배정했습니다. 저장하면 반영됩니다.':'체크된 인원이 없습니다. 이용인을 체크하면 선택한 직원이 자동으로 지정됩니다.';
  $('#formError').textContent='';
 };
 const daySelects=[...document.querySelectorAll('#assignmentForm [data-day-owner]')];
 const staffControls=[...document.querySelectorAll('#assignmentForm [name=facilitatorId]')];
 function updateDayOptions(first){
  for(const select of daySelects){
   const chosen=first?schedule.reportStaffByWeekday?.[select.dataset.dayOwner]||schedule.reportStaffId:select.value;
   select.innerHTML='<option value="">담당 직원 선택</option>'+sortedOpts(reportStaff,chosen||(reportStaff.length===1?reportStaff[0].id:''));
  }
 }
 updateDayOptions(true);
 staffControls.forEach(box=>box.onchange=()=>{
  reportStaff=management.list('staff').filter(person=>staffControls.some(input=>input.checked&&input.value===person.id));
  $('#assignmentReportStaff').innerHTML='<option value="">직원 선택</option>'+sortedOpts(reportStaff,'');
  for(const [key,owner] of owners)if(!reportStaff.some(person=>person.id===owner))owners.delete(key);
  updateDayOptions(false);refresh();
 });
 $('#assignmentOwnerFilters').onclick=e=>{const filter=e.target.closest('[data-owner-filter]');if(filter){ownerFilter=filter.dataset.ownerFilter;refresh()}};
 $('#assignmentReportStaff').onchange=refresh;
 $('#applyOwner').onclick=()=>{autoAssign(visible.map(c=>c.member.id).filter(key=>bulkTargets.has(key)));bulkTargets.clear();refresh()};
 switchReportMode();
 const form=$('#assignmentForm'),submit=form.querySelector('[type=submit]'),inputs=$('#assignmentInputs'),feedback=$('#formError');
 let queued=false;
 function showSaveComplete(){
  if(form.isConnected)$('#dialog').close();
  render();
  toast('배정을 저장했습니다.');
 }
 form.onsubmit=async event=>{
  event.preventDefault();
  if(submit.disabled)return;
  const fd=new FormData(form);
  submit.disabled=true;
  submit.textContent='저장 중…';
  feedback.textContent='';
  inputs.disabled=true;
  let backup='';
  try{
   if(queued){
    if(configPending&&configRetryable){team.error='';configRetryable=false}
    await saveTeamConfig();
    if(team.error||configPending)throw Error(team.error||'공유 서버 저장을 확인하지 못했습니다.');
    showSaveComplete();
    return;
   }
   if(team.active&&!team.authenticated)throw Error('관리자 로그인을 다시 확인해 주세요.');
   if(perParticipant&&team.active&&!team.participantReportOwners)throw Error('참여자별 실적 담당 기능을 위해 Apps Script 서버를 먼저 업데이트해 주세요.');
   const ids=reportStaff.map(person=>person.id);
   if(!ids.length)throw Error('진행 직원을 선택해 주세요.');
   const byDay=Object.fromEntries(daySelects.map(select=>[select.dataset.dayOwner,select.value]));
   if(!perParticipant&&Object.values(byDay).some(value=>!value))throw Error('요일별 실적 담당 직원을 선택해 주세요.');
   const staffChanged=JSON.stringify(ids)!==JSON.stringify(initialStaff)||(!perParticipant&&daySelects.some(select=>select.value!==(schedule.reportStaffByWeekday?.[select.dataset.dayOwner]||schedule.reportStaffId||(initialStaff.length===1?initialStaff[0]:''))));
   if(team.active){
    if(configPending||configSaving)await saveTeamConfig();
    if(team.error)throw Error(team.error);
    // Schedules and enrollments are shared across all snapshots. Use the loaded current month.
    if(!await loadTeamMonth(date.slice(0,7)))throw Error('최신 배정을 확인하지 못했습니다.');
    const latest=management.find('schedules',id);
    if(JSON.stringify(schedule)!==JSON.stringify(latest))throw Error('다른 직원이 이 일정을 수정했습니다. 배정 관리를 다시 열어 확인해 주세요.');
    if(schedule.audienceMode==='individual'){
     const current=new Map(management.data.enrollments.filter(row=>row.scheduleId===id&&row.active!==false&&row.from<=from()&&(!row.to||row.to>=from())).map(row=>[row.memberId,row.reportStaffId||'']));
     const conflicts=[];
     for(const key of new Set([...initialSelected,...current.keys(),...selected])){
      const prior=initialSelected.has(key)?initialOwners.get(key)||'':null;
      const shared=current.has(key)?current.get(key):null;
      const draft=selected.has(key)?owners.get(key)||'':null;
      if(shared===prior)continue;
      if(shared!==draft&&draft!==prior)conflicts.push(management.find('members',key)?.name||key);
      if(shared===null){initialSelected.delete(key);initialOwners.delete(key)}else{initialSelected.add(key);initialOwners.set(key,shared)}
      if(draft===prior){if(shared===null){selected.delete(key);owners.delete(key)}else{selected.add(key);owners.set(key,shared)}}
     }
     if(conflicts.length){refresh();throw Error(conflicts.join(', ')+' 배정이 다른 직원에 의해 변경되었습니다. 현재 입력을 확인하고 변경 저장을 다시 눌러 주세요.')}
    }
   }
   backup=JSON.stringify(management.data);
   saveAssignmentSelection(management,id,[...selected],fd.get('from'),fd.get('audienceMode'),perParticipant?'participant':'weekday',Object.fromEntries(owners),staffChanged?{facilitatorIds:ids,reportStaffId:'',reportStaffByWeekday:perParticipant?{}:byDay}:null);
   if(!persist())throw Error('저장하지 못했습니다.');
   if(team.active){
    queued=true;
    await saveTeamConfig();
    if(team.error||configPending)throw Error(team.error||'공유 서버 저장을 확인하지 못했습니다.');
   }
   showSaveComplete();
  }catch(error){
   if(!queued&&backup)management.data=JSON.parse(backup);
   feedback.textContent=error.message;
  }finally{
   inputs.disabled=queued&&configPending;
   submit.disabled=queued&&configPending&&!configRetryable;
   submit.textContent=queued&&configPending?'저장 다시 확인':'변경 저장';
  }
 };
}
