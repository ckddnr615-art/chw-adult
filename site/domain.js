/* Browser and Node share the same history and performance rules. */
(function(root){
  const clone=value=>JSON.parse(JSON.stringify(value));
  const uid=()=>globalThis.crypto.randomUUID();
  class ManagementStore {
    constructor(data){this.data=clone(data);this.upgradeTimetable()}
    static timeSlots(){return [{id:'morning',name:'오전',start:'10:00',end:'11:30'},{id:'afternoon',name:'오후',start:'13:00',end:'15:40'},{id:'all-day',name:'종일',start:'10:00',end:'15:40'}]
    }
    static scheduleSlot(schedule){return schedule.start>='13:00'?'afternoon':schedule.end<='13:00'?'morning':'all-day';
    }
    static addDays(d,n){const date=new Date(d+'T12:00:00Z');date.setUTCDate(date.getUTCDate()+n);return date.toISOString().slice(0,10)}
    upgradeTimetable(){
      this.data.banners||=[];this.data.closures||=[];this.data.staff||=[];this.data.caseAssignments||=[];this.data.enrollments||=[];this.data.scheduleOverrides||=[];
      // Freeze legacy group audiences on schedules; area edits must not move their participants.
      for(const schedule of this.data.schedules)if(!Object.hasOwn(schedule,'communityId')){const program=this.data.programs.find(p=>p.id===schedule.programId);schedule.communityId=this.data.areas.find(a=>a.id===program?.areaId)?.communityId||''}
      for(const program of this.data.programs){if(!program.facilitatorIds){let staff=this.data.staff.find(s=>s.name===program.staff);if(!staff&&program.staff&&program.active!==false){staff={id:uid(),name:program.staff,active:true};this.data.staff.push(staff)}program.facilitatorIds=staff?[staff.id]:[]}}
      if(!this.data.timetableVersion){for(const schedule of this.data.schedules){schedule.seriesId||=schedule.id;schedule.audienceMode||='community';if(schedule.active!==false&&!schedule.date&&/^schedule-[1-4]$/.test(schedule.id)){const legacySlots=[{id:'morning',name:'오전',start:'10:00',end:'11:30'},{id:'afternoon1',name:'오후 1',start:'13:00',end:'14:30'},{id:'afternoon2',name:'오후 2',start:'14:30',end:'15:40'}];const slot=legacySlots.find(s=>schedule.start<s.end)||legacySlots[2];schedule.legacyTime={start:schedule.start,end:schedule.end};schedule.start=slot.start;schedule.end=slot.end;schedule.slotId=slot.id}}this.data.timetableVersion=1}
    }
    staffNames(ids){return (ids||[]).map(id=>this.find('staff',id)?.name).filter(Boolean).join(' · ')}
    caseManagerAt(memberId,d){return this.data.caseAssignments.filter(a=>a.memberId===memberId&&a.from<=d&&(!a.to||a.to>=d)&&a.active!==false).sort((a,b)=>a.from.localeCompare(b.from)).at(-1)?.staffId||''}
    assignCaseManager(memberId,staffId,from){
      if(staffId&&!this.list('staff').some(s=>s.id===staffId))throw Error('사례관리 직원을 선택해 주세요.');
      const current=this.caseManagerAt(memberId,from);if(current===staffId)return;
      for(const assignment of this.data.caseAssignments.filter(a=>a.memberId===memberId&&(!a.to||a.to>=from))){if(assignment.from>=from)assignment.active=false;else assignment.to=ManagementStore.addDays(from,-1)}
      if(staffId)this.data.caseAssignments.push({id:uid(),memberId,staffId,from,to:'',active:true});
    }
    eligibleMembers(schedule,d,daySchedules=this.schedulesOn(d)){
      const rawEligible=(item,member)=>item.audienceMode==='individual'?this.data.enrollments.some(e=>e.active!==false&&e.memberId===member.id&&e.scheduleId===item.id&&e.from<=d&&(!e.to||e.to>=d)):this.memberGroupAt(member,d)===item.communityId;
      const dated=daySchedules.filter(s=>this.find('schedules',s.id)?.date===d&&s.audienceMode==='individual');
      return this.list('members').filter(member=>rawEligible(schedule,member)&&(this.find('schedules',schedule.id)?.date===d||!dated.some(s=>s.start<schedule.end&&schedule.start<s.end&&rawEligible(s,member))));
    }
    assignParticipants(scheduleId,memberIds,from,mode,reportOwners=null,{allowUnassignedReportOwners=false}={}){
      let schedule=this.find('schedules',scheduleId);if(!schedule||schedule.active===false)throw Error('사용 중인 일정을 선택해 주세요.');
      if(!['community','individual'].includes(mode))throw Error('배정 방식을 확인해 주세요.');
      if(!/^\d{4}-\d{2}-\d{2}$/.test(from)||(schedule.validFrom&&from<schedule.validFrom)||(schedule.validTo&&from>schedule.validTo)||(schedule.date&&from!==schedule.date))throw Error('배정 적용일이 일정 기간과 맞지 않습니다.');
      const ids=[...new Set(memberIds)];if(ids.some(id=>!this.list('members').some(m=>m.id===id)))throw Error('사용 중인 참여자를 선택해 주세요.');
      if(mode==='individual'&&!ids.length)throw Error('참여자를 한 명 이상 선택해 주세요.');
      if(schedule.reportAssignmentMode==='participant'){if(mode!=='individual')throw Error('참여자별 실적 담당은 참여자 개별 배정으로 설정해 주세요.');for(const memberId of ids){const owner=reportOwners&&reportOwners[memberId];if(!owner&&allowUnassignedReportOwners)continue;if(!(schedule.facilitatorIds||[]).includes(owner)||!this.list('staff').some(staff=>staff.id===owner))throw Error('선택한 참여자마다 프로그램 실적 담당 직원 한 명을 지정해 주세요.')}}
      if(this.data.enrollments.some(e=>e.scheduleId===scheduleId&&e.active!==false&&e.from>from))throw Error('이미 예약된 미래 배정이 있습니다. 적용일을 확인해 주세요.');
      if(schedule.audienceMode!==mode&&!schedule.date){schedule=this.reviseSchedule(scheduleId,{audienceMode:mode},from);scheduleId=schedule.id}
      const before={mode:schedule.audienceMode,enrollments:clone(this.data.enrollments.filter(e=>e.scheduleId===scheduleId))};
      for(const e of this.data.enrollments.filter(e=>e.scheduleId===scheduleId&&e.active!==false&&(!e.to||e.to>=from))){if(e.from>=from)e.active=false;else e.to=ManagementStore.addDays(from,-1)}
      for(const memberId of ids)this.data.enrollments.push({id:uid(),scheduleId,memberId,from,to:'',active:true,...(schedule.reportAssignmentMode==='participant'?{reportStaffId:reportOwners[memberId]||''}:{})});
      schedule.audienceMode=mode;this.audit('참여자 배정','schedules',scheduleId,before,{mode,memberIds:ids,from});
    }
    setDayOverride(scheduleId,d,fields){
      const schedule=this.find('schedules',scheduleId);if(!schedule||schedule.active===false)throw Error('변경할 일정을 찾지 못했습니다.');
      const weekday=new Date(d+'T12:00:00Z').getUTCDay();if((schedule.date&&schedule.date!==d)||(!schedule.date&&!schedule.weekdays.includes(weekday))||(schedule.validFrom&&d<schedule.validFrom)||(schedule.validTo&&d>schedule.validTo))throw Error('선택한 날짜에는 이 일정이 없습니다.');
      if(typeof fields.displayName==='string'&&fields.displayName.length>80)throw Error('당일 활동 이름은 80자 이내로 입력해 주세요.');
      if(!fields.reason||!String(fields.reason).trim())throw Error('변경 이유를 입력해 주세요.');
      if(!['replace','cancel'].includes(fields.kind))throw Error('변경 방식을 확인해 주세요.');
      if(fields.kind==='replace'){
        if(!this.list('programs').some(p=>p.id===fields.programId))throw Error('변경 프로그램을 선택해 주세요.');
        if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(fields.start)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(fields.end)||fields.start>=fields.end)throw Error('변경 시간을 확인해 주세요.');
        if(!String(fields.location||'').trim())throw Error('장소를 입력해 주세요.');
        if((fields.facilitatorIds||[]).some(id=>!this.list('staff').some(s=>s.id===id)))throw Error('진행 직원을 확인해 주세요.');
      }
      const old=this.data.scheduleOverrides.find(o=>o.scheduleId===scheduleId&&o.date===d&&o.active!==false);
      const archived=this.data.scheduleOverrides.find(o=>o.scheduleId===scheduleId&&o.date===d);
      const item={...clone(fields),id:old?.id||archived?.id||(scheduleId+':'+d),scheduleId,date:d,active:true};
      if(old||archived)this.data.scheduleOverrides[this.data.scheduleOverrides.indexOf(old||archived)]=item;else this.data.scheduleOverrides.push(item);
      this.audit('그날만 변경','scheduleOverrides',item.id,old,item);return item;
    }
    resetDayOverride(scheduleId,d){const old=this.data.scheduleOverrides.find(o=>o.scheduleId===scheduleId&&o.date===d&&o.active!==false);if(old){const before=clone(old);old.active=false;this.audit('그날 변경 취소','scheduleOverrides',old.id,before,old)}}
    reviseSchedule(id,fields,from){
      const old=this.find('schedules',id);if(!old||old.active===false||old.date)throw Error('변경할 반복 일정을 선택해 주세요.');
      if((old.validFrom&&from<old.validFrom)||(old.validTo&&from>old.validTo))throw Error('변경 적용일이 기존 일정 기간을 벗어났습니다.');
      if(from===old.validFrom)return this.save('schedules',id,{...clone(fields),seriesId:old.seriesId||old.id,validFrom:from},from);
      const before=clone(old),next=this.save('schedules','',{...clone(old),...clone(fields),seriesId:old.seriesId||old.id,validFrom:from,validTo:fields.validTo!==undefined?fields.validTo:old.validTo||''},from);
      // Preserve the old occurrence IDs and earlier enrollment records.
      old.validTo=ManagementStore.addDays(from,-1);
      for(const enrollment of this.data.enrollments.filter(e=>e.scheduleId===id&&e.active!==false&&(!e.to||e.to>=from))){this.data.enrollments.push({...clone(enrollment),id:uid(),scheduleId:next.id,from:enrollment.from>from?enrollment.from:from});if(enrollment.from>=from)enrollment.active=false;else enrollment.to=ManagementStore.addDays(from,-1)}
      for(const override of this.data.scheduleOverrides.filter(o=>o.scheduleId===id&&o.active!==false&&o.date>=from)){this.data.scheduleOverrides.push({...clone(override),id:uid(),scheduleId:next.id});override.active=false}
      this.audit('반복 일정 변경','schedules',id,before,{previous:old,next});return next;
    }
    changeScheduleStart(id,from,today){
      const schedule=this.find('schedules',id);
      if(!schedule||schedule.active===false||schedule.date)throw Error('시작일을 수정할 반복 일정을 선택해 주세요.');
      if(!/^\d{4}-\d{2}-\d{2}$/.test(from)||!Number.isFinite(Date.parse(from+'T12:00:00Z'))||new Date(from+'T12:00:00Z').toISOString().slice(0,10)!==from)throw Error('올바른 시작일을 선택해 주세요.');
      if(schedule.validTo&&from>schedule.validTo)throw Error('시작일은 종료일 이후로 설정할 수 없습니다.');
      if(from===schedule.validFrom)return schedule;
      const series=schedule.seriesId||schedule.id;
      const previousSchedule=this.list('schedules').find(other=>other.id!==id&&(other.seriesId||other.id)===series&&!other.date&&other.validTo&&(!other.validFrom||other.validFrom<=other.validTo)&&(other.weekdays||[]).some(day=>(schedule.weekdays||[]).includes(day))&&other.validTo<(schedule.validFrom||'9999-12-31')&&other.validTo>=from);
      if(previousSchedule)throw Error('같은 요일의 이전 일정 ('+(previousSchedule.validFrom||'기본')+' ~ '+previousSchedule.validTo+')과 겹칩니다. 시작일은 '+ManagementStore.addDays(previousSchedule.validTo,1)+' 이후로 선택해 주세요.');
      const backup=clone(this.data);
      try{
        const previous=schedule.validFrom,saved=this.save('schedules',id,{validFrom:from},today);
        for(const enrollment of this.data.enrollments.filter(row=>row.scheduleId===id&&row.active!==false&&row.from===previous&&(!row.to||row.to>=from))){enrollment.from=from}
        this.audit('일정 시작일 수정','schedules',id,{validFrom:previous||''},{validFrom:from});return saved;
      }catch(error){this.data=backup;throw error}
    }
    splitScheduleWeekdays(id,from){
      const backup=clone(this.data);
      try{
        let base=this.find('schedules',id);
        if(!base||base.active===false||base.date||base.weekdays.length<2)throw Error('여러 요일로 반복하는 일정을 선택해 주세요.');
        if(!/^\d{4}-\d{2}-\d{2}$/.test(from)||(base.validFrom&&from<base.validFrom)||(base.validTo&&from>base.validTo))throw Error('요일 분리 적용일을 확인해 주세요.');
        if(from!==base.validFrom)base=this.reviseSchedule(id,{},from);
        const template=clone(base),enrollments=clone(this.data.enrollments.filter(e=>e.scheduleId===base.id&&e.active!==false)),result=[];
        for(let i=0;i<template.weekdays.length;i++){
          const day=template.weekdays[i],owner=template.reportStaffByWeekday?.[day]||template.reportStaffId||'',fields={...clone(template),weekdays:[day],reportStaffByWeekday:owner?{[day]:owner}:{},reportStaffId:'',facilitatorIds:owner?[owner]:template.facilitatorIds};
          const next=this.save('schedules',i?'':base.id,fields,from);result.push(next);
          if(i)for(const entry of enrollments)this.data.enrollments.push({...clone(entry),id:uid(),scheduleId:next.id});
        }
        for(const override of this.data.scheduleOverrides.filter(o=>o.scheduleId===base.id&&o.active!==false&&o.date>=from)){
          const day=new Date(override.date+'T12:00:00Z').getUTCDay(),next=result.find(s=>s.weekdays.includes(day));if(next)override.scheduleId=next.id;
        }
        this.audit('요일별 일정 분리','schedules',id,template,result);return result;
      }catch(error){this.data=backup;throw error}
    }
    personalSchedules(memberId,d){return this.schedulesOn(d).filter(s=>this.eligibleMembers(s,d).some(m=>m.id===memberId))}
    conflictsFor(memberId,d){const schedules=this.personalSchedules(memberId,d),pairs=[];for(let i=0;i<schedules.length;i++)for(let j=i+1;j<schedules.length;j++)if(schedules[i].start<schedules[j].end&&schedules[j].start<schedules[i].end)pairs.push([schedules[i].id,schedules[j].id]);return pairs}

    static seed(groups,people,programs,records){
      const communities=groups.map((name,i)=>({id:`community-${i+1}`,name,active:true}));
      const areas=communities.map((c,i)=>({id:`area-${i+1}`,communityId:c.id,name:['신체적 건강','디지털 생활','생활체육','문화예술'][i],active:true}));
      const members=people.map(p=>({id:p.id,name:p.name,communityId:communities.find(c=>c.name===p.group).id,active:true,history:[{from:'1900-01-01',communityId:communities.find(c=>c.name===p.group).id}]}));
      const programList=programs.map((p,i)=>({id:`program-${i+1}`,name:p[2],areaId:areas[i].id,staff:p[5],active:true}));
      const schedules=programs.map((p,i)=>({id:`schedule-${i+1}`,programId:programList[i].id,start:p[0],end:p[1],location:p[4],weekdays:[1,2,3,4,5],date:'',active:true}));
      return {version:1,communities,members,areas,programs:programList,schedules,entries:[],days:{},audit:[]};
    }
    list(type){return this.data[type].filter(v=>v.active!==false)}
    kioskAffiliations(){
      return this.list('communities').sort((a,b)=>(a.kioskOrder??Infinity)-(b.kioskOrder??Infinity));
    }
    moveKioskAffiliation(id,direction){
      const rows=this.kioskAffiliations(),index=rows.findIndex(item=>item.id===id);
      const target=index+direction;
      if(index<0||![-1,1].includes(direction)||target<0||target>=rows.length)return;
      [rows[index],rows[target]]=[rows[target],rows[index]];
      rows.forEach((item,position)=>{item.kioskOrder=position});
    }
    find(type,id){return this.data[type].find(v=>v.id===id)}
    communityName(id){return this.find('communities',id)?.name||'삭제된 커뮤니티'}
    memberGroupAt(member,d){return [...(member.history||[])].filter(h=>h.from<=d).sort((a,b)=>a.from.localeCompare(b.from)).at(-1)?.communityId||null}
    audit(action,type,id,before,after){this.data.audit.push({id:uid(),time:new Date().toISOString(),action,type,entityId:id,before:clone(before??null),after:clone(after??null)})}
    save(type,id,fields,today){
      if(!['communities','members','areas','programs','schedules','staff','closures'].includes(type))throw Error('지원하지 않는 항목입니다.');
      const old=id?this.find(type,id):null;if(id&&(!old||old.active===false))throw Error('이미 삭제된 항목입니다.');
      const item={...(old||{}),...clone(fields),id:id||uid(),active:true};
      if(type!=='schedules'){
        item.name=String(item.name||'').trim();if(!item.name||item.name.length>80)throw Error('이름은 1~80자로 입력해 주세요.');
        if(this.list(type).some(v=>v.id!==id&&v.name===item.name&&(type==='closures'?v.date===item.date&&(v.endDate||v.date)===(item.endDate||item.date):type==='members'?v.communityId===item.communityId:type==='areas'?v.communityId===item.communityId:type==='programs'?v.areaId===item.areaId:true)))throw Error('같은 범위에 동일한 이름이 있습니다. 이름을 구분해 주세요.');
      }
      if(type==='closures'){ManagementStore.validateClosure(item);if(this.list('closures').some(c=>c.id!==id&&c.date===item.date&&(c.endDate||c.date)===(item.endDate||item.date)))throw Error('이미 등록한 휴무일입니다. 기존 항목을 수정해 주세요.');}
      if(type==='members'&&!this.list('communities').some(c=>c.id===item.communityId))throw Error('사용 중인 소속을 선택해 주세요.');
      if(type==='programs'){
        if(!this.list('areas').some(a=>a.id===item.areaId))throw Error('사용 중인 영역을 선택해 주세요.');
        if(fields.facilitatorIds){item.facilitatorIds=[...new Set(fields.facilitatorIds)];if(item.facilitatorIds.some(id=>!this.list('staff').some(s=>s.id===id)))throw Error('진행 직원을 확인해 주세요.');item.staff=this.staffNames(item.facilitatorIds)}
        item.staff=String(item.staff||'').trim();if(!item.staff||item.staff.length>150)throw Error('프로그램 진행 직원을 선택해 주세요.');
      }
      if(type==='schedules'){
        ManagementStore.validateReportAssignments(item);
        if(!this.list('programs').some(p=>p.id===item.programId))throw Error('사용 중인 프로그램을 선택해 주세요.');
        if(!/^\d{2}:\d{2}$/.test(item.start)||!/^\d{2}:\d{2}$/.test(item.end)||item.start>=item.end||item.end>'23:59')throw Error('종료 시간은 시작 시간 이후여야 합니다.');
        if(item.date&&!/^\d{4}-\d{2}-\d{2}$/.test(item.date))throw Error('일정을 확인해 주세요.');
        item.weekdays=(item.weekdays||[]).map(Number).filter(n=>Number.isInteger(n)&&n>=0&&n<=6);
        if(!item.date&&!item.weekdays.length)throw Error('운영 날짜 또는 반복 요일을 선택해 주세요.');
        if(item.facilitatorIds&&item.facilitatorIds.some(id=>!this.list('staff').some(s=>s.id===id)))throw Error('진행 직원을 확인해 주세요.');
        item.slotId=ManagementStore.scheduleSlot(item);
        item.audienceMode=item.audienceMode||'community';
        if(!['community','individual'].includes(item.audienceMode))throw Error('배정 방식을 확인해 주세요.');
        item.location=String(item.location||'').trim();if(!item.location||item.location.length>120)throw Error('장소를 1~120자로 입력해 주세요.');
      }
      if(type==='members'){
        if(Object.hasOwn(fields,'caseManagerId')&&fields.caseManagerId&&!this.list('staff').some(s=>s.id===fields.caseManagerId))throw Error('사례관리 직원을 확인해 주세요.');
        item.history=clone(old?.history||[{from:today,communityId:item.communityId}]);
        if(old&&old.communityId!==item.communityId)item.history.push({from:today,communityId:item.communityId});
      }
      this.audit(old?'수정':'등록',type,item.id,old,item);
      if(old)this.data[type][this.data[type].indexOf(old)]=item;else this.data[type].push(item);
      if(type==='members'&&Object.hasOwn(fields,'caseManagerId'))this.assignCaseManager(item.id,fields.caseManagerId,today);
      return item;
    }
    remove(type,id){
      const item=this.find(type,id);if(!item||item.active===false)throw Error('이미 삭제된 항목입니다.');
      const linked=type==='communities'?this.list('members').some(p=>p.communityId===id)||this.list('areas').some(a=>a.communityId===id):type==='areas'?this.list('programs').some(p=>p.areaId===id):type==='programs'?this.list('schedules').some(s=>s.programId===id):type==='staff'?this.list('programs').some(p=>(p.facilitatorIds||[]).includes(id))||this.list('schedules').some(s=>(s.facilitatorIds||[]).includes(id))||this.data.caseAssignments.some(a=>a.staffId===id&&a.active!==false&&!a.to&&this.find('members',a.memberId)?.active!==false):false;
      if(linked&&type!=='programs')throw Error('연결된 현재 항목이 있습니다. 먼저 소속을 변경하거나 하위 항목을 삭제해 주세요.');
      const before=clone(item);item.active=false;if(type==='programs')item.catalogDisposition='deleted';item.deletedAt=new Date().toISOString();this.audit('삭제',type,id,before,item);
    }
    captureDays(records){
      for(const [key,status] of Object.entries(records)){
        if(!status)continue;const d=key.slice(0,10),id=key.slice(11),member=this.find('members',id);if(!member)continue;
        if(!this.data.days[key]){const communityId=this.memberGroupAt(member,d);this.data.days[key]={memberId:id,name:member.name,date:d,communityId,community:this.communityName(communityId)}}
      }
    }
    static validateReportAssignments(item){
      if(item.reportAssignmentMode!==undefined&&!['weekday','participant'].includes(item.reportAssignmentMode))throw Error('실적 배정 방식을 확인해 주세요.');
      if(item.reportAssignmentMode==='participant'&&item.audienceMode&&item.audienceMode!=='individual')throw Error('참여자별 실적 담당은 참여자 개별 배정으로 설정해 주세요.');
      const map=item.reportStaffByWeekday;
      if(map!==undefined){
        if(!map||Array.isArray(map)||typeof map!=='object')throw Error('요일별 실적 담당을 확인해 주세요.');
        for(const day of Object.keys(map))if(!/^[0-6]$/.test(day)||typeof map[day]!=='string'||!(item.facilitatorIds||[]).includes(map[day]))throw Error('요일별 담당자는 선택한 프로그램 직원 중 지정해 주세요.');
      }
      if(item.reportStaffId!==undefined&&item.reportStaffId!==''&&!(item.facilitatorIds||[]).includes(item.reportStaffId))throw Error('당일 실적 담당자를 확인해 주세요.');
    }
    static validateCalendarNote(item){
      const day=item.date||item.id;
      if(typeof day!=='string'||!/^20\d{2}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(Date.parse(day+'T12:00:00Z'))||new Date(day+'T12:00:00Z').toISOString().slice(0,10)!==day)throw Error('일정 날짜를 확인해 주세요.');
      if(typeof item.id!=='string'||!/^[-a-zA-Z0-9]{1,100}$/.test(item.id))throw Error('일정 항목을 확인해 주세요.');
      if(typeof item.text!=='string'||item.text.length>1000)throw Error('일정은 1,000자까지 입력해 주세요.');
      if(item.staffName!==undefined&&(typeof item.staffName!=='string'||!item.staffName.trim()||item.staffName.length>80))throw Error('일정 담당자 이름을 입력해 주세요.');
      if(item.time!==undefined&&item.time!==''&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(item.time))throw Error('일정 시간을 확인해 주세요.');
      if(item.active!==undefined&&typeof item.active!=='boolean')throw Error('일정 상태를 확인해 주세요.');
    }
    static validateBanner(item){if(!['kiosk','dashboard'].includes(item.id))throw Error('배너 종류를 확인해 주세요.');for(const [key,max] of [['eyebrow',120],['line1',80],['line2',80],['description',300],['buttonLabel',40],['imageAlt',100]])if(typeof item[key]!=='string'||item[key].length>max)throw Error('배너 문구 길이를 확인해 주세요.');if(!item.line1.trim())throw Error('첫 번째 제목을 입력해 주세요.');if(!['cover','contain'].includes(item.imageFit))throw Error('사진 표시 방식을 확인해 주세요.');if(item.fontSizes!==undefined){if(!item.fontSizes||Array.isArray(item.fontSizes)||typeof item.fontSizes!=='object')throw Error('글자 크기를 확인해 주세요.');for(const [key,min,max] of [['eyebrow',10,28],['title',24,72],['description',12,36],['button',12,28]])if(!Number.isInteger(item.fontSizes[key])||item.fontSizes[key]<min||item.fontSizes[key]>max)throw Error('글자 크기 범위를 확인해 주세요.')}if(item.autoRotate!==undefined&&typeof item.autoRotate!=='boolean')throw Error('배너 자동 순환 설정을 확인해 주세요.');if(item.photos!==undefined){if(item.id!=='kiosk'||!Array.isArray(item.photos)||item.photos.length<1||item.photos.length>9)throw Error('배너 사진은 최대 9장까지 등록해 주세요.');for(const photo of item.photos){if(!photo)continue;if(photo.imageFit!==undefined&&!['cover','contain'].includes(photo.imageFit))throw Error('배너 사진 맞춤을 확인해 주세요.');if(photo.imageAlt!==undefined&&(typeof photo.imageAlt!=='string'||photo.imageAlt.length>100))throw Error('배너 사진 설명을 확인해 주세요.');ManagementStore.validateBanner({...item,photos:undefined,photo})}}if(item.photo){const p=item.photo;if(typeof p.id!=='string'||!/^[-a-zA-Z0-9]{1,100}$/.test(p.id)||!Number.isFinite(p.zoom)||p.zoom<1||p.zoom>3||![p.x,p.y].every(v=>Number.isFinite(v)&&v>=0&&v<=100)||!Number.isFinite(p.bytes)||p.bytes>131072||typeof p.url!=='string'||!/^\/api\/team\/photos\/[-a-zA-Z0-9]+\/[a-f0-9]+$/.test(p.url)&&p.url!=='')throw Error('배너 사진 정보를 확인해 주세요.')}}
    saveBanner(item){ManagementStore.validateBanner(item);const old=this.data.banners.find(b=>b.id===item.id);if(old)this.data.banners[this.data.banners.indexOf(old)]=clone(item);else this.data.banners.push(clone(item));this.audit('배너 수정','banners',item.id,old,item)}
    static closureContains(item,d){return item.date<=d&&d<=(item.endDate||item.date)}
    static validateClosure(item){for(const d of [item.date,item.endDate||item.date]){if(typeof d!=='string'||!/^20\d{2}-\d{2}-\d{2}$/.test(d)||!Number.isFinite(Date.parse(d+'T12:00:00Z'))||new Date(d+'T12:00:00Z').toISOString().slice(0,10)!==d)throw Error('올바른 휴무 날짜를 입력해 주세요.')}if((item.endDate||item.date)<item.date)throw Error('종료일은 시작일 이후로 선택해 주세요.');if(typeof item.name!=='string'||!item.name.trim()||item.name.length>80)throw Error('휴무 이름은 1~80자로 입력해 주세요.');if(typeof item.active!=='boolean')throw Error('휴무 상태를 확인해 주세요.')}
    holidayName(d){return [this.holidays?.[d],...(this.data.closures||[]).filter(c=>c.active!==false&&ManagementStore.closureContains(c,d)).map(c=>c.name)].filter(Boolean).join(' · ')}
    programListState(program,today){
      if(program.active===false&&(program.catalogDisposition==='deleted'||(!program.catalogDisposition&&program.deletedAt)))return 'deleted';
      return this.programArchived(program.id,today)?'archived':'current';
    }
    programMatchesScope(program,today,scope){
      const state=this.programListState(program,today);
      return scope==='all'?state!=='deleted':state===scope;
    }
    programArchived(id,today){
      const program=this.find('programs',id);if(!program||program.active===false)return true;
      const schedules=this.data.schedules.filter(s=>s.programId===id&&s.active!==false&&(!s.validFrom||!s.validTo||s.validFrom<=s.validTo));
      return schedules.length>0&&schedules.every(s=>Boolean(s.date||s.validTo)&&(s.date||s.validTo)<today);
    }
    programEnabled(id,d){const p=this.find('programs',id);return !!p&&p.active!==false&&([...p.enabledHistory||[]].filter(h=>h.from<=d).sort((a,b)=>a.from.localeCompare(b.from)).at(-1)?.enabled??true)}
    setProgramEnabled(id,enabled,from){const p=this.find('programs',id);if(!p||p.active===false)throw Error('사용 중인 프로그램을 선택해 주세요.');if(typeof enabled!=='boolean'||!/^\d{4}-\d{2}-\d{2}$/.test(from))throw Error('운영 상태를 확인해 주세요.');const before=clone(p);p.enabledHistory=[...(p.enabledHistory||[]).filter(h=>h.from!==from),{from,enabled}];this.audit(enabled?'프로그램 활성화':'프로그램 비활성화','programs',id,before,p)}
    afternoonClosed(d){
      return Number(d.slice(8,10))<=7&&new Date(d+'T12:00:00Z').getUTCDay()===3;
    }
    schedulesOn(d){
      if(this.holidayName(d))return [];
      const weekday=new Date(d+'T12:00:00Z').getUTCDay();
      const afternoonClosed=this.afternoonClosed(d);
      const resolved=this.list('schedules').filter(s=>(s.date?s.date===d:s.weekdays.includes(weekday))&&(!s.validFrom||s.validFrom<=d)&&(!s.validTo||s.validTo>=d)).map(base=>{
        const override=this.data.scheduleOverrides.find(o=>o.active!==false&&o.scheduleId===base.id&&o.date===d);
        if(override?.kind==='cancel')return null;
        const item={...base,...(override||{}),id:base.id,baseScheduleId:base.id,overrideId:override?.id||'',isException:!!override,changeReason:override?.reason||''};
        if(afternoonClosed&&item.start>='13:00')return null;
        if(afternoonClosed&&item.end>'13:00')item.end='13:00';
        const program=this.find('programs',item.programId);if(!program||!this.programEnabled(program.id,d)||!this.programEnabled(base.programId,d))return null;
        const area=this.find('areas',program.areaId);if(!area)return null;
        // A one-day replacement keeps the original audience and owning community.
        const baseProgram=this.find('programs',base.programId),baseArea=this.find('areas',baseProgram?.areaId);
        const facilitatorIds=item.facilitatorIds||program.facilitatorIds||[];
        const reportStaffId=item.reportStaffId||item.reportStaffByWeekday?.[String(weekday)]||(facilitatorIds.length===1?facilitatorIds[0]:'');
        const communityId=Object.hasOwn(base,'communityId')?base.communityId:(baseArea?.communityId||'');
        return {...item,program:{...program,name:override?.displayName||program.name,staff:this.staffNames(facilitatorIds)||program.staff},facilitatorIds,reportStaffId,area,communityId,community:this.communityName(communityId)};
      }).filter(Boolean).sort((a,b)=>a.start.localeCompare(b.start));
      const dated=resolved.filter(s=>this.find('schedules',s.id)?.date===d&&s.audienceMode!=='individual');
      return resolved.filter(s=>this.find('schedules',s.id)?.date===d||!dated.some(one=>one.communityId===s.communityId&&one.start<s.end&&s.start<one.end));
    }
    reportOwnerFor(schedule,memberId,d){
      if(schedule.reportAssignmentMode!=='participant')return schedule.reportStaffId||'';
      if(schedule.isException&&schedule.reportStaffId)return schedule.reportStaffId;
      const enrollment=this.data.enrollments.filter(e=>e.active!==false&&e.scheduleId===schedule.id&&e.memberId===memberId&&e.from<=d&&(!e.to||e.to>=d)).sort((a,b)=>a.from.localeCompare(b.from)).slice(-1)[0];
      const owner=enrollment&&enrollment.reportStaffId;
      return owner&&(schedule.facilitatorIds||[]).includes(owner)?owner:'';
    }
    entryMatchesSchedule(entry,schedule){
      return (schedule.reportAssignmentMode!=='participant'||entry.reportAssignmentMode==='participant'&&(entry.reportStaff?.[0]?.id||'')===this.reportOwnerFor(schedule,entry.memberId,entry.date))&&entry.scheduleId===schedule.id&&entry.programId===schedule.program.id&&
        entry.areaId===schedule.area.id&&entry.area===schedule.area.name&&
        entry.program===schedule.program.name&&entry.staff===schedule.program.staff&&
        entry.start===schedule.start&&entry.end===schedule.end;
    }
    setParticipation(memberId,scheduleId,d,checked,{entryId='',allowUnassigned=false,matchCurrent=false}={}){
      const member=this.find('members',memberId),schedule=this.schedulesOn(d).find(s=>s.id===scheduleId);
      let entry=this.data.entries.find(e=>e.memberId===memberId&&e.scheduleId===scheduleId&&e.date===d&&
        (entryId?e.id===entryId:!matchCurrent||schedule&&this.entryMatchesSchedule(e,schedule)));
      if(!member||(!schedule&&!entry))throw Error('참여자나 해당 날짜의 일정이 없습니다.');
      if(!entry&&(!member.active||!allowUnassigned&&!this.eligibleMembers(schedule,d).some(m=>m.id===memberId)))throw Error('해당 날짜 소속과 프로그램 커뮤니티가 다릅니다.');
      const before=clone(entry||null);
      if(!entry){const communityId=this.data.days[d+':'+memberId]?.communityId||this.memberGroupAt(member,d);entry={id:uid(),memberId,scheduleId,date:d,name:member.name,communityId,community:this.communityName(communityId),areaId:schedule.area.id,area:schedule.area.name,programId:schedule.program.id,program:schedule.program.name,staff:schedule.program.staff,facilitatorIds:clone(schedule.facilitatorIds||[]),caseManagerId:this.caseManagerAt(memberId,d),start:schedule.start,end:schedule.end,version:0,createdAt:new Date().toISOString()};
        if(this.data.days[d+':'+memberId]?.reportMode==='program'||schedule.reportAssignmentMode==='participant'){
          const owner=this.reportOwnerFor(schedule,memberId,d);
          entry.reportAssignmentMode=schedule.reportAssignmentMode||'weekday';
          entry.reportStaff=owner?[{id:owner,name:this.find('staff',owner)?.name||''}]:[];
        }
        this.data.entries.push(entry)}
      entry.checked=!!checked;entry.version++;entry.sync='pending';entry.updatedAt=new Date().toISOString();entry.error='';this.audit(checked?'참여 체크':'참여 취소','entries',entry.id,before,entry);return entry;
    }
    editEntry(id,fields){const e=this.find('entries',id);if(!e)throw Error('실적이 없습니다.');const before=clone(e);for(const k of ['name','area','program','staff']){const v=String(fields[k]??e[k]).trim();if(!v||v.length>100)throw Error('실적 항목을 1~100자로 입력해 주세요.');e[k]=v}e.version++;e.updatedAt=new Date().toISOString();e.sync='pending';e.error='';this.audit('실적 정정','entries',id,before,e);return e}
    deleteEntry(id){const e=this.find('entries',id);if(!e)throw Error('실적이 없습니다.');const before=clone(e);e.checked=false;e.version++;e.sync='pending';e.updatedAt=new Date().toISOString();this.audit('실적 삭제','entries',id,before,e);return e}
    setProgramAttendance(records,{memberId,date,scheduleId,entryId,expectedVersion,checked},actor=''){
      if(records[date+':'+memberId]!=='출석')throw Error('먼저 그날의 일일 출석을 확인해 주세요.');
      const schedule=this.schedulesOn(date).find(s=>s.id===scheduleId);
      const existing=this.data.entries.find(e=>e.date===date&&e.memberId===memberId&&e.scheduleId===scheduleId&&
        (entryId?e.id===entryId:schedule&&this.entryMatchesSchedule(e,schedule)));
      if(entryId&&!existing||Number(existing?.version||0)!==expectedVersion)throw Object.assign(Error('다른 직원이 참여 실적을 먼저 수정했습니다. 최신 기록을 확인해 주세요.'),{conflict:true});
      if(!existing&&(!schedule||!checked))throw Error('정정할 프로그램을 확인해 주세요.');
      const entry=this.setParticipation(memberId,scheduleId,date,checked,{entryId,allowUnassigned:checked,matchCurrent:true});
      if(this.data.days[date+':'+memberId]?.reportMode==='program')entry.reportMode='program';
      entry.participationOverride=checked?'include':'exclude';
      entry.correctedBy=actor;
      return entry;
    }
    static inParticipationPeriod(schedule,period){
      if(period==='am')return (schedule.start||'')<'13:00';
      if(period==='pm')return (schedule.end||schedule.start||'')>'13:00';
      return true;
    }
    static programAttendanceKey(scheduleId,programId){return JSON.stringify([scheduleId,programId])}
    checkInProgram(records,member,d,schedule){
      const key=d+':'+member.id,previous=records[key]||'';
      const programKey=ManagementStore.programAttendanceKey(schedule.id,schedule.program.id);
      records[key]='출석';
      this.captureDays({[key]:'출석'});
      const day=this.data.days[key];
      if(previous!=='출석'&&!day.programScheduleKeys)day.programScheduleKeys=[];
      if(day.programScheduleKeys&&!day.programScheduleKeys.includes(programKey))day.programScheduleKeys.push(programKey);
      const slot=ManagementStore.scheduleSlot(schedule),part=slot==='morning'?'am':slot==='afternoon'?'pm':'both';
      const current=previous==='출석'?(day.participation||'both'):'';
      if(!day.participationLocked)day.participation=current&&current!==part?'both':part;
      if(!day.reportMode)day.reportMode=this.data.entries.some(e=>e.date===d&&e.memberId===member.id)?'area':'program';
      if(schedule.reportAssignmentMode==='participant')for(const old of this.data.entries.filter(e=>e.memberId===member.id&&e.scheduleId===schedule.id&&e.date===d&&e.checked&&!this.entryMatchesSchedule(e,schedule)))this.deleteEntry(old.id);
      const entry=this.setParticipation(member.id,schedule.id,d,true,{matchCurrent:true});
      if(day.reportMode==='program')entry.reportMode='program';
      entry.source='kiosk_program';
      entry.attendanceLinked=true;
      if(previous!=='출석')this.audit('출결 변경','days',key,previous,'출석');
      return {memberId:member.id,date:d,status:'출석',participation:day.participation||'both',scheduleKey:programKey};
    }
    applyAttendance(records,memberId,d,nextStatus,recalculate=false,participation,locked){
      if(!['출석','결석',''].includes(nextStatus))throw Error('출석·결석·미입력 중 선택해 주세요.');
      const member=this.find('members',memberId);if(!member)throw Error('참여자를 찾을 수 없습니다.');
      this.captureDays(records);const key=d+':'+memberId,previous=records[key]||'';records[key]=nextStatus;this.captureDays(records);
      const day=this.data.days[key];
      const previousPeriod=day?.participation;
      if(day&&participation&&nextStatus==='출석'){
        day.participation=participation;
        day.participationLocked=!!locked;
        // A day with pre-existing output stays on its original aggregation format.
        if(!day.reportMode)day.reportMode=this.data.entries.some(e=>e.memberId===memberId&&e.date===d)?'area':'program';
      }else if(day&&nextStatus!=='출석'){
        delete day.participation;
        delete day.participationLocked;
        if(day.programScheduleKeys)day.programScheduleKeys=[];
      }
      let generated=0,cancelled=0;
      if(nextStatus==='출석'){
        if(member.active===false&&previous!=='출석')throw Error('삭제한 참여자는 복구 후 출석을 입력해 주세요.');
        if(previous==='출석'&&!recalculate)return {memberId,date:d,status:nextStatus,generated,cancelled};
        const period=day?.participation||'both';
        const schedules=this.personalSchedules(memberId,d).filter(s=>ManagementStore.inParticipationPeriod(s,period)&&
          (!day?.programScheduleKeys||day.programScheduleKeys.includes(ManagementStore.programAttendanceKey(s.id,s.program.id))));
        const entries=this.data.entries.filter(e=>e.memberId===memberId&&e.date===d);
        for(const entry of entries){
          if(!ManagementStore.inParticipationPeriod(entry,period)){
            if(entry.checked){this.deleteEntry(entry.id);cancelled++}
          }else if(entry.participationOverride==='include'){
            if(!entry.checked)this.setParticipation(memberId,entry.scheduleId,d,true,{entryId:entry.id});
          }else if(entry.checked&&!schedules.some(s=>this.entryMatchesSchedule(entry,s))){
            this.deleteEntry(entry.id);cancelled++;
          }
        }
        for(const schedule of schedules){
          if(entries.some(e=>e.scheduleId===schedule.id&&e.programId===schedule.program.id&&e.participationOverride==='exclude'))continue;
          if(entries.some(e=>this.entryMatchesSchedule(e,schedule)&&e.checked))continue;
          const entry=this.setParticipation(memberId,schedule.id,d,true,{matchCurrent:true});
          if(day?.reportMode==='program')entry.reportMode='program';
          entry.source=entry.source||'arrival_auto';
          entry.basis='scheduled_on_arrival';
          entry.attendanceLinked=true;
          generated++;
        }
      }else for(const e of this.data.entries.filter(e=>e.memberId===memberId&&e.date===d&&e.checked)){this.deleteEntry(e.id);e.cancelReason=nextStatus==='결석'?'출결 결석 변경':'출결 미입력 변경';cancelled++}
      if(previous!==nextStatus)this.audit('출결 변경','days',key,previous,nextStatus);
      else if(participation&&previousPeriod!==participation)this.audit('참여 시간 변경','days',key,previousPeriod||'both',participation);
      return {memberId,date:d,status:nextStatus,generated,cancelled};
    }
    expectedOn(memberId,d){const member=this.find('members',memberId);return !!member&&this.personalSchedules(memberId,d).length>0}
    registerMark(records,memberId,d,today,expectedOn=(id,day)=>this.expectedOn(id,day)){const weekday=new Date(d+'T12:00:00Z').getUTCDay();if(weekday===0||weekday===6||this.holidayName(d))return '휴';const value=records[d+':'+memberId];if(['출석','지각','조퇴'].includes(value))return '/';if(value==='결석')return 'O';if(d<=today&&expectedOn(memberId,d))return 'O';return ''}
    exportRow(e){return [e.name,'','','','','',e.date,e.area,e.staff]}
  }
  root.ManagementStore=ManagementStore;if(typeof module!=='undefined'&&module.exports)module.exports=ManagementStore;
})(globalThis);
