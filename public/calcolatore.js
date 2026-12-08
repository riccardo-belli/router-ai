const $ = (id) => document.getElementById(id);

// Ore a settimana per persona di partenza. Si cambiano a mano nella pagina.
// Se esiste ore.json (dati aggregati), il calcolatore parte da quelli.
const ORE_ESEMPIO = { scrivere: 5, estrarre: 3, tradurre: 1, analizzare: 2, costruire: 1, ricercare: 1 };

// Prezzi di riserva, se la pagina gira senza il server. Dollari per milione di token, letti da OpenRouter l'08/12/2026.
const RISERVA = {
  compiti: {
    scrivere: { etichetta: "Scrivere", descrizione: "mail, risposte ai clienti, messaggi, riassunti brevi", modello: "deepseek/deepseek-v4.1-flash" },
    estrarre: { etichetta: "Estrarre", descrizione: "dati da documenti, fatture, tabelle", modello: "qwen/qwen4-35b-a3b" },
    tradurre: { etichetta: "Tradurre", descrizione: "traduzioni e riscritture", modello: "z-ai/glm-5.3" },
    analizzare: { etichetta: "Analizzare", descrizione: "documenti lunghi, contratti, verbali, report", modello: "moonshotai/kimi-k3.1-pro" },
    costruire: { etichetta: "Costruire", descrizione: "codice, automazioni, agenti", modello: "anthropic/claude-opus-5.5" },
    ricercare: { etichetta: "Ricercare", descrizione: "ricerca su molte fonti, decisioni difficili", modello: "anthropic/claude-opus-5.5" },
  },
  confronto: "anthropic/claude-opus-5.5",
  prezzi: {
    "deepseek/deepseek-v4.1-flash": { nome: "DeepSeek V4.1 Flash", ingresso: 0.05, uscita: 0.48 },
    "qwen/qwen4-35b-a3b": { nome: "Qwen4 35B A3B", ingresso: 0.06, uscita: 0.36 },
    "z-ai/glm-5.3": { nome: "GLM 5.3", ingresso: 0.07, uscita: 1.4 },
    "moonshotai/kimi-k3.1-pro": { nome: "Kimi K3.1 Pro", ingresso: 0.253, uscita: 8.1 },
    "anthropic/claude-opus-5.5": { nome: "Claude Opus 5.5", ingresso: 4, uscita: 20 },
  },
  prezzi_letti: "08/12/2026",
};

const SETTIMANE_AL_MESE = 52 / 12;
let S = null;
let ORE = { ...ORE_ESEMPIO };

const nome = (id) => (S.prezzi[id]?.nome || id).replace(/^[^:]+:\s*/, "").replace(/\s\d{4}$/, "");
const euro = (x) => "$" + (x >= 10 ? Math.round(x).toLocaleString("it-IT") : x.toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

function costoRichieste(modello, n, tin, tout) {
  const p = S.prezzi[modello];
  return p ? n * (tin * p.ingresso + tout * p.uscita) / 1e6 : 0;
}

// «l'83%», «l'11%», «il 70%»: si legge come si pronuncia il numero.
const articolo = (n) => (n === 1 || n === 8 || n === 11 || (n >= 80 && n <= 89)) ? "l'" : "il ";

function calcola() {
  const persone = +$("persone").value || 0;
  const rph = +$("richieste").value || 0;
  const tin = +$("tin").value || 0;
  const tout = +$("tout").value || 0;
  const lungo = +$("lungo").value || 1;
  let frontiera = 0, mix = 0;
  for (const [k, c] of Object.entries(S.compiti)) {
    const ore = +$("ore-" + k).value || 0;
    const n = persone * ore * rph * SETTIMANE_AL_MESE;
    const ti = k === "analizzare" ? tin * lungo : tin;
    frontiera += costoRichieste(S.confronto, n, ti, tout);
    mix += costoRichieste(c.modello, n, ti, tout);
  }
  $("costo-frontiera").textContent = euro(frontiera);
  $("costo-mix").textContent = euro(mix);
  const max = Math.max(frontiera, mix) || 1;
  $("barra-frontiera").style.transform = `scaleX(${frontiera / max})`;
  $("barra-mix").style.transform = `scaleX(${mix / max})`;
  const quota = frontiera ? 1 - mix / frontiera : 0;
  $("risparmio").innerHTML = frontiera
    ? `Con il mix risparmi <b>${euro(frontiera - mix)}</b> al mese, ${articolo(Math.round(quota * 100))}<b>${Math.round(quota * 100)}%</b>. Il lavoro di frontiera resta sul modello di frontiera.`
    : "";
}

async function avvio() {
  try {
    const r = await fetch("/api/stato");
    if (!r.ok) throw new Error();
    S = await r.json();
  } catch {
    S = RISERVA;
  }
  let fonte = "Ore di esempio: cambiale con quelle della tua azienda.";
  try {
    const r = await fetch("/ore.json");
    if (r.ok) {
      const d = await r.json();
      ORE = { ...ORE, ...d.ore };
      fonte = d.fonte || fonte;
    }
  } catch {}
  $("fonte-ore").textContent = fonte;
  $("nome-frontiera").textContent = "Tutto su " + nome(S.confronto);
  $("prezzi-letti").textContent = `Prezzi in dollari letti da OpenRouter il ${S.prezzi_letti}. Mese = 4,33 settimane.`;
  $("prezzi-barra").textContent = `prezzi OpenRouter · ${S.prezzi_letti}`;

  const tb = $("righe");
  for (const [k, c] of Object.entries(S.compiti)) {
    const tr = document.createElement("tr");
    const fr = c.modello === S.confronto;
    tr.innerHTML = `<td>${c.etichetta}<span class="desc">${c.descrizione}</span></td>
      <td><input id="ore-${k}" type="number" min="0" step="0.1" value="${ORE[k] ?? 0}"></td>
      <td class="mod${fr ? " frontiera" : ""}">${nome(c.modello)}</td>`;
    tb.append(tr);
  }
  document.querySelectorAll("input").forEach((i) => i.addEventListener("input", calcola));
  calcola();
}

avvio();
