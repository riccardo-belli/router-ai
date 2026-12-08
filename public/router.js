const $ = (id) => document.getElementById(id);
let STATO = null;

const ESEMPI = [
  "Rispondi al cliente Rossi Srl che chiede quando arriva l'ordine 4521: è partito ieri con BRT.",
  "Da questo testo prendi numero, data, fornitore e totale e mettili in una tabella: «Fattura n. 318 del 02/12/2026, Bianchi Logistica Srl, imponibile 1.240 €, IVA 22%, totale 1.512,80 €».",
  "Traduci in inglese per un cliente tedesco: «La spedizione partirà lunedì. Il collaudo dell'impianto è previsto entro fine mese».",
  "Clausola vecchia: «Penale dell'1% per ogni settimana di ritardo, massimo 5%». Clausola nuova: «Penale del 2% per ogni settimana di ritardo, massimo 10%, recesso dopo 4 settimane». Cosa cambia per noi fornitori?",
  "Scrivi uno script Python che ogni mattina scarica gli ordini da un file CSV e li carica in un foglio Google.",
  "Prepara la lettera di richiamo per Mario Bianchi, CF BNCMRA80A01H501U, assente ingiustificato dal 3 al 9 novembre.",
];

const dollari = (x) => x == null ? "n.d." : x < 0.01 ? `$${x.toFixed(5)}` : `$${x.toFixed(4)}`;
const nomeCorto = (id) => (STATO?.prezzi?.[id]?.nome || id).replace(/^[^:]+:\s*/, "").replace(/\s\d{4}$/, "");

async function json(url, corpo) {
  const r = await fetch(url, corpo ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) } : {});
  const d = await r.json();
  if (!r.ok) throw new Error(d.errore || r.statusText);
  return d;
}

function listino(id) {
  const p = STATO.prezzi[id];
  if (!p) return "";
  return `$${p.ingresso.toFixed(2)} in · $${p.uscita.toFixed(2)} out per milione di token`;
}

async function avvio() {
  STATO = await json("/api/stato");
  $("classificatore").textContent = {
    laya: "Classificatore: Laya, in locale",
    simplejev: "Classificatore: Simple Jev, open source",
    llm: "Classificatore: Qwen4 35B via OpenRouter",
  }[STATO.classificatore] || "";
  $("piede").textContent = `Prezzi letti da OpenRouter il ${STATO.prezzi_letti}. La tabella dei modelli sta in config.json.`;
  for (const e of ESEMPI) {
    const b = document.createElement("button");
    b.className = "esempio";
    b.textContent = e.length > 58 ? e.slice(0, 56) + "…" : e;
    b.title = e;
    b.onclick = () => { $("testo").value = e; $("testo").focus(); };
    $("esempi").append(b);
  }
}

function mostraDecisione(d) {
  const ol = $("compiti");
  ol.innerHTML = "";
  const voci = Object.entries(STATO.compiti).sort((a, b) => d.probabilita[b[0]] - d.probabilita[a[0]]);
  for (const [k, c] of voci) {
    const p = d.probabilita[k] || 0;
    const li = document.createElement("li");
    if (k === d.compito) li.className = "vinto";
    li.innerHTML = `<span class="nome">${c.etichetta}</span>
      <span class="barra"><span style="--s:${p.toFixed(3)}"></span></span>
      <span class="pct">${Math.round(p * 100)}%</span>
      <span class="dove">${nomeCorto(c.modello)}</span>`;
    ol.append(li);
  }
  const dp = Math.round(d.dati_personali * 100);
  $("dp").className = "dp" + (d.dati_personali >= STATO.dati_personali.soglia ? " acceso" : "");
  $("dp").textContent = `Dati personali: ${dp}%`;
  $("modello").textContent = nomeCorto(d.modello);
  $("motivo").textContent = d.motivo.charAt(0).toUpperCase() + d.motivo.slice(1) + ` · deciso in ${d.ms} ms`;
  $("listino").textContent = listino(d.modello);
  $("decisione").hidden = false;
  requestAnimationFrame(() => $("decisione").classList.add("visibile"));
}

// Markdown minimo per le risposte: grassetto, titoli, separatori. Il testo viene prima ripulito dall'HTML.
function md(testo) {
  const esc = testo.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return esc
    .split("\n")
    .map((r) => /^\s*-{3,}\s*$/.test(r) ? "<hr>" : r.replace(/^#{1,6}\s+(.*)$/, "<strong>$1</strong>"))
    .join("\n")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
}

let ULTIMA = null;

function lato(dove, e) {
  $("chi-" + dove).textContent = nomeCorto(e.modello);
  $("quanto-" + dove).textContent = `${dollari(e.costo)} · ${e.token_uscita} token · ${e.secondi} s`;
  $("risposta-" + dove).innerHTML = md(e.risposta || "(Il modello non ha restituito testo.)");
}

function mostraEsito(e) {
  lato("scelto", e);
  $("lato-scelto").hidden = false;
  $("lato-confronto").hidden = true;
  $("affiancate").classList.remove("due");
  $("verdetto").innerHTML = "";
  const frontiera = e.modello === STATO.confronto;
  $("confronta").hidden = frontiera;
  $("confronta").textContent = `Confronta con ${nomeCorto(STATO.confronto)}`;
  if (frontiera) $("verdetto").textContent = "Qui serve il modello di frontiera.";
  $("esito").hidden = false;
}

function mostraConfronto(e) {
  lato("confronto", e);
  $("lato-confronto").hidden = false;
  $("affiancate").classList.add("due");
  const volte = ULTIMA.costo && e.costo ? e.costo / ULTIMA.costo : null;
  const x = (v) => v >= 10 ? Math.round(v) : v.toFixed(1).replace(".", ",");
  $("verdetto").innerHTML = !volte ? ""
    : volte >= 1.05
      ? `Stessa richiesta: <b>${dollari(ULTIMA.costo)}</b> contro ${dollari(e.costo)}. ${nomeCorto(STATO.confronto)} costa <b>${x(volte)} volte</b> di più.`
      : `Stessa richiesta: ${dollari(ULTIMA.costo)} contro ${dollari(e.costo)}. Qui ${nomeCorto(ULTIMA.modello)} costa ${volte >= 0.95 ? "come" : x(1 / volte) + " volte più di"} ${nomeCorto(STATO.confronto)}.`;
  $("confronta").hidden = true;
}

$("vai").onclick = async () => {
  const testo = $("testo").value.trim();
  if (!testo) return $("testo").focus();
  $("vai").disabled = true;
  $("esito").hidden = true;
  $("decisione").classList.remove("visibile");
  try {
    $("vai").textContent = "Smisto…";
    const d = await json("/api/instrada", { testo });
    mostraDecisione(d);
    $("vai").textContent = "Rispondo…";
    ULTIMA = await json("/api/esegui", { testo, modello: d.modello, ragionamento: d.ragionamento });
    ULTIMA.testo = testo;
    mostraEsito(ULTIMA);
  } catch (err) {
    $("lato-scelto").hidden = true;
    $("lato-confronto").hidden = true;
    $("confronta").hidden = true;
    $("verdetto").textContent = err.message;
    $("esito").hidden = false;
  } finally {
    $("vai").disabled = false;
    $("vai").textContent = "Smista";
  }
};

$("confronta").onclick = async () => {
  $("confronta").disabled = true;
  $("confronta").textContent = "Chiedo a " + nomeCorto(STATO.confronto) + "…";
  try {
    const e = await json("/api/esegui", { testo: ULTIMA.testo, modello: STATO.confronto });
    mostraConfronto(e);
  } catch (err) {
    $("verdetto").textContent = err.message;
    $("confronta").textContent = `Confronta con ${nomeCorto(STATO.confronto)}`;
  } finally {
    $("confronta").disabled = false;
  }
};

$("testo").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) $("vai").click();
});

avvio().catch((e) => { $("piede").textContent = e.message; });
