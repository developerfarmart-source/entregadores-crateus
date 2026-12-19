export const motos = ['CG VERMELHA – SBG4A74','CG PRETA – PON5B20','CG PRETA – PNG7942','POP – SBH1J40'];
const opening = [
  ['07:00 12:30 14:30 17:00',0],
  ['08:00 12:30 14:30 18:00',1]
];
const four = [
  ...opening,
  ['12:30 15:00 17:00 22:30',2],
  ['12:30 16:00 18:00 22:30',3]
];
export const templates = Object.fromEntries(Object.entries({
  holiday:four, 4:four,
  5:[
    ...opening,
    ['12:30 14:30 16:30 22:30',1,2],
    ['12:30 16:00 18:00 22:30',2,1],
    ['12:30 16:30 18:30 22:30',3]
  ],
  6:[
    ...opening,
    ['12:30 16:30 18:30 22:30',3,1],
    ['12:30 14:30 16:30 22:30',0,2],
    ['12:30 14:30 16:30 22:30',1,3],
    ['11:00 15:30 17:30 21:00',2,0]
  ]
}).map(([key, rows])=>[key, rows.map(([hours,firstMoto,secondMoto=firstMoto],index)=>{
  const [s1,e1,s2,e2]=hours.split(' ');
  const bikes=[motos[firstMoto],motos[secondMoto]];
  return {slot:index,hours:`${s1} às ${e1} / ${s2} às ${e2}`,moto:[...new Set(bikes)].join(' / '), bikes, intervals:[[s1,e1],[s2,e2]]};
})]));
export const date = (iso,n=0)=>new Date(Date.parse(iso+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
export const dow = iso=>new Date(iso+'T00:00:00Z').getUTCDay();
export const br = iso=>iso.split('-').reverse().join('/');
export const validDate = value=>/^\d{4}-\d\d-\d\d$/.test(value)&&Number.isFinite(Date.parse(value))&&date(value)===value;
export function calendar(year) {
  if(year<2026||year>2028) return {};
  return Object.fromEntries(Object.entries({
    '01-01':'Ano Novo','03-25':'Data Magna do Ceará',
    [{2026:'04-03',2027:'03-26',2028:'04-14'}[year]]:'Paixão de Cristo',
    '04-21':'Tiradentes','05-01':'Dia do Trabalho','07-06':'Emancipação de Crateús','09-07':'Independência do Brasil',
    '10-12':'Nossa Senhora Aparecida','11-02':'Finados','11-15':'Proclamação da República','11-20':'Consciência Negra','12-25':'Natal'
  }).map(([day,name])=>[year+'-'+day,{name,open:true}]));
}
export const days = (start,end)=>{const list=[]; for(let day=start;day<=end;day=date(day,1))list.push(day);return list;};
export const holidaysFor = (start,end,overrides={})=>{
  if(!validDate(start)||!validDate(end)||start>end) return {};
  const all={};
  for(let y=+start.slice(0,4);y<=+end.slice(0,4);y++) Object.assign(all,calendar(y));
  return Object.fromEntries(Object.entries({...all,...overrides}).filter(([day,h])=>h&&day>=start&&day<=end).sort());
};
export function markedHolidaysFor(start,end,overrides={},selectedOnly=false){
  if(!selectedOnly)return holidaysFor(start,end,overrides);
  return Object.fromEntries(Object.entries(overrides).filter(([day,holiday])=>holiday&&day>=start&&day<=end).sort());
}
const weekend=day=>[0,6].includes(dow(day));
const oneWeekendRest=(day,holiday,holidayWeeks)=>!holiday&&weekend(day)&&!holidayWeeks.has(weekNumber(day));
const maximumStaff=(day,holiday)=>holiday?.open===false?0:holiday?4:weekend(day)?6:5;
export function hoursForDate(day,holiday){
  const targets=weekend(day)?[4,5,6]:[4,5];
  const source=holiday?templates.holiday:targets.flatMap(n=>templates[n]);
  return holiday?.open===false?[]:[...new Set(source.map(slot=>slot.hours))].sort();
}
const templateFor=(holiday,target)=>!target?[]:templates[holiday?'holiday':target];
function fitsHours(slots,requested){
  const remaining=slots.map(slot=>slot.hours);
  for(const hours of requested){
    const index=remaining.indexOf(hours);
    if(index<0)return false;
    remaining.splice(index,1);
  }
  return true;
}
export function fleetIssues(slots) {
  const issues=[];
  for(let i=0;i<slots.length;i++) for(let j=i+1;j<slots.length;j++){
    for(const [block,[start,end]] of slots[i].intervals.entries()){
      const bike=slots[i].bikes?.[block]??slots[i].moto;
      for(const [otherBlock,[otherStart,otherEnd]] of slots[j].intervals.entries()){
        if(bike!==(slots[j].bikes?.[otherBlock]??slots[j].moto))continue;
      if(start<otherEnd&&otherStart<end)issues.push({conflict:true,text:`${bike}: sobreposição ${start>otherStart?start:otherStart}–${end<otherEnd?end:otherEnd}.`});
      else if(end===otherStart||otherEnd===start)issues.push({conflict:false,text:`${bike}: troca imediata às ${end===otherStart?end:otherEnd}, sem margem.`});
    }
    }
  }
  return issues;
}
export function coverageGaps(slots, base) {
  const intervals=slots.flatMap(s=>s.intervals).sort((x,y)=>x[0].localeCompare(y[0]));
  const full=base.flatMap(s=>s.intervals).sort((x,y)=>x[0].localeCompare(y[0]));
  if(!full.length)return [];
  const gaps=[];let cursor=full[0][0];
  for(const [start,end] of intervals){if(start>cursor)gaps.push(cursor+'–'+start); if(end>cursor)cursor=end;}
  const close=full.map(x=>x[1]).sort().at(-1);
  if(cursor<close)gaps.push(cursor+'–'+close);
  return gaps;
}
const weekly=(code,day)=>code==='F'||code==='FA'||(code==='FH'&&dow(day)===0);
const priority = (state,day)=>{const earliest=date(day,-30);return state.debts.find(h=>h<day&&h>=earliest);};
export const rotationVersion=16;
const initial=()=>({work:0,rest:0,holidayRest:false,sundays:0,holidays:0,regular:0,mask:0,priorMask:0,debts:[],weekKnown:0,exempt:0});
function advance(s,code,day,h,source,strict=true) {
  const weekday=dow(day), regular=weekly(code,day);
  const next={...s,debts:[...s.debts]};
  if(weekday===0){if(s.weekKnown===7)next.priorMask=s.mask;next.regular=0;next.mask=0;next.weekKnown=0;next.exempt=0;}
  next.weekKnown++;
  next.work=code==='T'?s.work+1:0;
  const resting=['F','FA','FP','FC','FH'].includes(code);
  next.rest=resting?s.rest+1:0;
  next.holidayRest=resting&&(code==='FH'||(s.rest>0&&s.holidayRest));
  if(weekday===0)next.sundays=code==='T'?s.sundays+1:0;
  if(h)next.holidays=code==='T'?s.holidays+1:0;
  if(regular){next.regular++;next.mask|=1<<weekday;}
  if(code==='V'||code==='A')next.exempt++;
  if(code==='T'&&h)next.debts.push(day);
  if(code==='FC'&&source)next.debts=next.debts.filter(x=>x!==source);
  if(strict&&(next.work>5||next.rest>(next.holidayRest?3:2)||next.regular>2||next.holidays>2||
    (next.weekKnown===weekday+1&&next.regular+6-weekday+next.exempt<2)))return null;
  return next;
}
function forced(p,day){
  for(const [from,to,code] of [[p.vStart,p.vEnd,'V'],[p.aStart,p.aEnd,'A']])if(from&&from<=day&&day<=(to||from))return code;
  if((p.pendingOff||'').split(/[\s,;]+/).includes(day))return 'FP';
  if((p.off||'').split(/[\s,;]+/).includes(day))return 'FA';
}
// A fixed Sunday anchor keeps the rotation continuous across generated periods and CSV imports.
const weekNumber=day=>Math.floor((Date.parse(day+'T00:00:00Z')-Date.UTC(1970,0,4))/604800000);
function rememberHours(rotation,day,hours){
  if(!hours)return;
  const month=day.slice(0,7), week=weekNumber(day);
  for(const period of [month,week]){
    const counts=rotation.get(period)??new Map();
    counts.set(hours,(counts.get(hours)??0)+1);
    rotation.set(period,counts);
  }
}
const closingTime=slots=>slots.map(slot=>slot.hours?.split(' ').at(-1)??'').sort().at(-1);
const closes=(shift,finish)=>Boolean(shift?.hours?.endsWith(finish));

function availableSlots(base,count,requested){
  const available=[...base];
  if(count>=base.length)return available;
  // Keep the slots that extend coverage to closing before filling secondary slots.
  const best=[];
  for(const slot of base){
    const current=best.at(-1);
    if(!current||slot.intervals[1][1]>current.intervals[1][1])best.push(slot);
  }
  available.sort((a,b)=>Number(best.includes(b))-Number(best.includes(a))||a.slot-b.slot);
  const reserved=requested.map(hours=>available.splice(available.findIndex(slot=>slot.hours===hours),1)[0]);
  return [...reserved,...available].slice(0,count);
}

function planWeeklyRoles(week,workdays,roleHistory){
  const roles=new Map(roleHistory.map((history,i)=>[history.get(week),i]).filter(([role])=>role!==undefined));
  const previous=roleHistory.map(history=>history.get(week-1));
  const availability=roleHistory.map((_,i)=>workdays.filter(day=>day.working.includes(i)).length);
  function pick(role,candidates){
    if(roles.has(role))return;
    const assigned=new Set(roles.values());
    const eligible=availability.map((_,i)=>i).filter(i=>availability[i]&&!assigned.has(i)&&
      (role<2||!(previous[i]>=2&&roleHistory[i].get(week-2)>=2))&&
      (role<2||workdays.some(day=>day.closingEligible.includes(i))));
    const person=candidates.find(i=>eligible.includes(i))??eligible.sort((a,b)=>
      Number((previous[a]>=2)===(role>=2))-Number((previous[b]>=2)===(role>=2))||
      availability[b]-availability[a]||
      roleHistory[a].size-roleHistory[b].size||
      (a-week%availability.length+availability.length)%availability.length-
      (b-week%availability.length+availability.length)%availability.length)[0];
    if(person!==undefined)roles.set(role,person);
  }
  const fixedWeek=week%2===0;
  pick(0,[previous.indexOf(fixedWeek?3:4),previous.indexOf(3)]);
  pick(1,[previous.indexOf(2)]);
  if(workdays.some(day=>day.count===3)){
    const lastCover=previous.indexOf(4);
    if(fixedWeek)pick(4,[lastCover]);
    pick(2,[previous.indexOf(0)]);
    pick(3,[previous.indexOf(1)]);
    pick(4,[]);
  }else if(workdays.some(day=>day.count>0)){
    pick(2,[previous.indexOf(0)]);
    pick(3,[previous.indexOf(1)]);
  }
  for(const [role,person] of roles)roleHistory[person].set(week,role);
  return new Map([...roles].map(([role,person])=>[person,role]));
}

function assignSlots(working,rotation,prior,base,day,available,finish,weeklyRoles,fixedHours) {
  if(!working.length)return {};
  const hours=[...new Set(base.map(slot=>slot.hours))];
  const week=weekNumber(day),month=day.slice(0,7);
  const openersWorking=working.filter(i=>weeklyRoles.get(i)<2).length;
  const coverOpening=week%2!==0&&openersWorking<2&&working.some(i=>weeklyRoles.get(i)===4);
  const costs=working.map(i=>{
    const desired=((week+i)%hours.length+hours.length)%hours.length;
    const used=rotation[i].get(month),previous=rotation[i].get(week-1),current=rotation[i].get(week);
    const least=Math.min(...available.map(slot=>used?.get(slot.hours)??0));
    const role=weeklyRoles.get(i);
    return available.map(slot=>{
      if(fixedHours[i]&&fixedHours[i]!==slot.hours)return Infinity;
      const closing=closes(slot,finish);
      const sameRole=role===slot.slot&&(role<2?!closing:closing);
      const flexCover=role===4&&week%2!==0;
      const roleCost=flexCover&&coverOpening?(closing?20:0):sameRole||role===undefined?0:(role>=2)===closing?(role===4&&!flexCover?14:5):flexCover?8:32;
      const backupCost=closing&&!(role>=2)?(coverOpening&&role===undefined?8:16):0;
      const rank=hours.indexOf(slot.hours);
      const diff=Math.abs(rank-desired);
      const distance=Math.min(diff,hours.length-diff);
      const visits=used?.get(slot.hours)??0;
      const repeated=visits>least&&least===0?8:0;
      const lastWeek=previous?.has(slot.hours)?3:0;
      const sameWeek=current?.has(slot.hours)?0.8:0;
      const priorMatch=prior[i]?.hours===slot.hours&&prior[i]?.moto===slot.moto?0.5:0;
      return roleCost+backupCost+1.5*distance+repeated+Math.min(visits,10)*0.6+lastWeek+(flexCover?sameWeek:-sameWeek)-priorMatch;
    });
  });
  // Find the lowest-cost complete pairing so early picks cannot
  // take the only good rotation option away from a colleague.
  const fullMask=(1<<working.length)-1;
  const bestCosts=new Float64Array(fullMask+1).fill(Infinity);
  const choices=new Uint8Array(fullMask+1);
  bestCosts[fullMask]=0;
  for(let mask=fullMask-1;mask>=0;mask--){
    const personIndex=mask.toString(2).replace(/0/g,'').length;
    for(let j=0;j<available.length;j++){
      const bit=1<<j;
      if(mask&bit)continue;
      const cost=costs[personIndex][j]+bestCosts[mask|bit];
      if(cost<bestCosts[mask]){bestCosts[mask]=cost;choices[mask]=j;}
    }
  }
  let mask=0;
  return Object.fromEntries(working.map(i=>{
    const j=choices[mask];
    mask|=1<<j;
    return [i,available[j]];
  }));
}

export function generate(config,history={}) {
  const {start,end,people,overrides,noOff=[],allSundays=false}=config;
  if(!validDate(start)||!validDate(end)||start>end||end>date(start,365))throw Error('Escolha um período válido de até 366 dias.');
  if(!people.length||people.length>12)throw Error('Cadastre de 1 a 12 entregadores por escala.');
  const [minWeekdayOff,maxWeekdayOff]=people.length===6?[1,2]:[2,3];
  const keys=people.map(p=>p.name.trim().toLocaleLowerCase('pt-BR'));
  if(keys.includes('')||new Set(keys).size!==keys.length)throw Error('Informe nomes distintos para os entregadores.');
  for(const p of people)for(const [from,to] of [[p.vStart,p.vEnd],[p.aStart,p.aEnd]])if(to&&(!from||to<from))throw Error(`${p.name}: revise as datas de ausência.`);
  const hDays=markedHolidaysFor(start,end,overrides,config.selectedHolidaysOnly);
  // A holiday affects both weekend days of the same Sunday–Saturday week,
  // including when only part of that week is in the requested period.
  const holidayWeeks=new Set(Object.keys(markedHolidaysFor(date(start,-dow(start)),date(end,6-dow(end)),overrides,config.selectedHolidaysOnly)).map(weekNumber));
  const relaxedWeekend=day=>weekend(day)&&holidayWeeks.has(weekNumber(day));
  const weekendOffLimit=Math.max(1,people.length-4);
  for(const person of people) for(const day of (person.pendingOff||'').split(/[\s,;]+/).filter(Boolean)){
    if(!validDate(day))throw Error(`${person.name}: data inválida na folga pendente.`);
    if(day<start||day>end)continue;
    if(forced(person,day)!=='FP'||hDays[day]?.open===false||(person.off||'').split(/[\s,;]+/).includes(day)){
      throw Error(`${br(day)}: a folga pendente de ${person.name} coincide com outra ausência ou com dia sem expediente.`);
    }
  }
  const requests=new Map();
  for(const [i,p] of people.entries())for(const [day,hours] of Object.entries(p.hoursByDate??{})){
    if(!validDate(day))throw Error(`${p.name}: data inválida em Horário por data.`);
    if(day<start||day>end)continue;
    if(!hoursForDate(day,hDays[day]).includes(hours)||forced(p,day)){
      throw Error(`${br(day)}: o horário de ${p.name} é incompatível com o dia ou com uma ausência cadastrada.`);
    }
    if(!requests.has(day))requests.set(day,[]);
    requests.get(day)[i]=hours;
  }
  const pastDays=Object.keys(history).filter(d=>d<start).sort();
  if(pastDays.length&&pastDays.at(-1)!==date(start,-1))throw Error('O histórico termina antes da véspera do início. Gere também os dias intermediários para manter a continuidade.');
  const seed=people.map((p,i)=>{
    let state=initial(), last;
    for(const day of pastDays){
      const item=history[day].cells[keys[i]];
      if(!item)continue;
      if(last&&day!==date(last,1))state={...initial(),debts:state.debts};
      last=day;
      const h=history[day].holiday;
      if(p.temp){
        if(dow(day)===0)state.sundays=item.code==='T'?state.sundays+1:0;
      }else state=advance(state,item.code,day,h,item.source,false);
    }
    if(last!==date(start,-1))state={...initial(),debts:state.debts};
    return state;
  });
  const optionsFor=(p,i,s,day,h,absence)=>{
    const weekday=dow(day);
    const raw=absence?[absence]:h?.open===false?[p.temp?'N':'FH']:p.temp?['N',...(weekday===0&&s.sundays>=3?[]:['T'])]:[
      ...(weekday===0&&allSundays?[]:['T']),
      ...(h?['FH']:noOff.includes(weekday)?[]:['F',...(weekday!==0&&priority(s,day)?['FC']:[])])
    ];
    return raw.filter(code=>(!requests.get(day)?.[i]||code==='T')&&(p.temp||advance(s,code,day,h,code==='FC'?priority(s,day):undefined)));
  };
  let beam=[{states:seed,score:0,shortage:0,missed:0,weekdayExcess:0,consecutiveOff:0,compWait:0,parent:null}];
  for(const day of days(start,end)){
    const weekday=dow(day),h=hDays[day],closed=h?.open===false,cap=maximumStaff(day,h);
    const weekendRule=oneWeekendRest(day,h,holidayWeeks);
    const holidayWeekend=!h&&relaxedWeekend(day);
    const minDailyOff=weekendRule||holidayWeekend?1:minWeekdayOff;
    const old=keys.map(key=>history[day]?.cells[key]);
    const debtDeadline=date(day,-30);
    const fixed=people.map(p=>forced(p,day));
    const maxDailyOff=weekendRule?1:holidayWeekend?weekendOffLimit:maxWeekdayOff+fixed.filter(code=>code==='FP').length;
    const fixedHours=requests.get(day)??[];
    const requested=fixedHours.filter(Boolean);
    const compatibleTargets=new Set([4,5,6].filter(target=>target<=cap&&fitsHours(templateFor(h,target),requested)));
    const weekRemainder=Array.from({length:6-weekday},(_,i)=>date(day,i+1));
    const completeWeek=date(day,6-weekday)<=end;
    const pendingWeek=people.some(person=>[day,...weekRemainder].some(d=>forced(person,d)==='FP'));
    const future=people.map(p=>weekRemainder.reduce((counts,d)=>{
      const absence=forced(p,d);
      counts.regular+=Number(!hDays[d]&&(!noOff.includes(dow(d))||absence==='FA')&&(!absence||absence==='FA'));
      counts.exempt+=Number(absence==='A'||absence==='V');
      return counts;
    },{regular:0,exempt:0}));
    const futureCapacity=weekRemainder.reduce((capacity,d)=>{
      const dayOfWeek=dow(d),holiday=hDays[d];
      const fixed=people.map(p=>forced(p,d));
      const forcedOff=people.filter((p,i)=>!p.temp&&fixed[i]==='FA').length;
      if(holiday||noOff.includes(dayOfWeek)){
        capacity.regular+=forcedOff;
        capacity.preferred+=forcedOff;
        return capacity;
      }
      const available=people.filter((_,i)=>!fixed[i]).length;
      const eligible=people.filter((p,i)=>!p.temp&&!fixed[i]).length;
      const weekendLimit=oneWeekendRest(d,holiday,holidayWeeks)||relaxedWeekend(d);
      const limit=oneWeekendRest(d,holiday,holidayWeeks)?1:relaxedWeekend(d)?weekendOffLimit:maxWeekdayOff;
      const pending=fixed.filter(code=>code==='FP').length;
      const additional=Math.max(0,Math.min(eligible,available-4+(weekendLimit?0:pending),limit-forcedOff-(weekendLimit?pending:0)));
      const regular=forcedOff+additional;
      capacity.regular+=regular;
      capacity.preferred+=dayOfWeek===6?regular:Math.max(forcedOff,Math.min(2,regular));
      return capacity;
    },{regular:0,preferred:0});
    const tomorrow=date(day,1),tomorrowWeekday=dow(tomorrow);
    const crossesWeek=tomorrow>end&&tomorrowWeekday===0;
    const tomorrowH=crossesWeek?markedHolidaysFor(tomorrow,tomorrow,overrides,config.selectedHolidaysOnly)[tomorrow]:hDays[tomorrow];
    const tomorrowFixed=people.map(p=>forced(p,tomorrow));
    const tomorrowCache=people.map(()=>new Map());
    const tomorrowCap=maximumStaff(tomorrow,tomorrowH);
    const saturday=date(day,6-weekday);
    const saturdayFixed=people.map(p=>forced(p,saturday));
    const next=[];const seen=new Set();
    for(const node of beam){
      const options=people.map((p,i)=>optionsFor(p,i,node.states[i],day,h,fixed[i]));
      const codes=[];
      function visit(i,workers,regularOff,contractors,scheduledOff){
        if(workers>cap||(!closed&&scheduledOff>maxDailyOff))return;
        if(i<people.length){
          for(const code of options[i]){
            codes[i]=code;
            const countsAsOff=['F','FA','FP','FC','FH'].includes(code);
            visit(i+1,workers+(code==='T'),regularOff+(!people[i].temp&&code!=='T'),
              contractors+(people[i].temp&&code==='T'),scheduledOff+Number(countsAsOff));
          }
          return;
        }
        if(contractors>regularOff||(!closed&&scheduledOff<minDailyOff)||(holidayWeekend&&workers<4))return;
        const target=closed?0:cap===4?4:Math.max(4,workers);
        if(requested.length&&(!compatibleTargets.has(target)||requested.length>workers))return;
        const states=people.map((p,j)=>{
          const s=node.states[j],code=codes[j];
          if(!p.temp)return advance(s,code,day,h,code==='FC'?priority(s,day):undefined);
          return weekday===0?{...s,sundays:code==='T'?s.sundays+1:0}:s;
        });
        let score=node.score+contractors*3+(holidayWeekend?Math.max(0,scheduledOff-1):0);
        const shortage=node.shortage+target-workers;
        const weekdayExcess=node.weekdayExcess+(weekday>0&&weekday<6?Math.max(0,scheduledOff-2):0);
        let missed=node.missed,consecutiveOff=node.consecutiveOff,compWait=node.compWait,tomorrowShortage=0,regularNeeded=0;
        if(completeWeek&&weekday<6&&!hDays[saturday]){
          const locked=states.filter((s,j)=>!people[j].temp&&s.regular===2&&!priority(s,saturday)&&!saturdayFixed[j]).length;
          if(locked>maximumStaff(saturday,hDays[saturday]))return;
        }
        if(tomorrow<=end||crossesWeek){
          let mandatory=0, possible=0;
          for(let j=0;j<people.length;j++){
            const s=states[j], cache=tomorrowCache[j];
            const key=[s.work,s.rest,s.holidayRest,s.sundays,s.holidays,s.regular,s.weekKnown,s.exempt,s.debts.join('.')].join(',');
            if(!cache.has(key)){
              const alternatives=optionsFor(people[j],j,s,tomorrow,tomorrowH,tomorrowFixed[j]);
              cache.set(key,!alternatives.length?0:!alternatives.includes('T')?1:alternatives.length>1?2:3);
            }
            const capacity=cache.get(key);
            if(!capacity&&!crossesWeek)return;
            if(capacity>=2)possible++;
            if(capacity===3)mandatory++;
          }
          if(mandatory>tomorrowCap&&!crossesWeek)return;
          tomorrowShortage=Math.max(0,Math.min(4,tomorrowCap)-possible);
        }
        for(let j=0;j<people.length;j++){
          const code=codes[j],s=states[j];
          if(!people[j].temp&&s.rest>1)consecutiveOff++;
          if(weekday===0&&!people[j].temp&&code==='T'&&s.sundays>(people[j].twoSundays?2:1)){
            score+=40*s.sundays;
          }
          if(old[j]&&old[j].code!==code)score+=18;
          if(weekly(code,day)&&(s.priorMask&(1<<weekday)))score+=3;
          if(code==='F'&&weekday<6)score+=(weekday+2*j)%5*0.09;
          if(code==='FC')score-=12;
          if(!people[j].temp){
            const known=s.weekKnown===weekday+1;
            const {regular:futureRegular,exempt:futureAbsences}=future[j];
            if(known&&completeWeek&&s.regular+s.exempt+futureRegular+futureAbsences<2)return;
            const remaining=Math.max(0,2-s.regular-s.exempt);
            if(known&&completeWeek){
              regularNeeded+=Math.max(0,remaining-futureAbsences);
              if(futureRegular)score+=remaining*remaining*(5/futureRegular);
            }
            for(const holiday of s.debts){
              if(holiday===debtDeadline)missed++;
              // Each eligible day a holiday remains unpaid adds another day of waiting.
              if(holiday>=debtDeadline&&holiday<day)compWait++;
            }
            if(weekday===6&&s.weekKnown<7)score+=Math.max(0,Math.round(s.weekKnown*2/7)-s.regular-s.exempt)*5;
          }
        }
        // Reserve enough remaining days off before the weekend. In a holiday week,
        // postponing them can make it impossible to staff Saturday even with today's coverage met.
        if(pendingWeek&&regularNeeded>futureCapacity.regular)return;
        const expectedShortage=shortage+Math.max(tomorrowShortage,regularNeeded-futureCapacity.regular);
        const expectedWeekdayExcess=weekdayExcess+Math.max(0,regularNeeded-futureCapacity.preferred);
        next.push({states,score,shortage,expectedShortage,missed,weekdayExcess,expectedWeekdayExcess,consecutiveOff,compWait,parent:node,day,codes:[...codes],target,h,old});
      }
      visit(0,0,0,0,0);
    }
    if(!next.length&&requested.length)throw Error(`${br(day)}: não foi possível encaixar os horários específicos dos entregadores com as vagas e regras do dia. Revise os horários cadastrados.`);
    if(!next.length&&weekendRule)throw Error(`Em ${br(day)}, não foi possível distribuir exatamente uma folga. Revise as folgas agendadas, as ausências e as configurações do fim de semana.`);
    if(!next.length)throw Error(`Em ${br(day)}, a busca não encontrou uma combinação que respeite a regra de ${minDailyOff} a ${maxDailyOff} folgas por dia de expediente e as demais restrições. Revise as folgas agendadas, as ausências e as configurações de domingo.`);
    // Give coverage and compensation deadlines priority over the distribution preferences.
    next.sort((x,y)=>x.expectedShortage-y.expectedShortage||x.shortage-y.shortage||
      x.missed-y.missed||x.expectedWeekdayExcess-y.expectedWeekdayExcess||
      x.consecutiveOff-y.consecutiveOff||x.compWait-y.compWait||x.score-y.score);
    beam=[];
    for(const n of next){
      const signature=n.states.map(s=>[s.work,s.rest,s.holidayRest,s.sundays,s.holidays,s.regular,s.mask,s.priorMask,s.exempt,s.debts.join('.')].join(',')).join('|');
      if(seen.has(signature))continue;
      seen.add(signature);beam.push(n);
      if(beam.length===(people.length>9?55:140))break;
    }
  }
  const winner=beam[0], trail=[];
  for(let node=winner;node.parent;node=node.parent)trail.unshift(node);
  const alerts=[], records={}, rotation=people.map(()=>new Map()), roleHistory=people.map(()=>new Map());
  for(const day of pastDays.filter(d=>d>=date(start,-37))){
    const record=history[day];
    for(const [i,key] of keys.entries()){
      const cell=record.cells[key];
      if(cell?.weeklyRole!==undefined)roleHistory[i].set(weekNumber(day),cell.weeklyRole);
      if(cell?.code==='T')rememberHours(rotation[i],day,cell.hours);
    }
  }
  const workdays=trail.map(({day,codes,target,h,old,parent})=>{
    const working=people.map((_,i)=>i).filter(i=>codes[i]==='T');
    const base=templateFor(h,target);
    const fixedHours=requests.get(day)??[];
    const available=availableSlots(base,working.length,fixedHours.filter(Boolean));
    const finish=closingTime(base);
    const count=available.filter(slot=>closes(slot,finish)).length;
    const closingEligible=working.filter(i=>!fixedHours[i]||fixedHours[i].endsWith(finish));
    return {day,codes,target,h,old,parent,working,base,available,finish,count,fixedHours,closingEligible,week:weekNumber(day)};
  });
  let plannedWeek,weeklyRoles;
  for(const [index,workday] of workdays.entries()){
    const {day,codes,target,h,old,parent,working,base,available,finish,week,fixedHours}=workday;
    if(plannedWeek!==week){
      plannedWeek=week;
      weeklyRoles=planWeeklyRoles(week,workdays.slice(index,index+7).filter(item=>item.week===week),roleHistory);
    }
    const assignment=assignSlots(working,rotation,old,base,day,available,finish,weeklyRoles,fixedHours);
    const cells=Object.fromEntries(people.map((p,i)=>{
      const code=codes[i],slot=assignment[i],source=code==='FC'?priority(parent.states[i],day):undefined;
      if(slot){
        rememberHours(rotation[i],day,slot.hours);
      }
      return [keys[i],{code,...slot,source,weeklyRole:weeklyRoles.get(i),fixedHours:Boolean(fixedHours[i])}];
    }));
    records[day]={holiday:h||null,cells,count:working.length,target};
    if(working.length<target)alerts.push({day,error:true,text:`Cobertura: ${working.length} de ${target} entregadores. ${working.length<2?'Abaixo também do mínimo anterior de 2.':''}`});
    const gaps=coverageGaps(Object.values(assignment),base);
    if(gaps.length)alerts.push({day,error:true,text:'Sem entregador em '+gaps.join(', ')+'.'});
    for(const issue of fleetIssues(Object.values(assignment)))alerts.push({day,error:issue.conflict,text:issue.text});
  }
  const debts=winner.states.flatMap((s,i)=>s.debts.map(day=>({name:people[i].name,day,due:date(day,30),expired:date(day,30)<=end})));
  return {records,alerts,debts,people,start,end,rotationVersion};
}
