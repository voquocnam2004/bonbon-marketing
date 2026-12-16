/* 0.5+ (14/12/2026): bỏ qua ô liên hệ của dòng đang bàn giao/đã liên kết chưa đồng bộ (handoverSkipped); thêm bonbonGoKetXemTruoc/bonbonGoKet.
 * BONBON DESKTOP BRIDGE 0.5 (kế thừa 0.4, nâng cấp theo DAC-TA-0.8.md — giữ nguyên runtime 8.6).
 * Mới ở 0.5 (lọc rác 2 lớp + dọn dữ liệu cũ):
 *  - Bộ lọc thuần bbGaraOk_ / bbAddrOk_ / bbJunkName_ / bbAnonName_ chặn tên gara, địa chỉ rác, nhãn trợ năng làm tên người, bí danh nhóm.
 *  - bbDesktopPlan_: bỏ người tên nhãn rác (nameRejected), ẩn danh không SĐT (anonSkipped); dòng cũ tên rác được đổi sang tên thật khi import.
 *  - Hàm chạy tay: bonbonDonRacXemTruoc/bonbonDonRac, bonbonAnDanhXemTruoc/bonbonAnDanhXoa, bonbonTenRacXemTruoc, bonbonOrganicKiemTra (chỉ đọc).
 * Mới ở 0.4:
 *  - listPosts trả thêm date (yyyy-MM-dd hoặc null + dateError), excluded (LOAI_TRU_SEEDING), excludedWarnings.
 *  - Hành động mới knownAuthors trả danh sách authorKey đã có trong MKT LEAD_ORGANIC theo postId.
 *  - bbDesktopPlan_ và bbDesktopMissing_ bỏ qua tài khoản thuộc LOAI_TRU_SEEDING (đếm seedingSkipped).
 *  - Gói hằng BBD_REPLY_NODATA_ = "Có - Không có Data".
 *  - Hai hàm chạy tay bonbonSeedingXemTruoc() và bonbonSeedingXoa() xử lý dòng seeding trong MKT LEAD_ORGANIC.
 * Script Property BBORG_DESKTOP_TOKEN = mã ngẫu nhiên >=32 ký tự từ ứng dụng.
 * Web app: thực thi dưới tài khoản owner, người truy cập Anyone; mọi hành động đều yêu cầu mã trong HTTPS POST.
 */
const BBD_REPLY_NODATA_='Có - Không có Data';
// ---------- 0.5: bộ lọc thuần (cùng quy tắc extension/filters.js và core.js; không dùng đối tượng Apps Script)
function bbFold_(s){return String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').replace(/Đ/g,'D').toLowerCase().replace(/\s+/g,' ').trim();}
const BBD_GARA_WORDS_=/(gara|garage|rửa xe|car ?wash|detailing|spa xe|sửa xe|sửa chữa ô ?tô|chăm sóc xe|chăm sóc ô ?tô|chăm sóc ôto|đồng sơn|độ xe|phụ tùng ô ?tô|\bauto\b|\bcar care\b|ô ?tô|\boto\b|\bôto\b|motor|salon|bảo dưỡng|lốp|carcare)/i;
const BBD_GENERIC_=['gara','garage','rua','sua','chua','cham','soc','trung','tam','cua','hang','tiem','xuong','dich','vu','chuyen','detailing','spa','car','wash','carwash','care','auto','o','to','oto','motor','salon','bao','duong','lop','carcare','xe','va','&','the','is'];
const BBD_PHONE_=/(?<!\d)(?:\+84|0084|0)[ ().\-]*[2-9](?:[ ().\-]*\d){8,9}(?!\d)/;
const BBD_QUESTION_START_=/^(rửa xe mà|cần|ai|có ai|mọi người|cho em hỏi|cho hỏi|hỏi|tìm|nhờ|làm sao|muốn|xin)(\s|$)/i;
function bbNorm_(raw){return String(raw==null?'':raw).normalize('NFC').replace(/[​-‏‪-‮⁠-⁯﻿]/g,'').replace(/[ \t\r\f\v ]+/g,' ').trim();}
// Lọc DƯƠNG cho dữ liệu mới: tên gara phải có từ khoá + từ riêng. Trống tốt hơn sai.
function bbGaraOk_(raw){
  if(/[?!]/.test(String(raw==null?'':raw)))return '';
  let s=bbNorm_(raw).split(/[·•|\n]/)[0].replace(/24\/7/g,'24h7');
  s=s.replace(/\s+(?:with|cùng với|cung voi|cùng)\b.*$/i,'').replace(/\s+(?:ngày\s+)?\d{1,2}[\/.\-]\d{1,2}(?:[\/.\-]\d{2,4})?.*$/i,'');
  let prev;do{prev=s;s=s.replace(/[\s,&\-–]+$/,'').replace(/\s+(?:is|at|tại|của|và)$/i,'').trim();}while(s!==prev);
  if(!s||s.length>60||s.split(/\s+/).length>10)return '';
  if(/\d{1,2}[:h]\d{2}|\d{1,2}[\/.]\d{1,2}/.test(s)||BBD_PHONE_.test(s)||BBD_QUESTION_START_.test(s)||!BBD_GARA_WORDS_.test(s))return '';
  const own=bbFold_(s).split(/[^a-z0-9&]+/).filter(w=>w.length>=2&&BBD_GENERIC_.indexOf(w)<0);
  return own.length?s.replace(/24h7/g,'24/7'):'';
}
// Địa chỉ: lọc ÂM TÍNH (chỉ chặn rác thật); bảng ĐỊA CHỈ HÀNH CHÍNH quyết tỉnh/phường.
function bbAddrOk_(raw){
  let s=bbNorm_(raw).split(/[·•|\n]/)[0];
  const pm=s.match(BBD_PHONE_);if(pm)s=s.slice(0,pm.index);
  s=s.replace(/[\s,;:\-–]+$/,'').trim();
  if(s.length<2||s.length>120)return '';
  if(/followers|người theo dõi|follow|\b(?:AM|PM)\b|https?:|@|#|!|\?/i.test(s)||/\d{1,2}:\d{2}/.test(s)||BBD_PHONE_.test(s))return '';
  return s;
}
// Dùng cho dọn dữ liệu cũ: true CHỈ khi ô khớp một mẫu rác cụ thể (không dùng lọc dương).
function bbCellJunk_(s){
  const t=bbNorm_(s);if(!t)return false;
  return BBD_PHONE_.test(t)||/followers|người theo dõi|follow\b|\b(?:AM|PM)\b|https?:|[?!]|\d{1,2}:\d{2}/i.test(t)||BBD_QUESTION_START_.test(t)||t.length>80;
}
function bbAddrJunk_(s){return bbCellJunk_(s);}
function bbGaraJunk_(s){const t=bbNorm_(s);if(!t)return false;return bbCellJunk_(t)||/\s(?:with|cùng với)\s/i.test(t)||/(?:^|\s)\d{1,2}\/\d{1,2}(?!\d)/.test(t.replace(/24\/7/g,''))||t.split(/\s+/).length>10||t.length>60;}
// Chỉ coi là nhãn rác khi khớp danh sách (tên chữ không-Latin vẫn hợp lệ); rỗng cũng không dùng được làm tên.
function bbJunkName_(name){const f=bbFold_(name);return !f||/^(?:online status indicator|status indicator|active now|active|online|offline|dang hoat dong|hoat dong .* truoc|active .* ago|verified account|tai khoan da xac minh|da xac minh|profile picture|anh dai dien)$/.test(f);}
// Link vanity = facebook.com/<tên> (người thật). Link nhóm /groups/../user/.., profile.php?id=, /people/… không phải vanity.
function bbVanityUrl_(url){const m=String(url||'').match(/^https?:\/\/(?:www\.|m\.|web\.|mbasic\.)?facebook\.com\/([^\/?#]+)\/?(?:[?#].*)?$/i);if(!m)return false;const seg=m[1].toLowerCase();return /^[a-z\d._-]+$/.test(seg)&&!/^\d+$/.test(seg)&&seg!=='profile.php'&&!['groups','people','pages','share','watch','reel','stories'].includes(seg);}
// Bí danh nhóm TínhTừDanhTừ+số chỉ là ẩn danh khi link không phải vanity (hoặc không có link); danh sách cũ không phụ thuộc link.
function bbAnonName_(name,url){const s=String(name||'').replace(/\s+/g,' ').trim();return /^(người tham gia ẩn danh|thành viên ẩn danh|người dùng ẩn danh|ẩn danh|anonymous( participant| member| user)?|người dùng facebook|facebook user)$/i.test(s)||(/^[A-Z][a-z]+(?:[A-Z][a-z]+)+\d{2,5}$/.test(s)&&!(url&&bbVanityUrl_(url)));}
function doPost(e){
  let reply;
  try{
    if(!e||!e.postData||String(e.postData.contents||'').length>400000)throw Error('Yêu cầu không hợp lệ.');
    const body=JSON.parse(e.postData.contents),secret=PropertiesService.getScriptProperties().getProperty('BBORG_DESKTOP_TOKEN');
    if(!secret||secret.length<32||!bbDesktopSecretEqual_(String(body.authToken||''),secret))throw Error('Kết nối chưa được xác thực.');
    bb8Owner();if(PropertiesService.getScriptProperties().getProperty('BBORG_DESKTOP_READY')!=='8.6')throw Error('Chạy bonbonDesktopCheck với runtime 8.6 và bật API Sheets trước.');
    const ss=SpreadsheetApp.openById(BB8.sourceId);
    const lock=LockService.getScriptLock();if(!lock.tryLock(8000))throw Error('Kết nối đang bận; thử lại sau.');try{reply=bbDesktopWeb_(ss,body);}finally{lock.releaseLock();}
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
function bbDesktopPostDate_(value,tz,row){
  if(value==null||value==='')return {date:null,dateError:'Dòng '+row+': thiếu ngày đăng (cột A).'};
  if(value instanceof Date||Object.prototype.toString.call(value)==='[object Date]'){
    if(isNaN(value.getTime()))return {date:null,dateError:'Dòng '+row+': ngày đăng cột A không hợp lệ.'};
    return {date:Utilities.formatDate(value,tz,'yyyy-MM-dd')};
  }
  if(typeof value==='number'){
    if(!isFinite(value)||value<36526||value>109573)return {date:null,dateError:'Dòng '+row+': số ngày cột A không hợp lệ.'};
    const d=new Date(Math.round((Math.floor(value)-25569)*86400000));
    const yyyy=d.getUTCFullYear(),mm=String(d.getUTCMonth()+1).padStart(2,'0'),dd=String(d.getUTCDate()).padStart(2,'0');
    return {date:yyyy+'-'+mm+'-'+dd};
  }
  if(typeof value==='string'){
    const s=bb7Text(value);
    if(!s)return {date:null,dateError:'Dòng '+row+': thiếu ngày đăng (cột A).'};
    const m=s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
    if(!m)return {date:null,dateError:'Dòng '+row+': ngày đăng cột A không đúng định dạng dd/MM/yyyy ('+s.slice(0,40)+').'};
    const day=Number(m[1]),month=Number(m[2]),year=Number(m[3]);
    if(m[4]!==undefined){const hh=Number(m[4]),mi=Number(m[5]),ss=m[6]!==undefined?Number(m[6]):0;if(hh>23||mi>59||ss>59)return {date:null,dateError:'Dòng '+row+': giờ đăng cột A không hợp lệ ('+s.slice(0,40)+').'};}
    const check=new Date(Date.UTC(year,month-1,day));
    if(year<2000||year>2100||check.getUTCFullYear()!==year||check.getUTCMonth()!==month-1||check.getUTCDate()!==day)return {date:null,dateError:'Dòng '+row+': ngày đăng cột A không tồn tại ('+s.slice(0,40)+').'};
    return {date:String(year)+'-'+String(month).padStart(2,'0')+'-'+String(day).padStart(2,'0')};
  }
  return {date:null,dateError:'Dòng '+row+': ngày đăng cột A không hợp lệ.'};
}
function bbDesktopPosts_(ss){
  const sheet=ss.getSheetByName(BB8.post),count=bb82PostEnd(sheet)-1;if(count<1)return [];
  const tz=ss.getSpreadsheetTimeZone(),owners=bbDesktopOwners_(sheet,count),rows=sheet.getRange(2,1,count,14).getValues(),notes=sheet.getRange(2,3,count,1).getNotes(),result=[],seen=new Set();
  rows.forEach((v,i)=>{if(!v[2])return;const id=bb8KeyNote(notes[i][0],'POST');if(!id||id!==v[10]||!v[11])throw Error('Post dòng '+(i+2)+' chưa có mã/nhãn hợp lệ. Chạy đối soát Organic trước.');if(seen.has(id))throw Error('Trùng mã Post.');seen.add(id);const parsed=bbDesktopPostDate_(v[0],tz,i+2);const item={row:i+2,id,url:String(v[2]),label:String(v[11]),accountName:bb7Text(v[4]),ownerUrl:owners.get(bb7Key(v[4]))||'',date:parsed.date};if(parsed.dateError)item.dateError=parsed.dateError;result.push(item);});return result;
}
function bbDesktopOwners_(sheet,count){
  const range=sheet.getRange(2,5,count,1),names=range.getDisplayValues(),rich=typeof range.getRichTextValues==='function'?range.getRichTextValues():[],found=new Map();
  for(let i=0;i<count;i++){const name=bb7Key(names[i][0]),text=rich[i]&&rich[i][0];if(!name||!text)continue;
    const urls=new Set();const full=text.getLinkUrl();if(full)urls.add(full);if(typeof text.getRuns==='function')text.getRuns().forEach(run=>{const url=run.getLinkUrl();if(url)urls.add(url);});
    for(const url of urls){const key=bbDesktopProfile_(url);if(!key)continue;if(!found.has(name))found.set(name,new Map());found.get(name).set(key,url);}
  }
  const result=new Map();found.forEach((urls,name)=>{if(urls.size===1)result.set(name,[...urls.values()][0]);});return result;
}
// Chuẩn hoá tên để so lỏng: bỏ hậu tố trong ngoặc, bỏ dấu, không phân biệt hoa thường, gộp khoảng trắng.
function bbSeedingNameKey_(s){
  const t=bb7Text(s).replace(/[(（\[][^)）\]]*[)）\]]/g,' ');
  return bbAddrFold_(t).replace(/[^a-z0-9]+/g,' ').replace(/\s+/g,' ').trim();
}
function bbDesktopSeeding_(ss){
  const sh=ss.getSheetByName('LOAI_TRU_SEEDING');
  if(!sh||sh.getLastRow()<2)return {keys:new Set(),names:new Set(),entries:[],warnings:[],rows:[]};
  const count=sh.getLastRow()-1,vals=sh.getRange(2,1,count,2).getDisplayValues();
  const rangeB=sh.getRange(2,2,count,1),rich=typeof rangeB.getRichTextValues==='function'?rangeB.getRichTextValues():[];
  const keys=new Set(),names=new Set(),entries=[],warnings=[],rows=[];
  for(let i=0;i<count;i++){
    const name=bb7Text(vals[i][0]),disp=bb7Text(vals[i][1]),text=rich[i]&&rich[i][0];
    const norm=bbSeedingNameKey_(name);if(norm)names.add(norm);
    const urls=new Set();if(disp)urls.add(disp);
    if(text){const full=text.getLinkUrl();if(full)urls.add(full);if(typeof text.getRuns==='function')text.getRuns().forEach(run=>{const url=run.getLinkUrl();if(url)urls.add(url);});}
    const found=[];for(const url of urls){const k=bbDesktopProfile_(url);if(k&&!found.includes(k))found.push(k);}
    if(norm)entries.push({row:i+2,name,norm,keys:found.slice()});
    if(found.length){found.forEach(key=>{keys.add(key);rows.push({row:i+2,name,key});});}
    else if(name||disp||urls.size){warnings.push('Dòng '+(i+2)+(name?' ('+name+')':'')+': không đọc được link Facebook.');}
  }
  return {keys,names,entries,warnings,rows};
}
function bbDesktopPhones_(value){
  if(value==null)return [];if(!Array.isArray(value)||value.length>20)throw Error('Danh sách SĐT chưa hợp lệ.');
  const out=[];for(const x of value){if(typeof x!=='string'||!/^(?:0[35789]\d{8}|02\d{9})$/.test(x))throw Error('SĐT thu thập chưa hợp lệ.');if(!out.includes(x))out.push(x);}return out;
}
// ---------- 0.3+: chữ tự do từ trang cá nhân
function bbDesktopText_(v,max){
  if(v==null||v==='')return '';if(typeof v!=='string')throw Error('Thông tin gara chưa hợp lệ.');
  let s=v.normalize('NFC').replace(/[\u0000-\u001f​-‏‪-‮⁠-⁯﻿]/g,' ').replace(/\s+/g,' ').trim().slice(0,max);
  return s.replace(/^[=+\-@]+/,'').trim(); // chống công thức trong Sheet
}
function bbDesktopGaraName_(v){
  let s=bbDesktopText_(v,120);if(!s)return '';
  s=s.split(/\s[-–—|•·]\s|\s\|\s|\|/)[0];
  s=s.replace(/\s+(chuyên|chuyen|nhận|nhan|hotline|sđt|sdt|liên hệ|lien he|đ\/c|địa chỉ)\b.*$/i,'').replace(/[\s,.;:!]+$/,'').trim();
  return bbGaraOk_(s.slice(0,80));
}
// ---------- 0.3+: địa chỉ theo tab ĐỊA CHỈ HÀNH CHÍNH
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
  const out={street:'',ward:'',province:''};const s=bbAddrOk_(bbDesktopText_(text,200));if(!s)return out;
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
// ---------- 0.6+ (14/12/2026): chép kết quả quét trang cá nhân giữa các dòng cùng authorKey; bổ sung dữ liệu cũ; phân loại lại
const BBD_LOCK_KEYS_=['tx','updateTx','quickFill'];
const BBD_BOSUNG_BATCH_=60;
function bbValidPhone_(x){return /^(?:0[35789]\d{8}|02\d{9})$/.test(String(x||''));}
// Nhãn "Gara – Tên: X" mà X bị bộ lọc tên gara loại => nhãn rác.
// Câu văn bị nhận nhầm là tên (động từ/liên từ tiếng Việt, "tại nhà"): bbGaraOk_ một mình chưa chặn hết.
const BBD_SENTENCE_=/(?:^| )(?:tai nha|roi|bang khan|ma khong)(?: |$)/;
function bbLabelJunk_(label){const m=bb7Text(label).match(/^Gara – Tên:\s*(.*)$/);return !!m&&(!bbGaraOk_(m[1])||BBD_SENTENCE_.test(bbFold_(m[1])));}
function bbCleanLabel_(label){const t=bb7Text(label);return bbLabelJunk_(t)?'Gara':t;}
// Gắn cột Y (nhãn) vào từng record: r.y
function bbAttachY_(raw){
  const last=raw.raw.getLastRow(),vals=last>=2?raw.raw.getRange(2,25,last-1,1).getValues():[];
  raw.records.forEach(r=>{r.y=bb7Text((vals[r.row-2]||[''])[0]);});
}
function bbScanIndex_(records){const m=new Map();for(const r of records){const o=r.snap&&r.snap.commentImport;if(!o||!o.authorKey||o.profileScanned!==true)continue;if(!m.has(o.authorKey))m.set(o.authorKey,[]);m.get(o.authorKey).push(r);}return m;}
// Chép kết quả quét từ các dòng nguồn (cùng authorKey, profileScanned) sang dòng đích t={row,v,y}. Chỉ trả các ô đích đang trống. Chưa xét khoá bàn giao/công thức (người gọi lo).
// Trả {cells:{cột1based:giá trị},from:số dòng nguồn} hoặc null.
function bbScanCopy_(t,sources){
  const infos=(sources||[]).filter(s=>s!==t&&s.row!==t.row&&s.snap&&s.snap.commentImport&&s.snap.commentImport.profileScanned===true).map(s=>({s,ph:bb7Phones(s.v[5]).filter(bbValidPhone_),g:bbGaraOk_(bb7Text(s.v[6])),st:bbAddrOk_(bb7Text(s.v[7])),wd:bbAddrJunk_(bb7Text(s.v[8]))?'':bb7Text(s.v[8]),pv:bbAddrJunk_(bb7Text(s.v[9]))?'':bb7Text(s.v[9]),y:bb7Text(s.y),d:bb7Text(s.v[3])}));
  // Chỉ coi là "đã quét thật" khi dòng nguồn có dấu vết kết quả (dòng bị bỏ qua quét cũng mang cờ profileScanned nhưng trống trơn).
  const real=infos.filter(i=>i.ph.length||i.g||i.st||i.wd||i.pv||i.y||i.d);
  if(!real.length)return null;
  const cells={},tp=bb7Phones(t.v[5]).filter(bbValidPhone_);let phones=tp;
  if(!bb7Text(t.v[5])){const i=real.find(x=>x.ph.length);if(i){phones=i.ph;cells[6]=i.ph.join('\n');}}
  if(!bb7Text(t.v[6])){const i=real.find(x=>x.g);if(i)cells[7]=i.g;}
  if(!bb7Text(t.v[7])){const i=real.find(x=>x.st);if(i)cells[8]=i.st;}
  if(!bb7Text(t.v[8])){const i=real.find(x=>x.wd);if(i)cells[9]=i.wd;}
  if(!bb7Text(t.v[9])){const i=real.find(x=>x.pv);if(i)cells[10]=i.pv;}
  if(!bb7Text(t.v[3])){
    if(phones.length)cells[4]='Có';
    else if(!bb7Text(t.v[6])&&!cells[7]&&!bb7Text(t.v[7])&&!cells[8]&&!bb7Text(t.v[8])&&!cells[9]&&!bb7Text(t.v[9])&&!cells[10])cells[4]=BBD_REPLY_NODATA_;
  }
  if(phones.length&&!bb7Text(t.v[10]))cells[11]='Done';
  if(!bb7Text(t.y)){const i=real.find(x=>x.y&&!bbLabelJunk_(x.y));if(i)cells[25]=i.y;}
  return Object.keys(cells).length?{cells,from:real[0].s.row}:null;
}
// Việc 1: người gửi kèm cờ skipped_scan => bổ sung dữ liệu từ dòng đã quét ở bài khác (chỉ điền chỗ trống của p).
function bbEnrichSkipped_(p,sources,exceptRow){
  const t={row:-1,v:Array(24).fill(''),y:p.label||''};
  t.v[3]=p.reply||'';t.v[5]=p.phones.join('\n');t.v[6]=p.gara||'';t.v[7]=p.addr.street||'';t.v[8]=p.addr.ward||'';t.v[9]=p.addr.province||'';t.v[10]=p.phones.length?'Done':'';
  const cp=bbScanCopy_(t,(sources||[]).filter(s=>s.row!==exceptRow));if(!cp)return false;
  const c=cp.cells;
  if(c[6])p.phones=c[6].split('\n');if(c[7])p.gara=c[7];if(c[8])p.addr.street=c[8];if(c[9])p.addr.ward=c[9];if(c[10])p.addr.province=c[10];if(c[4])p.reply=c[4];if(c[25])p.label=c[25];
  p.copiedFrom=cp.from;return true;
}
function bbDesktopPlan_(ss,body){
  const post=bbDesktopPosts_(ss).find(p=>p.id===body.postId);if(!post||post.url.trim()!==String(body.postUrl||'').trim())throw Error('Post đã đổi hoặc chưa khớp danh sách. Tải lại bài.');
  const owner=bbDesktopProfile_(body.ownerUrl);if(!owner)throw Error('Cần link hồ sơ người đăng bài để loại khỏi kết quả.');
  if(!Array.isArray(body.people)||body.people.length<1||body.people.length>300)throw Error('Mỗi lượt cần 1–300 người.');
  const seeding=bbDesktopSeeding_(ss),table=bbAddrTable_(ss),incoming=[],seen=new Set();let seedingSkipped=0,nameRejected=0,anonSkipped=0,handoverSkipped=0;
  for(const p of body.people){const name=bb7Text(p.name),key=bbDesktopProfile_(p.profile_url);if(!name||name.length>200||String(p.profile_url||'').length>2048||!key||key.length>200||key!==p.author_key)throw Error('Tên hoặc mã người bình luận chưa hợp lệ.');if(p.skipped_scan!==undefined&&typeof p.skipped_scan!=='boolean')throw Error('Cờ skipped_scan chưa hợp lệ.');if(key===owner||seen.has(key))continue;if(bbJunkName_(name)){nameRejected++;continue;}let shown=name;if(bbAnonName_(name,p.profile_url)){const ph=bbDesktopPhones_(p.phones);if(!ph.length){anonSkipped++;continue;}shown='Ẩn danh ('+ph[0]+')';}seen.add(key);if(seeding.keys.has(key)){seedingSkipped++;continue;}
    const lbl=bbDesktopText_(p.gara_label,20),why=bbDesktopText_(p.gara_reason,150),label=['Gara','Có thể','Không phải'].includes(lbl)?bbCleanLabel_(lbl+(why?' – '+why:'')):'';const gara=bbDesktopGaraName_(p.gara_name),addr=bbAddrParse_(table,p.address),phones=bbDesktopPhones_(p.phones),scanned=p.scanned===true||p.locked===true,skippedScan=p.skipped_scan===true;
    const reply=phones.length?'Có':(scanned&&!gara&&!addr.street&&!addr.ward&&!addr.province?BBD_REPLY_NODATA_:'');
    incoming.push({name:shown,key,url:p.profile_url,phones,gara,addr,reply,label,lbl,why,scanned,skippedScan,locked:p.locked===true,rawAddress:bbAddrOk_(bbDesktopText_(p.address,200))});}
  const raw=bb82ReadRaw(ss),existing=new Map(),manual=new Map();
  for(const r of raw.records){const origin=r.snap.commentImport;if(origin){if(!origin.postId||!origin.authorKey)throw Error('Dấu nguồn bình luận thiếu thông tin; chưa nhập thêm.');if(origin.postId===post.id){if(existing.has(origin.authorKey))throw Error('Trùng định danh Facebook trong cùng Post; cần đối chiếu.');existing.set(origin.authorKey,r);}}
    else if(r.v[17]===post.id||bb7Text(r.v[1])===bb7Text(post.label)){const name=bb7Key(r.v[2]);if(name){if(!manual.has(name))manual.set(name,[]);manual.get(name).push(r.row);}}}
  let copiedFromScanned=0;const skippedPeople=incoming.filter(p=>p.skippedScan&&!p.scanned);
  if(skippedPeople.length){bbAttachY_(raw);const idx=bbScanIndex_(raw.records);for(const p of skippedPeople)if(bbEnrichSkipped_(p,idx.get(p.key),existing.has(p.key)?existing.get(p.key).row:-1))copiedFromScanned++;}
  const add=[],updates=[],manualReview=[];let existingCount=0;
  for(const p of incoming){
    if(existing.has(p.key)){existingCount++;const r=existing.get(p.key);if(r.v[12]===true)continue;
      const fx=raw.raw.getRange(r.row,4,1,8).getFormulas()[0];// D..K
      if(fx.some(Boolean)){manualReview.push({name:p.name,rows:[r.row],reason:'Ô liên hệ có công thức; chưa ghi đè.'});continue;}
      // 0.6: dòng đang bàn giao (snap.tx/updateTx/quickFill PREPARED) hoặc đã có mã MKT (cột S) mà chưa đồng bộ xong thì KHÔNG ghi ô liên hệ
      // (tránh runtime báo "Thông tin nguồn đã đổi sau PREPARED"). Chỉ dòng đã COMMITTED + có baseline + đồng bộ hai chiều bật mới để luồng đồng bộ runtime xử lý.
      const sn=r.snap||{},pending=['tx','updateTx','quickFill'].some(k=>sn[k]&&sn[k].state==='PREPARED'),linked=!!bb7Text(r.v[18]),syncOk=!!(sn.tx&&sn.tx.state==='COMMITTED'&&sn.baseline&&bb81Enabled()),lockContact=pending||(linked&&!syncOk);
      if(lockContact)handoverSkipped++;
      const cells={};if(!lockContact&&bbJunkName_(r.v[2])&&!bbJunkName_(p.name)&&!bb7Text(r.v[18]))cells[3]=p.name;const old=bb7Phones(r.v[5]),extra=lockContact?[]:p.phones.filter(x=>!old.includes(x));
      if(extra.length){if(bb7Text(r.v[5])&&!old.length){manualReview.push({name:p.name,rows:[r.row],reason:'Ô SĐT hiện có nội dung chưa nhận diện được; chưa ghi đè.'});continue;}cells[6]=[...old,...extra].join('\n');}
      const hasPhone=old.length+extra.length>0;
      if(!lockContact){
      if(!bb7Text(r.v[6])&&p.gara)cells[7]=p.gara;
      if(!bb7Text(r.v[7])&&p.addr.street)cells[8]=p.addr.street;
      if(!bb7Text(r.v[8])&&p.addr.ward)cells[9]=p.addr.ward;
      if(!bb7Text(r.v[9])&&p.addr.province)cells[10]=p.addr.province;
      const reply=hasPhone?'Có':(p.reply===BBD_REPLY_NODATA_&&[6,7,8,9].some(i=>bb7Text(r.v[i]))?'':p.reply);if(!bb7Text(r.v[3])&&reply)cells[4]=reply;
      if(!bb7Text(r.v[10])&&hasPhone)cells[11]='Done';
      }
      if(p.label&&!bb7Text(raw.raw.getRange(r.row,25).getValue()))cells[25]=p.label;
      const ci=r.snap.commentImport;
      if((p.scanned||p.locked||p.skippedScan)&&(ci.profileScanned!==true||(p.locked&&ci.locked!==true))){const snap=JSON.parse(JSON.stringify(r.snap));snap.commentImport.profileScanned=true;if(p.locked)snap.commentImport.locked=true;cells[24]=bb8Json(snap);}
      if(Object.keys(cells).length)updates.push({row:r.row,id:r.v[15],before:r.v.slice(3,11),cells,nameBefore:r.v[2]});
      continue;}
    if(manual.has(bb7Key(p.name))){manualReview.push({name:p.name,rows:manual.get(bb7Key(p.name))});continue;}
    add.push(p);}
  return {post,raw,add,updates,incoming,manualReview,existingCount,seedingSkipped,nameRejected,anonSkipped,handoverSkipped,copiedFromScanned};
}
function bbDesktopMissing_(ss,body){
  const post=bbDesktopPosts_(ss).find(p=>p.id===body.postId);if(!post)throw Error('Không tìm thấy Post.');
  const seeding=bbDesktopSeeding_(ss),raw=bb82ReadRaw(ss),people=[];
  for(const r of raw.records){const o=r.snap.commentImport;if(!o||o.postId!==post.id||r.v[12]===true||bb7Phones(r.v[5]).length||bb7Text(r.v[5]))continue;if(!o.profileUrl||bbDesktopProfile_(o.profileUrl)!==o.authorKey||seeding.keys.has(o.authorKey))continue;people.push({name:bb7Text(r.v[2]),profile_url:o.profileUrl,author_key:o.authorKey,hasGara:!!bb7Text(r.v[6])});if(people.length>=100)break;}
  return {ok:true,people};
}
function bbDesktopKnownAuthors_(ss,body){
  const post=bbDesktopPosts_(ss).find(p=>p.id===body.postId);if(!post)throw Error('Không tìm thấy Post.');
  const skipAnywhere=body.skipAnywhere===true,raw=bb82ReadRaw(ss),keys=new Set(),pending=new Set(),scannedAnywhere=new Set();
  for(const r of raw.records){
    const o=r.snap&&r.snap.commentImport;if(!o||!o.authorKey)continue;
    if(skipAnywhere&&o.postId!==post.id)continue;
    const isDone=o.profileScanned===true||!!bb7Text(r.v[5]);
    if(!skipAnywhere&&isDone&&scannedAnywhere.size<20000)scannedAnywhere.add(o.authorKey);
    if(o.postId===post.id){
      if(isDone){if(keys.size<5000)keys.add(o.authorKey);}
      else if(pending.size<5000)pending.add(o.authorKey);
    }
  }
  for(const k of keys)pending.delete(k);
  const list=[...keys];
  return {ok:true,keys:list,pending:[...pending],scannedAnywhere:[...scannedAnywhere],count:list.length};
}
function bbDesktopAction_(ss,body){
  if(body.action==='listPosts'){const seeding=bbDesktopSeeding_(ss);return {ok:true,version:'0.6',runtime:BB8.version,posts:bbDesktopPosts_(ss),excluded:[...seeding.keys],excludedWarnings:seeding.warnings};}
  if(body.action==='missingPhones')return bbDesktopMissing_(ss,body);
  if(body.action==='knownAuthors')return bbDesktopKnownAuthors_(ss,body);
  if(body.action==='needClassify')return bbNeedClassify_(ss);
  if(body.action==='classify')return bbClassifyApply_(ss,body);
  if(!['preview','import'].includes(body.action))throw Error('Hành động chưa hỗ trợ.');
  const plan=bbDesktopPlan_(ss,body),summary={ok:true,newCount:plan.add.length,phoneUpdates:plan.updates.filter(u=>u.cells[6]).length,rowUpdates:plan.updates.length,existingCount:plan.existingCount,seedingSkipped:plan.seedingSkipped,nameRejected:plan.nameRejected,anonSkipped:plan.anonSkipped,handoverSkipped:plan.handoverSkipped,copiedFromScanned:plan.copiedFromScanned,nameFixes:plan.updates.filter(u=>u.cells[3]).length,manualReview:plan.manualReview};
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
    const rid=bb8Id('R'),values=Array.from({length:25},()=>({})),snap={v:1,postLabel:plan.post.label,postID:plan.post.id,commentImport:{postId:plan.post.id,authorKey:p.key,profileUrl:p.url,collectedAt:now.toISOString(),version:'desktop-0.5',profileScanned:p.scanned||p.skippedScan,locked:p.locked,rawAddress:p.rawAddress}};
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
    if(bb8KeyNote(raw.getRange(u.row,3).getNote(),'RAW')!==u.id)throw Error('Dòng vừa thay đổi; đối soát lại trước khi bổ sung. Chạy Đối soát Organic trong Sheet rồi chạy lại.');
    if(raw.getRange(u.row,16).getValue()!==u.id)throw Error('Thứ tự dòng Organic vừa thay đổi; đối soát lại trước khi bổ sung. Chạy Đối soát Organic trong Sheet rồi chạy lại.');
    if(u.cells[3]&&(bb7Text(raw.getRange(u.row,3).getValue())!==bb7Text(u.nameBefore)||bb7Text(raw.getRange(u.row,19).getValue())))throw Error('Tên hoặc trạng thái dòng vừa thay đổi; đối soát lại trước khi đổi tên. Chạy Đối soát Organic trong Sheet rồi chạy lại.');
    const now8=raw.getRange(u.row,4,1,8).getValues()[0],fx=raw.getRange(u.row,4,1,8).getFormulas()[0];
    if(fx.some(Boolean)||now8.some((x,i)=>!bb8Same(bb8Value(x),bb8Value(u.before[i]))))throw Error('Ô liên hệ vừa thay đổi; đối soát lại trước khi bổ sung. Chạy Đối soát Organic trong Sheet rồi chạy lại.');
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
function bbDesktopSeedingPlan_(ss){
  const seeding=bbDesktopSeeding_(ss),raw=bb82ReadRaw(ss);
  const matchedRows=[],willDelete=[],skipped=[],nameMatches=[];
  for(const r of raw.records){
    const origin=r.snap&&r.snap.commentImport;
    // Dòng KHÔNG khớp mã seeding (kể cả có commentImport với mã fbid khác link vanity): chỉ đối chiếu theo tên, KHÔNG đưa vào willDelete.
    if(!origin||!origin.authorKey||!seeding.keys.has(origin.authorKey)){const nm=bb7Text(r.v[2]),nk=bbSeedingNameKey_(nm);if(nk&&seeding.names.has(nk)){const item={row:r.row,name:nm,post:bb7Text(r.v[1]),authorKey:(origin&&origin.authorKey)||''};nameMatches.push(item);matchedRows.push({...item,state:'NAME_MATCH_MANUAL'});}continue;}
    const name=bb7Text(r.v[2]),authorKey=origin.authorKey,reasons=[];
    if(bb7Text(r.v[18]))reasons.push('đã sang MKT LEAD ('+bb7Text(r.v[18])+')');
    if(r.v[12]===true)reasons.push('cột M là TRUE');
    if(!r.noteId||!r.v[15]||r.noteId!==r.v[15])reasons.push('thiếu hoặc lệch neo RAW');
    if(reasons.length){
      matchedRows.push({row:r.row,name,authorKey,state:'SKIP_MANUAL'});
      skipped.push({row:r.row,reason:'Cần xử lý tay: '+reasons.join(', ')+'.'});
    }else{
      matchedRows.push({row:r.row,name,authorKey,state:'WILL_DELETE'});
      willDelete.push({row:r.row,name,authorKey,recordId:r.noteId});
    }
  }
  return {raw:raw.raw,seedingKeys:[...seeding.keys],matchedRows,willDelete,skipped,nameMatches};
}
function bonbonSeedingXemTruoc(){
  bb8Owner();
  const ss=SpreadsheetApp.openById(BB8.sourceId),plan=bbDesktopSeedingPlan_(ss);
  const report={seedingKeys:plan.seedingKeys,matchedRows:plan.matchedRows,willDelete:plan.willDelete,skipped:plan.skipped,nameMatches:plan.nameMatches};
  console.log(JSON.stringify(report));
  return report;
}
// Chạy tay, chỉ đọc: vì sao tên seeding không khớp dòng nào trong MKT LEAD_ORGANIC.
function bonbonSeedingChanDoan(){
  bb8Owner();
  const ss=SpreadsheetApp.openById(BB8.sourceId),seeding=bbDesktopSeeding_(ss),raw=bb82ReadRaw(ss);
  const recs=raw.records.map(r=>{const o=r.snap&&r.snap.commentImport,name=bb7Text(r.v[2]);return {row:r.row,name,norm:bbSeedingNameKey_(name),words:bbSeedingNameKey_(name).split(' ').filter(w=>w.length>=2),authorKey:(o&&o.authorKey)||'',post:bb7Text(r.v[1])};}).filter(x=>x.norm);
  const byKey=new Map();recs.forEach(x=>{if(x.authorKey)byKey.set(x.authorKey,x.row);});
  console.log(JSON.stringify({seedingRows:seeding.entries.length,seedingKeys:seeding.keys.size,organicRows:recs.length,organicRowsCoMaFacebook:recs.filter(x=>x.authorKey).length,canhBao:seeding.warnings}));
  for(const e of seeding.entries){
    const ws=e.norm.split(' ').filter(w=>w.length>=2);
    const cands=recs.map(x=>{const shared=ws.filter(w=>x.words.includes(w)).length,contain=x.norm.includes(e.norm)||e.norm.includes(x.norm);return {x,score:shared+(contain?2:0),shared,contain};})
      .filter(c=>c.contain||c.shared>=2).sort((a,b)=>b.score-a.score).slice(0,5)
      .map(c=>({row:c.x.row,name:c.x.name,authorKey:c.x.authorKey,post:c.x.post,chungTu:c.shared,chuaNhau:c.contain}));
    console.log(JSON.stringify({seedingRow:e.row,ten:e.name,tenChuanHoa:e.norm,ma:e.keys,maCoTrongOrganic:e.keys.map(k=>byKey.has(k)?byKey.get(k):false),tenKhopChinhXac:recs.filter(x=>x.norm===e.norm).map(x=>x.row),gan:cands}));
  }
}
function bonbonSeedingXoa(){
  bb8Owner();
  const ss=SpreadsheetApp.openById(BB8.sourceId),lock=LockService.getDocumentLock();
  if(!lock.tryLock(5000))throw Error('Đang có lượt xử lý khác; thử lại sau.');
  const deleted=[],skipped=[],report={seedingKeys:[],matchedRows:[],willDelete:[],deleted,skipped};
  try{
    const plan=bbDesktopSeedingPlan_(ss),raw=plan.raw,targets=[...plan.willDelete].sort((a,b)=>b.row-a.row);
    report.seedingKeys=plan.seedingKeys;report.matchedRows=plan.matchedRows;report.willDelete=plan.willDelete;
    skipped.push(...plan.skipped);
    for(const t of targets){
      try{
        const noteC=raw.getRange(t.row,3).getNote(),rowVals=raw.getRange(t.row,1,1,24).getValues()[0];
        const snap=bb8Snapshot(rowVals[23]),origin=snap.commentImport;
        if(bb8KeyNote(noteC,'RAW')!==t.recordId||rowVals[15]!==t.recordId||!origin||origin.authorKey!==t.authorKey||bb7Text(rowVals[18])!==''||rowVals[12]===true){
          skipped.push({row:t.row,reason:'Cần xử lý tay: dòng vừa thay đổi trước khi xoá.'});
          continue;
        }
        raw.deleteRow(t.row);
        deleted.push(t);
      }catch(e){
        skipped.push({row:t.row,reason:'Lỗi khi xoá dòng: '+String(e&&e.message||e).slice(0,300)});
      }
    }
    SpreadsheetApp.flush();
    return report;
  }finally{
    try{console.log(JSON.stringify(report));}finally{lock.releaseLock();}
  }
}
// ===================== 0.5: dọn dữ liệu cũ (chạy tay trong Apps Script; mỗi hàm ghi có bản XemTruoc chỉ log) =====================
// Cột MKT LEAD_ORGANIC (1-based): C=3 tên, F=6 SĐT, G=7 Tên Gara, H=8 Địa Chỉ, I=9 Phường, J=10 Tỉnh Thành, M=13 (TRUE = đã xử lý), P=16 mã bản ghi, S=19 đã sang MKT LEAD, X=24 snapshot.
function bbRowManual_(r){
  const reasons=[];
  if(bb7Text(r.v[18]))reasons.push('đã sang MKT LEAD ('+bb7Text(r.v[18])+')');
  if(r.v[12]===true)reasons.push('cột M là TRUE');
  if(!r.noteId||!r.v[15]||r.noteId!==r.v[15])reasons.push('thiếu hoặc lệch neo RAW');
  return reasons;
}
function bbHasImport_(r){return !!(r.snap&&r.snap.commentImport);}
function bbDonRacPlan_(ss){
  const raw=bb82ReadRaw(ss),willClear=[],manual=[];
  for(const r of raw.records){
    if(!bbHasImport_(r))continue; // chỉ ô có nguồn tiện ích
    const before={7:bb7Text(r.v[6]),8:bb7Text(r.v[7]),9:bb7Text(r.v[8]),10:bb7Text(r.v[9])},cols=[];
    if(before[7]&&bbGaraJunk_(before[7]))cols.push(7);
    for(const c of [8,9,10])if(before[c]&&bbAddrJunk_(before[c]))cols.push(c);
    if(!cols.length)continue;
    const reasons=bbRowManual_(r);
    if(reasons.length){manual.push({row:r.row,name:bb7Text(r.v[2]),reason:'Cần xử lý tay: '+reasons.join(', ')+'.',cols});continue;}
    willClear.push({row:r.row,recordId:r.noteId,name:bb7Text(r.v[2]),cols,before});
  }
  return {raw:raw.raw,willClear,manual,nhanYCanRaSoat:willClear.filter(t=>t.cols.includes(7)).map(t=>t.row)};
}
function bonbonDonRacXemTruoc(){
  bb8Owner();
  const plan=bbDonRacPlan_(SpreadsheetApp.openById(BB8.sourceId)),report={willClear:plan.willClear,manual:plan.manual,nhanYCanRaSoat:plan.nhanYCanRaSoat};
  console.log(JSON.stringify(report));return report;
}
function bonbonDonRac(){
  bb8Owner();
  const ss=SpreadsheetApp.openById(BB8.sourceId),lock=LockService.getDocumentLock();
  if(!lock.tryLock(5000))throw Error('Đang có lượt xử lý khác; thử lại sau.');
  const cleared=[],skipped=[],report={cleared,skipped,manual:[],nhanYCanRaSoat:[]};
  try{
    const plan=bbDonRacPlan_(ss),raw=plan.raw;report.manual=plan.manual;report.nhanYCanRaSoat=plan.nhanYCanRaSoat;
    for(const t of plan.willClear){
      try{
        const rowVals=raw.getRange(t.row,1,1,24).getValues()[0],fx=raw.getRange(t.row,7,1,4).getFormulas()[0];
        if(bb8KeyNote(raw.getRange(t.row,3).getNote(),'RAW')!==t.recordId||rowVals[15]!==t.recordId||bb7Text(rowVals[18])!==''||rowVals[12]===true){skipped.push({row:t.row,reason:'Cần xử lý tay: dòng vừa thay đổi trước khi dọn.'});continue;}
        if(t.cols.some(c=>bb7Text(rowVals[c-1])!==t.before[c]||fx[c-7])){skipped.push({row:t.row,reason:'Cần xử lý tay: ô vừa được sửa hoặc có công thức; chưa xoá.'});continue;}
        for(const c of t.cols)raw.getRange(t.row,c).clearContent();
        cleared.push({row:t.row,name:t.name,cols:t.cols,before:t.before});
      }catch(e){skipped.push({row:t.row,reason:'Lỗi khi dọn dòng: '+String(e&&e.message||e).slice(0,300)});}
    }
    SpreadsheetApp.flush();
    return report;
  }finally{try{console.log(JSON.stringify(report));}finally{lock.releaseLock();}}
}
function bbAnDanhPlan_(ss){
  const raw=bb82ReadRaw(ss),willDelete=[],manual=[],last=raw.raw.getLastRow(),labels=last>=2?raw.raw.getRange(2,25,last-1,1).getValues():[];
  for(const r of raw.records){
    const name=bb7Text(r.v[2]),origin=r.snap&&r.snap.commentImport;
    if(!bbAnonName_(name,origin&&origin.profileUrl)||bb7Text(r.v[5])||bb7Phones(r.v[5]).length)continue;
    const reasons=bbRowManual_(r),label=bb7Text((labels[r.row-2]||[''])[0]);
    if(!origin)reasons.push('không có dấu nguồn tiện ích (dòng nhập tay)');
    for(const [i,n] of [[3,'D'],[6,'G'],[7,'H'],[8,'I'],[9,'J'],[10,'K']])if(bb7Text(r.v[i]))reasons.push('cột '+n+' có dữ liệu');
    if(label)reasons.push('cột Y có nhãn');
    if(reasons.length)manual.push({row:r.row,name,reason:'Cần xử lý tay: '+reasons.join(', ')+'.'});
    else willDelete.push({row:r.row,name,recordId:r.noteId});
  }
  return {raw:raw.raw,willDelete,manual};
}
function bonbonAnDanhXemTruoc(){
  bb8Owner();
  const plan=bbAnDanhPlan_(SpreadsheetApp.openById(BB8.sourceId)),report={willDelete:plan.willDelete,manual:plan.manual};
  console.log(JSON.stringify(report));return report;
}
function bonbonAnDanhXoa(){
  bb8Owner();
  const ss=SpreadsheetApp.openById(BB8.sourceId),lock=LockService.getDocumentLock();
  if(!lock.tryLock(5000))throw Error('Đang có lượt xử lý khác; thử lại sau.');
  const deleted=[],skipped=[],report={deleted,skipped,manual:[]};
  try{
    const plan=bbAnDanhPlan_(ss),raw=plan.raw;report.manual=plan.manual;
    for(const t of [...plan.willDelete].sort((a,b)=>b.row-a.row)){
      try{
        const rowVals=raw.getRange(t.row,1,1,24).getValues()[0];
        if(bb8KeyNote(raw.getRange(t.row,3).getNote(),'RAW')!==t.recordId||rowVals[15]!==t.recordId||!bbAnonName_(bb7Text(rowVals[2]),(bb8Snapshot(rowVals[23]).commentImport||{}).profileUrl)||bb7Text(rowVals[5])||[3,6,7,8,9,10].some(i=>bb7Text(rowVals[i]))||bb7Text(raw.getRange(t.row,25).getValue())||bb7Text(rowVals[18])!==''||rowVals[12]===true){skipped.push({row:t.row,reason:'Cần xử lý tay: dòng vừa thay đổi trước khi xoá.'});continue;}
        raw.deleteRow(t.row);deleted.push(t);
      }catch(e){skipped.push({row:t.row,reason:'Lỗi khi xoá dòng: '+String(e&&e.message||e).slice(0,300)});}
    }
    SpreadsheetApp.flush();
    return report;
  }finally{try{console.log(JSON.stringify(report));}finally{lock.releaseLock();}}
}
// Chỉ đọc: dòng tên là nhãn trợ năng ("Online status indicator"…).
function bonbonTenRacXemTruoc(){
  bb8Owner();
  const ss=SpreadsheetApp.openById(BB8.sourceId),raw=bb82ReadRaw(ss),seeding=bbDesktopSeeding_(ss),byKey=new Map();
  for(const r of raw.records){const k=r.snap&&r.snap.commentImport&&r.snap.commentImport.authorKey;if(k&&!bbJunkName_(r.v[2])){if(!byKey.has(k))byKey.set(k,[]);byKey.get(k).push({row:r.row,name:bb7Text(r.v[2])});}}
  const trungVoiDongTenThat=[],canNhapLai=[],thuocSeeding=[];
  for(const r of raw.records){
    if(!bbJunkName_(r.v[2]))continue;
    const k=(r.snap&&r.snap.commentImport&&r.snap.commentImport.authorKey)||'',item={row:r.row,name:bb7Text(r.v[2]),authorKey:k,post:bb7Text(r.v[1]),daSangMKTLead:!!bb7Text(r.v[18])};
    if(k&&seeding.keys.has(k))thuocSeeding.push(item);
    else if(k&&byKey.has(k))trungVoiDongTenThat.push({...item,dongTenThat:byKey.get(k)});
    else canNhapLai.push(item);
  }
  const report={trungVoiDongTenThat,canNhapLai,thuocSeeding};console.log(JSON.stringify(report));return report;
}
// Chỉ đọc: đếm dữ liệu nghi rác để so sánh trước/sau khi dọn.
function bonbonOrganicKiemTra(){
  bb8Owner();
  const ss=SpreadsheetApp.openById(BB8.sourceId),raw=bb82ReadRaw(ss),ex=(a,x)=>{if(a.length<20)a.push(x);};
  const out={tongDong:raw.records.length,anDanhKhongSDT:0,tenRac:0,garaNghiRac:0,diaChiNghiRac:0,daSangMKTLead:0,viDu:{anDanh:[],tenRac:[],gara:[],diaChi:[]}};
  for(const r of raw.records){
    const name=bb7Text(r.v[2]),gara=bb7Text(r.v[6]),street=bb7Text(r.v[7]);
    if(bb7Text(r.v[18]))out.daSangMKTLead++;
    if(bbAnonName_(name,r.snap&&r.snap.commentImport&&r.snap.commentImport.profileUrl)&&!bb7Phones(r.v[5]).length){out.anDanhKhongSDT++;ex(out.viDu.anDanh,{row:r.row,name});}
    if(bbJunkName_(name)){out.tenRac++;ex(out.viDu.tenRac,{row:r.row,name});}
    if(gara&&bbGaraJunk_(gara)){out.garaNghiRac++;ex(out.viDu.gara,{row:r.row,gara});}
    if(street&&bbAddrJunk_(street)){out.diaChiNghiRac++;ex(out.viDu.diaChi,{row:r.row,street});}
  }
  console.log(JSON.stringify(out));return out;
}
function bonbonDesktopCheck(){
  bb8Owner();const ss=SpreadsheetApp.openById(BB8.sourceId),secret=PropertiesService.getScriptProperties().getProperty('BBORG_DESKTOP_TOKEN');
  const result={bridge:'desktop-0.5',runtime:BB8.version,organicEnabled:bb8Enabled(),secretConfigured:!!secret&&secret.length>=32,sheetsApiEnabled:typeof Sheets!=='undefined',postCount:bbDesktopPosts_(ss).length,addressRows:bbAddrTable_(ss).length,seedingCount:bbDesktopSeeding_(ss).keys.size,customerDataChanged:false};if(result.organicEnabled&&result.secretConfigured&&result.sheetsApiEnabled&&BB8.version==='8.6-step5')PropertiesService.getScriptProperties().setProperty('BBORG_DESKTOP_READY','8.6');else PropertiesService.getScriptProperties().deleteProperty('BBORG_DESKTOP_READY');console.log(JSON.stringify(result));return result;
}
// Thử bộ tách địa chỉ trong trình sửa code (không ghi dữ liệu): chạy hàm này rồi xem Nhật ký.
function bonbonThuTachDiaChi(){
  const ss=SpreadsheetApp.openById(BB8.sourceId),t=bbAddrTable_(ss);
  ['Đ/c: 111 Lê Duẩn, Phường Phú Lợi, Cần Thơ','25 Nguyễn Trãi, phường 3, quận 5, TP.HCM','Ngõ 113 Tân Bình, Cẩm Phả, Quảng Ninh','799 Ngô Gia Tự, Long Biên, Hà Nội'].forEach(s=>console.log(s,' → ',JSON.stringify(bbAddrParse_(t,s))));
  ['Gara Minh Phát Auto - chuyên đồng sơn','Rửa xe Phi Long | hotline 09xx'].forEach(s=>console.log(s,' → ',bbDesktopGaraName_(s)));
}

// Web app không có DocumentLock. Web chỉ xếp hàng việc vào ScriptProperties; phần xử lý định kỳ áp dụng từng việc trong DocumentLock.
const BBD_JOB_='BBORG_DESKTOP_JOB_';
function bbDesktopWeb_(ss,body){
  const props=PropertiesService.getScriptProperties();
  if(body.action==='jobStatus'){if(!Array.isArray(body.jobIds)||body.jobIds.length>50)throw Error('Danh sách việc chưa hợp lệ.');return {ok:true,jobs:body.jobIds.map(id=>{if(!/^BBORG_DESKTOP_JOB_[A-Za-z0-9-]+$/.test(id))throw Error('Mã việc chưa hợp lệ.');const v=props.getProperty(id);if(!v)return {id,state:'UNKNOWN'};const j=JSON.parse(v);return {id,state:j.state,result:j.result||null,error:j.error||''};})};}
  if(body.action==='classify'){
    const plan=bbClassifyPlan_(ss,body);if(!plan.updates.length)return {ok:true,queued:false,updated:0,skipped:plan.skipped.length};
    const all=props.getProperties(),backlog=Object.keys(all).filter(k=>k.startsWith(BBD_JOB_)&&!['DONE','ERROR'].includes(JSON.parse(all[k]).state));if(backlog.length>25)throw Error('Còn nhiều lượt đang chờ; đợi đối soát chạy xong trước khi gửi tiếp.');
    const slim=body.people.map(x=>({profile_url:String(x.profile_url||'').slice(0,300),author_key:x.author_key,gara_label:x.gara_label,gara_reason:String(x.gara_reason||'').slice(0,150),gara_name:String(x.gara_name||'').slice(0,100),address:String(x.address||'').slice(0,150),locked:x.locked===true}));
    const jobs=[];let chunk=[];for(const it of slim){const next=[...chunk,it];if(chunk.length&&unescape(encodeURIComponent(JSON.stringify({action:'classify',people:next}))).length>6000){jobs.push(chunk);chunk=[it];}else chunk=next;}if(chunk.length)jobs.push(chunk);
    if(jobs.length+backlog.length>40)throw Error('Hàng đợi đã đầy; đợi lượt đối soát trước khi gửi thêm.');
    const rid=Utilities.getUuid(),jobIds=[];jobs.forEach((people,i)=>{const id=BBD_JOB_+rid+'-'+i;props.setProperty(id,JSON.stringify({state:'PENDING',requestId:rid,createdAt:new Date().toISOString(),payload:{action:'classify',people},attempts:0}));jobIds.push(id);});
    return {ok:true,queued:true,jobIds,updated:plan.updates.length,skipped:plan.skipped.length};
  }
  if(body.action!=='import')return bbDesktopAction_(ss,body);
  if(!/^[a-f0-9]{64}$/.test(String(body.requestId||'')))throw Error('Thiếu mã yêu cầu từ ứng dụng.');
  const all=props.getProperties(),prior=Object.keys(all).filter(k=>k.startsWith(BBD_JOB_)).map(k=>({id:k,v:JSON.parse(all[k])})).filter(x=>x.v.requestId===body.requestId);
  const plan=bbDesktopPlan_(ss,body);if(!plan.add.length&&!plan.updates.length&&!prior.length)return {ok:true,queued:false,added:0,existingCount:plan.existingCount,seedingSkipped:plan.seedingSkipped,manualReview:plan.manualReview};
  const backlog=Object.keys(all).filter(k=>k.startsWith(BBD_JOB_)&&!['DONE','ERROR'].includes(JSON.parse(all[k]).state));if(backlog.length>25)throw Error('Còn nhiều lượt nhập đang chờ; đợi đối soát chạy xong trước khi gửi tiếp.');
  const jobs=[];let chunk=[];const mk=people=>({action:'import',postId:body.postId,postUrl:body.postUrl,ownerUrl:body.ownerUrl,people});
  for(const p of plan.incoming){const item={name:p.name,profile_url:p.url,author_key:p.key,phones:p.phones,gara_name:p.gara,gara_label:p.lbl,gara_reason:p.why,address:p.rawAddress,scanned:p.scanned,skipped_scan:p.skippedScan,locked:p.locked};const next=[...chunk,item];if(chunk.length&&unescape(encodeURIComponent(JSON.stringify(mk(next)))).length>6000){jobs.push(mk(chunk));chunk=[item];}else chunk=next;}if(chunk.length)jobs.push(mk(chunk));
  if(jobs.length+backlog.length>40)throw Error('Hàng đợi đã đầy; đợi lượt đối soát trước khi gửi thêm.');
  const encoded=jobs.map(payload=>JSON.stringify({state:'PENDING',requestId:body.requestId,createdAt:new Date().toISOString(),payload,attempts:0}));
  if(encoded.some(v=>unescape(encodeURIComponent(v)).length>8500))throw Error('Thông tin liên kết quá dài cho hàng đợi; chưa nhận dữ liệu.');
  const used=unescape(encodeURIComponent(JSON.stringify(all))).length,added=encoded.reduce((sum,x)=>sum+unescape(encodeURIComponent(x)).length+100,0);if(used+added>400000)throw Error('Bộ nhớ hàng đợi gần đầy; chưa nhận thêm.');
  const jobIds=[];encoded.forEach((data,i)=>{const id=BBD_JOB_+body.requestId+'-'+i;if(!props.getProperty(id))props.setProperty(id,data);jobIds.push(id);});
  return {ok:true,queued:true,jobIds,requested:plan.add.length,rowUpdates:plan.updates.length,existingCount:plan.existingCount,seedingSkipped:plan.seedingSkipped,manualReview:plan.manualReview};
}
function bbDesktopProcessPending_(ss){
  const lock=LockService.getScriptLock();if(!lock.tryLock(1000))return {busy:true,processed:0};
  const result={processed:0,added:0,phonesUpdated:0,rowsUpdated:0,errors:0};try{
    const props=PropertiesService.getScriptProperties(),all=props.getProperties(),start=Date.now();
    for(const id of Object.keys(all).filter(k=>k.startsWith(BBD_JOB_))){const j=JSON.parse(all[id]);
      if(['DONE','ERROR'].includes(j.state)){if(Date.now()-Date.parse(j.createdAt)>14*86400000)props.deleteProperty(id);continue;}
      if(result.processed>=2||Date.now()-start>15000)break;
      j.state='PROCESSING';j.attempts=(j.attempts||0)+1;props.setProperty(id,JSON.stringify(j));
      try{const r=bbDesktopAction_(ss,j.payload);props.setProperty(id,JSON.stringify({state:'DONE',requestId:j.requestId,createdAt:j.createdAt,result:{added:r.added||0,updated:r.updated||0,phonesUpdated:r.phonesUpdated||0,rowsUpdated:r.rowsUpdated||0,existingCount:r.existingCount,seedingSkipped:r.seedingSkipped||0,manualReview:r.manualReview},completedAt:new Date().toISOString()}));result.added+=r.added||0;result.phonesUpdated+=r.phonesUpdated||0;result.rowsUpdated+=r.rowsUpdated||0;}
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

// ===== 0.6 (14/12/2026): Gỡ kẹt bàn giao PREPARED =====
// Kẹt = snap.tx {CREATE, PREPARED} nhưng nguồn Organic đã đổi sau đó (bridge bổ sung SĐT/gara/địa chỉ).
//  - Chưa có dòng MKT LEAD (item không tồn tại): làm mới tx.payload theo giá trị hiện tại; runtime tạo tiếp (còn nghi trùng thì chọn cột O).
//  - Đã có dòng MKT LEAD: chỉ điền ô TRỐNG bên MKT bằng giá trị mới; ô đã có nội dung KHÁC giá trị mới -> liệt kê xử lý tay, không ghi gì cho dòng đó.
// Thứ tự chạy: bonbonGoKetXemTruoc -> bonbonGoKet -> menu "Organic — Đối soát".
function bbGoKetPlan_(ctx){
  const out={lamMoi:[],dienO:[],xuLyTay:[],khongCan:[],boQua:[]};
  for(const r of ctx.records){
    const tx=r.snap.tx;if(!tx||tx.state!=='PREPARED'||tx.kind!=='CREATE')continue;
    const why=[];if(r.v[12]===true)why.push('cột M là TRUE');if(!r.noteId||!r.v[15]||r.noteId!==r.v[15])why.push('thiếu hoặc lệch neo RAW (cột P)');if(tx.id!==r.v[18])why.push('mã tx khác cột S');if(!Array.isArray(tx.payload)||tx.payload.length<12)why.push('payload không hợp lệ');
    if(['updateTx','quickFill'].some(k=>r.snap[k]&&r.snap[k].state==='PREPARED'))why.push('đang có cập nhật/điền nhanh ghi dở');
    if(why.length){out.boQua.push({row:r.row,reason:why.join('; ')});continue;}
    const fresh=bb8Payload(r,ctx).map(bb8Value),same=bb8Same(fresh.slice(2),tx.payload.slice(2)),item=ctx.main.keys.get(r.v[18]);
    if(!item){if(same)out.khongCan.push({row:r.row,reason:'nguồn không đổi; chỉ còn chờ xác minh trùng/đối soát'});else out.lamMoi.push({row:r.row,id:r.v[15],payload:fresh});continue;}
    if(item.v[14]!==r.v[18]||bb8KeyNote(item.note,'MAIN')!==r.v[18]){out.boQua.push({row:r.row,reason:'dấu liên kết MKT LEAD không khớp'});continue;}
    const fill=[],diff=[];
    for(let c=2;c<11;c++){const cur=item.v[c],nw=fresh[c];if(bb7Text(nw)==='')continue;if(bb7Text(cur)==='')fill.push({col:c+1,value:nw});else if(!bb8Same(bb8Value(cur),nw))diff.push({col:c+1});}
    if(diff.length)out.xuLyTay.push({row:r.row,mktRow:item.row,cacCot:diff.map(d=>d.col),reason:'ô MKT LEAD đã có nội dung khác giá trị Organic mới; sửa tay cho khớp rồi chạy lại'});
    else if(fill.length)out.dienO.push({row:r.row,id:r.v[15],mktRow:item.row,itemId:item.id,fill,payload:fresh});
    else if(same)out.khongCan.push({row:r.row,reason:'khớp hoàn toàn; chạy Đối soát để hoàn tất'});
    else out.xuLyTay.push({row:r.row,mktRow:item.row,cacCot:[],reason:'Organic đã đổi (ví dụ ô bị dọn trống) nhưng MKT LEAD đã có giá trị; kiểm tay rồi chạy lại'});
  }
  return out;
}
function bbGoKetReport_(plan){return {lamMoi:plan.lamMoi.map(x=>x.row),dienOTrong:plan.dienO.map(x=>({row:x.row,mktRow:x.mktRow,cacCot:x.fill.map(f=>f.col)})),xuLyTay:plan.xuLyTay,khongCan:plan.khongCan,boQua:plan.boQua,customerDataChanged:false,dongBoHaiChieuBat:bb81Enabled(),ghiChu:bb81Enabled()?'':'Đồng bộ hai chiều đang TẮT: thông tin điền vào MKT LEAD không tự đồng bộ ngược sang Organic; bridge cũng không bổ sung SĐT vào dòng đã liên kết.'};}
function bonbonGoKetXemTruoc(){
  bb8Owner();const ss=SpreadsheetApp.openById(BB8.sourceId),ctx=bb8Context(ss,true,{globalIdentity:true}),report=bbGoKetReport_(bbGoKetPlan_(ctx));console.log(JSON.stringify(report));return report;
}
function bonbonGoKet(){
  bb8Owner();if(!bb8Enabled())throw Error('Organic chưa được bật.');
  const ss=SpreadsheetApp.openById(BB8.sourceId);if(ss.getId()!==BB8.sourceId)throw Error('Sai file Organic.');
  const report={daLamMoi:[],daDienO:[],xuLyTay:[],boQua:[],loi:[]};
  bb8Locked(ss,()=>{
    const ctx=bb8Context(ss,true,{globalIdentity:true});bb82RepairRawMetadata(ctx);const plan=bbGoKetPlan_(ctx);report.xuLyTay=plan.xuLyTay;report.boQua=plan.boQua.slice();
    const byRow=new Map(ctx.records.map(r=>[r.row,r]));
    const anchor=(r,id)=>{const live=ctx.raw.getRange(r.row,1,1,24).getValues()[0];if(bb8KeyNote(ctx.raw.getRange(r.row,3).getNote(),'RAW')!==id||live[15]!==id||live[12]===true)throw Error('neo RAW/cột P đã đổi');return live;};
    for(const t of plan.lamMoi){const r=byRow.get(t.row);try{
      anchor(r,t.id);bb8FreshRaw(ctx,r);
      r.snap.tx.payload=t.payload;r.snap.tx.refreshedAt=new Date().toISOString();bb8State(r,'PREPARED','Đã làm mới nguồn bàn giao; chạy Đối soát Organic.');bb8Save(ctx,r);report.daLamMoi.push(t.row);
    }catch(e){report.loi.push({row:t.row,error:String(e.message||e).slice(0,200)});}}
    for(const t of plan.dienO){const r=byRow.get(t.row);try{
      anchor(r,t.id);bb8FreshRaw(ctx,r);const s=ctx.main.sheet;
      if(bb8KeyNote(s.getRange(t.mktRow,3).getNote(),'MAIN')!==t.itemId||s.getRange(t.mktRow,15).getValue()!==t.itemId)throw Error('neo MKT LEAD đã đổi');
      for(const f of t.fill){const cell=s.getRange(t.mktRow,f.col);if(cell.getFormula()||bb7Text(cell.getValue())!=='')throw Error('ô MKT LEAD cột '+f.col+' vừa có nội dung; dừng không ghi đè');}
      for(const f of t.fill){const cell=s.getRange(t.mktRow,f.col);if(f.col===7)cell.setNumberFormat('@');cell.setValue(f.value);}
      SpreadsheetApp.flush();
      for(const f of t.fill)if(!bb8Same(bb8Value(s.getRange(t.mktRow,f.col).getValue()),f.value))throw Error('chưa xác nhận ghi cột '+f.col);
      r.snap.tx.payload=t.payload;r.snap.tx.refreshedAt=new Date().toISOString();bb8State(r,'PREPARED','Đã điền ô trống MKT LEAD; chạy Đối soát Organic.');bb8Save(ctx,r);report.daDienO.push({row:t.row,mktRow:t.mktRow,cacCot:t.fill.map(f=>f.col)});
    }catch(e){report.loi.push({row:t.row,error:String(e.message||e).slice(0,200)});}}
    bb8Log(ss,'GOKET',report);
  });
  report.customerDataChanged=report.daDienO.length>0;report.snapshotChanged=report.daLamMoi.length+report.daDienO.length>0;report.dongBoHaiChieuBat=bb81Enabled();
  console.log(JSON.stringify(report));return report;
}

// ===== 0.6 (14/12/2026): Việc 2 — bổ sung dữ liệu cũ bằng luật mới (chạy tay) =====
// Thứ tự: bonbonBoSungDongCuXemTruoc -> bonbonBoSungDongCu (lặp tới khi conLai=0) -> menu "Organic — Đối soát" (ghi bằng Sheets API không kích hoạt onEdit).
// Chỉ ghi ô TRỐNG (trừ việc xoá nhãn Y rác); bỏ qua dòng lưu trữ (M=TRUE), dòng đã sang MKT LEAD (S), dòng đang tx PREPARED, ô có công thức.
//  a) SĐT hợp lệ mà D trống -> D='Có'; K trống -> K='Done'.
//  b) không SĐT, D trống, có dòng cùng authorKey đã quét -> chép kết quả như việc 1 (và Y trống + dòng nguồn có nhãn tốt -> chép Y).
//  c) Y dạng "Gara – Tên: X" mà X bị bộ lọc tên gara loại -> xoá Y (để lượt phân loại lại điền).
function bbColLetter_(c){return String.fromCharCode(64+c);}
// Thuần: records (có r.y), fx(row) -> mảng công thức 25 cột. Trả {write,skip}.
function bbBoSungBuild_(records,fx,seedingKeys){
  const idx=bbScanIndex_(records),write=[],skip=[],lyDoBoQua=[];
  for(const r of records){
    if(r.v[12]===true||bb7Text(r.v[18]))continue;
    const f=(fx&&fx(r.row))||[],cells={},kinds=new Set(),o=r.snap&&r.snap.commentImport;
    const blank=c=>!bb7Text(c===25?r.y:r.v[c-1])&&!f[c-1];
    const own=bb7Phones(r.v[5]).filter(bbValidPhone_);
    if(own.length){
      // (a) bỏ seeding, ẩn danh, nhãn "Không phải": không tự gắn Có/Done (liệt kê ở lyDoBoQua)
      const why=o&&o.authorKey&&seedingKeys&&seedingKeys.has(o.authorKey)?'thuộc seeding':bbAnonName_(r.v[2],o&&o.profileUrl)?'tên ẩn danh':/^Không phải/.test(r.y||'')?'Y bắt đầu "Không phải"':'';
      if(why)lyDoBoQua.push({row:r.row,name:bb7Text(r.v[2]),reason:why});
      else{if(blank(4)){cells[4]='Có';kinds.add('a');}if(blank(11)){cells[11]='Done';kinds.add('a');}}
    }else if(o&&o.authorKey&&!bb7Text(r.v[5])&&!f[5]){
      const cp=bbScanCopy_(r,idx.get(o.authorKey)||[]);
      if(cp)for(const c of Object.keys(cp.cells).map(Number)){
        if(!blank(c))continue;
        if(c===4&&bb7Text(r.v[3]))continue;
        cells[c]=cp.cells[c];kinds.add('b');
      }
    }
    // (d) đã quét trang cá nhân, không SĐT, không gara/địa chỉ, Phản hồi trống → "Có - Không có Data"
    if(!cells[4]&&blank(4)&&o&&(o.profileScanned===true||o.locked===true)&&!own.length&&!bb7Text(r.v[5])&&[7,8,9,10].every(c=>!bb7Text(r.v[c-1]))){cells[4]='Có - Không có Data';kinds.add('d');}
    if(o&&o.authorKey&&blank(25)&&!cells[25]){const cp=bbScanCopy_(r,idx.get(o.authorKey)||[]);if(cp&&cp.cells[25]){cells[25]=cp.cells[25];kinds.add('b');}}
    if(r.y&&!f[24]&&bbLabelJunk_(r.y)){cells[25]='';kinds.add('c');}
    const cols=Object.keys(cells).map(Number).sort((a,b)=>a-b);if(!cols.length)continue;
    const reasons=[];if(!r.noteId||!r.v[15]||r.noteId!==r.v[15])reasons.push('thiếu hoặc lệch neo RAW');
    const sn=r.snap||{};if(BBD_LOCK_KEYS_.some(k=>sn[k]&&sn[k].state==='PREPARED'))reasons.push('đang bàn giao (PREPARED)');
    const name=bb7Text(r.v[2]);
    if(reasons.length){skip.push({row:r.row,name,reason:reasons.join('; ')});continue;}
    write.push({row:r.row,id:r.noteId,name,cols:cols.map(bbColLetter_),cells,kinds:[...kinds].sort(),junkBefore:cells[25]===''?r.y:''});
  }
  return {write,skip,lyDoBoQua};
}
function bbBoSungPlan_(ss){
  const raw=bb82ReadRaw(ss);bbAttachY_(raw);const last=raw.raw.getLastRow(),fm=last>=2?raw.raw.getRange(2,1,last-1,25).getFormulas():[];
  const b=bbBoSungBuild_(raw.records,row=>fm[row-2],bbDesktopSeeding_(ss).keys);return {raw:raw.raw,write:b.write,skip:b.skip,lyDoBoQua:b.lyDoBoQua};
}
function bbBoSungReport_(plan){
  return {tongDongSeGhi:plan.write.length,loNay:Math.min(plan.write.length,BBD_BOSUNG_BATCH_),conLaiSauLoNay:Math.max(0,plan.write.length-BBD_BOSUNG_BATCH_),dongSeGhi:plan.write.map(w=>({row:w.row,ten:w.name,cot:w.cols.join(','),loai:w.kinds.join(''),junkBefore:w.junkBefore||''})),boQua:plan.skip,lyDoBoQua:plan.lyDoBoQua||[],customerDataChanged:false};
}
function bonbonBoSungDongCuXemTruoc(){
  bb8Owner();const rep=bbBoSungReport_(bbBoSungPlan_(SpreadsheetApp.openById(BB8.sourceId)));console.log(JSON.stringify(rep));return rep;
}
// Ghi các ô theo requests (Sheets API); kiểm neo RAW/cột P/ô còn trống ngay trước khi ghi, rồi đọc lại xác nhận. Dùng chung việc 2 và việc 3.
function bbWriteCells_(ss,raw,items,report){
  const requests=[],okItems=[],TEXT={type:'TEXT'};
  for(const t of items){
    const live=raw.getRange(t.row,1,1,25),vals=live.getValues()[0],fx=live.getFormulas()[0];
    if(bb8KeyNote(raw.getRange(t.row,3).getNote(),'RAW')!==t.id||vals[15]!==t.id||vals[12]===true||bb7Text(vals[18])){report.boQua.push({row:t.row,reason:'dòng vừa thay đổi'});continue;}
    if(t.kinds&&t.kinds.includes('d')){ // phân loại lại: kiểm lại lúc ghi, dòng vừa bị khoá bàn giao thì chỉ giữ cột Y
      let sn;try{sn=bb8Snapshot(vals[23]);}catch(e){report.boQua.push({row:t.row,reason:'snapshot không đọc được'});continue;}
      if(BBD_LOCK_KEYS_.some(k=>sn[k]&&sn[k].state==='PREPARED')||bb7Text(vals[18])){for(const c of Object.keys(t.cells).map(Number))if(c<25)delete t.cells[c];}
      if(!Object.keys(t.cells).length)continue;
    }
    const cols=Object.keys(t.cells).map(Number);
    if(cols.some(c=>fx[c-1]||(t.cells[c]===''?!bbLabelJunk_(vals[c-1]):bb7Text(vals[c-1])!==''))){report.boQua.push({row:t.row,reason:'ô vừa được sửa hoặc có công thức; chưa ghi'});continue;}
    for(const c of cols){const cell=t.cells[c]===''?{}:{userEnteredValue:{stringValue:t.cells[c]}};if(c===6&&t.cells[c]!=='')cell.userEnteredFormat={numberFormat:TEXT};
      requests.push({updateCells:{range:{sheetId:raw.getSheetId(),startRowIndex:t.row-1,endRowIndex:t.row,startColumnIndex:c-1,endColumnIndex:c},rows:[{values:[cell]}],fields:c===6&&t.cells[c]!==''?'userEnteredValue,userEnteredFormat.numberFormat':'userEnteredValue'}});}
    okItems.push(t);
  }
  if(!requests.length)return okItems;
  Sheets.Spreadsheets.batchUpdate({requests},ss.getId());SpreadsheetApp.flush();
  for(const t of okItems)for(const c of Object.keys(t.cells).map(Number))if(bb7Text(raw.getRange(t.row,c).getValue())!==bb7Text(t.cells[c]))throw Error('Chưa xác nhận ghi dòng '+t.row+' cột '+bbColLetter_(c)+'; chạy xem trước lại.');
  return okItems;
}
function bonbonBoSungDongCu(){
  bb8Owner();if(typeof Sheets==='undefined')throw Error('Bật dịch vụ Google Sheets API trong Apps Script trước. Chưa ghi dữ liệu.');
  const ss=SpreadsheetApp.openById(BB8.sourceId),lock=LockService.getDocumentLock();
  if(!lock.tryLock(5000))throw Error('Đang có lượt xử lý khác; thử lại sau.');
  const report={daGhi:[],boQua:[],conLai:0,huongDan:'Ghi bằng Sheets API không kích hoạt onEdit: chạy menu "Organic — Đối soát" sau khi xong; chạy lại hàm này nếu conLai>0.'};
  try{
    const plan=bbBoSungPlan_(ss),batch=plan.write.slice(0,BBD_BOSUNG_BATCH_);report.conLai=Math.max(0,plan.write.length-batch.length);report.boQua=plan.skip.slice();report.lyDoBoQua=plan.lyDoBoQua||[];
    const done=bbWriteCells_(ss,plan.raw,batch,report);report.daGhi=done.map(t=>({row:t.row,ten:t.name,cot:t.cols.join(','),loai:t.kinds.join(''),junkBefore:t.junkBefore||''}));
    return report;
  }finally{try{console.log(JSON.stringify(report));}finally{lock.releaseLock();}}
}

// ===== 0.6: Việc 3 — phân loại lại người đã nhập mà cột Y trống =====
// needClassify: danh sách người (có authorKey, Y trống, chưa lưu trữ; chưa có dòng nào cùng authorKey mang nhãn tốt) tối đa 40.
function bbNeedClassify_(ss){
  const raw=bb82ReadRaw(ss);bbAttachY_(raw);const seeding=bbDesktopSeeding_(ss);
  const labeled=new Set(),seen=new Set(),people=[];let total=0,noKey=0;
  for(const r of raw.records){const o=r.snap&&r.snap.commentImport;if(o&&o.authorKey&&r.y&&!bbLabelJunk_(r.y))labeled.add(o.authorKey);}
  for(const r of raw.records){
    if(r.v[12]===true||r.y||bb7Text(r.v[18])||BBD_LOCK_KEYS_.some(k=>r.snap&&r.snap[k]&&r.snap[k].state==='PREPARED'))continue;
    const name=bb7Text(r.v[2]),o=r.snap&&r.snap.commentImport;
    if(!o||!o.authorKey){if(name&&!bbAnonName_(name,''))noKey++;continue;}
    const key=o.authorKey;
    if(seen.has(key)||labeled.has(key)||seeding.keys.has(key)||!o.profileUrl||bbDesktopProfile_(o.profileUrl)!==key||bbAnonName_(name,o.profileUrl))continue;
    seen.add(key);total++;
    if(people.length<40)people.push({profile_url:o.profileUrl,author_key:key,postId:o.postId||'',row:r.row,name});
  }
  return {ok:true,people,total,noKey};
}
// classify: chỉ điền Y (và gara/địa chỉ nếu ô trống, dòng không bị khoá bàn giao).
function bbClassifyPlan_(ss,body){
  if(!Array.isArray(body.people)||body.people.length<1||body.people.length>40)throw Error('Mỗi lượt phân loại cần 1–40 người.');
  const table=bbAddrTable_(ss),items=new Map();
  for(const p of body.people){
    const key=bbDesktopProfile_(p.profile_url);if(!key||key!==p.author_key||String(p.profile_url||'').length>2048)throw Error('Mã người cần phân loại chưa hợp lệ.');
    const lbl=bbDesktopText_(p.gara_label,20),why=bbDesktopText_(p.gara_reason,150);const ok=['Gara','Có thể','Không phải'].includes(lbl); // không có nhãn: trang khóa hoặc không đủ dấu hiệu -> nhãn trung hòa để không quét lại
    items.set(key,{label:ok?bbCleanLabel_(lbl+(why?' – '+why:'')):(p.locked===true?'Chưa rõ – trang cá nhân bị khóa':'Chưa rõ – không đủ dấu hiệu'),gara:ok?bbDesktopGaraName_(p.gara_name):'',addr:bbAddrParse_(table,p.address)});
  }
  const raw=bb82ReadRaw(ss);bbAttachY_(raw);const seeding=bbDesktopSeeding_(ss),last=raw.raw.getLastRow(),fm=last>=2?raw.raw.getRange(2,1,last-1,25).getFormulas():[];
  return {raw:raw.raw,...bbClassifyBuild_(raw.records,items,seeding.keys,row=>fm[row-2],bb81Enabled())};
}
// Thuần: records có r.y; items Map(authorKey -> {label,gara,addr}).
function bbClassifyBuild_(records,items,seedingKeys,fx,syncEnabled){
  const updates=[],skipped=[];
  for(const r of records){
    const o=r.snap&&r.snap.commentImport;if(!o||!items.has(o.authorKey)||(seedingKeys&&seedingKeys.has(o.authorKey))||r.v[12]===true)continue;
    if(!r.noteId||!r.v[15]||r.noteId!==r.v[15]){skipped.push({row:r.row,reason:'thiếu hoặc lệch neo RAW'});continue;}
    const it=items.get(o.authorKey),f=(fx&&fx(r.row))||[],sn=r.snap,pending=BBD_LOCK_KEYS_.some(k=>sn[k]&&sn[k].state==='PREPARED'),linked=!!bb7Text(r.v[18]),syncOk=!!(sn.tx&&sn.tx.state==='COMMITTED'&&sn.baseline&&syncEnabled),lock=pending||(linked&&!syncOk),cells={};
    if(!r.y&&!f[24]&&it.label)cells[25]=it.label;
    if(!lock){
      if(!bb7Text(r.v[6])&&!f[6]&&it.gara)cells[7]=it.gara;
      if(!bb7Text(r.v[7])&&!f[7]&&it.addr.street)cells[8]=it.addr.street;
      if(!bb7Text(r.v[8])&&!f[8]&&it.addr.ward)cells[9]=it.addr.ward;
      if(!bb7Text(r.v[9])&&!f[9]&&it.addr.province)cells[10]=it.addr.province;
    }
    if(Object.keys(cells).length)updates.push({row:r.row,id:r.noteId,name:bb7Text(r.v[2]),cols:Object.keys(cells).map(Number).sort((a,b)=>a-b).map(bbColLetter_),cells,kinds:['d']});
  }
  return {updates,skipped};
}
function bbClassifyApply_(ss,body){
  if(typeof Sheets==='undefined')throw Error('Bật dịch vụ Google Sheets API trong Apps Script trước khi phân loại lại. Chưa ghi dữ liệu.');
  const lock=LockService.getDocumentLock();if(!lock.tryLock(5000))throw Error('Đang có lượt xử lý khác; thử lại sau.');
  try{
    const plan=bbClassifyPlan_(ss,body);if(!plan.updates.length)return {ok:true,updated:0,skipped:plan.skipped.length};
    const report={boQua:[]},done=bbWriteCells_(ss,plan.raw,plan.updates,report);
    return {ok:true,updated:done.length,skipped:plan.skipped.length+report.boQua.length};
  }finally{lock.releaseLock();}
}
