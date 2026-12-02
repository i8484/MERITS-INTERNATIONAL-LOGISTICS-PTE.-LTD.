import {drawRouteMap,geocodePlace,reverseGeocode,routeGeometry} from "./route-map.js?v=2";

export function initRouteEditor({form,onStatus=()=>{}}){
 const host=document.getElementById("parcel-route-map");
 const originInput=form.elements.namedItem("origin"),destInput=form.elements.namedItem("destination"),modeInput=form.elements.namedItem("shipping_method");
 const state={origin:null,destination:null,waypoints:[],geometry:[],distance_m:null,duration_s:null,source:"",current_position:null};
 let map=null,active="origin",busy=false;
 const status=document.getElementById("route-editor-status"),waypointList=document.getElementById("route-waypoints");
 const currentLabel=document.getElementById("route-current-label");
 const tell=(msg,kind="info")=>{status.textContent=msg;status.className="route-editor-status "+kind;onStatus(msg,kind);};
 const valid=p=>p&&Number.isFinite(Number(p.lat))&&Number.isFinite(Number(p.lng));
 const serial=()=>({version:2,origin:state.origin,destination:state.destination,waypoints:state.waypoints,geometry:state.geometry,distance_m:state.distance_m,duration_s:state.duration_s,source:state.source,mode:modeInput.value||"Multimodal",current_position:state.current_position,updated_at:new Date().toISOString()});
 function escapeHtml(v){return String(v||"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));}
 function updateList(){waypointList.innerHTML=state.waypoints.map((p,i)=>'<li><span>'+(i+1)+'. '+escapeHtml(p.label)+'</span><button type="button" data-remove-waypoint="'+i+'" aria-label="Remove checkpoint">×</button></li>').join("")||"<li class='route-empty'>No checkpoints added yet.</li>";}
 function updateCurrentLabel(){currentLabel.textContent=state.current_position?.label?("Current parcel position: "+state.current_position.label):"Current parcel position: not set";}
 async function redraw(){
  const points=[state.origin,...state.waypoints,state.destination].filter(valid);
  if(points.length>=2){const route=await routeGeometry(points,modeInput.value);state.geometry=route.coordinates;state.distance_m=route.distance_m;state.duration_s=route.duration_s;state.source=route.source;}
  else{state.geometry=[];state.distance_m=null;state.duration_s=null;state.source="";}
  if(map){map.remove();map=null;}
  host.innerHTML="";
  map=await drawRouteMap(host,serial(),{interactive:true,onMapClick:async point=>{
    if(busy)return;busy=true;tell("Finding the selected map location…");
    try{
      const label=await reverseGeocode(point.lat,point.lng),p={...point,label};
      if(active==="origin"){state.origin=p;originInput.value=label;}
      else if(active==="destination"){state.destination=p;destInput.value=label;}
      else if(active==="current_position"){state.current_position=p;updateCurrentLabel();}
      else state.waypoints.push(p);
      updateList();await redraw();tell(active==="current_position"?"Parcel position moved. Save changes to publish this position.":"Map point added to the shipment route.","success");
    }catch(e){tell(e.message,"error");}finally{busy=false;}
  },onCurrentPositionChange:point=>{
    state.current_position={...point,label:state.current_position?.label||"Selected map position"};
    updateCurrentLabel();tell("Parcel marker moved. Save changes to publish this position.","success");
  }});
  updateList();updateCurrentLabel();
  document.getElementById("route-distance").textContent=state.distance_m?((state.distance_m/1000).toFixed(0)+" km route estimate"):"Route overview — add both endpoints";
 }
 async function locate(which){
  const input=which==="origin"?originInput:destInput,query=input.value.trim();
  if(!query){input.focus();tell("Enter the "+which+" location first.","error");return;}
  tell("Searching for "+which+"…");
  try{const p=await geocodePlace(query);p.label=query;state[which]=p;await redraw();tell(which==="origin"?"Origin pinned on map.":"Destination pinned on map.","success");}
  catch(e){tell(e.message,"error");}
 }
 document.getElementById("route-set-origin").addEventListener("click",()=>{active="origin";tell("Tap the map to place the origin pin.");});
 document.getElementById("route-set-destination").addEventListener("click",()=>{active="destination";tell("Tap the map to place the destination pin.");});
 document.getElementById("route-add-stop").addEventListener("click",()=>{active="waypoint";tell("Tap the map to add a route checkpoint.");});
 document.getElementById("route-set-current").addEventListener("click",()=>{active="current_position";tell("Tap anywhere on the map to place the parcel's current position, or drag its marker.");});
 document.getElementById("route-clear-current").addEventListener("click",()=>{state.current_position=null;updateCurrentLabel();redraw().catch(e=>tell(e.message,"error"));tell("Current parcel position cleared. Save changes to publish.","success");});
 document.getElementById("route-find-origin").addEventListener("click",()=>locate("origin"));
 document.getElementById("route-find-destination").addEventListener("click",()=>locate("destination"));
 waypointList.addEventListener("click",async e=>{const b=e.target.closest("[data-remove-waypoint]");if(!b)return;state.waypoints.splice(Number(b.dataset.removeWaypoint),1);await redraw();tell("Checkpoint removed.","success");});
 modeInput.addEventListener("change",()=>redraw().catch(e=>tell(e.message,"error")));
 function set(value){
  if(!value||typeof value!=="object")return;
  state.origin=value.origin||null;state.destination=value.destination||null;state.waypoints=Array.isArray(value.waypoints)?value.waypoints:[];
  state.geometry=Array.isArray(value.geometry)?value.geometry:[];state.distance_m=value.distance_m||null;state.duration_s=value.duration_s||null;state.source=value.source||"";
  state.current_position=value.current_position||null;
  if(state.origin?.label)originInput.value=state.origin.label;if(state.destination?.label)destInput.value=state.destination.label;
  updateCurrentLabel();redraw().catch(e=>tell(e.message,"error"));
 }
 updateList();updateCurrentLabel();redraw().catch(e=>tell(e.message,"error"));
 return {get:()=>valid(state.origin)&&valid(state.destination)?serial():null,set,hasRoute:()=>valid(state.origin)&&valid(state.destination)};
}
