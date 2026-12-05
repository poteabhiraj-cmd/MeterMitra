import {
  PUNE_LANDMARKS,
  haversineKm,
  isInsidePunePcmc,
} from './puneGeo.js';

interface CacheEntry {
  label: string;
  insidePune: boolean;
  expiresAt: number;
}

const CACHE_TTL_MS = 5 * 60 * 1000;
const geocodeCache = new Map<string, CacheEntry>();

export function clearGeocodeCache(): void {
  geocodeCache.clear();
}

function nearestLandmarkLabel(lat: number, lng: number): string {
  let best = PUNE_LANDMARKS[0];
  let minKm = Infinity;
  for (const lm of PUNE_LANDMARKS) {
    const d = haversineKm({ lat, lng }, lm);
    if (d < minKm) {
      minKm = d;
      best = lm;
    }
  }
  return best.label;
}

export async function reverseGeocode(
  lat: number,
  lng: number,
  mapsServerKey: string | undefined,
): Promise<{ label: string; insidePune: boolean }> {
  const insidePune = isInsidePunePcmc(lat, lng);
  if (!insidePune) {
    return { label: 'Outside Pune & PCMC', insidePune: false };
  }

  const key = `${lat.toFixed(4)},${lng.toFixed(4)}`;
  const cached = geocodeCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return { label: cached.label, insidePune: cached.insidePune };
  }

  let label = nearestLandmarkLabel(lat, lng);

  if (mapsServerKey?.trim()) {
    try {
      const url = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}&key=${encodeURIComponent(
        mapsServerKey.trim(),
      )}`;
      const res = await fetch(url);
      if (res.ok) {
        const json = (await res.json()) as {
          results?: {
            formatted_address?: string;
            address_components?: { long_name: string; types: string[] }[];
          }[];
        };
        const first = json.results?.[0];
        if (first?.address_components) {
          const route = first.address_components.find((c) =>
            c.types.includes('route'),
          )?.long_name;
          const sublocality = first.address_components.find(
            (c) =>
              c.types.includes('sublocality_level_1') ||
              c.types.includes('sublocality') ||
              c.types.includes('neighborhood'),
          )?.long_name;
          const parts = [route, sublocality].filter(Boolean);
          if (parts.length > 0) {
            label = parts.join(', ');
          } else if (first.formatted_address) {
            label = first.formatted_address.split(',').slice(0, 2).join(',').trim();
          }
        }
      }
    } catch {
      // Fallback to nearest Pune landmark
    }
  }

  geocodeCache.set(key, {
    label,
    insidePune: true,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });

  return { label, insidePune: true };
}
