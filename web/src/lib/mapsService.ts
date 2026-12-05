export interface PunePlace {
  label: string;
  shortName: string;
  lat: number;
  lng: number;
}

export interface RouteSummary {
  distanceKm: number;
  durationMins: number;
  routeSummary: string;
  polyline: string;
  polylinePath: { lat: number; lng: number }[];
}

export interface NearbyStandItem {
  id: string;
  name: string;
  lat: number;
  lng: number;
  address: string;
  source: 'metro_share' | 'google_maps';
  walkMeters: number;
  walkMinutes: number;
  walkPolyline: string | null;
  walkPath?: { lat: number; lng: number }[];
  googleMapsUri: string;
  perSeatFare: number | null;
  isSample: boolean;
  servesDestination: boolean | null;
  matchedRoute: {
    to: string;
    toLat: number;
    toLng: number;
    km: number;
    perSeatFare: number;
    isSample: boolean;
  } | null;
}

export const PUNE_PCMC_BOUNDS = {
  south: 18.35,
  west: 73.68,
  north: 18.72,
  east: 74.05,
} as const;

export const PUNE_PLACES: readonly PunePlace[] = [
  { label: 'FC Road, Shivajinagar', shortName: 'FC Road', lat: 18.5226, lng: 73.8414 },
  { label: 'Swargate Bus Stand, Pune', shortName: 'Swargate', lat: 18.5018, lng: 73.8636 },
  { label: 'Shivajinagar Metro Station, Pune', shortName: 'Shivajinagar', lat: 18.5308, lng: 73.8475 },
  { label: 'Civil Court Metro Station, Pune', shortName: 'Civil Court', lat: 18.5236, lng: 73.8548 },
  { label: 'PCMC Bhavan, Pimpri-Chinchwad', shortName: 'PCMC', lat: 18.6279, lng: 73.8031 },
  { label: 'Pune Railway Station, Pune', shortName: 'Pune Station', lat: 18.5289, lng: 73.8744 },
  { label: 'Vanaz Metro Station, Kothrud', shortName: 'Vanaz', lat: 18.5089, lng: 73.8041 },
  { label: 'Ramwadi Metro Station, Nagar Road', shortName: 'Ramwadi', lat: 18.5529, lng: 73.9096 },
  { label: 'Katraj Chowk, Pune', shortName: 'Katraj', lat: 18.4529, lng: 73.855 },
  { label: 'Viman Nagar, Pune', shortName: 'Viman Nagar', lat: 18.5679, lng: 73.9143 },
  { label: 'Koregaon Park, Pune', shortName: 'Koregaon Park', lat: 18.5362, lng: 73.894 },
  { label: 'Hinjewadi Phase 1, PCMC', shortName: 'Hinjewadi', lat: 18.5913, lng: 73.7389 },
];

const BROWSER_MAPS_KEY_STORAGE = 'metermitra_maps_browser_key';

export function getBrowserMapsKey(): string {
  const envVal = (import.meta.env.VITE_MAPS_BROWSER_KEY as string | undefined)?.trim() ?? '';
  if (typeof window !== 'undefined') {
    const sessionVal = window.sessionStorage.getItem(BROWSER_MAPS_KEY_STORAGE)?.trim();
    if (sessionVal) return sessionVal;
  }
  return envVal;
}

export function saveSessionBrowserMapsKey(key: string): void {
  if (typeof window === 'undefined') return;
  const trimmed = key.trim();
  if (trimmed) {
    window.sessionStorage.setItem(BROWSER_MAPS_KEY_STORAGE, trimmed);
  } else {
    window.sessionStorage.removeItem(BROWSER_MAPS_KEY_STORAGE);
  }
}

export function findPunePlace(query: string): PunePlace | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;
  return (
    PUNE_PLACES.find(
      (p) =>
        p.label.toLowerCase() === q ||
        p.shortName.toLowerCase() === q ||
        q.includes(p.shortName.toLowerCase()) ||
        p.label.toLowerCase().includes(q),
    ) ?? null
  );
}

export function decodePolyline(encoded: string): { lat: number; lng: number }[] {
  if (!encoded) return [];
  const points: { lat: number; lng: number }[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte: number;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lat += result & 1 ? ~(result >> 1) : result >> 1;

    shift = 0;
    result = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lng += result & 1 ? ~(result >> 1) : result >> 1;

    points.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }
  return points;
}

export async function fetchRouteFromServer(
  origin: { lat: number; lng: number },
  destination: { lat: number; lng: number },
  mode: 'DRIVE' | 'WALK' = 'DRIVE',
): Promise<RouteSummary | null> {
  try {
    const res = await fetch('/api/route', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ origin, destination, mode }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      km: number;
      minutes: number;
      polyline: string;
      summary: string;
    };
    return {
      distanceKm: data.km,
      durationMins: data.minutes,
      routeSummary: data.summary,
      polyline: data.polyline,
      polylinePath: decodePolyline(data.polyline),
    };
  } catch {
    return null;
  }
}

export async function fetchNearbyStandsFromServer(
  user: { lat: number; lng: number },
  dest: { lat: number; lng: number } | null,
  radius = 1500,
): Promise<NearbyStandItem[]> {
  try {
    const params = new URLSearchParams({
      lat: String(user.lat),
      lng: String(user.lng),
      radius: String(radius),
    });
    if (dest) {
      params.set('destLat', String(dest.lat));
      params.set('destLng', String(dest.lng));
    }
    const res = await fetch(`/api/stands/nearby?${params.toString()}`);
    if (!res.ok) return [];
    const list = (await res.json()) as NearbyStandItem[];
    return list.map((item) => ({
      ...item,
      walkPath: item.walkPolyline ? decodePolyline(item.walkPolyline) : undefined,
    }));
  } catch {
    return [];
  }
}
