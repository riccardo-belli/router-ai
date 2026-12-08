const $ = (s, el = document) => el.querySelector(s);
let STATO = null;
let OCCUPATO = false;

const PROPOSTE = [
  ["scrivere", "Rispondi al cliente Rossi Srl che chiede quando arriva l'ordine 4521: è partito ieri con BRT."],
  ["estrarre", "Da questo testo prendi numero, data, fornitore e totale e mettili in una tabella: «Fattura n. 318 del 02/12/2026, Bianchi Logistica Srl, imponibile 1.240 €, IVA 22%, totale 1.512,80 €»."],
  ["tradurre", "Traduci in inglese per un cliente tedesco: «La spedizione partirà lunedì. Il collaudo dell'impianto è previsto entro fine mese»."],
  ["analizzare", "Clausola vecchia: «Penale dell'1% per ogni settimana di ritardo, massimo 5%». Clausola nuova: «Penale del 2% per ogni settimana di ritardo, massimo 10%, recesso dopo 4 settimane». Cosa cambia per noi fornitori?"],
  ["costruire", "Scrivi uno script Python che ogni mattina scarica gli ordini da un file CSV e li carica in un foglio Google."],
  ["dati personali", "Prepara la lettera di richiamo per Mario Bianchi, CF BNCMRA80A01H501U, assente ingiustificato dal 3 al 9 novembre."],
];

// ---------- formati ----------

const nome = (id) => (STATO?.prezzi?.[id]?.nome || id).replace(/^[^:]+:\s*/, "").replace(/\s\d{4}$/, "");
const dollari = (x) => {
  if (x == null) return "n.d.";
  const cifre = x < 0.001 ? 5 : x < 0.1 ? 4 : 2;
  return "$" + x.toLocaleString("it-IT", { minimumFractionDigits: cifre, maximumFractionDigits: cifre });
};
// Nello scontrino le due cifre hanno gli stessi decimali, decisi dalla più piccola.
const stessoFormato = (x, altro) => {
  if (x == null) return "n.d.";
  const m = Math.min(x, altro ?? x);
  const cifre = m < 0.001 ? 5 : m < 0.1 ? 4 : 2;
  return "$" + x.toLocaleString("it-IT", { minimumFractionDigits: cifre, maximumFractionDigits: cifre });
};
const volte = (v) => v >= 10 ? Math.round(v).toLocaleString("it-IT") : v.toLocaleString("it-IT", { maximumFractionDigits: 1 });
const secondi = (s) => s.toLocaleString("it-IT", { maximumFractionDigits: 1 }) + " s";

// ---------- markdown minimo: il testo viene prima ripulito dall'HTML ----------

function esc(t) { return t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
function inline(t) {
  return esc(t)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*\s][^*]*?)\*(?!\*)/g, "$1<em>$2</em>");
}
function md(testo) {
  const righe = (testo || "").replace(/\r/g, "").split("\n");
  const out = [];
  let i = 0;
  while (i < righe.length) {
    const r = righe[i];
    if (/^\s*```/.test(r)) {
      const codice = [];
      i++;
      while (i < righe.length && !/^\s*```/.test(righe[i])) codice.push(righe[i++]);
      i++;
      out.push(`<pre><code>${esc(codice.join("\n"))}</code></pre>`);
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(r)) {
      const tab = [];
      while (i < righe.length && /^\s*\|.*\|\s*$/.test(righe[i])) tab.push(righe[i++]);
      const celle = (x) => x.trim().replace(/^\||\|$/g, "").split("|").map((c) => inline(c.trim()));
      const corpo = tab.filter((x) => !/^\s*\|[\s:|-]+\|\s*$/.test(x));
      const [testa, ...resto] = corpo;
      out.push(`<table><thead><tr>${celle(testa).map((c) => `<th>${c}</th>`).join("")}</tr></thead><tbody>${resto.map((x) => `<tr>${celle(x).map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table>`);
      continue;
    }
    if (/^\s*-{3,}\s*$/.test(r)) { out.push("<hr>"); i++; continue; }
    const h = r.match(/^#{1,6}\s+(.*)$/);
    if (h) { out.push(`<h3>${inline(h[1])}</h3>`); i++; continue; }
    if (/^\s*([-*•]|\d+[.)])\s+/.test(r)) {
      const ordinata = /^\s*\d/.test(r);
      const voci = [];
      while (i < righe.length && /^\s*([-*•]|\d+[.)])\s+/.test(righe[i])) voci.push(righe[i++].replace(/^\s*([-*•]|\d+[.)])\s+/, ""));
      out.push(`<${ordinata ? "ol" : "ul"}>${voci.map((v) => `<li>${inline(v)}</li>`).join("")}</${ordinata ? "ol" : "ul"}>`);
      continue;
    }
    if (!r.trim()) { i++; continue; }
    const par = [];
    while (i < righe.length && righe[i].trim() && !/^\s*(```|\||#{1,6}\s|-{3,}\s*$|[-*•]\s|\d+[.)]\s)/.test(righe[i])) par.push(righe[i++]);
    if (!par.length) par.push(righe[i++]);
    out.push(`<p>${par.map(inline).join("<br>")}</p>`);
  }
  return out.join("");
}

// ---------- i binari ----------

const NS = "http://www.w3.org/2000/svg";
function el(tag, attr = {}, testo) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attr)) e.setAttribute(k, v);
  if (testo != null) e.textContent = testo;
  return e;
}

function disegnaBinari(svg, decisione) {
  const W = 772, RIGA = 34, TOP = 22;
  const compiti = Object.entries(STATO.compiti);
  const ordine = decisione
    ? compiti.sort((a, b) => decisione.probabilita[b[0]] - decisione.probabilita[a[0]])
    : compiti;
  const deviata = decisione && decisione.modello === STATO.dati_personali.modello_europeo;
  const n = ordine.length;
  const H = TOP + RIGA * (n - 1) + (deviata ? RIGA + 14 : 0) + 18;
  const cy = TOP + (RIGA * (n - 1)) / 2;
  const xF = W - 200; // le fermate
  svg.innerHTML = "";
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.setAttribute("aria-label", decisione ? `Smistata su ${nome(decisione.modello)}` : "Smistamento in corso");
  svg.classList.toggle("attesa", !decisione);

  const sotto = el("g"), sopra = el("g");
  svg.append(sotto, sopra);

  ordine.forEach(([k, c], i) => {
    const y = TOP + i * RIGA;
    const scelta = decisione && decisione.compito === k;
    const p = decisione ? decisione.probabilita[k] : null;
    const g = el("g", { class: "riga" + (scelta ? " scelta" : "") + (scelta && deviata ? " spenta" : "") });
    const d = `M 10 ${cy} C 64 ${cy}, 64 ${y}, 118 ${y} L ${xF} ${y}`;
    const linea = el("path", { d, class: "linea" + (scelta && !deviata ? " scelta disegna" : "") });
    if (!scelta && decisione) linea.style.opacity = 0.35 + Math.min(p * 2, 0.65);
    (scelta ? sopra : sotto).append(linea);
    g.append(el("text", { x: 128, y: y - 8 }, c.etichetta));
    g.append(el("text", { x: xF - 12, y: y - 8, "text-anchor": "end", class: "pct" }, p == null ? "" : Math.round(p * 100) + "%"));
    g.append(el("circle", { cx: xF, cy: y, r: 4.5, class: "fermata" + (scelta && !deviata ? " scelta" : "") }));
    g.append(el("text", { x: xF + 16, y: y + 4.5, class: "modello" }, nome(c.modello)));
    sotto.append(g);

    if (scelta && deviata) {
      const yd = TOP + RIGA * n + 14;
      const xs = xF - 140;
      const dd = `M 10 ${cy} C 64 ${cy}, 64 ${y}, 118 ${y} L ${xs} ${y} C ${xs + 60} ${y}, ${xs + 60} ${yd}, ${xs + 120} ${yd} L ${xF} ${yd}`;
      sopra.append(el("path", { d: dd, class: "linea deviata disegna" }));
      const gd = el("g", { class: "deviazione" });
      gd.append(el("text", { x: xs + 128, y: yd - 8 }, "dati personali"));
      gd.append(el("circle", { cx: xF, cy: yd, r: 4.5, class: "fermata deviata" }));
      gd.append(el("text", { x: xF + 16, y: yd + 4.5, class: "modello" }, nome(decisione.modello) + " · UE"));
      sopra.append(gd);
    }
  });
  sopra.append(el("circle", { cx: 10, cy, r: 5, class: "origine" }));

  for (const p of svg.querySelectorAll(".disegna")) p.style.setProperty("--l", Math.ceil(p.getTotalLength()));
}

// ---------- chiamate ----------

async function json(url, corpo) {
  const r = await fetch(url, corpo ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) } : {});
  const d = await r.json().catch(() => ({ errore: r.statusText }));
  if (!r.ok) throw new Error(d.errore || r.statusText);
  return d;
}

function scorri(e) { e.scrollIntoView({ behavior: "smooth", block: "end" }); }

function bloccoRisposta(modello, tipo) {
  const a = $("#t-risposta").content.firstElementChild.cloneNode(true);
  if (tipo) a.classList.add(tipo);
  $(".chi", a).textContent = nome(modello);
  $(".corpo .attesa", a).textContent = `${nome(modello)} sta scrivendo…`;
  return a;
}

function riempi(a, e) {
  $(".quanto", a).textContent = `${dollari(e.costo)} · ${e.token_uscita.toLocaleString("it-IT")} token · ${secondi(e.secondi)}`;
  $(".corpo", a).innerHTML = md(e.risposta) || '<p class="attesa">Il modello non ha restituito testo.</p>';
}

function errore(a, msg) {
  $(".corpo", a).innerHTML = `<p class="errore">${esc(msg)}</p>`;
}

async function invia(testo) {
  if (OCCUPATO || !testo.trim()) return;
  OCCUPATO = true;
  $("#invia").disabled = true;
  $("#vuoto").hidden = true;
  $("#testo").value = "";
  allarga();

  const t = $("#t-turno").content.firstElementChild.cloneNode(true);
  $(".domanda", t).textContent = testo;
  $("#filo").append(t);
  const svg = $(".binari", t);
  disegnaBinari(svg, null);
  $(".decisione", t).textContent = "Smisto la richiesta…";
  scorri(t);

  try {
    const d = await json("/api/instrada", { testo });
    disegnaBinari(svg, d);
    const c = STATO.compiti[d.compito];
    const dp = d.modello === STATO.dati_personali.modello_europeo;
    $(".decisione", t).innerHTML =
      `${esc(c.etichetta)} al ${Math.round(d.probabilita[d.compito] * 100)}%` +
      (dp ? ` · <span class="dp">dati personali, devio sul modello europeo</span>` : "") +
      ` → <b>${esc(nome(d.modello))}</b><span class="ms">${d.ms.toLocaleString("it-IT")} ms · ${esc(d.classificatore)}</span>`;

    const frontiera = d.modello === STATO.confronto;
    const a = bloccoRisposta(d.modello, frontiera ? "frontiera" : dp ? "deviata" : "");
    $(".risposte", t).append(a);
    scorri(a);
    const e = await json("/api/esegui", { testo, modello: d.modello, ragionamento: d.ragionamento });
    riempi(a, e);

    if (!frontiera) {
      const az = document.createElement("div");
      az.className = "azioni";
      az.innerHTML = `<button class="secondario" type="button">
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 5h10M9 2l3 3-3 3M14 11H4M7 8l-3 3 3 3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
        Confronta con ${esc(nome(STATO.confronto))}</button>`;
      $(".risposte", t).append(az);
      $("button", az).onclick = () => confronta(t, testo, e, az);
    }
  } catch (err) {
    const a = $(".risposte .risposta:last-child", t) || bloccoRisposta(STATO.confronto);
    if (!a.isConnected) $(".risposte", t).append(a);
    errore(a, err.message);
  } finally {
    OCCUPATO = false;
    $("#invia").disabled = false;
    $("#testo").focus();
  }
}

async function confronta(t, testo, nostra, az) {
  const b = $("button", az);
  b.disabled = true;
  const a = bloccoRisposta(STATO.confronto, "frontiera");
  az.replaceWith(a);
  scorri(a);
  try {
    const e = await json("/api/esegui", { testo, modello: STATO.confronto });
    riempi(a, e);
    const s = document.createElement("div");
    const v = nostra.costo && e.costo ? e.costo / nostra.costo : null;
    s.className = "scontrino" + (v && v < 1.05 ? " pari" : "");
    s.innerHTML = `
      <div class="righe">
        <div class="noi"><span>${esc(nome(nostra.modello))}</span><span>${stessoFormato(nostra.costo, e.costo)}</span></div>
        <div><span>${esc(nome(e.modello))}</span><span>${stessoFormato(e.costo, nostra.costo)}</span></div>
      </div>
      <div class="volte">
        <div class="numero">${v ? (v >= 1.05 ? volte(v) + "×" : "≈") : "n.d."}</div>
        <div class="didascalia">${v && v >= 1.05 ? `${esc(nome(e.modello))} costa ${volte(v)} volte di più` : "Costo simile"}</div>
      </div>`;
    $(".risposte", t).append(s);
    scorri(s);
  } catch (err) {
    errore(a, err.message);
  }
}

// ---------- compositore ----------

function allarga() {
  const x = $("#testo");
  x.style.height = "auto";
  x.style.height = Math.min(x.scrollHeight, 200) + "px";
}

$("#compositore").addEventListener("submit", (ev) => { ev.preventDefault(); invia($("#testo").value); });
$("#testo").addEventListener("input", allarga);
$("#testo").addEventListener("keydown", (ev) => {
  if (ev.key === "Enter" && (ev.metaKey || ev.ctrlKey)) { ev.preventDefault(); invia($("#testo").value); }
});

async function avvio() {
  STATO = await json("/api/stato");
  $("#prezzi").textContent = `prezzi OpenRouter · ${STATO.prezzi_letti}`;
  $("#classificatore").textContent = {
    simplejev: "classificatore: Simple Jev, open source",
    llm: "classificatore: Qwen4 35B",
    laya: "classificatore: Laya, in locale",
  }[STATO.classificatore] || "";
  const ul = $("#proposte");
  for (const [tag, testo] of PROPOSTE) {
    const li = document.createElement("li");
    li.innerHTML = `<button type="button"><span class="tag">${esc(tag)}</span><span class="testo">${esc(testo)}</span>
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`;
    $("button", li).onclick = () => invia(testo);
    ul.append(li);
  }
  $("#testo").focus();
}

avvio().catch((e) => { $("#prezzi").textContent = e.message; });
