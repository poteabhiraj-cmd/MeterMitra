import { useEffect, useMemo } from 'react';
import { Map as GoogleMap, Marker, useMap } from '@vis.gl/react-google-maps';
import { CarFront, Footprints, TrainFront } from 'lucide-react';
import { useMapsAuth } from '../App';
import {
  getBrowserMapsKey,
  type NearbyStandItem,
  type PunePlace,
  type RouteSummary,
} from '../lib/mapsService';

const LIGHT_MAP_STYLES: google.maps.MapTypeStyle[] = [
  { elementType: 'geometry', stylers: [{ color: '#EFF1F5' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#5F6673' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#FFFFFF' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#FFFFFF' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#DCE6F2' }] },
];

const METRO_PIN_ICON_URL = `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><circle cx="16" cy="16" r="13" fill="#4B1F78" stroke="#FFFFFF" stroke-width="2.5"/><text x="16" y="20" text-anchor="middle" fill="#FFFFFF" font-family="Inter,sans-serif" font-size="12" font-weight="800">M</text></svg>',
)}`;

const GOOGLE_PIN_ICON_URL = `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><circle cx="16" cy="16" r="13" fill="#FFFFFF" stroke="#5F6673" stroke-width="2.5"/><path d="M10 18l1.2-4.2A1.5 1.5 0 0 1 12.6 13h6.8a1.5 1.5 0 0 1 1.4.8L22 18v4h-1.8v-1.5H11.8V22H10v-4zm2.4-1.5h7.2l-.7-2.2h-5.8l-.7 2.2z" fill="#5F6673"/></svg>',
)}`;

interface PuneMapCardProps {
  mode: 'fare' | 'shared';
  fromPlace: PunePlace;
  toPlace: PunePlace;
  routeSummary: RouteSummary | null;
  bestStand?: NearbyStandItem | null;
  stands?: NearbyStandItem[];
  selectedStandId?: string | null;
  onSelectStand?: (stand: NearbyStandItem) => void;
  gpsLabel?: string;
  standLabel?: string;
  walkPillText?: string;
  routeViaLabel?: string;
}

function ImperativePolylines({
  mode,
  fromPlace,
  toPlace,
  routePath,
  walkPath,
}: {
  mode: 'fare' | 'shared';
  fromPlace: PunePlace;
  toPlace: PunePlace;
  routePath: { lat: number; lng: number }[];
  walkPath: { lat: number; lng: number }[];
}) {
  const map = useMap();

  useEffect(() => {
    if (!map || typeof google === 'undefined') return;

    const cleanups: google.maps.Polyline[] = [];

    if (routePath.length > 1) {
      const drivePoly = new google.maps.Polyline({
        path: routePath,
        strokeColor: mode === 'fare' ? '#4B1F78' : '#7D8592',
        strokeOpacity: 0.95,
        strokeWeight: 5,
        map,
      });
      cleanups.push(drivePoly);
    }

    if (mode === 'shared' && walkPath.length > 1) {
      const walkPoly = new google.maps.Polyline({
        path: walkPath,
        strokeOpacity: 0,
        icons: [
          {
            icon: {
              path: 'M 0,-1 0,1',
              strokeOpacity: 1,
              strokeColor: '#5F6673',
              scale: 3,
            },
            offset: '0',
            repeat: '12px',
          },
        ],
        map,
      });
      cleanups.push(walkPoly);
    }

    const bounds = new google.maps.LatLngBounds();
    bounds.extend({ lat: fromPlace.lat, lng: fromPlace.lng });
    bounds.extend({ lat: toPlace.lat, lng: toPlace.lng });
    routePath.forEach((pt) => bounds.extend(pt));
    map.fitBounds(bounds, 40);

    return () => {
      cleanups.forEach((p) => p.setMap(null));
    };
  }, [map, mode, fromPlace, toPlace, routePath, walkPath]);

  return null;
}

export function PuneMapCard({
  mode,
  fromPlace,
  toPlace,
  routeSummary,
  bestStand,
  stands = [],
  selectedStandId,
  onSelectStand,
  gpsLabel = 'Current GPS Location',
  standLabel,
  walkPillText,
  routeViaLabel,
}: PuneMapCardProps) {
  const heightClass = mode === 'shared' ? 'h-[320px]' : 'h-[220px]';
  const { mapsAuthError } = useMapsAuth();
  const hasMapsKey = Boolean(getBrowserMapsKey()) && !mapsAuthError;

  const routePath = routeSummary?.polylinePath ?? [
    { lat: fromPlace.lat, lng: fromPlace.lng },
    { lat: toPlace.lat, lng: toPlace.lng },
  ];
  const walkPath =
    bestStand?.walkPath && bestStand.walkPath.length > 1
      ? bestStand.walkPath
      : bestStand
        ? [
            { lat: fromPlace.lat, lng: fromPlace.lng },
            { lat: bestStand.lat, lng: bestStand.lng },
          ]
        : [];

  // Project lat/lng points onto percentage coordinates for fallback SVG map pins
  const projectedStands = useMemo(() => {
    if (mode !== 'shared' || stands.length === 0) return [];
    const pts = [
      { lat: fromPlace.lat, lng: fromPlace.lng },
      ...stands.map((s) => ({ lat: s.lat, lng: s.lng })),
    ];
    let minLat = Math.min(...pts.map((p) => p.lat));
    let maxLat = Math.max(...pts.map((p) => p.lat));
    let minLng = Math.min(...pts.map((p) => p.lng));
    let maxLng = Math.max(...pts.map((p) => p.lng));
    const latSpan = Math.max(0.012, maxLat - minLat);
    const lngSpan = Math.max(0.012, maxLng - minLng);
    minLat -= latSpan * 0.15;
    maxLat += latSpan * 0.15;
    minLng -= lngSpan * 0.15;
    maxLng += lngSpan * 0.15;

    return stands.map((s) => {
      const xPct = 14 + ((s.lng - minLng) / (maxLng - minLng)) * 72;
      const yPct = 18 + ((maxLat - s.lat) / (maxLat - minLat)) * 60;
      return {
        stand: s,
        xPct: Math.min(88, Math.max(12, xPct)),
        yPct: Math.min(78, Math.max(18, yPct)),
      };
    });
  }, [mode, stands, fromPlace]);

  return (
    <div
      className={`relative w-full overflow-hidden rounded-[20px] border border-[#E6E8EC] bg-[#ECEFF3] shadow-[0_2px_10px_rgba(0,0,0,0.06)] ${heightClass}`}
      aria-label="Pune route map"
    >
      {hasMapsKey ? (
        <GoogleMap
          defaultCenter={{ lat: fromPlace.lat, lng: fromPlace.lng }}
          defaultZoom={14}
          disableDefaultUI
          gestureHandling="cooperative"
          styles={LIGHT_MAP_STYLES}
          className="h-full w-full"
        >
          <Marker position={{ lat: fromPlace.lat, lng: fromPlace.lng }} label="A" />
          <Marker position={{ lat: toPlace.lat, lng: toPlace.lng }} label="B" />
          {mode === 'shared' &&
            stands.map((stand) => (
              <Marker
                key={stand.id}
                position={{ lat: stand.lat, lng: stand.lng }}
                title={stand.name}
                icon={
                  stand.source === 'metro_share'
                    ? METRO_PIN_ICON_URL
                    : GOOGLE_PIN_ICON_URL
                }
                onClick={() => onSelectStand?.(stand)}
              />
            ))}
          <ImperativePolylines
            mode={mode}
            fromPlace={fromPlace}
            toPlace={toPlace}
            routePath={routePath}
            walkPath={walkPath}
          />
        </GoogleMap>
      ) : (
        <svg
          viewBox="0 0 400 260"
          preserveAspectRatio="none"
          className="h-full w-full"
          role="img"
          aria-label={`Route from ${fromPlace.shortName} to ${toPlace.shortName}`}
        >
          <defs>
            <linearGradient id="pinBGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#E53935" />
              <stop offset="100%" stopColor="#12A7C4" />
            </linearGradient>
            <marker
              id="greyArrow"
              viewBox="0 0 10 10"
              refX="7"
              refY="5"
              markerWidth="5"
              markerHeight="5"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#7D8592" />
            </marker>
          </defs>

          <rect width="400" height="260" fill="#EFF1F5" />
          <path
            d="M 0 110 Q 120 90 210 130 T 400 95"
            fill="none"
            stroke="#DCE6F2"
            strokeWidth="14"
          />
          <g stroke="#FFFFFF" strokeWidth="5" opacity="0.85">
            <line x1="0" y1="55" x2="400" y2="65" />
            <line x1="0" y1="150" x2="400" y2="140" />
            <line x1="0" y1="215" x2="400" y2="205" />
            <line x1="75" y1="0" x2="95" y2="260" />
            <line x1="190" y1="0" x2="180" y2="260" />
            <line x1="305" y1="0" x2="325" y2="260" />
          </g>

          {mode === 'fare' ? (
            <>
              <path
                d="M 88 78 C 145 105, 195 145, 298 165"
                fill="none"
                stroke="#4B1F78"
                strokeWidth="5"
                strokeLinecap="round"
              />
              <g transform="translate(88, 78)">
                <path
                  d="M0,-24 C10,-24 16,-17 16,-8 C16,2 0,14 0,14 C0,14 -16,2 -16,-8 C-16,-17 -10,-24 0,-24 Z"
                  fill="#4B1F78"
                  stroke="#FFFFFF"
                  strokeWidth="2"
                />
                <text x="0" y="-5" textAnchor="middle" fill="#FFFFFF" fontSize="11" fontWeight="800">
                  A
                </text>
              </g>
              <g transform="translate(298, 165)">
                <path
                  d="M0,-24 C10,-24 16,-17 16,-8 C16,2 0,14 0,14 C0,14 -16,2 -16,-8 C-16,-17 -10,-24 0,-24 Z"
                  fill="url(#pinBGrad)"
                  stroke="#FFFFFF"
                  strokeWidth="2"
                />
                <text x="0" y="-5" textAnchor="middle" fill="#FFFFFF" fontSize="11" fontWeight="800">
                  B
                </text>
              </g>
            </>
          ) : (
            <>
              <path
                d="M 80 72 Q 112 95 142 122"
                fill="none"
                stroke="#5F6673"
                strokeWidth="4"
                strokeDasharray="6 6"
                strokeLinecap="round"
              />
              <path
                d="M 142 122 C 205 140, 255 150, 315 170"
                fill="none"
                stroke="#7D8592"
                strokeWidth="5"
                strokeLinecap="round"
                markerEnd="url(#greyArrow)"
              />
              <circle cx="80" cy="72" r="10" fill="#12A7C4" fillOpacity="0.24" />
              <circle cx="80" cy="72" r="6" fill="#12A7C4" stroke="#FFFFFF" strokeWidth="2" />
              <g transform="translate(318, 172)">
                <path
                  d="M0,-22 C9,-22 14,-15 14,-7 C14,2 0,12 0,12 C0,12 -14,2 -14,-7 C-14,-15 -9,-22 0,-22 Z"
                  fill="url(#pinBGrad)"
                  stroke="#FFFFFF"
                  strokeWidth="2"
                />
                <text x="0" y="-4" textAnchor="middle" fill="#FFFFFF" fontSize="10" fontWeight="800">
                  B
                </text>
              </g>
            </>
          )}
        </svg>
      )}

      {mode === 'fare' ? (
        <>
          <span className="pointer-events-none absolute left-[18%] top-[16%] rounded-lg bg-white/95 px-2 py-0.5 text-[12px] font-bold text-[#4B1F78] shadow-sm">
            {fromPlace.shortName}
          </span>
          <span className="pointer-events-none absolute right-[18%] top-[44%] rounded-lg bg-white/95 px-2 py-0.5 text-[12px] font-bold text-[#111418] shadow-sm">
            {toPlace.shortName}
          </span>

          {routeSummary && (
            <div className="pointer-events-none absolute bottom-3 right-3 rounded-[12px] border border-[#E6E8EC] bg-white px-3 py-2 text-right shadow-md">
              <div className="text-[14px] font-extrabold text-[#111418]">
                {routeSummary.distanceKm} km · {routeSummary.durationMins} mins
              </div>
              <div className="text-[12px] text-[#5F6673]">
                {routeViaLabel || `Route via ${routeSummary.routeSummary}`}
              </div>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="pointer-events-none absolute left-3 top-3 rounded-full border border-[#E6E8EC] bg-white px-2.5 py-1 text-[12px] font-bold text-[#111418] shadow-sm">
            📍 {gpsLabel}
          </div>

          {/* Clickable SVG-overlay stand pins when using offline/fallback map */}
          {!hasMapsKey &&
            projectedStands.map(({ stand, xPct, yPct }) => {
              const isMetro = stand.source === 'metro_share';
              const isSelected = selectedStandId === stand.id;
              return (
                <button
                  key={stand.id}
                  type="button"
                  onClick={() => onSelectStand?.(stand)}
                  aria-label={`${stand.name} (${stand.walkMinutes} min walk)`}
                  style={{ left: `${xPct}%`, top: `${yPct}%` }}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 grid h-8 w-8 place-items-center rounded-full border-2 shadow-md transition ${
                    isMetro
                      ? 'border-white bg-[#4B1F78] text-white'
                      : 'border-[#5F6673] bg-white text-[#5F6673]'
                  } ${isSelected ? 'scale-125 ring-2 ring-[#12A7C4]' : 'hover:scale-110'}`}
                >
                  {isMetro ? (
                    <TrainFront size={14} aria-hidden="true" />
                  ) : (
                    <CarFront size={14} aria-hidden="true" />
                  )}
                </button>
              );
            })}

          {bestStand && (
            <>
              <div className="pointer-events-none absolute left-4 top-[54px] flex items-center gap-1 rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-semibold text-[#5F6673] shadow-sm">
                <Footprints size={12} aria-hidden="true" />
                <span>{bestStand.walkMeters}m</span>
              </div>
              <div className="pointer-events-none absolute left-[18%] top-[53%] rounded-full border border-[#4B1F78]/20 bg-white px-2.5 py-1 text-[12px] font-bold text-[#4B1F78] shadow-sm">
                📍 {standLabel || `${bestStand.name} (${bestStand.walkMeters}m)`}
              </div>
            </>
          )}

          <span className="pointer-events-none absolute right-4 top-[48%] rounded-lg bg-white/95 px-2 py-0.5 text-[12px] font-bold text-[#111418] shadow-sm">
            {toPlace.shortName}
          </span>

          {walkPillText && (
            <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-[#E6E8EC] bg-white px-3.5 py-1.5 text-[13px] font-bold text-[#111418] shadow-md">
              🚶 {walkPillText}
            </div>
          )}
        </>
      )}
    </div>
  );
}
