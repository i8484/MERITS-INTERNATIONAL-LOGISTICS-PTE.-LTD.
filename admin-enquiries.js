import {supabase,requireAdmin,escapeHtml} from "./supabase-client.js";
const user=await requireAdmin();if(!user)throw Error("Admin access required");
const kind=document.body.dataset.enquiryType,list=document.querySelector("[data-enquiry-list]"),count=document.querySelector("[data-enquiry-count]");
let allRows=[],filter="all",query="";
const esc=escapeHtml;
const pretty=s=>String(s||"").replaceAll("_"," ").replace(/\b\w/g,c=>c.toUpperCase());
const formatDate=s=>s?new Date(s).toLocaleString(undefined,{dateStyle:"medium",timeStyle:"short"}):"";
function detail(label,value){if(value===null||value===undefined||value==="")return "";return '<div class="enquiry-detail"><b>'+esc(label)+'</b><span>'+esc(typeof value==="object"?JSON.stringify(value):String(value))+'</span></div>';}
function render(){
 const rows=allRows.filter(r=>(filter==="all"||r.status===filter)&&(!query||[r.name,r.email,r.phone,r.subject,JSON.stringify(r.details)].join(" ").toLowerCase().includes(query)));
 count.textContent=rows.length+" shown · "+allRows.length+" total";
 list.innerHTML=rows.map(r=>{
  const entries=Object.entries(r.details||{}).filter(([k,v])=>!["privacy_consent","website"].includes(k)&&v!==""&&v!==null&&v!==undefined);
  const labels={method:"Shipping method",origin:"Origin",destination:"Destination",package:"Cargo type",weight:"Weight (kg)",quantity:"Packages",ready_date:"Ready date",message:"Message / cargo details"};
  return '<article class="enquiry-card" data-id="'+esc(r.id)+'"><div class="enquiry-card-head"><div><h3>'+esc(r.name)+'</h3><small>Received '+esc(formatDate(r.created_at))+' · Ref '+esc(r.id.slice(0,8).toUpperCase())+'</small></div><span class="enquiry-status">'+esc(pretty(r.status))+'</span></div><div class="enquiry-contact-line"><a href="mailto:'+esc(r.email)+'">'+esc(r.email)+'</a>'+(r.phone?'<a href="tel:'+esc(r.phone)+'">'+esc(r.phone)+'</a>':"")+'</div><strong>'+esc(r.subject|| (kind==="quote"?"Shipping quote request":"Website contact"))+'</strong><div class="enquiry-details">'+entries.map(([k,v])=>detail(labels[k]||pretty(k),v)).join("")+'</div><div class="enquiry-card-actions"><label>Status <select data-status>'+["new","in_progress","replied","closed"].map(s=>'<option value="'+s+'" '+(r.status===s?"selected":"")+'>'+pretty(s)+'</option>').join("")+'</select></label><button type="button" data-save>Save status</button><span data-feedback role="status"></span></div></article>';
 }).join("")||'<div class="enquiry-empty">No '+(filter==="all"?"":pretty(filter).toLowerCase()+" ")+'enquiries found.</div>';
 list.querySelectorAll("[data-save]").forEach(btn=>btn.addEventListener("click",async()=>{
  const card=btn.closest("[data-id]"),id=card.dataset.id,status=card.querySelector("[data-status]").value,feedback=card.querySelector("[data-feedback]");
  btn.disabled=true;btn.textContent="Saving…";
  const {error}=await supabase.from("website_enquiries").update({status,updated_at:new Date().toISOString()}).eq("id",id);
  if(error){feedback.textContent=error.message;feedback.style.color="#b13c45";}else{feedback.textContent="Saved";feedback.style.color="#18794e";const row=allRows.find(x=>x.id===id);if(row)row.status=status;card.querySelector(".enquiry-status").textContent=pretty(status);render();}
  btn.disabled=false;btn.textContent="Save status";
 }));
}
async function load(){list.innerHTML='<div class="enquiry-empty">Loading enquiries…</div>';const {data,error}=await supabase.from("website_enquiries").select("id,enquiry_type,name,email,phone,subject,details,status,created_at,updated_at").eq("enquiry_type",kind).order("created_at",{ascending:false}).limit(250);if(error){list.innerHTML='<div class="enquiry-empty">Could not load inbox: '+esc(error.message)+'</div>';count.textContent="Inbox unavailable";return;}allRows=data||[];render();}
document.querySelectorAll("[data-filter]").forEach(b=>b.addEventListener("click",()=>{filter=b.dataset.filter;document.querySelectorAll("[data-filter]").forEach(x=>x.classList.toggle("active",x===b));render();}));
document.querySelector("[data-enquiry-search]")?.addEventListener("input",e=>{query=e.target.value.trim().toLowerCase();render();});
document.querySelector("[data-refresh]")?.addEventListener("click",load);
await load();
setInterval(load,30000);
