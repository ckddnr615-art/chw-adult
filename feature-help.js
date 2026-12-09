/* Short local help: no network request and no replacement of an open editing form. */
const adminFeatureHelp={
 dashboard:['업무 대시보드','오늘 현황과 월간 일정을 확인합니다. 날짜를 누르면 오른쪽에서 일정을 확인·등록할 수 있습니다.'],
 attendance:['출결 관리','기준일을 고른 뒤 참여자의 출결 상태를 선택합니다. 위아래 날짜는 함께 바뀝니다. 명단이 안 보이면 ‘전체 명단 보기’를 눌러 주세요.'],
 programs:['프로그램 관리','요일별 배정 관리에서 진행 직원과 참여자, 실적 담당을 함께 저장합니다. 일정 관리에서 시간·장소와 시작일을 수정합니다. 여러 요일을 묶은 일정은 먼저 요일별로 나눕니다. 종료·보관 목록에서 운영 목록으로 복구할 수 있습니다.'],
 people:['참여자 관리','이름으로 찾거나 사례관리 담당 직원으로 조회합니다. 소속·사례관리 담당을 고른 뒤 저장합니다. 여러 명은 선택 후 일괄 변경할 수 있습니다.'],
 reports:['월별 출석부','조회 월과 사례관리 담당 직원을 선택합니다. 출석은 /, 결석은 O, 주말·공휴일·휴관일은 휴로 표시합니다.'],
 'program-reports':['프로그램 출석·실적','프로그램과 조회 기간을 선택해 출석·실적을 확인합니다. 통합표는 모든 프로그램을 함께 보여줍니다. 일일 출석만 저장되고 프로그램 참여가 연결되지 않았다면 실적은 표시되지 않을 수 있습니다.'],
 timetable:['시간표','주간 프로그램을 확인합니다. 요일마다 시간·직원·참여자가 다르면 일정을 각각 추가해 설정합니다.'],
 operations:['운영 관리','소속·직원·기관 휴관일을 관리합니다. 휴관일은 하루 또는 기간으로 등록할 수 있습니다.'],
 staff:['직원 관리','직원을 등록하고 수정합니다. 사례관리 담당과 프로그램 실적 담당은 서로 다른 역할입니다.'],
 communities:['소속 관리','대기실 이름과 표시 순서를 관리합니다. 프로그램 참여 명단과는 별개입니다.'],
 areas:['영역 관리','프로그램 분류 이름을 관리합니다. 실적은 현재 프로그램별로 확인합니다.'],
 appearance:['화면 설정','출석 화면의 배너 사진과 표시 설정을 관리합니다. 저장 후 실제 출석 화면에서 확인해 주세요.'],
 workspace:['Google Workspace','공동 저장 연결과 Google 도구를 확인합니다. 사이트 배포와 Apps Script 서버 배포는 별도입니다.'],
 settings:['환경 설정','기관 운영과 저장 관련 설정을 확인합니다. 변경한 항목을 저장한 뒤 최신화해 주세요.'],
 history:['변경 이력','누가 어떤 내용을 변경했는지 확인합니다. 이력은 확인용이며 여기에서 이전 상태로 자동 복구되지는 않습니다.'],
 calendar:['월간 일정','달력 날짜를 누르면 오른쪽에 일정이 표시됩니다. 이름·시간·내용을 입력해 등록하며, 저장된 일정은 다른 직원도 함께 확인할 수 있습니다.'],
 staffDate:['담당자 변경 날짜','선택한 날짜부터 새 담당 설정을 적용합니다. 기존 실적은 그대로 유지합니다. 이미 기록된 실적도 옮겨야 한다면 ‘기존 실적 담당자 변경’을 따로 이용하세요.'],
 ownerHistory:['기존 실적 담당자 변경','기존 직원·새 직원·기간을 선택하고 대상 건수를 확인한 뒤 적용합니다. 해당 일정의 실적만 옮기며 출석 여부는 바꾸지 않습니다. 과거 기록을 유지하려면 이 작업은 하지 않아도 됩니다.'],
 assignment:['배정 관리','직원과 참여자를 선택하고 변경 저장을 누르세요. 여러 사람의 실적 담당은 일괄 배정 대상을 체크하고 배정 버튼을 눌러 지정합니다. 검색 조건을 바꿔도 이미 체크한 사람은 유지됩니다.'],
 assignmentSettings:['날짜·배정 방식 설정','명단을 적용할 날짜를 바꿀 때 펼칩니다. ‘요일별 한 직원’은 해당 요일 담당에게, ‘참여자별 담당’은 사람마다 지정한 직원에게 실적을 기록합니다.'],
 session:['프로그램별 출결·실적','선택한 날짜에 운영하는 프로그램을 펼치면 참여자와 실적 반영 상태를 확인할 수 있습니다. 불참·대체 참여는 실제 참여 내용을 확인한 뒤 정정해 주세요.'],
 schedule:['일정 상세','선택한 운영 일정만 수정하거나 삭제합니다. 프로그램 전체 삭제와 다르므로 요일·시간을 먼저 확인해 주세요. 이전에 저장된 기록은 별도로 보관됩니다.'],
 closure:['기관 휴무일','공휴일은 자동 반영되며 별도 휴관일은 직접 등록합니다. 기간 휴관은 시작일·종료일을 모두 포함해 적용합니다.']
};
const adminFeatureHelpLabels={'월간 일정':'calendar','프로그램별 출결·실적':'session','배정 관리':'assignment','프로그램 참여자 배정':'assignment','기존 실적 담당자 변경':'ownerHistory','적용 날짜 변경':'staffDate','기존 기록 변경':'ownerHistory','날짜·배정 방식 설정':'assignmentSettings','일정 상세':'schedule','기관 휴무일':'closure','담당 직원 오늘 업무':'dashboard','참여자 명단':'people','프로그램 등록':'programs','프로그램 수정':'programs','일정 시작일 수정':'schedule'};
function attachAdminFeatureHelp(root=document.querySelector('#main')){
 if(!root||document.body.classList.contains('participant-mode'))return;
 root.querySelectorAll('h1,h2,h3,summary').forEach(title=>{
  if(title.querySelector('[data-feature-help]'))return;
  const text=title.textContent.trim(),key=adminFeatureHelpLabels[text]||(title.tagName==='H1'?location.hash.slice(1).split('/')[0]:'');
  if(!adminFeatureHelp[key])return;
  const button=document.createElement('button');button.type='button';button.className='feature-help-button';button.dataset.featureHelp=key;button.textContent='?';button.setAttribute('aria-label',text+' 사용 설명');button.setAttribute('aria-haspopup','dialog');
  button.onclick=event=>{event.preventDefault();event.stopPropagation();openAdminFeatureHelp(key,button)};title.append(button);
 });
}
function openAdminFeatureHelp(key,opener){
 const help=adminFeatureHelp[key];if(!help)return;
 const dialog=document.createElement('dialog');dialog.className='feature-help-dialog';dialog.setAttribute('aria-labelledby','featureHelpTitle');dialog.innerHTML=`<h2 id="featureHelpTitle">${esc(help[0])} 사용 방법</h2><p>${esc(help[1])}</p><button type="button" class="primary">확인</button>`;
 const close=()=>{dialog.remove();if(opener.isConnected)opener.focus()};dialog.addEventListener('close',close,{once:true});dialog.querySelector('button').onclick=()=>dialog.close();document.body.append(dialog);dialog.showModal();
}
const renderBeforeFeatureHelp=render;
render=function(){renderBeforeFeatureHelp();attachAdminFeatureHelp()};
const modalBeforeFeatureHelp=modal;
modal=function(html){modalBeforeFeatureHelp(html);attachAdminFeatureHelp(document.querySelector('#dialogcontent'))};
