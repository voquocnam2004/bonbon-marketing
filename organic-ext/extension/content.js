(()=>{
  'use strict';
  if(globalThis.BBOrganicPanel){globalThis.BBOrganicPanel.toggle();return;}
  const C=globalThis.BBOrganicCore;
  if(!C.postIdentity(location.href)){alert('BonBon: mở riêng một bài Facebook rồi bấm tiện ích.');return;}
  const host=document.createElement('div');host.id='bonbon-organic-extension';host.style.cssText='all:initial;position:fixed;z-index:2147483647;top:16px;right:16px';
  const shadow=host.attachShadow({mode:'closed'});
  // Static DOM built without innerHTML, compatible with pages enforcing Trusted Types.
  const markup=[["style",{},["\n:host{all:initial}.box{font:14px/1.45 system-ui,sans-serif;color:#17233a;background:#fff;width:410px;max-width:92vw;border:1px solid #bcc9d8;border-radius:16px;box-shadow:0 12px 44px #10253d40;max-height:92vh;overflow:auto;padding:17px;box-sizing:border-box}header{display:flex;justify-content:space-between;align-items:center}h2{font-size:19px;margin:0}small{color:#59677a}button{font:inherit;font-weight:600;border:0;background:#173f64;color:white;border-radius:7px;padding:9px 11px;cursor:pointer;margin:4px 3px 3px 0}button.secondary{background:#edf1f7;color:#173f64}button:disabled{opacity:.45;cursor:wait}label{display:block;font-weight:600;margin:10px 0 4px}input,select{font:inherit;width:100%;box-sizing:border-box;border:1px solid #b9c6d5;border-radius:6px;padding:8px;background:white;color:#17233a}input[type=checkbox]{width:auto;margin-right:6px}p{margin:8px 0}.hint{font-size:12px;color:#526075}.status{background:#fff3ce;padding:10px;border-radius:7px;white-space:pre-wrap}.people{max-height:180px;overflow:auto;padding:0;list-style:none;border-top:1px solid #dce3eb}.people li{padding:6px 0;border-bottom:1px solid #edf1f7}.people a{color:#21547c;word-break:break-word}.ack{font-weight:400;font-size:12px}#close{padding:4px 9px;background:#edf1f7;color:#173f64}.section{border-top:1px solid #dce3eb;margin-top:12px;padding-top:8px}.count{font-weight:700;color:#173f64}\n"]],["section",{"class":"box"},[["header",{},[["h2",{},["BonBon Organic 0.7.0"]],["button",{"id":"close","title":"Ẩn bảng"},["×"]]]],["small",{},["Dùng phiên Facebook trong tab này"]],["p",{"class":"hint"},["Mở Tất cả bình luận trên Facebook trước. Tiện ích chỉ đọc những người tải được, không bảo đảm đủ mọi bình luận."]],["button",{"id":"collect"},["Thu thập & mở thêm"]],["button",{"id":"stop","class":"secondary"},["Dừng"]],["label",{},["Người đăng bài"]],["input",{"id":"owner","placeholder":"Tự nhận diện hoặc dán link hồ sơ người đăng"},[]],["p",{"id":"ownerNote","class":"hint"},["Không loại bằng tên vì hai người có thể trùng tên."]],["button",{"id":"filter","class":"secondary"},["Lọc & xem trước"]],["p",{"id":"count","class":"count"},["Chưa thu thập"]],["ul",{"id":"people","class":"people"},[]],["button",{"id":"csv","class":"secondary"},["Xuất CSV"]],["div",{"class":"section"},[["button",{"id":"settings","class":"secondary"},["Kết nối Sheet"]],["button",{"id":"posts","class":"secondary"},["Tải Post từ Sheet"]],["select",{"id":"post"},[["option",{"value":""},["Chọn đúng Post…"]]]],["p",{"id":"mapping","class":"hint"},[]],["label",{"class":"ack"},[["input",{"id":"ack","type":"checkbox"},[]],"Tôi đã kiểm tra danh sách, người đăng và đúng Post; chấp nhận kết quả có thể chưa đầy đủ."]],["button",{"id":"preview","class":"secondary"},["Xem trước trên Sheet"]],["button",{"id":"publish"},["Gửi tên mới"]],["button",{"id":"jobs","class":"secondary"},["Kiểm tra kết quả"]]]],["p",{"id":"status","class":"status","role":"status"},["Bắt đầu bằng Thu thập. Chưa gửi dữ liệu vào Sheet."]]]]];
  function build(parent,item){if(typeof item==='string'){parent.appendChild(document.createTextNode(item));return;}const node=document.createElement(item[0]);for(const [key,value] of Object.entries(item[1]))node.setAttribute(key,value);for(const child of item[2])build(node,child);parent.appendChild(node);}
  for(const item of markup){if(Array.isArray(item)&&item[0]==='style'&&typeof CSSStyleSheet!=='undefined'){const sheet=new CSSStyleSheet();sheet.replaceSync(item[2].join(''));shadow.adoptedStyleSheets=[...shadow.adoptedStyleSheets,sheet];}else build(shadow,item);}
  document.documentElement.appendChild(host);
  const $=id=>shadow.getElementById(id),status=t=>{$('status').textContent=t;},visible=n=>!!n?.getClientRects().length;
  const state={running:false,stop:false,raw:new Map(),people:[],posts:[],jobs:[],scanUrl:null,previewHash:null,busy:false};
  globalThis.BBOrganicPanel={toggle(){host.style.display=host.style.display==='none'?'':'none';}};
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  function directLinks(card){return [...card.querySelectorAll('a[href]')].filter(a=>a.closest('[role="article"]')===card);}
  function isComment(card){const label=card.getAttribute('aria-label')||'';return /^(bình luận|phản hồi|comment|reply)\b/i.test(label)||directLinks(card).some(a=>/[?&](comment_id|reply_comment_id)=/.test(a.href));}
  function scope(){
    const dialogs=[...document.querySelectorAll('[role="dialog"]')].filter(d=>visible(d)&&[...d.querySelectorAll('[role="article"]')].some(isComment));
    if(dialogs.length)return dialogs.at(-1);
    const main=document.querySelector('[role="main"]');if(!main)return null;
    const roots=[...main.querySelectorAll('[role="article"]')].filter(a=>visible(a)&&!isComment(a)&&!a.parentElement.closest('[role="article"]'));
    return roots.find(a=>[...a.querySelectorAll('a[href]')].some(link=>C.comparePosts(link.href,location.href)==='same'))||null;
  }
  function read(root){
    const rows=[];
    for(const card of root.querySelectorAll('[role="article"]')){
      if(!visible(card)||!isComment(card))continue;
      const author=directLinks(card).find(a=>visible(a)&&C.profileKey(a.href)&&a.innerText?.trim());
      if(author){const name=author.innerText.split('\n')[0].trim();if(name)rows.push({name,profile_url:author.href,comment_text:C.commentText(card,author,document,isComment)});}
    }
    return rows;
  }
  function ownerCandidates(root){
    const out=new Map();
    for(const a of root.querySelectorAll('h2 a[href],h3 a[href],h4 a[href],strong a[href]')){
      if(!visible(a)||!a.innerText?.trim())continue;
      const article=a.closest('[role="article"]');if(article&&isComment(article))continue;
      const key=C.profileKey(a.href);if(key)out.set(key,{name:a.innerText.trim().split('\n')[0],url:C.profileUrl(key)});
    }
    return [...out.values()];
  }
  function samePage(){return !!state.scanUrl&&C.comparePosts(state.scanUrl,location.href)==='same';}
  function resetPreview(){state.previewHash=null;$('ack').checked=false;}
  function render(){
    $('people').replaceChildren();
    for(const p of state.people.slice(0,300)){const li=document.createElement('li'),a=document.createElement('a');a.href=p.profile_url;a.target='_blank';a.rel='noopener noreferrer';a.textContent=p.name;li.appendChild(a);if(p.phones?.length){const phone=document.createElement('div');phone.textContent='SĐT trong bình luận: '+p.phones.join(' / ');li.appendChild(phone);}$('people').appendChild(li);}
    $('count').textContent=state.people.length+' người duy nhất • '+state.people.filter(p=>p.phones?.length).length+' người có SĐT trong bình luận';
  }
  async function collect(){
    if(state.running||state.busy)return;
    const initial=scope();if(!initial){status('Chưa xác định được vùng bình luận của bài. Mở bài trong cửa sổ bài viết, tải vài bình luận rồi bấm lại. Chưa thu thập gì.');return;}
    state.scanUrl=location.href;state.running=true;state.stop=false;state.raw.clear();state.people=[];resetPreview();render();
    const candidates=ownerCandidates(initial);
    const configured=state.posts.find(p=>p.id===$('post').value);
    if(configured?.ownerUrl){$('owner').value=configured.ownerUrl;$('ownerNote').textContent='Lấy hồ sơ từ tài khoản đăng trong Sheet: '+configured.accountName;}
    else if(candidates.length===1){$('owner').value=candidates[0].url;$('ownerNote').textContent='Nhận diện từ đầu bài: '+candidates[0].name+'. Bạn kiểm tra lại trước khi gửi.';}
    else{$('owner').value='';$('ownerNote').textContent='Chưa nhận diện chắc người đăng. Dán link hồ sơ người đăng để loại chính xác.';}
    const start=Date.now();let idle=0,reason='Đã hết thời gian thu thập.';
    try{
      for(let i=0;i<80&&Date.now()-start<90000&&!state.stop;i++){
        if(!samePage())throw Error('Bạn đã chuyển sang bài khác. Thu thập lại cho đúng bài.');
        if(document.visibilityState==='hidden'){reason='Đã dừng vì tab chuyển sang nền. Giữ tab bài viết hiển thị khi thu thập.';break;}
        const root=scope();if(!root)throw Error('Vùng bài viết đã thay đổi. Mở lại bình luận rồi thử lại.');
        const before=state.raw.size;for(const row of read(root))C.rememberComment(state.raw,row);
        status('Đã quan sát '+state.raw.size+' tên/liên kết. Đang mở thêm bình luận và trả lời…');
        const more=[...root.querySelectorAll('[role="button"],button')].find(b=>visible(b)&&/^(xem (thêm|trước|tất cả|\d+).*?(bình luận|phản hồi|trả lời)|(?:view|see) (more|previous|all|\d+).*?(comments?|replies)|\d+ (replies|phản hồi|câu trả lời))$/i.test(b.innerText.trim()));
        if(more){more.click();await sleep(700);}
        else{const cards=[...root.querySelectorAll('[role="article"]')].filter(isComment);cards.at(-1)?.scrollIntoView({block:'end'});await sleep(1000);}
        idle=state.raw.size===before&&!more?idle+1:0;
        if(idle>=7){reason='Không thấy thêm người sau các lượt tải.';break;}
      }
      const last=scope();if(last&&samePage())for(const row of read(last))C.rememberComment(state.raw,row);
      if(state.stop)reason='Bạn đã dừng thu thập.';
      if($('owner').value)filter(false);
      status(reason+' Đã quan sát '+state.raw.size+' tên/liên kết; chưa xác minh đã lấy đủ. Kiểm tra người đăng rồi bấm Lọc.');
    }catch(e){status(e.message+' Dữ liệu đã đọc chưa được gửi Sheet.');}
    finally{state.running=false;}
  }
  function filter(show=true){
    if(state.busy)throw Error('Đợi tác vụ Sheet hiện tại hoàn tất.');
    if(!samePage())throw Error('Bài hiện tại khác lần thu thập. Bấm Thu thập lại.');
    const r=C.uniquePeople([...state.raw.values()],$('owner').value.trim());state.people=r.people;resetPreview();render();
    if(show)status('Giữ '+r.people.length+' người; bỏ '+r.stats.owner+' mục của người đăng, '+r.stats.duplicates+' lặp và '+r.stats.unidentified+' mục chưa nhận diện. Khi gửi Sheet, SĐT mới được điền/bổ sung, không xóa số cũ.');
  }
  function selected(){const p=state.posts.find(p=>p.id===$('post').value);if(!p)throw Error('Tải và chọn Post từ Sheet.');const match=C.comparePosts(p.url,state.scanUrl||'');if(match==='different'||match==='invalid')throw Error('Post đã chọn khác bài đang thu thập. Chọn đúng bài.');return p;}
  async function digest(value){const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value)));return [...new Uint8Array(bytes)].map(n=>n.toString(16).padStart(2,'0')).join('');}
  async function payload(){
    if(state.running)throw Error('Đợi thu thập hoàn tất hoặc bấm Dừng.');
    if(!samePage())throw Error('Đã chuyển bài; cần thu thập lại.');
    const p=selected(),r=C.uniquePeople([...state.raw.values()],$('owner').value.trim());
    if(JSON.stringify(r.people)!==JSON.stringify(state.people))throw Error('Người đăng đã đổi; bấm Lọc lại trước khi gửi.');
    if(!r.people.length)throw Error('Chưa có người trong danh sách.');if(r.people.length>300)throw Error('Bản thử giới hạn 300 người/lượt gửi. Xuất CSV để đối chiếu trước.');
    const data={postId:p.id,postUrl:p.url,ownerUrl:$('owner').value.trim(),people:r.people.map(({name,profile_url,author_key,phones})=>({name,profile_url,author_key,phones}))};return {data,hash:await digest(data)};
  }
  async function rpc(action,data={}){const r=await chrome.runtime.sendMessage({type:'BRIDGE',action,data});if(!r?.ok)throw Error(r?.error||'Kết nối chưa trả kết quả.');return r;}
  async function job(fn){if(state.busy||state.running){status('Đợi tác vụ hiện tại hoàn tất hoặc bấm Dừng thu thập.');return;}state.busy=true;try{await fn();}catch(e){status(e.message||'Chưa hoàn tất.');}finally{state.busy=false;}}
  $('close').onclick=()=>{host.style.display='none';};$('collect').onclick=collect;$('stop').onclick=()=>{state.stop=true;};
  $('filter').onclick=()=>{try{filter();}catch(e){status(e.message);}};
  $('owner').oninput=resetPreview;
  $('settings').onclick=()=>chrome.runtime.sendMessage({type:'OPTIONS'});
  $('csv').onclick=()=>{
    if(!state.people.length){status('Thu thập và lọc danh sách trước.');return;}
    if(!samePage()){status('Bài đã thay đổi; cần thu thập lại.');return;}
    try{const people=C.uniquePeople([...state.raw.values()],$('owner').value.trim()).people;if(JSON.stringify(people)!==JSON.stringify(state.people))throw Error('Người đăng đã đổi; Lọc lại trước khi xuất.');
      const u=URL.createObjectURL(new Blob([C.csv(people,state.scanUrl)],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=u;a.download='BonBon_Organic.csv';a.click();setTimeout(()=>URL.revokeObjectURL(u),5000);status('Đã xuất CSV. Chưa ghi Sheet.');
    }catch(e){status(e.message);}
  };
  function applyOwner(){
    resetPreview();const p=state.posts.find(p=>p.id===$('post').value);$('mapping').textContent=p?'Đối chiếu link: '+p.url:'';
    if(p?.ownerUrl){$('owner').value=p.ownerUrl;$('ownerNote').textContent='Hồ sơ từ cột E: '+p.accountName;if(!state.busy&&!state.running&&samePage()&&state.raw.size)try{filter();}catch(e){status(e.message);}}
  }
  $('posts').onclick=()=>job(async()=>{
    const previous=$('post').value,r=await rpc('listPosts');state.posts=r.posts;$('post').replaceChildren(new Option('Chọn đúng Post…',''));
    for(const p of r.posts)$('post').appendChild(new Option(p.row+'. '+p.label,p.id));
    if(state.posts.some(p=>p.id===previous))$('post').value=previous;
    const linked=r.posts.filter(p=>p.ownerUrl).length;applyOwner();
    status('Tiện ích 0.7.0 • Web app Bridge '+(r.version||'không rõ')+' • '+linked+'/'+r.posts.length+' bài có hồ sơ. '+(linked?'Chọn đúng Post để tự điền người đăng.':'Web app chưa trả hồ sơ. Kiểm tra bản triển khai và URL /exec đang dùng.'));
  });
  $('post').onchange=applyOwner;
  $('post').onclick=applyOwner;
  $('preview').onclick=()=>job(async()=>{const p=await payload(),r=await rpc('preview',p.data);state.previewHash=p.hash;status('Xem trước: '+r.newCount+' mới; '+r.existingCount+' đã có; '+r.manualReview.length+' cần đối chiếu; '+(r.phoneUpdates||0)+' dòng được bổ sung SĐT. Chưa ghi Sheet.');});
  $('publish').onclick=()=>job(async()=>{
    const p=await payload();if(p.hash!==state.previewHash)throw Error('Bấm Xem trước trên Sheet trước khi gửi.');if(!$('ack').checked)throw Error('Đánh dấu đã kiểm tra đúng Post, người đăng và danh sách.');
    if(!confirm('Gửi tên mới vào Organic ở trạng thái nháp? Không tự chọn Done.'))return;
    const r=await rpc('import',{...p.data,requestId:p.hash});resetPreview();
    if(r.queued){state.jobs=r.jobIds;status('Đã nhận yêu cầu. Lượt đối soát Sheet sẽ nhập tên; bấm Kiểm tra kết quả sau. Chưa được coi là nhập xong.');}
    else status('Không cần thêm; '+r.existingCount+' đã có, '+r.manualReview.length+' cần đối chiếu.');
  });
  $('jobs').onclick=()=>job(async()=>{if(!state.jobs.length)throw Error('Chưa có yêu cầu gửi trong bảng này.');const r=await rpc('jobStatus',{jobIds:state.jobs}),added=r.jobs.reduce((n,j)=>n+(j.result?.added||0),0),phonesUpdated=r.jobs.reduce((n,j)=>n+(j.result?.phonesUpdated||0),0),pending=r.jobs.filter(j=>['PENDING','PROCESSING'].includes(j.state)).length,errors=r.jobs.filter(j=>['ERROR','UNKNOWN'].includes(j.state));status('Đã thêm '+added+' dòng mới; '+phonesUpdated+' dòng bổ sung SĐT; '+pending+' phần chờ; '+errors.length+' phần lỗi.'+(errors.length?'\n'+errors.map(j=>j.error||'Không thấy trạng thái').join('\n'):''));});
})();
