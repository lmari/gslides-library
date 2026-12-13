# gslides-library

Cerca una slide nei testi e nelle note di più presentazioni Google Slides, visualizzala come immagine statica e aprila nell’editor originale. Applicazione statica in italiano, senza backend, modelli di linguaggio o miniature salvate.

## Avvio locale

Con Python 3 e Git installati, esegui

```sh
git clone https://github.com/lmari/gslides-library.git
cd gslides-library
python3 -m http.server 8000 --bind 127.0.0.1
```

Apri [localhost:8000](http://localhost:8000). Non occorrono npm o una compilazione. Serve una connessione a Internet.

## Google Cloud · una volta sola

1. Nella [console](https://console.cloud.google.com/) scegli o crea il progetto. Abilita Google Drive API e Google Slides API nella libreria delle API.
2. Configura **Branding** in Google Auth Platform, poi apri [Audience](https://console.cloud.google.com/auth/audience) nello stesso progetto del client OAuth. Se **User type** è **External** e **Publishing status** è **Testing**, abilita il tuo account anche se sei il proprietario del progetto.
   - Scorri fino a **Test users** e seleziona **+ Add users**.
   - Inserisci l’indirizzo dell’account Google che userai per accedere a Drive e premi **Save**.
   - Verifica che l’indirizzo compaia nell’elenco e scegli lo stesso account quando premi **Connetti Drive**.
3. In Data Access aggiungi gli ambiti seguenti, con prefisso `https://www.googleapis.com/auth/`.
   - `drive.metadata.readonly` per elencare cartelle e file.
   - `presentations.readonly` per leggere le presentazioni.
   - `drive.file` per creare e aggiornare il file dell’indice.
4. In Clients crea un client OAuth di tipo Applicazione web con origine JavaScript autorizzata `http://localhost:8000`. Se usi GitHub Pages aggiungi anche l’origine HTTPS del sito senza percorso. Puoi usare Pages servendo la radice di main. Usa solo origini che controlli.
5. Incolla nell’app il solo ID client che termina in `.apps.googleusercontent.com`. Non inserire mai un client secret. Premi **Connetti Drive** e concedi tutti e tre gli ambiti. Se il popup è bloccato abilitalo per il sito.

### Accesso bloccato al primo collegamento

Se Google mostra “Access blocked: gslides-library has not completed the Google verification process” con `403 access_denied`, confronta l’indirizzo mostrato nella pagina di errore con l’elenco **Test users** del progetto. Se manca, aggiungilo come indicato al punto 2 e riprova **Connetti Drive**. Per questa prova puoi lasciare l’app in modalità **Testing** senza pubblicarla né richiedere la verifica di Google.

## Prima ricerca

Incolla in Impostazioni gli URL delle cartelle Drive, uno per riga. Per una prova scegli una cartella piccola e disabilita le sottocartelle. Le esclusioni accettano URL o ID. Dopo la connessione trovi **Aggiorna indice** e **Disconnetti** in **Impostazioni**. Premi **Aggiorna indice** e lascia aperta la pagina. La barra indica prima la scansione delle cartelle, poi la percentuale di deck elaborati (inclusi quelli invariati), infine il salvataggio su Drive. La scansione riguarda le presentazioni native, ignora i collegamenti e non modifica gli originali.

Cerca parole in qualsiasi ordine oppure una frase fra virgolette. Scegli tutte le parole o almeno una. La ricerca ignora le maiuscole e trova anche parti di parole. Il filtro cartella indica la cartella diretta. Usa ↑ e ↓ per scorrere i risultati, Precedente e Successiva per esplorare il deck. L’anteprima mostra la slide intera senza animazioni. Google Slides genera un PNG su richiesta solo per la slide selezionata. L’app non salva immagini o URL nell’indice. In caso di problemi usa il link diretto. Testo nelle immagini e OCR non sono inclusi.

## Dati e aggiornamenti

L’app crea nella radice di Il mio Drive un file `gslides-library.index.json` con configurazione, data e presentazioni. Ogni presentazione contiene id, nome, percorso, versione e slide con id, numero, testo e note. La casella Note controlla solo la ricerca e la visualizzazione. L’indice contiene anche le note private. Evita di condividerlo o pubblicarlo su GitHub.

Lo stesso progetto OAuth ritrova il file tramite una proprietà privata di Drive. A ogni connessione legge l’indice esistente. Aggiorna indice rilegge solo i deck nuovi o cambiati, richiede conferma per le rimozioni dall’indice e salva dopo la scansione completa. Se una radice è stata eliminata toglila dalle impostazioni. Evita aggiornamenti simultanei. Con una sessione scaduta disconnettiti, riconnettiti e ripeti. Solo l’ID client viene memorizzato nel localStorage. Disconnetti chiude la sessione dell’app senza disconnettere Google.

## Verifica

Con Node.js 22 o successivo esegui `node --test test.mjs`. I test simulano Drive. Per una verifica reale aggiorna due volte, aggiungi un deck di prova, modificalo e spostalo fuori dalla cartella, aggiornando dopo ogni operazione.

Licenza MPL 2.0. Vedi LICENSE.

## Elenco per presentazione

Apri un deck con un clic sul nome o con Invio. Il contatore indica quante slide corrispondono alla ricerca rispetto al totale. Un solo deck o una ricerca con al massimo 60 risultati si apre automaticamente. Le frecce ↑ e ↓ aprono anche i deck chiusi scorrendo i risultati.

Ogni riga mostra numero e titolo del segnaposto Google Slides. In assenza di titolo compare in corsivo un estratto della prima riga di testo disponibile. Se usavi già l’app, premi **Aggiorna indice** una volta per acquisire i titoli anche dai deck invariati. Gli aggiornamenti successivi tornano incrementali.
