import {supabase,requireAdmin,escapeHtml} from "./supabase-client.js";
import {drawRouteMap,reverseGeocode,geocodePlace} from "./route-map.js?v=7";
const select=document.getElementById("position-parcel");
const host=document.getElementById("position-map");
const status=document.getElementById("position-status");
const label=document.getElementById("position-label");
const save=document.getElementById("save-position");
const useLocation=document.getElementById("use-my-location");
let parcels=[],current=null,map=null,dirty=false,busy=false,moveMode=false,admin=null;
const tell=(message,kind="info")=>{status.textContent=message;status.className="route-editor-status "+kind;};
const valid=p=>p&&Number.isFinite(Number(p.lat))&&Number.isFinite(Number(p.lng));
function updateLabel(){label.textContent=current?.current_position?.label?"Current position: "+current.current_position.label:"Current position: not set";}
async function draw(){
 if(map){map.remove();map=null;}host.innerHTML="";
 if(!current)return;
 const route=current.route_data||{};
 map=await drawRouteMap(host,{...route,current_position:route.current_position||null},{interactive:true,
  onMapClick:moveMode?async point=>{if(busy)return;busy=true;try{const name=await reverseGeocode(point.lat,point.lng);setPosition({...point,label:name});}catch(e){tell(e.message,"error");}finally{busy=false;}}:null,
  onCurrentPositionChange:moveMode?point=>setPosition({...point,label:"Manually moved ship marker"}):null
 });
 if(moveMode&&map?.dragging)map.dragging.disable();
 setTimeout(()=>map?.invalidateSize(),150);
}
function setMoveMode(enabled){moveMode=enabled;const b=document.getElementById("position-move-mode");b.textContent=enabled?"✓ Pin mode ON — tap anywhere to place ship":"🚢 Pin ship anywhere on map";b.classList.toggle("active",enabled);draw().catch(e=>tell(e.message,"error"));tell(enabled?"Pin mode is ON. Tap any point on the map, even off the planned route, to place the 🚢 ship marker. Drag the marker to fine-tune its position.":"Pin mode is OFF. Turn it on to place or move the ship marker.","info");}
document.getElementById("position-move-mode").addEventListener("click",()=>setMoveMode(!moveMode));

const positionSearch=document.getElementById("position-search");
document.getElementById("set-position-by-search").addEventListener("click",async()=>{
 if(!current){tell("Select a parcel first.","error");return;}
 const query=positionSearch.value.trim();if(!query){positionSearch.focus();tell("Enter the current town, city, port or address first.","error");return;}
 const b=document.getElementById("set-position-by-search");b.disabled=true;b.textContent="Finding location…";
 try{
  const point=await geocodePlace(query);
  point.label=query;
  setPosition(point,false);
  await draw();
  await savePosition(true);
  tell("Ship marker placed and saved at "+query+". It will remain on the customer tracking map until you remove it.","success");
 }
 catch(e){tell(e.message,"error");}
 finally{b.disabled=false;b.textContent="Place ship at this address";}
});
function setPosition(point,redrawMap=true){current.route_data={...(current.route_data||{}),current_position:point,updated_at:new Date().toISOString()};dirty=true;save.disabled=false;updateLabel();if(redrawMap)draw().catch(e=>tell(e.message,"error"));tell("Position changed. Save to publish this location to customer tracking.","success");}
async function loadSelected(){
 const id=select.value;current=parcels.find(p=>p.id===id)||null;dirty=false;save.disabled=!current;
 if(!current){if(map){map.remove();map=null;}host.innerHTML="";label.textContent="Choose a parcel to view its route";document.getElementById("publish-movement").disabled=true;return;}
 document.getElementById("publish-movement").disabled=false;
 if(!current.route_data?.origin||!current.route_data?.destination){tell("This parcel has no saved route yet. Add its route in Edit Parcel before updating its map position.","error");}
 else tell("Tap “Pin ship anywhere on map”, then tap any point on the map to place the ship marker.","info");
 updateLabel();await draw();
}
async function start(){
 const user=await requireAdmin();if(!user)return;admin=user;
 tell("Loading parcels…");
 const {data,error}=await supabase.from("parcels").select("id,tracking_id,origin,destination,route_data,is_published").order("updated_at",{ascending:false});
 if(error)throw error;parcels=data||[];
 select.innerHTML='<option value="">Select a parcel…</option>'+parcels.map(p=>'<option value="'+escapeHtml(p.id)+'">'+escapeHtml(p.tracking_id||"No tracking ID")+' — '+escapeHtml(p.origin||"Origin not set")+' → '+escapeHtml(p.destination||"Destination not set")+(p.is_published?" (Published)":" (Private)")+'</option>').join("");
 tell(parcels.length?"Select a parcel to begin.":"No parcels found. Create a parcel first.","info");
}
select.addEventListener("change",()=>loadSelected().catch(e=>tell(e.message,"error")));
useLocation.addEventListener("click",()=>{
 if(!current){tell("Select a parcel first.","error");return;}
 if(!navigator.geolocation){tell("This browser does not support location access. Click the map to set the position manually.","error");return;}
 useLocation.disabled=true;tell("Requesting your device location…");
 navigator.geolocation.getCurrentPosition(async pos=>{try{const lat=pos.coords.latitude,lng=pos.coords.longitude;const name=await reverseGeocode(lat,lng);setPosition({lat,lng,label:"Device location — "+name});}catch(e){tell(e.message,"error");}finally{useLocation.disabled=false;}},err=>{tell("Could not get your location: "+err.message+". You can still click anywhere on the map.","error");useLocation.disabled=false;},{enableHighAccuracy:true,timeout:12000,maximumAge:60000});
});
document.getElementById("clear-position").addEventListener("click",async()=>{
 if(!current)return;
 if(!current.route_data?.current_position){tell("There is no saved ship marker to remove.","info");return;}
 if(!confirm("Remove the ship marker from this shipment’s customer tracking map?"))return;
 current.route_data={...(current.route_data||{}),current_position:null,updated_at:new Date().toISOString()};
 dirty=true;save.disabled=false;updateLabel();
 try{await draw();const ok=await savePosition(true);if(ok)tell("Ship marker removed from customer tracking. It will stay removed until you place another one.","success");}
 catch(e){tell(e.message,"error");}
});
async function savePosition(quiet=false){
 if(!current||!dirty)return false;
 save.disabled=true;save.textContent="Saving…";
 try{
  const payload={...(current.route_data||{}),updated_at:new Date().toISOString()};
  const {data,error}=await supabase.from("parcels").update({route_data:payload}).eq("id",current.id).select("id,route_data").single();
  if(error)throw error;
  current.route_data=data.route_data;dirty=false;save.disabled=false;
  if(!quiet)tell("Parcel position saved. The customer tracking page will show this last saved position.","success");
  return true;
 }catch(e){
  tell("Position was not saved: "+(e.message||String(e)),"error");save.disabled=false;return false;
 }finally{save.textContent="Save parcel position";}
}
save.addEventListener("click",()=>savePosition(false));
document.getElementById("publish-movement").addEventListener("click",async()=>{
 const feedback=document.getElementById("movement-feedback");
 const say=(message,kind="info")=>{feedback.textContent=message;feedback.className="route-editor-status "+kind;};
 if(!current){say("Select a parcel first.","error");return;}
 const tag=document.getElementById("movement-tag"),description=document.getElementById("movement-description");
 if(!tag.value){tag.focus();say("Choose the shipment movement tag.","error");return;}
 if(!description.value.trim()){description.focus();say("Enter the verified movement update.","error");return;}
 const files=["movement-photo-1","movement-photo-2"].map(id=>document.getElementById(id).files?.[0]).filter(Boolean);
 for(const file of files){
  if(!["image/jpeg","image/png","image/webp"].includes(file.type)){say("Photos must be JPG, PNG or WebP images.","error");return;}
  if(file.size>5*1024*1024){say("Each photo must be 5 MB or smaller.","error");return;}
 }
 const button=document.getElementById("publish-movement");button.disabled=true;button.textContent=files.length?"Uploading photos…":"Publishing update…";
 try{
  const imageUrls=[];
  for(const file of files){
   const ext=file.type==="image/jpeg"?"jpg":file.type==="image/png"?"png":"webp";
   const path=current.id+"/"+crypto.randomUUID()+"."+ext;
   const {error:uploadError}=await supabase.storage.from("parcel-updates").upload(path,file,{cacheControl:"3600",upsert:false,contentType:file.type});
   if(uploadError)throw uploadError;
   const {data}=supabase.storage.from("parcel-updates").getPublicUrl(path);
   if(!data?.publicUrl)throw new Error("Could not create the public photo link.");
   imageUrls.push(data.publicUrl);
  }
  button.textContent="Publishing update…";
  const {error}=await supabase.from("parcel_events").insert({
   parcel_id:current.id,status:current.status||"in_transit",movement_tag:tag.value,
   location:document.getElementById("movement-location").value.trim()||null,
   description:description.value.trim(),image_urls:imageUrls,
   event_time:document.getElementById("movement-time").value?new Date(document.getElementById("movement-time").value).toISOString():new Date().toISOString(),
   is_public:document.getElementById("movement-public").checked,created_by:admin.id
  });
  if(error)throw error;
  tag.value="";document.getElementById("movement-location").value="";document.getElementById("movement-time").value="";
  description.value="";document.getElementById("movement-photo-1").value="";document.getElementById("movement-photo-2").value="";
  document.getElementById("movement-public").checked=true;
  say("Movement update published"+(files.length?" with "+files.length+" customer photo(s).":"."),"success");
 }catch(e){say("Movement update was not saved: "+(e.message||String(e)),"error");}
 finally{button.disabled=!current;button.textContent="Publish shipment movement";}
});
start().catch(e=>tell("Could not load position workspace: "+(e.message||String(e)),"error"));