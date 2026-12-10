const express = require("express");
const path = require("path");
const crypto = require("crypto");

const app = express();
const port = process.env.PORT || 3000;

app.use(express.json({ limit: "20mb" }));
app.use(express.static(path.join(__dirname, "public")));

const applicants = [
  {
    id: "app-1",
    name: "Jan",
    surname: "Novák",
    birthDate: "1988-05-14",
    birthNumber: "885514/1234",
    address: "Dlouhá 128, 110 00 Praha 1",
    email: "jan.novak@example.cz",
    phone: "+420 602 123 456",
    licenseNumber: "CZ-AB123456",
  },
];

let applications = [];

const audit = [];

function addAudit(applicationId, actor, action, oldStatus, newStatus) {
  audit.unshift({
    id: crypto.randomUUID(),
    applicationId,
    actor,
    action,
    oldStatus,
    newStatus,
    timestamp: new Date().toISOString(),
  });
}

app.get("/api/applicant", (_req, res) => res.json(applicants[0]));

app.get("/api/applications", (req, res) => {
  const role = req.get("x-role") || "applicant";
  let result = applications.map((item) => ({
    ...item,
    applicant: applicants.find((person) => person.id === item.applicantId),
  }));

  if (role === "podatelna") {
    result = result.filter((item) =>
      ["Prijata_podatelnou", "Ceka_na_doplneni", "V_posouzeni"].includes(item.status)
    );
  } else if (role === "referent") {
    result = result.filter((item) =>
      ["V_posouzeni", "Schvalena", "Zamitnuta_podminky"].includes(item.status)
    );
  } else {
    result = result.filter((item) => item.applicantId === "app-1");
  }

  res.json(result);
});

app.get("/api/applications/:id", (req, res) => {
  const item = applications.find((application) => application.id === req.params.id);
  if (!item) return res.status(404).json({ error: "Žádost nebyla nalezena" });
  res.json({ ...item, applicant: applicants.find((person) => person.id === item.applicantId), audit });
});

app.post("/api/applications", (req, res) => {
  const id = `applic-${crypto.randomUUID()}`;
  const sequence = applications.length + 1843;
  const application = {
    id,
    caseNumber: `DÚP-2026/${sequence}`,
    applicantId: "app-1",
    status: "Ceka_na_platbu",
    submittedAt: new Date().toISOString(),
    rounds: 0,
    deadline: null,
    paymentStatus: "Cekajici",
    rtStatus: "Nedotazano",
    rtClean: null,
    form: req.body,
    attachments: req.body.attachments || [],
    missingAttachments: [],
  };
  applications.unshift(application);
  addAudit(id, "applicant", "Odeslána žádost", "Rozpracovana", "Ceka_na_platbu");
  res.status(201).json(application);
});

app.post("/api/applications/:id/pay", (req, res) => {
  const item = applications.find((application) => application.id === req.params.id);
  if (!item) return res.status(404).json({ error: "Žádost nebyla nalezena" });
  const oldStatus = item.status;
  item.paymentStatus = "Uhrazena";
  item.status = "Prijata_podatelnou";
  addAudit(item.id, "payment-gateway", "Potvrzena platba", oldStatus, item.status);
  res.json(item);
});

app.post("/api/applications/:id/complete", (req, res) => {
  if (req.get("x-role") !== "podatelna") return res.status(403).json({ error: "Přístup zamítnut" });
  const item = applications.find((application) => application.id === req.params.id);
  if (!item) return res.status(404).json({ error: "Žádost nebyla nalezena" });
  const oldStatus = item.status;
  item.status = "V_posouzeni";
  item.rtStatus = "Odeslan";
  item.conditions = { age: null, license: null, ban: null };
  addAudit(item.id, req.get("x-user") || "podatelna", "Potvrzená kompletnost a vyžádán RT", oldStatus, item.status);
  res.json(item);
});

app.post("/api/applications/:id/request-supplement", (req, res) => {
  if (req.get("x-role") !== "podatelna") return res.status(403).json({ error: "Přístup zamítnut" });
  const item = applications.find((application) => application.id === req.params.id);
  if (!item) return res.status(404).json({ error: "Žádost nebyla nalezena" });
  if (item.rounds >= 2) {
    const oldStatus = item.status;
    item.status = "Zamitnuta_nedoplneni";
    addAudit(item.id, req.get("x-user") || "podatelna", "Zastavení po vyčerpání pokusů", oldStatus, item.status);
    return res.json(item);
  }
  const oldStatus = item.status;
  item.rounds += 1;
  item.status = "Ceka_na_doplneni";
  item.deadline = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  item.supplementDescription = req.body?.description || "";
  addAudit(item.id, req.get("x-user") || "podatelna", `Výzva k doplnění ${item.rounds}/2`, oldStatus, item.status);
  res.json(item);
});

app.post("/api/applications/:id/supplement", (req, res) => {
  const item = applications.find((application) => application.id === req.params.id);
  if (!item) return res.status(404).json({ error: "Žádost nebyla nalezena" });
  if (item.status !== "Ceka_na_doplneni") return res.status(409).json({ error: "Doplnění není aktivní" });
  if (new Date(item.deadline).getTime() < Date.now()) {
    item.status = "Zamitnuta_nedoplneni";
    return res.json(item);
  }
  const oldStatus = item.status;
  item.status = "Prijata_podatelnou";
  item.deadline = null;
  addAudit(item.id, "applicant", "Odesláno doplnění", oldStatus, item.status);
  res.json(item);
});

app.post("/api/applications/:id/conditions", (req, res) => {
  if (req.get("x-role") !== "referent") return res.status(403).json({ error: "Přístup zamítnut" });
  const item = applications.find((application) => application.id === req.params.id);
  if (!item) return res.status(404).json({ error: "Žádost nebyla nalezena" });
  item.conditions = req.body;
  res.json(item);
});

app.post("/api/applications/:id/rt", (req, res) => {
  const item = applications.find((application) => application.id === req.params.id);
  if (!item) return res.status(404).json({ error: "Žádost nebyla nalezena" });
  if (item.status !== "V_posouzeni") {
    return res.status(409).json({ error: "Výpis lze doručit pouze žádosti v posouzení" });
  }
  item.rtStatus = "Dorucen";
  item.rtClean = true;
  addAudit(item.id, "rejstrik-trestu", "Doručen kladný výpis z RT", item.status, item.status);
  res.json(item);
});

app.post("/api/applications/:id/reject-incomplete", (req, res) => {
  if (req.get("x-role") !== "podatelna") return res.status(403).json({ error: "Přístup zamítnut" });
  const item = applications.find((application) => application.id === req.params.id);
  if (!item) return res.status(404).json({ error: "Žádost nebyla nalezena" });
  if (item.rounds !== 2 || item.status !== "Prijata_podatelnou") {
    return res.status(409).json({ error: "Zamítnutí po doplnění je dostupné až po druhém doplnění" });
  }
  const oldStatus = item.status;
  item.status = "Zamitnuta_nedoplneni";
  item.duvod_zamitnuti = req.body?.reason || "Žádost zůstala po 2 pokusech o doplnění nekompletní";
  item.datum_rozhodnuti = new Date().toISOString();
  item.deadline = null;
  addAudit(item.id, req.get("x-user") || "podatelna", "Zamítnuta po vyčerpání 2 pokusů", oldStatus, item.status);
  res.json(item);
});

app.post("/api/applications/:id/decision", (req, res) => {
  if (req.get("x-role") !== "referent") return res.status(403).json({ error: "Přístup zamítnut" });
  const item = applications.find((application) => application.id === req.params.id);
  if (!item) return res.status(404).json({ error: "Žádost nebyla nalezena" });
  const oldStatus = item.status;
  if (req.body.decision === "approve") {
    if (item.rtStatus !== "Dorucen" || item.rtClean !== true) {
      return res.status(409).json({ error: "Schválení je blokované — výpis z RT není kladný" });
    }
    item.status = "Schvalena";
    item.permissionNumber = `ŽT-${String(applications.filter((x) => x.status === "Schvalena").length + 2841).padStart(6, "0")}`;
  } else {
    item.status = "Zamitnuta_podminky";
    item.rejectionReason = req.body.reason || "Nesplnění zákonných podmínek";
  }
  item.decidedAt = new Date().toISOString();
  addAudit(item.id, req.get("x-user") || "referent", req.body.decision === "approve" ? "Schválena žádost" : "Zamítnuta žádost", oldStatus, item.status);
  res.json(item);
});

app.get("/api/audit", (_req, res) => res.json(audit));

app.listen(port, () => {
  console.log(`Aplikace běží na http://localhost:${port}`);
});
