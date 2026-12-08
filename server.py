"""Router AI: per ogni richiesta sceglie il modello che basta.

Avvio:  OPENROUTER_API_KEY=... python3 server.py   (poi apri http://127.0.0.1:8770)
Solo libreria standard di Python. Laya serve solo se scegli il classificatore "laya".
"""
import json
import os
import re
import pathlib
import threading
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

QUI = pathlib.Path(__file__).resolve().parent
PUBBLICO = QUI / "public"
PORTA = int(os.environ.get("PORT", "8770"))
OPENROUTER = "https://openrouter.ai/api/v1"


def leggi_env():
    """Legge un file .env accanto al server, se c'e'. Le variabili gia' impostate vincono."""
    f = QUI / ".env"
    if not f.exists():
        return
    for riga in f.read_text().splitlines():
        riga = riga.strip()
        if not riga or riga.startswith("#") or "=" not in riga:
            continue
        k, v = riga.split("=", 1)
        os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


leggi_env()
CHIAVE = os.environ.get("OPENROUTER_API_KEY", "")
CONFIG = json.loads((QUI / "config.json").read_text())
if os.environ.get("CLASSIFICATORE"):
    CONFIG["classificatore"]["tipo"] = os.environ["CLASSIFICATORE"]


def openrouter(percorso, dati=None, timeout=120):
    req = urllib.request.Request(
        OPENROUTER + percorso,
        data=json.dumps(dati).encode() if dati is not None else None,
        headers={
            "Authorization": f"Bearer {CHIAVE}",
            "Content-Type": "application/json",
            "X-Title": "router-ai",
        },
    )
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read())


# ---------- prezzi dal catalogo di OpenRouter ----------

_prezzi = {"quando": 0, "modelli": {}}


def prezzi():
    """Prezzi in dollari per milione di token, riletti ogni ora."""
    if time.time() - _prezzi["quando"] < 3600 and _prezzi["modelli"]:
        return _prezzi["modelli"]
    catalogo = openrouter("/models")["data"]
    servono = {c["modello"] for c in CONFIG["compiti"].values()}
    servono |= {CONFIG["dati_personali"]["modello_europeo"], CONFIG["confronto"]}
    out = {}
    for m in catalogo:
        if m["id"] in servono:
            p = m.get("pricing", {})
            out[m["id"]] = {
                "nome": m.get("name", m["id"]),
                "ingresso": float(p.get("prompt", 0)) * 1e6,
                "uscita": float(p.get("completion", 0)) * 1e6,
            }
    _prezzi.update(quando=time.time(), modelli=out, letto=time.strftime("%d/%m/%Y %H:%M"))
    return out


def costo(modello, tok_in, tok_out):
    p = prezzi().get(modello)
    if not p:
        return None
    return (tok_in * p["ingresso"] + tok_out * p["uscita"]) / 1e6


# ---------- classificatori ----------

class ClassificatoreLLM:
    """Un modello open via OpenRouter sceglie il compito. Le probabilita' sono stimate dal modello, non calibrate."""

    nome = "llm"

    def __init__(self, modello):
        self.modello = modello

    def decidi(self, testo):
        compiti = "\n".join(f"- {k}: {v['descrizione']}" for k, v in CONFIG["compiti"].items())
        istruzioni = (
            "Sei il router di un'azienda. Leggi la richiesta di un dipendente e decidi a quale compito appartiene.\n"
            f"Compiti:\n{compiti}\n\n"
            f"Poi rispondi a questa domanda con una probabilita' da 0 a 1: {CONFIG['dati_personali']['domanda']}\n\n"
            'Rispondi solo con JSON: {"probabilita": {<compito>: <0-1>, ...}, "dati_personali": <0-1>}. '
            "Le probabilita' dei compiti sommano a 1."
        )
        r = openrouter("/chat/completions", {
            "model": self.modello,
            "messages": [{"role": "system", "content": istruzioni}, {"role": "user", "content": testo}],
            "temperature": 0,
            "max_tokens": 300,
            "response_format": {"type": "json_object"},
        }, timeout=60)
        grezzo = r["choices"][0]["message"]["content"]
        dati = json.loads(grezzo[grezzo.find("{"): grezzo.rfind("}") + 1])
        prob = {k: float(dati.get("probabilita", {}).get(k, 0)) for k in CONFIG["compiti"]}
        tot = sum(prob.values()) or 1
        prob = {k: v / tot for k, v in prob.items()}
        return prob, float(dati.get("dati_personali", 0)), {"rivedere": False}


class ClassificatoreLaya:
    """Laya in locale: una sola lettura della richiesta, probabilita' calibrate, nessun testo generato."""

    nome = "laya"

    def __init__(self, modello):
        import laya  # pip install laya
        self.agente = laya.Agent(modello) if modello else laya.Agent()
        self.domande = {
            "compito": {
                "type": "choice",
                "instructions": "Quale tipo di lavoro chiede questa richiesta?",
                "criteria": {k: v["descrizione"] for k, v in CONFIG["compiti"].items()},
            },
            "dati_personali": {"type": "noul", "instructions": CONFIG["dati_personali"]["domanda"]},
        }

    def decidi(self, testo):
        out = self.agente.predict(testo, self.domande)["answers"]
        c = out["compito"]
        prob = {k: float(c["probabilities"].get(k, 0)) for k in CONFIG["compiti"]}
        extra = {"rivedere": c.get("route") == "review", "insieme": c.get("prediction_set")}
        return prob, float(out["dati_personali"]["noul"]), extra


_classificatore = {}
_blocco = threading.Lock()


def classificatore():
    with _blocco:
        if "c" not in _classificatore:
            cfg = CONFIG["classificatore"]
            if cfg["tipo"] == "laya":
                _classificatore["c"] = ClassificatoreLaya(cfg.get("laya_modello") or None)
            else:
                _classificatore["c"] = ClassificatoreLLM(cfg["llm_modello"])
        return _classificatore["c"]


# Controllo fisso, prima del modello: codice fiscale e IBAN si riconoscono senza AI.
CODICE_FISCALE = re.compile(r"\b[A-Z]{6}\d{2}[A-EHLMPR-T]\d{2}[A-Z]\d{3}[A-Z]\b", re.I)
IBAN = re.compile(r"\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){3,7}(?:\s?[A-Z0-9]{1,4})?\b")


def instrada(testo):
    t0 = time.perf_counter()
    c = classificatore()
    prob, dp, extra = c.decidi(testo)
    if CODICE_FISCALE.search(testo) or IBAN.search(testo):
        dp = max(dp, 0.99)
    ms = (time.perf_counter() - t0) * 1000
    compito = max(prob, key=prob.get)
    modello = CONFIG["compiti"][compito]["modello"]
    motivo = f"compito «{CONFIG['compiti'][compito]['etichetta'].lower()}»"
    frontiera = modello == CONFIG["confronto"]
    if dp >= CONFIG["dati_personali"]["soglia"] and not frontiera:
        modello = CONFIG["dati_personali"]["modello_europeo"]
        motivo += ", con dati personali: resta su un modello europeo"
    ragiona = CONFIG["compiti"][compito].get("ragionamento", True)
    if modello == CONFIG["dati_personali"]["modello_europeo"]:
        ragiona = CONFIG["dati_personali"].get("ragionamento", False)
    return {
        "compito": compito,
        "ragionamento": ragiona,
        "probabilita": prob,
        "dati_personali": dp,
        "modello": modello,
        "motivo": motivo,
        "classificatore": c.nome,
        "ms": round(ms),
        **extra,
    }


def esegui(testo, modello, ragiona):
    """Manda la richiesta al modello. Per i compiti semplici il ragionamento e' spento: costa token e non serve."""
    corpo = {"model": modello, "messages": [{"role": "user", "content": testo}], "max_tokens": 4000}
    if not ragiona:
        corpo["reasoning"] = {"enabled": False}
    t0 = time.perf_counter()
    r = openrouter("/chat/completions", corpo)
    s = time.perf_counter() - t0
    u = r.get("usage", {})
    ti, to = u.get("prompt_tokens", 0), u.get("completion_tokens", 0)
    return {
        "risposta": r["choices"][0]["message"]["content"],
        "modello": modello,
        "ragionamento": ragiona,
        "token_ingresso": ti,
        "token_uscita": to,
        "costo": costo(modello, ti, to),
        "secondi": round(s, 1),
    }


def stato():
    p = prezzi()
    return {
        "compiti": CONFIG["compiti"],
        "dati_personali": CONFIG["dati_personali"],
        "confronto": CONFIG["confronto"],
        "classificatore": CONFIG["classificatore"]["tipo"],
        "prezzi": p,
        "prezzi_letti": _prezzi.get("letto"),
    }


# ---------- server ----------

TIPI = {".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css",
        ".svg": "image/svg+xml", ".json": "application/json", ".png": "image/png"}


class Gestore(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def manda(self, codice, corpo, tipo="application/json"):
        b = corpo if isinstance(corpo, bytes) else json.dumps(corpo, ensure_ascii=False).encode()
        self.send_response(codice)
        self.send_header("Content-Type", tipo)
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def do_GET(self):
        if self.path == "/api/stato":
            try:
                return self.manda(200, stato())
            except Exception as e:
                return self.manda(500, {"errore": str(e)})
        rel = self.path.split("?")[0].lstrip("/") or "index.html"
        f = (PUBBLICO / rel).resolve()
        if f.is_dir():
            f = f / "index.html"
        if not str(f).startswith(str(PUBBLICO)) or not f.exists():
            return self.manda(404, {"errore": "non trovato"})
        self.manda(200, f.read_bytes(), TIPI.get(f.suffix, "application/octet-stream"))

    def do_POST(self):
        n = int(self.headers.get("Content-Length", 0))
        try:
            dati = json.loads(self.rfile.read(n) or b"{}")
            testo = (dati.get("testo") or "").strip()[:8000]
            if not testo:
                return self.manda(400, {"errore": "Scrivi una richiesta."})
            if self.path == "/api/instrada":
                return self.manda(200, instrada(testo))
            if self.path == "/api/esegui":
                modello = dati.get("modello")
                ammessi = {c["modello"] for c in CONFIG["compiti"].values()}
                ammessi |= {CONFIG["dati_personali"]["modello_europeo"], CONFIG["confronto"]}
                if modello not in ammessi:
                    return self.manda(400, {"errore": "Modello fuori dalla tabella."})
                # Il confronto con il modello di frontiera gira con il suo ragionamento normale.
                ragiona = True if modello == CONFIG["confronto"] else bool(dati.get("ragionamento", True))
                return self.manda(200, esegui(testo, modello, ragiona))
            self.manda(404, {"errore": "non trovato"})
        except urllib.error.HTTPError as e:
            self.manda(502, {"errore": f"OpenRouter {e.code}: {e.read().decode()[:300]}"})
        except Exception as e:
            self.manda(500, {"errore": str(e)})


if __name__ == "__main__":
    if not CHIAVE:
        raise SystemExit("Manca OPENROUTER_API_KEY: mettila nel file .env accanto a server.py.")
    print(f"Router AI su http://127.0.0.1:{PORTA}  (classificatore: {CONFIG['classificatore']['tipo']})")
    ThreadingHTTPServer(("127.0.0.1", PORTA), Gestore).serve_forever()
