/* BONBON DESKTOP BRIDGE 0.3 (có cột Y Phân loại Gara) — thay toàn bộ file bridge 0.2 bằng file này (giữ nguyên runtime 8.6).
 * Mới ở 0.3 (đặc tả DAC-TA-0.6.md):
 *  - Nhận thêm từ tiện ích: tên gara, địa chỉ, trang khóa, đã quét trang cá nhân.
 *  - Khách mới: ghi SĐT (mỗi số một dòng), Tên Gara, Địa Chỉ/Phường/Tỉnh Thành (tra tab ĐỊA CHỈ HÀNH CHÍNH),
 *    Phản hồi ("Có" / "Có - Không có data" / trống), Status = Done khi có SĐT. Zalo để trống.
 *  - Khách đã có: chỉ điền ô đang trống trong các cột trên, không ghi đè.
 *  - Hành động mới missingPhones: trả người đã nhập từ tiện ích ở một Post nhưng ô SĐT còn trống.
 * Script Property BBORG_DESKTOP_TOKEN = mã ngẫu nhiên >=32 ký tự từ ứng dụng.
 * Web app: thực thi dưới tài khoản owner, người truy cập Anyone; mọi hành động đều yêu cầu mã trong HTTPS POST.
 */
function doPost(e){
  let reply;
  try{
    if(!e||!e.postData||String(e.postData.contents||'').length>400000)throw Error('Yêu cầu không hợp lệ.');
    const body=JSON.parse(e.postData.contents),secret=PropertiesService.getScriptProperties().getProperty('BBORG_DESKTOP_TOKEN');
    if(!secret||secret.length<32||!bbDesktopSecretEqual_(String(body.authToken||''),secret))throw Error('Kết nối chưa được xác thực.');
    bb8Owner();if(PropertiesService.getScriptProperties().getProperty('BBORG_DESKTOP_READY')!=='8.6')throw Error('Chạy bonbonDesktopCheck với runtime 8.6 và bật API Sheets trước.');
    const ss=SpreadsheetApp.openById(BB8.sourceId);
    const lock=LockService.getScriptLock();if(!lock.tryLock(1500))throw Error('Kết nối đang bận; thử lại sau.');try{reply=bbDesktopWeb_(ss,body);}finally{lock.releaseLock();}
  }catch(err){reply={ok:false,error:String(err.message||err).slice(0,350)};}
  return ContentService.createTextOutput(JSON.stringify(reply)).setMimeType(ContentService.MimeType.JSON);
}
function bbDesktopSecretEqual_(a,b){let different=a.length^b.length;for(let i=0;i<b.length;i++)different|=(a.charCodeAt(i)||0)^b.charCodeAt(i);return different===0;}
function bbDesktopProfile_(url){
  const m=String(url||'').match(/^https?:\/\/(?:www\.|m\.|mbasic\.|web\.)?facebook\.com\/([^#]*)/i);if(!m)return '';
  const bits=m[1].split('?'),path=bits[0].replace(/^\/+|\/+$/g,'').split('/'),query=bits[1]||'';let n;
  if(path.length===1&&path[0]==='profile.php'&&(n=query.match(/(?:^|&)id=(\d+)(?:&|$)/)))return 'fbid:'+n[1];
  if(path.length===4&&path[0]==='groups'&&path[2]==='user'&&/^\d+$/.test(path[3]))return 'fbid:'+path[3];
  if(path.length>=3&&path[0]==='people'&&/^\d+$/.test(path[path.length-1]))return 'fbid:'+path[path.length-1];
  if(path.length===1&&/^\d+$/.test(path[0]))return 'fbid:'+path[0];
  if(path.length===1&&/^[A-Za-z0-9._-]+$/.test(path[0])&&!['groups','posts','reel','reels','watch','photo','photos','videos','share','login','checkpoint','help','settings','privacy','policies','marketplace','events','hashtag','stories','story.php','permalink.php','comment','search','home.php','friends'].includes(path[0].toLowerCase()))return 'fbuser:'+path[0].toLowerCase();return '';
}
function bbDesktopPosts_(ss){
  const sheet=ss.getSheetByName(BB8.post),count=bb82PostEnd(sheet)-1;if(count<1)return [];
  const owners=bbDesktopOwners_(sheet,count),rows=sheet.getRange(2,1,count,14).getValues(),notes=sheet.getRange(2,3,count,1).getNotes(),result=[],seen=new Set();
  rows.forEach((v,i)=>{if(!v[2])return;const id=bb8KeyNote(notes[i][0],'POST');if(!id||id!==v[10]||!v[11])throw Error('Post dòng '+(i+2)+' chưa có mã/nhãn hợp lệ. Chạy đối soát Organic trước.');if(seen.has(id))throw Error('Trùng mã Post.');seen.add(id);result.push({row:i+2,id,url:String(v[2]),label:String(v[11]),accountName:bb7Text(v[4]),ownerUrl:owners.get(bb7Key(v[4]))||''});});return result;
}
function bbDesktopOwners_(sheet,count){
  const range=sheet.getRange(2,5,count,1),names=range.getDisplayValues(),rich=typeof range.getRichTextValues==='function'?range.getRichTextValues():[],found=new Map();
  for(let i=0;i<count;i++){const name=bb7Key(names[i][0]),text=rich[i]&&rich[i][0];if(!name||!text)continue;
    const urls=new Set();const full=text.getLinkUrl();if(full)urls.add(full);if(typeof text.getRuns==='function')text.getRuns().forEach(run=>{const url=run.getLinkUrl();if(url)urls.add(url);});
    for(const url of urls){const key=bbDesktopProfile_(url);if(!key)continue;if(!found.has(name))found.set(name,new Map());found.get(name).set(key,url);}
  }
  const result=new Map();found.forEach((urls,name)=>{if(urls.size===1)result.set(name,[...urls.values()][0]);});return result;
}
function bbDesktopPhones_(value){
  if(value==null)return [];if(!Array.isArray(value)||value.length>20)throw Error('Danh sách SĐT chưa hợp lệ.');
  const out=[];for(const x of value){if(typeof x!=='string'||!/^(?:0[35789]\d{8}|02\d{9})$/.test(x))throw Error('SĐT thu thập chưa hợp lệ.');if(!out.includes(x))out.push(x);}return out;
}
// ---------- 0.3: chữ tự do từ trang cá nhân
function bbDesktopText_(v,max){
  if(v==null||v==='')return '';if(typeof v!=='string')throw Error('Thông tin gara chưa hợp lệ.');
  let s=v.normalize('NFC').replace(/[\u0000-\u001f​-‏‪-‮⁠-⁯﻿]/g,' ').replace(/\s+/g,' ').trim().slice(0,max);
  return s.replace(/^[=+\-@]+/,'').trim(); // chống công thức trong Sheet
}
function bbDesktopGaraName_(v){
  let s=bbDesktopText_(v,120);if(!s)return '';
  s=s.split(/\s[-–—|•·]\s|\s\|\s|\|/)[0];
  s=s.replace(/\s+(chuyên|chuyen|nhận|nhan|hotline|sđt|sdt|liên hệ|lien he|đ\/c|địa chỉ)\b.*$/i,'').replace(/[\s,.;:!]+$/,'').trim();
  return s.slice(0,80);
}
// ---------- 0.3: địa chỉ theo tab ĐỊA CHỈ HÀNH CHÍNH
function bbAddrFold_(s){return String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/đ/g,'d').replace(/Đ/g,'D').toLowerCase().replace(/\s+/g,' ').trim();}
function bbAddrProvinceLabel_(p){const s=bb7Text(p);if(/^Tp\.?\s/i.test(s))return s.replace(/^Tp\.?\s+/i,'Tp ');const m=s.match(/^Thành phố\s+(.+)$/i);if(m)return m[1]==='Hà Nội'?'Thành phố Hà Nội':'Tp '+m[1];return s;}
function bbAddrTable_(ss){
  const sh=ss.getSheetByName(BB7.source);if(!sh||sh.getLastRow()<2)return [];
  return sh.getRange(2,2,sh.getLastRow()-1,3).getValues().filter(r=>bb7Text(r[0])&&bb7Text(r[1])).map(r=>{
    const ward=bb7Text(r[0]),prov=bb7Text(r[1]),old=bb7Text(r[2]);
    return {ward,prov,provLabel:bbAddrProvinceLabel_(prov),wardCore:bbAddrFold_(ward.replace(/^(Phường|Xã|Thị trấn|Đặc khu)\s+/i,'')),provCore:bbAddrFold_(prov.replace(/^(Thành phố|Tp\.?|Tỉnh)\s+/i,'')),oldCore:bbAddrFold_(old.replace(/^(Quận|Huyện|Thị xã|Thành phố)\s+/i,''))};
  });
}
function bbAddrParse_(table,text){
  const out={street:'',ward:'',province:''};const s=bbDesktopText_(text,200);if(!s)return out;
  const f=bbAddrFold_(s);
  // Tỉnh/TP
  const alias={'ho chi minh':['tphcm','tp.hcm','tp hcm','hcm','sai gon','saigon','sg'],'ha noi':['hn']};
  const provs=[...new Map(table.map(t=>[t.provCore,t])).values()];
  let prov=provs.filter(t=>new RegExp('(^|[^a-z])'+t.provCore.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'([^a-z]|$)').test(f));
  if(!prov.length)prov=provs.filter(t=>(alias[t.provCore]||[]).some(a=>new RegExp('(^|[^a-z.])'+a.replace('.','\\.')+'([^a-z]|$)').test(f)));
  if(prov.length===1)out.province=prov[0].provLabel;
  const inProv=t=>!out.province||t.provLabel===out.province;
  // Phường/Xã mới
  const wm=f.match(/(?:phuong|p\.|xa|thi tran|tt\.)\s*([a-z0-9 ]{2,30}?)(?=,|\.|-|$| quan| q\.| huyen| tp| thanh pho| tinh| thi xa)/);
  let cands=wm?table.filter(t=>t.wardCore===wm[1].trim()&&inProv(t)):[];
  // Quận/huyện cũ → chỉ nhận khi ra đúng một phường
  if(cands.length!==1){const dm=f.match(/(?:quan|q\.|huyen|thi xa|tx\.)\s*([a-z0-9 ]{1,30}?)(?=,|\.|-|$| tp| thanh pho| tinh)/);if(dm){const c2=table.filter(t=>t.oldCore===dm[1].trim()&&inProv(t));const wards=[...new Set(c2.map(t=>t.ward+'|'+t.provLabel))];if(wards.length===1)cands=[c2[0]];else if(!out.province){const ps=[...new Set(c2.map(t=>t.provLabel))];if(ps.length===1)out.province=ps[0];}}}
  const parts=s.replace(/^(?:địa chỉ|đ\/c|đ\.c|đc|dc|add(?:ress)?)\s*[:：\-–]?\s*/i,'').split(/\s*[,–]\s*|\s+-\s+/);
  const admin=new Set();table.forEach(t=>{admin.add(t.provCore);admin.add(t.wardCore);admin.add(t.oldCore);});
  // Phường ghi trống không có chữ "phường": chỉ nhận khi khớp đúng 1 phường mới và không trùng tên quận/huyện cũ
  if(cands.length!==1){const olds=new Set(table.map(t=>t.oldCore));for(const seg of parts){const c=bbAddrFold_(seg);if(olds.has(c))continue;const m=table.filter(t=>t.wardCore===c&&inProv(t));if(m.length===1){cands=m;break;}}}
  if(cands.length===1){out.ward=cands[0].ward;if(!out.province)out.province=cands[0].provLabel;}
  // Số nhà + đường: các đoạn đứng trước tên hành chính đầu tiên
  const keep=[];for(const p of parts){const c=bbAddrFold_(p);if(/^(phường|p\.|xã|thị trấn|tt\.|quận|q\.|huyện|thị xã|tx\.|tp\.?|thành phố|tỉnh)(\s|$)/i.test(p)||/\b(việt nam|vietnam)\b/i.test(p)||admin.has(c)||['tphcm','tp.hcm','hcm','sai gon','sg','hn'].includes(c))break;keep.push(p);}
  out.street=(keep.join(', ')||'').replace(/\s+(phường|xã|quận|huyện|tp|thành phố|tỉnh)\s.*$/i,'').slice(0,80);
  return out;
}
function bbDesktopPlan_(ss,body){
  const post=bbDesktopPosts_(ss).find(p=>p.id===body.postId);if(!post||post.url.trim()!==String(body.postUrl||'').trim())throw Error('Post đã đổi hoặc chưa khớp danh sách. Tải lại bài.');
  const owner=bbDesktopProfile_(body.ownerUrl);if(!owner)throw Error('Cần link hồ sơ người đăng bài để loại khỏi kết quả.');
  if(!Array.isArray(body.people)||body.people.length<1||body.people.length>300)throw Error('Mỗi lượt cần 1–300 người.');
  const table=bbAddrTable_(ss),incoming=[],seen=new Set();
  for(const p of body.people){const name=bb7Text(p.name),key=bbDesktopProfile_(p.profile_url);if(!name||name.length>200||String(p.profile_url||'').length>2048||!key||key.length>200||key!==p.author_key)throw Error('Tên hoặc mã người bình luận chưa hợp lệ.');if(key===owner||seen.has(key))continue;seen.add(key);
    const lbl=bbDesktopText_(p.gara_label,20),why=bbDesktopText_(p.gara_reason,150),label=['Gara','Có thể','Không phải'].includes(lbl)?lbl+(why?' – '+why:''):'';const gara=bbDesktopGaraName_(p.gara_name),addr=bbAddrParse_(table,p.address),phones=bbDesktopPhones_(p.phones),scanned=p.scanned===true||p.locked===true;
    const reply=phones.length?'Có':(scanned&&!gara&&!addr.street&&!addr.ward&&!addr.province?'Có - Không có Data':'');
    incoming.push({name,key,url:p.profile_url,phones,gara,addr,reply,label,lbl,why,scanned,locked:p.locked===true,rawAddress:bbDesktopText_(p.address,200)});}
  const raw=bb82ReadRaw(ss),existing=new Map(),manual=new Map();
  for(const r of raw.records){const origin=r.snap.commentImport;if(origin){if(!origin.postId||!origin.authorKey)throw Error('Dấu nguồn bình luận thiếu thông tin; chưa nhập thêm.');if(origin.postId===post.id){if(existing.has(origin.authorKey))throw Error('Trùng định danh Facebook trong cùng Post; cần đối chiếu.');existing.set(origin.authorKey,r);}}
    else if(r.v[17]===post.id||bb7Text(r.v[1])===bb7Text(post.label)){const name=bb7Key(r.v[2]);if(name){if(!manual.has(name))manual.set(name,[]);manual.get(name).push(r.row);}}}
  const add=[],updates=[],manualReview=[];let existingCount=0;
  for(const p of incoming){
    if(existing.has(p.key)){existingCount++;const r=existing.get(p.key);if(r.v[12]===true)continue;
      const fx=raw.raw.getRange(r.row,4,1,8).getFormulas()[0];// D..K
      if(fx.some(Boolean)){manualReview.push({name:p.name,rows:[r.row],reason:'Ô liên hệ có công thức; chưa ghi đè.'});continue;}
      const cells={};const old=bb7Phones(r.v[5]),extra=p.phones.filter(x=>!old.includes(x));
      if(extra.length){if(bb7Text(r.v[5])&&!old.length){manualReview.push({name:p.name,rows:[r.row],reason:'Ô SĐT hiện có nội dung chưa nhận diện được; chưa ghi đè.'});continue;}cells[6]=[...old,...extra].join('\n');}
      const hasPhone=old.length+extra.length>0;
      if(!bb7Text(r.v[6])&&p.gara)cells[7]=p.gara;
      if(!bb7Text(r.v[7])&&p.addr.street)cells[8]=p.addr.street;
      if(!bb7Text(r.v[8])&&p.addr.ward)cells[9]=p.addr.ward;
      if(!bb7Text(r.v[9])&&p.addr.province)cells[10]=p.addr.province;
      const reply=hasPhone?'Có':p.reply;if(!bb7Text(r.v[3])&&reply)cells[4]=reply;
      if(!bb7Text(r.v[10])&&hasPhone)cells[11]='Done';
      if(p.label&&!bb7Text(raw.raw.getRange(r.row,25).getValue()))cells[25]=p.label;
      if(Object.keys(cells).length)updates.push({row:r.row,id:r.v[15],before:r.v.slice(3,11),cells});
      continue;}
    if(manual.has(bb7Key(p.name))){manualReview.push({name:p.name,rows:manual.get(bb7Key(p.name))});continue;}
    add.push(p);}
  return {post,raw,add,updates,incoming,manualReview,existingCount};
}
function bbDesktopMissing_(ss,body){
  const post=bbDesktopPosts_(ss).find(p=>p.id===body.postId);if(!post)throw Error('Không tìm thấy Post.');
  const raw=bb82ReadRaw(ss),people=[];
  for(const r of raw.records){const o=r.snap.commentImport;if(!o||o.postId!==post.id||r.v[12]===true||bb7Phones(r.v[5]).length||bb7Text(r.v[5]))continue;if(!o.profileUrl||bbDesktopProfile_(o.profileUrl)!==o.authorKey)continue;people.push({name:bb7Text(r.v[2]),profile_url:o.profileUrl,author_key:o.authorKey,hasGara:!!bb7Text(r.v[6])});if(people.length>=100)break;}
  return {ok:true,people};
}
function bbDesktopAction_(ss,body){
  if(body.action==='listPosts')return {ok:true,version:'0.3',runtime:BB8.version,posts:bbDesktopPosts_(ss)};
  if(body.action==='missingPhones')return bbDesktopMissing_(ss,body);
  if(!['preview','import'].includes(body.action))throw Error('Hành động chưa hỗ trợ.');
  const plan=bbDesktopPlan_(ss,body),summary={ok:true,newCount:plan.add.length,phoneUpdates:plan.updates.filter(u=>u.cells[6]).length,rowUpdates:plan.updates.length,existingCount:plan.existingCount,manualReview:plan.manualReview};
  if(body.action==='preview')return summary;
  if(!plan.add.length&&!plan.updates.length)return {...summary,added:0,phonesUpdated:0,rowsUpdated:0};
  if(typeof Sheets==='undefined')throw Error('Bật dịch vụ Google Sheets API trong Apps Script trước khi nhập. Chưa ghi dữ liệu.');
  const raw=plan.raw.raw,start=bb82RawEnd(raw)+1,end=start+plan.add.length-1;
  if(plan.add.length&&end>Math.min(raw.getMaxRows(),BB8.maxRows))throw Error('Organic hết hàng trống trong phạm vi vận hành. Chưa tự mở rộng bảng.');
  const target=plan.add.length?raw.getRange(start,1,plan.add.length,25):null,before=target?target.getValues():[],notes=target?target.getNotes():[],formulas=target?target.getFormulas():[];
  if(before.some(v=>v.some((x,c)=>!(c===12&&x===false)&&bb7Text(x)))||notes.some(v=>v.some(Boolean))||formulas.some(v=>v.some(Boolean)))throw Error('Vùng thêm khách không trống; chưa ghi đè.');
  const now=new Date(),offset=Utilities.formatDate(now,ss.getSpreadsheetTimeZone(),'Z'),sign=offset[0]==='-'?-1:1,minutes=sign*(Number(offset.slice(1,3))*60+Number(offset.slice(3,5))),serial=(now.getTime()+minutes*60000)/86400000+25569;
  const TEXT={type:'TEXT'};
  const rows=plan.add.map(p=>{
    const rid=bb8Id('R'),values=Array.from({length:25},()=>({})),snap={v:1,postLabel:plan.post.label,postID:plan.post.id,commentImport:{postId:plan.post.id,authorKey:p.key,profileUrl:p.url,collectedAt:now.toISOString(),version:'desktop-0.3',profileScanned:p.scanned,locked:p.locked,rawAddress:p.rawAddress}};
    const put=(i,s)=>values[i].userEnteredValue={stringValue:s};
    for(const i of [0,19])values[i]={userEnteredValue:{numberValue:serial},userEnteredFormat:{numberFormat:{type:'DATE_TIME',pattern:'dd/MM/yyyy HH:mm:ss'}}};
    put(1,plan.post.label);put(2,p.name);
    if(p.reply)put(3,p.reply);
    if(p.phones.length){values[5]={userEnteredValue:{stringValue:p.phones.join('\n')},userEnteredFormat:{numberFormat:TEXT}};}
    if(p.gara)put(6,p.gara);if(p.addr.street)put(7,p.addr.street);if(p.addr.ward)put(8,p.addr.ward);if(p.addr.province)put(9,p.addr.province);
    if(p.phones.length)put(10,'Done');if(p.label)put(24,p.label);
    values[2].note='\n[BBORG:RAW]'+rid+'[/BBORG]';values[12].userEnteredValue={boolValue:false};
    put(15,rid);put(16,bb8Id('L'));put(17,plan.post.id);put(22,'DRAFT');put(23,bb8Json(snap));return {values};
  });
  // Ghi tên, mã cố định và ghi chú neo trong CÙNG một batch (không ghi rời — tránh lỗi mất metadata dòng 38).
  const requests=[];if(rows.length)requests.push({updateCells:{range:{sheetId:raw.getSheetId(),startRowIndex:start-1,endRowIndex:end,startColumnIndex:0,endColumnIndex:25},rows,fields:'userEnteredValue,note,userEnteredFormat.numberFormat'}});
  for(const u of plan.updates){
    if(bb8KeyNote(raw.getRange(u.row,3).getNote(),'RAW')!==u.id)throw Error('Dòng vừa thay đổi; đối soát lại trước khi bổ sung.');
    const now8=raw.getRange(u.row,4,1,8).getValues()[0],fx=raw.getRange(u.row,4,1,8).getFormulas()[0];
    if(fx.some(Boolean)||now8.some((x,i)=>!bb8Same(bb8Value(x),bb8Value(u.before[i]))))throw Error('Ô liên hệ vừa thay đổi; đối soát lại trước khi bổ sung.');
    if(u.cells[25]&&bb7Text(raw.getRange(u.row,25).getValue()))delete u.cells[25];
    for(const col of Object.keys(u.cells).map(Number)){const cell={userEnteredValue:{stringValue:u.cells[col]}};if(col===6)cell.userEnteredFormat={numberFormat:TEXT};
      requests.push({updateCells:{range:{sheetId:raw.getSheetId(),startRowIndex:u.row-1,endRowIndex:u.row,startColumnIndex:col-1,endColumnIndex:col},rows:[{values:[cell]}],fields:col===6?'userEnteredValue,userEnteredFormat.numberFormat':'userEnteredValue'}});}
  }
  Sheets.Spreadsheets.batchUpdate({requests},ss.getId());
  SpreadsheetApp.flush();
  for(const u of plan.updates)for(const col of Object.keys(u.cells).map(Number))if(String(raw.getRange(u.row,col).getValue())!==u.cells[col])throw Error('Chưa xác nhận bổ sung dòng '+u.row+'; xem trước lại.');
  const actual=rows.length?raw.getRange(start,16,plan.add.length,9).getValues():[],anchors=rows.length?raw.getRange(start,3,plan.add.length,1).getNotes():[];
  if(actual.some((v,i)=>v[0]!==rows[i].values[15].userEnteredValue.stringValue||bb8KeyNote(anchors[i][0],'RAW')!==v[0]||bb8Snapshot(v[8]).commentImport.authorKey!==plan.add[i].key))throw Error('Chưa xác nhận nhập đầy đủ; tải xem trước lại. Không nhập lặp theo tên.');
  return {...summary,added:plan.add.length,phonesUpdated:summary.phoneUpdates,rowsUpdated:plan.updates.length,firstRow:start,lastRow:end,status:'DRAFT'};
}
function bonbonDesktopCheck(){
  bb8Owner();const ss=SpreadsheetApp.openById(BB8.sourceId),secret=PropertiesService.getScriptProperties().getProperty('BBORG_DESKTOP_TOKEN');
  const result={bridge:'desktop-0.3',runtime:BB8.version,organicEnabled:bb8Enabled(),secretConfigured:!!secret&&secret.length>=32,sheetsApiEnabled:typeof Sheets!=='undefined',postCount:bbDesktopPosts_(ss).length,addressRows:bbAddrTable_(ss).length,customerDataChanged:false};if(result.organicEnabled&&result.secretConfigured&&result.sheetsApiEnabled&&BB8.version==='8.6-step5')PropertiesService.getScriptProperties().setProperty('BBORG_DESKTOP_READY','8.6');else PropertiesService.getScriptProperties().deleteProperty('BBORG_DESKTOP_READY');console.log(JSON.stringify(result));return result;
}
// Thử bộ tách địa chỉ trong trình sửa code (không ghi dữ liệu): chạy hàm này rồi xem Nhật ký.
function bonbonThuTachDiaChi(){
  const ss=SpreadsheetApp.openById(BB8.sourceId),t=bbAddrTable_(ss);
  ['Đ/c: 111 Lê Duẩn, Phường Phú Lợi, Cần Thơ','25 Nguyễn Trãi, phường 3, quận 5, TP.HCM','Ngõ 113 Tân Bình, Cẩm Phả, Quảng Ninh','799 Ngô Gia Tự, Long Biên, Hà Nội'].forEach(s=>console.log(s,' → ',JSON.stringify(bbAddrParse_(t,s))));
  ['Gara Minh Phát Auto - chuyên đồng sơn','Rửa xe Phi Long | hotline 09xx'].forEach(s=>console.log(s,' → ',bbDesktopGaraName_(s)));
}

// Web app không có DocumentLock. Web chỉ xếp hàng việc vào ScriptProperties; trigger đối soát hiện có áp dụng từng việc trong DocumentLock.
const BBD_JOB_='BBORG_DESKTOP_JOB_';
function bbDesktopWeb_(ss,body){
  const props=PropertiesService.getScriptProperties();
  if(body.action==='jobStatus'){if(!Array.isArray(body.jobIds)||body.jobIds.length>50)throw Error('Danh sách việc chưa hợp lệ.');return {ok:true,jobs:body.jobIds.map(id=>{if(!/^BBORG_DESKTOP_JOB_[A-Za-z0-9-]+$/.test(id))throw Error('Mã việc chưa hợp lệ.');const v=props.getProperty(id);if(!v)return {id,state:'UNKNOWN'};const j=JSON.parse(v);return {id,state:j.state,result:j.result||null,error:j.error||''};})};}
  if(body.action!=='import')return bbDesktopAction_(ss,body);
  if(!/^[a-f0-9]{64}$/.test(String(body.requestId||'')))throw Error('Thiếu mã yêu cầu từ ứng dụng.');
  const all=props.getProperties(),prior=Object.keys(all).filter(k=>k.startsWith(BBD_JOB_)).map(k=>({id:k,v:JSON.parse(all[k])})).filter(x=>x.v.requestId===body.requestId);
  const plan=bbDesktopPlan_(ss,body);if(!plan.add.length&&!plan.updates.length&&!prior.length)return {ok:true,queued:false,added:0,existingCount:plan.existingCount,manualReview:plan.manualReview};
  const backlog=Object.keys(all).filter(k=>k.startsWith(BBD_JOB_)&&!['DONE','ERROR'].includes(JSON.parse(all[k]).state));if(backlog.length>25)throw Error('Còn nhiều lượt nhập đang chờ; đợi đối soát chạy xong trước khi gửi tiếp.');
  const jobs=[];let chunk=[];const mk=people=>({action:'import',postId:body.postId,postUrl:body.postUrl,ownerUrl:body.ownerUrl,people});
  for(const p of plan.incoming){const item={name:p.name,profile_url:p.url,author_key:p.key,phones:p.phones,gara_name:p.gara,gara_label:p.lbl,gara_reason:p.why,address:p.rawAddress,scanned:p.scanned,locked:p.locked};const next=[...chunk,item];if(chunk.length&&unescape(encodeURIComponent(JSON.stringify(mk(next)))).length>6000){jobs.push(mk(chunk));chunk=[item];}else chunk=next;}if(chunk.length)jobs.push(mk(chunk));
  if(jobs.length+backlog.length>40)throw Error('Hàng đợi đã đầy; đợi lượt đối soát trước khi gửi thêm.');
  const encoded=jobs.map(payload=>JSON.stringify({state:'PENDING',requestId:body.requestId,createdAt:new Date().toISOString(),payload,attempts:0}));
  if(encoded.some(v=>unescape(encodeURIComponent(v)).length>8500))throw Error('Thông tin liên kết quá dài cho hàng đợi; chưa nhận dữ liệu.');
  const used=unescape(encodeURIComponent(JSON.stringify(all))).length,added=encoded.reduce((sum,x)=>sum+unescape(encodeURIComponent(x)).length+100,0);if(used+added>400000)throw Error('Bộ nhớ hàng đợi gần đầy; chưa nhận thêm.');
  const jobIds=[];encoded.forEach((data,i)=>{const id=BBD_JOB_+body.requestId+'-'+i;if(!props.getProperty(id))props.setProperty(id,data);jobIds.push(id);});
  return {ok:true,queued:true,jobIds,requested:plan.add.length,rowUpdates:plan.updates.length,existingCount:plan.existingCount,manualReview:plan.manualReview};
}
function bbDesktopProcessPending_(ss){
  const lock=LockService.getScriptLock();if(!lock.tryLock(1000))return {busy:true,processed:0};
  const result={processed:0,added:0,phonesUpdated:0,rowsUpdated:0,errors:0};try{
    const props=PropertiesService.getScriptProperties(),all=props.getProperties(),start=Date.now();
    for(const id of Object.keys(all).filter(k=>k.startsWith(BBD_JOB_))){const j=JSON.parse(all[id]);
      if(['DONE','ERROR'].includes(j.state)){if(Date.now()-Date.parse(j.createdAt)>14*86400000)props.deleteProperty(id);continue;}
      if(result.processed>=2||Date.now()-start>15000)break;
      j.state='PROCESSING';j.attempts=(j.attempts||0)+1;props.setProperty(id,JSON.stringify(j));
      try{const r=bbDesktopAction_(ss,j.payload);props.setProperty(id,JSON.stringify({state:'DONE',requestId:j.requestId,createdAt:j.createdAt,result:{added:r.added,phonesUpdated:r.phonesUpdated||0,rowsUpdated:r.rowsUpdated||0,existingCount:r.existingCount,manualReview:r.manualReview},completedAt:new Date().toISOString()}));result.added+=r.added;result.phonesUpdated+=r.phonesUpdated||0;result.rowsUpdated+=r.rowsUpdated||0;}
      catch(e){j.error=String(e.message||e).slice(0,300);j.state=j.attempts>=3?'ERROR':'PENDING';props.setProperty(id,JSON.stringify(j));result.errors++;}
      result.processed++;
    }return result;
  }finally{lock.releaseLock();}
}
function bonbonKiemTraNguoiDang() {
  bb8Owner();
  const ss = SpreadsheetApp.openById(BB8.sourceId);
  const result = bbDesktopAction_(ss, {action: 'listPosts'});
  const cell = ss.getSheetByName('ORGANIC_POST').getRange('E5');
  const rich = cell.getRichTextValue();
  console.log(JSON.stringify({bridgeVersion: result.version, taiKhoanE5: cell.getDisplayValue(), linkE5: rich ? rich.getLinkUrl() : null, postDong5: result.posts.find(p => p.row === 5), soPostCoHoSo: result.posts.filter(p => p.ownerUrl).length}));
}
