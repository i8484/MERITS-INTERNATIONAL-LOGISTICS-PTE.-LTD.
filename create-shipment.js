(() => {
  const STORAGE_KEY = "meritsShipmentDrafts";
  const form = document.getElementById("shipment-form");
  const feedback = document.getElementById("form-feedback");
  const params = new URLSearchParams(location.search);
  const editId = params.get("edit");
  const readDrafts = () => {
    try { const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]"); return Array.isArray(value) ? value : []; }
    catch { return []; }
  };
  const setFeedback = (message, kind = "info") => {
    feedback.textContent = message;
    feedback.className = "form-feedback " + kind;
    feedback.scrollIntoView({behavior:"smooth", block:"nearest"});
  };
  if (editId) {
    const existing = readDrafts().find(item => item.id === editId);
    if (existing) {
      Object.entries(existing).forEach(([key, value]) => {
        const field = form.elements.namedItem(key);
        if (field && typeof value === "string") field.value = value;
      });
      document.querySelector(".page-intro h1").textContent = "Edit shipment draft";
      document.querySelector(".save-button").innerHTML = "<span>▣</span> Update shipment draft";
    } else {
      setFeedback("That draft could not be found in this browser. You can start a new draft.", "warning");
    }
  }
  form.addEventListener("submit", event => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const data = Object.fromEntries(new FormData(form).entries());
    const drafts = readDrafts();
    const now = new Date().toISOString();
    if (editId && drafts.some(item => item.id === editId)) {
      const index = drafts.findIndex(item => item.id === editId);
      drafts[index] = {...drafts[index], ...data, updatedAt:now, status:"Draft"};
    } else {
      const id = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : "draft-" + Date.now() + "-" + Math.random().toString(16).slice(2);
      drafts.unshift({id, ...data, createdAt:now, updatedAt:now, status:"Draft", transferStatus:"Not connected"});
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(drafts));
      setFeedback("Draft saved in this browser. It has not been transferred to the customer website.", "success");
      window.location.href = "./admin.html?draftSaved=1#shipments";
    } catch (error) {
      setFeedback("This browser could not save the draft. Check available storage or browser privacy settings and try again.", "error");
    }
  });
  document.getElementById("reset-form").addEventListener("click", () => {
    setTimeout(() => setFeedback("Form cleared. No shipment data was saved.", "info"), 0);
  });
})();