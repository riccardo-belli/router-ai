const $ = (id) => document.getElementById(id);
let STATO = null;

const ESEMPI = [
  "Rispondi al cliente Rossi Srl che chiede quando arriva l'ordine 4521: è partito ieri con BRT.",
  "Da queste 40 fatture PDF prendi numero, data, fornitore e totale e mettili in una tabella.",
  "Confronta il contratto di fornitura nuovo con quello del 2024 e dimmi cosa cambia su penali e recesso.",
  "Scrivi uno script che ogni mattina scarica gli ordini dal gestionale e aggiorna il CRM.",
  "Prepara la lettera di richiamo per Mario Bianchi, CF BNCMRA80A01H501U, assente per malattia dal 3 al 9 novembre.",
];

const dollari = (x) => x == null ? "n.d." : x < 0.01 ? `$${x.toFixed(5)}` : `$${x.toFixed(4)}`;
const nomeCorto = (id) => (STATO?.prezzi?.[id]?.nome || id).replace(/^[^:]+:\s*/, "");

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
  $("classificatore").textContent = STATO.classificatore === "laya"
    ? "Classificatore: Laya, in locale"
    : "Classificatore: modello open via OpenRouter";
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
  $("risposta-" + dove).innerHTML = md(e.risposta);
}

function mostraEsito(e) {
  lato("scelto", e);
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
  $("verdetto").innerHTML = volte
    ? `Stessa richiesta: <b>${dollari(ULTIMA.costo)}</b> contro ${dollari(e.costo)}. ${nomeCorto(STATO.confronto)} costa <b>${volte >= 10 ? Math.round(volte) : volte.toFixed(1)} volte</b> di più.`
    : "";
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
  } finally {
    $("confronta").disabled = false;
  }
};

$("testo").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) $("vai").click();
});

avvio().catch((e) => { $("piede").textContent = e.message; });
