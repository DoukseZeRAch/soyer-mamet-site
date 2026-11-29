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

  async function requestReceipt(endpoint, payload) {
    var controller = new AbortController();
    var timeout = setTimeout(function () { controller.abort(); }, 20000);
    try {
      var response = await fetch(endpoint, {
        method: "POST",
        // Simple CORS request: Apps Script does not handle OPTIONS preflights.
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        redirect: "follow",
        credentials: "omit",
        signal: controller.signal,
        body: JSON.stringify(payload)
      });
      if (!response.ok) {
        var httpError = new Error("Le service de réception est indisponible. Réessayez dans un instant.");
        httpError.retryable = response.status === 404 || response.status === 408 || response.status === 429 || response.status >= 500;
        httpError.confirmationPending = true;
        throw httpError;
      }
      var result = await response.json();
      if (result && result.ok === false) {
        throw new Error(result.error || "Le service n'a pas accepté vos réponses. Vérifiez-les avant de réessayer.");
      }
      // A receipt must match this submission, even after a Google redirect or retry.
      if (!result || result.ok !== true || result.id !== payload.id) {
        var receiptError = new Error("Confirmation de réception indisponible.");
        receiptError.retryable = true;
        receiptError.confirmationPending = true;
        throw receiptError;
      }
      return result;
    } catch (error) {
      if (error.name === "AbortError" || error.name === "TimeoutError" || error.name === "TypeError" || error.name === "SyntaxError") {
        error.retryable = true;
        error.confirmationPending = true;
      }
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }

  async function send(kind, fields, groups, summary) {
    if (inFlight) return;
    reset();
    var button = document.getElementById("btnSend");
    var errorMessage = document.getElementById("sendErrMsg");
    var successMessage = document.getElementById("sentMsg");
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
      var payload = { version: 1, id: id, questionnaire: kind, answers: answers, resume: summary };
      for (var attempt = 0; attempt < 3; attempt++) {
        try {
          await requestReceipt(endpoint, payload);
          break;
        } catch (error) {
          if (!error.retryable || attempt === 2) throw error;
          // Reuse the exact payload and ID: the server returns the existing receipt
          // without writing another row or sending another notification email.
          button.textContent = "Vérification de la réception… (" + (attempt + 2) + "/3)";
          await new Promise(function (resolve) { setTimeout(resolve, 1000); });
        }
      }
      successMessage.textContent = "✓ Réponses reçues — merci !";
      successMessage.style.display = "block";
      button.textContent = "Envoyé ✓";
    } catch (error) {
      errorMessage.textContent = error.confirmationPending
        ? "La confirmation de Google n'est pas revenue. Vos réponses peuvent déjà être enregistrées et le mail envoyé. Votre brouillon est conservé. Cliquez sur « Vérifier la réception » pour réessayer sans créer de doublon."
        : error.message;
      errorMessage.style.display = "block";
      button.disabled = false;
      button.textContent = error.confirmationPending ? "Vérifier la réception" : "Réessayer l'envoi";
    } finally {
      inFlight = false;
    }
  }

  window.QuestionnaireSubmission = { send: send, reset: reset };
})();
