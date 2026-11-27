/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly MAPILLARY_ACCESS_TOKEN?: string;
  readonly APP_LANGUAGE?: string;
  readonly APP_REGION?: string;
  readonly APP_OSRM_URL?: string;
  readonly APP_PHOTON_URL?: string;
  readonly APP_MAP_STYLE_URL?: string;
  readonly GOOGLE_MAPS_API_KEY?: string;
  readonly GOOGLE_MAPS_MAP_ID?: string;
  readonly GOOGLE_MAPS_PLACES_AUTOCOMPLETE?: string;
  readonly GOOGLE_MAPS_LANGUAGE?: string;
  readonly GOOGLE_MAPS_REGION?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
