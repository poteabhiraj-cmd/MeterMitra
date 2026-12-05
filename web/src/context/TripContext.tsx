import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  PUNE_TARIFF,
  calcFare,
  canComplain,
  evidenceTier,
  timeStringToDate,
  verdict,
  type EvidenceTierLevel,
  type FareResult,
  type VerdictResult,
} from '@shared/fareEngine';
import { useLocation, type GpsState } from '../hooks/useLocation';
import { TRANSLATIONS, type LanguageCode, type TranslationBundle } from '../i18n/useI18n';
import type { ExtractedPayload } from '../lib/apiClient';
import {
  PUNE_PLACES,
  fetchNearbyStandsFromServer,
  fetchRouteFromServer,
  findPunePlace,
  type NearbyStandItem,
  type PunePlace,
  type RouteSummary,
} from '../lib/mapsService';

const DRAFT_STORAGE_KEY_EN = 'metermitra_draft_en';
const DRAFT_STORAGE_KEY_MR = 'metermitra_draft_mr';

export interface ComplaintFields {
  autoNumber: string;
  identifiedIssue: string;
  gpsLocation: string;
  timestamp: string;
  transcript: string;
  amountDemanded: number | null;
}

interface TripContextValue {
  lang: LanguageCode;
  setLang: (lang: LanguageCode) => void;
  t: TranslationBundle;

  gps: GpsState;
  usingLiveGps: boolean;
  recenterOnGps: () => void;
  fromPlace: PunePlace;
  toPlace: PunePlace;
  fromText: string;
  toText: string;
  setFromInput: (val: string) => void;
  setToInput: (val: string) => void;
  selectFromPlace: (place: PunePlace) => void;
  selectToPlace: (place: PunePlace) => void;

  departureTime: string;
  isJustNow: boolean;
  setDepartureTimeValue: (hhmm: string, justNow?: boolean) => void;
  bigBags: number;
  setBigBags: (bags: number) => void;

  quotedFareInput: number | null;
  setQuotedFareInput: (val: number | null) => void;

  routeSummary: RouteSummary | null;
  noRouteError: boolean;
  retryRoute: () => void;

  nearbyStands: NearbyStandItem[];
  standsLoading: boolean;
  standsRadius: number;
  searchWiderStands: () => void;
  bestStand: NearbyStandItem | null;
  fareBreakdown: FareResult;
  fareVerdict: VerdictResult;

  driverModalOpen: boolean;
  setDriverModalOpen: (open: boolean) => void;

  videoBlob: Blob | null;
  photoBlob: Blob | null;
  videoDurationSec: number;
  voiceBlob: Blob | null;
  extraction: ExtractedPayload | null;
  setRecordedEvidence: (payload: {
    videoBlob: Blob | null;
    photoBlob?: Blob | null;
    videoDurationSec: number;
    voiceBlob: Blob | null;
    extraction: ExtractedPayload | null;
  }) => void;

  complaintFields: ComplaintFields;
  setComplaintFields: (fields: ComplaintFields) => void;
  complaintTier: EvidenceTierLevel;
  complaintVerdict: VerdictResult;
  complaintAllowed: boolean;
  englishDraft: string;
  marathiDraft: string;
  setDrafts: (en: string, mr: string) => void;
}

const DEFAULT_FROM = PUNE_PLACES[0]; // FC Road, Shivajinagar
const DEFAULT_TO = PUNE_PLACES[1]; // Swargate Bus Stand, Pune

const TripContext = createContext<TripContextValue | null>(null);

function formatComplaintTimestamp(hhmm: string): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = now.getFullYear();
  const [hStr, mStr] = hhmm.split(':');
  const hNum = Number(hStr);
  const ampm = hNum >= 12 ? 'PM' : 'AM';
  const h12 = hNum % 12 === 0 ? 12 : hNum % 12;
  return `${dd}/${mm}/${yyyy}, ${String(h12).padStart(2, '0')}:${mStr || '00'} ${ampm}`;
}

function buildDefaultDrafts(
  fields: ComplaintFields,
  fromShort: string,
  toShort: string,
  rtoEstimate: number,
): { en: string; mr: string } {
  const plate = fields.autoNumber.trim() || 'Not noted';
  const en = [
    'RTO Auto Complaint',
    `1. Vehicle No: ${plate}`,
    `2. Issue: ${fields.identifiedIssue}`,
    `3. GPS Location: ${fields.gpsLocation}`,
    `4. Date & Time: ${fields.timestamp}`,
    `5. Evidence: Video captured via MeterMitra (transcribed · ${fromShort} to ${toShort}, RTO estimate ₹${rtoEstimate})`,
  ]
    .join('\n')
    .slice(0, 700);

  const mr = [
    'RTO रिक्षा तक्रार',
    `1. रिक्षा क्रमांक: ${plate}`,
    `2. समस्या: ${fields.identifiedIssue}`,
    `3. GPS ठिकाण: ${fields.gpsLocation}`,
    `4. तारीख व वेळ: ${fields.timestamp}`,
    `5. पुरावा: MeterMitra द्वारे व्हिडिओ पुरावा (${fromShort} ते ${toShort}, RTO अंदाज ₹${rtoEstimate})`,
  ]
    .join('\n')
    .slice(0, 700);

  return { en, mr };
}

export function TripProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<LanguageCode>('en');
  const gps = useLocation();
  const [userEditedFrom, setUserEditedFrom] = useState(false);
  const autoGpsLocationRef = useRef('FC Road, Shivajinagar, Pune');

  const [fromPlace, setFromPlace] = useState<PunePlace>(DEFAULT_FROM);
  const [toPlace, setToPlace] = useState<PunePlace>(DEFAULT_TO);
  const [fromText, setFromText] = useState(DEFAULT_FROM.label);
  const [toText, setToText] = useState(DEFAULT_TO.label);

  const [departureTime, setDepartureTime] = useState('14:38');
  const [isJustNow, setIsJustNow] = useState(true);
  const [bigBags, setBigBags] = useState(0);
  const [quotedFareInput, setQuotedFareInput] = useState<number | null>(null);

  const [routeSummary, setRouteSummary] = useState<RouteSummary | null>({
    distanceKm: 4.8,
    durationMins: 14,
    routeSummary: 'Shivaji Road',
    polyline: '',
    polylinePath: [
      { lat: DEFAULT_FROM.lat, lng: DEFAULT_FROM.lng },
      { lat: DEFAULT_TO.lat, lng: DEFAULT_TO.lng },
    ],
  });
  const [noRouteError, setNoRouteError] = useState(false);
  const [nearbyStands, setNearbyStands] = useState<NearbyStandItem[]>([]);
  const [standsLoading, setStandsLoading] = useState(true);
  const [standsRadius, setStandsRadius] = useState(1500);

  const [driverModalOpen, setDriverModalOpen] = useState(false);

  const [videoBlob, setVideoBlob] = useState<Blob | null>(null);
  const [photoBlob, setPhotoBlob] = useState<Blob | null>(null);
  const [videoDurationSec, setVideoDurationSec] = useState(14);
  const [voiceBlob, setVoiceBlob] = useState<Blob | null>(null);
  const [extraction, setExtraction] = useState<ExtractedPayload | null>(null);

  const [complaintFields, setComplaintFields] = useState<ComplaintFields>({
    autoNumber: 'MH 12 QX 4567',
    identifiedIssue:
      'Overcharging & Refusal to use Meter (Demanded ₹150 instead of estimate ₹96)',
    gpsLocation: 'FC Road, Shivajinagar, Pune',
    timestamp: formatComplaintTimestamp('14:38'),
    transcript:
      'Driver was refusing to go by meter and demanding 150 rupees instead of ninety-six to Swargate…',
    amountDemanded: 150,
  });

  const [englishDraft, setEnglishDraft] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return window.localStorage.getItem(DRAFT_STORAGE_KEY_EN) || '';
    }
    return '';
  });
  const [marathiDraft, setMarathiDraft] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return window.localStorage.getItem(DRAFT_STORAGE_KEY_MR) || '';
    }
    return '';
  });

  // Auto-fill From when GPS resolves and user hasn't typed a manual pickup
  useEffect(() => {
    if (
      gps.status === 'ok' &&
      gps.coords &&
      !gps.outsidePune &&
      !userEditedFrom
    ) {
      const label = gps.label || DEFAULT_FROM.label;
      setFromPlace({
        label,
        shortName: label.split(',')[0] || 'Current GPS',
        lat: gps.coords.lat,
        lng: gps.coords.lng,
      });
      setFromText(`Current Location (GPS) · ${label}`);

      if (gps.label) {
        const formattedGpsLoc = `${gps.label}, Pune`.replace(', Pune, Pune', ', Pune');
        const prevAuto = autoGpsLocationRef.current;
        autoGpsLocationRef.current = formattedGpsLoc;
        setComplaintFields((prev) =>
          prev.gpsLocation === prevAuto
            ? { ...prev, gpsLocation: formattedGpsLoc }
            : prev,
        );
      }
    }
  }, [gps.status, gps.coords, gps.label, gps.outsidePune, userEditedFrom]);

  const recenterOnGps = useCallback(() => {
    setUserEditedFrom(false);
    if (gps.coords && !gps.outsidePune) {
      const label = gps.label || DEFAULT_FROM.label;
      setFromPlace({
        label,
        shortName: label.split(',')[0] || 'Current GPS',
        lat: gps.coords.lat,
        lng: gps.coords.lng,
      });
      setFromText(`Current Location (GPS) · ${label}`);
    }
    gps.retry();
  }, [gps]);

  const recalcRouteAndStands = useCallback(async () => {
    setNoRouteError(false);
    setStandsLoading(true);
    const [routeRes, standsRes] = await Promise.all([
      fetchRouteFromServer(
        { lat: fromPlace.lat, lng: fromPlace.lng },
        { lat: toPlace.lat, lng: toPlace.lng },
        'DRIVE',
      ),
      fetchNearbyStandsFromServer(
        { lat: fromPlace.lat, lng: fromPlace.lng },
        { lat: toPlace.lat, lng: toPlace.lng },
        standsRadius,
      ),
    ]);
    if (!routeRes) {
      setNoRouteError(true);
      setRouteSummary(null);
    } else {
      setRouteSummary(routeRes);
    }
    setNearbyStands(standsRes);
    setStandsLoading(false);
  }, [fromPlace, toPlace, standsRadius]);

  // Debounce 400ms on origin, destination, departureTime, or bigBags changes
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void recalcRouteAndStands();
    }, 400);
    return () => window.clearTimeout(timer);
  }, [recalcRouteAndStands, departureTime, bigBags]);

  // Immediately re-fetch routes & stands when API keys are saved in dev corner widget
  useEffect(() => {
    const onKeysUpdated = () => {
      void recalcRouteAndStands();
    };
    window.addEventListener('metermitra:keys-updated', onKeysUpdated);
    return () => window.removeEventListener('metermitra:keys-updated', onKeysUpdated);
  }, [recalcRouteAndStands]);

  const bestStand = useMemo<NearbyStandItem | null>(() => {
    if (nearbyStands.length === 0) return null;
    const sorted = [...nearbyStands].sort(
      (a, b) => a.walkMinutes - b.walkMinutes || a.walkMeters - b.walkMeters,
    );
    const servingDest = sorted.find((s) => s.servesDestination === true);
    return servingDest ?? sorted[0];
  }, [nearbyStands]);

  const fareBreakdown = useMemo(() => {
    const km = routeSummary?.distanceKm ?? 4.8;
    return calcFare(km, timeStringToDate(departureTime), bigBags);
  }, [routeSummary, departureTime, bigBags]);

  const fareVerdict = useMemo(
    () => verdict(fareBreakdown, quotedFareInput, []),
    [fareBreakdown, quotedFareInput],
  );

  const effectiveNeedsRetake =
    Boolean(extraction?.needs_retake) && !complaintFields.autoNumber.trim();

  const complaintTier = useMemo(
    () =>
      evidenceTier({
        vehicle_number: complaintFields.autoNumber,
        amount_demanded: complaintFields.amountDemanded,
        rtoFare: fareBreakdown.total,
        needs_retake: effectiveNeedsRetake,
      }),
    [complaintFields, fareBreakdown.total, effectiveNeedsRetake],
  );

  const complaintVerdict = useMemo(
    () =>
      verdict(
        fareBreakdown,
        complaintFields.amountDemanded,
        effectiveNeedsRetake ? ['plate'] : [],
      ),
    [fareBreakdown, complaintFields.amountDemanded, effectiveNeedsRetake],
  );

  const complaintAllowed = useMemo(
    () => canComplain(complaintVerdict, complaintTier),
    [complaintVerdict, complaintTier],
  );

  const defaultDrafts = useMemo(
    () =>
      buildDefaultDrafts(
        complaintFields,
        fromPlace.shortName,
        toPlace.shortName,
        fareBreakdown.total,
      ),
    [complaintFields, fromPlace.shortName, toPlace.shortName, fareBreakdown.total],
  );

  const setFromInput = (val: string) => {
    setUserEditedFrom(true);
    setFromText(val);
    const match = findPunePlace(val);
    if (match) setFromPlace(match);
  };

  const setToInput = (val: string) => {
    setToText(val);
    const match = findPunePlace(val);
    if (match) setToPlace(match);
  };

  const selectFromPlace = (place: PunePlace) => {
    setUserEditedFrom(true);
    setFromPlace(place);
    setFromText(place.label);
  };

  const selectToPlace = (place: PunePlace) => {
    setToPlace(place);
    setToText(place.label);
  };

  const setDepartureTimeValue = (hhmm: string, justNow = false) => {
    setDepartureTime(hhmm);
    setIsJustNow(justNow);
  };

  const setDrafts = (en: string, mr: string) => {
    setEnglishDraft(en);
    setMarathiDraft(mr);
    if (typeof window !== 'undefined') {
      if (en) window.localStorage.setItem(DRAFT_STORAGE_KEY_EN, en);
      else window.localStorage.removeItem(DRAFT_STORAGE_KEY_EN);
      if (mr) window.localStorage.setItem(DRAFT_STORAGE_KEY_MR, mr);
      else window.localStorage.removeItem(DRAFT_STORAGE_KEY_MR);
    }
  };

  const setRecordedEvidence: TripContextValue['setRecordedEvidence'] = ({
    videoBlob: nextVideo,
    photoBlob: nextPhoto = null,
    videoDurationSec: nextDuration,
    voiceBlob: nextVoice,
    extraction: nextExtraction,
  }) => {
    setVideoBlob(nextVideo);
    setPhotoBlob(nextPhoto);
    setVideoDurationSec(nextDuration);
    setVoiceBlob(nextVoice);
    setExtraction(nextExtraction);

    if (nextExtraction) {
      const demanded = nextExtraction.amount_demanded;
      if (demanded != null) setQuotedFareInput(demanded);
      const issueLabelMap: Record<ExtractedPayload['issue_type'], string> = {
        overcharged: 'Overcharging & Refusal to use Meter',
        refused_meter: 'Refusal to use Meter',
        refused_to_go: 'Refusal to ply short distance',
        rude: 'Rude behaviour / harassment',
        other: 'Fare / service issue',
      };
      const baseIssue = issueLabelMap[nextExtraction.issue_type] || 'Fare discrepancy';
      const issueText =
        demanded != null
          ? `${baseIssue} (Demanded ₹${demanded} instead of estimate ₹${fareBreakdown.total})`
          : baseIssue;

      setComplaintFields({
        autoNumber: nextExtraction.vehicle_number || '',
        identifiedIssue: issueText,
        gpsLocation: `${fromPlace.label}, Pune`.replace(', Pune, Pune', ', Pune'),
        timestamp: formatComplaintTimestamp(departureTime),
        transcript: nextExtraction.transcript_summary || '',
        amountDemanded: demanded,
      });
      setDrafts('', '');
    }
  };

  const value: TripContextValue = {
    lang,
    setLang,
    t: TRANSLATIONS[lang],
    gps,
    usingLiveGps: !userEditedFrom && gps.status === 'ok' && !gps.outsidePune,
    recenterOnGps,
    fromPlace,
    toPlace,
    fromText,
    toText,
    setFromInput,
    setToInput,
    selectFromPlace,
    selectToPlace,
    departureTime,
    isJustNow,
    setDepartureTimeValue,
    bigBags,
    setBigBags,
    quotedFareInput,
    setQuotedFareInput,
    routeSummary,
    noRouteError,
    retryRoute: () => void recalcRouteAndStands(),
    nearbyStands,
    standsLoading,
    standsRadius,
    searchWiderStands: () => setStandsRadius(3000),
    bestStand,
    fareBreakdown,
    fareVerdict,
    driverModalOpen,
    setDriverModalOpen,
    videoBlob,
    photoBlob,
    videoDurationSec,
    voiceBlob,
    extraction,
    setRecordedEvidence,
    complaintFields,
    setComplaintFields,
    complaintTier,
    complaintVerdict,
    complaintAllowed,
    englishDraft: englishDraft || defaultDrafts.en,
    marathiDraft: marathiDraft || defaultDrafts.mr,
    setDrafts,
  };

  return <TripContext.Provider value={value}>{children}</TripContext.Provider>;
}

export function useTrip(): TripContextValue {
  const ctx = useContext(TripContext);
  if (!ctx) throw new Error('useTrip must be used within TripProvider');
  return ctx;
}

export const RtoTariffInfo = PUNE_TARIFF;
