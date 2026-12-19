import {br,date,dow,templates} from './engine.mjs';
import {cellText} from './csv.mjs?v=folga-pendente';

const regularWidths=[278,278,355,556,556,889,667,222,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,222,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
const boldWidths=[278,333,474,556,556,889,722,278,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,278,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584];
const extraBytes = {'€':128,'‘':145,'’':146,'“':147,'”':148,'–':150,'—':151,'…':133};
const weekdayNames=['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];
const pageWidth=595, pageHeight=842, startX=132, rightX=571, dateX=136, detailsX=232;
const fontSize=9;
const ink='0.10 0.20 0.17';
const latinText=text=>Array.from(String(text).normalize('NFC'),letter=>{
  const code=letter.charCodeAt(0);
  const byte=extraBytes[letter]??(code>=32&&code<=255?code:63);
  return byte.toString(16).padStart(2,'0');
}).join('');
function textWidth(text,bold){
  const widths=bold?boldWidths:regularWidths;
  return Array.from(text).reduce((sum,letter)=>{
    const code=letter.normalize('NFD').charCodeAt(0);
    return sum+(widths[code-32]??(letter==='—'?1000:letter==='–'?556:600));
  },0)*fontSize/1000;
}
export function wrap(text,limit,bold=false){
  const lines=[];
  let line='';
  for(const word of text.trim().split(/\s+/)){
    const next=line?line+' '+word:word;
    if(textWidth(next,bold)<=limit){line=next;continue;}
    if(line)lines.push(line);
    line='';
    for(const letter of word){
      if(line&&textWidth(line+letter,bold)>limit){lines.push(line);line='';}
      line+=letter;
    }
  }
  if(line)lines.push(line);
  return lines;
}
function rowText(cell,holiday){
  if(cell.code==='T')return (cell.hours||'Trabalho')+(holiday?' (Plantão de feriado)':'');
  if(holiday&&['F','FA','FP','FC','FH'].includes(cell.code))return 'Folga (feriado)';
  if(cell.code==='FA')return 'Folga';
  return cellText(cell);
}
function motorcycleBlocks(cell){
  if(cell.code!=='T'||!cell.hours)return [];
  const hours=cell.hours.split(' / ');
  const bikes=cell.bikes??cell.moto?.split(' / ')??[];
  if(hours.length!==2||bikes.length!==2||bikes[0]===bikes[1])return [];
  return hours.map((block,i)=>({block,bike:bikes[i]}));
}
export function makeSchedulePdf(result){
  const dateRows=Object.entries(result.records);
  const streams=[], heights=[];
  const margin=24,lineHeight=11;
  for(const person of result.people){
    const name=person.name.trim(),key=name.toLocaleLowerCase('pt-BR');
    const nameLines=wrap(name,96,true);
    const tableTop=Math.max(44,20+nameLines.length*12);
    const bodyTop=tableTop+17;
    const rows=[];
    for(const [day,record] of dateRows){
      const cell=record.cells[key];
      if(!cell)continue;
      const width=rightX-detailsX-6;
      const blocks=motorcycleBlocks(cell);
      const lines=blocks.length
        ?blocks.flatMap(({block,bike})=>wrap(block+' · '+bike,width))
        :wrap(rowText(cell,record.holiday),width);
      if(blocks.length&&record.holiday)lines.push('Plantão de feriado');
      if(!blocks.length&&cell.code==='T'&&cell.moto){
        const last=lines.at(-1)+' · '+cell.moto;
        if(textWidth(last,false)<=width)lines[lines.length-1]=last;
        else lines.push(...wrap(cell.moto,width));
      }
      rows.push({label:shortDate(day)+' · '+weekdayNames[dow(day)],lines});
    }
    const extraHeight=rows.reduce((height,row)=>height+Math.max(0,row.lines.length-1)*lineHeight,0);
    const fittedHeight=Math.floor((pageHeight-bodyTop-margin-extraHeight)/Math.max(1,rows.length));
    const rowHeight=Math.max(13,Math.min(18,fittedHeight));
    const height=Math.max(pageHeight,bodyTop+margin+extraHeight+rows.length*rowHeight);
    const at=(x,y,text,bold=false)=>`${ink} rg BT /${bold?'B':'R'} ${fontSize} Tf 1 0 0 1 ${x} ${height-y} Tm <${latinText(text)}> Tj ET\n`;
    let content=nameLines.map((line,i)=>at(margin,32+i*12,line,true)).join('');
    content+=`0.87 0.92 0.89 rg ${startX} ${height-bodyTop} ${rightX-startX} 17 re f\n`;
    content+=at(dateX,tableTop+11,'Data',true)+at(detailsX,tableTop+11,'Horário trabalhado ou folga',true);
    let y=bodyTop;
    for(const {label,lines} of rows){
      content+=at(dateX,y+10,label);
      lines.forEach((line,i)=>{content+=at(detailsX,y+10+i*lineHeight,line);});
      y+=rowHeight+Math.max(0,lines.length-1)*lineHeight;
      content+=`0.83 0.89 0.86 RG 0.45 w ${startX} ${height-y} m ${rightX} ${height-y} l S\n`;
    }
    streams.push(content);
    heights.push(height);
  }
  return assemblePdf(streams,pageWidth,pageHeight,heights);
}

function assemblePdf(streams,width,height,pageHeights){
  const objects=[
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${streams.map((_,i)=>5+2*i+' 0 R').join(' ')}] /Count ${streams.length} >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'
  ];
  for(const [i,stream] of streams.entries()){
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${pageHeights?.[i]??height}] /Resources << /Font << /R 3 0 R /B 4 0 R >> >> /Contents ${6+2*i} 0 R >>`);
    objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}endstream`);
  }
  // The document is ASCII throughout. Text is emitted as WinAnsi hexadecimal strings.
  let pdf='%PDF-1.4\n';
  const offsets=[0];
  for(const [i,object] of objects.entries()){
    offsets.push(pdf.length);
    pdf+=`${i+1} 0 obj\n${object}\nendobj\n`;
  }
  const xref=pdf.length;
  pdf+=`xref\n0 ${offsets.length}\n0000000000 65535 f \n`;
  for(const offset of offsets.slice(1))pdf+=`${String(offset).padStart(10,'0')} 00000 n \n`;
  pdf+=`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Blob([pdf],{type:'application/pdf'});
}

const shortDate=day=>br(day).slice(0,6)+day.slice(2,4);

function tablePage(title,subtitle,width,height,columns,headers,rows,rowHeight){
  let stream='';
  function text(value,x,y,size,limit,bold=false){
    const factor=Math.min(100,limit*100/Math.max(1,textWidth(value,bold)*size/fontSize));
    stream+=`${ink} rg BT /${bold?'B':'R'} ${size} Tf ${factor.toFixed(2)} Tz 1 0 0 1 ${x} ${y} Tm <${latinText(value)}> Tj ET\n`;
  }
  text(title,24,height-34,17,width-48,true);
  text(subtitle,24,height-52,10,width-48);
  function row(cells,top,depth,heading){
    let x=24;
    for(const [index,cell] of cells.entries()){
      const w=columns[index], box=`${x} ${top-depth} ${w} ${depth} re`;
      stream+=`${cell.color??(heading?'0.88 0.93 0.90':'1 1 1')} rg ${box} f\n0.84 0.89 0.86 RG 0.4 w ${box} S\n`;
      for(const [line,value] of (cell.lines??[cell.text]).entries()){
        text(value,x+5,top-12-line*9,heading?9:8,w-10,heading||index===0);
      }
      x+=w;
    }
  }
  row(headers,height-64,24,true);
  rows.forEach((cells,index)=>row(cells,height-88-index*rowHeight,rowHeight,false));
  return stream;
}

export function makeGradePdf(result){
  const width=842,height=595,streams=[];
  const people=[...result.people].sort((a,b)=>Number(Boolean(a.temp))-Number(Boolean(b.temp))||
    a.name.localeCompare(b.name,'pt-BR',{numeric:true}));
  const entries=Object.entries(result.records).sort(([a],[b])=>a.localeCompare(b));
  if(!entries.length)return assemblePdf(streams,width,height);
  const peoplePerPage=Math.min(11,Math.max(1,people.length));
  const rowHeight=Math.min(52,Math.floor((height-112)/peoplePerPage));
  // Calendar weeks always start on Sunday, including partial first/last weeks.
  // Dates outside the generated period remain blank instead of inventing shifts.
  const firstSunday=date(entries[0][0],-dow(entries[0][0]));
  const lastDay=entries.at(-1)[0];
  for(let sunday=firstSunday;sunday<=lastDay;sunday=date(sunday,7)){
    const dates=Array.from({length:7},(_,i)=>{
      const day=date(sunday,i);return [day,result.records[day]];
    });
    const colors=dates.map(([day,record])=>!record?'0.94 0.94 0.94':record.holiday?'0.99 0.88 0.88':
      dow(day)===6?'0.89 0.94 0.99':dow(day)===0?'1 0.96 0.81':undefined);
    const headers=[{text:'Funcionário'},...dates.map(([day],index)=>({text:shortDate(day)+' · '+weekdayNames[dow(day)],color:colors[index]}))];
    const columns=[138,...dates.map(()=>(width-48-138)/dates.length)];
    for(let j=0;j<people.length;j+=peoplePerPage){
      const rows=people.slice(j,j+peoplePerPage).map(person=>[
        {lines:[person.name,'Entregador']},
        ...dates.map(([,record],index)=>{
          const cell=record?.cells[person.name.trim().toLocaleLowerCase('pt-BR')];
          if(!cell)return {text:'—',color:colors[index]};
          if(cell.code!=='T')return {text:rowText(cell,record.holiday),color:cell.code==='FC'?'0.89 0.84 0.97':colors[index]};
          const blocks=motorcycleBlocks(cell);
          if(blocks.length){
            const limit=(columns[index+1]-10)*fontSize/8;
            const lines=blocks.flatMap(({block,bike})=>{
              const pair=block+' · '+bike;
              return textWidth(pair,false)<=limit?[pair]:[block,bike];
            });
            return {lines,color:colors[index]};
          }
          const hours=cell.hours?.split(' / ')??['Trabalho'];
          const plates=cell.moto?.match(/[A-Z]{3}[0-9][A-Z0-9][0-9]{2}/g)??[];
          return {lines:hours.map((block,k)=>[block,plates[k]??plates[0]].filter(Boolean).join(' · ')),color:colors[index]};
        })
      ]);
      streams.push(tablePage('Entregadores Crateús · Grade',
        'Dom '+shortDate(dates[0][0])+' a Sáb '+shortDate(dates.at(-1)[0])+(dates.some(([,record])=>!record)?' · Cinza: fora do período':''),width,height,columns,headers,rows,rowHeight));
    }
  }
  return assemblePdf(streams,width,height);
}

export function makeCoveragePdf(result){
  const width=595,height=842,streams=[];
  for(const [day,record] of Object.entries(result.records)){
    const headers=[{text:'Horário'},{text:'Entregadores'}], columns=[110,width-48-110];
    let rows=[[{text:'Sem expediente nesta data.'},{text:'—'}]];
    if(record.holiday?.open!==false&&record.target!==0){
      const intervals=Object.values(record.cells).filter(cell=>cell.code==='T').flatMap(cell=>
        cell.intervals??(cell.hours?.split(' / ').map(block=>block.split(' às '))??[]));
      const planned=templates[record.holiday?'holiday':record.target]??templates[4];
      const hours=planned.flatMap(slot=>slot.intervals.flat()).sort();
      const bounds=[...new Set([hours[0],hours.at(-1),...intervals.flat()])].sort();
      rows=bounds.slice(0,-1).map((from,i)=>{
        const count=intervals.filter(([start,end])=>start<=from&&from<end).length;
        return [{text:from+' às '+bounds[i+1]},{text:String(count),color:count===0?'0.99 0.88 0.85':undefined}];
      });
    }
    for(let i=0;i<rows.length;i+=33){
      streams.push(tablePage('Entregadores Crateús · Cobertura por horário',
        shortDate(day)+' · '+weekdayNames[dow(day)],width,height,columns,headers,rows.slice(i,i+33),22));
    }
  }
  return assemblePdf(streams,width,height);
}
