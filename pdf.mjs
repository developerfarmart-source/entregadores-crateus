import {br,dow} from './engine.mjs';
import {cellText} from './csv.mjs';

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
const at=(x,y,text,bold=false)=>`${ink} rg BT /${bold?'B':'R'} ${fontSize} Tf 1 0 0 1 ${x} ${pageHeight-y} Tm <${latinText(text)}> Tj ET\n`;
function layoutPage(name,continuation){
  const nameLines=wrap(name,96,true);
  const tableTop=Math.max(44,20+nameLines.length*12);
  let content=nameLines.map((line,i)=>at(24,32+i*12,line,true)).join('');
  if(continuation)content+=at(24,32+nameLines.length*12,'Continuação');
  content+=`0.87 0.92 0.89 rg ${startX} ${pageHeight-tableTop-17} ${rightX-startX} 17 re f\n`;
  content+=at(dateX,tableTop+11,'Data',true)+at(detailsX,tableTop+11,'Horário trabalhado ou folga',true);
  return {content,y:tableTop+17};
}
function rowText(cell,holiday){
  if(cell.code==='T')return (cell.hours||'Trabalho')+(holiday?' (Plantão de feriado)':'');
  if(holiday&&['F','FA','FH'].includes(cell.code))return 'Folga (Feriado)';
  return cellText(cell);
}
export function makeSchedulePdf(result){
  const streams=[];
  for(const person of result.people){
    const name=person.name.trim(),key=name.toLocaleLowerCase('pt-BR');
    let page=layoutPage(name,false);
    for(const [day,record] of Object.entries(result.records)){
      const cell=record.cells[key];
      if(!cell)continue;
      const width=rightX-detailsX-6;
      const lines=wrap(rowText(cell,record.holiday),width);
      if(cell.code==='T'&&cell.moto){
        const last=lines.at(-1)+' · '+cell.moto;
        if(textWidth(last,false)<=width)lines[lines.length-1]=last;
        else lines.push(...wrap(cell.moto,width));
      }
      const height=18+Math.max(0,lines.length-1)*11;
      if(page.y+height>pageHeight-24){
        streams.push(page.content);
        page=layoutPage(name,true);
      }
      const label=br(day).replace(/\/(\d\d)(\d\d)$/,'/$2')+' · '+weekdayNames[dow(day)];
      page.content+=at(dateX,page.y+10,label);
      lines.forEach((line,i)=>{page.content+=at(detailsX,page.y+10+i*11,line);});
      page.y+=height;
      page.content+=`0.83 0.89 0.86 RG 0.45 w ${startX} ${pageHeight-page.y} m ${rightX} ${pageHeight-page.y} l S\n`;
    }
    streams.push(page.content);
  }
  const objects=[
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${streams.map((_,i)=>5+2*i+' 0 R').join(' ')}] /Count ${streams.length} >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'
  ];
  for(const [i,stream] of streams.entries()){
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /R 3 0 R /B 4 0 R >> >> /Contents ${6+2*i} 0 R >>`);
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
