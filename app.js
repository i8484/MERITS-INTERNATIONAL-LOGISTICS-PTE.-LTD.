import { supabase } from "./supabase-client.js";
import { drawRouteMap } from "./route-map.js?v=7";

const toggle=document.querySelector(".menu-toggle");
const nav=document.querySelector(".site-nav");
toggle?.addEventListener("click",()=>{
  const open=nav.classList.toggle("open");
  toggle.setAttribute("aria-expanded",String(open));
});
nav?.querySelectorAll("a").forEach(a=>a.addEventListener("click",()=>{nav.classList.remove("open");toggle?.setAttribute("aria-expanded","false");}));

const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const pretty=v=>String(v||"In transit").replace(/[_-]+/g," ").replace(/\b\w/g,c=>c.toUpperCase());
const date=v=>{if(!v)return "";const d=new Date(v);return Number.isNaN(d.getTime())?"":new Intl.DateTimeFormat(undefined,{day:"numeric",month:"short",year:"numeric",...(String(v).includes("T")?{hour:"2-digit",minute:"2-digit"}:{})}).format(d);};


async function mountCustomerChat(box, trackingId){
  const key="merits-chat:"+trackingId.toLowerCase();
  let saved=null;
  try{const raw=localStorage.getItem(key);if(raw)saved=JSON.parse(raw);}catch{const raw=localStorage.getItem(key);if(raw)saved={token:raw};}
  if(typeof saved==="string")saved={token:saved};
  const launcher=box.querySelector(".tracking-chat-launch");
  if(!launcher)return;
  let token=saved?.token||"",threadId=saved?.thread_id||"",poller=null,opened=false;
  const overlay=document.createElement("div");
  overlay.className="customer-chat-overlay";
  overlay.hidden=true;
  overlay.innerHTML='<section class="customer-chat-dialog" role="dialog" aria-modal="true" aria-label="Chat with MERITS"><header class="customer-chat-dialog-head"><button type="button" class="customer-chat-back" aria-label="Close chat">←</button><div><strong>Chat with MERITS</strong><small>Private shipment support</small></div><span class="chat-secure-mark">🔒 Secure</span></header><div class="customer-chat-access"></div><div class="customer-chat-panel" hidden><div class="customer-chat-messages" aria-live="polite"></div><form class="customer-chat-send"><div class="chat-compose-tools"><label class="chat-image-pick">＋ Photo<input type="file" name="image" accept="image/jpeg,image/png,image/webp"></label><span class="chat-image-name"></span></div><textarea name="message" maxlength="4000" rows="2" placeholder="Write your message…"></textarea><button class="primary-btn" type="submit">Send</button></form><p class="chat-small-note">Your conversation is saved so you can return to it on this device.</p></div></section>';
  document.body.append(overlay);
  const access=overlay.querySelector(".customer-chat-access"),panel=overlay.querySelector(".customer-chat-panel"),list=overlay.querySelector(".customer-chat-messages"),form=overlay.querySelector(".customer-chat-send");
  const stopPolling=()=>{if(poller)clearInterval(poller);poller=null;};
  const close=()=>{overlay.hidden=true;stopPolling();opened=false;launcher.focus();};
  overlay.querySelector(".customer-chat-back").addEventListener("click",close);
  overlay.addEventListener("click",e=>{if(e.target===overlay)close();});
  document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!overlay.hidden)close();});
  const imageUrl=async path=>{const {data,error}=await supabase.storage.from("shipment-chat").createSignedUrl(path,3600);return error?"":data.signedUrl;};
  const renderMessages=async messages=>{
    const html=await Promise.all((messages||[]).map(async m=>{const url=m.image_path?await imageUrl(m.image_path):"";return '<article class="chat-message '+(m.sender_role==="customer"?"from-customer":"from-admin")+'"><small>'+esc(m.sender_role==="admin"?"MERITS Support":m.sender_name||"You")+' · '+esc(date(m.created_at))+'</small>'+(m.message?'<p>'+esc(m.message)+'</p>':"")+(url?'<a class="chat-image-link" href="'+esc(url)+'" target="_blank" rel="noopener"><img src="'+esc(url)+'" alt="Chat attachment" loading="lazy"></a>':"")+'</article>'; }));
    list.innerHTML=html.join("")||'<p class="chat-empty">No messages yet. Send us a message to get started.</p>';
    list.scrollTop=list.scrollHeight;
  };
  const load=async()=>{
    const {data,error}=await supabase.rpc("customer_chat_read",{p_tracking_id:trackingId,p_token:token});
    if(error){stopPolling();localStorage.removeItem(key);token="";threadId="";panel.hidden=true;showAccess("Your saved chat session has expired. Verify your registered email to continue the same conversation.");return;}
    await renderMessages(data);
  };
  const showAccess=notice=>{
    access.hidden=false;panel.hidden=true;
    access.innerHTML='<form class="customer-chat-start"><div class="chat-verify-copy"><h3>Continue your conversation</h3><p>Enter the sender email registered on this shipment. We will remember this device after verification.</p></div>'+(notice?'<p class="chat-feedback">'+esc(notice)+'</p>':"")+'<label>Registered sender email<input name="email" type="email" maxlength="254" autocomplete="email" placeholder="Registered email address" required></label><button class="primary-btn" type="submit">Verify and open chat</button></form>';
    access.querySelector("form").addEventListener("submit",async e=>{
      e.preventDefault();const f=e.currentTarget,b=f.querySelector("button");b.disabled=true;b.textContent="Verifying…";
      const {data,error}=await supabase.rpc("customer_chat_start",{p_tracking_id:trackingId,p_email:f.email.value.trim(),p_name:"Customer"});
      if(error){f.insertAdjacentHTML("beforeend",'<p class="chat-feedback">'+esc(error.message)+'</p>');b.disabled=false;b.textContent="Verify and open chat";return;}
      token=data.token;threadId=data.thread_id;localStorage.setItem(key,JSON.stringify({token,thread_id:threadId,}));
      access.hidden=true;panel.hidden=false;await load();stopPolling();if(token)poller=setInterval(load,5000);
    });
  };
  const open=async()=>{
    if(opened)return;opened=true;overlay.hidden=false;access.hidden=false;panel.hidden=true;
    if(token){
      const {data,error}=await supabase.rpc("customer_chat_identity",{p_tracking_id:trackingId,p_token:token});
      if(error){token="";threadId="";localStorage.removeItem(key);showAccess("Please verify your registered email to continue.");return;}
      threadId=data.thread_id;access.hidden=true;panel.hidden=false;await load();if(token)poller=setInterval(load,5000);
    }else showAccess();
    overlay.querySelector(".customer-chat-back").focus();
  };
  launcher.addEventListener("click",open);
  overlay.querySelector(".chat-image-pick input").addEventListener("change",e=>{overlay.querySelector(".chat-image-name").textContent=e.target.files[0]?.name||"";});
  form.addEventListener("submit",async e=>{
    e.preventDefault();if(!token||!threadId)return;
    const input=form.elements.message,file=form.elements.image.files[0],button=form.querySelector("button"),message=input.value.trim();
    if(!message&&!file)return;
    if(file&&(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>5*1024*1024)){alert("Choose a JPG, PNG or WebP image up to 5 MB.");return;}
    button.disabled=true;button.textContent="Sending…";let imagePath=null;
    try{
      if(file){const ext=file.type==="image/jpeg"?"jpg":file.type.split("/")[1];imagePath=threadId+"/"+token+"/"+crypto.randomUUID()+"."+ext;
        const up=await supabase.storage.from("shipment-chat").upload(imagePath,file,{contentType:file.type,upsert:false});
        if(up.error)throw up.error;
      }
      const {error}=await supabase.rpc("customer_chat_send",{p_tracking_id:trackingId,p_token:token,p_message:message,p_image_path:imagePath});
      if(error)throw error;
      input.value="";form.elements.image.value="";overlay.querySelector(".chat-image-name").textContent="";await load();
    }catch(err){alert("Your message could not be sent: "+(err.message||"Please try again."));}
    button.disabled=false;button.textContent="Send";
  });
}
async function lookupShipment(id,box){
  box.className="tracking-result";
  box.innerHTML='<div class="loading-state"><span class="spinner"></span><h2>Finding your shipment</h2><p>Retrieving the latest available tracking information…</p></div>';
  try{
    const safeFields="tracking_id,origin,destination,status,estimated_delivery,delivered_at,public_notes,created_at,updated_at,route_data,sender_name,sender_email,recipient_name,recipient_email,recipient_phone,recipient_address,package_description,package_count,weight_kg,shipping_method,service_level,dispatched_at";
    const lookup=await supabase.from("public_tracking_customer").select(safeFields).ilike("tracking_id",id).maybeSingle();
    let p=lookup.data;
    // Fallback to the same public-safe columns on the published parcel row if the view is stale.
    if(lookup.error||!p){
      const fallback=await supabase.from("parcels").select(safeFields).eq("is_published",true).ilike("tracking_id",id).maybeSingle();
      if(fallback.error)throw new Error("Tracking lookup failed: "+(lookup.error?.message||fallback.error.message));
      p=fallback.data;
    }
    if(!p){box.className="tracking-result";box.innerHTML='<div class="notice-state"><span class="notice-symbol">?</span><h2>Shipment not found</h2><p>Check the tracking reference and try again. Make sure there are no extra spaces.</p></div>';return;}
    const {data:events,error:eventError}=await supabase.from("public_tracking_events").select("status,location,description,event_time,movement_tag,image_urls").eq("tracking_id",p.tracking_id).order("event_time",{ascending:false});
    if(eventError)console.warn("Tracking history unavailable:",eventError);
    const latestLocation=p.route_data?.current_position?.label||(events||[]).find(e=>e.location)?.location||"";
    const detail=(label,value)=>value?`<div class="tracking-detail"><small>${esc(label)}</small><strong>${esc(value)}</strong></div>`:"";
    const contact=value=>value?`<a href="tel:${esc(value)}">${esc(value)}</a>`:"";
    const status=pretty(p.status),delivered=String(p.status||"").toLowerCase()==="delivered"||Boolean(p.delivered_at);
    const history=(events||[]).map((e,i)=>{
      const photos=(Array.isArray(e.image_urls)?e.image_urls:[]).slice(0,2).map((url,n)=>
        '<a href="'+esc(url)+'" target="_blank" rel="noopener"><img src="'+esc(url)+'" alt="Shipment photo '+(n+1)+'" loading="lazy"></a>'
      ).join("");
      return '<li class="tracking-step '+(i===0?'is-latest':'')+'"><span class="timeline-marker"></span><div class="timeline-copy"><div class="timeline-heading"><strong>'+esc(e.movement_tag||pretty(e.status))+'</strong><time>'+esc(date(e.event_time))+'</time></div>'+
        (e.location?'<p class="timeline-location">⌖ '+esc(e.location)+'</p>':'')+
        (e.description?'<p>'+esc(e.description)+'</p>':'')+
        (photos?'<div class="tracking-event-photos">'+photos+'</div>':'')+
        '</div></li>';
    }).join("")||'<li class="tracking-step is-latest"><span class="timeline-marker"></span><div class="timeline-copy"><strong>'+esc(status)+'</strong><p>No public scan updates have been added yet.</p></div></li>';
    box.className="tracking-result";
    box.innerHTML=`<div class="tracking-topline"><div><span class="tracking-kicker">SHIPMENT REFERENCE</span><h2>${esc(p.tracking_id)}</h2><p>Your shipment tracking details</p></div><span class="status-pill ${delivered?"status-delivered":""}"><i></i>${esc(status)}</span></div>
      <section class="tracking-safety"><span class="safety-icon" aria-hidden="true">🛡️</span><div><strong>This tracking number is registered in our shipping system.</strong><p>Shipment details below are provided for your tracking reference.</p></div></section>
      <section class="tracking-detail-panel"><div class="tracking-details-grid">
        ${detail("SENDER NAME",p.sender_name)}
        ${detail("SENDER EMAIL",p.sender_email)}
        ${detail("RECEIVER NAME",p.recipient_name)}
        ${detail("RECEIVER CONTACT",p.recipient_phone)}
        ${detail("RECEIVER EMAIL",p.recipient_email)}
        ${detail("RECEIVER ADDRESS",p.recipient_address)}
        ${detail("PACKAGE DESCRIPTION",p.package_description)}
        ${detail("NUMBER OF PACKAGES",p.package_count!=null?String(p.package_count):"")}
        ${detail("PACKAGE WEIGHT",p.weight_kg!=null?p.weight_kg+" kg":"")}
        ${detail("SHIPPING SERVICE",p.service_level||p.shipping_method)}
        ${detail("DATE REGISTERED",date(p.created_at))}
        ${detail("DATE DISPATCHED",date(p.dispatched_at))}
        ${detail("CURRENT LOCATION",latestLocation)}
      </div></section>
      <section class="route-card"><div class="route-point"><span>ORIGIN</span><strong>${esc(p.origin||"Not provided")}</strong></div><span class="route-connector">›</span><div class="route-point route-destination"><span>DESTINATION</span><strong>${esc(p.destination||"Not provided")}</strong></div></section>
      <section class="delivery-summary"><div class="delivery-item"><small>${delivered?"DELIVERED ON":"ESTIMATED DELIVERY"}</small><strong>${esc(date(delivered?p.delivered_at:p.estimated_delivery)||(delivered?"Delivered":"To be confirmed"))}</strong></div><div class="delivery-item"><small>LAST UPDATED</small><strong>${esc(date(p.updated_at)||"Not available")}</strong></div></section>
      ${p.public_notes?`<aside class="tracking-note"><strong>Shipment note</strong><p>${esc(p.public_notes)}</p></aside>`:""}
      ${p.route_data&&p.route_data.origin&&p.route_data.destination?`<section class="customer-route-map"><div class="customer-map-heading"><div><span class="tracking-kicker">SHIPMENT ROUTE</span><h3>Journey overview</h3></div><span>Route map</span></div><div id="customer-route-map" class="customer-route-map-canvas"></div><p class="customer-map-note">${p.route_data.current_position?`Current parcel position: ${esc(p.route_data.current_position.label||"Position updated by MERITS")}.`:"The parcel’s current position has not been set yet."} Admin-updated route display — not live GPS.</p></section>`:""}
      <section class="tracking-history"><div class="history-heading"><div><span class="tracking-kicker">SHIPMENT ACTIVITY</span><h3>Tracking history</h3></div><span>${(events||[]).length} update${(events||[]).length===1?"":"s"}</span></div><ol class="public-timeline">${history}</ol></section>
      <section class="tracking-chat-invite"><div><span class="tracking-kicker">NEED ASSISTANCE?</span><h3>Have a question about this shipment?</h3><p>Open a private conversation with our support team. Your chat history will be saved.</p></div><button type="button" class="primary-btn tracking-chat-launch">Chat with us</button></section>
      <p class="tracking-footnote">Information shown reflects the latest updates published by MERITS INTERNATIONAL LOGISTICS.</p>`;
    const mapNode=box.querySelector("#customer-route-map");
    if(mapNode){try{await drawRouteMap(mapNode,p.route_data);}catch(mapError){console.warn("Shipment map unavailable:",mapError);mapNode.innerHTML='<p class="map-unavailable">Map preview is temporarily unavailable.</p>';}}
    await mountCustomerChat(box,p.tracking_id);
  }catch(err){console.error("Tracking lookup error:",err);box.innerHTML='<div class="notice-state"><span class="notice-symbol">!</span><h2>Tracking temporarily unavailable</h2><p>We could not retrieve the shipment details. Please try again shortly.</p></div>';}
}

const trackForm=document.getElementById("track-form");
if(trackForm){
  const input=trackForm.querySelector('input[name="tracking"]')||trackForm.querySelector("input");
  const isTrackingPage=document.body.dataset.page==="tracking";
  const params=new URLSearchParams(location.search);
  if(params.get("tracking")&&input)input.value=params.get("tracking");
  trackForm.addEventListener("submit",e=>{
    e.preventDefault();
    const id=input?.value.trim();
    if(!id){input?.focus();return;}
    if(!isTrackingPage){location.href=`tracking.html?tracking=${encodeURIComponent(id)}`;return;}
    const box=document.getElementById("tracking-result");
    if(box)lookupShipment(id,box);
  });
  if(isTrackingPage&&params.get("tracking"))trackForm.requestSubmit();
}

document.querySelectorAll("[data-local-form]").forEach(form=>form.addEventListener("submit",e=>{
  e.preventDefault();
  const note=form.querySelector("[data-form-note]");
  if(note)note.textContent="Thank you. This enquiry form is a design preview and is not connected to a submission service yet. Please contact MERITS directly.";
}));
const chat=document.getElementById("chat");
document.getElementById("chat-launcher")?.addEventListener("click",()=>chat.hidden=!chat.hidden);
document.getElementById("chat-close")?.addEventListener("click",()=>chat.hidden=true);

/* Essential-storage notice: this site does not use advertising or analytics cookies. */
const cookieNotice=document.getElementById("cookie-notice");
if(cookieNotice){
  let seen=false;try{seen=localStorage.getItem("merits-cookie-notice-v1")==="seen";}catch{}
  cookieNotice.hidden=seen;
  document.getElementById("cookie-notice-close")?.addEventListener("click",()=>{
    cookieNotice.hidden=true;try{localStorage.setItem("merits-cookie-notice-v1","seen");}catch{}
  });
}


/* Public quote and contact enquiry submission */
document.querySelectorAll("[data-enquiry-form]").forEach(form=>{
  form.addEventListener("submit",async event=>{
    event.preventDefault();
    const note=form.querySelector("[data-form-note]");
    const button=form.querySelector('button[type="submit"]');
    const setNote=(message,state)=>{if(note){note.textContent=message;note.className="form-note form-feedback "+state;}};
    if(form.elements.website?.value)return;
    if(!form.reportValidity())return;
    const values=Object.fromEntries(new FormData(form).entries());
    const consent=values.privacy_consent==="on";
    if(!consent){setNote("Please confirm the privacy notice before sending.", "error");return;}
    const payload={...values};delete payload.name;delete payload.email;delete payload.phone;delete payload.subject;delete payload.privacy_consent;delete payload.website;
    const enquiryType=form.dataset.enquiryType;
    if(!["quote","contact"].includes(enquiryType)){setNote("This form is not configured. Please contact us through the tracking chat.", "error");return;}
    button.disabled=true;const oldLabel=button.textContent;button.textContent="Sending securely…";setNote("Saving your enquiry…","info");
    try{
      const {error}=await supabase.from("website_enquiries").insert({
        enquiry_type:enquiryType,
        name:String(values.name||"").trim(),
        email:String(values.email||"").trim().toLowerCase(),
        phone:String(values.phone||"").trim()||null,
        subject:String(values.subject|| (enquiryType==="quote"?"Shipping quote request":"Website contact")).trim(),
        details:payload
      });
      if(error)throw error;
      form.reset();
      setNote(enquiryType==="quote"?"Thank you. Your quote request has been received and saved. The MERITS team can now review it in the Quote Requests inbox.":"Thank you. Your message has been received and saved. The MERITS team can now review it in the Contact Messages inbox.","success");
      button.textContent="Sent successfully";
    }catch(error){
      console.error("Enquiry submission failed",error);
      setNote("We could not save your enquiry just now. Please check your connection and try again. Your form details have not been sent.","error");
      button.disabled=false;button.textContent=oldLabel;
    }
  });
});
