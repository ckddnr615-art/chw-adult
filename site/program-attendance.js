/* Group by programme, then by session so different attendance times remain visible. */
function programAttendanceGroups(store, records, day, staffId='',schedules=store.schedulesOn(day)){
  const groups=new Map();
  const sessions=new Map();
  function session(item){
    const key=JSON.stringify([item.scheduleId,item.programId,item.start,item.end,item.name,item.area,item.staff]);
    if(sessions.has(key))return sessions.get(key);
    const groupId=item.programId||item.name;
    if(!groups.has(groupId))groups.set(groupId,{id:groupId,name:store.find('programs',groupId)?.name||item.name,sessions:[]});
    const result={...item,key,rows:new Map()};
    sessions.set(key,result);
    groups.get(groupId).sessions.push(result);
    return result;
  }
  for(const schedule of schedules){
    const row=session({scheduleId:schedule.id,programId:schedule.program.id,name:schedule.program.name,
      area:schedule.area.name,staff:schedule.program.staff,start:schedule.start,end:schedule.end,
      staffIds:schedule.facilitatorIds||[],reportAssignmentMode:schedule.reportAssignmentMode,scheduled:true});
    for(const member of store.eligibleMembers(schedule,day,schedules)){
      row.rows.set(member.id,{memberId:member.id,name:member.name,reportOwnerId:store.reportOwnerFor(schedule,member.id,day),dayStatus:records[day+':'+member.id]||''});
    }
  }
  for(const entry of store.data.entries.filter(item=>item.date===day)){
    const row=session({scheduleId:entry.scheduleId,programId:entry.programId,name:entry.program,
      area:entry.area,staff:entry.staff,start:entry.start,end:entry.end,
      staffIds:entry.facilitatorIds||[],reportAssignmentMode:entry.reportAssignmentMode,scheduled:false});
    const existing=row.rows.get(entry.memberId);
    if(existing?.entry?.checked&&!entry.checked)continue;
    row.rows.set(entry.memberId,{memberId:entry.memberId,name:entry.name,
      dayStatus:records[day+':'+entry.memberId]||'',reportOwnerId:entry.reportStaff?.[0]?.id||existing?.reportOwnerId||'',entry});
  }
  return [...groups.values()].map(group=>{
    const sessions=group.sessions.filter(item=>!staffId||item.staffIds.includes(staffId))
      .sort((a,b)=>a.start.localeCompare(b.start)).map(item=>({...item,rows:[...item.rows.values()].filter(row=>!staffId||item.reportAssignmentMode!=='participant'||row.reportOwnerId===staffId)
        .sort((a,b)=>a.name.localeCompare(b.name,'ko'))}));
    const participants=new Set(sessions.flatMap(item=>item.rows.filter(row=>row.entry?.checked).map(row=>row.memberId)));
    return {...group,sessions,count:participants.size};
  }).filter(group=>group.sessions.length).sort((a,b)=>a.sessions[0].start.localeCompare(b.sessions[0].start)||
    a.name.localeCompare(b.name,'ko'));
}
function unassignedProgramMembers(store,day,schedules){
  if(!schedules.length)return [];
  const planned=new Set(schedules.flatMap(schedule=>store.eligibleMembers(schedule,day,schedules).map(member=>member.id)));
  return store.list('members').filter(member=>!planned.has(member.id)&&store.memberGroupAt(member,day))
    .sort((a,b)=>a.name.localeCompare(b.name,'ko')||a.id.localeCompare(b.id));
}

if(typeof module!=='undefined')Object.assign(module.exports=programAttendanceGroups,{unassignedProgramMembers});

let programAttendanceDate='',programAttendanceStaff='',programAttendanceReview='all';
const openProgramGroups=new Set();
let deskStaff=null,deskPeriod='all';

function staffScheduleTable(store,day,selectedStaff){
  const schedules=store.schedulesOn(day);
  if(!schedules.length)return '<p class="staff-desk-empty">오늘 운영하는 프로그램이 없습니다.</p>';

  const periodNames=new Map(ManagementStore.timeSlots().map(slot=>[slot.id,slot.name]));
  const rows=schedules.map(item=>{
    const assigned=Boolean(selectedStaff&&item.facilitatorIds.includes(selectedStaff));
    const staff=store.staffNames(item.facilitatorIds);
    const period=periodNames.get(ManagementStore.scheduleSlot(item));
    return `<tr data-desk-period="${esc(ManagementStore.scheduleSlot(item))}"${assigned?' class="staff-desk-assigned"':''}>
      <td><strong>${esc(period)}</strong><span class="staff-desk-detail staff-desk-time"><time>${esc(item.start)}</time> ~ <time>${esc(item.end)}</time></span></td>
      <th scope="row">${esc(item.program.name)}<span class="staff-desk-detail">${esc(item.location||'장소 미정')}${item.isException?' · 오늘 변경':''}</span></th>
      <td class="staff-desk-names">${staff?esc(staff):'<span class="staff-desk-unassigned">미지정</span>'}</td>
    </tr>`;
  }).join('');
  return `<table class="staff-desk-table" aria-labelledby="staffScheduleTitle">
    <thead><tr><th scope="col">시간대</th><th scope="col">프로그램 · 장소</th><th scope="col">전담 담당자</th></tr></thead>
    <tbody>${rows}</tbody></table>`;
}

function showStaffDesk(){
  const staff=management.list('staff');
  const id=deskStaff??team.staffId??'';
  const members=id?management.list('members').filter(member=>management.caseManagerAt(member.id,date)===id):[];
  $('#main .metrics').insertAdjacentHTML('afterend',`<section class="panel staff-desk" aria-labelledby="staffDeskTitle">
    <div class="panelhead staff-desk-heading"><h2 id="staffDeskTitle">담당 직원 오늘 업무</h2>
      <a href="#attendance" class="textbutton" id="deskProgramAttendance">프로그램별 출결 확인 ↗</a></div>
    <h3 id="staffScheduleTitle">오늘 프로그램 전담 담당자</h3>
    <div class="admin-section-actions" role="group" aria-label="오늘 프로그램 시간대">
      ${[['all','전체'],['morning','오전'],['afternoon','오후'],['all-day','종일']].map(([key,label])=>`<button type="button" class="secondary" data-desk-period-filter="${key}" aria-pressed="${deskPeriod===key}">${label}</button>`).join('')}
    </div>
    ${staffScheduleTable(management,date,id)}
    <p id="deskPeriodEmpty" hidden role="status">이 시간대에 운영하는 프로그램이 없습니다.</p>
    ${staff.length?`<div class="staff-desk-cases"><div class="filters"><label>사례관리 담당 직원<select id="deskStaff"><option value="">직원을 선택해 주세요</option>${opts(staff,id)}</select></label></div>
      ${id?`<h3>담당 참여자 · ${members.length}명</h3><p>${members.map(member=>esc(member.name)+' ('+esc(records[date+':'+member.id]||'미입력')+')').join(' · ')||'담당 참여자가 없습니다.'}</p>`:''}</div>`:''}
  </section>`);
  const periodButtons=[...document.querySelectorAll('[data-desk-period-filter]')];
  const periodRows=[...document.querySelectorAll('[data-desk-period]')];
  const paintPeriod=()=>{
    for(const button of periodButtons)button.setAttribute('aria-pressed',String(deskPeriod===button.dataset.deskPeriodFilter));
    for(const row of periodRows)row.hidden=deskPeriod!=='all'&&deskPeriod!==row.dataset.deskPeriod;
    $('#deskPeriodEmpty').hidden=!periodRows.length||periodRows.some(row=>!row.hidden);
  };
  for(const button of periodButtons)button.onclick=()=>{deskPeriod=button.dataset.deskPeriodFilter;paintPeriod()};
  paintPeriod();
  if($('#deskStaff'))$('#deskStaff').onchange=event=>{deskStaff=event.target.value;render();$('#deskStaff')?.focus()};
  $('#deskProgramAttendance').onclick=()=>{attendanceWorkspaceView='program';programAttendanceStaff='';programAttendanceDate=date;selectedDate=date};
}

function programAttendancePanel(){
  const day=programAttendanceDate||date;
  const schedules=management.schedulesOn(day);
  const allGroups=programAttendanceGroups(management,records,day,programAttendanceStaff,schedules);
  const needsReview=row=>row.dayStatus==='출석'&&!row.entry;
  const sheetFailed=row=>row.entry?.sync==='error';
  const statuses={review:needsReview,error:sheetFailed};
  const rows=allGroups.flatMap(group=>group.sessions.flatMap(session=>session.rows));
  const groups=programAttendanceReview==='all'?allGroups:allGroups.map(group=>({...group,sessions:group.sessions.map(session=>({...session,
    rows:session.rows.filter(statuses[programAttendanceReview])})).filter(session=>session.rows.length)})).filter(group=>group.sessions.length);
  const myStaffId=team.staffId;
  const unassigned=unassignedProgramMembers(management,day,schedules);
  return `<section class="panel program-attendance" id="programAttendancePanel">
    <h2>프로그램별 출결·실적</h2>
    <div class="filters">
      <label>진행 직원 <select id="programAttendanceStaff"><option value="">전체 직원</option>${opts(management.list('staff'),programAttendanceStaff)}</select></label>
      <button class="secondary" id="addProgramAttendance" ${team.active&&team.authenticated?'':'disabled'}>＋ 대체 참여 기록</button>
    </div>
    <div class="admin-section-actions" role="group" aria-label="프로그램 출결 확인 상태">
      ${[['all','전체'],['review','참여 확인 필요 '+rows.filter(needsReview).length+'건'],['error','시트 반영 실패 '+rows.filter(sheetFailed).length+'건']].map(([value,label])=>`<button type="button" class="secondary" data-program-attendance-review="${value}" aria-pressed="${programAttendanceReview===value}">${label}</button>`).join('')}
      ${myStaffId?`<button type="button" class="secondary" id="myProgramAttendance" aria-pressed="${programAttendanceStaff===myStaffId}">내 담당</button>`:''}
    </div>
    ${management.afternoonClosed(day)?'<p class="notice">첫째 수요일 오후 프로그램 없음</p>':''}
    <p class="formhint">${day>date?'미리 입력한 출결은 해당 날짜부터 실적에 반영됩니다. ':''}출석 연동은 배정표를 기준으로 생성됩니다. 실제 참여나 불참을 확인한 뒤 정정할 수 있습니다.</p>
    <p id="programAttendanceFeedback" role="status"></p>
    <details class="attendance-unassigned">
      <summary>프로그램 미배정 ${schedules.length?unassigned.length+'명':'· 운영 일정 없음'}</summary>
      ${unassigned.length?`<p>선택한 날짜의 전체 프로그램을 기준으로 확인했습니다.</p><ul>${unassigned.map(member=>'<li>'+esc(member.name)+'</li>').join('')}</ul>`:
        '<p>'+(schedules.length?'모든 참여자가 프로그램에 배정되어 있습니다.':'선택한 날짜에는 운영 프로그램이 없습니다.')+'</p>'}
    </details>
    ${groups.map(group=>`<details class="program-attendance-group" data-program-group="${esc(group.id)}" ${programAttendanceReview!=='all'||openProgramGroups.has(group.id)?'open':''}>
      <summary><strong>${esc(group.name)}</strong><span>실적 ${group.count}명 · ${group.sessions.length}회차</span></summary>
      ${group.sessions.map(session=>programSessionMarkup(session,day)).join('')}
    </details>`).join('')||(programAttendanceReview==='all'?'<p>표시할 프로그램이 없습니다.</p>':'<p>이 상태에 해당하는 참여 기록이 없습니다.</p>')}
  </section>`;
}

function programSessionMarkup(session,day){
  return `<section class="program-session"><h3>${esc(session.start)} ~ ${esc(session.end)} · ${esc(session.area)}</h3>
    <p>${esc(session.staff||'진행 직원 미지정')}${session.scheduled?'':' · 변경 전 일정의 기록'}</p>
    <div class="tablewrap"><table class="admin-table">
      <thead><tr><th>참여자</th><th>참여 상태</th><th>실적 시트</th><th>정정</th></tr></thead>
      <tbody>${session.rows.map(row=>{
        const entry=row.entry;
        const state=entry?.checked?(entry.participationOverride==='include'?'참여 확인':'출석 연동'):
          row.dayStatus==='결석'?'결석':entry?.participationOverride==='exclude'?'불참':
          entry?'취소':row.dayStatus==='출석'?'참여 확인 필요':'미출석';
        const sync=entry?.sync==='synced'?(entry.checked?'시트 반영':'정정 반영'):
          entry?.sync==='error'?'반영 실패':entry?.sync==='pending'?'반영 대기':'—';
        const command={memberId:row.memberId,date:day,scheduleId:session.scheduleId,entryId:entry?.id||'',expectedVersion:entry?.version||0};
        const canEdit=team.active&&team.authenticated&&row.dayStatus==='출석'&&(entry||session.scheduled);
        const button=(checked,label)=>`<button class="secondary" data-program-attendance="${esc(JSON.stringify({...command,checked}))}">${label}</button>`;
        return `<tr><td>${esc(row.name)}</td><td>${state}</td><td title="${esc(entry?.error||'')}">${sync}</td><td class="rowactions">${canEdit?
          (entry?.checked?button(false,'불참으로 정정')+(entry.participationOverride==='include'?'':button(true,'참여 확인')):button(true,'참여 기록')):'—'}</td></tr>`;
      }).join('')||'<tr><td colspan="4">배정된 참여자가 없습니다.</td></tr>'}</tbody>
    </table></div></section>`;
}

async function saveProgramAttendance(command){
  const response=await teamRequest('program-attendance',{...command,deferReports:true});
  try{
    if(!applyStaffAttendanceState(response,command.memberId,command.date))await loadTeamMonth(command.date.slice(0,7),true);
  }catch{
    if($('#dialog').open)$('#dialog').close();
    render();
    toast('참여 기록을 저장했습니다. 최신 시트 반영 상태는 새로 확인해 주세요.');
    return;
  }
  if($('#dialog').open)$('#dialog').close();
  render();
  const receipt=response.reportReceipt;
  if(receipt?.pending)scheduleSharedMaintenance(5000);
  toast(receipt?.failed?'참여 기록 저장 완료 · 실적 시트 반영 실패':
    receipt?.pending||receipt?.mappingMissing?'참여 기록 저장 완료 · 실적 시트 반영 대기':'참여 기록을 저장했습니다.');
}

function bindProgramAttendance(){
  const panel=$('#programAttendancePanel');
  if(!panel)return;
  bindAttendanceCalendars();
  panel.querySelectorAll('[data-program-group]').forEach(group=>group.ontoggle=()=>{
    if(!group.isConnected)return;
    if(group.open)openProgramGroups.add(group.dataset.programGroup);
    else openProgramGroups.delete(group.dataset.programGroup);
  });
  $('#programAttendanceStaff').onchange=event=>{programAttendanceStaff=event.target.value;render()};
  for(const button of panel.querySelectorAll('[data-program-attendance-review]'))button.onclick=()=>{
    programAttendanceReview=button.dataset.programAttendanceReview;render();
    document.querySelector('[data-program-attendance-review="'+programAttendanceReview+'"]')?.focus();
  };
  if($('#myProgramAttendance'))$('#myProgramAttendance').onclick=()=>{
    programAttendanceStaff=programAttendanceStaff===team.staffId?'':team.staffId;render();$('#myProgramAttendance')?.focus();
  };
  $('#refreshProgramAttendance').onclick=()=>{void changeAttendanceDate(selectedDate,true)};
  panel.querySelectorAll('[data-program-attendance]').forEach(button=>button.onclick=async()=>{
    const command=JSON.parse(button.dataset.programAttendance);
    button.disabled=true;
    try{await saveProgramAttendance(command)}catch(error){
      if(error.conflict){
        await changeAttendanceDate(command.date,true);
        const feedback=$('#programAttendanceFeedback');
        if(feedback)feedback.textContent=error.message;
      }else $('#programAttendanceFeedback').textContent=error.message;
      button.disabled=false;
    }
  });
  $('#addProgramAttendance').onclick=()=>openAlternativeAttendance(programAttendanceDate||date);
}

function openAlternativeAttendance(day){
  const members=management.list('members').filter(member=>records[day+':'+member.id]==='출석')
    .sort((a,b)=>a.name.localeCompare(b.name,'ko'));
  const schedules=management.schedulesOn(day);
  if(!members.length||!schedules.length){toast('선택할 출석 참여자와 운영 프로그램이 필요합니다.');return}
  modal(`<h2>대체 참여 기록</h2><form id="alternativeAttendance" class="entityform">
    <p>${esc(day)}</p>
    <label>참여자 <select name="memberId" required><option value="">선택해 주세요</option>${opts(members,'')}</select></label>
    <label>실제 참여 프로그램 <select name="scheduleId" required><option value="">선택해 주세요</option>${opts(schedules,'',s=>s.start+' ~ '+s.end+' · '+s.program.name)}</select></label>
    <p class="formhint">원래 배정된 프로그램에 참여하지 않았다면 해당 프로그램에서 불참으로 정정해 주세요.</p>
    <p id="alternativeAttendanceError" role="alert"></p>
    <button type="submit" class="primary">참여 기록 저장</button>
  </form>`);
  $('#alternativeAttendance').onsubmit=async event=>{
    event.preventDefault();
    const {memberId,scheduleId}=Object.fromEntries(new FormData(event.target));
    const schedule=schedules.find(s=>s.id===scheduleId);
    const entry=management.data.entries.find(e=>e.memberId===memberId&&e.date===day&&management.entryMatchesSchedule(e,schedule));
    event.submitter.disabled=true;
    try{await saveProgramAttendance({memberId,date:day,scheduleId,entryId:entry?.id||'',expectedVersion:entry?.version||0,checked:true})}
    catch(error){$('#alternativeAttendanceError').textContent=error.message;event.submitter.disabled=false}
  };
}
