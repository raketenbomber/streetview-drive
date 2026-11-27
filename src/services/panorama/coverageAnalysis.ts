import { APP_CONFIG } from '../../config/appConfig';
import type { CoverageGap, CoverageReport } from '../../types/streetview';
import { isAbortError } from '../../utils/async';
import { clamp, floorPowerOfTwo } from '../../utils/interpolation';
import type { GridPanoramaResolver } from './GridPanoramaResolver';

const cfg = APP_CONFIG.coverage;
/** Niedrige Priorität: Wiedergabe-Anfragen gehen immer vor. */
const COVERAGE_PRIORITY_BASE = 1_000_000;

/** Bit-Umkehr-Reihenfolge: liefert früh eine gleichmäßig verteilte Schätzung. */
function progressiveOrder(count: number): number[] {
  const bits = Math.max(1, Math.ceil(Math.log2(count)));
  const order: number[] = [];
  for (let i = 0; i < 2 ** bits; i++) {
    let reversed = 0;
    for (let b = 0; b < bits; b++) if (i & (1 << b)) reversed |= 1 << (bits - 1 - b);
    if (reversed < count) order.push(reversed);
  }
  return order;
}

/**
 * Schätzt die Street-View-Abdeckung über Stichproben auf dem Wiedergaberaster.
 * Die Ergebnisse landen im Cache und werden bei der Fahrt wiederverwendet.
 */
export async function analyzeCoverage(
  resolver: GridPanoramaResolver,
  onProgress: (report: CoverageReport) => void,
  signal: AbortSignal,
): Promise<CoverageReport> {
  const total = resolver.track.totalDistance;
  const desiredSamples = clamp(Math.round((total / 1000) * cfg.samplesPerKm), cfg.minSamples, cfg.maxSamples);
  const stride = floorPowerOfTwo(Math.max(1, resolver.maxGridIndex / desiredSamples));
  const indices: number[] = [];
  for (let index = 0; index < resolver.maxGridIndex; index += stride) indices.push(index);
  indices.push(resolver.maxGridIndex);

  const results = new Array<boolean | null>(indices.length).fill(null);
  let checked = 0;
  let available = 0;

  const buildReport = (state: CoverageReport['state']): CoverageReport => ({
    state,
    checked,
    total: indices.length,
    available,
    ratio: checked > 0 ? available / checked : 0,
    gaps: state === 'done' ? collectGaps(indices.map((i) => resolver.distanceOf(i)), results, total) : [],
  });

  onProgress(buildReport('running'));
  const order = progressiveOrder(indices.length);

  await Promise.all(
    order.map(async (position, rank) => {
      try {
        const result = await resolver.resolve(indices[position]!, { priority: COVERAGE_PRIORITY_BASE + rank, signal });
        results[position] = result.status === 'found';
        if (result.status === 'found') available++;
      } catch (error) {
        if (isAbortError(error)) throw error;
        results[position] = false;
      }
      checked++;
      onProgress(buildReport('running'));
    }),
  );

  const report = buildReport('done');
  onProgress(report);
  return report;
}

function collectGaps(distances: number[], results: Array<boolean | null>, total: number): CoverageGap[] {
  const gaps: CoverageGap[] = [];
  let gapStart: number | null = null;
  for (let i = 0; i < results.length; i++) {
    const missing = results[i] === false;
    if (missing && gapStart === null) gapStart = i === 0 ? 0 : (distances[i - 1]! + distances[i]!) / 2;
    if (!missing && gapStart !== null) {
      const end = (distances[i - 1]! + distances[i]!) / 2;
      if (end - gapStart >= APP_CONFIG.coverage.reportGapMinMeters) gaps.push({ startDistance: gapStart, endDistance: end });
      gapStart = null;
    }
  }
  if (gapStart !== null && total - gapStart >= APP_CONFIG.coverage.reportGapMinMeters) {
    gaps.push({ startDistance: gapStart, endDistance: total });
  }
  return gaps;
}
