import { useCallback, useEffect, useRef, useState } from 'react';

export type LocationStatus = 'locating' | 'ok' | 'denied' | 'unavailable';

export type LocationErrorReason =
  | 'permission_denied'
  | 'timeout'
  | 'position_unavailable'
  | 'insecure_origin'
  | 'unsupported'
  | null;

export interface GpsState {
  status: LocationStatus;
  errorReason: LocationErrorReason;
  coords: { lat: number; lng: number } | null;
  accuracyMeters: number | null;
  label: string | null;
  outsidePune: boolean;
  retry: () => void;
}

export function useLocation(): GpsState {
  const [status, setStatus] = useState<LocationStatus>('locating');
  const [errorReason, setErrorReason] = useState<LocationErrorReason>(null);
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [accuracyMeters, setAccuracyMeters] = useState<number | null>(null);
  const [label, setLabel] = useState<string | null>(null);
  const [outsidePune, setOutsidePune] = useState(false);

  const watchIdRef = useRef<number | null>(null);
  const fallbackWatchIdRef = useRef<number | null>(null);
  const lastGeocodedRef = useRef<string>('');
  const hasFixRef = useRef(false);
  const mountedRef = useRef(true);

  const clearWatches = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    if (fallbackWatchIdRef.current !== null) {
      navigator.geolocation.clearWatch(fallbackWatchIdRef.current);
      fallbackWatchIdRef.current = null;
    }
  }, []);

  const reverseLookup = useCallback(async (lat: number, lng: number) => {
    const bucket = `${lat.toFixed(4)},${lng.toFixed(4)}`;
    if (lastGeocodedRef.current === bucket) return;

    try {
      const res = await fetch(`/api/geocode/reverse?lat=${lat}&lng=${lng}`);
      if (!res.ok) return;
      const data = (await res.json()) as {
        label: string;
        insidePune: boolean;
      };
      if (!mountedRef.current) return;
      lastGeocodedRef.current = bucket;
      setOutsidePune(!data.insidePune);
      if (data.insidePune && data.label) {
        setLabel(data.label);
      }
    } catch {
      // Keep previous label on transient network error and allow retry
    }
  }, []);

  const applyPosition = useCallback(
    (pos: GeolocationPosition) => {
      if (!mountedRef.current) return;
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;
      hasFixRef.current = true;
      setCoords({ lat, lng });
      setAccuracyMeters(Math.round(pos.coords.accuracy));
      setStatus('ok');
      setErrorReason(null);
      void reverseLookup(lat, lng);
    },
    [reverseLookup],
  );

  const startWatch = useCallback(
    (isRetry = true) => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        setStatus('unavailable');
        setErrorReason('unsupported');
        return;
      }

      if (typeof window !== 'undefined' && !window.isSecureContext) {
        setStatus('denied');
        setErrorReason('insecure_origin');
        return;
      }

      clearWatches();

      if (isRetry) {
        lastGeocodedRef.current = '';
        hasFixRef.current = false;
        setStatus('locating');
        setErrorReason(null);
      }

      const handleTerminalError = (err: GeolocationPositionError) => {
        if (!mountedRef.current) return;
        if (err.code === err.PERMISSION_DENIED) {
          clearWatches();
          setStatus('denied');
          setErrorReason('permission_denied');
          return;
        }
        // Preserve an already-acquired fix if a subsequent background poll times out
        if (hasFixRef.current) return;
        setStatus('unavailable');
        setErrorReason(err.code === err.TIMEOUT ? 'timeout' : 'position_unavailable');
      };

      const startLowAccuracyFallback = () => {
        if (fallbackWatchIdRef.current !== null || !navigator.geolocation) return;
        fallbackWatchIdRef.current = navigator.geolocation.watchPosition(
          applyPosition,
          handleTerminalError,
          {
            enableHighAccuracy: false,
            timeout: 20000,
            maximumAge: 60000,
          },
        );
      };

      // 1. Request an immediate coarse/cached fix so desktop & indoor browsers resolve quickly
      navigator.geolocation.getCurrentPosition(
        applyPosition,
        (err) => {
          if (err.code === err.PERMISSION_DENIED) {
            handleTerminalError(err);
          }
        },
        {
          enableHighAccuracy: false,
          timeout: 8000,
          maximumAge: 60000,
        },
      );

      // 2. Watch high-accuracy position; fall back to low-accuracy watch on timeout/unavailable
      watchIdRef.current = navigator.geolocation.watchPosition(
        applyPosition,
        (err) => {
          if (err.code === err.PERMISSION_DENIED) {
            handleTerminalError(err);
            return;
          }
          startLowAccuracyFallback();
        },
        {
          enableHighAccuracy: true,
          timeout: 15000,
          maximumAge: 15000,
        },
      );
    },
    [applyPosition, clearWatches],
  );

  useEffect(() => {
    mountedRef.current = true;
    const timer = window.setTimeout(() => {
      startWatch(false);
    }, 0);
    return () => {
      mountedRef.current = false;
      window.clearTimeout(timer);
      clearWatches();
    };
  }, [startWatch, clearWatches]);

  const retry = useCallback(() => {
    startWatch(true);
  }, [startWatch]);

  return {
    status,
    errorReason,
    coords,
    accuracyMeters,
    label,
    outsidePune,
    retry,
  };
}
