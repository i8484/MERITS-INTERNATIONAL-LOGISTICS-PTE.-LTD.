import { supabase, requireAdmin } from "./supabase-client.js";
import { initRouteEditor } from "./route-editor.js?v=11";

const form = document.getElementById("parcel-form");
const feedback = document.getElementById("parcel-feedback");
const saveButton = form?.querySelector('.form-actions button[type="submit"]');
const params = new URLSearchParams(location.search);
const parcelId = params.get("id");
const numericFields = new Set(["package_count","weight_kg","length_cm","width_cm","height_cm","declared_value"]);
const fields = [
  "sender_name","sender_email","sender_phone","sender_address","recipient_name","recipient_email","recipient_phone","recipient_address",
  "origin","destination","shipping_method","service_level","estimated_delivery","dispatched_at","package_description","package_type",
  "package_count","weight_kg","length_cm","width_cm","height_cm","declared_value",
  "handling_instructions","status","public_notes"
];
let admin = null;
let parcel = null;
let busy = false;
let routeEditor = null;

function show(message, kind = "info") {
  feedback.textContent = message;
  feedback.className = "form-feedback " + kind;
}
function field(name) {
  return form.elements.namedItem(name);
}
function escape(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[char]));
}
function validateRequired() {
  const required = ["sender_name","recipient_name","origin","destination","package_description"];
  for (const name of required) {
    const control = field(name);
    if (!control || !String(control.value || "").trim()) {
      control?.focus();
      show("Please complete the required field: " + name.replaceAll("_"," ") + ".", "error");
      return false;
    }
  }
  for (const name of ["sender_email","recipient_email"]) {
    const control = field(name);
    if (control.value && !control.validity.valid) {
      control.focus();
      show("Please enter a valid " + name.replaceAll("_"," ") + ".", "error");
      return false;
    }
  }
  for (const name of numericFields) {
    const control = field(name);
    if (control.value !== "" && (!Number.isFinite(Number(control.value)) || Number(control.value) < 0)) {
      control.focus();
      show("Enter a valid non-negative number for " + name.replaceAll("_"," ") + ".", "error");
      return false;
    }
  }
  if (field("package_count").value && Number(field("package_count").value) < 1) {
    field("package_count").focus();
    show("Package count must be at least 1.", "error");
    return false;
  }
  return true;
}
function setSavedState(data) {
  parcel = data;
  document.getElementById("tracking-reference").hidden = false;
  document.getElementById("tracking-reference").textContent = "Tracking ID: " + data.tracking_id;
  document.getElementById("parcel-state").textContent = data.is_published ? "Published" : "Saved parcel";
  document.getElementById("page-title").textContent = "View / edit parcel";
  document.getElementById("form-heading").textContent = "Edit parcel";
  document.getElementById("delete-parcel").hidden = false;
  document.getElementById("event-panel").hidden = false;
  fields.forEach(name => {
    const control = field(name);
    if (control && data[name] !== null && data[name] !== undefined) control.value = name === "dispatched_at" ? String(data[name]).slice(0,10) : data[name];
  });
  field("is_published").checked = Boolean(data.is_published);
  routeEditor?.set(data.route_data);
  saveButton.textContent = "Save changes";
  loadEvents();
}
function makePayload() {
  const payload = {};
  for (const name of fields) {
    const control = field(name);
    let value = String(control?.value ?? "").trim();
    if (value === "") value = null;
    if (numericFields.has(name) && value !== null) value = Number(value);
    payload[name] = value;
  }
  if (payload.package_count === null) payload.package_count = 1;
  if (payload.status === null) payload.status = "draft";
  payload.is_published = field("is_published").checked;
  payload.route_data = routeEditor?.get() || null;
  return payload;
}
async function loadEvents() {
  if (!parcel) return;
  const list = document.getElementById("event-list");
  const { data, error } = await supabase.from("parcel_events")
    .select("status,location,description,event_time,is_public,movement_tag,image_urls")
    .eq("parcel_id", parcel.id).order("event_time", { ascending: false });
  if (error) {
    list.textContent = "Tracking updates could not be loaded: " + error.message;
    return;
  }
  list.innerHTML = (data || []).map(event => {
    const photos = (Array.isArray(event.image_urls) ? event.image_urls : []).map(url =>
      '<a href="' + escape(url) + '" target="_blank" rel="noopener"><img class="event-photo-thumb" src="' + escape(url) + '" alt="Shipment update photo" loading="lazy"></a>'
    ).join("");
    return "<li><b>" + escape(event.movement_tag || String(event.status || "").replaceAll("_"," ")) + "</b> · " +
      (event.is_public ? "Public" : "Private") + "<p>" + escape(event.location || "") +
      "</p><p>" + escape(event.description || "") + "</p>" + (photos ? '<div class="event-photo-row">' + photos + "</div>" : "") +
      "<small>" + new Date(event.event_time).toLocaleString() + "</small></li>";
  }).join("") || "<li>No tracking updates have been recorded.</li>";
}

async function start() {
  if (!form || !feedback || !saveButton) throw new Error("Shipment form elements are missing from create-shipment.html.");
  show("Checking administrator access…");
  admin = await requireAdmin();
  if (!admin) {
    show("Administrator session is missing or expired. Sign in again, then reopen Create Shipment.", "error");
    saveButton.disabled = true;
    return;
  }

  routeEditor = initRouteEditor({ form });

  if (parcelId) {
    show("Loading parcel…");
    const { data, error } = await supabase.from("parcels").select("*").eq("id", parcelId).maybeSingle();
    if (error || !data) {
      show("Could not load this parcel: " + (error?.message || "Parcel not found."), "error");
      saveButton.disabled = true;
      return;
    }
    setSavedState(data);
  } else {
    show("Ready. Complete the shipment details and press Save parcel.", "success");
  }

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (busy) return;
    if (!validateRequired()) return;
    busy = true;
    saveButton.disabled = true;
    saveButton.textContent = parcel ? "Saving changes…" : "Creating shipment…";
    show("Sending shipment details to the database…");
    try {
      const payload = makePayload();
      const result = parcel
        ? await supabase.from("parcels").update(payload).eq("id", parcel.id).select("*").single()
        : await supabase.from("parcels").insert({ ...payload, created_by: admin.id }).select("*").single();
      if (result.error) throw result.error;
      if (!result.data?.id || !result.data?.tracking_id) {
        throw new Error("The database did not return a shipment ID and tracking reference. No success was reported.");
      }
      setSavedState(result.data);
      show("Shipment created successfully. Tracking ID: " + result.data.tracking_id +
        (result.data.is_published ? " — customer tracking is published." : " — saved privately."), "success");
      if (!parcelId) {
        const next = new URL(location.href);
        next.searchParams.set("id", result.data.id);
        history.replaceState({}, "", next);
      }
    } catch (error) {
      console.error("Shipment save failed:", error);
      show("Shipment was not saved: " + (error?.message || String(error)) +
        (error?.code ? " (code " + error.code + ")" : ""), "error");
    } finally {
      busy = false;
      saveButton.disabled = false;
      saveButton.textContent = parcel ? "Save changes" : "Save parcel";
    }
  });

  document.getElementById("delete-parcel").addEventListener("click", async () => {
    if (!parcel || !confirm("Permanently delete parcel " + parcel.tracking_id + " and its tracking events?")) return;
    const button = document.getElementById("delete-parcel");
    button.disabled = true;
    try {
      const { error } = await supabase.from("parcels").delete().eq("id", parcel.id);
      if (error) throw error;
      location.href = "./shipments.html";
    } catch (error) {
      show("Could not delete parcel: " + error.message, "error");
      button.disabled = false;
    }
  });

  document.getElementById("add-tracking-update").addEventListener("click", async () => {
    if (!parcel) { show("Save the shipment first. Then you can add tracking updates.", "error"); return; }
    const panel = document.getElementById("event-form");
    const description = panel.querySelector('[name="description"]');
    const movementTag = panel.querySelector('[name="movement_tag"]');
    if (!movementTag.value) { movementTag.focus(); show("Choose the shipment movement tag.", "error"); return; }
    if (!description.value.trim()) { description.focus(); show("Enter the verified tracking update description.", "error"); return; }
    const button = document.getElementById("add-tracking-update");
    const photoInputs = [panel.querySelector('[name="photo_1"]'), panel.querySelector('[name="photo_2"]')];
    const photos = photoInputs.map(input => input.files?.[0]).filter(Boolean);
    for (const file of photos) {
      if (!["image/jpeg","image/png","image/webp"].includes(file.type)) { show("Photos must be JPG, PNG or WebP images.", "error"); return; }
      if (file.size > 5 * 1024 * 1024) { show("Each photo must be 5 MB or smaller.", "error"); return; }
    }
    button.disabled = true;
    button.textContent = photos.length ? "Uploading photos…" : "Publishing update…";
    try {
      const imageUrls = [];
      for (const file of photos) {
        const extension = file.type === "image/jpeg" ? "jpg" : file.type === "image/png" ? "png" : "webp";
        const path = parcel.id + "/" + crypto.randomUUID() + "." + extension;
        const { error: uploadError } = await supabase.storage.from("parcel-updates").upload(path, file, {
          cacheControl: "3600", upsert: false, contentType: file.type
        });
        if (uploadError) throw uploadError;
        const { data: publicData } = supabase.storage.from("parcel-updates").getPublicUrl(path);
        if (!publicData?.publicUrl) throw new Error("Could not create the public photo link.");
        imageUrls.push(publicData.publicUrl);
      }
      button.textContent = "Publishing update…";
      const { error } = await supabase.from("parcel_events").insert({
        parcel_id: parcel.id, status: parcel.status, movement_tag: movementTag.value,
        location: panel.querySelector('[name="location"]').value.trim() || null,
        description: description.value.trim(), image_urls: imageUrls,
        event_time: panel.querySelector('[name="event_time"]').value
          ? new Date(panel.querySelector('[name="event_time"]').value).toISOString()
          : new Date().toISOString(),
        is_public: panel.querySelector('[name="is_public"]').checked, created_by: admin.id
      });
      if (error) throw error;
      panel.querySelectorAll("input,textarea").forEach(control => {
        if (control.type === "checkbox") control.checked = control.name === "is_public";
        else control.value = "";
      });
      movementTag.value = "";
      show("Shipment movement update published" + (photos.length ? " with " + photos.length + " photo(s)." : "."), "success");
      await loadEvents();
    } catch (error) {
      show("Tracking update was not saved: " + error.message, "error");
    } finally {
      button.disabled = false;
      button.textContent = "Publish tracking update";
    }
  });
}

start().catch(error => {
  console.error("Create shipment initialization failed:", error);
  show("Create Shipment could not start: " + (error?.message || String(error)), "error");
  if (saveButton) saveButton.disabled = true;
});
