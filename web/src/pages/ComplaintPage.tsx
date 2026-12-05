import { useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  MessageCircle,
  Pencil,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import { PUNE_TARIFF } from '@shared/fareEngine';
import { useTrip } from '../context/TripContext';
import { formatMessage } from '../i18n/useI18n';
import { requestComplaintDraft } from '../lib/apiClient';
import { downloadPuneRtoContactVcf, sendToRto } from '../lib/sendToRto';

export function ComplaintPage() {
  const {
    t,
    fromPlace,
    toPlace,
    routeSummary,
    departureTime,
    bigBags,
    fareBreakdown,
    videoBlob,
    photoBlob,
    extraction,
    complaintFields,
    setComplaintFields,
    complaintTier,
    complaintVerdict,
    complaintAllowed,
    englishDraft,
    marathiDraft,
    setDrafts,
  } = useTrip();

  const [draftLang, setDraftLang] = useState<'en' | 'mr'>('en');
  const [editingDraft, setEditingDraft] = useState(false);
  const [editingFieldKey, setEditingFieldKey] = useState<string | null>(null);
  const [draftBusy, setDraftBusy] = useState(false);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [shareStatus, setShareStatus] = useState<string | null>(null);

  const activeDraft = draftLang === 'en' ? englishDraft : marathiDraft;

  const updateActiveDraft = (value: string) => {
    if (draftLang === 'en') {
      setDrafts(value, marathiDraft);
    } else {
      setDrafts(englishDraft, value);
    }
  };

  const regenerateWithGemini = async () => {
    setDraftBusy(true);
    setDraftError(null);
    try {
      const res = await requestComplaintDraft({
        extracted: {
          vehicle_number: complaintFields.autoNumber || null,
          amount_demanded: complaintFields.amountDemanded,
          transcript_summary: complaintFields.transcript,
          issue_type: extraction?.issue_type ?? 'overcharged',
          needs_retake: extraction?.needs_retake ?? false,
        },
        from: fromPlace.shortName,
        to: toPlace.shortName,
        km: routeSummary?.distanceKm ?? 4.8,
        rtoFare: fareBreakdown.total,
        rangeHigh: fareBreakdown.rangeHigh,
        gpsLabel: complaintFields.gpsLocation,
        timestamp: complaintFields.timestamp,
        language: draftLang,
        tripTime: departureTime,
        bags: bigBags,
      });
      if (draftLang === 'mr') {
        setDrafts(englishDraft, res.draft);
      } else {
        setDrafts(res.draft, marathiDraft);
      }
    } catch (err) {
      setDraftError(
        err instanceof Error ? err.message : 'Could not regenerate draft.',
      );
    } finally {
      setDraftBusy(false);
    }
  };

  const handleOpenWhatsApp = () => {
    if (complaintVerdict.status === 'matches') return;
    const result = sendToRto({
      draft: activeDraft,
      plate: complaintFields.autoNumber,
      videoBlob,
      photoBlob,
    });
    setShareStatus(result.message);
  };

  const tierLabel =
    complaintTier === 'strong'
      ? 'Strong'
      : complaintTier === 'medium'
        ? 'Medium'
        : 'Weak';

  const tierClass =
    complaintTier === 'strong'
      ? 'bg-[#EAF7EE] text-[#1E8E3E] border-[#1E8E3E]/40'
      : complaintTier === 'medium'
        ? 'bg-[#FFF4E3] text-[#D98E1A] border-[#D98E1A]/40'
        : 'bg-slate-100 text-[#5F6673] border-[#E6E8EC]';

  const withinFairRange = complaintVerdict.status === 'matches';
  const whatsappDisabled = withinFairRange || !activeDraft.trim();
  const blockReason = withinFairRange
    ? t.complaint.withinRangeBlocked
    : t.complaint.weakEvidenceBlocked;

  const videoExt = videoBlob?.type.includes('mp4') ? 'mp4' : 'webm';

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-[28px] font-extrabold leading-[1.15] tracking-tight text-[#111418]">
          {t.complaint.title}
        </h1>
        <p className="mt-1 text-[14px] text-[#5F6673]">{t.complaint.subtitle}</p>
      </div>

      {/* Green Banner */}
      <div className="flex items-center gap-2.5 rounded-[16px] border border-[#1E8E3E]/40 bg-[#EAF7EE] px-4 py-3 text-[14px] font-semibold text-[#1E8E3E]">
        <CheckCircle2 size={20} className="shrink-0" aria-hidden="true" />
        <span>{t.complaint.successBanner}</span>
      </div>

      {/* Fare Range + Verdict Summary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[16px] border border-[#E6E8EC] bg-slate-50 px-3.5 py-2.5 text-[13px]">
        <span className="font-semibold text-[#111418]">
          {formatMessage(t.fareCheck.fairRange, {
            low: fareBreakdown.rangeLow,
            high: fareBreakdown.rangeHigh,
          })}
        </span>
        <span
          className={`rounded-full px-2.5 py-0.5 text-[12px] font-bold ${
            complaintVerdict.status === 'above'
              ? 'bg-[#D98E1A] text-white'
              : complaintVerdict.status === 'matches'
                ? 'bg-[#1E8E3E] text-white'
                : 'bg-slate-200 text-[#111418]'
          }`}
        >
          {complaintVerdict.status === 'above'
            ? formatMessage(t.fareCheck.verdictAbove, {
                overBy: complaintVerdict.overBy,
              })
            : complaintVerdict.status === 'matches'
              ? t.fareCheck.verdictMatches
              : t.fareCheck.verdictClarify}
        </span>
      </div>

      {/* Details Card */}
      <section className="mm-card p-4" aria-label="Complaint details">
        <div className="mb-3 flex items-center justify-between gap-2">
          <span className="text-[12px] font-semibold text-[#5F6673]">
            {t.complaint.tapToEditHint}
          </span>
          <span
            className={`rounded-full border px-2.5 py-0.5 text-[12px] font-extrabold ${tierClass}`}
          >
            {t.complaint.evidenceBadge}: {tierLabel}
          </span>
        </div>

        <div className="divide-y divide-[#E6E8EC] text-[14px]">
          {/* Auto Number */}
          <div className="grid grid-cols-[120px_1fr] items-center gap-2 py-2.5">
            <span className="font-semibold text-[#5F6673]">
              {t.complaint.autoNumber}
            </span>
            {editingFieldKey === 'autoNumber' ? (
              <input
                type="text"
                autoFocus
                value={complaintFields.autoNumber}
                onBlur={() => setEditingFieldKey(null)}
                onChange={(e) =>
                  setComplaintFields({
                    ...complaintFields,
                    autoNumber: e.target.value.toUpperCase(),
                  })
                }
                className="rounded-lg border border-[#4B1F78] px-2 py-1 font-bold text-[#111418]"
              />
            ) : (
              <button
                type="button"
                onClick={() => setEditingFieldKey('autoNumber')}
                className="flex items-center justify-between gap-1 text-left font-bold text-[#111418]"
              >
                <span>{complaintFields.autoNumber || '—'}</span>
                <Pencil size={13} className="shrink-0 text-[#5F6673]" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Quoted Fare */}
          <div className="grid grid-cols-[120px_1fr] items-center gap-2 py-2.5">
            <span className="font-semibold text-[#5F6673]">
              {t.complaint.quotedAmount}
            </span>
            {editingFieldKey === 'amountDemanded' ? (
              <input
                type="text"
                inputMode="numeric"
                autoFocus
                value={complaintFields.amountDemanded ?? ''}
                onBlur={() => setEditingFieldKey(null)}
                onChange={(e) => {
                  const n = e.target.value.replace(/[^\d]/g, '');
                  setComplaintFields({
                    ...complaintFields,
                    amountDemanded: n ? Number(n) : null,
                  });
                }}
                className="rounded-lg border border-[#4B1F78] px-2 py-1 font-bold text-[#111418]"
              />
            ) : (
              <button
                type="button"
                onClick={() => setEditingFieldKey('amountDemanded')}
                className="flex items-center justify-between gap-1 text-left font-bold text-[#111418]"
              >
                <span>
                  {complaintFields.amountDemanded != null
                    ? `₹${complaintFields.amountDemanded}`
                    : '—'}
                </span>
                <Pencil size={13} className="shrink-0 text-[#5F6673]" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Identified Issue */}
          <div className="grid grid-cols-[120px_1fr] items-start gap-2 py-2.5">
            <span className="font-semibold text-[#5F6673]">
              {t.complaint.identifiedIssue}
            </span>
            {editingFieldKey === 'identifiedIssue' ? (
              <input
                type="text"
                autoFocus
                value={complaintFields.identifiedIssue}
                onBlur={() => setEditingFieldKey(null)}
                onChange={(e) =>
                  setComplaintFields({
                    ...complaintFields,
                    identifiedIssue: e.target.value,
                  })
                }
                className="rounded-lg border border-[#4B1F78] px-2 py-1 font-semibold text-[#111418]"
              />
            ) : (
              <button
                type="button"
                onClick={() => setEditingFieldKey('identifiedIssue')}
                className="flex items-start justify-between gap-1 text-left font-semibold text-[#111418]"
              >
                <span>{complaintFields.identifiedIssue}</span>
                <Pencil size={13} className="mt-1 shrink-0 text-[#5F6673]" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* GPS Location */}
          <div className="grid grid-cols-[120px_1fr] items-center gap-2 py-2.5">
            <span className="font-semibold text-[#5F6673]">
              {t.complaint.gpsLocation}
            </span>
            {editingFieldKey === 'gpsLocation' ? (
              <input
                type="text"
                autoFocus
                value={complaintFields.gpsLocation}
                onBlur={() => setEditingFieldKey(null)}
                onChange={(e) =>
                  setComplaintFields({
                    ...complaintFields,
                    gpsLocation: e.target.value,
                  })
                }
                className="rounded-lg border border-[#4B1F78] px-2 py-1 font-semibold text-[#111418]"
              />
            ) : (
              <button
                type="button"
                onClick={() => setEditingFieldKey('gpsLocation')}
                className="flex items-center justify-between gap-1 text-left font-semibold text-[#111418]"
              >
                <span>{complaintFields.gpsLocation}</span>
                <Pencil size={13} className="shrink-0 text-[#5F6673]" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Timestamp */}
          <div className="grid grid-cols-[120px_1fr] items-center gap-2 py-2.5">
            <span className="font-semibold text-[#5F6673]">
              {t.complaint.timestamp}
            </span>
            {editingFieldKey === 'timestamp' ? (
              <input
                type="text"
                autoFocus
                value={complaintFields.timestamp}
                onBlur={() => setEditingFieldKey(null)}
                onChange={(e) =>
                  setComplaintFields({
                    ...complaintFields,
                    timestamp: e.target.value,
                  })
                }
                className="rounded-lg border border-[#4B1F78] px-2 py-1 font-semibold text-[#111418]"
              />
            ) : (
              <button
                type="button"
                onClick={() => setEditingFieldKey('timestamp')}
                className="flex items-center justify-between gap-1 text-left font-semibold text-[#111418]"
              >
                <span>{complaintFields.timestamp}</span>
                <Pencil size={13} className="shrink-0 text-[#5F6673]" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Voice / Transcription */}
          <div className="py-2.5">
            <span className="block text-[13px] font-semibold text-[#5F6673]">
              {t.complaint.voiceTranscript}
            </span>
            {editingFieldKey === 'transcript' ? (
              <textarea
                autoFocus
                rows={3}
                value={complaintFields.transcript}
                onBlur={() => setEditingFieldKey(null)}
                onChange={(e) =>
                  setComplaintFields({
                    ...complaintFields,
                    transcript: e.target.value,
                  })
                }
                className="mt-1 w-full rounded-lg border border-[#4B1F78] p-2 text-[14px] text-[#111418]"
              />
            ) : (
              <button
                type="button"
                onClick={() => setEditingFieldKey('transcript')}
                className="mt-1 block w-full text-left italic text-[#111418]"
              >
                “{complaintFields.transcript}”
              </button>
            )}
          </div>

          {/* Evidence */}
          <div className="grid grid-cols-[120px_1fr] items-center gap-2 pt-2.5">
            <span className="font-semibold text-[#5F6673]">
              {t.complaint.evidence}
            </span>
            <span className="font-semibold text-[#111418]">
              🎥{' '}
              {formatMessage(t.complaint.evidenceAttached, {
                plate: complaintFields.autoNumber.replace(/\s+/g, '') || 'MH12QX4567',
                ext: videoExt,
              })}
            </span>
          </div>
        </div>
      </section>

      {/* Draft Box */}
      <section
        className="rounded-[16px] border border-[#E6E8EC] bg-slate-100 p-4"
        aria-label="WhatsApp draft message"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[12px] font-extrabold tracking-wide text-[#5F6673]">
            <ClipboardList size={15} aria-hidden="true" />
            <span>{t.complaint.draftHeader}</span>
          </div>

          <div className="flex items-center gap-1.5">
            <div className="flex rounded-lg border border-[#E6E8EC] bg-white p-0.5 text-[12px] font-bold">
              <button
                type="button"
                onClick={() => setDraftLang('en')}
                className={`rounded-md px-2 py-0.5 ${
                  draftLang === 'en' ? 'bg-[#4B1F78] text-white' : 'text-[#5F6673]'
                }`}
              >
                {t.complaint.draftToggleEn}
              </button>
              <button
                type="button"
                onClick={() => setDraftLang('mr')}
                className={`rounded-md px-2 py-0.5 ${
                  draftLang === 'mr' ? 'bg-[#4B1F78] text-white' : 'text-[#5F6673]'
                }`}
              >
                {t.complaint.draftToggleMr}
              </button>
            </div>
            <button
              type="button"
              disabled={draftBusy || !complaintAllowed}
              onClick={() => void regenerateWithGemini()}
              title={complaintAllowed ? 'Rewrite draft via Gemini' : blockReason}
              className="grid h-7 w-7 place-items-center rounded-lg border border-[#E6E8EC] bg-white text-[#4B1F78] disabled:opacity-40"
            >
              <Sparkles size={14} aria-hidden="true" />
            </button>
          </div>
        </div>

        <p className="mt-2 text-[13px] font-bold text-[#111418]">
          {formatMessage(t.complaint.draftTo, {
            phone: PUNE_TARIFF.rtoWhatsappNumber,
          })}
        </p>

        {editingDraft ? (
          <textarea
            rows={7}
            maxLength={700}
            value={activeDraft}
            onChange={(e) => updateActiveDraft(e.target.value)}
            className="mt-2 w-full rounded-xl border border-[#4B1F78] bg-white p-3 text-[14px] leading-relaxed text-[#111418]"
          />
        ) : (
          <pre className="mt-2 whitespace-pre-wrap font-sans text-[14px] leading-relaxed text-[#111418]">
            {activeDraft}
          </pre>
        )}

        {draftError && (
          <p className="mt-2 text-[12px] font-semibold text-[#D98E1A]">
            {draftError}
          </p>
        )}
      </section>

      {withinFairRange ? (
        <div className="rounded-[14px] border-2 border-[#D98E1A] bg-[#FFF4E3] px-3.5 py-2.5 text-[13px] font-semibold text-[#111418]">
          {t.complaint.withinRangeBlocked}
        </div>
      ) : complaintTier === 'weak' ? (
        <div className="rounded-[14px] border border-[#D98E1A]/50 bg-[#FFF4E3] px-3.5 py-2 text-[12px] font-semibold text-[#111418]">
          {t.complaint.weakEvidenceBlocked}
        </div>
      ) : null}

      {/* Info Text */}
      <p className="text-center text-[13px] font-semibold text-[#12A7C4]">
        {t.complaint.whatsappInfo}
      </p>

      {shareStatus && (
        <div
          role="status"
          className="rounded-xl bg-[#EAF7EE] px-3 py-2 text-center text-[13px] font-bold text-[#1E8E3E]"
        >
          {shareStatus}
        </div>
      )}

      {/* Button Row */}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => setEditingDraft((prev) => !prev)}
          className="flex h-[56px] items-center justify-center rounded-[16px] border border-[#E6E8EC] bg-white px-3 text-[15px] font-bold text-[#111418]"
        >
          {editingDraft ? t.complaint.doneEditing : t.complaint.editDraft}
        </button>

        <button
          type="button"
          disabled={whatsappDisabled}
          title={withinFairRange ? t.complaint.withinRangeBlocked : undefined}
          onClick={handleOpenWhatsApp}
          className={`flex h-[56px] items-center justify-center gap-2 rounded-[16px] bg-[#1E8E3E] px-3 text-[15px] font-extrabold text-white shadow-md ${
            whatsappDisabled ? 'cursor-not-allowed opacity-50' : ''
          }`}
        >
          <MessageCircle size={19} aria-hidden="true" />
          <span>{t.complaint.openWhatsapp}</span>
        </button>
      </div>

      {/* Save RTO contact .vcf helper */}
      <div className="text-center">
        <button
          type="button"
          onClick={downloadPuneRtoContactVcf}
          className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#4B1F78] underline underline-offset-2"
        >
          <UserPlus size={14} aria-hidden="true" />
          {t.complaint.saveContact}
        </button>
      </div>

      {/* Small Grey Footer */}
      <footer className="pb-2 text-center text-[12px] text-[#5F6673]">
        {formatMessage(t.complaint.footer, {
          aaple: PUNE_TARIFF.aapleSarkarHelpline,
          emergency: PUNE_TARIFF.emergencyHelpline,
        })}
      </footer>
    </div>
  );
}
