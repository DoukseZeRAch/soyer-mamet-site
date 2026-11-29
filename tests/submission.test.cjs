const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const backendSource = fs.readFileSync(path.join(root, "google-apps-script/Code.gs"), "utf8");
const clientSource = fs.readFileSync(path.join(root, "assets/submission.js"), "utf8");

function backend(options = {}) {
  const rows = { "Équipe": [["headers"]], Sylvie: [["headers"]] };
  const mails = [];
  let releases = 0;
  const context = vm.createContext({
    console: { log() {}, error() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: key => ({ SPREADSHEET_ID: "test-sheet", NOTIFICATION_EMAIL: options.noMail ? "" : "test@example.invalid" })[key] }) },
    ContentService: { MimeType: { JSON: "json" }, createTextOutput: text => ({ text, setMimeType() { return this; } }) },
    LockService: { getScriptLock: () => ({ tryLock: () => !options.busy, releaseLock() { releases++; } }) },
    SpreadsheetApp: {
      flush() {},
      openById: () => ({ getSheetByName: name => ({
        getLastRow: () => rows[name].length,
        appendRow: row => { if (options.sheetFails) throw Error("write failed"); rows[name].push(row); },
        getRange: (row, column) => ({
          setValue(value) { rows[name][row - 1][column - 1] = value; },
          createTextFinder: id => ({ matchEntireCell() { return this; }, findNext: () => rows[name].slice(1).some(item => item[1] === id) ? {} : null })
        })
      }) })
    },
    MailApp: { sendEmail(mail) { if (options.mailFails) throw Error("quota"); mails.push(mail); } }
  });
  vm.runInContext(backendSource, context);
  return { context, rows, mails, releases: () => releases, post: data => JSON.parse(context.doPost({ postData: { contents: typeof data === "string" ? data : JSON.stringify(data) } }).text) };
}

function payload(kind = "equipe") {
  return { version: 1, id: "8b6682c6-11c7-4bfb-8e9a-f1ae8cd5dc97", questionnaire: kind, answers: kind === "equipe" ? { q_nom: "Test", q_departement: "Direction", q_clients: ["PME", "Particuliers"] } : { q_nom: "Sylvie", q_outils: ["BRIO"] }, resume: "Réponses de test" };
}

test("chaque questionnaire enregistre les réponses structurées et envoie le résumé au destinataire configuré", () => {
  const app = backend();
  for (const kind of ["equipe", "sylvie"]) assert.equal(app.post(payload(kind)).ok, true);
  assert.equal(app.rows["Équipe"].length, 2);
  assert.equal(app.rows.Sylvie.length, 2);
  assert.ok(app.rows["Équipe"][1].includes("PME, Particuliers"));
  assert.equal(app.rows.Sylvie[1][3], "Envoyée");
  assert.equal(app.mails.length, 2);
  assert.equal(app.mails[0].to, "test@example.invalid");
  assert.match(app.mails[0].body, /Réponses de test/);
  assert.equal(app.releases(), 2);
});

test("une nouvelle tentative du même envoi ne duplique ni la ligne ni le mail", () => {
  const app = backend();
  app.post(payload());
  assert.equal(app.post(payload()).duplicate, true);
  assert.equal(app.rows["Équipe"].length, 2);
  assert.equal(app.mails.length, 1);
});

test("l'échec du mail conserve la réponse et marque le statut", () => {
  const app = backend({ mailFails: true });
  assert.equal(app.post(payload()).ok, true);
  assert.match(app.rows["Équipe"][1][3], /Échec/);
  assert.equal(app.post(payload()).duplicate, true);
});

test("sans destinataire, le mode Google Sheets seul fonctionne", () => {
  const app = backend({ noMail: true });
  assert.equal(app.post(payload()).ok, true);
  assert.equal(app.mails.length, 0);
  assert.equal(app.rows["Équipe"][1][3], "Désactivée");
});

test("une écriture impossible ou un verrou occupé ne produit pas de confirmation ni de mail", () => {
  for (const options of [{ sheetFails: true }, { busy: true }]) {
    const app = backend(options);
    assert.equal(app.post(payload()).ok, false);
    assert.equal(app.mails.length, 0);
    assert.equal(app.rows["Équipe"].length, 1);
  }
});

test("les données malformées, inconnues et trop longues sont refusées", () => {
  const app = backend();
  const invalid = ["not json", { ...payload(), questionnaire: "toString" }, { ...payload(), id: "invalid" }, { ...payload(), answers: { q_nom: "Test" } }, { ...payload(), resume: "x".repeat(45001) }, { ...payload(), answers: { ...payload().answers, q_unknown: "test" } }];
  for (const input of invalid) assert.equal(app.post(input).ok, false);
  assert.equal(app.rows["Équipe"].length, 1);
  assert.equal(app.mails.length, 0);
});

test("les réponses ressemblant à des formules restent du texte", () => {
  const app = backend();
  const data = payload();
  data.answers.q_nom = '=IMPORTXML("https://example.invalid", "//x")';
  data.resume = "  =1+1";
  assert.equal(app.post(data).ok, true);
  assert.equal(app.rows["Équipe"][1][2], "'  =1+1");
  assert.ok(app.rows["Équipe"][1].includes("'" + data.answers.q_nom));
});

function client(fetchImpl, endpoint = "https://script.google.com/macros/s/test-deployment/exec", options = {}) {
  const elements = {};
  for (const id of ["btnSend", "sentMsg", "sendErrMsg", "q_nom", "q_departement", "q_sinistres"]) elements[id] = { value: "", style: {}, disabled: false, textContent: "" };
  elements.q_nom.value = "Test";
  elements.q_departement.value = "Direction";
  elements.q_sinistres.value = "Ancienne réponse non applicable";
  let sequence = 0;
  const context = vm.createContext({
    window: { QUESTIONNAIRE_CONFIG: { endpoint } },
    document: { getElementById: id => elements[id], querySelectorAll: () => [] },
    sessionStorage: { getItem: () => null, setItem() {} },
    crypto: { randomUUID: () => "id-" + (++sequence) },
    AbortController,
    setTimeout: (callback, delay) => setTimeout(callback, delay === 1000 ? 0 : options.fastTimeout ? 5 : delay),
    clearTimeout, TypeError, SyntaxError,
    fetch: fetchImpl
  });
  vm.runInContext(clientSource, context);
  return { api: context.window.QuestionnaireSubmission, elements, send: () => context.window.QuestionnaireSubmission.send("equipe", ["q_nom", "q_departement", "q_sinistres"], [], "Résumé") };
}

test("le navigateur n'annonce pas de succès sans endpoint configuré", async () => {
  let called = false;
  const page = client(() => { called = true; }, "");
  await page.send();
  assert.equal(called, false);
  assert.match(page.elements.sendErrMsg.textContent, /pas encore activée/);
  assert.equal(page.elements.btnSend.disabled, false);
});

test("une confirmation perdue déclenche une vérification automatique avec le même envoi", async () => {
  const requests = [];
  const page = client(async (url, init) => {
    requests.push(JSON.parse(init.body));
    assert.equal(init.headers["Content-Type"], "text/plain;charset=utf-8");
    if (requests.length === 1) throw new TypeError("network");
    return { ok: true, json: async () => ({ ok: true, id: requests.at(-1).id, duplicate: true }) };
  });
  await page.send();
  assert.equal(requests.length, 2);
  assert.deepEqual(requests[0], requests[1]);
  assert.equal(requests[0].answers.q_sinistres, undefined);
  assert.equal(page.elements.sentMsg.style.display, "block");
  assert.equal(page.elements.sendErrMsg.style.display, "none");
  assert.equal(page.elements.btnSend.disabled, true);
  page.elements.q_nom.value = "Autre personne";
  await page.send();
  assert.notEqual(requests[1].id, requests[2].id);
});

test("un délai de confirmation dépassé est retenté avec un nouveau signal et le même identifiant", async () => {
  const requests = [];
  const signals = [];
  const page = client(async (url, init) => {
    requests.push(JSON.parse(init.body));
    signals.push(init.signal);
    if (requests.length === 1) {
      return new Promise((resolve, reject) => {
        init.signal.addEventListener("abort", () => reject(Object.assign(new Error("timeout"), { name: "AbortError" })));
      });
    }
    return { ok: true, json: async () => ({ ok: true, id: requests[1].id, duplicate: true }) };
  }, undefined, { fastTimeout: true });
  await page.send();
  assert.equal(requests.length, 2);
  assert.deepEqual(requests[0], requests[1]);
  assert.notEqual(signals[0], signals[1]);
  assert.equal(signals[0].aborted, true);
  assert.equal(signals[1].aborted, false);
  assert.equal(page.elements.sentMsg.style.display, "block");
});

test("après trois confirmations perdues, le message reste incertain et une vérification manuelle garde le même identifiant", async () => {
  const requests = [];
  const page = client(async (url, init) => {
    requests.push(JSON.parse(init.body));
    if (requests.length <= 3) throw new TypeError("network");
    return { ok: true, json: async () => ({ ok: true, id: requests[3].id, duplicate: true }) };
  });
  await page.send();
  assert.equal(requests.length, 3);
  assert.equal(page.elements.sentMsg.style.display, "none");
  assert.match(page.elements.sendErrMsg.textContent, /peuvent déjà être enregistrées/);
  assert.equal(page.elements.btnSend.textContent, "Vérifier la réception");
  assert.equal(page.elements.btnSend.disabled, false);
  await page.send();
  assert.equal(requests.length, 4);
  assert.ok(requests.every(request => request.id === requests[0].id));
  assert.equal(page.elements.sentMsg.style.display, "block");
  assert.equal(page.elements.sendErrMsg.style.display, "none");
});

test("les erreurs temporaires de Google sont retentées mais un refus explicite ne l'est pas", async () => {
  for (const status of [404, 408, 429, 503]) {
    let calls = 0;
    const page = client(async (url, init) => {
      calls++;
      return calls === 1 ? { ok: false, status } : { ok: true, json: async () => ({ ok: true, id: JSON.parse(init.body).id }) };
    });
    await page.send();
    assert.equal(calls, 2);
    assert.equal(page.elements.sentMsg.style.display, "block");
  }
  let calls = 0;
  const page = client(async () => { calls++; return { ok: true, json: async () => ({ ok: false, error: "Nom requis." }) }; });
  await page.send();
  assert.equal(calls, 1);
  assert.equal(page.elements.sendErrMsg.textContent, "Nom requis.");
  assert.equal(page.elements.sentMsg.style.display, "none");
});

test("les erreurs HTTP, serveur, JSON et les faux accusés restent des échecs", async () => {
  const responses = [
    { ok: false },
    { ok: true, json: async () => ({ ok: false }) },
    { ok: true, json: async () => ({ ok: true, id: "wrong" }) },
    { ok: true, json: async () => { throw new SyntaxError("Google sign-in HTML"); } }
  ];
  for (const response of responses) {
    const page = client(async () => response);
    await page.send();
    assert.equal(page.elements.sentMsg.style.display, "none");
    assert.equal(page.elements.sendErrMsg.style.display, "block");
    assert.equal(page.elements.btnSend.disabled, false);
  }
});

test("un double clic ne lance qu'une requête", async () => {
  let release;
  let calls = 0;
  const page = client(async () => { calls++; return await new Promise(resolve => { release = resolve; }); });
  const first = page.send();
  await page.send();
  assert.equal(calls, 1);
  release({ ok: true, json: async () => ({ ok: true, id: "id-1" }) });
  await first;
});

test("les deux pages chargent les scripts relatifs et tous leurs champs sont acceptés par le serveur", () => {
  const app = backend();
  for (const kind of ["equipe", "sylvie"]) {
    const html = fs.readFileSync(path.join(root, kind, "index.html"), "utf8");
    assert.doesNotMatch(html, /VOTRE_ID|FORMSPREE_ENDPOINT/);
    assert.match(html, /src="\.\.\/assets\/config\.js"/);
    assert.match(html, /src="\.\.\/assets\/submission\.js"/);
    const script = Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g))[0][1];
    new vm.Script(script);
    const fields = JSON.parse(script.match(/var fields = (\[[\s\S]*?\]);/)[1]);
    const groups = JSON.parse(script.match(/var groups = (\[[\s\S]*?\]);/)[1]);
    assert.deepEqual([...fields, ...groups].sort(), Object.keys(app.context.SCHEMAS[kind].fields).sort());
    assert.ok(script.includes("QuestionnaireSubmission.reset();"));
  }
});
