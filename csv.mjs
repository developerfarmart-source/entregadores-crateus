import {br,dow,validDate} from './engine.mjs';
const keyOf=name=>name.trim().toLocaleLowerCase('pt-BR');
const normalized=text=>text.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
const toISO=text=>{
  const match=text?.match(/(\d\d)\/(\d\d)\/(\d{4}|\d\d)(?!\d)/);
  if(!match)return '';
  const [,d,m,y]=match;
  const iso=[y.length===2?'20'+y:y,m,d].join('-');
  return validDate(iso)?iso:'';
};
export function parseCSV(text) {
  const input=text.replace(/^\uFEFF/,'');
  const sep=input.split(/\r?\n/,1)[0].includes(';')?';':',';
  let quoted=false,value='',row=[];const rows=[];
  const append=()=>{row.push(value);value='';};
  for(let i=0;i<input.length;i++){
    const char=input[i];
    if(char==='"'){
      if(quoted&&input[i+1]==='"'){value+='"';i++;}
      else quoted=!quoted;
    }else if(!quoted&&char===sep)append();
    else if(!quoted&&char==='\n'){append();rows.push(row);row=[];}
    else if(char!=='\r'||quoted)value+=char;
  }
  if(quoted)throw Error('O CSV tem um campo com aspas sem fechamento.');
  if(row.length||value){append();rows.push(row);}
  return rows;
}
function parseHoursByDate(value){
  if(!value)return {};
  try {
    const entries=Object.entries(JSON.parse(value));
    return Object.fromEntries(entries.filter(([day,hours])=>validDate(day)&&typeof hours==='string'));
  }catch{
    throw Error('A coluna Horários por data contém um valor inválido.');
  }
}
export function importCSV(text) {
  const [head,...rows]=parseCSV(text);
  if(!head||normalized(head[0]||'')!=='colaborador'||normalized(head[1]||'')!=='funcao')throw Error('Use um CSV exportado por Planejamento de Escalas ou pelo app de Crateús.');
  const dates=head.map((v,i)=>[i,/^\d\d\//.test(v)?toISO(v):'',v]).filter(([,day])=>day);
  if(!dates.length||new Set(dates.map(x=>x[1])).size!==dates.length)throw Error('O CSV precisa incluir datas válidas e únicas.');
  const legacy=!head.includes('Folgas agendadas');
  const records=Object.fromEntries(dates.map(([,day,label])=>[day,{holiday:/feriado/i.test(label)?{name:label.split(' · ')[2]||'Feriado',open:!label.includes('Sem expediente')}:null,cells:{}}]));
  const column=(row,title)=>row[head.indexOf(title)]||'';
  const people=[];
  for(const row of rows){
    if(!/^entregador(?: terceirizado)?$/i.test(row[1]?.trim()||'')||!row[0].trim())continue;
    const name=row[0].trim(),key=keyOf(name),temp=/terceirizado/i.test(row[1]);
    if(people.some(p=>keyOf(p.name)===key))throw Error('Há entregadores com nomes duplicados no CSV.');
    people.push({name,temp,twoSundays:/^(sim|1|true)$/i.test(column(row,'Até dois domingos')),
      off:column(row,'Folgas agendadas'),pendingOff:column(row,'Folgas pendentes'),vStart:toISO(column(row,'Início das férias')),vEnd:toISO(column(row,'Fim das férias')),
      aStart:toISO(column(row,'Início do atestado')),aEnd:toISO(column(row,'Fim do atestado')),hoursByDate:parseHoursByDate(column(row,'Horários por data'))});
    for(const [i,day] of dates){
      const raw=row[i]?.trim();
      if(!raw)continue;
      const status=raw.replace(/ · Rodízio [1-5]$/,'');
      const code=status.startsWith('T ·')||status==='T'?'T':/^FC\b/.test(status)?'FC':/^FA\b/.test(status)?'FA':/^FP\b/.test(status)?'FP':/^(FH|F\(Feriado\))/.test(status)?'FH':status==='F'?'F':/^férias|^FE$|^V$/i.test(status)?'V':/^atestado|^AT$|^A$/i.test(status)?'A':'N';
      const parts=raw.split(' · ');
      const hours=parts.find(x=>/\d\d:\d\d às/.test(x));
      const moto=parts.find(x=>/ – [A-Z0-9]{7}$/.test(x));
      const slot=parts.find(x=>/^Posição \d+$/.test(x));
      const role=parts.find(x=>/^Rodízio [1-5]$/.test(x));
      records[day].cells[key]={code,hours,moto,slot:slot?Number(slot.split(' ')[1])-1:undefined,weeklyRole:role?Number(role.at(-1))-1:undefined,source:code==='FC'?toISO(status):undefined,raw:legacy?raw:undefined};
    }
  }
  if(!people.length)throw Error('O CSV não contém entregadores.');
  for(const [day,rec] of Object.entries(records))if(!Object.keys(rec.cells).length)delete records[day];
  return {people,records,legacy};
}
export const labels={T:'Trabalho',F:'Folga',FA:'Folga agendada',FP:'Folga pendente',FC:'Folga compensatória',FH:'Folga (Feriado)',V:'Férias',A:'Atestado',N:'Sem expediente'};
export function cellText(cell,short=false) {
  if(!cell)return '';
  if(cell.code==='T')return [cell.hours,cell.moto].filter(Boolean).join(' · ')||'Trabalho';
  return (short&&['F','FA','FP','FC'].includes(cell.code)?cell.code:labels[cell.code])+(cell.source?' · '+br(cell.source):'');
}
export function mergeRecords(history,result){
  const merged={...history,...result.records};
  const latest=Object.keys(merged).sort().at(-1);
  const [y,m]=latest.split('-').map(Number), month=(m%12)+1, year=m===12?y:y-1;
  const cutoff=year+'-'+String(month).padStart(2,'0')+'-01';
  return Object.fromEntries(Object.entries(merged).filter(([day])=>day>=cutoff).sort());
}
export function exportCSV(history, result, oldPeople=[]) {
  const records=mergeRecords(history,result);
  const people=new Map([...oldPeople,...result.people].map(p=>[keyOf(p.name),p]));
  const cols=Object.keys(records);
  const labelsDay=['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];
  const out=[['Colaborador','Função',...cols.map(day=>{
    const h=records[day].holiday;
    return br(day)+' '+labelsDay[dow(day)]+(h?' · Feriado · '+h.name+(h.open?'':' · Sem expediente'):'');
  }),'Até dois domingos','Folgas agendadas','Início das férias','Fim das férias','Início do atestado','Fim do atestado','Horários por data','Folgas pendentes']];
  for(const [key,p] of people){
    out.push([p.name,p.temp?'Entregador Terceirizado':'Entregador',...cols.map(day=>{
      const cell=records[day].cells[key];
      if(!cell)return '';
      if(cell.raw)return cell.raw;
      const value=cell.code==='T'?['T',cell.hours,cell.moto,cell.slot===undefined?'':'Posição '+(cell.slot+1)].filter(Boolean).join(' · '):
        cell.code==='FC'&&cell.source?'FC — feriado '+br(cell.source):cell.code==='N'?'Sem expediente':cell.code;
      return cell.weeklyRole===undefined?value:value+' · Rodízio '+(cell.weeklyRole+1);
    }),p.twoSundays?'Sim':'',p.off||'',...[p.vStart,p.vEnd,p.aStart,p.aEnd].map(d=>d?br(d):''),Object.keys(p.hoursByDate??{}).length?JSON.stringify(p.hoursByDate):'',p.pendingOff||'']);
  }
  return '\uFEFF'+out.map(row=>row.map(value=>'"'+String(value??'').replace(/"/g,'""')+'"').join(';')).join('\r\n');
}
