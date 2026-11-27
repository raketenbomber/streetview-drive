# StreetView Drive – Virtueller Fahrsimulator mit Mapillary

Route eingeben, berechnen lassen und anschließend automatisch und möglichst flüssig in echten Straßenaufnahmen abfahren – mit Kamera in Fahrtrichtung, weichen Kurven, synchroner Karte, Live-Fortschritt und Zeitraffer.

Die Bilder kommen von **[Mapillary](https://www.mapillary.com/)** (kostenlos, nur ein Client-Token nötig). Routing, Ortssuche und Karte nutzen freie **OpenStreetMap**-Dienste – **kein Google-Konto, keine Kreditkarte**. Google Street View lässt sich optional weiterhin als Bildquelle verwenden.

- **Routenplanung:** Start, Ziel, beliebig viele Zwischenziele (verschieben, löschen, umkehren), Ortsvorschläge
- **Routenübersicht:** Strecke, Fahrzeit, Zwischenziele, Bildabdeckung, Route und Mapillary-Abdeckung auf der Karte
- **Virtuelle Fahrt:** eigene Playback Engine mit Überblendung zwischen Aufnahmen, Kamera-Vorausschau in Kurven, realistischem Tempo
- **Steuerung:** Play/Pause, Sprünge, Seek per Klick auf den Fortschrittsbalken, Zwischenziel-Marker, 0,25x–4x, manuelle Kamera, Tastatur
- **Import:** GPX-Dateien und Google-Maps-Routenlinks
- **Demo-Modus:** komplette Oberfläche mit simulierten Daten – ohne Token

Technik: React 19, TypeScript (strict), Vite, CSS Modules, WebGL 2, MapLibre GL. Dienste: Mapillary Graph API v4, OSRM, Photon, OpenFreeMap (optional: Google Maps Platform).

---

## Inhalt

1. [Schnellstart (Windows)](#1-schnellstart-windows)
2. [Mapillary-Token besorgen](#2-mapillary-token-besorgen)
3. [Verwendete Dienste](#3-verwendete-dienste)
4. [Environment Variables](#4-environment-variables)
5. [Befehle: Entwicklung, Build, Tests](#5-befehle-entwicklung-build-tests)
6. [Bedienung](#6-bedienung)
7. [So funktioniert die virtuelle Fahrt](#7-so-funktioniert-die-virtuelle-fahrt)
8. [Kosten, Limits und Nutzungsbedingungen](#8-kosten-limits-und-nutzungsbedingungen)
9. [Projektstruktur](#9-projektstruktur)
10. [Troubleshooting](#10-troubleshooting)
11. [Optional: Google Street View statt Mapillary](#11-optional-google-street-view-statt-mapillary)

---

## 1. Schnellstart (Windows)

Voraussetzung: [Node.js](https://nodejs.org/) **20 oder neuer** (getestet mit Node 24).

```powershell
# im Projektordner
npm install
copy .env.example .env
# .env öffnen und MAPILLARY_ACCESS_TOKEN eintragen (siehe Abschnitt 2)
npm run dev
```

Danach <http://localhost:5173> im Browser öffnen.

Ohne Token startet ein Einrichtungsbildschirm. Dort lässt sich der Token alternativ direkt einfügen (nur in diesem Browser gespeichert) oder über **„Demo ohne Token ansehen“** (bzw. <http://localhost:5173/?demo>) die gesamte Oberfläche mit simulierten Daten ausprobieren.

---

## 2. Mapillary-Token besorgen

1. Auf <https://www.mapillary.com/> ein kostenloses Konto anlegen bzw. anmelden.
2. <https://www.mapillary.com/dashboard/developers> öffnen → **„Register application“**.
3. Name und Beschreibung eintragen, als Berechtigung reicht **„Read“**. Die Callback-URL spielt für diese App keine Rolle (z. B. `http://localhost:5173`).
4. In der App-Liste den **Client-Token** kopieren – er beginnt mit `MLY|`. (Nicht Client-ID oder Client-Secret.)
5. In `.env` eintragen und den Dev-Server neu starten:

```ini
MAPILLARY_ACCESS_TOKEN=MLY|1234567890|abcdef…
```

Der Client-Token ist für die Nutzung im Browser vorgesehen und gibt nur Lesezugriff auf öffentliche Daten.

---

## 3. Verwendete Dienste

| Zweck | Dienst / Schnittstelle | Schlüssel | Kosten |
|---|---|---|---|
| Bildsuche entlang der Route | **Mapillary Graph API v4** – Radius-Suche `GET /images?lat&lng&radius` | Client-Token | kostenlos |
| Bilddetails (Vorschaubild-URL, Kameramodell) | Mapillary Graph API – `GET /{image_id}` | Client-Token | kostenlos |
| Abdeckung auf der Karte | Mapillary-Vektorkacheln `mly1_public` (Layer `sequence`) | Client-Token | kostenlos |
| Routenberechnung | **OSRM** – öffentlicher Demo-Server `router.project-osrm.org` | – | kostenlos (Fair Use) |
| Ortssuche / Geokodierung | **Photon** (komoot) – `photon.komoot.io` | – | kostenlos (Fair Use) |
| Karte | **MapLibre GL** mit **OpenFreeMap**-Vektorkacheln (Stil „dark“) | – | kostenlos |

Hinweise:

- Es werden **ausschließlich offizielle, dokumentierte Schnittstellen** verwendet – kein Scraping, keine inoffiziellen Endpunkte, keine Umgehung von Limits.
- Bilder werden als Vorschaubilder (`thumb_1024_url`, bei 360°-Aufnahmen `thumb_2048_url`) direkt vom Mapillary-CDN geladen.
- OSRM und Photon sind öffentliche Community-Server für **geringe Nutzung**. Für intensiven Gebrauch eigene Instanzen betreiben und per `APP_OSRM_URL` / `APP_PHOTON_URL` eintragen.
- Mapillary-Aufnahmen stammen von Freiwilligen. Abdeckung und Qualität schwanken stark: In Städten und an Hauptstraßen gibt es meist dichte Serien (oft Dashcam-Fotos in Fahrtrichtung), abseits davon teils Lücken.

---

## 4. Environment Variables

Datei `.env` im Projektordner (Vorlage: `.env.example`). Die Datei ist per `.gitignore` von der Versionskontrolle ausgeschlossen.

| Variable | Pflicht | Beschreibung |
|---|---|---|
| `MAPILLARY_ACCESS_TOKEN` | ja¹ | Mapillary-Client-Token (`MLY\|…`, siehe Abschnitt 2) |
| `APP_LANGUAGE` | nein | Sprache der Ortsnamen (Photon unterstützt `de`, `en`, `fr`, `it`). Standard: `de` |
| `APP_REGION` | nein | Region. Standard: `DE` |
| `APP_OSRM_URL` | nein | Eigener OSRM-Server. Standard: `https://router.project-osrm.org` |
| `APP_PHOTON_URL` | nein | Eigener Photon-Server. Standard: `https://photon.komoot.io` |
| `APP_MAP_STYLE_URL` | nein | Anderer MapLibre-Kartenstil. Standard: `https://tiles.openfreemap.org/styles/dark` |
| `GOOGLE_MAPS_*` | nein | Nur für die optionale Google-Street-View-Variante (Abschnitt 11) |

¹ Ohne Mapillary-Token, aber mit `GOOGLE_MAPS_API_KEY` nutzt die App Google Street View.

Vite gibt neben `VITE_*` auch `MAPILLARY_*`, `APP_*` und `GOOGLE_MAPS_*` an den Client weiter (`envPrefix` in `vite.config.ts`). Schlüssel stehen nie im Quellcode.

---

## 5. Befehle: Entwicklung, Build, Tests

| Befehl | Beschreibung |
|---|---|
| `npm run dev` | Entwicklungsserver auf <http://localhost:5173> mit Hot Reload |
| `npm run build` | TypeScript-Prüfung (`tsc -b`) und Production Build nach `dist/` |
| `npm run preview` | Production Build lokal ausliefern (<http://localhost:4173>) |
| `npm run typecheck` | Nur TypeScript prüfen |
| `npm run lint` | ESLint |
| `npm test` | Unit-Tests (Vitest): Geometrie, Heading-Interpolation, Geschwindigkeitsprofil, Link-Import, Playback-Simulation |

**Production:** Der Inhalt von `dist/` ist eine statische Website und kann auf jedem Webserver bzw. Static Hosting liegen. Der Token wird beim Build aus `.env` übernommen. MapLibre (ca. 1 MB) wird erst nach dem Start separat nachgeladen.

---

## 6. Bedienung

### Route planen

1. **Start** und **Ziel** eingeben – Ortsnamen, Adressen oder Koordinaten (`51.2562, 7.1508`).
2. Optional **„Zwischenziel hinzufügen“**. Reihenfolge per Pfeilen oder Ziehen am Griff (⋮⋮) ändern, Zwischenziele per Papierkorb löschen, mit **„Umkehren“** die Richtung tauschen.
3. **„Route berechnen“** (oder Enter).
4. Die Übersicht zeigt Strecke, Fahrzeit, Anzahl der Zwischenziele und die **Bildabdeckung** (wird per Stichproben geprüft). Abschnitte ohne Aufnahmen sind auf der Karte orange gestrichelt. Grüne Linien auf der Karte zeigen, wo es Mapillary-Aufnahmen gibt.
5. **„Virtuelle Fahrt starten“**.

### Route importieren

- **GPX:** Datei wählen oder in das Panel ziehen. Genutzt werden Trackpunkte (`trkpt`), ersatzweise Routenpunkte (`rtept`). Wegpunkte (`wpt`) in Routennähe erscheinen als Zwischenziele. Enthält der Track Zeitstempel, wird daraus das Tempo der realistischen Fahrt abgeleitet.
- **Google-Maps-Link:** vollständige Routenlinks wie `https://www.google.com/maps/dir/Wuppertal/Solingen/Düsseldorf/…` oder `…/maps/dir/?api=1&origin=…&destination=…&waypoints=…`. Ausgewertet wird nur der Link selbst; die Route wird anschließend neu berechnet (OSRM bzw. Routes API). Kurzlinks (`maps.app.goo.gl`) lassen sich im Browser nicht auflösen – in dem Fall den Link in Google Maps öffnen und die vollständige Adresse aus der Adresszeile kopieren.

### Während der Fahrt

| Taste | Funktion |
|---|---|
| `Leertaste` | Abspielen / Pause |
| `←` / `→` | Zurück / Weiter (Sprung um 2 % der Strecke, 200 m – 5 km) |
| `Umschalt` + `←` / `→` | Vorheriges / nächstes Panorama |
| `+` / `−` | Wiedergabe schneller / langsamer (0,25x – 4x) |
| `R` | Neustart |
| `C` | Automatische Kamera wieder aktivieren |
| `M` | Karte vergrößern / verkleinern |
| `?` | Tastenkürzel anzeigen |
| `Esc` | Fahrt verlassen (zurück zur Übersicht) |

- **Fortschrittsbalken:** Klick oder Ziehen springt an die entsprechende Stelle der Route; Marker für Zwischenziele sind anklickbar.
- **Geschwindigkeit:** Zeitraffer (0,25x–4x) und virtuelles Fahrzeugtempo sind getrennt. Bei **„Realistisch“** richtet sich das Tempo nach Straßentyp und Kurven, sonst gilt ein einstellbares Konstanttempo.
- **Kamera:** In der Fahransicht ziehen oder mit dem Mausrad zoomen, oder das Kamera-Panel nutzen (erscheint bei Pause bzw. manueller Kamera). **„Automatische Kamera wieder aktivieren“** dreht die Kamera langsam zurück in Fahrtrichtung. Ein manueller Blickwinkel bleibt während der Fahrt relativ zur Fahrtrichtung erhalten („Blick aus dem Seitenfenster“).
- **ETA** ist die Ankunftszeit der virtuellen Fahrt bei der aktuellen Wiedergabegeschwindigkeit; **Restzeit** die verbleibende Dauer.

---

## 7. So funktioniert die virtuelle Fahrt

Die Anwendung ist in klar getrennte Engines aufgeteilt. Die UI berechnet nichts selbst, sie liest nur Zustände.

```
Route Engine ──► Bild-Engine ─────────► Playback Engine ──► UI (React)
 (Geometrie,       (Bildsuche,            (Position, Tempo,      ▲
  Tempo-Profil)     Cache, Renderer)       Kamera, Seek, …) ─────┤
                                              │                  │
                                              ├──► Map Engine ────┤
                                              └──► Progress Engine┘
```

| Engine | Aufgabe | Ort |
|---|---|---|
| **Route Engine** | OSRM (+ Photon-Geokodierung) bzw. Routes API / GPX / Maps-Link → `RouteData`, `RouteTrack` (Polyline mit kumulierten Distanzen, O(log n)-Abfragen), Straßentyp-Ableitung | `src/services/route` |
| **Bild-Engine** | Bildsuche auf einem Raster entlang der Route, Validierung, Cache, Darstellung mit Überblendung (Mapillary: WebGL-Renderer, Google: Street-View-Layer-Pool) | `src/services/mapillary`, `src/services/streetview`, `src/services/panorama`, `src/services/cache` |
| **Playback Engine** | Routenposition, Fahrzeug- und Wiedergabetempo, Pufferung, Seek, Kamera, Ereignisse | `src/playback` |
| **Map Engine** | Karte, Route, Haltepunkte, gefahrene/verbleibende Strecke, Fahrzeugposition | `src/services/map` |
| **Progress Engine** | Fortschrittswerte, Marker, flüssige Anzeige am DOM | `src/playback/ProgressEngine`, `src/hooks/useProgress` |

### Ablauf beim Start (wird in der App als Checkliste angezeigt)

1. Route analysieren (Geometrie, Geschwindigkeitsprofil)
2. Route in Abtastpunkte unterteilen (10-m-Basisraster)
3. Bildverfügbarkeit prüfen (Ergebnis aus der Übersicht)
4. Passende Aufnahmen im Fenster vor dem Fahrzeug suchen
5. Aufnahmen entlang der Route sortieren und deduplizieren
6. Fahrtrichtung berechnen
7. Bildanzeige starten (erstes Bild vorladen)
8. Automatische Fahrt beginnen

### Warum es flüssig wirkt

- **Kontinuierliche Routenposition statt Bild-für-Bild:** Die Engine bewegt eine Position in Metern entlang der Route (in jedem `requestAnimationFrame`). Welche Panoramen mit welcher Deckkraft sichtbar sind, ergibt sich rein aus dieser Position. Dadurch sind Bild, Karte, Fortschritt, Tempo und ETA immer synchron, auch nach Seek und Pause.
- **Überblendung statt hartem Sprung:** Das nächste Bild wird im Voraus geladen und dann weich eingeblendet. Mapillary: eigener WebGL-Renderer, der jedes Pixel als Sichtstrahl ins Bild projiziert – 360°-Aufnahmen frei drehbar, normale (Dashcam-)Fotos mit ihrem echten Bildwinkel und ihrer Blickrichtung. Google: mehrere `StreetViewPanorama`-Instanzen übereinander.
- **Push-in-Zoom:** Zwischen zwei Panoramen wird leicht hineingezoomt. Das simuliert die Vorwärtsbewegung und kaschiert den Abstand der Aufnahmen (`camera.pushIn*` in `src/config/appConfig.ts`).
- **Kamera mit Vorausschau:** Die Zielrichtung ist die Sehne von kurz hinter dem Fahrzeug bis zu einem Punkt voraus, der mit dem Tempo wächst (16–75 m). Vor einer Kurve dreht die Kamera so bereits sanft hinein. Eine kritisch gedämpfte Feder mit begrenzter Drehrate interpoliert den Winkel (80° → 86° → 92° … statt 80° → 110°). Es gibt kein Überschwingen und keine hektischen Schwenks.
- **Realistisches Tempo:** Der Routing-Dienst liefert pro Routenschritt Länge und verkehrsunabhängige Fahrzeit. Daraus ergibt sich der Straßentyp (Stadt 30–50, Landstraße 70–100, Autobahn 100–130 km/h). Zusätzlich begrenzen Kurvenradien das Tempo. Ein Vorwärts-/Rückwärtsdurchlauf mit Beschleunigungs- und Bremsgrenzen erzeugt daraus ein physikalisch plausibles Profil: vor Kurven wird gebremst, danach wieder beschleunigt.
- **Konstante Bildwechselrate:** Der Panoramaabstand wächst mit der Geschwindigkeit (10, 20, 40, 80 … m), sodass etwa alle 0,85 s ein neues Bild kommt – bei 30 km/h wie bei 4x auf der Autobahn.

### Fehlende Abdeckung, Tunnel, Brücken

- Gefundene Panoramen werden auf die Route projiziert. Liegen sie seitlich mehr als 38 m entfernt (Parallelstraße, Brücke darüber), werden sie verworfen.
- **Mapillary:** Normale Fotos werden nur verwendet, wenn sie höchstens 55° von der Fahrtrichtung abweichen (keine Bilder der Gegenrichtung). Bevorzugt werden nahe, aktuelle und 360°-Aufnahmen sowie Bilder aus bereits genutzten Aufnahmeserien – so bleibt die Fahrt möglichst in einer Serie (gleiche Kamera, gleiches Licht).
- **Google:** Nur offizielle Google-Aufnahmen (`StreetViewSource.GOOGLE`), keine Nutzer-Photospheres oder Innenräume.
- Liegen zwei Panoramen weit auseinander, wird dazwischen mit feinerem Raster und größerem Radius nachgesucht („Zwischenpanoramen“).
- Längere Abschnitte ohne Street View (> 260 m) werden erkannt: Die Ansicht wird abgedunkelt, es erscheint *„Für diesen Abschnitt sind momentan keine Straßenbilder verfügbar.“*, und der Abschnitt wird zügig überbrückt (höchstens ca. 3,5 s). Karte und Fortschritt laufen dabei weiter.
- Lädt ein Panorama nicht, wird es nach einem Timeout übersprungen. Die Fahrt bleibt nie hängen.

---

## 8. Kosten, Limits und Nutzungsbedingungen

### Kosten

Mit Mapillary und den OpenStreetMap-Diensten entstehen **keine Kosten**, und es wird keine Zahlungsmethode benötigt. Kosten können nur bei der optionalen Google-Variante entstehen (Abschnitt 11).

### Limits

| Dienst | Limit (laut Anbieter) | Verhalten der App |
|---|---|---|
| Mapillary Search API (`/images`) | 10.000 Anfragen pro Minute und App | max. 4 parallel, Retry mit Backoff bei 429/5xx |
| Mapillary Entity API (`/{id}`) | 60.000 Anfragen pro Minute und App | nur für tatsächlich angezeigte Bilder, max. 6 parallel, Cache |
| Mapillary-Vektorkacheln | 50.000 pro Tag | nur für die Abdeckungsanzeige auf der Karte |
| OSRM-Demo-Server | Fair Use (geringe Nutzung) | 1 Anfrage pro „Route berechnen“ |
| Photon | Fair Use | erst ab 3 Zeichen, 320 ms entprellt, Cache |
| Zwischenziele | max. 25 pro Route | |

### Wie unnötige Anfragen vermieden werden

- **Lazy Loading:** Bilder werden nur für ein Fenster vor dem Fahrzeug gesucht (≈ 10 s Fahrzeit, 300 m – 4 km), nie für die ganze Route.
- **Raster mit Zweierpotenzen:** Alle Suchen liegen auf Vielfachen eines 10-m-Rasters (10, 20, 40, 80 m …). Ein Tempowechsel nutzt bereits geladene Punkte weiter. Auch die Abdeckungsprüfung verwendet dieselben Rasterpunkte, ihre Ergebnisse dienen der Fahrt direkt als Cache.
- **Zweistufig:** Die Suche fragt nur schlanke Felder ab (Position, Blickrichtung, Serie). Bild-URL und Kameramodell werden erst für Bilder geladen, die wirklich angezeigt werden.
- **Caching:** LRU-Caches für Suchergebnisse (inkl. „kein Bild“), Bilddetails und Texturen. Identische gleichzeitige Anfragen werden zusammengelegt. Neustart und Zurückspringen verursachen keine neuen Anfragen.
- **Priorisierte Warteschlange:** Anfragen nahe der Fahrzeugposition zuerst. Nach einem Sprung werden veraltete, noch nicht gestartete Anfragen verworfen.

### Lizenz und Namensnennung

Mapillary-Bilder stehen unter **CC BY-SA 4.0**. Die App zeigt während der Fahrt oben links „Bild © Mapillary · *Fotograf* · CC BY-SA“ mit Link zum Originalbild. Karten- und Routingdaten: © OpenStreetMap-Mitwirkende (ODbL), Kartenkacheln von OpenFreeMap / OpenMapTiles – die Quellenangabe steht unten rechts auf der Karte (ⓘ).

---

## 9. Projektstruktur

```
src/
├─ app/                     App-Shell, Plattform-Kontext (Mapillary / Google / Demo), Workspace-Layout
├─ components/
│  ├─ RouteInput/           Eingabe (Ortsvorschläge, Drag & Drop) und Import (GPX, Link)
│  ├─ RouteOverview/        Routenübersicht vor dem Start
│  ├─ PlannerPanel/         Schwebendes Planungs-Panel
│  ├─ StreetView/           Container der Bildanzeige, Statusmeldungen
│  ├─ DriveView/            HUD der Fahrt, Tastenkürzel-Hilfe
│  ├─ ProgressBar/          Live-Fortschritt (60 fps, Seek, Zwischenziel-Marker)
│  ├─ PlaybackControls/     ⏮ ↻ ▶/⏸ ⏭
│  ├─ SpeedControl/         Zeitraffer und Fahrzeugtempo
│  ├─ LiveStats/            Tacho, Verbleibend, Restzeit, ETA
│  ├─ ManualCamera/         Manuelle Kamerasteuerung
│  ├─ MapOverlay/           Persistenter Kartencontainer (Vollbild ↔ Overlay)
│  ├─ PreparingOverlay/     Start-Checkliste
│  ├─ CompletionOverlay/    „Route abgeschlossen“
│  ├─ ApiKeySetup/          Einrichtung / Fehlerbildschirm
│  ├─ Notices/              Hinweise (Toasts)
│  └─ common/               Icons, Buttons, ErrorBoundary
├─ hooks/
│  ├─ useRoute/             Routenplanung, Berechnung, Importe, Abdeckung
│  ├─ useStreetView/        Bild-Renderer (einmalig, wiederverwendet)
│  ├─ useMapEngine/         Karteninstanz (einmalig, wiederverwendet)
│  ├─ usePlayback/          Gedrosselter Engine-Zustand für React
│  ├─ useProgress/          Frame-genaue Fortschrittsanimation
│  └─ useKeyboard/          Tastatursteuerung
├─ playback/
│  ├─ PlaybackEngine/       Kern der Fahrt + View-Resolver (welches Panorama, welche Deckkraft)
│  ├─ CameraController/     Fahrtrichtung, Vorausschau, manueller Modus
│  ├─ HeadingInterpolator/  Kritisch gedämpfte Winkelfeder
│  ├─ SpeedController/      Geschwindigkeitsprofil und Fahrzeugtempo
│  ├─ ProgressEngine/       Fortschrittswerte, Marker, Animator
│  └─ DriveSession/         Verdrahtung aller Engines für eine Fahrt
├─ services/
│  ├─ mapillary/            Graph-API-Client, Bildauswahl, WebGL-Renderer
│  ├─ googleMaps/           Offizieller Script-Loader (importLibrary)
│  ├─ route/                OSRM, Routes API, Directions-Fallback, RouteTrack, GPX, Maps-Link
│  ├─ streetview/           StreetViewService-Quelle, Street-View-Stage (Layer-Pool)
│  ├─ panorama/             Raster-Resolver, Scheduler (Lazy Loading), Abdeckungsanalyse
│  ├─ cache/                LRU-Cache, Prioritäts-Warteschlange, Panorama-Cache
│  ├─ map/                  MapLibre Map Engine, Google Map Engine, HTML-Marker, Dark Style
│  ├─ places/               Ortsvorschläge (Photon bzw. Places API New)
│  ├─ platform/             Mapillary-, Google- bzw. Demo-Plattform hinter einer Schnittstelle
│  └─ demo/                 Simulierte Route, Panoramen, Karte (Demo-Modus)
├─ types/                   geo, route, streetview, map, playback
├─ utils/                   distance, geometry, interpolation, format, async
├─ config/                  appConfig (alle Stellschrauben), env
└─ styles/                  globale Tokens und Basis-Styles
```

Alle Feineinstellungen (Rasterabstand, Überblendung, Push-in, Kamerafeder, Tempo-Grenzen, Cache-Größen …) liegen gebündelt in `src/config/appConfig.ts`.

---

## 10. Troubleshooting

| Problem | Ursache / Lösung |
|---|---|
| **„Mapillary-Token fehlt“** | `.env` fehlt oder `MAPILLARY_ACCESS_TOKEN` ist leer. Nach Änderungen an `.env` den Dev-Server **neu starten**. |
| **„Mapillary hat den Token abgelehnt“** | Es wurde nicht der Client-Token (`MLY\|…`) eingetragen, oder die App wurde im Dashboard gelöscht. |
| **„Mapillary ist nicht erreichbar“** | Internetverbindung prüfen. Firmen-Proxys blockieren teils `graph.mapillary.com`. |
| **„… wurde nicht gefunden“** | Photon kennt den Ort nicht. Eingabe präzisieren (z. B. „Solingen, Deutschland“), einen Vorschlag auswählen oder Koordinaten eingeben (`51.2562, 7.1508`). |
| **„Route konnte nicht berechnet werden“** | OSRM findet keine Straßenverbindung, oder der Demo-Server ist überlastet – kurz warten und erneut versuchen. |
| **Geringe Bildabdeckung** | Mapillary-Aufnahmen stammen von Freiwilligen. Grüne Linien auf der Karte zeigen, wo es Aufnahmen gibt. Die Fahrt überbrückt Lücken automatisch. |
| **Bild lässt sich kaum drehen / wirkt gezoomt** | Bei normalen Fotos sind Blickrichtung und Bildwinkel durch die Kamera vorgegeben. Die App begrenzt Drehung und Zoom auf den Bildinhalt. Frei drehbar sind nur 360°-Aufnahmen. |
| **„Bilder werden geladen …“ bleibt kurz stehen** | Langsame Verbindung: Die Fahrt wartet auf das nächste Bild, statt zu springen. Zeitraffer reduzieren hilft. Nicht ladbare Bilder werden übersprungen. |
| **„WebGL 2 wird nicht unterstützt“** | Aktuellen Browser verwenden bzw. Hardwarebeschleunigung in den Browser-Einstellungen aktivieren. |
| **Port 5173 belegt** | `npm run dev -- --port 5174` |
| **PowerShell: „Ausführung von Skripts ist deaktiviert“** | `npm.cmd run dev` verwenden oder einmalig `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`. |
| **Weiße Seite / unerwarteter Fehler** | Die App zeigt stattdessen eine Fehlerseite mit „Neu laden“. Details stehen in der Browser-Konsole (F12). |

---

## 11. Optional: Google Street View statt Mapillary

Ist **kein** `MAPILLARY_ACCESS_TOKEN` gesetzt, aber ein `GOOGLE_MAPS_API_KEY`, verwendet die App Google Maps (Karte), die Routes API (Routing), Places API (New) (Ortsvorschläge) und Street View. Dafür sind ein Google-Cloud-Projekt mit **Rechnungskonto** sowie die aktivierten APIs *Maps JavaScript API* und *Routes API* nötig (optional *Places API (New)*).

| SKU | Ausgelöst durch | In dieser App |
|---|---|---|
| Dynamic Maps (Essentials) | jede `google.maps.Map` | 1× pro Seitenaufruf |
| Dynamic Street View (Pro) | jede `StreetViewPanorama`-Instanz | 2–3× pro Seitenaufruf (Layer-Pool, erst beim ersten Fahrtstart) |
| Compute Routes Essentials / Pro | jede Routenberechnung (Pro ab > 10 Zwischenzielen) | 1× pro „Route berechnen“ |
| Autocomplete Requests | Ortsvorschläge | ab 3 Zeichen, entprellt, Session-Token; `GOOGLE_MAPS_PLACES_AUTOCOMPLETE=false` schaltet ab |
| StreetViewService (`getPanorama`) | Panorama-Suche | laut Google nicht kostenpflichtig |

Seit März 2025 gilt ein monatliches Freikontingent je SKU (Essentials 10.000, Pro 5.000). Den Key unbedingt per HTTP-Referrer (`http://localhost:5173/*`) und API-Liste einschränken und eine Budget-Warnung setzen. Maßgeblich ist die offizielle Preisliste: <https://mapsplatform.google.com/pricing/>.
