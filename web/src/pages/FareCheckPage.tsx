import { useId, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CalendarClock,
  ChevronDown,
  ChevronUp,
  Lightbulb,
  LocateFixed,
  Mic,
  Moon,
  Radio,
  Sparkles,
} from 'lucide-react';
import { PUNE_TARIFF } from '@shared/fareEngine';
import { ErrorBanner } from '../components/ErrorBanner';
import { PuneMapCard } from '../components/PuneMapCard';
import { PunePlacesInput } from '../components/PunePlacesInput';
import { ReportToRtoSheet } from '../components/ReportToRtoSheet';
import { useTrip } from '../context/TripContext';
import { formatMessage } from '../i18n/useI18n';
import { requestFareExplanation } from '../lib/apiClient';
import { PUNE_PLACES, getBrowserMapsKey } from '../lib/mapsService';

interface SpeechRecognitionCtor {
  new (): {
    lang: string;
    interimResults: boolean;
    onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
    onerror: (() => void) | null;
    start: () => void;
  };
}

export function FareCheckPage() {
  const navigate = useNavigate();
  const {
    t,
    lang,
    gps,
    usingLiveGps,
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
    retryRoute,
    bestStand,
    fareBreakdown,
    fareVerdict,
    standsLoading,
    standsRadius,
    searchWiderStands,
    setDriverModalOpen,
  } = useTrip();

  const [editingFrom, setEditingFrom] = useState(false);
  const [showTimePicker, setShowTimePicker] = useState(false);
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [listeningDest, setListeningDest] = useState(false);
  const [explainText, setExplainText] = useState<string | null>(null);
  const [explaining, setExplaining] = useState(false);
  const [reportSheetOpen, setReportSheetOpen] = useState(false);

  const placesListId = useId();
  const fromInputId = useId();
  const toInputId = useId();
  const timeInputId = useId();
  const quotedInputId = useId();

  const hasMapsKey = Boolean(getBrowserMapsKey());
  const gpsDeniedOrUnavailable =
    gps.status === 'denied' || gps.status === 'unavailable';
  const showFromInput = editingFrom || gpsDeniedOrUnavailable;
  const editableFromValue = fromText.startsWith('Current Location (GPS) · ')
    ? fromPlace.label
    : fromText;

  const startVoiceDestination = () => {
    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const Recognition = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Recognition) return;
    const rec = new Recognition();
    rec.lang = lang === 'mr' ? 'mr-IN' : lang === 'hi' ? 'hi-IN' : 'en-IN';
    rec.interimResults = false;
    setListeningDest(true);
    rec.onresult = (ev) => {
      const spoken = ev.results?.[0]?.[0]?.transcript;
      if (spoken) setToInput(spoken);
      setListeningDest(false);
    };
    rec.onerror = () => setListeningDest(false);
    rec.start();
  };

  const handleExplainWithGemini = async () => {
    setExplaining(true);
    try {
      const res = await requestFareExplanation(fareBreakdown, lang);
      setExplainText(res.explanation);
    } catch {
      setExplainText(null);
    } finally {
      setExplaining(false);
    }
  };

  const verdictChip =
    fareVerdict.status === 'matches'
      ? {
          text: t.fareCheck.verdictMatches,
          cls: 'bg-[#1E8E3E] text-white',
        }
      : fareVerdict.status === 'above'
        ? {
            text: formatMessage(t.fareCheck.verdictAbove, {
              overBy: fareVerdict.overBy,
            }),
            cls: 'bg-[#D98E1A] text-white',
          }
        : null;

  const complaintDisabled =
    quotedFareInput != null && fareVerdict.status === 'matches';

  return (
    <div className="space-y-4">
      <datalist id={placesListId}>
        {PUNE_PLACES.map((p) => (
          <option key={p.label} value={p.label} />
        ))}
      </datalist>

      {/* Title & Subtitle */}
      <div>
        <h1 className="text-[28px] font-extrabold leading-[1.15] tracking-tight text-[#111418]">
          {t.fareCheck.title}
        </h1>
        <p className="mt-1 text-[14px] text-[#5F6673]">{t.fareCheck.subtitle}</p>
      </div>

      {gps.status === 'denied' && (
        <ErrorBanner
          title={t.fareCheck.gpsDeniedTitle}
          message={
            gps.errorReason === 'insecure_origin'
              ? t.fareCheck.gpsInsecureMsg
              : t.fareCheck.gpsDeniedMsg
          }
          retryLabel={t.fareCheck.retry}
          onRetry={recenterOnGps}
        />
      )}

      {gps.status === 'unavailable' && (
        <ErrorBanner
          title={t.fareCheck.gpsUnavailableTitle}
          message={t.fareCheck.gpsUnavailableMsg}
          retryLabel={t.fareCheck.retry}
          onRetry={recenterOnGps}
        />
      )}

      {gps.outsidePune && (
        <ErrorBanner
          title={t.fareCheck.outsidePuneTitle}
          message={t.fareCheck.outsidePuneMsg}
          retryLabel={t.fareCheck.retry}
          onRetry={recenterOnGps}
        />
      )}

      {noRouteError && (
        <ErrorBanner
          title={t.fareCheck.noRouteTitle}
          message={t.fareCheck.noRouteMsg}
          retryLabel={t.fareCheck.retry}
          onRetry={retryRoute}
        />
      )}

      {/* Route Card */}
      <section className="mm-card p-4" aria-label="Route inputs">
        <div className="flex gap-3">
          {/* Left pin rail */}
          <div className="flex flex-col items-center pt-1.5" aria-hidden="true">
            <span className="grid h-7 w-7 place-items-center rounded-full bg-[#4B1F78] text-[12px] font-extrabold text-white shadow-sm">
              A
            </span>
            <span className="my-1.5 h-10 w-0.5 border-l-2 border-dotted border-[#5F6673]/50" />
            <span
              className="grid h-7 w-7 place-items-center rounded-full text-[12px] font-extrabold text-white shadow-sm"
              style={{
                background: 'linear-gradient(135deg, #E53935 0%, #12A7C4 100%)',
              }}
            >
              B
            </span>
          </div>

          {/* Right fields */}
          <div className="min-w-0 flex-1">
            {/* Row A */}
            <div className="pb-2.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor={fromInputId}
                  className="text-[13px] font-semibold text-[#5F6673]"
                >
                  {t.fareCheck.from}
                </label>
                <div className="flex items-center gap-2">
                  {gps.status === 'ok' && usingLiveGps ? (
                    <span className="inline-flex items-center gap-1 text-[12px] font-medium text-[#5F6673]">
                      <Radio size={13} className="text-[#12A7C4]" aria-hidden="true" />
                      {gps.accuracyMeters != null
                        ? formatMessage(t.fareCheck.gpsActiveAcc, {
                            acc: gps.accuracyMeters,
                          })
                        : t.fareCheck.gpsActive}
                    </span>
                  ) : gps.status === 'locating' ? (
                    <span className="text-[12px] text-[#5F6673]">
                      {t.fareCheck.gpsLocating}
                    </span>
                  ) : null}

                  {(!usingLiveGps || gps.status !== 'ok') &&
                    gps.status !== 'locating' && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingFrom(false);
                          recenterOnGps();
                        }}
                        className="inline-flex items-center gap-1 rounded-full border border-[#12A7C4]/50 bg-[#EAF8FB] px-2 py-0.5 text-[11px] font-bold text-[#0F697D]"
                      >
                        <LocateFixed size={11} aria-hidden="true" />
                        {t.fareCheck.useGps}
                      </button>
                    )}
                </div>
              </div>

              {showFromInput ? (
                <PunePlacesInput
                  id={fromInputId}
                  listId={placesListId}
                  value={editableFromValue}
                  autoFocus={editingFrom}
                  hasMapsKey={hasMapsKey}
                  placeholder="Type pickup in Pune / PCMC"
                  onBlur={() => setEditingFrom(false)}
                  onChangeText={setFromInput}
                  onSelectPlace={selectFromPlace}
                  className="mt-1 w-full rounded-lg border border-[#4B1F78] px-2.5 py-1.5 text-[15px] font-semibold text-[#111418]"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => setEditingFrom(true)}
                  className="mt-0.5 block w-full truncate text-left text-[15px] font-bold text-[#111418]"
                >
                  {fromText}
                </button>
              )}
            </div>

            <div className="border-t border-[#E6E8EC]" />

            {/* Row B */}
            <div className="py-2.5">
              <label
                htmlFor={toInputId}
                className="block text-[13px] font-semibold text-[#5F6673]"
              >
                {t.fareCheck.to}
              </label>
              <div className="mt-0.5 flex items-center gap-2">
                <PunePlacesInput
                  id={toInputId}
                  listId={placesListId}
                  value={toText}
                  hasMapsKey={hasMapsKey}
                  placeholder="Swargate Bus Stand, Pune"
                  onChangeText={setToInput}
                  onSelectPlace={selectToPlace}
                  className="min-w-0 flex-1 bg-transparent text-[15px] font-bold text-[#111418] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={startVoiceDestination}
                  aria-label={t.fareCheck.speakDest}
                  className={`grid h-9 w-9 shrink-0 place-items-center rounded-full border ${
                    listeningDest
                      ? 'border-[#E53935] bg-red-50 text-[#E53935]'
                      : 'border-[#E6E8EC] bg-slate-50 text-[#4B1F78]'
                  }`}
                >
                  <Mic size={16} aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="border-t border-[#E6E8EC] pt-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[14px] font-semibold text-[#111418]">
                {t.fareCheck.departureTime}: {departureTime}{' '}
                {isJustNow ? `(${t.fareCheck.justNow})` : ''}
              </span>
              {fareBreakdown.isNight && (
                <span className="inline-flex items-center gap-1 rounded-full border border-[#D98E1A] bg-[#FFF4E3] px-2.5 py-0.5 text-[12px] font-bold text-[#D98E1A]">
                  <Moon size={12} aria-hidden="true" />
                  {t.fareCheck.nightRate}
                </span>
              )}
            </div>
            <button
              type="button"
              aria-label={t.fareCheck.departureTime}
              onClick={() => setShowTimePicker((prev) => !prev)}
              className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-[#E6E8EC] bg-slate-50 text-[#4B1F78]"
            >
              <CalendarClock size={18} aria-hidden="true" />
            </button>
          </div>

          {showTimePicker && (
            <div className="mt-2.5 flex items-center gap-2 rounded-xl bg-slate-50 p-2.5">
              <label
                htmlFor={timeInputId}
                className="text-[13px] font-semibold text-[#5F6673]"
              >
                Time
              </label>
              <input
                id={timeInputId}
                type="time"
                value={departureTime}
                onChange={(e) => setDepartureTimeValue(e.target.value, false)}
                className="rounded-lg border border-[#E6E8EC] bg-white px-2.5 py-1 text-[14px] font-bold"
              />
              <button
                type="button"
                onClick={() => {
                  const now = new Date();
                  const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(
                    now.getMinutes(),
                  ).padStart(2, '0')}`;
                  setDepartureTimeValue(hhmm, true);
                  setShowTimePicker(false);
                }}
                className="ml-auto rounded-lg bg-[#4B1F78] px-3 py-1 text-[12px] font-bold text-white"
              >
                {t.fareCheck.justNow}
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Shared / Seat Auto Alert Card */}
      {bestStand ? (
        <button
          type="button"
          onClick={() => navigate('/shared')}
          className="block w-full rounded-[20px] border-2 border-[#12A7C4] bg-[#EAF8FB] p-4 text-left shadow-[0_2px_10px_rgba(0,0,0,0.05)] transition hover:brightness-[0.98]"
        >
          <div className="text-[18px] font-bold text-[#111418]">
            {t.fareCheck.sharedAlertTitle}
          </div>
          <p className="mt-1.5 flex items-start gap-2 text-[15px] leading-snug text-[#111418]">
            <Lightbulb
              size={18}
              className="mt-0.5 shrink-0 text-[#D98E1A]"
              aria-hidden="true"
            />
            <span>
              {bestStand.servesDestination === true && bestStand.perSeatFare != null
                ? formatMessage(t.fareCheck.sharedAlertLine, {
                    meters: bestStand.walkMeters,
                    stand: bestStand.name.replace(' Shared Stand', ' Stand'),
                    dest: toPlace.shortName,
                    fare: bestStand.perSeatFare,
                  })
                : formatMessage(t.fareCheck.sharedAlertAsk, {
                    meters: bestStand.walkMeters,
                    stand: bestStand.name,
                  })}
            </span>
          </p>
          {bestStand.isSample && bestStand.servesDestination === true && (
            <p className="mt-1.5 pl-6 text-[13px] text-[#5F6673]">
              {t.fareCheck.sharedAlertSample}
            </p>
          )}
        </button>
      ) : !standsLoading ? (
        <div className="rounded-[20px] border-2 border-[#12A7C4] bg-[#EAF8FB] p-4 text-[14px] font-semibold text-[#111418]">
          <p>{t.fareCheck.noStandNearby}</p>
          {standsRadius < 3000 && (
            <button
              type="button"
              onClick={searchWiderStands}
              className="mt-2 rounded-xl bg-[#4B1F78] px-3 py-1.5 text-[13px] font-bold text-white"
            >
              {t.fareCheck.searchWider}
            </button>
          )}
        </div>
      ) : null}

      {/* Map Card */}
      <PuneMapCard
        mode="fare"
        fromPlace={fromPlace}
        toPlace={toPlace}
        routeSummary={routeSummary}
        routeViaLabel={
          routeSummary
            ? formatMessage(t.fareCheck.routeVia, {
                summary: routeSummary.routeSummary,
              })
            : undefined
        }
      />

      {/* Fare Card */}
      <section
        className="rounded-[20px] border border-[#1E8E3E]/25 bg-[#EAF7EE] p-5 text-center shadow-[0_2px_10px_rgba(0,0,0,0.05)]"
        aria-label="Estimated RTO fare"
      >
        <div className="text-[30px] font-extrabold leading-tight text-[#111418] sm:text-[34px]">
          {formatMessage(t.fareCheck.rtoEstimatedFare, {
            fare: fareBreakdown.total,
          })}
        </div>
        <p className="mt-1.5 text-[14px] font-medium text-[#111418]">
          {formatMessage(t.fareCheck.fairRange, {
            low: fareBreakdown.rangeLow,
            high: fareBreakdown.rangeHigh,
          })}
        </p>
        {bestStand && bestStand.servesDestination === true && bestStand.perSeatFare != null && (
          <p className="mt-1 text-[14px] font-bold text-[#1E8E3E]">
            {formatMessage(t.fareCheck.sharedFareStand, {
              fare: bestStand.perSeatFare,
            })}
          </p>
        )}

        {/* Quick Driver Quote check + Verdict Chip */}
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
          <label htmlFor={quotedInputId} className="text-[12px] font-semibold text-[#5F6673]">
            Driver quote ₹
          </label>
          <input
            id={quotedInputId}
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            placeholder="e.g. 105"
            value={quotedFareInput ?? ''}
            onChange={(e) => {
              const raw = e.target.value.replace(/[^\d]/g, '');
              setQuotedFareInput(raw ? Number(raw) : null);
            }}
            className="w-20 rounded-lg border border-[#E6E8EC] bg-white px-2 py-1 text-center text-[13px] font-bold text-[#111418]"
          />
          {verdictChip && (
            <span
              className={`rounded-full px-2.5 py-0.5 text-[12px] font-bold ${verdictChip.cls}`}
            >
              {verdictChip.text}
            </span>
          )}
        </div>

        <div className="mt-2.5 flex items-center justify-center gap-4">
          <button
            type="button"
            onClick={() => setShowBreakdown((prev) => !prev)}
            aria-expanded={showBreakdown}
            className="inline-flex items-center gap-1 text-[13px] font-bold text-[#4B1F78] underline underline-offset-2"
          >
            {showBreakdown ? t.fareCheck.hideBreakdown : t.fareCheck.seeBreakdown}
            {showBreakdown ? (
              <ChevronUp size={15} aria-hidden="true" />
            ) : (
              <ChevronDown size={15} aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            disabled={explaining}
            onClick={() => void handleExplainWithGemini()}
            className="inline-flex items-center gap-1 text-[13px] font-bold text-[#4B1F78] underline underline-offset-2"
          >
            <Sparkles size={14} aria-hidden="true" />
            {explaining ? t.fareCheck.explaining : t.fareCheck.explainWithGemini}
          </button>
        </div>

        {explainText && (
          <div className="mt-3 rounded-[14px] border border-[#4B1F78]/20 bg-white p-3 text-left text-[13px] leading-relaxed text-[#111418]">
            {explainText}
          </div>
        )}

        {showBreakdown && (
          <div className="mt-3 rounded-[14px] border border-[#E6E8EC] bg-white p-3 text-left text-[13px]">
            <div className="flex justify-between py-1">
              <span className="text-[#5F6673]">
                {formatMessage(t.fareCheck.breakdownMin, {
                  km: PUNE_TARIFF.minDistanceKm,
                })}
              </span>
              <span className="font-bold">₹{fareBreakdown.minFare}</span>
            </div>
            <div className="flex justify-between border-t border-[#E6E8EC] py-1">
              <span className="text-[#5F6673]">
                {formatMessage(t.fareCheck.breakdownExtra, {
                  rate: PUNE_TARIFF.perStep,
                })}
              </span>
              <span className="font-bold">₹{fareBreakdown.distanceCharge}</span>
            </div>
            <div className="flex justify-between border-t border-[#E6E8EC] py-1">
              <span className="text-[#5F6673]">{t.fareCheck.breakdownNight}</span>
              <span className="font-bold">₹{fareBreakdown.nightCharge}</span>
            </div>
            <div className="flex items-center justify-between border-t border-[#E6E8EC] py-1">
              <span className="text-[#5F6673]">{t.fareCheck.breakdownLuggage}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Decrease big bags"
                  onClick={() => setBigBags(Math.max(0, bigBags - 1))}
                  className="grid h-6 w-6 place-items-center rounded border border-[#E6E8EC] font-bold"
                >
                  −
                </button>
                <span className="font-bold">
                  {bigBags} (₹{fareBreakdown.luggage})
                </span>
                <button
                  type="button"
                  aria-label="Increase big bags"
                  onClick={() => setBigBags(Math.min(10, bigBags + 1))}
                  className="grid h-6 w-6 place-items-center rounded border border-[#E6E8EC] font-bold"
                >
                  +
                </button>
              </div>
            </div>
            <div className="flex justify-between border-t border-[#111418]/15 pt-1.5 text-[14px] font-extrabold">
              <span>{t.fareCheck.breakdownTotal}</span>
              <span>₹{fareBreakdown.total}</span>
            </div>
          </div>
        )}
      </section>

      {/* Amber Prompt */}
      <div className="rounded-[16px] border-2 border-[#D98E1A] bg-[#FFF4E3] px-4 py-3 text-[14px] font-semibold text-[#111418]">
        {t.fareCheck.amberPrompt}
      </div>

      {/* Button Row */}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => setDriverModalOpen(true)}
          className="mm-btn-primary px-3"
        >
          {t.fareCheck.showToDriver}
        </button>
        <button
          type="button"
          disabled={complaintDisabled}
          title={complaintDisabled ? t.fareCheck.withinRangeTooltip : undefined}
          onClick={() => navigate('/record')}
          className={`mm-btn-secondary px-3 text-[14px] leading-tight ${
            complaintDisabled ? 'cursor-not-allowed opacity-50' : ''
          }`}
        >
          {t.fareCheck.fileComplaint}
        </button>
      </div>

      {/* One-tap Report to RTO on WhatsApp button */}
      {routeSummary && (
        <button
          type="button"
          onClick={() => setReportSheetOpen(true)}
          className="flex h-[52px] w-full items-center justify-center gap-2 rounded-[16px] bg-[#1E8E3E] px-4 text-[15px] font-extrabold text-white shadow-sm transition hover:brightness-95"
        >
          <span>Report to RTO</span>
        </button>
      )}

      <ReportToRtoSheet
        open={reportSheetOpen}
        onClose={() => setReportSheetOpen(false)}
        pickup={fromPlace.shortName}
        drop={toPlace.shortName}
        distanceKm={routeSummary?.distanceKm ?? null}
        expectedFare={fareBreakdown.total}
        initialFareDemanded={quotedFareInput}
        lat={gps.coords?.lat ?? fromPlace.lat}
        lng={gps.coords?.lng ?? fromPlace.lng}
      />
    </div>
  );
}
