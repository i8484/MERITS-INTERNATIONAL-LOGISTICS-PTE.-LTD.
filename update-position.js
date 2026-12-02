import {supabase,requireAdmin,escapeHtml} from "./supabase-client.js";
import {drawRouteMap,reverseGeocode,geocodePlace} from "./route-map.js?v=5";
const select=document.getElementById("position-parcel");
const host=document.getElementById("position-map");
const status=document.getElementById("position-status");
const label=document.getElementById("position-label");
const save=document.getElementById("save-position");
const useLocation=document.getElementById("use-my-location");
let parcels=[],current=null,map=null,dirty=false,busy=false,moveMode=false;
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
function setMoveMode(enabled){moveMode=enabled;const b=document.getElementById("position-move-mode");b.textContent=enabled?"✓ Move mode ON — TAP map to move pin":"✎ Enable move mode";b.classList.toggle("active",enabled);draw().catch(e=>tell(e.message,"error"));tell(enabled?"Touch mode is ON. TAP the map where the parcel is now; the map is locked so your finger places the pin instead of panning the map.":"Move mode is OFF. The map can be moved normally.","info");}
document.getElementById("position-move-mode").addEventListener("click",()=>setMoveMode(!moveMode));

const positionSearch=document.getElementById("position-search");
document.getElementById("set-position-by-search").addEventListener("click",async()=>{
 if(!current){tell("Select a parcel first.","error");return;}
 const query=positionSearch.value.trim();if(!query){positionSearch.focus();tell("Enter the current town, city, port or address first.","error");return;}
 const b=document.getElementById("set-position-by-search");b.disabled=true;b.textContent="Finding location…";
 try{const point=await geocodePlace(query);point.label=query;setPosition(point,false);await draw();tell("Position set to "+query+". Press Save parcel position to publish it.","success");}
 catch(e){tell(e.message,"error");}
 finally{b.disabled=false;b.textContent="Set position from location";}
});
function setPosition(point,redrawMap=true){current.route_data={...(current.route_data||{}),current_position:point,updated_at:new Date().toISOString()};dirty=true;save.disabled=false;updateLabel();if(redrawMap)draw().catch(e=>tell(e.message,"error"));tell("Position changed. Save to publish this location to customer tracking.","success");}
async function loadSelected(){
 const id=select.value;current=parcels.find(p=>p.id===id)||null;dirty=false;save.disabled=!current;
 if(!current){if(map){map.remove();map=null;}host.innerHTML="";label.textContent="Choose a parcel to view its route";return;}
 if(!current.route_data?.origin||!current.route_data?.destination){tell("This parcel has no saved route yet. Add its route in Edit Parcel before updating its map position.","error");}
 else tell("Enable Move mode, then TAP the map to place the parcel position.","info");
 updateLabel();await draw();
}
async function start(){
 const user=await requireAdmin();if(!user)return;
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
document.getElementById("clear-position").addEventListener("click",()=>{if(!current)return;current.route_data={...(current.route_data||{}),current_position:null,updated_at:new Date().toISOString()};dirty=true;save.disabled=false;updateLabel();draw().catch(e=>tell(e.message,"error"));tell("Position cleared. Save to remove it from customer tracking.","info");});
save.addEventListener("click",async()=>{
 if(!current||!dirty)return;save.disabled=true;save.textContent="Saving…";
 try{const payload={...(current.route_data||{}),updated_at:new Date().toISOString()};const {data,error}=await supabase.from("parcels").update({route_data:payload}).eq("id",current.id).select("id,route_data").single();if(error)throw error;current.route_data=data.route_data;dirty=false;tell("Parcel position saved. The customer tracking page will show this last saved position.","success");}
 catch(e){tell("Position was not saved: "+(e.message||String(e)),"error");save.disabled=false;}
 finally{save.textContent="Save parcel position";}
});
start().catch(e=>tell("Could not load position workspace: "+(e.message||String(e)),"error"));