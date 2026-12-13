(function(root){
  'use strict';
  const hosts=new Set(['facebook.com','www.facebook.com','m.facebook.com','mbasic.facebook.com','web.facebook.com']);
  const reserved=new Set('groups posts reel reels watch photo photos videos share login checkpoint help settings privacy policies marketplace events hashtag stories story.php permalink.php comment search home.php friends notifications'.split(' '));
  function profileKey(value){
    let u;try{u=new URL(value);}catch{return null;}
    if(!['http:','https:'].includes(u.protocol)||!hosts.has(u.hostname)||u.username||u.password)return null;
    let p;try{p=u.pathname.split('/').filter(Boolean).map(decodeURIComponent);}catch{return null;}
    if(p.length===1&&p[0]==='profile.php'&&/^\d+$/.test(u.searchParams.get('id')||''))return 'fbid:'+u.searchParams.get('id');
    if(p.length===4&&p[0]==='groups'&&p[2]==='user'&&/^\d+$/.test(p[3]))return 'fbid:'+p[3];
    if(p.length>=3&&p[0]==='people'&&/^\d+$/.test(p.at(-1)))return 'fbid:'+p.at(-1);
    if(p.length===1&&/^\d+$/.test(p[0]))return 'fbid:'+p[0];
    if(p.length===1&&/^[a-z\d._-]+$/i.test(p[0])&&!reserved.has(p[0].toLowerCase()))return 'fbuser:'+p[0].toLowerCase();
    return null;
  }
  function profileUrl(key){return key?.startsWith('fbid:')?'https://www.facebook.com/profile.php?id='+key.slice(5):key?.startsWith('fbuser:')?'https://www.facebook.com/'+key.slice(7):'';}
  function postIdentity(value){
    let u;try{u=new URL(value);}catch{return null;}
    if(u.protocol!=='https:'||!hosts.has(u.hostname)||u.username||u.password)return null;
    const p=u.pathname.split('/').filter(Boolean),idx=p.indexOf('posts');
    if(idx>=0&&p[idx+1])return {kind:'post',key:p[idx+1]};
    if(p.includes('permalink')&&p.at(-1)!=='permalink')return {kind:'post',key:p.at(-1)};
    const id=u.searchParams.get('story_fbid');if(id)return {kind:'post',key:id};
    if(p[0]==='share'&&p[1]==='p'&&p[2])return {kind:'share',key:p[2]};
    return null;
  }
  function comparePosts(a,b){const x=postIdentity(a),y=postIdentity(b);if(!x||!y)return 'invalid';if(x.kind===y.kind&&x.key===y.key)return 'same';if(x.kind==='share'||y.kind==='share'||x.key.startsWith('pfbid')!==y.key.startsWith('pfbid'))return 'confirm';return 'different';}
  function commentText(card,author,doc,isComment){
    // textContent joins unrelated spans: a phone followed by “2w” becomes
    // 09712833232w. Read separate visible text nodes instead. A phone itself
    // can be a Facebook link/button, so never discard all role=button nodes.
    const walker=doc.createTreeWalker(card,4),parts=[];let node;
    while((node=walker.nextNode())){
      const parent=node.parentElement;if(!parent||!String(node.nodeValue||'').trim())continue;
      if(parent.closest('script,style,svg,[hidden]')||!parent.getClientRects().length)continue;
      if(author.contains(parent)||parent===author)continue;
      let article=parent.closest('[role="article"]'),reply=false;
      while(article&&article!==card){if(isComment(article)){reply=true;break;}article=article.parentElement?.closest('[role="article"]');}
      if(reply)continue;parts.push(node.nodeValue.trim());
    }
    return parts.join(' ');
  }
  function phoneNumbers(text){
    // Candidates only: no inference that the commenter owns the number.
    const out=new Set(),chunks=String(text||'').replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g,'').match(/(?<!\d)(?:(?:\+84|0084|0)[ ().\-\u00a0]*[35789](?:[ ().\-\u00a0]*\d){8}|(?:\+84|0084|0)[ ().\-\u00a0]*2(?:[ ().\-\u00a0]*\d){9})(?!\d)/g)||[];
    for(const raw of chunks){let n=raw.replace(/\D/g,'');if(n.startsWith('0084'))n='0'+n.slice(4);else if(n.startsWith('84'))n='0'+n.slice(2);
      if(/^(?:0[35789]\d{8}|02\d{9})$/.test(n))out.add(n);
    }return [...out];
  }
  function rememberComment(map,row){
    // Preserve different comments by the same person, and numbers revealed later.
    const key=profileKey(row.profile_url)+'|'+row.name+'|'+String(row.comment_text||'');map.set(key,row);
  }
  // Tài khoản ẩn danh trong nhóm Facebook: chỉ giữ khi bình luận có số điện thoại.
  const ANON=/^(người tham gia ẩn danh|thành viên ẩn danh|người dùng ẩn danh|ẩn danh|anonymous( participant| member| user)?|người dùng facebook|facebook user)$/i;
  // Bí danh nhóm Facebook dạng TínhTừDanhTừ+số (vd YellowCranberry5147): chỉ là ẩn danh khi link hồ sơ KHÔNG phải link vanity (facebook.com/<tên>) hoặc không có link.
  const ANON_ALIAS=/^[A-Z][a-z]+(?:[A-Z][a-z]+)+\d{2,5}$/;
  function isVanityUrl(url){let u;try{u=new URL(url);}catch{return false;}const p=u.pathname.split('/').filter(Boolean);return p.length===1&&/^[a-z\d._-]+$/i.test(p[0])&&!/^\d+$/.test(p[0])&&p[0]!=='profile.php'&&!reserved.has(p[0].toLowerCase());}
  function isAnonymous(name,url){const s=String(name||'').replace(/\s+/g,' ').trim();return ANON.test(s)||(ANON_ALIAS.test(s)&&!(url&&isVanityUrl(url)));}
  // Nhãn trợ năng của Facebook không phải tên người (tên chữ không-Latin vẫn hợp lệ).
  const JUNK_NAME=/^(?:online status indicator|status indicator|active now|active|online|offline|dang hoat dong|hoat dong .* truoc|active .* ago|verified account|tai khoan da xac minh|da xac minh|profile picture|anh dai dien)$/;
  const foldName=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').replace(/Đ/g,'D').toLowerCase().replace(/\s+/g,' ').trim();
  function isJunkName(name){const f=foldName(name);return !f||JUNK_NAME.test(f);}
  function pickName(cands){for(const c of cands||[])for(const line of String(c==null?'':c).split('\n')){const t=line.replace(/\s+/g,' ').trim();if(t.length>=2&&t.length<=200&&!isJunkName(t))return t;}return '';}
  function uniquePeople(rows,ownerUrl){
    const owner=profileKey(ownerUrl);if(!owner)throw Error('Chọn/nhập link hồ sơ người đăng bài trước khi lọc.');
    const out=new Map(),stats={observed:rows.length,owner:0,duplicates:0,unidentified:0,anonymous:0};
    for(const row of rows){const name=String(row.name||'').replace(/\s+/g,' ').trim().slice(0,200),key=profileKey(row.profile_url);if(!key||!name){stats.unidentified++;continue;}if(key===owner){stats.owner++;continue;}const phones=phoneNumbers(row.comment_text);let shown=name;if(isAnonymous(name,row.profile_url)){if(!phones.length){stats.anonymous++;continue;}shown='Ẩn danh ('+phones[0]+')';}if(out.has(key)){stats.duplicates++;const existing=out.get(key);existing.phones=[...new Set([...existing.phones,...phones])];continue;}out.set(key,{name:shown,profile_url:profileUrl(key),author_key:key,phones});}
    return {people:[...out.values()],stats};
  }
  function csv(people,post){const safe=v=>/^[\s]*[=+\-@]/.test(v)?"'"+v:v;const q=v=>'"'+safe(String(v)).replaceAll('"','""')+'"';return '\ufeff'+[['Tên KH','Post','SĐT trong bình luận','Link hồ sơ','Mã người Facebook'],...people.map(x=>[x.name,post,(x.phones||[]).join(' / '),x.profile_url,x.author_key])].map(r=>r.map(q).join(',')).join('\r\n');}
  function validEndpoint(value){try{const u=new URL(value);return u.protocol==='https:'&&u.hostname==='script.google.com'&&!u.username&&!u.password&&!u.search&&!u.hash&&/^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(u.pathname);}catch{return false;}}
  const api={isAnonymous,isJunkName,pickName,profileKey,profileUrl,postIdentity,comparePosts,uniquePeople,commentText,phoneNumbers,rememberComment,csv,validEndpoint};
  root.BBOrganicCore=api;if(typeof module!=='undefined')module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
