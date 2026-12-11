import {wrap} from './pdf.mjs';

const encoder=new TextEncoder();
const xml=text=>String(text).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
function crc32(bytes){
  let crc=0xffffffff;
  for(const byte of bytes){
    crc^=byte;
    for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);
  }
  return (crc^0xffffffff)>>>0;
}
function header(size,fields){
  const bytes=new Uint8Array(size),view=new DataView(bytes.buffer);
  for(const [offset,value,wide] of fields){
    if(wide)view.setUint32(offset,value,true);
    else view.setUint16(offset,value,true);
  }
  return bytes;
}
const tab='<w:r><w:tab/></w:r>';
const run=(text,bold=false)=>`<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/>${bold?'<w:b/>':''}<w:color w:val="172E29"/><w:w w:val="100"/><w:sz w:val="18"/></w:rPr><w:t xml:space="preserve">${xml(text)}</w:t></w:r>`;
function paragraph(content,line,breakBefore=false){
  return `<w:p><w:pPr>${breakBefore?'<w:pageBreakBefore/>':''}<w:tabs><w:tab w:val="left" w:pos="2160"/><w:tab w:val="left" w:pos="4160"/></w:tabs><w:spacing w:before="0" w:after="0" w:line="${line}" w:lineRule="exact"/></w:pPr>${content}</w:p>`;
}
function personPages(person,breakBefore){
  const name=wrap(person.name,96,true);
  const nameLines=name.length>1?name.length:2;
  const room=15880-nameLines*340-250;
  const rows=person.lines.flatMap(([day,details])=>{
    const lines=wrap(details,328);
    return (lines.length?lines:['']).map((text,i)=>[i?'':day,text]);
  });
  const capacity=Math.max(1,Math.floor(room/240));
  const spacing=Math.max(240,Math.min(340,Math.floor(room/Math.max(1,rows.length))));
  const headings=tab+run('Data',true)+tab+run('Horário trabalhado ou folga',true);
  let result='';
  for(let offset=0;offset<Math.max(1,rows.length);offset+=capacity){
    const multi=name.length>1;
    const header=name.map((line,i)=>paragraph(run(line,true)+(multi&&i===name.length-1?headings:''),340,i===0&&(breakBefore||offset>0))).join('');
    result+=header+(!multi?paragraph(headings,340):'');
    result+=rows.slice(offset,offset+capacity).map(([day,text])=>paragraph(tab+run(day)+tab+run(text),spacing)).join('');
  }
  return result;
}
export function makeDocx(people){
  const document=people.map((person,i)=>personPages(person,i>0)).join('');
  const files={
    '[Content_Types].xml':'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    '_rels/.rels':'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    'word/document.xml':'<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+document+'<w:sectPr><w:pgSz w:w="11900" w:h="16840"/><w:pgMar w:top="480" w:right="480" w:bottom="480" w:left="480" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr></w:body></w:document>'
  };
  const local=[],central=[];let offset=0,centralSize=0;
  for(const [file,content] of Object.entries(files)){
    const name=encoder.encode(file),data=encoder.encode('<?xml version="1.0" encoding="UTF-8"?>'+content),crc=crc32(data);
    const l=header(30,[[0,0x04034b50,true],[4,20],[14,crc,true],[18,data.length,true],[22,data.length,true],[26,name.length]]);
    const c=header(46,[[0,0x02014b50,true],[4,20],[6,20],[16,crc,true],[20,data.length,true],[24,data.length,true],[28,name.length],[42,offset,true]]);
    local.push(l,name,data);central.push(c,name);
    offset+=l.length+name.length+data.length;centralSize+=c.length+name.length;
  }
  const size=Object.keys(files).length;
  return new Blob([...local,...central,header(22,[[0,0x06054b50,true],[8,size],[10,size],[12,centralSize,true],[16,offset,true]])]);
}
