/* Historical ownership is an explicit correction, separate from future schedule assignments. */
function reportOwnerMonths(from,to){
 const months=[];let month=from.slice(0,7);while(month<=to.slice(0,7)&&months.length<14){months.push(month);const next=new Date(month+'-01T12:00:00Z');next.setUTCMonth(next.getUTCMonth()+1);month=next.toISOString().slice(0,7)}return months;
}
function openReportOwnerHistory(id){
 if(!team.reportOwnerHistory){toast('기존 실적 담당자 변경용 Apps Script를 먼저 새 버전으로 배포해 주세요.');return}
 const schedule=management.find('schedules',id);if(!schedule)return;
 const program=management.find('programs',schedule.programId),from=schedule.date||schedule.validFrom||date,to=schedule.date||(schedule.validTo&&schedule.validTo<date?schedule.validTo:date);
 modal(`<h2>기존 실적 담당자 변경</h2><p>${esc(program?.name||'프로그램')} · ${schedule.date||schedule.weekdays.map(day=>'일월화수목금토'[day]).join('·')+'요일'} · ${esc(schedule.start)} ~ ${esc(schedule.end)}</p><p class="notice">이미 입력된 실적의 담당 직원만 옮깁니다. 이전 기록을 유지하려면 이 작업을 하지 않아도 됩니다.</p><form id="ownerHistoryForm" class="entityform"><label>변경할 기존 담당 직원<select name="previousStaffId" required><option value="">기존 직원 선택</option><option value="*">이 일정의 전체 담당 직원</option>${sortedOpts(management.data.staff,'')}</select></label><label>새 담당 직원<select name="staffId" required><option value="">직원 선택</option>${sortedOpts(management.list('staff'),'')}</select></label><div class="formrow">${field('변경할 기록 시작일','from',from,'date')}${field('변경할 기록 종료일','to',to,'date')}</div><p class="formhint">오늘까지 최대 366일씩 처리합니다. 같은 일정의 해당 요일 기록만 옮기며 출석·참여 여부와 앞으로의 담당 설정은 유지합니다. 기존 직원 탭의 자동 실적을 취소하고 새 직원 탭에 기록합니다.</p><p id="ownerHistoryStatus" role="status"></p><button type="submit" class="secondary">1. 대상 건수 확인</button><button type="button" class="primary" id="applyOwnerHistory" disabled>2. 확인한 실적 담당자 변경</button></form>`);
 const form=$('#ownerHistoryForm'),status=$('#ownerHistoryStatus'),apply=$('#applyOwnerHistory');let preview=null,busy=false;
 const fields=()=>Object.fromEntries(new FormData(form));
 const lock=value=>{busy=value;form.querySelectorAll('input,select,button').forEach(input=>input.disabled=value);apply.disabled=value||!preview};
 const invalidate=()=>{preview=null;apply.disabled=true;status.textContent='기간과 직원을 선택한 뒤 대상 건수를 확인하세요.'};
 form.querySelectorAll('input,select').forEach(input=>input.onchange=invalidate);
 form.onsubmit=async event=>{
  event.preventDefault();if(busy)return;const data=fields(),valid=value=>/^20\d{2}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T12:00:00Z'))&&new Date(value+'T12:00:00Z').toISOString().slice(0,10)===value;
  if(!valid(data.from)||!valid(data.to)||data.from>data.to||data.to>date||(Date.parse(data.to)-Date.parse(data.from))/86400000>365){invalidate();status.textContent='오늘까지 최대 366일의 기간을 선택해 주세요.';return}
  preview=null;lock(true);const results=[];
  try{for(const month of reportOwnerMonths(data.from,data.to)){if(!form.isConnected)return;status.textContent=month+' 대상 확인 중…';const result=await teamRequest('report-owner-history',{...data,scheduleId:id,month,preview:true});results.push({month,token:result.token,count:result.count})}
   preview={data,results};const count=results.reduce((sum,item)=>sum+item.count,0);status.textContent=[program?.name,schedule.date||(schedule.weekdays||[]).map(day=>'일월화수목금토'[day]).join('·')+'요일',data.from+' ~ '+data.to].join(' · ')+' · 변경 대상 '+count+'건 · '+management.find('staff',data.staffId).name+' 직원에게 이동';if(!count)preview=null;
  }catch(error){status.textContent=error.message}finally{lock(false)}
 };
 apply.onclick=async()=>{
  if(!preview||busy)return;const task=preview;lock(true);let changed=0,done=0;
  try{for(const item of task.results){if(!form.isConnected){toast('기존 실적 '+changed+'건 변경 완료. 나머지는 다시 확인해 주세요.');return}if(item.count){const result=await teamRequest('report-owner-history',{...task.data,scheduleId:id,month:item.month,token:item.token});changed+=result.changed;scheduleSharedMaintenance();}done++;status.textContent=done+' / '+task.results.length+'개월 처리 · '+changed+'건 변경'}
   preview=null;if(typeof programReportState!=='undefined')programReportState.result=null;monthRevisions.clear();status.textContent=changed+'건 담당자 변경 저장 완료 · 시트는 백그라운드에서 반영됩니다.';
  }catch(error){preview=null;status.textContent=changed+'건 변경 후 중단: '+error.message+' 대상 건수를 다시 확인해 주세요.'}finally{lock(false)}
 };
}
