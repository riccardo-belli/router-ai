# Router AI

Per ogni richiesta sceglie il modello AI che basta. Il lavoro di tutti i giorni va ai modelli open, che costano decine di volte meno. Il codice, gli agenti e la ricerca difficile vanno al modello di frontiera.

Le grandi aziende lo fanno già: AT&T ha messo un router davanti ai suoi modelli e ha scritto che solo una piccola parte dei compiti ha bisogno del modello migliore. Questo repository è la versione piccola, da far girare sul tuo computer in cinque minuti.

## Cosa c'è dentro

- **La chat** (`/`). Scrivi una richiesta. Il classificatore decide che lavoro è, il router sceglie il modello dalla tabella e il modello risponde. Con un clic mandi la stessa richiesta al modello di frontiera e vedi le due risposte affiancate, con il costo vero di ciascuna.
- **Il calcolatore** (`/calcolatore.html`). Persone, ore a settimana per compito: quanto spendi al mese con un modello solo e quanto con il mix.

## Come decide

1. **Il classificatore legge la richiesta** e dà una probabilità a ciascuno dei sei compiti: scrivere, estrarre, tradurre, analizzare, costruire, ricercare. Con la stessa lettura dice se la richiesta contiene dati personali.
2. **Il router prende il compito più probabile** e il modello che la tabella gli assegna.
3. **Se ci sono dati personali** e il compito non chiede un modello di frontiera, la richiesta va a un modello europeo. Codice fiscale e IBAN li trova un controllo fisso prima di ogni chiamata, e al classificatore arrivano mascherati.

La tabella sta in [`config.json`](config.json). Cambiala come vuoi: compiti, descrizioni, modelli, ragionamento acceso o spento.

| Compito | Modello | Ragionamento |
|---|---|---|
| Scrivere: mail, risposte ai clienti, riassunti brevi | DeepSeek V4.1 Flash | spento |
| Estrarre: dati da documenti, fatture, tabelle | Qwen4 35B A3B | spento |
| Tradurre: traduzioni e riscritture | GLM 5.3 | spento |
| Analizzare: documenti lunghi, contratti, verbali | Kimi K3.1 Pro | acceso |
| Costruire: codice, automazioni, agenti | Claude Opus 5.5 | acceso |
| Ricercare: molte fonti, decisioni difficili | Claude Opus 5.5 | acceso |
| Qualsiasi compito semplice con dati personali | Mistral Large 3 | spento |

Il modello europeo è Mistral Large 3 e non il 4: il 4 non permette di spegnere il ragionamento e sulla stessa lettera ha impiegato 36 secondi contro 10.

Se un modello non accetta il ragionamento spento (GLM 5.3, per esempio), il server riprova con il ragionamento al minimo.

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

## I tre classificatori

Si sceglie con `CLASSIFICATORE` nel file `.env` o in `config.json`. Prima di ognuno c'è un controllo fisso: se la richiesta contiene un codice fiscale o un IBAN, conta come richiesta con dati personali, qualunque cosa dica il classificatore.

**`simplejev`, quello di partenza.** [Simple Jev](https://github.com/featherless-ai/simple-jev) di Featherless (Apache 2.0) è un Jev open source: accetta le stesse domande di Jev (scelta, punteggio, vero o falso) e le fa a un modello con pesi aperti. Non genera testo: legge le probabilità dai logit del modello. Il router usa la demo pubblica di Featherless con Gemma 4 26B, senza chiave. La demo ha un limite di 2 richieste al secondo e 2.000 token: se non risponde, decide `llm`. Per un'azienda il passo giusto è far girare il server di Simple Jev sui propri computer e mettere il suo indirizzo in `simplejev_url`.

**`llm`.** Qwen4 35B A3B, un modello con pesi aperti, sceglie il compito via OpenRouter. Non serve installare niente. Le probabilità sono una stima del modello, non sono calibrate.

**`laya`, in locale.** [Laya](https://github.com/NandhaKishorM/laya) è un altro modello di decisione open source (Apache 2.0): legge la richiesta una volta sola e decide in pochi millisecondi sul tuo computer, senza rete.

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install laya==0.5.13
CLASSIFICATORE=laya python3 server.py
```

Al primo avvio Laya scarica i pesi da Hugging Face, alla revisione e con lo sha256 fissati in `config.json`.

### Come sono andati sulla stessa prova

Rifai la prova con `python3 prova/valuta.py`, con il server acceso. Con la demo pubblica di Simple Jev usa `PARALLELE=1`, per stare sotto il suo limite.


36 richieste di lavoro in italiano, 6 per compito, 9 con dati personali inventati. Nessun addestramento sui nostri esempi. Prova dell'08/12/2026.

| Classificatore | Compito giusto | Dati personali trovati | Tempo per decisione |
|---|---|---|---|
| `simplejev`: Simple Jev con Gemma 4 26B, demo pubblica | 36 su 36 | 9 su 9, nessun falso allarme | circa 1,3 s |
| `llm`: Qwen4 35B A3B via OpenRouter | 36 su 36 | 9 su 9, nessun falso allarme | circa 2 s |
| `laya`: laya-multilingual nel router, con il controllo fisso | 27 su 36 | 6 su 9, 2 falsi allarmi | circa 0,2 s |
| Laya multilingual da solo | 26 su 36 | 4 su 9 | 23 ms, 7 ms con laya-mlx su Mac |
| Laya di default (Vega, reader 0,8B) da solo | 18 su 36 | 4 su 9 | 89 ms |

Laya sbaglia anche con probabilità alte, fino a 0,98. Per questo il router parte con Simple Jev. Laya ha senso come primo filtro veloce dopo averlo addestrato sui tuoi esempi con `agent.fit`, che in questa prova non abbiamo usato. Non usarlo da solo per i dati personali.

## Cosa NON fa

- Non manda in produzione niente: è una demo da far girare in locale. Prima di metterlo davanti a un'azienda servono login, limiti di spesa e registro delle richieste.
- **I dati non restano in azienda.** In questa demo il classificatore passa dalla demo pubblica di Featherless e i modelli passano tutti da OpenRouter, Mistral compreso, quindi la regola sui dati personali è mostrata e non garantita. Per tenere i dati in casa il classificatore e il modello europeo devono girare sui server dell'azienda o in un cloud europeo con contratto: in `config.json` cambi i nomi dei modelli, nel server l'indirizzo.
- Le 36 richieste di prova le abbiamo scritte noi, chiare e senza allegati. Il 36 su 36 dice che il classificatore non sbaglia le richieste chiare, non quanto sbaglierà con le richieste vere dei tuoi colleghi.
- Il confronto dei costi vale per una richiesta. Su lavori lunghi la differenza cambia con la lunghezza delle risposte.
- Il calcolatore parte dalle ore medie dichiarate negli assessment pre-formazione di 27 aziende italiane (maggio-dicembre 2026, solo dati aggregati) e da ipotesi sui token. Sono ore dichiarate, non misurate. Mettici i numeri della tua azienda.

## Licenza

Apache 2.0. Vedi [LICENSE](LICENSE). I font Geist e Geist Mono in `public/fonts/` sono di Vercel, con licenza SIL Open Font License 1.1.
