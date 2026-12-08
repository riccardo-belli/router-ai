# Router AI

Per ogni richiesta sceglie il modello AI che basta. Il lavoro di tutti i giorni va ai modelli open, che costano decine di volte meno. Il codice, gli agenti e la ricerca difficile vanno al modello di frontiera.

Le grandi aziende lo fanno già: AT&T ha messo un router davanti ai suoi modelli e ha scritto che solo una piccola parte dei compiti ha bisogno del modello migliore. Questo repository è la versione piccola, da far girare sul tuo computer in cinque minuti.

## Cosa c'è dentro

- **Il router** (`/`). Scrivi una richiesta. Il classificatore decide che lavoro è, il router sceglie il modello dalla tabella e il modello risponde. Con un clic mandi la stessa richiesta al modello di frontiera e vedi le due risposte affiancate, con il costo vero di ciascuna.
- **Il calcolatore** (`/calcolatore.html`). Persone, ore a settimana per compito: quanto spendi al mese con un modello solo e quanto con il mix.

## Come decide

1. **Il classificatore legge la richiesta** e dà una probabilità a ciascuno dei sei compiti: scrivere, estrarre, tradurre, analizzare, costruire, ricercare. Con la stessa lettura dice se la richiesta contiene dati personali.
2. **Il router prende il compito più probabile** e il modello che la tabella gli assegna.
3. **Se ci sono dati personali** e il compito non chiede un modello di frontiera, la richiesta va a un modello europeo.

La tabella sta in [`config.json`](config.json). Cambiala come vuoi: compiti, descrizioni, modelli, ragionamento acceso o spento.

| Compito | Modello | Ragionamento |
|---|---|---|
| Scrivere: mail, risposte ai clienti, riassunti brevi | DeepSeek V4.1 Flash | spento |
| Estrarre: dati da documenti, fatture, tabelle | Qwen4 35B A3B | spento |
| Tradurre: traduzioni e riscritture | GLM 5.3 | spento |
| Analizzare: documenti lunghi, contratti, verbali | Kimi K3.1 Pro | acceso |
| Costruire: codice, automazioni, agenti | Claude Opus 5.5 | acceso |
| Ricercare: molte fonti, decisioni difficili | Claude Opus 5.5 | acceso |
| Qualsiasi compito semplice con dati personali | Mistral Large 4 | spento |

I prezzi non sono scritti nel codice: il server li legge dal catalogo di OpenRouter all'avvio e li rilegge ogni ora.

## Avvio

Serve Python 3.10 o più recente. Il server usa solo la libreria standard.

```bash
git clone <questo repository>
cd router-ai
cp .env.example .env        # poi scrivi la tua chiave di OpenRouter nel file .env
python3 server.py
```

Apri http://127.0.0.1:8770.

La chiave di OpenRouter si crea su https://openrouter.ai/keys. Ogni richiesta costa frazioni di centesimo, tranne quelle che mandi al modello di frontiera.

## I due classificatori

**`llm`, quello di partenza.** Qwen4 35B A3B, un modello con pesi aperti, sceglie il compito via OpenRouter. Non serve installare niente. Un'azienda può far girare lo stesso modello sui suoi server e cambiare solo l'indirizzo. Le probabilità sono una stima del modello, non sono calibrate.

Prima del modello c'è un controllo fisso: se la richiesta contiene un codice fiscale o un IBAN, conta come richiesta con dati personali, qualunque cosa dica il modello.

**`laya`, in locale.** [Laya](https://github.com/NandhaKishorM/laya) è un modello di decisione open source (Apache 2.0) nello stile di Jev: legge la richiesta una volta sola, non genera testo e decide in pochi millisecondi sul tuo computer.

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install laya
CLASSIFICATORE=laya python3 server.py
```

### Come sono andati sulla stessa prova

Rifai la prova con `python3 prova/valuta.py`, con il server acceso.


36 richieste di lavoro in italiano, 6 per compito, 9 con dati personali inventati. Nessun addestramento sui nostri esempi. Prova dell'08/12/2026.

| Classificatore | Compito giusto | Dati personali trovati | Tempo per richiesta |
|---|---|---|---|
| `llm` (Qwen4 35B A3B via OpenRouter) | 36 su 36 | 9 su 9, nessun falso allarme | circa 2 s |
| Laya multilingual (laya 0.5.13) | 26 su 36 | 4 su 9 | 23 ms, 7 ms con laya-mlx su Mac |
| Laya di default (Vega, reader 0,8B) | 18 su 36 | 4 su 9 | 89 ms |

Laya sbaglia anche con probabilità alte, fino a 0,98. Per questo il router parte con `llm`. Laya ha senso come primo filtro veloce dopo averlo addestrato sui tuoi esempi con `agent.fit`, che in questa prova non abbiamo usato. Non usarlo da solo per i dati personali.

## Cosa NON fa

- Non manda in produzione niente: è una demo da far girare in locale. Prima di metterlo davanti a un'azienda servono login, limiti di spesa e registro delle richieste.
- Il confronto dei costi vale per una richiesta. Su lavori lunghi la differenza cambia con la lunghezza delle risposte.
- Il calcolatore parte dalle ore medie dichiarate negli assessment pre-formazione di 27 aziende italiane (maggio-dicembre 2026, solo dati aggregati) e da ipotesi sui token. Sono ore dichiarate, non misurate. Mettici i numeri della tua azienda.

## Licenza

Apache 2.0. Vedi [LICENSE](LICENSE).
