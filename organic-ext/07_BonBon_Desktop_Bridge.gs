/* BONBON DESKTOP BRIDGE 0.1 — thêm file riêng vào project hiện tại.
 * Dùng runtime 8.6, onEdit/onOpen và hai trigger cũ. Bật dịch vụ Google Sheets API.
 * Script Property BBORG_DESKTOP_TOKEN = mã ngẫu nhiên >=32 ký tự từ ứng dụng.
 * Web app: thực thi dưới tài khoản owner, người truy cập Anyone; mọi hành động
 * đều yêu cầu mã trong HTTPS POST. Không đưa mã vào URL hoặc gửi cho người khác.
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
  const rows=sheet.getRange(2,1,count,14).getValues(),notes=sheet.getRange(2,3,count,1).getNotes(),result=[],seen=new Set();
  rows.forEach((v,i)=>{if(!v[2])return;const id=bb8KeyNote(notes[i][0],'POST');if(!id||id!==v[10]||!v[11])throw Error('Post dòng '+(i+2)+' chưa có mã/nhãn hợp lệ. Chạy đối soát Organic trước.');if(seen.has(id))throw Error('Trùng mã Post.');seen.add(id);result.push({row:i+2,id,url:String(v[2]),label:String(v[11])});});return result;
}
function bbDesktopPlan_(ss,body){
  const post=bbDesktopPosts_(ss).find(p=>p.id===body.postId);if(!post||post.url.trim()!==String(body.postUrl||'').trim())throw Error('Post đã đổi hoặc chưa khớp danh sách. Tải lại bài.');
  const owner=bbDesktopProfile_(body.ownerUrl);if(!owner)throw Error('Cần link hồ sơ người đăng bài để loại khỏi kết quả.');
  if(!Array.isArray(body.people)||body.people.length<1||body.people.length>300)throw Error('Mỗi lượt cần 1–300 người.');
  const incoming=[],seen=new Set();
  for(const p of body.people){const name=bb7Text(p.name),key=bbDesktopProfile_(p.profile_url);if(!name||name.length>200||String(p.profile_url||'').length>2048||!key||key.length>200||key!==p.author_key)throw Error('Tên hoặc mã người bình luận chưa hợp lệ.');if(key===owner||seen.has(key))continue;seen.add(key);incoming.push({name,key,url:p.profile_url});}
  const raw=bb82ReadRaw(ss),existing=new Set(),manual=new Map();
  for(const r of raw.records){const origin=r.snap.commentImport;if(origin){if(!origin.postId||!origin.authorKey)throw Error('Dấu nguồn bình luận thiếu thông tin; chưa nhập thêm.');if(origin.postId===post.id)existing.add(origin.authorKey);}
    else if(r.v[17]===post.id||bb7Text(r.v[1])===bb7Text(post.label)){const name=bb7Key(r.v[2]);if(name){if(!manual.has(name))manual.set(name,[]);manual.get(name).push(r.row);}}}
  const add=[],manualReview=[];let existingCount=0;
  for(const p of incoming){if(existing.has(p.key)){existingCount++;continue;}if(manual.has(bb7Key(p.name))){manualReview.push({name:p.name,rows:manual.get(bb7Key(p.name))});continue;}add.push(p);}
  return {post,raw,add,incoming,manualReview,existingCount};
}
function bbDesktopAction_(ss,body){
  if(body.action==='listPosts')return {ok:true,version:'0.1',runtime:BB8.version,posts:bbDesktopPosts_(ss)};
  if(!['preview','import'].includes(body.action))throw Error('Hành động chưa hỗ trợ.');
  const plan=bbDesktopPlan_(ss,body),summary={ok:true,newCount:plan.add.length,existingCount:plan.existingCount,manualReview:plan.manualReview};
  if(body.action==='preview')return summary;
  if(!plan.add.length)return {...summary,added:0};
  if(typeof Sheets==='undefined')throw Error('Bật dịch vụ Google Sheets API trong Apps Script trước khi nhập. Chưa ghi dữ liệu.');
  const raw=plan.raw.raw,start=bb82RawEnd(raw)+1,end=start+plan.add.length-1;
  if(end>Math.min(raw.getMaxRows(),BB8.maxRows))throw Error('Organic hết hàng trống trong phạm vi vận hành. Chưa tự mở rộng bảng.');
  const target=raw.getRange(start,1,plan.add.length,24),before=target.getValues(),notes=target.getNotes(),formulas=target.getFormulas();
  if(before.some(v=>v.some((x,c)=>!(c===12&&x===false)&&bb7Text(x)))||notes.some(v=>v.some(Boolean))||formulas.some(v=>v.some(Boolean)))throw Error('Vùng thêm khách không trống; chưa ghi đè.');
  const now=new Date(),offset=Utilities.formatDate(now,ss.getSpreadsheetTimeZone(),'Z'),sign=offset[0]==='-'?-1:1,minutes=sign*(Number(offset.slice(1,3))*60+Number(offset.slice(3,5))),serial=(now.getTime()+minutes*60000)/86400000+25569;
  const rows=plan.add.map(p=>{
    const rid=bb8Id('R'),values=Array.from({length:24},()=>({})),snap={v:1,postLabel:plan.post.label,postID:plan.post.id,commentImport:{postId:plan.post.id,authorKey:p.key,profileUrl:p.url,collectedAt:now.toISOString(),version:'desktop-0.1'}};
    const put=(i,s)=>values[i].userEnteredValue={stringValue:s};
    for(const i of [0,19])values[i]={userEnteredValue:{numberValue:serial},userEnteredFormat:{numberFormat:{type:'DATE_TIME',pattern:'dd/MM/yyyy HH:mm:ss'}}};
    put(1,plan.post.label);put(2,p.name);values[2].note='\n[BBORG:RAW]'+rid+'[/BBORG]';values[12].userEnteredValue={boolValue:false};
    put(15,rid);put(16,bb8Id('L'));put(17,plan.post.id);put(22,'DRAFT');put(23,bb8Json(snap));return {values};
  });
  // Atomically write visible names, stable IDs and note anchors. Never write note
  // and metadata separately: an interrupted request must not recreate the row-38 failure.
  Sheets.Spreadsheets.batchUpdate({requests:[{updateCells:{range:{sheetId:raw.getSheetId(),startRowIndex:start-1,endRowIndex:end,startColumnIndex:0,endColumnIndex:24},rows,fields:'userEnteredValue,note,userEnteredFormat.numberFormat'}}]},ss.getId());
  SpreadsheetApp.flush();const actual=raw.getRange(start,16,plan.add.length,9).getValues(),anchors=raw.getRange(start,3,plan.add.length,1).getNotes();
  if(actual.some((v,i)=>v[0]!==rows[i].values[15].userEnteredValue.stringValue||bb8KeyNote(anchors[i][0],'RAW')!==v[0]||bb8Snapshot(v[8]).commentImport.authorKey!==plan.add[i].key))throw Error('Chưa xác nhận nhập đầy đủ; tải xem trước lại. Không nhập lặp theo tên.');
  return {...summary,added:plan.add.length,firstRow:start,lastRow:end,status:'DRAFT',mktLeadUntouched:true};
}
function bonbonDesktopCheck(){
  bb8Owner();const ss=SpreadsheetApp.openById(BB8.sourceId),secret=PropertiesService.getScriptProperties().getProperty('BBORG_DESKTOP_TOKEN');
  const result={bridge:'desktop-0.1',runtime:BB8.version,organicEnabled:bb8Enabled(),secretConfigured:!!secret&&secret.length>=32,sheetsApiEnabled:typeof Sheets!=='undefined',postCount:bbDesktopPosts_(ss).length,customerDataChanged:false};if(result.organicEnabled&&result.secretConfigured&&result.sheetsApiEnabled&&BB8.version==='8.6-step5')PropertiesService.getScriptProperties().setProperty('BBORG_DESKTOP_READY','8.6');else PropertiesService.getScriptProperties().deleteProperty('BBORG_DESKTOP_READY');console.log(JSON.stringify(result));return result;
}

// Web apps have no DocumentLock. Web requests only enqueue work in ScriptProperties.
// The existing reconcile trigger applies each job inside its normal DocumentLock.
const BBD_JOB_='BBORG_DESKTOP_JOB_';
function bbDesktopWeb_(ss,body){
  const props=PropertiesService.getScriptProperties();
  if(body.action==='jobStatus'){if(!Array.isArray(body.jobIds)||body.jobIds.length>50)throw Error('Danh sách việc chưa hợp lệ.');return {ok:true,jobs:body.jobIds.map(id=>{if(!/^BBORG_DESKTOP_JOB_[A-Za-z0-9-]+$/.test(id))throw Error('Mã việc chưa hợp lệ.');const v=props.getProperty(id);if(!v)return {id,state:'UNKNOWN'};const j=JSON.parse(v);return {id,state:j.state,result:j.result||null,error:j.error||''};})};}
  if(body.action!=='import')return bbDesktopAction_(ss,body);
  if(!/^[a-f0-9]{64}$/.test(String(body.requestId||'')))throw Error('Thiếu mã yêu cầu từ ứng dụng.');
  const all=props.getProperties(),prior=Object.keys(all).filter(k=>k.startsWith(BBD_JOB_)).map(k=>({id:k,v:JSON.parse(all[k])})).filter(x=>x.v.requestId===body.requestId);
  const plan=bbDesktopPlan_(ss,body);if(!plan.add.length&&!prior.length)return {ok:true,queued:false,added:0,existingCount:plan.existingCount,manualReview:plan.manualReview};
  const backlog=Object.keys(all).filter(k=>k.startsWith(BBD_JOB_)&&!['DONE','ERROR'].includes(JSON.parse(all[k]).state));if(backlog.length>25)throw Error('Còn nhiều lượt nhập đang chờ; đợi đối soát chạy xong trước khi gửi tiếp.');
  const jobs=[];let chunk=[];const mk=people=>({action:'import',postId:body.postId,postUrl:body.postUrl,ownerUrl:body.ownerUrl,people});
  for(const p of plan.incoming){const item={name:p.name,profile_url:p.url,author_key:p.key};const next=[...chunk,item];if(chunk.length&&unescape(encodeURIComponent(JSON.stringify(mk(next)))).length>6000){jobs.push(mk(chunk));chunk=[item];}else chunk=next;}if(chunk.length)jobs.push(mk(chunk));
  if(jobs.length+backlog.length>40)throw Error('Hàng đợi đã đầy; đợi lượt đối soát trước khi gửi thêm.');
  const encoded=jobs.map(payload=>JSON.stringify({state:'PENDING',requestId:body.requestId,createdAt:new Date().toISOString(),payload,attempts:0}));
  if(encoded.some(v=>unescape(encodeURIComponent(v)).length>8500))throw Error('Thông tin liên kết quá dài cho hàng đợi; chưa nhận dữ liệu.');
  const used=unescape(encodeURIComponent(JSON.stringify(all))).length,added=encoded.reduce((sum,x)=>sum+unescape(encodeURIComponent(x)).length+100,0);if(used+added>400000)throw Error('Bộ nhớ hàng đợi gần đầy; chưa nhận thêm.');
  const jobIds=[];encoded.forEach((data,i)=>{const id=BBD_JOB_+body.requestId+'-'+i;if(!props.getProperty(id))props.setProperty(id,data);jobIds.push(id);});
  return {ok:true,queued:true,jobIds,requested:plan.add.length,existingCount:plan.existingCount,manualReview:plan.manualReview};
}
function bbDesktopProcessPending_(ss){
  const lock=LockService.getScriptLock();if(!lock.tryLock(1000))return {busy:true,processed:0};
  const result={processed:0,added:0,errors:0};try{
    const props=PropertiesService.getScriptProperties(),all=props.getProperties(),start=Date.now();
    for(const id of Object.keys(all).filter(k=>k.startsWith(BBD_JOB_))){const j=JSON.parse(all[id]);
      if(['DONE','ERROR'].includes(j.state)){if(Date.now()-Date.parse(j.createdAt)>14*86400000)props.deleteProperty(id);continue;}
      if(result.processed>=2||Date.now()-start>15000)break;
      j.state='PROCESSING';j.attempts=(j.attempts||0)+1;props.setProperty(id,JSON.stringify(j));
      try{const r=bbDesktopAction_(ss,j.payload);props.setProperty(id,JSON.stringify({state:'DONE',requestId:j.requestId,createdAt:j.createdAt,result:{added:r.added,existingCount:r.existingCount,manualReview:r.manualReview},completedAt:new Date().toISOString()}));result.added+=r.added;}
      catch(e){j.error=String(e.message||e).slice(0,300);j.state=j.attempts>=3?'ERROR':'PENDING';props.setProperty(id,JSON.stringify(j));result.errors++;}
      result.processed++;
    }return result;
  }finally{lock.releaseLock();}
}
