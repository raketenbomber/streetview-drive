/**
 * Zentrale Stellschrauben der Anwendung. Werte sind bewusst hier gebündelt, damit
 * Fahrgefühl, API-Verbrauch und Performance ohne Code-Suche angepasst werden können.
 */
export const APP_CONFIG = {
  playback: {
    speeds: [0.25, 0.5, 1, 1.5, 2, 4] as const,
    defaultSpeedIndex: 2,
    /** Maximale Frame-Zeit, damit ein Tab-Wechsel keine großen Sprünge erzeugt. */
    maxFrameDeltaSeconds: 0.1,
    /** Wie oft React-Komponenten mit Live-Werten neu gerendert werden. */
    uiUpdatesPerSecond: 12,
    /** Ab dieser Wartezeit wird "Street View wird geladen …" angezeigt. */
    bufferingIndicatorDelayMs: 180,
    /** Sprungweite für ⏮/⏭ als Anteil der Strecke (begrenzt). */
    skipFraction: 0.02,
    skipMinMeters: 200,
    skipMaxMeters: 5000,
  },
  vehicle: {
    defaultRealisticMode: true,
    defaultCruiseKmh: 50,
    minCruiseKmh: 20,
    maxCruiseKmh: 160,
    cruiseStepKmh: 10,
    fallbackSpeedKmh: 50,
    accelerationMps2: 1.6,
    decelerationMps2: 2.4,
    lateralAccelerationMps2: 2.4,
    startSpeedKmh: 12,
    endSpeedKmh: 10,
    profileResolutionMeters: 10,
  },
  panorama: {
    /** Basisraster entlang der Route. Alle Abfragen liegen auf Vielfachen davon (Cache-Treffer!). */
    gridSpacingMeters: 10,
    /** Ziel: alle ~0,85 s ein neues Panorama – unabhängig von der Geschwindigkeit. */
    targetSwitchIntervalSeconds: 0.85,
    maxSpacingMeters: 320,
    searchRadiusMeters: 35,
    refineRadiusMeters: 60,
    maxLateralOffsetMeters: 38,
    lookaheadSeconds: 10,
    minLookaheadMeters: 300,
    maxLookaheadMeters: 4000,
    /** Ab diesem Abstand zwischen zwei Panoramen gilt ein Abschnitt als "ohne Street View". */
    gapThresholdMeters: 260,
    /** Durchquerung einer Lücke dauert höchstens so lange. */
    gapTraversalSeconds: 3.5,
    keepBehindMeters: 1500,
    keepAheadMeters: 5000,
    concurrency: 4,
    maxRetries: 2,
  },
  stage: {
    /** Anzahl gleichzeitig gehaltener Street-View-Instanzen (aktuell + Vorladen). */
    layerCount: 3,
    layerCountMobile: 2,
    preloadCount: 2,
    /** Nach dem Laden der Metadaten kurz warten, bis die ersten Kacheln sichtbar sind. */
    settleMs: 260,
    readyFallbackMs: 1600,
    loadTimeoutMs: 6500,
    crossfadeSeconds: 0.42,
  },
  camera: {
    pitch: -2,
    baseZoom: 0.9,
    /** Leichter "Push-in"-Zoom zwischen zwei Panoramen simuliert Vorwärtsbewegung. */
    pushInEnabled: true,
    pushInReferenceMeters: 70,
    maxPushInZoom: 0.45,
    lookBehindMeters: 8,
    lookAheadMinMeters: 16,
    lookAheadMaxMeters: 75,
    lookAheadSeconds: 1.5,
    springOmega: 2.4,
    maxTurnRateDegPerSecond: 70,
    returnOmega: 1.8,
    manualStepDeg: 20,
    manualPitchStepDeg: 8,
    manualZoomStep: 0.5,
    minZoom: 0,
    maxZoom: 3.5,
  },
  coverage: {
    samplesPerKm: 2,
    minSamples: 16,
    maxSamples: 160,
    /** Lücken ab dieser Länge werden auf der Karte markiert. */
    reportGapMinMeters: 400,
  },
  cache: {
    maxLocationEntries: 30000,
    maxPanoramaEntries: 20000,
  },
  map: {
    vehicleUpdateIntervalMs: 33,
    traveledPathUpdateIntervalMs: 120,
    followResumeDelayMs: 8000,
    driveZoom: 16,
  },
  autocomplete: {
    debounceMs: 320,
    minChars: 3,
    maxSuggestions: 5,
  },
  route: {
    maxIntermediates: 25,
    /** Ab mehr als 10 Zwischenzielen berechnet Google den teureren "Pro"-SKU. */
    proSkuIntermediateThreshold: 10,
    maxGpxPoints: 20000,
  },
} as const;

export type PlaybackSpeedValue = (typeof APP_CONFIG.playback.speeds)[number];
