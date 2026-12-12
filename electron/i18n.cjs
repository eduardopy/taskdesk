// The desktop app's own words (menus, dialogs, notifications, the start and setup pages) in the person's language.
// The page decides the language (web/i18n.ts: Settings › Language) and tells it through preload's setLanguage; main.cjs
// keeps it in prefs.json, so the start page shown before any server answers speaks it too. English source strings are
// the keys, as in web/i18n.ts; a key without German shows the English text. {name} marks are filled from `vars`.
// The German words follow the web's dictionary (web/i18n/de.ts): Aufgabe, Braucht dich, Arbeitet, Archiv, Später, …
// Pure apart from the current language; tested in i18n.test.cjs (placeholders, and every key the app uses has German).

const DE = {
  // Menus (main.cjs)
  File: 'Datei',
  Edit: 'Bearbeiten',
  Task: 'Aufgabe',
  Go: 'Gehe zu',
  View: 'Ansicht',
  Window: 'Fenster',
  Help: 'Hilfe',
  Dictation: 'Diktieren',
  'New Task': 'Neue Aufgabe',
  'Command Palette…': 'Befehlspalette …',
  'Settings…': 'Einstellungen …',
  'AI Models and Providers…': 'KI-Modelle und Anbieter …',
  'Connectors…': 'Konnektoren …',
  'Your Computer…': 'Dein Computer …',
  "I'm Closing My Computer…": 'Ich klappe meinen Computer zu …',
  'Change Server…': 'Server wechseln …',
  'Set Up a New Server…': 'Neuen Server einrichten …',
  'Ask Again for Every Task': 'Bei jeder Aufgabe wieder fragen',
  'This computer: {state}': 'Dieser Computer: {state}',
  connected: 'verbunden',
  'waiting for your OK in Settings › Your computer': 'wartet auf dein OK unter Einstellungen › Dein Computer',
  'connecting…': 'verbindet …',
  offline: 'offline',
  Exit: 'Beenden',
  Quit: 'Beenden',
  'Update Now ({key})': 'Jetzt aktualisieren ({key})',
  'Restart to Update to {version} ({key})': 'Neu starten für {version} ({key})',
  'Restart to Update ({key})': 'Zum Aktualisieren neu starten ({key})',
  'Checking for Updates…': 'Suche nach Updates …',
  'Downloading {version}…': 'Lade {version} …',
  'Downloading…': 'Lädt …',
  'Download Taskdesk {version}… ({key})': 'Taskdesk {version} laden … ({key})',
  'Download Taskdesk… ({key})': 'Taskdesk laden … ({key})',
  'Keyboard Shortcuts': 'Tastenkürzel',
  'New Private Task (Only This Computer)…': 'Neue private Aufgabe (nur dieser Computer) …',
  'Write a Reply': 'Antwort schreiben',
  'Ask a Question': 'Frage stellen',
  'Remind Me…': 'Erinnern …',
  'Remove Reminder': 'Erinnerung entfernen',
  'Archive / Unarchive': 'Archivieren / Zurückholen',
  'Stop Agent': 'Agent stoppen',
  'End Workflow': 'Workflow beenden',
  'Rewind…': 'Zurückspulen …',
  'Model…': 'Modell …',
  'Run On…': 'Ausführen auf …',
  'Open a Link…': 'Link öffnen …',
  'Terminal in Task Folder': 'Terminal im Aufgabenordner',
  'Rename…': 'Umbenennen …',
  'Needs You': 'Braucht dich',
  Working: 'Arbeitet',
  Archive: 'Archiv',
  Later: 'Später',
  Scheduled: 'Geplant',
  'Next Task': 'Nächste Aufgabe',
  'Previous Task': 'Vorherige Aufgabe',
  'Search Tasks': 'Aufgaben suchen',
  'To-dos': 'To-dos',
  'Details Panel': 'Detailbereich',
  Preview: 'Vorschau',
  'Private Sessions (Only This Computer)': 'Private Sitzungen (nur dieser Computer)',
  'Report a Bug…': 'Fehler melden …',
  'Taskdesk · Private': 'Taskdesk · Privat',
  // Electron's own items, named only outside English (role() in main.cjs)
  'About Taskdesk': 'Über Taskdesk',
  'Hide Taskdesk': 'Taskdesk ausblenden',
  'Hide Others': 'Andere ausblenden',
  'Quit Taskdesk': 'Taskdesk beenden',
  Undo: 'Rückgängig',
  Redo: 'Wiederholen',
  Cut: 'Ausschneiden',
  Copy: 'Kopieren',
  Paste: 'Einfügen',
  'Paste and Match Style': 'Einfügen und Stil anpassen',
  Delete: 'Löschen',
  'Select All': 'Alles auswählen',
  Reload: 'Neu laden',
  'Toggle Developer Tools': 'Entwicklerwerkzeuge ein/aus',
  'Actual Size': 'Originalgröße',
  'Zoom In': 'Vergrößern',
  'Zoom Out': 'Verkleinern',
  Minimize: 'Minimieren',
  Zoom: 'Zoomen',
  'Bring All to Front': 'Alle nach vorne bringen',
  'Close Window': 'Fenster schließen',

  // View › Dictation (dictation.cjs)
  'Hold fn / 🌐 to Dictate': 'fn / 🌐 gedrückt halten zum Diktieren',
  'Extra Dictation Key': 'Zusätzliche Diktiertaste',
  None: 'Keine',
  'Right Option (⌥)': 'Rechte Wahltaste (⌥)',
  'Right Command (⌘)': 'Rechte Befehlstaste (⌘)',
  'Right Control (⌃)': 'Rechte Control-Taste (⌃)',
  'Dictation key 🎤 (Logitech)': 'Diktiertaste 🎤 (Logitech)',
  'Set Key… (press it)': 'Taste festlegen … (drück sie)',
  Microphone: 'Mikrofon',
  // The dictation bar when the microphone does not start (dictation.cjs micText; the same German as web/i18n/de/voice.ts)
  'No microphone found. Connect one and try again.': 'Kein Mikrofon gefunden. Schließ eines an und versuch es noch einmal.',
  'The microphone is in use or not working. Close other apps that use it and try again.': 'Das Mikrofon ist belegt oder funktioniert nicht. Schließ andere Apps, die es nutzen, und versuch es noch einmal.',
  'The microphone did not start. Check that it is connected and try again.': 'Das Mikrofon startet nicht. Prüf, ob es angeschlossen ist, und versuch es noch einmal.',
  'The microphone is blocked. Turn it on in Windows Settings › Privacy & security › Microphone.': 'Das Mikrofon ist blockiert. Schalte es in den Windows-Einstellungen › Datenschutz und Sicherheit › Mikrofon ein.',
  'The microphone is blocked. Allow Taskdesk in System Settings › Privacy & Security › Microphone.': 'Das Mikrofon ist blockiert. Erlaube Taskdesk in Systemeinstellungen › Datenschutz & Sicherheit › Mikrofon.',
  "The microphone is blocked. Check your system's privacy and sound settings.": 'Das Mikrofon ist blockiert. Prüf die Datenschutz- und Toneinstellungen deines Systems.',
  'Automatic (built-in, not AirPods)': 'Automatisch (eingebautes, nicht AirPods)',
  'System Default': 'Systemstandard',
  '(not connected)': '(nicht verbunden)',
  'Voice input is off (Settings › Behavior)': 'Spracheingabe ist aus (Einstellungen › Verhalten)',
  'Hold fn to dictate: allow Input Monitoring…': 'fn halten zum Diktieren: Eingabeüberwachung erlauben …',
  'Start / Stop Dictation': 'Diktieren starten / stoppen',

  // Dialogs and notifications (main.cjs, computeragent.cjs, serverversion.cjs)
  OK: 'OK',
  Cancel: 'Abbrechen',
  'Not now': 'Nicht jetzt',
  'Chrome cannot open this approval page': 'Chrome kann diese Freigabeseite nicht öffnen',
  'Chrome’s Secure DNS uses a public resolver that does not know tailnet names. In Chrome › Settings › Privacy and security › Use secure DNS, pick “OS default”.':
    'Das sichere DNS von Chrome nutzt einen öffentlichen Resolver, der Tailnet-Namen nicht kennt. Wähle in Chrome › Einstellungen › Datenschutz und Sicherheit › Sicheres DNS verwenden „Betriebssystem-Standard“.',
  'This is not a join code. It starts with taskdesk://join.': 'Das ist kein Beitrittscode. Er beginnt mit taskdesk://join.',
  'Copy the command': 'Befehl kopieren',
  'The download stopped. It tries again by itself within 5 minutes.': 'Der Download wurde unterbrochen. Er versucht es innerhalb von 5 Minuten von selbst erneut.',
  'Could not reach GitHub. It checks again by itself within 5 minutes.': 'GitHub ist nicht erreichbar. Innerhalb von 5 Minuten wird von selbst erneut geprüft.',
  'Could not reach GitHub for the newest version.': 'GitHub ist für die neueste Version nicht erreichbar.',
  'Could not start the update.': 'Das Update konnte nicht starten.',
  'Taskdesk asks': 'Taskdesk fragt',
  'Run on this computer?': 'Auf diesem Computer ausführen?',
  'Allow for this task': 'Für diese Aufgabe erlauben',
  'Don’t allow': 'Nicht erlauben',
  'A Taskdesk agent wants to start an agent session on this computer.': 'Ein Taskdesk-Agent möchte auf diesem Computer eine Agent-Sitzung starten.',
  'A Taskdesk agent wants to use the apps on this computer in the background (Cua Driver) on this computer.':
    'Ein Taskdesk-Agent möchte die Apps auf diesem Computer im Hintergrund nutzen (Cua Driver).',
  'A Taskdesk agent wants to run a step on this computer.': 'Ein Taskdesk-Agent möchte auf diesem Computer einen Schritt ausführen.',
  'A Taskdesk agent wants to use a file on this computer.': 'Ein Taskdesk-Agent möchte auf diesem Computer eine Datei nutzen.',
  'A Taskdesk agent wants to run a command on this computer.': 'Ein Taskdesk-Agent möchte auf diesem Computer einen Befehl ausführen.',
  'Task: {title}': 'Aufgabe: {title}',
  unknown: 'unbekannt',
  'A yes counts for this task for {hours} hours.': 'Ein Ja gilt für diese Aufgabe {hours} Stunden lang.',
  'You started this in Taskdesk.': 'Das hast du in Taskdesk gestartet.',
  '(1 more line)': '(1 weitere Zeile)',
  '({n} more lines)': '({n} weitere Zeilen)',
  'Show the command': 'Befehl zeigen',
  'The command': 'Der Befehl',
  Back: 'Zurück',
  'Taskdesk wants to see what is on this computer for “Import from your computer”: only names and counts, nothing is copied yet.':
    'Taskdesk möchte für „Von deinem Computer importieren“ nachsehen, was auf diesem Computer ist: nur Namen und Anzahlen, noch wird nichts kopiert.',
  'Taskdesk wants to copy what you ticked in “Import from your computer” to your server.':
    'Taskdesk möchte das, was du in „Von deinem Computer importieren“ angehakt hast, auf deinen Server kopieren.',
  'Join the Taskdesk server at {host}?': 'Dem Taskdesk-Server unter {host} beitreten?',
  "This computer joins that server's Taskdesk network, and Taskdesk opens on it instead of {current}.":
    'Dieser Computer tritt dem Taskdesk-Netzwerk dieses Servers bei, und Taskdesk öffnet sich dort statt auf {current}.',
  "This computer joins that server's Taskdesk network, and Taskdesk opens on it.":
    'Dieser Computer tritt dem Taskdesk-Netzwerk dieses Servers bei, und Taskdesk öffnet sich dort.',
  'Only join a server you set up yourself, with a code you made in Settings › Taskdesk network or a setup you started.':
    'Tritt nur einem Server bei, den du selbst eingerichtet hast, mit einem Code aus Einstellungen › Taskdesk-Netzwerk oder einer Einrichtung, die du gestartet hast.',
  'Join {host}': '{host} beitreten',
  'Paste the join code of your Taskdesk server (taskdesk://join?…): the one its setup gave you, or a new one from Settings › Taskdesk network. Taskdesk starts again on it. On a tailnet, the server’s https address works too.':
    'Füge den Beitrittscode deines Taskdesk-Servers ein (taskdesk://join?…): den aus seiner Einrichtung oder einen neuen aus Einstellungen › Taskdesk-Netzwerk. Taskdesk startet dann neu darauf. In einem Tailnet geht auch die https-Adresse des Servers.',
  // Install Taskdesk (install.cjs)
  'Install Taskdesk': 'Taskdesk installieren',
  'Taskdesk goes into your Applications folder, starts at login and updates itself.':
    'Taskdesk kommt in deinen Programme-Ordner, startet bei der Anmeldung und aktualisiert sich selbst.',
  'Install and open': 'Installieren und öffnen',
  'Installing Taskdesk…': 'Taskdesk wird installiert …',
  'Taskdesk opens again from your Applications folder in a moment.': 'Taskdesk öffnet sich gleich wieder aus deinem Programme-Ordner.',
  'Taskdesk could not be installed': 'Taskdesk konnte nicht installiert werden',
  'macOS did not allow the move.': 'macOS hat das Verschieben nicht erlaubt.',
  'Drag Taskdesk into your Applications folder instead, then open it from there.':
    'Zieh Taskdesk stattdessen in deinen Programme-Ordner und öffne es dort.',
  'Try again': 'Nochmal versuchen',
  'Taskdesk is already open': 'Taskdesk ist schon offen',
  'Quit it and install the new one?': 'Beenden und das neue installieren?',
  'Quit and install': 'Beenden und installieren',
  'Your Mac may ask for your password.': 'Dein Mac fragt evtl. nach deinem Passwort.',
  'Moving to Applications…': 'Wird in „Programme“ verschoben …',
  'Open Taskdesk from here this time': 'Taskdesk diesmal von hier öffnen',
  'Taskdesk {version} is out': 'Taskdesk {version} ist da',
  "Your system's updates install it ({command}). Click for the release notes.":
    'Die Updates deines Systems installieren es ({command}). Klicke für die Versionshinweise.',
  'The Taskdesk service on this computer runs an older version than this app.': 'Der Taskdesk-Dienst auf diesem Computer läuft mit einer älteren Version als diese App.',
  'Its automatic update did not run. Taskdesk › Update Now (⇧U) fetches the newest version.':
    'Sein automatisches Update ist nicht gelaufen. Taskdesk › Jetzt aktualisieren (⇧U) holt die neueste Version.',
  'This server runs an older Taskdesk than this app.': 'Dieser Server läuft mit einem älteren Taskdesk als diese App.',
  'The app shows what the server runs, so new features and texts appear only after the server is updated. Admins: Settings › General › Server updates › Update now (⇧U). A server without that section updates once with this command as root (it also sets up automatic updates):':
    'Die App zeigt, was auf dem Server läuft, also erscheinen neue Funktionen und Texte erst nach dem Update des Servers. Admins: Einstellungen › Allgemein › Server-Updates › Jetzt aktualisieren (⇧U). Ein Server ohne diesen Bereich aktualisiert sich einmal mit diesem Befehl als root (er richtet auch automatische Updates ein):',

  // The start page (connect.cjs)
  'Connecting to Taskdesk…': 'Verbinde mit Taskdesk …',
  'Starting Taskdesk…': 'Taskdesk startet …',
  'The Taskdesk service on this computer is not up yet. This is normal right after you log in or on the first start.':
    'Der Taskdesk-Dienst auf diesem Computer läuft noch nicht. Das ist direkt nach der Anmeldung oder beim ersten Start normal.',
  'Connect to your Taskdesk server': 'Mit deinem Taskdesk-Server verbinden',
  'Paste the join code your server’s setup gave you (taskdesk://join?…). A new one: Settings › Taskdesk network on a device that is in already, or sudo taskdesk-join on the server. No server yet? Set one up below.':
    'Füge den Beitrittscode aus der Einrichtung deines Servers ein (taskdesk://join?…). Einen neuen gibt es unter Einstellungen › Taskdesk-Netzwerk auf einem Gerät, das schon drin ist, oder mit sudo taskdesk-join auf dem Server. Noch kein Server? Richte unten einen ein.',
  'Can’t reach the Taskdesk server': 'Taskdesk-Server nicht erreichbar',
  'Your network is on, but the server does not answer over the Taskdesk network. Your tasks keep running on the server.':
    'Dein Netzwerk ist an, aber der Server antwortet nicht über das Taskdesk-Netzwerk. Deine Aufgaben laufen auf dem Server weiter.',
  'Joining the Taskdesk network…': 'Trete dem Taskdesk-Netzwerk bei …',
  'This computer is joining your server’s network. This takes a few seconds.': 'Dieser Computer tritt dem Netzwerk deines Servers bei. Das dauert ein paar Sekunden.',
  'You are offline': 'Du bist offline',
  'Taskdesk connects again by itself when your network is back. Your tasks keep running on the server.':
    'Taskdesk verbindet sich von selbst wieder, sobald dein Netzwerk zurück ist. Deine Aufgaben laufen auf dem Server weiter.',
  'Your network is on, but the server does not answer. Check that Tailscale (or your VPN) is connected. Your tasks keep running on the server.':
    'Dein Netzwerk ist an, aber der Server antwortet nicht. Prüfe, ob Tailscale (oder dein VPN) verbunden ist. Deine Aufgaben laufen auf dem Server weiter.',
  'The Taskdesk server has a problem': 'Der Taskdesk-Server hat ein Problem',
  'It answered with an error. It is probably restarting after an update.': 'Er hat mit einem Fehler geantwortet. Wahrscheinlich startet er nach einem Update neu.',
  'The Taskdesk service on this computer is starting. The first start can take up to a minute.': 'Der Taskdesk-Dienst auf diesem Computer startet. Der erste Start kann bis zu einer Minute dauern.',
  'Taskdesk connects again by itself. Your tasks keep running on the server.': 'Taskdesk verbindet sich von selbst wieder. Deine Aufgaben laufen auf dem Server weiter.',
  'Retry now': 'Jetzt erneut versuchen',
  'Tasks on this Mac don’t need the server.': 'Aufgaben auf diesem Mac brauchen den Server nicht.',
  'Use this Mac': 'Diesen Mac nutzen',
  'Join code of your Taskdesk server': 'Beitrittscode deines Taskdesk-Servers',
  'The join code from your server’s setup. On a tailnet, the server’s https address works too.':
    'Der Beitrittscode aus der Einrichtung deines Servers. In einem Tailnet geht auch die https-Adresse des Servers.',
  Connect: 'Verbinden',
  'No server yet? One with any cloud provider sets itself up, no SSH needed.': 'Noch kein Server? Einer bei einem beliebigen Cloud-Anbieter richtet sich selbst ein, ganz ohne SSH.',
  'Set up a new server': 'Neuen Server einrichten',
  'Back to your server setup': 'Zurück zur Einrichtung deines Servers',
  'Connect to another server, or join one with a code': 'Mit einem anderen Server verbinden oder einem per Code beitreten',
  'Change server': 'Server wechseln',
  'Taskdesk runs on a server already? Connect to it with its address or a join code.': 'Taskdesk läuft schon auf einem Server? Verbinde dich mit seiner Adresse oder einem Beitrittscode.',
  'Connect to a server instead': 'Stattdessen mit einem Server verbinden',
  'Still stuck?': 'Hängt es immer noch?',
  'Restart the service in Terminal:': 'Starte den Dienst im Terminal neu:',
  works: 'geht',
  fails: 'geht nicht',
  'not checked': 'nicht geprüft',
  'Starting…': 'Startet …',
  'Connecting…': 'Verbinde …',
  'Trying again in {n} s': 'Neuer Versuch in {n} s',
  'attempt {n}': 'Versuch {n}',

  // The network check (netcheck.cjs)
  Network: 'Netzwerk',
  'Live connection lost': 'Live-Verbindung verloren',
  'No internet': 'Kein Internet',
  'DNS does not work': 'DNS funktioniert nicht',
  'This Wi-Fi wants you to sign in': 'Dieses WLAN möchte, dass du dich anmeldest',
  'The server answers; the live connection comes back by itself.': 'Der Server antwortet; die Live-Verbindung kommt von selbst zurück.',
  'No network is connected.': 'Kein Netzwerk verbunden.',
  'You are on a network, but it does not reach the internet.': 'Du bist in einem Netzwerk, aber es erreicht das Internet nicht.',
  'The internet answers, but names do not resolve. Try another network or DNS server.': 'Das Internet antwortet, aber Namen werden nicht aufgelöst. Versuch ein anderes Netzwerk oder einen anderen DNS-Server.',
  'Open a web page in your browser to sign in to this network.': 'Öffne eine Webseite in deinem Browser, um dich bei diesem Netzwerk anzumelden.',
  'Tailscale is off on this computer': 'Tailscale ist auf diesem Computer aus',
  'The server is on your tailnet. Turn Tailscale on and Taskdesk connects by itself.': 'Der Server ist in deinem Tailnet. Schalte Tailscale ein, dann verbindet sich Taskdesk von selbst.',
  'The server does not answer over the Taskdesk network': 'Der Server antwortet nicht über das Taskdesk-Netzwerk',
  'The app’s network helper runs, but finds no way to the server. The server may be down, or its port 443 blocked from outside.':
    'Der Netzwerk-Helfer der App läuft, findet aber keinen Weg zum Server. Der Server ist vielleicht aus, oder sein Port 443 ist von außen gesperrt.',
  'The server’s name does not resolve': 'Der Name des Servers wird nicht aufgelöst',
  'Check the server address, or that Tailscale (or your VPN) is connected.': 'Prüfe die Server-Adresse oder ob Tailscale (oder dein VPN) verbunden ist.',
  'The server does not answer': 'Der Server antwortet nicht',
  'There is no route to it: Tailscale or the VPN is not connected, or the server is down.': 'Es gibt keinen Weg zu ihm: Tailscale oder das VPN ist nicht verbunden, oder der Server ist aus.',
  'The server refuses the connection': 'Der Server lehnt die Verbindung ab',
  'The machine is up, but Taskdesk is not running on it.': 'Die Maschine läuft, aber Taskdesk läuft nicht darauf.',
  'Secure connection to the server failed': 'Sichere Verbindung zum Server fehlgeschlagen',
  'Its certificate is not valid for this address.': 'Sein Zertifikat gilt nicht für diese Adresse.',
  'The server has a problem': 'Der Server hat ein Problem',
  'It answered with an error; it is probably restarting after an update.': 'Er hat mit einem Fehler geantwortet; wahrscheinlich startet er nach einem Update neu.',
  'The Taskdesk network is not running': 'Das Taskdesk-Netzwerk läuft nicht',
  'The app’s network helper did not start. Quit and open Taskdesk again.': 'Der Netzwerk-Helfer der App ist nicht gestartet. Beende Taskdesk und öffne es erneut.',
  'Your internet works, but the server does not answer.': 'Dein Internet geht, aber der Server antwortet nicht.',

  // The setup page (setuppage.cjs)
  'Taskdesk · Set up a new server': 'Taskdesk · Neuen Server einrichten',
  'Taskdesk installs itself on a new Ubuntu 24.04 machine with any cloud provider (4 vCPU and 8 GB recommended). This page shows the install and joins your computer when it is done. No SSH needed.':
    'Taskdesk installiert sich selbst auf einer neuen Ubuntu-24.04-Maschine bei einem beliebigen Cloud-Anbieter (4 vCPU und 8 GB empfohlen). Diese Seite zeigt die Installation und verbindet deinen Computer, wenn sie fertig ist. Kein SSH nötig.',
  'Create my server': 'Meinen Server erstellen',
  'Create the machine at Hetzner, DigitalOcean, Vultr or Akamai, or set up a Hostinger VPS, with an API token (C)':
    'Die Maschine bei Hetzner, DigitalOcean, Vultr oder Akamai erstellen oder einen Hostinger-VPS einrichten, mit einem API-Token (C)',
  'with an API token of your cloud provider': 'mit einem API-Token deines Cloud-Anbieters',
  'Make a setup token and paste the user data into your provider yourself (N)':
    'Einrichtungs-Token erstellen und die User Data selbst bei deinem Anbieter einfügen (N)',
  'any provider: you paste a few lines into the machine’s user data': 'jeder Anbieter: du fügst ein paar Zeilen in die User Data der Maschine ein',
  'Make a setup token': 'Einrichtungs-Token erstellen',
  'Made one already, on the website or another computer? Paste it:': 'Schon eins erstellt, auf der Website oder einem anderen Computer? Füge es ein:',
  'tdc1_… or https://taskdesk.dev/setup/#tdc1_…': 'tdc1_… oder https://taskdesk.dev/setup/#tdc1_…',
  'Setup token': 'Einrichtungs-Token',
  Watch: 'Verfolgen',
  'Your join code': 'Dein Beitrittscode',
  'Join now': 'Jetzt beitreten',
  'It works once, for one computer. For your phone: after the join, open Settings › Taskdesk network › Add a phone and scan that code.':
    'Er funktioniert einmal, für einen Computer. Für dein Handy: Öffne nach dem Beitritt Einstellungen › Taskdesk-Netzwerk › Handy hinzufügen und scanne diesen Code.',
  'Reachable from the internet': 'Aus dem Internet erreichbar',
  '443/tcp (network and certificate)': '443/tcp (Netzwerk und Zertifikat)',
  '3478/udp (direct connections)': '3478/udp (direkte Verbindungen)',
  'What the server logged': 'Was der Server protokolliert hat',
  'Copy for my agent': 'Für meinen Agenten kopieren',
  'Copy the problem as a prompt for Claude Code or Codex (A)': 'Das Problem als Prompt für Claude Code oder Codex kopieren (A)',
  'Copied': 'Kopiert',
  'User data for your new server': 'User Data für deinen neuen Server',
  'Paste it into the user data (or “initialization script”, “cloud-init”) field when you create the machine. Most providers take the cloud-config; use the script where only a shell script fits.':
    'Füge sie beim Erstellen der Maschine in das Feld für User Data (oder „Initialisierungsskript“, „cloud-init“) ein. Die meisten Anbieter nehmen die cloud-config; nimm das Skript, wo nur ein Shell-Skript passt.',
  Script: 'Skript',
  'Copy user data': 'User Data kopieren',
  'Watch on another device': 'Auf einem anderen Gerät verfolgen',
  'The setup page on the website shows the same. The token is in the part after #, which no server ever sees.':
    'Die Einrichtungsseite auf der Website zeigt dasselbe. Das Token steht im Teil nach #, den nie ein Server sieht.',
  'Copy the link': 'Link kopieren',
  'Stop watching': 'Nicht mehr verfolgen',
  'Server {where}': 'Server {where}',
  reachable: 'erreichbar',
  'not reachable': 'nicht erreichbar',
  checking: 'wird geprüft',
  'Open {ports} in the firewall in front of the server ({name}):': 'Öffne {ports} in der Firewall vor dem Server ({name}):',
  'Joining…': 'Trete bei …',
  'valid until {time}': 'gültig bis {time}',
  // The tour's server setup (setupclaim.cjs createSteps and CREATE, through main.cjs tourSetupModel)
  'The page has Ubuntu 24.04 and {plan} picked already. Choose a region near you.': 'Auf der Seite sind Ubuntu 24.04 und {plan} schon ausgewählt. Wähl eine Region in deiner Nähe.',
  'Pick Ubuntu 24.04, {size}, and a region near you.': 'Wähl Ubuntu 24.04 und {size}, dazu eine Region in deiner Nähe.',
  '4 vCPU and 8 GB memory': '4 vCPU und 8 GB Arbeitsspeicher',
  'Create the server with a password, or your SSH key if you have one.': 'Erstell den Server mit einem Passwort oder deinem SSH-Schlüssel, falls du einen hast.',
  'Once it runs, open the server’s browser terminal (console) and paste the one line there (it is on your clipboard).': 'Sobald er läuft, öffne das Browser-Terminal des Servers (Konsole) und füge dort die eine Zeile ein (sie ist in deiner Zwischenablage).',
  'Paste the user data into its “user data”, “cloud-init” or “startup script” field (it is on your clipboard).': 'Füge die User Data in sein Feld „user data“, „cloud-init“ oder „startup script“ ein (sie sind in deiner Zwischenablage).',
  '{field}: paste the script (it is on your clipboard).': '{field}: Füge das Skript ein (es ist in deiner Zwischenablage).',
  '{field}: paste the user data (it is on your clipboard).': '{field}: Füge die User Data ein (sie sind in deiner Zwischenablage).',
  'Pick a password, or your SSH key if you have one, then create the server. You never need to sign in to it.': 'Wähl ein Passwort oder deinen SSH-Schlüssel, falls du einen hast, und erstell dann den Server. Anmelden musst du dich dort nie.',
  'Its firewall must let in {ports}: {name}’s fix shows here if the check finds them closed.': 'Seine Firewall muss {ports} durchlassen. Findet die Prüfung sie zu, zeigt sich hier der Fix für {name}.',
  'A firewall in front of it must let in {ports} from anywhere.': 'Eine Firewall davor muss {ports} von überall durchlassen.',
  '443/tcp, 8444/tcp, 3478/udp and 41642/udp': '443/tcp, 8444/tcp, 3478/udp und 41642/udp',
  'Other provider': 'Anderer Anbieter',
  'North America, Europe, Asia and Australia': 'Nordamerika, Europa, Asien und Australien',
  'Data centers worldwide': 'Rechenzentren weltweit',
  'AWS regions worldwide': 'AWS-Regionen weltweit',
  'Google Cloud regions worldwide': 'Google-Cloud-Regionen weltweit',
  'US, Europe and Singapore': 'USA, Europa und Singapur',
  'Paris, Amsterdam and Warsaw': 'Paris, Amsterdam und Warschau',
  'North America, Europe and Asia-Pacific': 'Nordamerika, Europa und Asien-Pazifik',
  'US and Europe': 'USA und Europa',
  'US, Europe, Asia and Australia': 'USA, Europa, Asien und Australien',
  'US, Europe, Asia and South America': 'USA, Europa, Asien und Südamerika',
  'Any Ubuntu 24.04 machine': 'Jeder Rechner mit Ubuntu 24.04',
};

const DICTS = { en: {}, de: DE };

/** The language codes the app knows; anything else is English. */
const langOf = (v) => (v === 'de' ? 'de' : 'en');

/** The text of `key` in `lang` with its {marks} filled from `vars` (a missing mark stays as it is). Pure. */
function tr(lang, key, vars) {
  const raw = (lang !== 'en' && DICTS[langOf(lang)][key]) || key;
  if (!vars) return raw;
  return raw.replace(/\{(\w+)\}/g, (m, name) => (name in vars ? String(vars[name]) : m));
}

let current = 'en';
/** Sets the app's language; true when it changed (main.cjs then builds the menu again). */
function setLang(lang) {
  const next = langOf(lang);
  if (next === current) return false;
  current = next;
  return true;
}
const getLang = () => current;
/** The text in the app's current language. */
const t = (key, vars) => tr(current, key, vars);

/** Text for the start and setup pages' HTML. */
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

module.exports = { DE, DICTS, langOf, tr, t, setLang, getLang, esc };
