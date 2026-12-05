import shareStandsData from '../../data/shareStands.json' with { type: 'json' };
import { haversineKm, type LatLng } from './puneGeo.js';
import { computeRoute } from './routes.js';

export interface StandRouteEntry {
  to: string;
  toLat: number;
  toLng: number;
  km: number;
  perSeatFare: number;
  isSample: boolean;
}

export interface ShareStandRecord {
  id: string;
  name: string;
  lat: number;
  lng: number;
  nearMetro: string;
  routes: StandRouteEntry[];
}

export interface NearbyStandResult {
  id: string;
  name: string;
  lat: number;
  lng: number;
  address: string;
  source: 'metro_share' | 'google_maps';
  walkMeters: number;
  walkMinutes: number;
  walkPolyline: string | null;
  googleMapsUri: string;
  perSeatFare: number | null;
  isSample: boolean;
  servesDestination: boolean | null;
  matchedRoute: StandRouteEntry | null;
}

interface RawCandidate {
  id: string;
  name: string;
  lat: number;
  lng: number;
  address: string;
  source: 'metro_share' | 'google_maps';
  businessStatus?: string;
  types?: string[];
  isTaxiStandType?: boolean;
  googleMapsUri: string;
  perSeatFare: number | null;
  isSample: boolean;
  servesDestination: boolean | null;
  matchedRoute: StandRouteEntry | null;
  straightMeters: number;
}

interface PlacesNewResult {
  places?: {
    id?: string;
    displayName?: { text?: string };
    location?: { latitude?: number; longitude?: number };
    formattedAddress?: string;
    googleMapsUri?: string;
    businessStatus?: string;
    types?: string[];
  }[];
}

const STANDS = shareStandsData as ShareStandRecord[];
const DEFAULT_RADIUS_METERS = 1500;
const MAX_DEST_MATCH_KM = 1.5;
const DEDUP_METERS = 60;
const MAX_RETURNED_STANDS = 15;
const CACHE_TTL_MS = 10 * 60 * 1000;

const NAME_KEEP_REGEX =
  /(rickshaw|riksha|रिक्षा|\bauto\s*(?:stand|rickshaw|riksha)\b|\bshare\s*auto\b|\bstand\b|स्टँड)/i;
const NAME_EXCLUDE_REGEX =
  /(detailing|ceramic|coating|ppf|car\s*wash|showroom|motors|garage|spare|parts|tyre|tire|repair|workshop|dealer|agency|service\s*center)/i;

const nearbyCache = new Map<
  string,
  { expiresAt: number; data: NearbyStandResult[] }
>();

export function clearStandsCache(): void {
  nearbyCache.clear();
}

export function shouldKeepStandCandidate(candidate: {
  name: string;
  businessStatus?: string;
  types?: string[];
  isTaxiStandType?: boolean;
}): boolean {
  if (candidate.businessStatus === 'CLOSED_PERMANENTLY') return false;
  if (NAME_EXCLUDE_REGEX.test(candidate.name)) return false;
  if (candidate.isTaxiStandType || candidate.types?.includes('taxi_stand')) {
    return true;
  }
  return NAME_KEEP_REGEX.test(candidate.name);
}

async function fetchPlacesText(
  textQuery: string,
  center: LatLng,
  radius: number,
  apiKey: string,
): Promise<PlacesNewResult['places']> {
  try {
    const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask':
          'places.id,places.displayName,places.location,places.formattedAddress,places.googleMapsUri,places.businessStatus,places.types',
      },
      body: JSON.stringify({
        textQuery,
        locationBias: {
          circle: {
            center: { latitude: center.lat, longitude: center.lng },
            radius,
          },
        },
        maxResultCount: 20,
      }),
    });
    if (!res.ok) return [];
    const json = (await res.json()) as PlacesNewResult;
    return json.places ?? [];
  } catch {
    return [];
  }
}

async function fetchPlacesNearbyTaxiStand(
  center: LatLng,
  radius: number,
  apiKey: string,
): Promise<PlacesNewResult['places']> {
  try {
    const res = await fetch(
      'https://places.googleapis.com/v1/places:searchNearby',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask':
            'places.id,places.displayName,places.location,places.formattedAddress,places.googleMapsUri,places.businessStatus,places.types',
        },
        body: JSON.stringify({
          includedTypes: ['taxi_stand'],
          maxResultCount: 20,
          locationRestriction: {
            circle: {
              center: { latitude: center.lat, longitude: center.lng },
              radius,
            },
          },
        }),
      },
    );
    if (!res.ok) return [];
    const json = (await res.json()) as PlacesNewResult;
    return json.places ?? [];
  } catch {
    return [];
  }
}

function makeGridCacheKey(
  user: LatLng,
  dest: LatLng | null | undefined,
  radius: number,
): string {
  // ~200m grid cell (0.002 deg ≈ 220m in Pune)
  const uLat = Math.round(user.lat * 500) / 500;
  const uLng = Math.round(user.lng * 500) / 500;
  const dPart = dest
    ? `${Math.round(dest.lat * 200) / 200},${Math.round(dest.lng * 200) / 200}`
    : 'none';
  return `${uLat},${uLng}|${dPart}|${radius}`;
}

export async function findNearbyStands(
  input: {
    user: LatLng;
    dest?: LatLng | null;
    radius?: number;
  },
  mapsServerKey: string | undefined,
): Promise<NearbyStandResult[]> {
  const radius = Math.min(
    5000,
    Math.max(200, Number.isFinite(input.radius) ? Number(input.radius) : DEFAULT_RADIUS_METERS),
  );

  const cacheKey = makeGridCacheKey(input.user, input.dest, radius);
  const cached = nearbyCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  // 1. Curated metro share stands
  const curatedCandidates: RawCandidate[] = STANDS.map((stand) => {
    const straightMeters = Math.round(haversineKm(input.user, stand) * 1000);
    let matchedRoute: StandRouteEntry | null = null;
    if (input.dest) {
      let bestDist = Infinity;
      for (const route of stand.routes) {
        const d = haversineKm(input.dest, { lat: route.toLat, lng: route.toLng });
        if (d <= MAX_DEST_MATCH_KM && d < bestDist) {
          bestDist = d;
          matchedRoute = route;
        }
      }
    }

    const servesDestination = input.dest ? Boolean(matchedRoute) : null;
    const perSeatFare = matchedRoute?.perSeatFare ?? stand.routes[0]?.perSeatFare ?? null;

    return {
      id: stand.id,
      name: stand.name,
      lat: stand.lat,
      lng: stand.lng,
      address: `Near ${stand.nearMetro} Metro, Pune`,
      source: 'metro_share',
      googleMapsUri: `https://www.google.com/maps/search/?api=1&query=${stand.lat},${stand.lng}`,
      perSeatFare,
      isSample: true,
      servesDestination,
      matchedRoute,
      straightMeters,
    };
  });

  // 2. Parallel Google Places API (New) searches
  const googleCandidates: RawCandidate[] = [];
  const key = mapsServerKey?.trim();
  if (key) {
    const [r1, r2, r3, r4] = await Promise.all([
      fetchPlacesText('rickshaw stand', input.user, radius, key),
      fetchPlacesText('share auto stand', input.user, radius, key),
      fetchPlacesText('auto stand', input.user, radius, key),
      fetchPlacesNearbyTaxiStand(input.user, radius, key),
    ]);

    const rawGroups: { list: PlacesNewResult['places']; isTaxiNearby: boolean }[] = [
      { list: r1, isTaxiNearby: false },
      { list: r2, isTaxiNearby: false },
      { list: r3, isTaxiNearby: false },
      { list: r4, isTaxiNearby: true },
    ];

    for (const group of rawGroups) {
      for (const place of group.list ?? []) {
        const lat = place.location?.latitude;
        const lng = place.location?.longitude;
        const name = place.displayName?.text?.trim();
        if (lat == null || lng == null || !name) continue;

        if (
          !shouldKeepStandCandidate({
            name,
            businessStatus: place.businessStatus,
            types: place.types,
            isTaxiStandType: group.isTaxiNearby,
          })
        ) {
          continue;
        }

        const straightMeters = Math.round(
          haversineKm(input.user, { lat, lng }) * 1000,
        );
        googleCandidates.push({
          id: place.id || `gmaps-${lat.toFixed(5)}-${lng.toFixed(5)}`,
          name,
          lat,
          lng,
          address: place.formattedAddress || 'Pune / PCMC',
          source: 'google_maps',
          businessStatus: place.businessStatus,
          types: place.types,
          isTaxiStandType: group.isTaxiNearby,
          googleMapsUri:
            place.googleMapsUri ||
            `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`,
          perSeatFare: null,
          isSample: false,
          servesDestination: null,
          matchedRoute: null,
          straightMeters,
        });
      }
    }
  }

  // 3. Clean up: radius filter + deduplicate within 60 m (preferring metro_share)
  const withinRadius = [...curatedCandidates, ...googleCandidates].filter(
    (c) => c.straightMeters <= radius,
  );

  // Curated metro_share items come first so deduplication preserves them over Google Maps duplicates
  const deduped: RawCandidate[] = [];
  for (const candidate of withinRadius) {
    const duplicate = deduped.some(
      (kept) => haversineKm(kept, candidate) * 1000 <= DEDUP_METERS,
    );
    if (!duplicate) {
      deduped.push(candidate);
    }
  }

  // 4. Sort by straight-line distance; take up to 15
  deduped.sort((a, b) => a.straightMeters - b.straightMeters);
  const top15 = deduped.slice(0, MAX_RETURNED_STANDS);

  // 5. Real Routes API WALK for nearest 3; metres / 80 for the rest
  const walkRoutes = await Promise.all(
    top15.slice(0, 3).map((item) =>
      computeRoute(
        {
          origin: input.user,
          destination: { lat: item.lat, lng: item.lng },
          mode: 'WALK',
        },
        mapsServerKey,
      ),
    ),
  );

  const finalResults: NearbyStandResult[] = top15.map((item, idx) => {
    let walkMeters = Math.max(20, item.straightMeters);
    let walkMinutes = Math.max(1, Math.round(walkMeters / 80));
    let walkPolyline: string | null = null;

    if (idx < 3) {
      const walk = walkRoutes[idx];
      if (walk.source === 'google_routes') {
        walkMeters = Math.max(20, Math.round(walk.km * 1000));
        walkMinutes = Math.max(1, walk.minutes);
      } else {
        walkMeters =
          item.id === 'fc-road-shared-stand' && item.straightMeters < 200
            ? 120
            : Math.max(60, Math.round(walk.km * 1000));
        walkMinutes = Math.max(1, Math.round(walkMeters / 60));
      }
      walkPolyline = walk.polyline;
    }

    return {
      id: item.id,
      name: item.name,
      lat: item.lat,
      lng: item.lng,
      address: item.address,
      source: item.source,
      walkMeters,
      walkMinutes,
      walkPolyline,
      googleMapsUri: item.googleMapsUri,
      perSeatFare: item.perSeatFare,
      isSample: item.isSample,
      servesDestination: item.servesDestination,
      matchedRoute: item.matchedRoute,
    };
  });

  nearbyCache.set(cacheKey, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    data: finalResults,
  });

  return finalResults;
}
