import {templates,br,date,dow,holidaysFor,markedHolidaysFor,hoursForDate,rotationVersion,validDate} from './engine.mjs?v=compensatorias-sem-domingo-v1';
import {cellText,exportCSV,importCSV,mergeRecords} from './csv.mjs?v=folga-pendente';
import {makeDocx} from './docx.mjs';
import {makeSchedulePdf,makeGradePdf,makeCoveragePdf} from './pdf.mjs?v=pdf-folga-feriado-v1';
const $=id=>document.getElementById(id);
const config=$('config');
const key='crateus-escala-unica-v1';
const legacyKey='crateus-escalas-v1';
const current=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Fortaleza'}).format(new Date());
const weekdays=['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];
const blank=()=>({start:current,end:date(current,13),people:[],overrides:{},selectedHolidaysOnly:true,noOff:[],allSundays:false});
const load=storageKey=>{try{return JSON.parse(localStorage.getItem(storageKey));}catch{return null;}};
const stored=load(key);
const legacy=stored?null:load(legacyKey);
const previous=legacy?.tabs?.find(schedule=>schedule.id===legacy.active)??legacy?.tabs?.[0];
const schedule=stored??{
  settings:previous?.settings??blank(),
  history:previous?.history??{},
  historyPeople:previous?.historyPeople??[],
  result:previous?.result??null
};
const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const settings=()=>schedule.settings;
const migratingHolidays=!settings().selectedHolidaysOnly;
if(migratingHolidays){
  const s=settings();
  s.overrides={...holidaysFor(s.start,s.end),...s.overrides};
  s.selectedHolidaysOnly=true;
}
let worker;
function save(){
  try {localStorage.setItem(key,JSON.stringify(schedule));return true;}
  catch {message('O navegador não conseguiu salvar os dados. Exporte o CSV para preservar a escala.','error');return false;}
}
function message(text,kind='ok'){
  $('status').textContent=text;$('status').className=text?'alert '+kind:'';
}
function renderHolidays(){
  const s=settings();
  const data=markedHolidaysFor(s.start,s.end,s.overrides,true);
  const suggestions=Object.entries(holidaysFor(s.start,s.end)).filter(([day])=>!data[day]);
  $('holidays').innerHTML=Object.keys(data).length?`<ul class="marked-dates" aria-label="Feriados marcados">${Object.entries(data).map(([day,h])=>`<li>
    <label class="check"><input type="checkbox" data-holiday="${day}" ${h.open?'checked':''}>Expediente em ${br(day)}</label>
    <span class="date-caption">${weekdays[dow(day)]} · ${esc(h.name)}</span>
    <button type="button" class="secondary compact" data-remove-holiday="${day}" aria-label="Remover feriado de ${br(day)}">Remover</button>
    </li>`).join('')}</ul>`:'<p class="hint">Nenhum feriado marcado no período.</p>';
  const groups=[
    ['Nacionais',day=>!['03-25','07-06'].includes(day.slice(5))],
    ['Estaduais · Ceará',day=>day.endsWith('-03-25')],
    ['Municipais · Crateús',day=>day.endsWith('-07-06')]
  ];
  const first=Number(s.start.slice(0,4));
  const last=Number(s.end.slice(0,4));
  const years=[2026,2027,2028].filter(year=>first<=year&&year<=last);
  $('holiday-calendar').innerHTML=groups.map(([title,matches])=>{
    const items=suggestions.filter(([day])=>matches(day));
    return `<section class="holiday-suggestion-group"><h3>${title}</h3>${items.length?items.map(([day,h])=>`<div class="holiday-suggestion">
      <strong>${weekdays[dow(day)]} · ${br(day)} · ${esc(h.name)}</strong>
      <button type="button" class="secondary compact" data-add-holiday="${day}" aria-label="Adicionar ${esc(h.name)} de ${br(day)}">Adicionar</button>
      </div>`).join(''):'<p>Nenhuma nova sugestão no período.</p>'}</section>`;
  }).join('')+`<div class="calendar-links">${years.map(year=>`<a class="link calendar-link" target="_blank" rel="noopener" href="https://feriadosapi.com/calendario/${year}/CE/2304103">Calendário ${year} na Feriados API</a>`).join('')}</div>`;
}
$('holidays').onchange=event=>{
  const day=event.target.dataset.holiday;
  if(!day)return;
  const s=settings(),name=s.overrides[day].name;
  s.overrides[day]={name,open:event.target.checked};
  changed();
};
$('holidays').onclick=event=>{
  const day=event.target.dataset.removeHoliday;
  if(day){settings().overrides[day]=null;changed();renderHolidays();}
};
$('holiday-calendar').onclick=event=>{
  const day=event.target.dataset.addHoliday;
  const holiday=day&&holidaysFor(day,day)[day];
  if(holiday){settings().overrides[day]={...holiday,open:$('holiday-open').checked};changed();renderHolidays();}
};
$('holiday-add').onclick=()=>{
  const day=$('holiday-date').value,s=settings();
  if(!validDate(day)||day<s.start||day>s.end){message('Selecione uma data dentro do período.','error');return;}
  const existing=holidaysFor(s.start,s.end,s.overrides)[day];
  const standard=holidaysFor(day,day)[day];
  s.overrides[day]={name:existing?.name||standard?.name||'Feriado adicional',open:$('holiday-open').checked};
  changed();renderHolidays();
};
const field=(label,name,value,type='text')=>`<label>${label}<input data-field="${name}" type="${type}" value="${esc(value)}"></label>`;
const offDates=(p,field='off')=>[...new Set((p[field]||'').split(/[\s,;]+/).filter(validDate))].sort();
function refreshHoursPicker(row){
  const day=row.querySelector('[data-hours-date]').value;
  const select=row.querySelector('[data-hours-select]');
  const s=settings();
  const holiday=markedHolidaysFor(day,day,s.overrides,s.selectedHolidaysOnly)[day];
  const options=validDate(day)?hoursForDate(day,holiday):[];
  const selected=s.people[row.dataset.person].hoursByDate?.[day];
  select.innerHTML='<option value="">Selecione um horário</option>'+options.map(hours=>
    `<option value="${esc(hours)}" ${hours===selected?'selected':''}>${esc(hours)}</option>`).join('');
  select.disabled=!options.length;
  row.querySelector('[data-add-hours]').disabled=!options.length;
  row.querySelector('[data-hours-hint]').textContent=holiday?.open===false?'Feriado sem expediente.':'Os horários disponíveis dependem da cobertura do dia.';
}
function restDateEditor(dates,pending){
  const title=pending?'Folgas pendentes':'Folgas agendadas';
  const label=pending?'folga pendente':'folga agendada';
  const key=pending?'pending':'off';
  return `<section class="person-date-box" aria-label="${title}"><h4>${title} (${dates.length})</h4>
    <label>Data da ${label}<input type="date" data-${key}-date></label>
    <button type="button" class="secondary compact" data-add-${key}>Marcar ${pending?label:'folga'}</button>
    ${dates.length?`<ul class="marked-dates">${dates.map(day=>`<li>${br(day)} <button type="button" class="secondary compact" data-remove-${key}="${day}" aria-label="Remover ${label} de ${br(day)}">Remover</button></li>`).join('')}</ul>`:''}
  </section>`;
}
function personCard(p,i,open){
  const dates=offDates(p);
  const name=esc(p.name||'Novo entregador');
  return `<article class="team-row" data-person="${i}">
    <div class="person-header">
      <button type="button" class="secondary compact person-handle" draggable="true" aria-label="Mover ${name}" aria-describedby="team-order-help">↕</button>
      <div class="person-heading"><strong class="person-name">${name}</strong><small>${p.temp?'Terceirizado':'Titular'}</small></div>
      <button type="button" class="secondary compact person-gear" data-settings aria-expanded="${open}" aria-controls="person-settings-${i}" aria-label="Configurar funcionário: ${name}" title="Configurar funcionário">⚙</button>
    </div>
    <div class="team-fields" id="person-settings-${i}" ${open?'':'hidden'}>
      <fieldset><legend>Cadastro</legend>
        ${field('Nome','name',p.name)}
        <label>Função<select data-field="temp"><option value="no">Entregador</option><option value="yes" ${p.temp?'selected':''}>Entregador terceirizado</option></select></label>
        <button type="button" data-remove class="secondary compact remove-person">Remover funcionário</button>
      </fieldset>
      <fieldset><legend>Rodízio de domingos</legend>
        ${p.temp?'<p class="hint">Até três domingos seguidos na cobertura de folgas.</p>':'<label class="check"><input type="checkbox" data-field="twoSundays" '+(p.twoSundays?'checked':'')+'>Até 2 domingos seguidos, se necessário no rodízio</label>'}
      </fieldset>
      ${restDateEditor(dates,false)}
      ${restDateEditor(offDates(p,'pendingOff'),true)}
      <section class="person-date-box" aria-label="Horário por data"><h4>Horário por data</h4>
        <label>Data do horário específico<input type="date" data-hours-date></label>
        <label>Horário nessa data<select data-hours-select disabled><option value="">Selecione uma data primeiro</option></select></label>
        <p class="hint" data-hours-hint>Os horários disponíveis dependem da cobertura do dia.</p>
        <button type="button" class="secondary compact" data-add-hours disabled>Salvar horário</button>
        ${Object.keys(p.hoursByDate??{}).length?`<ul class="marked-dates">${Object.entries(p.hoursByDate).sort().map(([day,hours])=>`<li>
          ${br(day)} · ${esc(hours)} <button type="button" class="secondary compact" data-remove-hours="${day}" aria-label="Remover horário de ${br(day)}">Remover</button>
        </li>`).join('')}</ul>`:''}
      </section>
      <section class="person-date-box" aria-label="Atestados"><h4>Atestados</h4>
        ${field('Data do atestado','aStart',p.aStart,'date')}${field('Fim do atestado','aEnd',p.aEnd,'date')}
      </section>
      <fieldset><legend>Férias</legend><div class="pair">
        ${field('Início','vStart',p.vStart,'date')}${field('Fim','vEnd',p.vEnd,'date')}
      </div></fieldset>
    </div>
  </article>`;
}
function renderPeople(open=[]){
  const people=settings().people;
  $('team-count').textContent=`${people.length} na equipe · ${people.filter(p=>p.temp).length} terceirizado(s)`;
  $('team-order-help').hidden=people.length<2;
  $('add-person').disabled=people.length>=12;
  const indexed=people.map((person,index)=>({person,index}));
  $('people').innerHTML=people.length?[false,true].map(temp=>{
    const group=indexed.filter(({person})=>Boolean(person.temp)===temp);
    return group.length?`<section class="team-group"><h3>${temp?'Entregadores terceirizados':'Entregadores'}</h3>${group.map(({person,index})=>personCard(person,index,open.includes(index))).join('')}</section>`:'';
  }).join(''):'<div class="empty">Adicione entregadores ou importe uma escala anterior.</div>';
}
const openPeople=()=>[...$('people').querySelectorAll('[data-settings][aria-expanded=true]')].map(button=>Number(button.closest('[data-person]').dataset.person));
const rowAt=i=>$('people').querySelector(`[data-person="${i}"]`);
$('add-person').onclick=()=>{
  const people=settings().people;
  if(people.length>=12)return;
  const open=openPeople();
  people.push({name:'',temp:false});changed();renderPeople([...open,people.length-1]);
  rowAt(people.length-1).querySelector('[data-field=name]').focus();
};
$('people').onchange=event=>{
  if(event.target.matches('[data-hours-date]')){refreshHoursPicker(event.target.closest('[data-person]'));return;}
  const fieldName=event.target.dataset.field;
  if(!fieldName)return;
  const row=event.target.closest('[data-person]'),p=settings().people[row.dataset.person];
  p[fieldName]=fieldName==='temp'?event.target.value==='yes':event.target.type==='checkbox'?event.target.checked:event.target.value;
  changed();
  if(fieldName==='name'){
    const name=p.name||'Novo entregador';
    row.querySelector('.person-name').textContent=name;
    row.querySelector('[data-settings]').setAttribute('aria-label','Configurar funcionário: '+name);
    row.querySelector('.person-handle').setAttribute('aria-label','Mover '+name);
  }
  if(fieldName==='temp'){
    const open=openPeople();
    renderPeople(open);
    rowAt(row.dataset.person).querySelector('[data-field=temp]').focus();
  }
};
$('people').onclick=event=>{
  const row=event.target.closest('[data-person]');
  if(!row)return;
  const p=settings().people[row.dataset.person];
  const gear=event.target.closest('[data-settings]');
  if(gear){
    const open=gear.getAttribute('aria-expanded')==='true';
    gear.setAttribute('aria-expanded',String(!open));
    $(gear.getAttribute('aria-controls')).hidden=open;
  }
  if(event.target.hasAttribute('data-remove')){
    settings().people.splice(Number(row.dataset.person),1);changed();renderPeople();
  }
  const removeHours=event.target.dataset.removeHours;
  if(removeHours||event.target.hasAttribute('data-add-hours')){
    const day=removeHours||row.querySelector('[data-hours-date]').value;
    const select=row.querySelector('[data-hours-select]');
    if(!removeHours&&(!validDate(day)||!select.value)){
      select.setCustomValidity('Escolha o horário para esta data.');
      select.reportValidity();
      select.setCustomValidity('');
      return;
    }
    p.hoursByDate??={};
    if(removeHours)delete p.hoursByDate[day];
    else p.hoursByDate[day]=select.value;
    changed();renderPeople(openPeople());
    rowAt(row.dataset.person).querySelector('[data-hours-date]').focus();
    return;
  }
  const pending=event.target.hasAttribute('data-add-pending')||event.target.hasAttribute('data-remove-pending');
  const key=pending?'pending':'off';
  const field=pending?'pendingOff':'off';
  const remove=event.target.getAttribute('data-remove-'+key);
  const add=event.target.hasAttribute('data-add-'+key);
  if(!add&&!remove)return;
  const picker=row.querySelector('[data-'+key+'-date]');
  if(add&&!validDate(picker.value)){
    picker.setCustomValidity('Informe a data da folga.');
    picker.reportValidity();
    picker.setCustomValidity('');
    return;
  }
  const dates=offDates(p,field).filter(day=>day!==remove);
  if(add)dates.push(picker.value);
  p[field]=[...new Set(dates)].sort().join(', ');
  changed();renderPeople(openPeople());
  rowAt(row.dataset.person).querySelector('[data-'+key+'-date]').focus();
};
function movePerson(from,to){
  const people=settings().people;
  if(from===to||!people[from]||!people[to]||Boolean(people[from].temp)!==Boolean(people[to].temp))return;
  const open=openPeople().map(i=>people[i]);
  people.splice(to,0,people.splice(from,1)[0]);
  changed();renderPeople(open.map(p=>people.indexOf(p)));
  rowAt(to).querySelector('.person-handle').focus();
}
$('people').onkeydown=event=>{
  if(!event.target.matches('.person-handle')||!event.altKey||!['ArrowUp','ArrowDown'].includes(event.key))return;
  event.preventDefault();
  const row=event.target.closest('[data-person]');
  const sibling=event.key==='ArrowUp'?row.previousElementSibling:row.nextElementSibling;
  if(sibling?.matches('[data-person]'))movePerson(Number(row.dataset.person),Number(sibling.dataset.person));
};
let draggedPerson=null;
$('people').ondragstart=event=>{
  if(!event.target.matches('.person-handle'))return;
  draggedPerson=event.target.closest('[data-person]');
  event.dataTransfer.setData('text/plain',draggedPerson.dataset.person);
  event.dataTransfer.effectAllowed='move';
};
$('people').ondragover=event=>{
  const row=event.target.closest('[data-person]');
  if(row&&draggedPerson&&row.parentElement===draggedPerson.parentElement)event.preventDefault();
};
$('people').ondrop=event=>{
  const row=event.target.closest('[data-person]');
  if(row&&draggedPerson&&row.parentElement===draggedPerson.parentElement){
    event.preventDefault();
    movePerson(Number(draggedPerson.dataset.person),Number(row.dataset.person));
  }
  draggedPerson=null;
};
$('people').ondragend=()=>{draggedPerson=null;};
function changed(){
  if(save()&&schedule.result)message('Há alterações na configuração. Clique em Gerar escala para aplicá-las.');
}
config.onchange=event=>{
  const {name,value}=event.target;
  const s=settings();
  if(['start','end'].includes(name)){s[name]=value;changed();renderHolidays();}
  if(name==='sundays'){s.allSundays=value==='all';changed();}
  if(name==='no-off'){s.noOff=[...config.querySelectorAll('[name=no-off]:checked')].map(x=>Number(x.value));changed();}
};
function renderImport(){
  const t=schedule,d=Object.keys(t.history).sort();
  $('continue').hidden=!d.length&&!t.result;
  $('import-status').textContent=d.length?`Histórico disponível de ${br(d[0])} a ${br(d.at(-1))}.`:'Importe para revisar o período ou continuar do dia seguinte.';
}
$('import').onchange=async event=>{
  const file=event.target.files?.[0];if(!file)return;
  try{
    const {records,people,legacy}=importCSV(await file.text());
    const d=Object.keys(records).sort();
    if(!d.length)throw Error('O CSV não contém dias trabalhados ou de folga.');
    schedule.history={...schedule.history,...records};schedule.historyPeople=[...new Map([...schedule.historyPeople,...people].map(p=>[p.name.trim().toLowerCase(),p])).values()];
    Object.assign(schedule.settings,{people,start:d[0],end:d.at(-1)});
    if(!legacy)for(const [day,record] of Object.entries(records))if(record.holiday)schedule.settings.overrides[day]=record.holiday;
    save();render();message(legacy?'CSV anterior importado. Os horários de Resende serão recalculados nas datas que você gerar.':'CSV importado. Revise o período ou preencha o próximo.');
  }catch(error){message(error.message,'error');}
  finally{event.target.value='';}
};
$('continue').onclick=()=>{
  const end=schedule.result?.end??Object.keys(schedule.history).sort().at(-1);
  if(!end)return;
  settings().start=date(end,1);settings().end=date(end,14);save();render();message('Próximo período preenchido. Clique em Gerar escala.');
};
function backToTop(){
  $('page-title').focus({preventScroll:true});
  window.scrollTo({top:0,behavior:'instant'});
}
$('back-to-top').onclick=backToTop;
const signature=s=>JSON.stringify(s);
config.onsubmit=event=>{
  event.preventDefault();
  const t=schedule,snapshot=structuredClone(t.settings),input=signature(snapshot);
  if(t.result?.rotationVersion===rotationVersion&&t.result.input===input&&t.result.historyInput===signature(t.history)){message('A escala salva já corresponde a esta configuração.');return;}
  worker=new Worker('./worker.mjs?v=compensatorias-sem-domingo-v1',{type:'module'});
  $('busy').showModal();
  const complete=data=>{
    stop();
    if(data.error){message(data.error,'error');return;}
    const r={...data.result,input};
    if(t.result){t.history=mergeRecords(t.history,t.result);t.historyPeople=[...new Map([...t.historyPeople,...t.result.people].map(p=>[p.name.trim().toLowerCase(),p])).values()];}
    r.historyInput=signature(t.history);t.result=r;
    const saved=save();renderResult();renderImport();
    if(saved)message('Escala gerada e salva neste navegador.');
    backToTop();
  };
  worker.onmessage=e=>complete(e.data);
  worker.onerror=()=>complete({error:'Não foi possível executar o gerador. Recarregue a página e tente novamente.'});
  worker.postMessage({config:snapshot,history:{...t.history,...t.result?.records}});
};
function stop(){worker?.terminate();worker=null;if($('busy').open)$('busy').close();}
$('cancel').onclick=()=>{stop();message('Geração cancelada.');};
$('busy').oncancel=event=>{event.preventDefault();$('cancel').click();};
const shortDate=iso=>br(iso).replace(/\/(\d\d)(\d\d)$/,'/$2');
const dayClass=(day,record)=>record.holiday?'holiday':dow(day)===6?'sat':dow(day)===0?'sun':'';
$('result').addEventListener('wheel',event=>{
  const grid=event.target.closest('.scroller');
  if(!grid||!event.cancelable||event.ctrlKey||event.shiftKey||!event.deltaY||Math.abs(event.deltaX)>=Math.abs(event.deltaY))return;

  const limit=grid.scrollWidth-grid.clientWidth;
  const atEdge=event.deltaY<0?grid.scrollLeft<=0:grid.scrollLeft>=limit-1;
  if(limit<=1||atEdge)return;

  // Wheel events can report pixels, lines, or pages depending on the device.
  const scale=event.deltaMode===1?16:event.deltaMode===2?grid.clientWidth:1;
  grid.scrollLeft=Math.max(0,Math.min(limit,grid.scrollLeft+event.deltaY*scale));
  event.preventDefault();
},{passive:false});
function renderResult(){
  const r=schedule.result;
  for(const id of ['csv','pdf','docx'])$(id).disabled=!r;
  if(!r){$('result-title').textContent='Escala gerada';$('result-summary').textContent='';$('result').innerHTML='<div class="empty">Configure o período e a equipe para gerar a primeira escala.</div>';return;}
  const entries=Object.entries(r.records);
  $('result-title').textContent='Escala de '+shortDate(r.start)+' a '+shortDate(r.end);
  const errors=r.alerts.filter(a=>a.error), overdue=r.debts.filter(d=>d.expired);
  const list=items=>'<ul>'+items.map(x=>'<li>'+esc(br(x.day)+' · '+x.text)+'</li>').join('')+'</ul>';
  const renderRow=p=>{
    const cells=entries.map(([day,rec])=>[day,rec,rec.cells[p.name.trim().toLocaleLowerCase('pt-BR')]]);
    const rest=w=>cells.filter(([d,,c])=>dow(d)===w&&['F','FA','FP','FC','FH'].includes(c.code)).length;
    return `<tr><th scope="row">${esc(p.name)}<small>${p.temp?'Terceirizado':'Titular'}</small></th>`+cells.map(([day,rec,c])=>`<td class="${dayClass(day,rec)} ${c.code==='T'?'working':c.code==='FC'?'compensatory':['F','FA','FP'].includes(c.code)?'rest':'unavailable'}">${c.code==='T'?'<strong class="work-mark">T</strong><span>'+esc(c.hours.split(' / ')[0])+'</span><span>'+esc(c.hours.split(' / ')[1])+'</span><small>'+esc(c.moto)+'</small>':esc(cellText(c,true))}</td>`).join('')+`<td>${rest(6)}</td><td>${rest(0)}</td></tr>`;
  };
  const peopleRows=[false,true].map(temp=>{
    const group=r.people.filter(p=>Boolean(p.temp)===temp);
    if(!group.length)return '';
    return `<tr class="group"><th scope="row">${temp?'Terceirizados':'Entregadores'}</th>${entries.map(([day,rec])=>`<td class="${dayClass(day,rec)}"></td>`).join('')}<td colspan="2"></td></tr>`+group.map(renderRow).join('');
  }).join('');
  $('result-summary').innerHTML=`<span>${r.people.length} na equipe</span><span>${entries.length} dias</span><span>T = Trabalho</span><span>F = Folga</span><span>FA = Folga agendada</span><span>FP = Folga pendente</span><span>FC = Folga compensatória</span><span>${errors.length} alertas de cobertura ou conflito</span><span>${r.debts.length} compensações em aberto</span>`;
  $('result').innerHTML=`
    ${errors.length?'<details class="alert error" open><summary>Revisar cobertura ou conflitos</summary>'+list(errors)+'</details>':''}
    ${overdue.length?'<div class="alert error">Há compensações sem data até o prazo de 30 dias.</div>':''}
    ${r.debts.length?'<details class="alert" open><summary>Folgas compensatórias em aberto</summary><ul>'+r.debts.map(d=>`<li>${esc(d.name)} · feriado de ${br(d.day)} · prazo ${br(d.due)}${d.expired?' · prazo sem compensação':' · levada para a próxima escala'}</li>`).join('')+'</ul></details>':''}
    <div class="scroller" tabindex="0" role="region" aria-label="Tabela da escala"><table><thead><tr><th scope="col">Colaborador</th>${entries.map(([d,rec])=>`<th scope="col" class="${dayClass(d,rec)}">${shortDate(d)} ${weekdays[dow(d)]}${rec.holiday?'<small>'+esc(rec.holiday.name)+'</small>':''}</th>`).join('')}<th>Sáb. de folga</th><th>Dom. de folga</th></tr></thead><tbody>${peopleRows}</tbody><tfoot><tr><th scope="row">Cobertura diária</th>${entries.map(([d,rec])=>`<td class="${rec.count<rec.target?'error':dayClass(d,rec)}">${rec.target?rec.count+' / '+rec.target:'Fechado'}</td>`).join('')}<td colspan="2"></td></tr></tfoot></table></div>
    `;
}
function download(data,name,type){
  const url=URL.createObjectURL(new Blob([data],{type}));
  const a=document.createElement('a');a.href=url;a.download=name;a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
const exportBaseName='entregadores_crateus';
const fileName=ext=>`${exportBaseName}-${schedule.result.start}_a_${schedule.result.end}.${ext}`;
$('csv').onclick=()=>{const t=schedule;download(exportCSV(t.history,t.result,t.historyPeople),fileName('csv'),'text/csv;charset=utf-8');};
function individual(){
  const r=schedule.result;
  return r.people.map(p=>({name:p.name, lines:Object.entries(r.records).map(([day, rec])=>{
    const cell=rec.cells[p.name.trim().toLocaleLowerCase('pt-BR')];
    return [br(day)+' · '+weekdays[dow(day)],cellText(cell)+(cell.code==='T'&&rec.holiday?' (Plantão de feriado)':'')];
  })}));
}
const pdfFormats={grade:makeGradePdf,cobertura:makeCoveragePdf,individual:makeSchedulePdf};
const pdfChoices=[...$('preview').querySelectorAll('[data-export-pdf]')];
let pdfUrl;
function closePdf(){
  $('pdf-preview-frame').removeAttribute('src');
  $('open-pdf').removeAttribute('href');
  $('download-pdf').removeAttribute('href');
  const expired=pdfUrl;
  pdfUrl=undefined;
  if(expired)setTimeout(()=>URL.revokeObjectURL(expired),1500);
}
$('pdf').onclick=()=>{
  if(!schedule.result||$('preview').open)return;
  $('pdf-preview-frame').hidden=$('pdf-actions').hidden=true;
  $('pdf-preview-status').textContent='Escolha o formato do PDF.';
  for(const choice of pdfChoices)choice.setAttribute('aria-pressed','false');
  $('preview').showModal();
};
for(const choice of pdfChoices)choice.onclick=()=>{
  const format=choice.dataset.exportPdf;
  const result=schedule.result;
  if(!result)return;
  let file;
  try{
    file=pdfFormats[format](result);
  }catch{
    $('pdf-preview-status').textContent='Não foi possível gerar este PDF. Tente novamente.';
    return;
  }
  closePdf();
  pdfUrl=URL.createObjectURL(file);
  $('pdf-preview-frame').src=pdfUrl;
  $('open-pdf').href=pdfUrl;
  $('download-pdf').href=pdfUrl;
  const {start,end}=result;
  $('download-pdf').download=`${exportBaseName}_${format}-${start}${start===end?'':'_a_'+end}.pdf`;
  $('pdf-preview-frame').hidden=$('pdf-actions').hidden=false;
  for(const button of pdfChoices)button.setAttribute('aria-pressed',String(button===choice));
  $('pdf-preview-status').textContent='Prévia · '+choice.textContent;
};
$('close-preview').onclick=()=>$('preview').close();
$('preview').addEventListener('close',closePdf);
$('docx').onclick=()=>download(makeDocx(individual()),fileName('docx'),'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
const headings={holiday:'Feriado · 4',4:'Dia sem feriado · 4',5:'Dia sem feriado · 5',6:'Fim de semana sem feriado · 6'};
$('templates').innerHTML='<div class="template-grid">'+['holiday',4,5,6].map(k=>`<div><h3>${headings[k]}</h3><ul>${templates[k].map(s=>`<li>${esc(s.hours)}<br>${esc(s.moto)}</li>`).join('')}</ul></div>`).join('')+'</div>';
function render(){
  const s=settings();
  for(const name of ['start','end'])config.elements[name].value=s[name];
  config.elements.sundays.value=s.allSundays?'all':'rotate';
  $('no-off').innerHTML=['Segunda-feira','Terça-feira','Quarta-feira','Quinta-feira','Sexta-feira','Sábado'].map((d,i)=>`<label><input type="checkbox" name="no-off" value="${i+1}" ${s.noOff.includes(i+1)?'checked':''}>${d}</label>`).join('');
  message('');renderHolidays();renderPeople();renderImport();renderResult();
}
render();
if((!stored&&previous)||migratingHolidays)save();
