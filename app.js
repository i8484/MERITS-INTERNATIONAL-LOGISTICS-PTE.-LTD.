import { supabase } from "./supabase-client.js";

const toggle = document.querySelector(".menu-toggle");
const nav = document.querySelector(".nav");
toggle?.addEventListener("click", () => {
  const open = nav.classList.toggle("open");
  toggle.setAttribute("aria-expanded", String(open));
});
nav?.querySelectorAll("a").forEach(link =>
  link.addEventListener("click", () => nav.classList.remove("open"))
);

const form = document.getElementById("track-form");
const box = document.querySelector(".empty-track");

const escapeHTML = value => String(value ?? "").replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[char]));

const prettyStatus = value => String(value || "In transit")
  .replace(/[_-]+/g, " ")
  .replace(/\b\w/g, char => char.toUpperCase());

const formatDate = value => {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : new Intl.DateTimeFormat(undefined, {
        day: "numeric", month: "short", year: "numeric",
        ...(String(value).includes("T") ? { hour: "2-digit", minute: "2-digit" } : {})
      }).format(date);
};

function renderTracking(parcel, events) {
  const status = prettyStatus(parcel.status);
  const delivered = String(parcel.status || "").toLowerCase() === "delivered" || Boolean(parcel.delivered_at);
  const timeline = events.length
    ? events.map((event, index) => `
      <li class="tracking-step ${index === 0 ? "is-latest" : ""}">
        <span class="timeline-marker" aria-hidden="true"></span>
        <div class="timeline-copy">
          <div class="timeline-heading">
            <strong>${escapeHTML(prettyStatus(event.status))}</strong>
            <time>${escapeHTML(formatDate(event.event_time))}</time>
          </div>
          ${event.location ? `<p class="timeline-location">⌖ ${escapeHTML(event.location)}</p>` : ""}
          ${event.description ? `<p>${escapeHTML(event.description)}</p>` : ""}
        </div>
      </li>`).join("")
    : `<li class="tracking-step is-latest">
        <span class="timeline-marker" aria-hidden="true"></span>
        <div class="timeline-copy"><strong>${escapeHTML(status)}</strong>
        <p>No public tracking scans have been added yet. Please check again later.</p></div>
      </li>`;

  box.className = "empty-track tracking-result";
  box.innerHTML = `
    <div class="tracking-topline">
      <div><span class="tracking-kicker">SHIPMENT TRACKING</span>
        <h3>${escapeHTML(parcel.tracking_id)}</h3>
        <p class="tracking-reference-label">Your shipment reference</p>
      </div>
      <span class="status-pill ${delivered ? "status-delivered" : ""}">
        <i aria-hidden="true"></i>${escapeHTML(status)}
      </span>
    </div>

    <section class="route-card" aria-label="Shipment route">
      <div class="route-point"><span class="route-label">FROM</span><strong>${escapeHTML(parcel.origin || "Not provided")}</strong></div>
      <span class="route-connector" aria-hidden="true"><i></i><b>›</b></span>
      <div class="route-point route-destination"><span class="route-label">TO</span><strong>${escapeHTML(parcel.destination || "Not provided")}</strong></div>
    </section>

    <section class="delivery-summary" aria-label="Delivery information">
      <div class="delivery-item"><span class="summary-icon">▣</span><div>
        <small>${delivered ? "DELIVERED ON" : "ESTIMATED DELIVERY"}</small>
        <strong>${escapeHTML(formatDate(delivered ? parcel.delivered_at : parcel.estimated_delivery) || (delivered ? "Delivered" : "To be confirmed"))}</strong>
      </div></div>
      <div class="delivery-item"><span class="summary-icon">↻</span><div>
        <small>LAST UPDATED</small><strong>${escapeHTML(formatDate(parcel.updated_at) || "Not available")}</strong>
      </div></div>
    </section>

    ${parcel.public_notes ? `<aside class="tracking-note"><strong>Shipment note</strong><p>${escapeHTML(parcel.public_notes)}</p></aside>` : ""}

    <section class="tracking-history">
      <div class="history-heading"><div><span class="tracking-kicker">STAY INFORMED</span><h4>Tracking history</h4></div>
        <span>${events.length} update${events.length === 1 ? "" : "s"}</span>
      </div>
      <ol class="public-timeline">${timeline}</ol>
    </section>
    <p class="tracking-footnote">Tracking information is based on the latest updates provided by MERITS INTERNATIONAL LOGISTICS.</p>
  `;
}

form?.addEventListener("submit", async event => {
  event.preventDefault();
  const trackingId = form.querySelector("input")?.value.trim();
  if (!trackingId || !box) return;
  box.className = "empty-track tracking-loading";
  box.innerHTML = '<div class="tracking-spinner" aria-hidden="true"></div><h3>Finding your shipment</h3><p>Please wait while we retrieve the latest tracking information.</p>';
  document.getElementById("tracking")?.scrollIntoView({ behavior: "smooth", block: "start" });

  try {
    const { data: parcel, error } = await supabase
      .from("public_tracking")
      .select("tracking_id,origin,destination,status,estimated_delivery,delivered_at,public_notes,updated_at")
      .eq("tracking_id", trackingId)
      .maybeSingle();

    if (error) throw error;
    if (!parcel) {
      box.className = "empty-track tracking-message";
      box.innerHTML = '<div class="tracking-message-icon">?</div><h3>We couldn’t find that shipment</h3><p>Please check the tracking number and try again. Make sure there are no extra spaces.</p>';
      return;
    }

    const { data: events, error: eventsError } = await supabase
      .from("public_tracking_events")
      .select("status,location,description,event_time")
      .eq("tracking_id", trackingId)
      .order("event_time", { ascending: false });

    if (eventsError) throw eventsError;
    renderTracking(parcel, events || []);
  } catch (error) {
    console.error("Shipment tracking failed:", error);
    box.className = "empty-track tracking-message";
    box.innerHTML = '<div class="tracking-message-icon">!</div><h3>Tracking is temporarily unavailable</h3><p>We couldn’t retrieve the shipment right now. Please try again shortly.</p>';
  }
});

document.getElementById("quote-form")?.addEventListener("submit", event => {
  event.preventDefault();
  document.getElementById("quote-note").textContent =
    "Preview only: your details have not been sent. Please contact MERITS directly until the enquiry service is connected.";
});

const chat = document.getElementById("chat");
document.getElementById("chat-launcher")?.addEventListener("click", () => chat.hidden = !chat.hidden);
document.getElementById("chat-close")?.addEventListener("click", () => chat.hidden = true);
