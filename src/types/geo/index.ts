/** Geografische Koordinate in Dezimalgrad (WGS84). */
export interface LatLng {
  lat: number;
  lng: number;
}

export interface GeoBounds {
  north: number;
  south: number;
  east: number;
  west: number;
}
