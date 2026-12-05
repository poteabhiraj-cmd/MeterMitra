import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CarFront,
  ExternalLink,
  Footprints,
  Mic,
  Navigation,
  TrainFront,
  Video,
  X,
} from 'lucide-react';
import { PuneMapCard } from '../components/PuneMapCard';
import { useTrip } from '../context/TripContext';
import { formatMessage } from '../i18n/useI18n';
import type { NearbyStandItem } from '../lib/mapsService';

type StandFilter = 'all' | 'metro' | 'google' | 'dest';

export function SharedRoutePage() {
  const navigate = useNavigate();
  const {
    t,
    gps,
    fromPlace,
    toPlace,
    routeSummary,
    nearbyStands,
    standsRadius,
    searchWiderStands,
    bestStand,
    fareBreakdown,
    quotedFareInput,
    fareVerdict,
    setDriverModalOpen,
  } = useTrip();

  const [filter, setFilter] = useState<StandFilter>('all');
  const [sheetStand, setSheetStand] = useState<NearbyStandItem | null>(null);

  const sortedStands = useMemo(
    () =>
      [...nearbyStands].sort(
        (a, b) => a.walkMinutes - b.walkMinutes || a.walkMeters - b.walkMeters,
      ),
    [nearbyStands],
  );

  const filteredStands = useMemo(() => {
    if (filter === 'metro') {
      return sortedStands.filter((s) => s.source === 'metro_share');
    }
    if (filter === 'google') {
      return sortedStands.filter((s) => s.source === 'google_maps');
    }
    if (filter === 'dest') {
      return sortedStands.filter((s) => s.servesDestination === true);
    }
    return sortedStands;
  }, [filter, sortedStands]);

  const walkMeters = bestStand?.walkMeters ?? 120;
  const walkMins = bestStand?.walkMinutes ?? 2;
  const complaintDisabled =
    quotedFareInput != null && fareVerdict.status === 'matches';

  return (
    <div className="space-y-4">
      {/* Map Card (320px tall) + Legend */}
      <div>
        <PuneMapCard
          mode="shared"
          fromPlace={fromPlace}
          toPlace={toPlace}
          routeSummary={routeSummary}
          bestStand={bestStand}
          stands={sortedStands}
          selectedStandId={sheetStand?.id ?? null}
          onSelectStand={(stand) => setSheetStand(stand)}
          gpsLabel={
            gps.status === 'ok' && gps.label && !gps.outsidePune
              ? `GPS: ${gps.label}`
              : t.shared.currentGpsLabel
          }
          standLabel={
            bestStand
              ? formatMessage(t.shared.standLabel, {
                  stand: bestStand.name,
                  meters: walkMeters,
                })
              : undefined
          }
          walkPillText={
            bestStand
              ? formatMessage(t.shared.walkPill, {
                  mins: walkMins,
                  meters: walkMeters,
                })
              : undefined
          }
        />

        <div className="mt-2 flex items-center justify-center gap-4 text-[12px] font-medium text-[#5F6673]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#4B1F78]" />
            {t.shared.legendMetro}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full border border-[#5F6673] bg-white" />
            {t.shared.legendGoogle}
          </span>
        </div>
      </div>

      {/* Compare Card */}
      <section
        className="mm-card grid grid-cols-2 divide-x divide-[#E6E8EC] p-4"
        aria-label="Meter vs shared fare comparison"
      >
        <div className="pr-3">
          <div className="text-[14px] font-bold text-[#5F6673]">
            {t.shared.rtoMeterFare}
          </div>
          <div className="mt-1 text-[44px] font-extrabold leading-none text-[#111418]">
            ₹{fareBreakdown.total}
          </div>
          <div className="mt-2 text-[13px] font-semibold text-[#111418]">
            {routeSummary
              ? `${routeSummary.distanceKm} km · ${routeSummary.durationMins} mins`
              : '4.8 km · 14 mins'}
          </div>
          <div className="mt-0.5 text-[13px] text-[#5F6673]">
            {formatMessage(t.shared.fareRange, {
              low: fareBreakdown.rangeLow,
              high: fareBreakdown.rangeHigh,
            })}
          </div>
        </div>

        <div className="pl-3">
          <div className="text-[14px] font-bold text-[#5F6673]">
            {t.shared.sharedAutoPoint}
          </div>

          {bestStand && bestStand.perSeatFare != null ? (
            <>
              <div className="mt-2 inline-block rounded-full bg-[#1E8E3E] px-3.5 py-1.5 text-[22px] font-extrabold leading-tight text-white">
                {formatMessage(t.shared.perSeat, {
                  fare: bestStand.perSeatFare,
                })}
              </div>
              <div className="mt-2 text-[13px] font-semibold text-[#111418]">
                {formatMessage(t.shared.walkToStand, {
                  stand: bestStand.name,
                })}
              </div>
              {bestStand.isSample && (
                <div className="mt-0.5 text-[12px] text-[#5F6673]">
                  {t.shared.sampleTag}
                </div>
              )}
            </>
          ) : bestStand ? (
            <>
              <div className="mt-2 inline-block rounded-full bg-[#EAF8FB] px-3 py-1 text-[14px] font-extrabold text-[#12A7C4]">
                {t.shared.askAtStand}
              </div>
              <div className="mt-2 text-[13px] font-semibold text-[#111418]">
                {formatMessage(t.shared.walkToStand, {
                  stand: bestStand.name,
                })}
              </div>
            </>
          ) : (
            <p className="mt-2 text-[13px] text-[#5F6673]">{t.shared.noStandMsg}</p>
          )}
        </div>
      </section>

      {/* Scrollable Stands List + Filter Chips */}
      <section className="mm-card p-4" aria-label="Nearby rickshaw stands">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[18px] font-bold text-[#111418]">
            {formatMessage(t.shared.standsNearYou, {
              count: filteredStands.length,
            })}
          </h2>
          {standsRadius < 3000 && (
            <button
              type="button"
              onClick={searchWiderStands}
              className="text-[12px] font-bold text-[#4B1F78] underline"
            >
              {t.shared.searchWider}
            </button>
          )}
        </div>

        {/* Filter Chips */}
        <div className="mt-2.5 flex flex-wrap gap-1.5" role="group" aria-label="Filter stands">
          {(
            [
              { id: 'all', label: t.shared.filterAll },
              { id: 'metro', label: t.shared.filterMetro },
              { id: 'google', label: t.shared.filterGoogle },
              { id: 'dest', label: t.shared.filterDest },
            ] as const
          ).map((chip) => {
            const active = filter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(chip.id)}
                className={`rounded-full border px-3 py-1 text-[12px] font-bold transition ${
                  active
                    ? 'border-[#4B1F78] bg-[#4B1F78] text-white'
                    : 'border-[#E6E8EC] bg-slate-50 text-[#5F6673]'
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>

        {filteredStands.length === 0 ? (
          <div className="mt-3 rounded-[14px] border border-[#E6E8EC] bg-slate-50 p-3.5 text-center text-[13px] text-[#5F6673]">
            <p>{t.shared.noStandMsg}</p>
            {standsRadius < 3000 && (
              <button
                type="button"
                onClick={searchWiderStands}
                className="mt-2 rounded-xl bg-[#4B1F78] px-3.5 py-1.5 text-[13px] font-bold text-white"
              >
                {t.shared.searchWider}
              </button>
            )}
          </div>
        ) : (
          <ul className="mt-3 max-h-[260px] divide-y divide-[#E6E8EC] overflow-y-auto pr-1">
            {filteredStands.map((stand) => {
              const isMetro = stand.source === 'metro_share';
              return (
                <li key={stand.id}>
                  <button
                    type="button"
                    onClick={() => setSheetStand(stand)}
                    className="flex w-full items-center justify-between gap-3 py-2.5 text-left transition hover:bg-slate-50"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={`grid h-9 w-9 shrink-0 place-items-center rounded-full border ${
                          isMetro
                            ? 'border-[#4B1F78] bg-[#4B1F78] text-white'
                            : 'border-[#5F6673] bg-white text-[#5F6673]'
                        }`}
                      >
                        {isMetro ? (
                          <TrainFront size={16} aria-hidden="true" />
                        ) : (
                          <CarFront size={16} aria-hidden="true" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-[14px] font-bold text-[#111418]">
                          {stand.name}
                        </div>
                        <div className="text-[12px] text-[#5F6673]">
                          🚶{' '}
                          {formatMessage(t.shared.walkDetails, {
                            mins: stand.walkMinutes,
                            meters: stand.walkMeters,
                          })}
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      {stand.perSeatFare != null ? (
                        <span className="inline-block rounded-full bg-[#EAF7EE] px-2.5 py-0.5 text-[12px] font-extrabold text-[#1E8E3E]">
                          ₹{stand.perSeatFare}/seat
                        </span>
                      ) : (
                        <span className="inline-block rounded-full bg-[#EAF8FB] px-2.5 py-0.5 text-[12px] font-bold text-[#12A7C4]">
                          {t.shared.askAtStand}
                        </span>
                      )}
                      {stand.servesDestination && (
                        <div className="mt-0.5 text-[11px] font-semibold text-[#1E8E3E]">
                          ✓ {toPlace.shortName}
                        </div>
                      )}
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Amber Info Box */}
      <div className="rounded-[16px] border-2 border-[#D98E1A] bg-[#FFF4E3] p-3.5 text-[14px] font-semibold text-[#111418]">
        {t.shared.amberInfo}
      </div>

      {/* Full-width Primary Purple Button */}
      <button
        type="button"
        onClick={() => setDriverModalOpen(true)}
        className="mm-btn-primary w-full px-4"
      >
        {t.shared.showNegotiate}
      </button>

      {/* Full-width Amber Outline Two-line Button */}
      <button
        type="button"
        disabled={complaintDisabled}
        title={complaintDisabled ? t.fareCheck.withinRangeTooltip : undefined}
        onClick={() => navigate('/record')}
        className={`mm-btn-secondary flex h-auto w-full items-center gap-3 px-4 py-3 text-left ${
          complaintDisabled ? 'cursor-not-allowed opacity-50' : ''
        }`}
      >
        <span className="flex shrink-0 items-center gap-1 text-[#D98E1A]">
          <Video size={20} aria-hidden="true" />
          <Mic size={18} aria-hidden="true" />
        </span>
        <span>
          <span className="block text-[16px] font-extrabold leading-tight text-[#D98E1A]">
            {t.shared.recordComplaintTitle}
          </span>
          <span className="block text-[13px] font-medium text-[#5F6673]">
            {t.shared.recordComplaintSub}
          </span>
        </span>
      </button>

      {/* Stand Bottom Sheet */}
      {sheetStand && (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center bg-black/45"
          role="dialog"
          aria-modal="true"
          aria-label={sheetStand.name}
          onClick={() => setSheetStand(null)}
        >
          <div
            className="w-full max-w-[430px] rounded-t-[24px] bg-white p-5 shadow-2xl"
            style={{ paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-[18px] font-extrabold text-[#111418]">
                  {sheetStand.name}
                </h3>
                <p className="mt-0.5 text-[13px] text-[#5F6673]">
                  {sheetStand.address}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close stand details"
                onClick={() => setSheetStand(null)}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-[#E6E8EC] text-[#111418]"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <div className="mt-3 flex items-center gap-1.5 text-[14px] font-bold text-[#111418]">
              <Footprints size={16} className="text-[#4B1F78]" aria-hidden="true" />
              <span>
                🚶{' '}
                {formatMessage(t.shared.walkDetails, {
                  mins: sheetStand.walkMinutes,
                  meters: sheetStand.walkMeters,
                })}
              </span>
            </div>

            <div className="mt-3 rounded-[16px] border border-[#E6E8EC] bg-slate-50 p-3.5 text-[14px]">
              {sheetStand.source === 'metro_share' ? (
                <>
                  <p className="font-bold text-[#1E8E3E]">
                    {sheetStand.perSeatFare != null
                      ? `₹${sheetStand.perSeatFare}/seat · ${t.shared.sampleTag}`
                      : t.shared.askAtStand}
                  </p>
                  {sheetStand.servesDestination && (
                    <p className="mt-1 text-[13px] font-semibold text-[#111418]">
                      {formatMessage(t.shared.goesTowards, {
                        dest: toPlace.shortName,
                      })}
                    </p>
                  )}
                </>
              ) : (
                <p className="font-semibold text-[#111418]">
                  {formatMessage(t.shared.googleMapsSharedLine, {
                    fare: fareBreakdown.total,
                    low: fareBreakdown.rangeLow,
                    high: fareBreakdown.rangeHigh,
                  })}
                </p>
              )}
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <a
                href={`https://www.google.com/maps/dir/?api=1&origin=${fromPlace.lat},${fromPlace.lng}&destination=${sheetStand.lat},${sheetStand.lng}&travelmode=walking`}
                target="_blank"
                rel="noopener noreferrer"
                className="mm-btn-primary flex items-center justify-center gap-1.5 px-3 text-[14px]"
              >
                <Navigation size={16} aria-hidden="true" />
                <span>{t.shared.navigateWalk}</span>
              </a>
              <a
                href={sheetStand.googleMapsUri}
                target="_blank"
                rel="noopener noreferrer"
                className="flex h-[56px] items-center justify-center gap-1.5 rounded-[16px] border border-[#E6E8EC] bg-white px-3 text-[14px] font-bold text-[#111418]"
              >
                <ExternalLink size={16} aria-hidden="true" />
                <span>{t.shared.viewOnGoogleMaps}</span>
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
