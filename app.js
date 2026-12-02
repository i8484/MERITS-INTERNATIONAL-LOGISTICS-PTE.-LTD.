import { supabase } from "./supabase-client.js";
import { drawRouteMap } from "./route-map.js?v=7";

const toggle=document.querySelector(".menu-toggle");
const nav=document.querySelector(".nav");
toggle?.addEventListener("click",()=>{
  const open=nav.classList.toggle("open");
  toggle.setAttribute("aria-expanded",String(open));
});
nav?.querySelectorAll("a").forEach(a=>a.addEventListener("click",()=>nav.classList.remove("open")));

const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const pretty=v=>String(v||"In transit").replace(/[_-]+/g," ").replace(/\b\w/g,c=>c.toUpperCase());
const date=v=>{if(!v)return "";const d=new Date(v);return Number.isNaN(d.getTime())?"":new Intl.DateTimeFormat(undefined,{day:"numeric",month:"short",year:"numeric",...(String(v).includes("T")?{hour:"2-digit",minute:"2-digit"}:{})}).format(d);};

async function lookupShipment(id,box){
  box.className="tracking-result";
  box.innerHTML='<div class="loading-state"><span class="spinner"></span><h2>Finding your shipment</h2><p>Retrieving the latest available tracking information…</p></div>';
  try{
    const safeFields="tracking_id,origin,destination,status,estimated_delivery,delivered_at,public_notes,created_at,updated_at,route_data,sender_name,sender_email,sender_phone,sender_address,recipient_name,recipient_email,recipient_phone,recipient_address,package_description,package_count,weight_kg,shipping_method,service_level,dispatched_at";
    const lookup=await supabase.from("public_tracking").select(safeFields).ilike("tracking_id",id).maybeSingle();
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
        ${detail("SENDER CONTACT",p.sender_phone)}
        ${detail("SENDER EMAIL",p.sender_email)}
        ${detail("SENDER ADDRESS",p.sender_address)}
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
      <p class="tracking-footnote">Information shown reflects the latest updates published by MERITS INTERNATIONAL LOGISTICS.</p>`;
    const mapNode=box.querySelector("#customer-route-map");
    if(mapNode){try{await drawRouteMap(mapNode,p.route_data);}catch(mapError){console.warn("Shipment map unavailable:",mapError);mapNode.innerHTML='<p class="map-unavailable">Map preview is temporarily unavailable.</p>';}}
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
