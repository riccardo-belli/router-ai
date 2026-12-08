"""Misura il classificatore sulle 36 richieste di prova.

Avvia prima il server (python3 server.py), poi:  python3 prova/valuta.py
Se il server gira su un'altra porta:  PORT=8771 python3 prova/valuta.py
Ogni richiesta chiede solo la decisione al router: nessun modello risponde, quindi la prova costa pochi centesimi.
"""
import json
import os
import pathlib
import urllib.request
from concurrent.futures import ThreadPoolExecutor

RICHIESTE = json.loads((pathlib.Path(__file__).parent / "richieste.json").read_text())["richieste"]
SERVER = f"http://127.0.0.1:{os.environ.get('PORT', '8770')}/api/instrada"


def chiedi(r):
    req = urllib.request.Request(SERVER, data=json.dumps({"testo": r["testo"]}).encode(),
                                 headers={"Content-Type": "application/json"})
    return r, json.loads(urllib.request.urlopen(req, timeout=120).read())


giusti, dp_trovati, dp_mancati, dp_falsi, tempi, sbagliati = 0, 0, 0, 0, [], []
with ThreadPoolExecutor(int(os.environ.get("PARALLELE", "6"))) as ex:
    for r, o in ex.map(chiedi, RICHIESTE):
        tempi.append(o["ms"])
        if o["compito"] == r["compito"]:
            giusti += 1
        else:
            sbagliati.append((r["id"], r["compito"], o["compito"], round(o["probabilita"][o["compito"]], 2)))
        dp = o["dati_personali"] >= 0.5
        dp_trovati += dp and r["dati_personali"]
        dp_mancati += (not dp) and r["dati_personali"]
        dp_falsi += dp and not r["dati_personali"]

n = len(RICHIESTE)
print(f"Classificatore: {o['classificatore']}")
print(f"Compito giusto: {giusti} su {n}")
print(f"Dati personali: {dp_trovati} trovati, {dp_mancati} mancati, {dp_falsi} falsi allarmi")
print(f"Tempo medio per decisione: {sum(tempi) // n} ms")
for s in sorted(sbagliati):
    print(f"  #{s[0]}: atteso {s[1]}, ottenuto {s[2]} ({s[3]})")
