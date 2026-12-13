'use strict';
const el=id=>document.getElementById(id),status=t=>{el('status').textContent=t;};
chrome.runtime.sendMessage({type:'GET_CONFIG'}).then(r=>{if(r.ok){el('endpoint').value=r.endpoint||'';el('token').value=r.token||'';}else status(r.error);});
el('generate').onclick=()=>{const bytes=crypto.getRandomValues(new Uint8Array(32));el('token').value=btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');status('Đã tạo mã trên máy. Chép sang Script Property rồi lưu kết nối.');};
el('copy').onclick=async()=>{try{await navigator.clipboard.writeText(el('token').value);status('Đã chép mã. Không gửi trong chat.');}catch{status('Chưa chép được; chọn và chép mã thủ công.');}};
el('save').onclick=async()=>{
  try{const endpoint=el('endpoint').value.trim(),token=el('token').value.trim();if(!BBOrganicCore.validEndpoint(endpoint))throw Error('Cần URL Apps Script đúng dạng /exec.');if(token.length<32)throw Error('Mã kết nối cần ít nhất 32 ký tự.');
    const allowed=await chrome.permissions.request({origins:['https://script.google.com/*','https://script.googleusercontent.com/*']});if(!allowed)throw Error('Chưa cấp quyền kết nối Google. Thu thập và CSV vẫn dùng được.');
    const r=await chrome.runtime.sendMessage({type:'SAVE_CONFIG',endpoint,token});if(!r.ok)throw Error(r.error);status('Đã lưu kết nối riêng trong tiện ích. Quay lại bài Facebook để sử dụng.');
  }catch(e){status(e.message);}
};
