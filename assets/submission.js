(function () {
  "use strict";
  var inFlight = false;
  var receipts = {};

  function collect(fields, groups, kind) {
    var answers = {};
    fields.forEach(function (id) {
      var element = document.getElementById(id);
      answers[id] = element ? element.value.trim() : "";
    });
    groups.forEach(function (name) {
      var selector = kind === "equipe"
        ? '[data-group="' + name + '"] input:checked'
        : '[name="' + name + '"]:checked';
      answers[name] = Array.from(document.querySelectorAll(selector)).map(function (el) { return el.value; });
    });
    if (kind === "equipe" && answers.q_departement !== "Sinistres") delete answers.q_sinistres;
    return answers;
  }

  function receiptFor(kind, answers) {
    var key = "sm_submission_" + kind;
    var fingerprint = JSON.stringify(answers);
    var receipt = receipts[kind];
    if (!receipt) {
      try { receipt = JSON.parse(sessionStorage.getItem(key)); } catch (error) { /* Storage may be unavailable. */ }
    }
    if (!receipt || receipt.fingerprint !== fingerprint) {
      receipt = { fingerprint: fingerprint, id: crypto.randomUUID() };
    }
    receipts[kind] = receipt;
    try { sessionStorage.setItem(key, JSON.stringify(receipt)); } catch (error) { /* Keep in memory. */ }
    return receipt.id;
  }

  function reset() {
    if (inFlight) return;
    ["sentMsg", "sendErrMsg"].forEach(function (id) { document.getElementById(id).style.display = "none"; });
    var button = document.getElementById("btnSend");
    button.disabled = false;
    button.textContent = "Envoyer mes réponses";
  }

  async function send(kind, fields, groups, summary) {
    if (inFlight) return;
    reset();
    var button = document.getElementById("btnSend");
    var errorMessage = document.getElementById("sendErrMsg");
    var successMessage = document.getElementById("sentMsg");
    var controller = new AbortController();
    var timeout;
    inFlight = true;
    button.disabled = true;
    button.textContent = "Envoi en cours…";
    try {
      var endpoint = (window.QUESTIONNAIRE_CONFIG || {}).endpoint || "";
      if (!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(endpoint)) {
        throw new Error("La réception des réponses n'est pas encore activée. Votre brouillon est conservé ; vous pouvez copier votre résumé.");
      }
      var answers = collect(fields, groups, kind);
      if (!answers.q_nom || (kind === "equipe" && !answers.q_departement)) {
        throw new Error("Merci de renseigner votre nom" + (kind === "equipe" ? " et votre département." : "."));
      }
      var id = receiptFor(kind, answers);
      timeout = setTimeout(function () { controller.abort(); }, 45000);
      var response = await fetch(endpoint, {
        method: "POST",
        // Simple CORS request: Apps Script does not handle OPTIONS preflights.
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        redirect: "follow",
        credentials: "omit",
        signal: controller.signal,
        body: JSON.stringify({ version: 1, id: id, questionnaire: kind, answers: answers, resume: summary })
      });
      if (!response.ok) throw new Error("Le service de réception est indisponible. Réessayez dans un instant.");
      var result = await response.json();
      // Never treat an opaque response or a Google sign-in page as a receipt.
      if (result.ok !== true || result.id !== id) {
        throw new Error(result.error || "La réception n'a pas été confirmée. Vous pouvez réessayer.");
      }
      successMessage.textContent = "✓ Réponses reçues — merci !";
      successMessage.style.display = "block";
      button.textContent = "Envoyé ✓";
    } catch (error) {
      errorMessage.textContent = error.name === "AbortError" || error instanceof TypeError || error instanceof SyntaxError
        ? "La réception n'a pas pu être confirmée. Votre brouillon est conservé. Réessayez : un même envoi ne sera pas enregistré deux fois."
        : error.message;
      errorMessage.style.display = "block";
      button.disabled = false;
      button.textContent = "Réessayer l'envoi";
    } finally {
      clearTimeout(timeout);
      inFlight = false;
    }
  }

  window.QuestionnaireSubmission = { send: send, reset: reset };
})();
