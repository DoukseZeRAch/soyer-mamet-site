/**
 * À copier dans un projet Google Apps Script autonome.
 * Propriétés du script : NOTIFICATION_EMAIL (facultatif), SPREADSHEET_ID (créé par initialiser).
 * Exécuter initialiser(), puis déployer comme application Web : exécuter en tant que moi,
 * accès « Tout le monde ». Seul l'endpoint est public, jamais le classeur.
 */
var SCHEMAS = {
  equipe: {
    name: "Équipe",
    fields: {
      q_nom: "Nom", q_departement: "Département", q_fonction: "Fonction", q_anciennete: "Ancienneté",
      q_clients: "Types de clients", q_volume: "Volume mensuel", q_produits: "Produits et risques",
      q_outils: "Outils", q_etapes: "Étapes du dossier", q_repetitif: "Tâches répétitives", q_erreurs: "Erreurs fréquentes",
      q_flux_document: "Traitement des documents", q_flux_relais: "Passage de relais", q_flux_suivi: "Suivi des dossiers",
      q_flux_absence: "Gestion des absences", q_brio_fonctions: "Fonctions BRIO", q_brio_facilite: "Facilité BRIO",
      q_brio_facilite_pourquoi: "Explication facilité BRIO", q_brio_moment: "Moment d'encodage BRIO",
      q_brio_parallele: "Outils en parallèle de BRIO", q_brio_resaisie: "Ressaisie dans BRIO",
      q_difficultes_client: "Difficultés clients", q_documents: "Documents et canaux", q_sinistres: "Gestion des sinistres"
    }
  },
  sylvie: {
    name: "Sylvie",
    fields: {
      q_nom: "Prénom", q_role_quotidien: "Rôle au quotidien", q_departements: "Départements en contact",
      q_outils: "Outils", q_outils_autre: "Autres outils", q_stockage_contrats: "Stockage des contrats",
      q_autres_sources: "Autres sources", q_droits_acces: "Droits d'accès", q_maj_arrivee: "Arrivée des mises à jour",
      q_maj_responsable: "Responsable des mises à jour", q_maj_frequence: "Fréquence des mises à jour",
      q_maj_versioning: "Suivi des versions", q_maj_erreur: "Documents périmés", q_frictions: "Frictions",
      q_redemandes: "Informations redemandées", q_une_chose: "Amélioration prioritaire",
      q_priorites_3mois: "Priorités à trois mois", q_autre_chose: "Autres remarques"
    }
  }
};

function initialiser() {
  var properties = PropertiesService.getScriptProperties();
  var id = properties.getProperty("SPREADSHEET_ID");
  var spreadsheet = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.create("Soyer & Mamet — Réponses aux questionnaires");
  if (!id) properties.setProperty("SPREADSHEET_ID", spreadsheet.getId());
  spreadsheet.setSpreadsheetTimeZone("Europe/Brussels");
  Object.keys(SCHEMAS).forEach(function (kind, index) {
    var schema = SCHEMAS[kind];
    var sheet = spreadsheet.getSheetByName(schema.name);
    // Reuse the empty default tab of a newly created workbook.
    if (!sheet && !id && index === 0) sheet = spreadsheet.getSheets()[0].setName(schema.name);
    if (!sheet) sheet = spreadsheet.insertSheet(schema.name);
    if (sheet.getLastRow() > 0) return;
    var headers = ["Reçu le", "Identifiant de réception", "Résumé", "Notification mail"].concat(Object.keys(schema.fields).map(function (key) { return schema.fields[key]; }));
    if (sheet.getMaxColumns() < headers.length) sheet.insertColumnsAfter(sheet.getMaxColumns(), headers.length - sheet.getMaxColumns());
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setBackground("#0f2742").setFontColor("#ffffff").setFontWeight("bold").setWrap(true);
    sheet.setRowHeight(1, 48);
    sheet.setFrozenRows(1);
    sheet.setColumnWidth(1, 160);
    sheet.setColumnWidth(2, 285);
    sheet.setColumnWidth(3, 480);
    sheet.setColumnWidth(4, 200);
    sheet.setColumnWidths(5, headers.length - 4, 220);
    sheet.getRange(2, 1, sheet.getMaxRows() - 1, 1).setNumberFormat("dd/MM/yyyy HH:mm:ss");
    sheet.getRange(1, 1, sheet.getMaxRows(), headers.length).createFilter();
  });
  if (properties.getProperty("NOTIFICATION_EMAIL")) MailApp.getRemainingDailyQuota();
  console.log("Tableau privé des réponses : " + spreadsheet.getUrl());
  return spreadsheet.getUrl();
}

function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}

function textCell_(value) {
  var text = Array.isArray(value) ? value.join(", ") : String(value || "");
  // User answers must remain text, including values that look like formulas.
  return /^[\s]*[=+@-]/.test(text) ? "'" + text : text;
}

function validate_(data) {
  if (!data || data.version !== 1 || !Object.prototype.hasOwnProperty.call(SCHEMAS, data.questionnaire)) throw new Error("Questionnaire invalide.");
  if (typeof data.id !== "string" || !/^[0-9a-f-]{36}$/i.test(data.id)) throw new Error("Identifiant invalide.");
  if (!data.answers || typeof data.answers !== "object" || Array.isArray(data.answers)) throw new Error("Réponses invalides.");
  if (typeof data.resume !== "string" || !data.resume.trim() || data.resume.length > 45000) throw new Error("Résumé vide ou trop long.");
  Object.keys(data.answers).forEach(function (key) {
    if (!Object.prototype.hasOwnProperty.call(SCHEMAS[data.questionnaire].fields, key)) throw new Error("Champ inconnu.");
    var value = data.answers[key];
    if (Array.isArray(value)) {
      if (value.length > 30 || value.some(function (item) { return typeof item !== "string" || item.length > 500; })) throw new Error("Choix invalides.");
    } else if (typeof value !== "string" || value.length > 10000) throw new Error("Réponse trop longue ou invalide.");
  });
  if (typeof data.answers.q_nom !== "string" || !data.answers.q_nom.trim() || data.answers.q_nom.length > 200) throw new Error("Nom requis (200 caractères maximum).");
  if (data.questionnaire === "equipe" && (typeof data.answers.q_departement !== "string" || !data.answers.q_departement.trim())) throw new Error("Département requis.");
}

function doPost(event) {
  var lock;
  var locked = false;
  try {
    var raw = event && event.postData && event.postData.contents;
    if (!raw || raw.length > 150000) throw new Error("Envoi vide ou trop volumineux.");
    var data;
    try { data = JSON.parse(raw); } catch (error) { throw new Error("Format d'envoi invalide."); }
    validate_(data);
    var properties = PropertiesService.getScriptProperties();
    var spreadsheetId = properties.getProperty("SPREADSHEET_ID");
    if (!spreadsheetId) throw new Error("Le service de réception n'est pas encore configuré.");
    lock = LockService.getScriptLock();
    locked = lock.tryLock(20000);
    if (!locked) throw new Error("Le service est occupé. Réessayez dans un instant.");
    var schema = SCHEMAS[data.questionnaire];
    var sheet = SpreadsheetApp.openById(spreadsheetId).getSheetByName(schema.name);
    if (!sheet || sheet.getLastRow() < 1) throw new Error("Exécutez initialiser avant de recevoir des réponses.");
    var lastRow = sheet.getLastRow();
    if (lastRow > 1) {
      var existing = sheet.getRange(2, 2, lastRow - 1, 1).createTextFinder(data.id).matchEntireCell(true).findNext();
      if (existing) return json_({ ok: true, id: data.id, duplicate: true });
    }
    var recipient = (properties.getProperty("NOTIFICATION_EMAIL") || "").trim();
    var values = [new Date(), data.id, textCell_(data.resume), recipient ? "En attente" : "Désactivée"];
    Object.keys(schema.fields).forEach(function (key) { values.push(textCell_(data.answers[key])); });
    sheet.appendRow(values);
    SpreadsheetApp.flush();
    var row = sheet.getLastRow();
    // Save before sending mail. A mail outage must not lose a response or cause a duplicate row.
    if (recipient) {
      var status;
      try {
        MailApp.sendEmail({
          to: recipient,
          subject: ("Questionnaire " + schema.name + " — " + data.answers.q_nom).replace(/[\r\n]/g, " ").slice(0, 180),
          body: data.resume + "\n\nRéception : " + data.id + "\nTableau privé : https://docs.google.com/spreadsheets/d/" + spreadsheetId,
          name: "Questionnaires Soyer & Mamet"
        });
        status = "Envoyée";
      } catch (error) {
        status = "Échec — consulter le tableau";
        console.error("Notification mail en échec pour " + data.id);
      }
      // The durable receipt remains valid even if updating the notification status fails.
      try { sheet.getRange(row, 4).setValue(status); SpreadsheetApp.flush(); } catch (error) { console.error("Statut mail non mis à jour pour " + data.id); }
    }
    return json_({ ok: true, id: data.id });
  } catch (error) {
    // No answers, email addresses or spreadsheet URLs in public error responses.
    console.error("Envoi refusé ou service indisponible.");
    return json_({ ok: false, error: "Envoi non confirmé. Vérifiez votre nom et vos réponses, puis réessayez. Si le problème persiste, contactez l'équipe projet." });
  } finally {
    if (locked) lock.releaseLock();
  }
}

function doGet() {
  // Health endpoint only: never expose stored responses publicly.
  return json_({ service: "Questionnaires Soyer & Mamet", configured: Boolean(PropertiesService.getScriptProperties().getProperty("SPREADSHEET_ID")) });
}
