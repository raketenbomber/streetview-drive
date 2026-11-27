const kmFormatter = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const kmWideFormatter = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });
const percentFormatter = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const clockFormatter = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' });

/** 12400 → "12,4" (km ohne Einheit) */
export function formatKmValue(meters: number): string {
  const km = Math.max(0, meters) / 1000;
  return km >= 1000 ? kmWideFormatter.format(km) : kmFormatter.format(km);
}

/** 12400 → "12,4 km", 850 → "850 m" */
export function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.round(Math.max(0, meters))} m`;
  return `${formatKmValue(meters)} km`;
}

export function formatPercent(fraction: number): string {
  return `${percentFormatter.format(Math.min(1, Math.max(0, fraction)) * 100)} %`;
}

/** Sekunden → "42 min" bzw. "1 h 12 min" */
export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '–';
  const totalMinutes = Math.round(seconds / 60);
  if (totalMinutes < 1) return '< 1 min';
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes} min`;
  return minutes === 0 ? `${hours} h` : `${hours} h ${minutes} min`;
}

export function formatClock(date: Date): string {
  return clockFormatter.format(date);
}

export function formatEta(secondsFromNow: number, now: number = Date.now()): string {
  if (!Number.isFinite(secondsFromNow)) return '–';
  return formatClock(new Date(now + secondsFromNow * 1000));
}

export function formatSpeed(kmh: number): string {
  return `${Math.round(Math.max(0, kmh))}`;
}

export function formatPlaybackSpeed(speed: number): string {
  return `${String(speed).replace('.', ',')}x`;
}
