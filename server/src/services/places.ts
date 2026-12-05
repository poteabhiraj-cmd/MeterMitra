import { PUNE_LANDMARKS, PUNE_PCMC_BOUNDS, isInsidePunePcmc } from './puneGeo.js';

export interface PlaceSuggestion {
  placeId: string;
  label: string;
  shortName: string;
  lat?: number;
  lng?: number;
}

export interface ResolvedPlace {
  label: string;
  shortName: string;
  lat: number;
  lng: number;
}

const EXTRA_PUNE_PLACES: ResolvedPlace[] = [
  ...PUNE_LANDMARKS.map((p) => ({
    label: p.label,
    shortName: p.label.split(',')[0].trim(),
    lat: p.lat,
    lng: p.lng,
  })),
  {
    label: 'Loni Kalbhor, Pune',
    shortName: 'Loni Kalbhor',
    lat: 18.4874,
    lng: 74.0195,
  },
  {
    label: 'Katraj Chowk, Pune',
    shortName: 'Katraj',
    lat: 18.4529,
    lng: 73.855,
  },
  {
    label: 'Viman Nagar, Pune',
    shortName: 'Viman Nagar',
    lat: 18.5679,
    lng: 73.9143,
  },
  {
    label: 'Koregaon Park, Pune',
    shortName: 'Koregaon Park',
    lat: 18.5362,
    lng: 73.894,
  },
  {
    label: 'Hinjewadi Phase 1, PCMC',
    shortName: 'Hinjewadi',
    lat: 18.5913,
    lng: 73.7389,
  },
  {
    label: 'Hadapsar Gadital, Pune',
    shortName: 'Hadapsar',
    lat: 18.5089,
    lng: 73.926,
  },
];

export async function autocompletePunePlaces(
  query: string,
  mapsServerKey: string | undefined,
): Promise<PlaceSuggestion[]> {
  const q = query.trim();
  if (q.length < 2) return [];

  const key = mapsServerKey?.trim();
  if (key) {
    try {
      const res = await fetch(
        'https://places.googleapis.com/v1/places:autocomplete',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': key,
          },
          body: JSON.stringify({
            input: q,
            includedRegionCodes: ['in'],
            locationRestriction: {
              rectangle: {
                low: {
                  latitude: PUNE_PCMC_BOUNDS.minLat,
                  longitude: PUNE_PCMC_BOUNDS.minLng,
                },
                high: {
                  latitude: PUNE_PCMC_BOUNDS.maxLat,
                  longitude: PUNE_PCMC_BOUNDS.maxLng,
                },
              },
            },
          }),
        },
      );

      if (res.ok) {
        const json = (await res.json()) as {
          suggestions?: {
            placePrediction?: {
              placeId?: string;
              text?: { text?: string };
              structuredFormat?: {
                mainText?: { text?: string };
              };
            };
          }[];
        };

        const mapped = (json.suggestions ?? [])
          .map((s) => s.placePrediction)
          .filter((p): p is NonNullable<typeof p> => Boolean(p?.placeId && p?.text?.text))
          .slice(0, 6)
          .map((p) => ({
            placeId: p.placeId!,
            label: p.text!.text!,
            shortName: p.structuredFormat?.mainText?.text || p.text!.text!.split(',')[0],
          }));

        if (mapped.length > 0) return mapped;
      }
    } catch {
      // Fall through to local Pune list
    }
  }

  const qLower = q.toLowerCase();
  return EXTRA_PUNE_PLACES.filter(
    (p) =>
      p.label.toLowerCase().includes(qLower) ||
      p.shortName.toLowerCase().includes(qLower),
  )
    .slice(0, 6)
    .map((p, i) => ({
      placeId: `local-${i}-${p.shortName}`,
      label: p.label,
      shortName: p.shortName,
      lat: p.lat,
      lng: p.lng,
    }));
}

export async function resolvePunePlace(
  params: { placeId?: string; query?: string },
  mapsServerKey: string | undefined,
): Promise<ResolvedPlace | null> {
  const key = mapsServerKey?.trim();

  if (params.placeId && !params.placeId.startsWith('local-') && key) {
    try {
      const res = await fetch(
        `https://places.googleapis.com/v1/places/${encodeURIComponent(params.placeId)}`,
        {
          headers: {
            'X-Goog-Api-Key': key,
            'X-Goog-FieldMask': 'displayName,formattedAddress,location',
          },
        },
      );
      if (res.ok) {
        const json = (await res.json()) as {
          displayName?: { text?: string };
          formattedAddress?: string;
          location?: { latitude?: number; longitude?: number };
        };
        const lat = json.location?.latitude;
        const lng = json.location?.longitude;
        if (lat != null && lng != null && isInsidePunePcmc(lat, lng)) {
          const shortName =
            json.displayName?.text ||
            json.formattedAddress?.split(',')[0] ||
            'Pune';
          return {
            label: json.formattedAddress || shortName,
            shortName,
            lat,
            lng,
          };
        }
      }
    } catch {
      // Fallback below
    }
  }

  if (params.query?.trim() && key) {
    try {
      const res = await fetch(
        'https://places.googleapis.com/v1/places:searchText',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': key,
            'X-Goog-FieldMask': 'places.displayName,places.formattedAddress,places.location',
          },
          body: JSON.stringify({
            textQuery: `${params.query.trim()}, Pune`,
            locationBias: {
              rectangle: {
                low: {
                  latitude: PUNE_PCMC_BOUNDS.minLat,
                  longitude: PUNE_PCMC_BOUNDS.minLng,
                },
                high: {
                  latitude: PUNE_PCMC_BOUNDS.maxLat,
                  longitude: PUNE_PCMC_BOUNDS.maxLng,
                },
              },
            },
            maxResultCount: 1,
          }),
        },
      );
      if (res.ok) {
        const json = (await res.json()) as {
          places?: {
            displayName?: { text?: string };
            formattedAddress?: string;
            location?: { latitude?: number; longitude?: number };
          }[];
        };
        const first = json.places?.[0];
        const lat = first?.location?.latitude;
        const lng = first?.location?.longitude;
        if (lat != null && lng != null && isInsidePunePcmc(lat, lng)) {
          const shortName =
            first?.displayName?.text ||
            first?.formattedAddress?.split(',')[0] ||
            params.query.trim();
          return {
            label: first?.formattedAddress || shortName,
            shortName,
            lat,
            lng,
          };
        }
      }
    } catch {
      // Fallback below
    }
  }

  const qLower = (params.query || '').trim().toLowerCase();
  if (!qLower) return null;
  const localMatch = EXTRA_PUNE_PLACES.find(
    (p) =>
      p.label.toLowerCase().includes(qLower) ||
      p.shortName.toLowerCase().includes(qLower),
  );
  return localMatch ?? null;
}
