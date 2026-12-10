const app = document.getElementById("app");
let role = "applicant";
let view = "dashboard";
let selectedId = null;
let toastTimer = null;

const statusLabels = {
  Rozpracovana: "Rozpracovaná",
  Ceka_na_platbu: "Čeká na platbu",
  Prijata_podatelnou: "Přijata podatelnou",
  Ceka_na_doplneni: "Čeká na doplnění",
  V_posouzeni: "V posouzení",
  Schvalena: "Schválena",
  Zamitnuta_nedoplneni: "Zamítnuta – nedoplnění",
  Zamitnuta_podminky: "Zamítnuta – podmínky",
};

const statusBadge = (status) => {
  if (["Schvalena", "Uhrazena"].includes(status)) return "green";
  if (["Ceka_na_doplneni", "Ceka_na_platbu", "Odeslan"].includes(status)) return "orange";
  if (status.startsWith("Zamitnuta")) return "red";
  if (["V_posouzeni", "Prijata_podatelnou"].includes(status)) return "blue";
  return "";
};

async function api(path, options = {}) {
  const headers = { "x-role": role, "x-user": role === "podatelna" ? "podatelna" : role === "referent" ? "referent" : "applicant", ...(options.headers || {}) };
  const response = await fetch(path, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Operace se nezdařila");
  return data;
}

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[char]);
}

function toast(message) {
  document.querySelector(".toast")?.remove();
  const element = document.createElement("div");
  element.className = "toast";
  element.textContent = message;
  document.body.appendChild(element);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => element.remove(), 3500);
}

function shell(content, title = "") {
  app.innerHTML = `
    <header class="topbar">
      <div class="topbar-inner">
        <div class="brand"><div class="coat">ČR</div><div class="brand-text"><strong>Portál veřejné správy</strong><span>Dopravní úřad hlavního města Prahy</span></div></div>
        <div class="role-switch" aria-label="Přepnutí role">
          <button data-role="applicant" class="${role === "applicant" ? "active" : ""}">Žadatel</button>
          <button data-role="podatelna" class="${role === "podatelna" ? "active" : ""}">Podatelna</button>
          <button data-role="referent" class="${role === "referent" ? "active" : ""}">Referent</button>
          ${role === "admin" ? "" : ""}
        </div>
      </div>
    </header>
    ${title ? `<main class="layout"><div class="page-head"><div><div class="breadcrumb">Portál občana / Služby / Žluté oprávnění řidiče taxislužby</div><h1>${title}</h1></div></div>${content}</main>` : `<main class="layout">${content}</main>`}
  `;
  document.querySelectorAll("[data-role]").forEach((button) => button.addEventListener("click", () => {
    role = button.dataset.role;
    view = "dashboard";
    selectedId = null;
    render();
  }));
}

async function render() {
  if (role === "applicant") await renderApplicant();
  if (role === "podatelna") await renderPodatelna();
  if (role === "referent") await renderReferent();
}

async function renderApplicant() {
  if (view === "form") return renderApplicationForm();
  if (view === "detail" && selectedId) return renderApplicantDetail(selectedId);
  if (view === "vyrozumeni") return renderApplicantVyrozumeni();
  if (view === "informace") return renderApplicantInformace();

  const [person, applications] = await Promise.all([api("/api/applicant"), api("/api/applications")]);
  const active = applications.find((item) => !["Schvalena", "Zamitnuta_nedoplneni", "Zamitnuta_podminky"].includes(item.status));
  const canCreate = !active;
  const content = `
    <div class="main-grid">
      ${sidebarApplicant()}
      <section>
        ${active ? applicantActiveCard(active) : `
          <div class="card"><div class="card-body">
            <div class="status-banner success"><div><span class="status-label">Aktuální stav</span><span class="status-value">Nemáte rozpracovanou žádost</span></div><button class="btn btn-primary" data-action="new">Podat novou žádost</button></div>
          </div></div>`}
        <div class="card">
          <div class="card-head"><h2>Moje žádosti</h2><button class="btn" data-action="new" ${canCreate ? "" : "disabled"}>Nová žádost</button></div>
          <div class="card-body" style="padding:0">
            <table class="table"><thead><tr><th>Číslo jednací</th><th>Datum podání</th><th>Stav</th><th></th></tr></thead>
              <tbody>${applications.length ? applications.map((item) => `<tr data-detail="${item.id}"><td><strong>${escapeHtml(item.caseNumber)}</strong></td><td>${new Date(item.submittedAt).toLocaleDateString("cs-CZ")}</td><td><span class="badge ${statusBadge(item.status)}">${statusLabels[item.status]}</span></td><td style="text-align:right"><button class="btn btn-small" data-detail="${item.id}">Detail</button></td></tr>`).join("") : `<tr><td colspan="4" style="text-align:center;color:var(--muted);padding:24px">Zatím zde nemáte žádnou žádost.</td></tr>`}</tbody>
            </table>
          </div>
        </div>
      </section>
    </div>`;
  shell(content, "Moje služby");
  bindApplicant();
}

function sidebarApplicant() {
  return `<aside class="sidebar">
    <button class="side-item ${view === "dashboard" ? "active" : ""}" data-app-section="dashboard"><span class="side-icon">⌂</span>Přehled</button>
    <button class="side-item" data-action="new"><span class="side-icon">＋</span>Nová žádost</button>
    <button class="side-item ${view === "vyrozumeni" ? "active" : ""}" data-app-section="vyrozumeni"><span class="side-icon">▤</span>Vyrozumění</button>
    <button class="side-item ${view === "informace" ? "active" : ""}" data-app-section="informace"><span class="side-icon">i</span>Informace</button>
  </aside>`;
}

function applicantActiveCard(item) {
  let bannerClass = "warning";
  let detail = statusLabels[item.status];
  if (item.status === "Prijata_podatelnou") { bannerClass = "success"; detail = "Žádost je přijata a čeká na kontrolu"; }
  if (item.status === "Ceka_na_doplneni") bannerClass = "warning";
  if (item.status.startsWith("Zamitnuta")) bannerClass = "danger";
  const deadline = item.deadline ? new Date(item.deadline).toLocaleString("cs-CZ") : "";
  return `<div class="card"><div class="card-body"><div class="status-banner ${bannerClass}">
    <div><span class="status-label">${escapeHtml(item.caseNumber)}</span><span class="status-value">${detail}</span>${item.deadline ? `<span class="countdown" style="margin-top:8px">◷ Lhůta do doplnění: ${deadline}</span>` : ""}</div>
    <button class="btn ${item.status === "Ceka_na_doplneni" ? "btn-primary" : ""}" data-detail="${item.id}">Zobrazit detail</button>
  </div></div></div>`;
}

function bindApplicant() {
  document.querySelectorAll("[data-action='new']").forEach((button) => button.addEventListener("click", () => { view = "form"; render(); }));
  document.querySelectorAll("[data-detail]").forEach((button) => button.addEventListener("click", () => { selectedId = button.dataset.detail; view = "detail"; render(); }));
  document.querySelectorAll("[data-app-section]").forEach((button) => button.addEventListener("click", () => { view = button.dataset.appSection; selectedId = null; render(); }));
}

async function renderApplicantVyrozumeni() {
  const applications = await api("/api/applications");
  const finished = applications.filter((item) =>
    ["Schvalena", "Zamitnuta_nedoplneni", "Zamitnuta_podminky"].includes(item.status)
  );
  const content = `<div class="main-grid">${sidebarApplicant()}<section>
    <div class="card"><div class="card-head"><h2>Vyrozumění a rozhodnutí</h2><span class="badge ${finished.length ? "blue" : ""}">${finished.length} dokumentů</span></div><div class="card-body" style="padding:0">
      ${finished.length ? `<table class="table"><thead><tr><th>Číslo jednací</th><th>Rozhodnutí</th><th>Datum</th><th></th></tr></thead><tbody>${finished.map((item) => `<tr><td><strong>${escapeHtml(item.caseNumber)}</strong></td><td><span class="badge ${statusBadge(item.status)}">${statusLabels[item.status]}</span></td><td>${item.decidedAt ? new Date(item.decidedAt).toLocaleDateString("cs-CZ") : "-"}</td><td><button class="btn btn-small" data-detail="${item.id}">Otevřít</button></td></tr>`).join("")}</tbody></table>` : `<div class="attachment-empty" style="padding:24px">Žádné vyrozumění zatím nebylo vydáno.</div>`}
    </div></div>
  </section></div>`;
  shell(content, "Vyrozumění");
  bindApplicant();
}

async function renderApplicantInformace() {
  const content = `<div class="main-grid">${sidebarApplicant()}<section>
    <div class="card"><div class="card-head"><h2>Informace o službě</h2></div><div class="card-body">
      <div class="info-grid">
        <div class="info-item"><label>Správní poplatek</label><strong>1 000 Kč</strong></div>
        <div class="info-item"><label>Lhůta k doplnění</label><strong>7 kalendářních dnů</strong></div>
        <div class="info-item"><label>Maximální počet doplnění</label><strong>2 pokusy</strong></div>
        <div class="info-item"><label>Povolené přílohy</label><strong>PDF nebo JPG, do 10 MB</strong></div>
      </div>
      <p style="margin-top:18px;color:var(--muted)">Žádost o žluté oprávnění řidiče taxislužby podáváte přes Portál občana. Stav řízení, výzvy a rozhodnutí najdete v části Moje služby.</p>
    </div></div>
  </section></div>`;
  shell(content, "Informace");
  bindApplicant();
}

async function renderApplicationForm() {
  const person = await api("/api/applicant");
  const content = `<div class="main-grid">${sidebarApplicant()}<section>
    <div class="card"><div class="card-head"><h2>Žádost o oprávnění řidiče taxislužby</h2><span class="badge">Krok 1 z 2</span></div>
      <form id="application-form" novalidate><div class="card-body">
        <div class="form-grid">
          <div class="field"><label>Jméno <span class="required">*</span></label><input name="name" value="${escapeHtml(person.name)}" required></div>
          <div class="field"><label>Příjmení <span class="required">*</span></label><input name="surname" value="${escapeHtml(person.surname)}" required></div>
          <div class="field"><label>Rodné číslo <span class="required">*</span></label><input name="birthNumber" value="${escapeHtml(person.birthNumber)}" required></div>
          <div class="field"><label>Datum narození <span class="required">*</span></label><input name="birthDate" type="date" value="${person.birthDate}" required></div>
          <div class="field full"><label>Adresa trvalého pobytu <span class="required">*</span></label><input name="address" value="${escapeHtml(person.address)}" required></div>
          <div class="field"><label>E-mail <span class="required">*</span></label><input name="email" type="email" value="${escapeHtml(person.email)}" required></div>
          <div class="field"><label>Telefon <span class="required">*</span></label><input name="phone" value="${escapeHtml(person.phone)}" required></div>
          <div class="field"><label>Číslo řidičského oprávnění <span class="required">*</span></label><input name="licenseNumber" value="${escapeHtml(person.licenseNumber)}" required></div>
          <div class="field"><label>Platnost řidičského oprávnění <span class="required">*</span></label><input name="licenseExpiry" type="date" value="2031-06-30" required></div>
          <div class="field full"><label>Povinné přílohy <span class="required">*</span></label><div class="upload-box"><input id="attachments" type="file" multiple accept=".pdf,.jpg,.jpeg"><label for="attachments">+ Přidat PDF nebo JPG (do 10 MB)</label><div id="file-name" style="margin-top:8px;font-size:12px">Odklad řidičského oprávnění a doklad o bezúhonnosti</div></div></div>
        </div>
        <div class="actions"><button type="button" class="btn" id="back">Zpět</button><button type="submit" class="btn btn-primary">Pokračovat k platbě</button></div>
      </div></form>
    </div>
  </section></div>`;
  shell(content, "Podání žádosti");
  document.getElementById("back").addEventListener("click", () => { view = "dashboard"; render(); });
  document.getElementById("attachments").addEventListener("change", (event) => {
    document.getElementById("file-name").textContent = Array.from(event.target.files).map((file) => file.name).join(", ") || "Odklad řidičského oprávnění a doklad o bezúhonnosti";
  });
  document.getElementById("application-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    let valid = true;
    form.querySelectorAll("[required]").forEach((input) => {
      if (!input.value.trim()) {
        valid = false;
        input.parentElement.classList.add("has-error");
      } else input.parentElement.classList.remove("has-error");
    });
    if (!valid) { toast("Doplňte prosím všechna povinná pole"); return; }
    const formData = Object.fromEntries(new FormData(form).entries());
    const selectedFiles = Array.from(document.getElementById("attachments").files);
    formData.attachments = selectedFiles.map((file) => ({
      name: file.name,
      type: file.type,
      size: `${Math.max(1, Math.round(file.size / 1024))} KB`,
      status: "prijata",
    }));
    const created = await api("/api/applications", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(formData) });
    showPayment(created);
  });
}

function showPayment(application) {
  const modal = document.createElement("div");
  modal.className = "payment-modal";
  modal.innerHTML = `<div class="payment-window"><div class="payment-head"><strong>Bezpečná platební brána</strong><button class="btn btn-small" id="close-payment">Zavřít</button></div><div class="payment-body"><div class="payment-summary"><div><span class="status-label">Správní poplatek</span><strong>1 000 Kč</strong></div><div style="text-align:right"><span class="status-label">Variabilní symbol</span><strong>${escapeHtml(application.caseNumber.replace(/\D/g, "").slice(-8))}</strong></div></div><div class="payment-options"><button class="payment-option active" data-pay="Karta"><strong>💳 Platební karta</strong><span>Visa, Mastercard</span></button><button class="payment-option" data-pay="QR"><strong>▦ QR platba</strong><span>Převod z bankovní aplikace</span></button></div><div id="qr-area"></div><div class="actions"><button class="btn" id="cancel-payment">Zrušit platbu</button><button class="btn btn-primary" id="confirm-payment">Potvrdit platbu</button></div></div></div>`;
  document.body.appendChild(modal);
  modal.querySelectorAll(".payment-option").forEach((button) => button.addEventListener("click", () => {
    modal.querySelectorAll(".payment-option").forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
    document.getElementById("qr-area").innerHTML = button.dataset.pay === "QR" ? `<div class="qr-box">QR</div>` : "";
  }));
  document.getElementById("close-payment").onclick = () => modal.remove();
  document.getElementById("cancel-payment").onclick = () => { modal.remove(); toast("Platba byla zrušena. Žádost není odeslána."); view = "dashboard"; render(); };
  document.getElementById("confirm-payment").onclick = async () => {
    const paid = await api(`/api/applications/${application.id}/pay`, { method: "POST" });
    modal.remove();
    selectedId = paid.id;
    view = "detail";
    toast("Platba byla potvrzena a žádost předána podatelně");
    render();
  };
}

async function renderApplicantDetail(id) {
  const data = await api(`/api/applications/${id}`);
  const person = data.applicant;
  const content = `<div class="main-grid">${sidebarApplicant()}<section>
    <div class="card"><div class="card-head"><h2>Žádost ${escapeHtml(data.caseNumber)}</h2><span class="badge ${statusBadge(data.status)}">${statusLabels[data.status]}</span></div><div class="card-body">
      <div class="timeline">
        ${timelineStep("Podáno", ["Prijata_podatelnou","Ceka_na_doplneni","V_posouzeni","Schvalena","Zamitnuta_nedoplneni","Zamitnuta_podminky"].includes(data.status), ["Ceka_na_platbu"].includes(data.status))}
        ${timelineStep("Úhrada", data.paymentStatus === "Uhrazena", false)}
        ${timelineStep("Kompletnost", ["V_posouzeni","Schvalena","Zamitnuta_podminky"].includes(data.status), data.status === "Ceka_na_doplneni")}
        ${timelineStep("Rozhodnutí", ["Schvalena","Zamitnuta_nedoplneni","Zamitnuta_podminky"].includes(data.status), false)}
      </div>
      ${data.status === "Ceka_na_doplneni" ? `<div class="status-banner warning"><div><span class="status-label">Výzva k doplnění · pokus ${data.rounds}/2</span><span class="status-value">Je nutné doplnit požadované přílohy</span><span class="countdown" style="margin-top:8px">◷ Lhůta: ${new Date(data.deadline).toLocaleString("cs-CZ")}</span></div><button class="btn btn-primary" id="supplement">Doplnit žádost</button></div>` : `<div class="status-banner ${data.status === "Schvalena" ? "success" : data.status.startsWith("Zamitnuta") ? "danger" : ""}"><div><span class="status-label">Aktuální stav řízení</span><span class="status-value">${statusLabels[data.status]}</span></div></div>`}
      <div class="info-grid"><div class="info-item"><label>Číslo jednací</label><strong>${escapeHtml(data.caseNumber)}</strong></div><div class="info-item"><label>Datum podání</label><strong>${new Date(data.submittedAt).toLocaleString("cs-CZ")}</strong></div><div class="info-item"><label>Žadatel</label><strong>${escapeHtml(person.name)} ${escapeHtml(person.surname)}</strong></div><div class="info-item"><label>Platba</label><strong>${data.paymentStatus === "Uhrazena" ? "Uhrazena · 1 000 Kč" : "Čeká na platbu"}</strong></div></div>
    </div></div>
  </section></div>`;
  shell(content, "Detail žádosti");
  document.querySelectorAll("[data-detail]").forEach((button) => button.addEventListener("click", () => { selectedId = button.dataset.detail; view = "detail"; render(); }));
  document.querySelectorAll(".side-item").forEach((button) => button.addEventListener("click", () => { view = "dashboard"; render(); }));
  document.getElementById("supplement")?.addEventListener("click", async () => {
    await api(`/api/applications/${id}/supplement`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    toast("Doplnění bylo odesláno zpět do podatelny");
    render();
  });
}

function timelineStep(name, done, current) {
  return `<div class="step ${done ? "done" : current ? "current" : ""}"><div class="step-dot">${done ? "✓" : "•"}</div><span>${name}</span></div>`;
}

async function renderPodatelna() {
  if (view === "detail" && selectedId) return renderPodatelnaDetail(selectedId);
  if (view === "lhuty") return renderPodatelnaLhuty();
  if (view === "statistiky") return renderPodatelnaStatistiky();
  const applications = await api("/api/applications");
  const waiting = applications.filter((item) => item.status === "Prijata_podatelnou").length;
  const content = `<div class="main-grid"><aside class="sidebar"><button class="side-item ${view === "dashboard" ? "active" : ""}" data-p-section="dashboard"><span class="side-icon">▦</span>Fronta žádostí</button><button class="side-item ${view === "lhuty" ? "active" : ""}" data-p-section="lhuty"><span class="side-icon">◷</span>Čekající lhůty</button><button class="side-item ${view === "statistiky" ? "active" : ""}" data-p-section="statistiky"><span class="side-icon">↗</span>Statistiky</button></aside><section>
    <div class="metrics"><div class="metric"><span>Čeká na kontrolu</span><strong>${waiting}</strong></div><div class="metric"><span>Čeká na doplnění</span><strong>${applications.filter((x) => x.status === "Ceka_na_doplneni").length}</strong></div><div class="metric"><span>V posouzení</span><strong>${applications.filter((x) => x.status === "V_posouzeni").length}</strong></div><div class="metric"><span>Dnes přiděleno</span><strong>${applications.length}</strong></div></div>
    <div class="card"><div class="card-head"><h2>Fronta zaplacených žádostí</h2><span class="badge blue">${applications.length} záznamů</span></div><div class="card-body" style="padding:0"><table class="table"><thead><tr><th>Číslo jednací</th><th>Žadatel</th><th>Datum</th><th>Pokusy</th><th>Stav</th><th></th></tr></thead><tbody>
      ${applications.length ? applications.map((item) => `<tr><td><strong>${escapeHtml(item.caseNumber)}</strong></td><td>${escapeHtml(item.applicant.name)} ${escapeHtml(item.applicant.surname)}</td><td>${new Date(item.submittedAt).toLocaleDateString("cs-CZ")}</td><td>${item.rounds}/2</td><td><span class="badge ${statusBadge(item.status)}">${statusLabels[item.status]}</span></td><td><button class="btn btn-small" data-detail="${item.id}">Otevřít</button></td></tr>`).join("") : `<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:24px">V současné době nejsou žádné zaplacené žádosti k vyřízení.</td></tr>`}
    </tbody></table></div></div>
  </section></div>`;
  shell(content, "Pracovní přehled podatelny");
  document.querySelectorAll("[data-detail]").forEach((button) => button.addEventListener("click", () => { selectedId = button.dataset.detail; view = "detail"; render(); }));
  bindPodatelnaSections();
}

function bindPodatelnaSections() {
  document.querySelectorAll("[data-p-section]").forEach((button) => button.addEventListener("click", () => {
    view = button.dataset.pSection;
    selectedId = null;
    render();
  }));
}

async function renderPodatelnaLhuty() {
  const applications = await api("/api/applications");
  const waiting = applications.filter((item) => item.status === "Ceka_na_doplneni");
  const content = `<div class="main-grid"><aside class="sidebar"><button class="side-item" data-p-section="dashboard"><span class="side-icon">▦</span>Fronta žádostí</button><button class="side-item active" data-p-section="lhuty"><span class="side-icon">◷</span>Čekající lhůty</button><button class="side-item" data-p-section="statistiky"><span class="side-icon">↗</span>Statistiky</button></aside><section>
    <div class="card"><div class="card-head"><h2>Čekající lhůty k doplnění</h2><span class="badge orange">${waiting.length} lhůt</span></div><div class="card-body" style="padding:0">
      ${waiting.length ? `<table class="table"><thead><tr><th>Číslo jednací</th><th>Pokus</th><th>Lhůta do</th><th></th></tr></thead><tbody>${waiting.map((item) => `<tr><td><strong>${escapeHtml(item.caseNumber)}</strong></td><td>${item.rounds}/2</td><td>${new Date(item.deadline).toLocaleString("cs-CZ")}</td><td><button class="btn btn-small" data-detail="${item.id}">Otevřít</button></td></tr>`).join("")}</tbody></table>` : `<div class="attachment-empty" style="padding:24px">Momentálně nejsou žádné čekající lhůty k doplnění.</div>`}
    </div></div>
  </section></div>`;
  shell(content, "Čekající lhůty");
  bindPodatelnaSections();
  document.querySelectorAll("[data-detail]").forEach((button) => button.addEventListener("click", () => { selectedId = button.dataset.detail; view = "detail"; render(); }));
}

async function renderPodatelnaStatistiky() {
  const applications = await api("/api/applications");
  const waiting = applications.filter((item) => item.status === "Prijata_podatelnou").length;
  const supplement = applications.filter((item) => item.status === "Ceka_na_doplneni").length;
  const review = applications.filter((item) => item.status === "V_posouzeni").length;
  const rejected = applications.filter((item) => item.status.startsWith("Zamitnuta")).length;
  const content = `<div class="main-grid"><aside class="sidebar"><button class="side-item" data-p-section="dashboard"><span class="side-icon">▦</span>Fronta žádostí</button><button class="side-item" data-p-section="lhuty"><span class="side-icon">◷</span>Čekající lhůty</button><button class="side-item active" data-p-section="statistiky"><span class="side-icon">↗</span>Statistiky</button></aside><section>
    <div class="metrics"><div class="metric"><span>Čeká na kontrolu</span><strong>${waiting}</strong></div><div class="metric"><span>Doplnění</span><strong>${supplement}</strong></div><div class="metric"><span>V posouzení</span><strong>${review}</strong></div><div class="metric"><span>Zamítnuto</span><strong>${rejected}</strong></div></div>
    <div class="card"><div class="card-head"><h2>Statistiky podatelny</h2></div><div class="card-body"><div class="info-grid"><div class="info-item"><label>Celkem žádostí</label><strong>${applications.length}</strong></div><div class="info-item"><label>Průměrné kolo doplnění</label><strong>${applications.length ? (applications.reduce((sum, item) => sum + (item.rounds || 0), 0) / applications.length).toFixed(1) : "0"}</strong></div></div></div></div>
  </section></div>`;
  shell(content, "Statistiky");
  bindPodatelnaSections();
}

async function renderPodatelnaDetail(id) {
  const data = await api(`/api/applications/${id}`);
  const person = data.applicant;
  const attachments = data.attachments || [];
  const missingAttachments = data.missingAttachments || [];
  const attachmentRows = attachments.length
    ? attachments.map((attachment) => `<div class="attachment-row"><div class="attachment-icon">${attachment.type?.includes("pdf") ? "PDF" : "JPG"}</div><div class="attachment-info"><strong>${escapeHtml(attachment.name)}</strong><span>${escapeHtml(attachment.size)} · nahráno žadatelem</span></div><button class="btn btn-small" type="button" data-preview="${escapeHtml(attachment.name)}">Zobrazit</button></div>`).join("")
    : `<div class="attachment-empty">Žadatel zatím nenahrál žádnou přílohu.</div>`;
  const missingRows = missingAttachments.length
    ? missingAttachments.map((name) => `<label class="missing-row"><input type="checkbox" class="missing-attachment" value="${escapeHtml(name)}" checked><span><strong>${escapeHtml(name)}</strong><small>Chybí nebo nebyla doručena</small></span></label>`).join("")
    : `<div class="missing-none">Nebyla označena žádná chybějí příloha.</div>`;
  const secondSupplementRejected = data.rounds === 2 && data.status === "Prijata_podatelnou";
  const content = `<div class="main-grid"><aside class="sidebar"><button class="side-item" id="back-queue"><span class="side-icon">‹</span>Zpět do fronty</button></aside><section><div class="detail-grid"><div>
    <div class="card"><div class="card-head"><h2>${escapeHtml(data.caseNumber)}</h2><span class="badge ${statusBadge(data.status)}">${statusLabels[data.status]}</span></div><div class="card-body">
      <div class="info-grid"><div class="info-item"><label>Žadatel</label><strong>${escapeHtml(person.name)} ${escapeHtml(person.surname)}</strong></div><div class="info-item"><label>Rodné číslo</label><strong>${escapeHtml(person.birthNumber)}</strong></div><div class="info-item"><label>Číslo řidičského oprávnění</label><strong>${escapeHtml(person.licenseNumber)}</strong></div><div class="info-item"><label>Platba</label><strong>Uhrazena · 1 000 Kč</strong></div></div>
    </div></div>
    <div class="card"><div class="card-head"><h2>Přílohy žádosti</h2><span class="badge ${attachments.length ? "green" : "red"}">${attachments.length} nahraných</span></div><div class="card-body">${attachmentRows}</div></div>
    <div class="card"><div class="card-head"><h2>Chybějí přílohy</h2></div><div class="card-body"><div class="missing-list">${missingRows}<label class="missing-row"><input type="checkbox" class="missing-attachment" value="Jiné — doplnit pracovníkem"><span><strong>Jiné / neuvedený doklad</strong><small>Přílohu lze doplnit do textu výzvy</small></span></label></div></div></div>
    <div class="card"><div class="card-head"><h2>Kontrola formální kompletnosti</h2></div><div class="card-body"><div class="checklist">
      <label class="check-row"><input type="checkbox" checked> <span>Formulář obsahuje všechny povinné údaje</span></label>
      <label class="check-row"><input type="checkbox" checked> <span>Přílohy jsou čitelné a ve správném formátu</span></label>
      <label class="check-row"><input type="checkbox" checked> <span>Platba je spárována s žádostí</span></label>
      <label class="check-row"><input type="checkbox"> <span>Potvrzení o bezúhonnosti / další položka</span></label>
    </div></div></div>
  </div><aside><div class="side-card"><h3>Akce podatelny</h3><div class="side-card-body">
    <button class="btn btn-success" style="width:100%;margin-bottom:10px" id="complete" ${data.status !== "Prijata_podatelnou" || secondSupplementRejected ? "disabled" : ""}>Potvrdit kompletnost</button>
    <div class="field"><label>Konkrétní nedostatky</label><textarea id="deficiency" placeholder="Popište, co je nutné doplnit…">Chybí čitelný doklad o bezúhonnosti.</textarea></div>
    <button class="btn btn-danger" style="width:100%;margin-top:10px" id="supplement-request" ${data.status !== "Prijata_podatelnou" || data.rounds >= 2 ? "disabled" : ""}>${secondSupplementRejected ? "Další výzva není možná" : "Vyzvat k doplnění"}</button>
    ${secondSupplementRejected ? `<button class="btn btn-danger" style="width:100%;margin-top:10px" id="reject-incomplete">Zamítnout po 2. doplnění</button><p style="font-size:12px;color:var(--muted);margin:8px 0 0">Limit 2 pokusů byl vyčerpán. Žádost lze případně zamítnout pro nekompletnost.</p>` : ""}
  </div></div></aside></div></section></div>`;
  shell(content, "Detail žádosti");
  document.getElementById("back-queue").onclick = () => { view = "dashboard"; render(); };
  document.querySelectorAll("[data-preview]").forEach((button) => button.addEventListener("click", () => toast(`Náhled přílohy: ${button.dataset.preview}`)));
  document.querySelectorAll(".missing-attachment").forEach((checkbox) => checkbox.addEventListener("change", () => {
    const names = Array.from(document.querySelectorAll(".missing-attachment:checked"))
      .map((item) => item.value)
      .filter((name) => name !== "Jiné — doplnit pracovníkem");
    const textarea = document.getElementById("deficiency");
    if (names.length) textarea.value = `Chybí nebo je nutné doplnit: ${names.join(", ")}.`;
  }));
  document.getElementById("complete").onclick = async () => {
    try { await api(`/api/applications/${id}/complete`, { method: "POST" }); toast("Žádost předána referentovi; dotaz na RT byl odeslán"); view = "dashboard"; render(); } catch (error) { toast(error.message); }
  };
  document.getElementById("supplement-request").onclick = async () => {
    const deficiency = document.getElementById("deficiency").value.trim();
    if (!deficiency) { toast("Vyberte chybějí přílohu nebo vyplňte konkrétní nedostatek"); return; }
    try {
      await api(`/api/applications/${id}/request-supplement`, {
        method: "POST",
        headers: { "content-type":"application/json" },
        body: JSON.stringify({ description: deficiency }),
      });
      toast("Žadateli byla odeslána výzva k doplnění přílohy");
      view = "dashboard";
      render();
    } catch (error) { toast(error.message); }
  };
  document.getElementById("reject-incomplete")?.addEventListener("click", async () => {
    const reason = document.getElementById("deficiency").value.trim()
      || "Žádost zůstala po 2 pokusech o doplnění nekompletní";
    try {
      await api(`/api/applications/${id}/reject-incomplete`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      toast("Žádost byla zamítnuta po vyčerpání 2 pokusů");
      view = "dashboard";
      render();
    } catch (error) { toast(error.message); }
  });
}

async function renderReferent() {
  if (view === "detail" && selectedId) return renderReferentDetail(selectedId);
  if (view === "rozhodnuti") return renderReferentRozhodnuti();
  if (view === "cekart") return renderReferentCekaRT();
  const applications = await api("/api/applications");
  const content = `<div class="main-grid"><aside class="sidebar"><button class="side-item active" data-r-section="dashboard"><span class="side-icon">✓</span>Fronta k posouzení</button><button class="side-item" data-r-section="rozhodnuti"><span class="side-icon">▤</span>Rozhodnutí</button><button class="side-item" data-r-section="cekart"><span class="side-icon">◷</span>Čeká na RT</button></aside><section>
    <div class="metrics"><div class="metric"><span>K posouzení</span><strong>${applications.length}</strong></div><div class="metric"><span>Doručen výpis RT</span><strong>${applications.filter((x) => x.rtStatus === "Dorucen").length}</strong></div><div class="metric"><span>Čeká na výpis</span><strong>${applications.filter((x) => x.rtStatus !== "Dorucen").length}</strong></div><div class="metric"><span>Průměr kontroly</span><strong>28 min</strong></div></div>
    <div class="card"><div class="card-head"><h2>Žádosti k věcnému posouzení</h2><span class="badge blue">${applications.length} záznamů</span></div><div class="card-body" style="padding:0"><table class="table"><thead><tr><th>Číslo jednací</th><th>Žadatel</th><th>Výpis RT</th><th>Datum podání</th><th></th></tr></thead><tbody>
      ${applications.length ? applications.map((item) => `<tr><td><strong>${escapeHtml(item.caseNumber)}</strong></td><td>${escapeHtml(item.applicant.name)} ${escapeHtml(item.applicant.surname)}</td><td><span class="badge ${statusBadge(item.rtStatus)}">${item.rtStatus === "Dorucen" ? "Doručen · bezúhonný" : "Čeká se"}</span></td><td>${new Date(item.submittedAt).toLocaleDateString("cs-CZ")}</td><td><button class="btn btn-small" data-detail="${item.id}">Posoudit</button></td></tr>`).join("") : `<tr><td colspan="5" style="text-align:center;color:var(--muted);padding:24px">Aktuálně nejsou žádné žádosti k věcnému posouzení.</td></tr>`}
    </tbody></table></div></div>
  </section></div>`;
  shell(content, "Věcná kontrola");
  document.querySelectorAll("[data-detail]").forEach((button) => button.addEventListener("click", () => { selectedId = button.dataset.detail; view = "detail"; render(); }));
  bindReferentSections();
}

function bindReferentSections() {
  document.querySelectorAll("[data-r-section]").forEach((button) => button.addEventListener("click", () => {
    view = button.dataset.rSection;
    selectedId = null;
    render();
  }));
}

async function renderReferentRozhodnuti() {
  const applications = await api("/api/applications");
  const decisions = applications.filter((item) => ["Schvalena", "Zamitnuta_podminky"].includes(item.status));
  const content = `<div class="main-grid"><aside class="sidebar"><button class="side-item" data-r-section="dashboard"><span class="side-icon">✓</span>Fronta k posouzení</button><button class="side-item active" data-r-section="rozhodnuti"><span class="side-icon">▤</span>Rozhodnutí</button><button class="side-item" data-r-section="cekart"><span class="side-icon">◷</span>Čeká na RT</button></aside><section>
    <div class="card"><div class="card-head"><h2>Vydaná rozhodnutí</h2><span class="badge blue">${decisions.length} rozhodnutí</span></div><div class="card-body" style="padding:0">
      ${decisions.length ? `<table class="table"><thead><tr><th>Číslo jednací</th><th>Žadatel</th><th>Rozhodnutí</th><th></th></tr></thead><tbody>${decisions.map((item) => `<tr><td><strong>${escapeHtml(item.caseNumber)}</strong></td><td>${escapeHtml(item.applicant.name)} ${escapeHtml(item.applicant.surname)}</td><td><span class="badge ${statusBadge(item.status)}">${statusLabels[item.status]}</span></td><td><button class="btn btn-small" data-detail="${item.id}">Otevřít</button></td></tr>`).join("")}</tbody></table>` : `<div class="attachment-empty" style="padding:24px">Zatím nebylo vydáno žádné finální rozhodnutí.</div>`}
    </div></div>
  </section></div>`;
  shell(content, "Rozhodnutí");
  bindReferentSections();
  document.querySelectorAll("[data-detail]").forEach((button) => button.addEventListener("click", () => { selectedId = button.dataset.detail; view = "detail"; render(); }));
}

async function renderReferentCekaRT() {
  const applications = await api("/api/applications");
  const waiting = applications.filter((item) => item.status === "V_posouzeni" && item.rtStatus !== "Dorucen");
  const content = `<div class="main-grid"><aside class="sidebar"><button class="side-item" data-r-section="dashboard"><span class="side-icon">✓</span>Fronta k posouzení</button><button class="side-item" data-r-section="rozhodnuti"><span class="side-icon">▤</span>Rozhodnutí</button><button class="side-item active" data-r-section="cekart"><span class="side-icon">◷</span>Čeká na RT</button></aside><section>
    <div class="card"><div class="card-head"><h2>Žádosti čekající na výpis z RT</h2><span class="badge orange">${waiting.length} žádostí</span></div><div class="card-body" style="padding:0">
      ${waiting.length ? `<table class="table"><thead><tr><th>Číslo jednací</th><th>Žadatel</th><th>Stav dotazu</th><th></th></tr></thead><tbody>${waiting.map((item) => `<tr><td><strong>${escapeHtml(item.caseNumber)}</strong></td><td>${escapeHtml(item.applicant.name)} ${escapeHtml(item.applicant.surname)}</td><td><span class="badge orange">Čeká se</span></td><td><button class="btn btn-small" data-detail="${item.id}">Otevřít</button></td></tr>`).join("")}</tbody></table>` : `<div class="attachment-empty" style="padding:24px">Momentálně žádná žádost nečeká na výpis z RT.</div>`}
    </div></div>
  </section></div>`;
  shell(content, "Čeká se na RT");
  bindReferentSections();
  document.querySelectorAll("[data-detail]").forEach((button) => button.addEventListener("click", () => { selectedId = button.dataset.detail; view = "detail"; render(); }));
}

async function renderReferentDetail(id) {
  let data;
  try {
    data = await api(`/api/applications/${id}`);
  } catch (error) {
    view = "dashboard";
    selectedId = null;
    toast(error.message);
    await render();
    return;
  }
  const person = data.applicant || {};
  const rtReady = data.rtStatus === "Dorucen" && data.rtClean === true;
  const content = `<div class="main-grid"><aside class="sidebar"><button class="side-item" id="back-ref"><span class="side-icon">‹</span>Zpět do fronty</button></aside><section><div class="detail-grid"><div>
    <div class="card"><div class="card-head"><h2>${escapeHtml(data.caseNumber)}</h2><span class="badge ${statusBadge(data.status)}">${statusLabels[data.status]}</span></div><div class="card-body"><div class="info-grid"><div class="info-item"><label>Žadatel</label><strong>${escapeHtml(person.name)} ${escapeHtml(person.surname)}</strong></div><div class="info-item"><label>Věk</label><strong>38 let</strong></div><div class="info-item"><label>Řidičské oprávnění</label><strong>${escapeHtml(person.licenseNumber)} · platné</strong></div><div class="info-item"><label>Zákaz řízení</label><strong>Bez záznamu</strong></div></div></div></div>
    <div class="card"><div class="card-head"><h2>Checklist věcných podmínek</h2></div><div class="card-body"><div class="checklist">
      <label class="check-row"><input type="checkbox" class="condition" data-key="age" ${data.conditions?.age ? "checked" : ""}> <span>Žadatel dosáhl požadovaného věku</span></label>
      <label class="check-row"><input type="checkbox" class="condition" data-key="license" ${data.conditions?.license ? "checked" : ""}> <span>Řidičské oprávnění je platné a příslušné skupiny jsou splněny</span></label>
      <label class="check-row"><input type="checkbox" class="condition" data-key="ban" ${data.conditions?.ban ? "checked" : ""}> <span>Žadatel není postižen zákazem řízení motorových vozidel</span></label>
    </div></div></div>
  </div><aside><div class="side-card"><h3>Výpis z Rejstříku trestů</h3><div class="side-card-body">${rtReady ? `<div class="status-banner success" style="margin:0"><div><span class="status-label">Stav výpisu</span><span class="status-value">Doručen · bezúhonný</span></div></div>` : `<div class="status-banner warning" style="margin:0"><div><span class="status-label">Stav výpisu</span><span class="status-value">Čeká se na doručení</span></div></div><button class="btn" style="width:100%;margin-top:10px" id="mock-rt">Simulovat doručení RT</button>`}</div></div>
    <div class="side-card" style="margin-top:18px"><h3>Finální rozhodnutí</h3><div class="side-card-body"><button class="btn btn-success" style="width:100%;margin-bottom:10px" id="approve" ${rtReady ? "" : "disabled"}>Schválit oprávnění</button><div class="field"><label>Důvod zamítnutí</label><textarea id="reason" placeholder="Vyplňte pouze při zamítnutí"></textarea></div><button class="btn btn-danger" style="width:100%;margin-top:10px" id="reject">Zamítnout žádost</button>${rtReady ? "" : `<p style="font-size:12px;color:var(--muted);margin-bottom:0">Schválení je blokované do doručení výpisu z RT.</p>`}</div></div>
  </aside></div></section></div>`;
  shell(content, "Kontrola žádosti");
  document.getElementById("back-ref").onclick = () => { view = "dashboard"; render(); };
  document.querySelectorAll(".condition").forEach((checkbox) => checkbox.addEventListener("change", async () => {
    const conditions = {};
    document.querySelectorAll(".condition").forEach((item) => conditions[item.dataset.key] = item.checked);
    await api(`/api/applications/${id}/conditions`, { method:"POST", headers:{ "content-type":"application/json" }, body:JSON.stringify(conditions) });
  }));
  document.getElementById("mock-rt")?.addEventListener("click", async () => {
    try {
      await api(`/api/applications/${id}/rt`, { method:"POST" });
      toast("Výpis z RT byl doručen");
      await render();
    } catch (error) {
      toast(error.message);
    }
  });
  document.getElementById("approve")?.addEventListener("click", async () => {
    try { await api(`/api/applications/${id}/decision`, { method:"POST", headers:{ "content-type":"application/json" }, body:JSON.stringify({ decision:"approve" }) }); toast("Oprávnění bylo schváleno a zaevidováno"); view="dashboard"; render(); } catch(error) { toast(error.message); }
  });
  document.getElementById("reject")?.addEventListener("click", async () => {
    const reason = document.getElementById("reason").value.trim();
    if (!reason) { toast("Při zamítnutí je nutné uvést odůvodnění"); return; }
    await api(`/api/applications/${id}/decision`, { method:"POST", headers:{ "content-type":"application/json" }, body:JSON.stringify({ decision:"reject", reason }) });
    toast("Zamítavé rozhodnutí bylo vytvořeno"); view="dashboard"; render();
  });
}

render();
