const LEAFLET_CSS="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
const LEAFLET_JS="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
let leafletPromise,geomanPromise;
async function loadGeoman(){
 if(window.L?.PM)return window.L;
 if(!geomanPromise)geomanPromise=new Promise((resolve,reject)=>{
  if(!document.querySelector("link[data-geoman]")){const link=document.createElement("link");link.rel="stylesheet";link.href="https://unpkg.com/@geoman-io/leaflet-geoman-free@latest/dist/leaflet-geoman.css";link.dataset.geoman="1";document.head.append(link);}
  const script=document.createElement("script");script.src="https://unpkg.com/@geoman-io/leaflet-geoman-free@latest/dist/leaflet-geoman.min.js";script.async=true;script.onload=()=>window.L?.PM?resolve(window.L):reject(new Error("Route editing tools did not initialize."));script.onerror=()=>reject(new Error("The route editing tools could not load. Check your internet connection and refresh."));document.head.append(script);
 });
 return geomanPromise;
}
export function loadLeaflet(){
 if(window.L)return Promise.resolve(window.L);
 if(!leafletPromise)leafletPromise=new Promise((resolve,reject)=>{
  if(!document.querySelector('link[data-leaflet]')){const link=document.createElement("link");link.rel="stylesheet";link.href=LEAFLET_CSS;link.dataset.leaflet="1";document.head.append(link);}
  const script=document.createElement("script");script.src=LEAFLET_JS;script.async=true;script.onload=()=>resolve(window.L);script.onerror=()=>reject(new Error("The map library could not be loaded. Check your internet connection and refresh."));document.head.append(script);
 });
 return leafletPromise;
}
export async function geocodePlace(query){
 const response=await fetch("https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q="+encodeURIComponent(query),{headers:{Accept:"application/json"}});
 if(!response.ok)throw new Error("Location search is temporarily unavailable.");
 const rows=await response.json();if(!rows.length)throw new Error("No matching location found. Try adding a city and country.");
 return {label:rows[0].display_name,lat:Number(rows[0].lat),lng:Number(rows[0].lon)};
}
export async function reverseGeocode(lat,lng){
 try{const response=await fetch("https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat="+lat+"&lon="+lng,{headers:{Accept:"application/json"}});if(response.ok){const data=await response.json();if(data.display_name)return data.display_name;}}catch(_){}
 return lat.toFixed(5)+", "+lng.toFixed(5);
}
export async function routeGeometry(points,mode){
 if(points.length<2)return {coordinates:[],distance_m:null,duration_s:null,source:"none"};
 if(String(mode||"").toLowerCase().includes("road")){
  const coords=points.map(p=>p.lng+","+p.lat).join(";");
  try{const response=await fetch("https://router.project-osrm.org/route/v1/driving/"+coords+"?overview=full&geometries=geojson");
   if(response.ok){const data=await response.json();if(data.routes?.[0])return {coordinates:data.routes[0].geometry.coordinates.map(c=>[c[1],c[0]]),distance_m:data.routes[0].distance,duration_s:data.routes[0].duration,source:"OSRM road route"};}
  }catch(_){}
 }
 return {coordinates:points.map(p=>[p.lat,p.lng]),distance_m:null,duration_s:null,source:"route overview"};
}
export async function drawRouteMap(container,data,{interactive=false,onMapClick=null,onCurrentPositionChange=null,onRoutePointChange=null,editableGeometry=false,onGeometryChange=null}={}){
 const L=await loadLeaflet();if(editableGeometry)await loadGeoman();const map=L.map(container,{scrollWheelZoom:interactive}).setView([20,0],2);
 L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:18,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(map);
 const routeMarkers=[];
 if(data?.origin&&Number.isFinite(Number(data.origin.lat))&&Number.isFinite(Number(data.origin.lng)))routeMarkers.push({point:data.origin,kind:"origin",index:0});
 (data?.waypoints||[]).forEach((point,index)=>{if(Number.isFinite(Number(point?.lat))&&Number.isFinite(Number(point?.lng)))routeMarkers.push({point,kind:"waypoint",index});});
 if(data?.destination&&Number.isFinite(Number(data.destination.lat))&&Number.isFinite(Number(data.destination.lng)))routeMarkers.push({point:data.destination,kind:"destination",index:0});
 const all=routeMarkers.map(item=>item.point);
 if(all.length){
  routeMarkers.forEach(({point,kind,index})=>{
   const title=kind==="origin"?"Origin":kind==="destination"?"Destination":"Checkpoint";
   const marker=L.marker([point.lat,point.lng],{draggable:interactive&&Boolean(onRoutePointChange),autoPan:interactive&&Boolean(onRoutePointChange),zIndexOffset:kind==="origin"?300:kind==="destination"?300:200}).addTo(map).bindPopup("<b>"+title+"</b><br>"+String(point.label||"Route point")+(interactive&&onRoutePointChange?"<br><small>Drag to reposition</small>":""));
   if(interactive&&onRoutePointChange)marker.on("dragend",()=>{const pos=marker.getLatLng();onRoutePointChange({kind,index,lat:pos.lat,lng:pos.lng});});
  });
  const line=(data?.geometry?.length?data.geometry:all.map(p=>[p.lat,p.lng]));
  if(line.length>1){
   const routeLine=L.polyline(line,{color:"#1764d8",weight:5,opacity:.92,dashArray:data?.geometry?.length?null:"9 8"}).addTo(map);
   if(editableGeometry&&routeLine.pm){
    routeLine.pm.enable({allowSelfIntersection:true,limitMarkersToCount:500});
    const publishGeometry=()=>{const latlngs=routeLine.getLatLngs();const flat=Array.isArray(latlngs[0])?latlngs.flat(Infinity):latlngs;onGeometryChange?.(flat.map(p=>[p.lat,p.lng]));};
    routeLine.on("pm:edit",publishGeometry);routeLine.on("pm:change",publishGeometry);
   }
  }
 }
 const bounds=all.map(p=>[p.lat,p.lng]);
 if(data?.current_position&&Number.isFinite(Number(data.current_position.lat))&&Number.isFinite(Number(data.current_position.lng)))bounds.push([data.current_position.lat,data.current_position.lng]);
 if(bounds.length)map.fitBounds(L.latLngBounds(bounds),{padding:[45,45],maxZoom:7});
 if(data?.current_position&&Number.isFinite(Number(data.current_position.lat))&&Number.isFinite(Number(data.current_position.lng))){
  const cp=data.current_position;
  const marker=L.marker([cp.lat,cp.lng],{draggable:interactive&&Boolean(onCurrentPositionChange),autoPan:interactive&&Boolean(onCurrentPositionChange),zIndexOffset:1000,icon:L.divIcon({className:"merits-ship-marker",html:'<div style="width:48px;height:48px;border:3px solid #fff;border-radius:50% 50% 50% 12px;transform:rotate(-45deg);background:linear-gradient(145deg,#167fba,#07345f);box-shadow:0 5px 16px #082b5277;display:grid;place-items:center"><svg viewBox="0 0 32 32" width="27" height="27" style="transform:rotate(45deg)" aria-hidden="true"><path d="M4 19h24l-4.2 7H9z" fill="#fff"/><path d="M11 17V9h9v8M14 9V5h5v4" fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round"/><path d="M3 29c3-2 5 2 8 0s5 2 8 0 5 2 10 0" fill="none" stroke="#8fe1ff" stroke-width="1.8" stroke-linecap="round"/></svg></div>',iconSize:[48,48],iconAnchor:[24,43]})}).addTo(map).bindPopup("<b>🚢 Ship position</b><br>"+String(cp.label||"Position set by MERITS")+(interactive&&onCurrentPositionChange?"<br><small>Drag the ship to move it</small>":""));
  if(interactive)marker.on("dragend",()=>{const p=marker.getLatLng();onCurrentPositionChange?.({lat:p.lat,lng:p.lng});});
 }
 if(interactive&&onMapClick)map.on("click",e=>onMapClick({lat:e.latlng.lat,lng:e.latlng.lng}));
 setTimeout(()=>map.invalidateSize(),180);
 return map;
}
