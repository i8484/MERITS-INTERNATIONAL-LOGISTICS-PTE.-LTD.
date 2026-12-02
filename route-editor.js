import {drawRouteMap,geocodePlace,reverseGeocode,routeGeometry} from "./route-map.js?v=6";

export function initRouteEditor({form,onStatus=()=>{}}){
 const host=document.getElementById("parcel-route-map");
 const originInput=form.elements.namedItem("origin"),destInput=form.elements.namedItem("destination"),modeInput=form.elements.namedItem("shipping_method");
 const state={origin:null,destination:null,waypoints:[],geometry:[],distance_m:null,duration_s:null,source:"",current_position:null,customGeometry:false};
 let map=null,active="waypoint",busy=false,routeEditEnabled=false,placementMode=false;
 const status=document.getElementById("route-editor-status"),waypointList=document.getElementById("route-waypoints");
 const tell=(msg,kind="info")=>{status.textContent=msg;status.className="route-editor-status "+kind;onStatus(msg,kind);};
 const valid=p=>p&&Number.isFinite(Number(p.lat))&&Number.isFinite(Number(p.lng));
 const serial=()=>({version:2,origin:state.origin,destination:state.destination,waypoints:state.waypoints,geometry:state.geometry,distance_m:state.distance_m,duration_s:state.duration_s,source:state.source,mode:modeInput.value||"Multimodal",current_position:state.current_position,updated_at:new Date().toISOString()});
 function escapeHtml(v){return String(v||"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));}
 function updateList(){waypointList.innerHTML=state.waypoints.map((p,i)=>'<li><span>'+(i+1)+'. '+escapeHtml(p.label)+'</span><button type="button" data-remove-waypoint="'+i+'" aria-label="Remove checkpoint">×</button></li>').join("")||"<li class='route-empty'>No checkpoints added yet.</li>";}
 async function redraw(){
  const points=[state.origin,...state.waypoints,state.destination].filter(valid);
  if(points.length>=2&&!state.customGeometry){const route=await routeGeometry(points,modeInput.value);state.geometry=route.coordinates;state.distance_m=route.distance_m;state.duration_s=route.duration_s;state.source=route.source;}
  else if(points.length<2){state.geometry=[];state.distance_m=null;state.duration_s=null;state.source="";state.customGeometry=false;}
  if(map){map.remove();map=null;}
  host.innerHTML="";
  map=await drawRouteMap(host,serial(),{interactive:true,editableGeometry:routeEditEnabled&&points.length>=2,onGeometryChange:coordinates=>{state.geometry=coordinates;state.customGeometry=true;state.source="Manual route shape";if(coordinates.length>=2){state.origin={...(state.origin||{}),lat:coordinates[0][0],lng:coordinates[0][1],label:state.origin?.label||"Route origin"};const last=coordinates[coordinates.length-1];state.destination={...(state.destination||{}),lat:last[0],lng:last[1],label:state.destination?.label||"Route destination"};}state.distance_m=null;state.duration_s=null;document.getElementById("route-distance").textContent="Custom route shape — save to publish";tell("Route shape changed. Drag the white handles to bend the line; save the shipment to publish it.","success");},onMapClick:placementMode?async point=>{
    if(busy)return;busy=true;tell("Finding the selected map location…");
    try{
      const label=await reverseGeocode(point.lat,point.lng),p={...point,label};
      if(active==="origin"){state.origin=p;originInput.value=label;}
      else if(active==="destination"){state.destination=p;destInput.value=label;}
      else state.waypoints.push(p);
      placementMode=false;updateList();await redraw();tell("Map point added to the shipment route.","success");
    }catch(e){tell(e.message,"error");}finally{busy=false;}
  }:null,onRoutePointChange:routeEditEnabled?async moved=>{
    if(busy)return;busy=true;tell("Updating route from the moved "+moved.kind+" marker…");
    try{
      const label=await reverseGeocode(moved.lat,moved.lng),point={lat:moved.lat,lng:moved.lng,label};
      if(moved.kind==="origin"){state.origin=point;originInput.value=label;if(state.customGeometry&&state.geometry.length)state.geometry[0]=[point.lat,point.lng];}
      else if(moved.kind==="destination"){state.destination=point;destInput.value=label;if(state.customGeometry&&state.geometry.length)state.geometry[state.geometry.length-1]=[point.lat,point.lng];}
      else state.waypoints[moved.index]=point;
      await redraw();tell(moved.kind.charAt(0).toUpperCase()+moved.kind.slice(1)+" marker moved. The route line has been recalculated. Save changes to keep it.","success");
    }catch(e){tell(e.message,"error");}finally{busy=false;}
  }:null});
  
  updateList();
  document.getElementById("route-distance").textContent=state.distance_m?((state.distance_m/1000).toFixed(0)+" km route estimate"):"Route overview — add both endpoints";
 }
 async function locate(which){
  const input=which==="origin"?originInput:destInput,query=input.value.trim();
  if(!query){input.focus();tell("Enter the "+which+" location first.","error");return;}
  tell("Searching for "+which+"…");
  try{const p=await geocodePlace(query);p.label=query;state[which]=p;await redraw();tell(which==="origin"?"Origin pinned on map.":"Destination pinned on map.","success");}
  catch(e){tell(e.message,"error");}
 }

 async function addCheckpointByName(){
  const input=document.getElementById("route-checkpoint-location"),query=input.value.trim();
  if(!query){input.focus();tell("Type a checkpoint location first.","error");return;}
  tell("Searching for checkpoint location…");
  try{const p=await geocodePlace(query);p.label=query;state.waypoints.push(p);input.value="";await redraw();tell("Checkpoint added: "+query,"success");}
  catch(e){tell(e.message,"error");}
 }
 document.getElementById("route-add-checkpoint-location").addEventListener("click",addCheckpointByName);
 const editButton=document.getElementById("route-edit-mode");
 async function setEditMode(enabled){routeEditEnabled=enabled;editButton.textContent=enabled?"✓ Shape route — drag line handles":"✎ Edit / shape connected route";editButton.setAttribute("aria-pressed",String(enabled));editButton.classList.toggle("active",enabled);try{await redraw();tell(enabled?"Route shaping is ON. Drag existing points or the small midpoint handles to bend the connected route. This works by touch as well as mouse.":"Route shaping is OFF. Your custom route shape is retained; save changes to publish it.","info");}catch(e){tell(e.message,"error");}}
 editButton.addEventListener("click",()=>{setEditMode(!routeEditEnabled);});
 document.getElementById("route-set-origin").addEventListener("click",async()=>{active="origin";placementMode=true;await setEditMode(false);tell("Origin selected. Tap the map to place it.");});
 document.getElementById("route-set-destination").addEventListener("click",async()=>{active="destination";placementMode=true;await setEditMode(false);tell("Destination selected. Tap the map to place it.");});
 document.getElementById("route-find-origin").addEventListener("click",()=>locate("origin"));
 document.getElementById("route-find-destination").addEventListener("click",()=>locate("destination"));
 waypointList.addEventListener("click",async e=>{const b=e.target.closest("[data-remove-waypoint]");if(!b)return;state.waypoints.splice(Number(b.dataset.removeWaypoint),1);await redraw();tell("Checkpoint removed.","success");});
 modeInput.addEventListener("change",()=>redraw().catch(e=>tell(e.message,"error")));
 function set(value){
  if(!value||typeof value!=="object")return;
  state.origin=value.origin||null;state.destination=value.destination||null;state.waypoints=Array.isArray(value.waypoints)?value.waypoints:[];
  state.geometry=Array.isArray(value.geometry)?value.geometry:[];state.distance_m=value.distance_m||null;state.duration_s=value.duration_s||null;state.source=value.source||"";state.customGeometry=String(value.source||"").toLowerCase().includes("manual route shape");
  state.current_position=value.current_position||null;
  if(state.origin?.label)originInput.value=state.origin.label;if(state.destination?.label)destInput.value=state.destination.label;
  redraw().catch(e=>tell(e.message,"error"));
 }
 updateList();redraw().catch(e=>tell(e.message,"error"));
 return {get:()=>valid(state.origin)&&valid(state.destination)?serial():null,set,hasRoute:()=>valid(state.origin)&&valid(state.destination)};
}
