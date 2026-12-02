import {supabase,requireAdmin,escapeHtml,prettyStatus} from "./supabase-client.js";const user=await requireAdmin();if(!user)throw Error("Admin access required");const tbody=document.querySelector(".shipments-panel tbody"),empty=document.querySelector(".shipments-panel .empty-state");const {data,error}=await supabase.from("parcels").select("id,tracking_id,origin,destination,status,updated_at").order("created_at",{ascending:false}).limit(8);if(error){empty.hidden=false;empty.innerHTML="<strong>Could not load parcels</strong><p>"+escapeHtml(error.message)+"</p>";}else if(data?.length){tbody.innerHTML=data.map(p=>`<tr><td><a class="draft-table-link" href="./create-shipment.html?id=${encodeURIComponent(p.id)}">${escapeHtml(p.tracking_id)}</a></td><td>${escapeHtml(prettyStatus(p.status))}</td><td>${escapeHtml(p.origin||"—")} → ${escapeHtml(p.destination||"—")}</td><td>${p.updated_at?new Date(p.updated_at).toLocaleDateString():"—"}</td></tr>`).join("");empty.hidden=true;}const metric=document.querySelector(".metric-blue .metric-copy strong");if(metric)metric.textContent=error?"—":String(data?.length??0);document.querySelectorAll(".nav-item").forEach(a=>{if(a.textContent.includes("Shipments"))a.href="./shipments.html";});document.querySelectorAll("[data-create-shipment]").forEach(a=>a.href="./create-shipment.html");
const chatThreads=document.getElementById("admin-chat-threads");
const chatMessages=document.getElementById("admin-chat-messages");
const chatSelected=document.getElementById("admin-chat-selected");
const chatForm=document.getElementById("admin-chat-send");
const chatFeedback=document.getElementById("admin-chat-feedback");
let activeChatId=null,chatRefreshBusy=false;
const chatEsc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
async function loadChatThreads(){
 if(chatRefreshBusy)return;chatRefreshBusy=true;
 const {data,error}=await supabase.rpc("admin_chat_list");
 if(error){chatThreads.innerHTML='<p class="chat-inbox-empty">'+chatEsc(error.message)+'</p>';chatRefreshBusy=false;return;}
 const rows=Array.isArray(data)?data:[];
 chatThreads.innerHTML=rows.map(t=>'<button type="button" class="admin-chat-thread '+(t.thread_id===activeChatId?'selected':'')+'" data-thread="'+chatEsc(t.thread_id)+'"><strong>'+chatEsc(t.customer_name)+'</strong><small>'+chatEsc(t.tracking_id)+' · '+chatEsc(t.customer_email)+'</small><span>'+chatEsc(t.last_message||"New conversation")+'</span><time>'+chatEsc(t.last_message_at?new Date(t.last_message_at).toLocaleString():"")+'</time></button>').join("")||'<p class="chat-inbox-empty">No customer conversations yet.</p>';
 chatThreads.querySelectorAll("[data-thread]").forEach(b=>b.addEventListener("click",()=>openAdminChat(b.dataset.thread,rows.find(t=>t.thread_id===b.dataset.thread))));
 chatRefreshBusy=false;
}
async function openAdminChat(id,thread){
 activeChatId=id;chatSelected.innerHTML='<strong>'+chatEsc(thread?.customer_name||"Customer")+'</strong><p>'+chatEsc(thread?.tracking_id||"")+' · '+chatEsc(thread?.customer_email||"")+'</p>';chatForm.hidden=false;
 await loadAdminMessages();await loadChatThreads();
}
async function loadAdminMessages(){
 if(!activeChatId)return;
 const {data,error}=await supabase.rpc("admin_chat_read",{p_thread_id:activeChatId});
 if(error){chatMessages.innerHTML='<p class="chat-inbox-empty">'+chatEsc(error.message)+'</p>';return;}
 const html=await Promise.all((data||[]).map(async m=>{let url="";if(m.image_path){const signed=await supabase.storage.from("shipment-chat").createSignedUrl(m.image_path,3600);url=signed.error?"":signed.data.signedUrl;}return '<article class="chat-message '+(m.sender_role==="admin"?"from-admin":"from-customer")+'"><small>'+chatEsc(m.sender_role==="admin"?"MERITS Support":m.sender_name)+' · '+chatEsc(m.created_at?new Date(m.created_at).toLocaleString():"")+'</small>'+(m.message?'<p>'+chatEsc(m.message)+'</p>':"")+(url?'<a class="admin-chat-image" href="'+chatEsc(url)+'" target="_blank" rel="noopener"><img src="'+chatEsc(url)+'" alt="Chat attachment"></a>':"")+'</article>'; }));
 chatMessages.innerHTML=html.join("")||'<p class="chat-inbox-empty">No messages yet.</p>';
 chatMessages.scrollTop=chatMessages.scrollHeight;
}
chatForm?.addEventListener("submit",async e=>{
 e.preventDefault();if(!activeChatId)return;
 const input=chatForm.elements.message,file=chatForm.elements.image?.files?.[0],button=chatForm.querySelector("button"),message=input.value.trim();
 if(!message&&!file)return;
 if(file&&(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>5*1024*1024)){chatFeedback.textContent="Choose a JPG, PNG or WebP image up to 5 MB.";chatFeedback.className="form-feedback error";return;}
 button.disabled=true;button.textContent="Sending…";chatFeedback.className="form-feedback";let imagePath=null;
 try{
  if(file){const ext=file.type==="image/jpeg"?"jpg":file.type.split("/")[1];imagePath=activeChatId+"/admin/"+crypto.randomUUID()+"."+ext;
   const up=await supabase.storage.from("shipment-chat").upload(imagePath,file,{contentType:file.type,upsert:false});if(up.error)throw up.error;}
  const {error}=await supabase.rpc("admin_chat_send",{p_thread_id:activeChatId,p_message:message,p_image_path:imagePath});if(error)throw error;
  input.value="";if(chatForm.elements.image)chatForm.elements.image.value="";const note=document.getElementById("admin-chat-image-name");if(note)note.textContent="";
  chatFeedback.textContent="Reply sent.";chatFeedback.className="form-feedback success";await loadAdminMessages();await loadChatThreads();
 }catch(err){chatFeedback.textContent=err.message||"Could not send reply.";chatFeedback.className="form-feedback error";}
 button.disabled=false;button.textContent="Send reply";
});
chatForm?.elements.image?.addEventListener("change",e=>{const note=document.getElementById("admin-chat-image-name");if(note)note.textContent=e.target.files[0]?.name||"";});
document.getElementById("admin-chat-refresh")?.addEventListener("click",async()=>{await loadChatThreads();await loadAdminMessages();});
if(chatThreads){await loadChatThreads();setInterval(async()=>{await loadChatThreads();await loadAdminMessages();},5000);}
