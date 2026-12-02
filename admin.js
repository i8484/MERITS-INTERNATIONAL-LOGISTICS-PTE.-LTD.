(() => {
  const STORAGE_KEY = "meritsShipmentDrafts";
  const readDrafts = () => {
    try { const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]"); return Array.isArray(value) ? value : []; }
    catch { return []; }
  };
  const safe = value => String(value || "").replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
  const body = document.querySelector(".shipments-panel tbody");
  const empty = document.querySelector(".shipments-panel .empty-state");
  const drafts = readDrafts();
  if (body && drafts.length) {
    body.innerHTML = drafts.slice(0,8).map(draft => {
      const reference = "DRAFT-" + String(draft.id).slice(0,8).toUpperCase();
      const route = [draft.origin, draft.destination].filter(Boolean).map(safe).join(" → ") || "Route not entered";
      const date = draft.updatedAt ? new Date(draft.updatedAt).toLocaleDateString() : "—";
      return '<tr><td><a class="draft-table-link" href="./create-shipment.html?edit=' + encodeURIComponent(draft.id) + '">' + reference + '</a><small class="table-subtext">Internal draft</small></td><td><span class="table-draft-pill">Draft</span></td><td>' + route + '</td><td>' + date + '</td></tr>';
    }).join("");
    if (empty) empty.hidden = true;
  }
  const countLabel = document.querySelector(".metric-blue .metric-copy small");
  if (countLabel && drafts.length) countLabel.textContent = drafts.length + (drafts.length === 1 ? " saved draft" : " saved drafts");
  document.querySelectorAll("[data-create-shipment]").forEach(link => link.addEventListener("click", event => {
    event.preventDefault();
    location.href = "./create-shipment.html";
  }));
  const search = document.querySelector(".global-search input");
  search?.addEventListener("input", () => {
    const query = search.value.trim().toLowerCase();
    document.querySelectorAll(".shipments-panel tbody tr").forEach(row => {
      row.hidden = query && !row.textContent.toLowerCase().includes(query);
    });
  });
  if (new URLSearchParams(location.search).has("draftSaved")) {
    const notice = document.createElement("div");
    notice.className = "dashboard-save-notice";
    notice.textContent = "Shipment draft saved. It is still internal and has not been published to the customer website.";
    document.querySelector(".content")?.prepend(notice);
    history.replaceState({}, "", "./admin.html#shipments");
  }
})();