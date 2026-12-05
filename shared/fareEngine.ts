import puneTariff from './puneTariff.json' with { type: 'json' };

export const PUNE_TARIFF = puneTariff;

export interface FareResult {
  minFare: number;
  distanceCharge: number;
  nightCharge: number;
  luggage: number;
  total: number;
  rangeLow: number;
  rangeHigh: number;
  isNight: boolean;
}

export type VerdictResult =
  | { status: 'needs_clarification' }
  | { status: 'matches' }
  | { status: 'above'; overBy: number; overPct: number };

export type EvidenceTierLevel = 'strong' | 'medium' | 'weak';

function parseHHMM(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr ?? 0);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

export function timeStringToDate(hhmm: string): Date {
  const [hStr, mStr] = hhmm.trim().split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  const d = new Date();
  d.setHours(
    Number.isFinite(h) ? Math.min(23, Math.max(0, h)) : 12,
    Number.isFinite(m) ? Math.min(59, Math.max(0, m)) : 0,
    0,
    0,
  );
  return d;
}

export function isNightDate(tripTime: Date): boolean {
  const mins = tripTime.getHours() * 60 + tripTime.getMinutes();
  const fromMins = parseHHMM(puneTariff.night.from);
  const toMins = parseHHMM(puneTariff.night.to);
  return mins >= fromMins && mins < toMins;
}

export function calcFare(
  km: number,
  tripTime: Date = new Date(),
  bags = 0,
): FareResult {
  const safeKm = Math.max(0, Number.isFinite(km) ? km : 0);
  const safeBags = Math.max(0, Math.floor(Number.isFinite(bags) ? bags : 0));

  const minFare = puneTariff.minFare;
  const stepsPerKm = 1000 / puneTariff.stepMeters;
  const extraSteps =
    safeKm > puneTariff.minDistanceKm
      ? Math.ceil(
          Math.max(
            0,
            (safeKm - puneTariff.minDistanceKm) * stepsPerKm - 1e-9,
          ),
        )
      : 0;
  const distanceCharge = extraSteps * puneTariff.perStep;

  const isNight = isNightDate(tripTime);
  const nightCharge = isNight
    ? Math.round((puneTariff.night.pct / 100) * (minFare + distanceCharge))
    : 0;
  const luggage = safeBags * puneTariff.luggagePerItem;

  const total = minFare + distanceCharge + nightCharge + luggage;
  const rangeLow = total;
  const rangeHigh = Math.round(total * (1 + puneTariff.thresholdPct / 100));

  return {
    minFare,
    distanceCharge,
    nightCharge,
    luggage,
    total,
    rangeLow,
    rangeHigh,
    isNight,
  };
}

export function verdict(
  fare: FareResult,
  quote: number | null,
  missing: string[] = [],
): VerdictResult {
  if (missing.length > 0 || quote == null || !Number.isFinite(quote)) {
    return { status: 'needs_clarification' };
  }
  if (quote <= fare.rangeHigh) {
    return { status: 'matches' };
  }
  return {
    status: 'above',
    overBy: quote - fare.rangeHigh,
    overPct: Math.round(((quote - fare.total) / fare.total) * 100),
  };
}

export function evidenceTier(input: {
  vehicle_number?: string | null;
  amount_demanded?: number | null;
  rtoFare?: number | null;
  needs_retake?: boolean;
}): EvidenceTierLevel {
  if (input.needs_retake) return 'weak';
  const hasPlate = Boolean(input.vehicle_number && input.vehicle_number.trim());
  const hasAmount =
    input.amount_demanded != null && Number.isFinite(input.amount_demanded);
  const hasRtoFare = input.rtoFare != null && Number.isFinite(input.rtoFare);

  if (hasPlate && hasAmount && hasRtoFare) return 'strong';
  if (hasPlate && hasAmount) return 'medium';
  return 'weak';
}

export function canComplain(
  v: VerdictResult,
  tier: EvidenceTierLevel,
): boolean {
  return v.status === 'above' && (tier === 'strong' || tier === 'medium');
}
