import { useEffect, useId, useMemo, useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  MessageCircle,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import {
  RTO_ISSUE_OPTIONS,
  buildComplaintMessage,
  canSharePhotoWithRto,
  copyComplaintBackup,
  normalizePlate,
  sendToRTO,
  shareWithPhoto,
  validateComplaint,
  type RtoComplaintFormValues,
  type RtoIssueOption,
} from '../lib/rtoWhatsApp';

interface ReportToRtoSheetProps {
  open: boolean;
  onClose: () => void;
  pickup: string;
  drop: string;
  distanceKm: number | null;
  expectedFare: number | null;
  initialFareDemanded: number | null;
  lat: number | null;
  lng: number | null;
}

export function ReportToRtoSheet({
  open,
  onClose,
  pickup,
  drop,
  distanceKm,
  expectedFare,
  initialFareDemanded,
  lat,
  lng,
}: ReportToRtoSheetProps) {
  const baseId = useId();
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [vehicleNo, setVehicleNo] = useState('');
  const [issue, setIssue] = useState<RtoIssueOption>(RTO_ISSUE_OPTIONS[0]);
  const [fareDemanded, setFareDemanded] = useState(
    initialFareDemanded != null ? String(initialFareDemanded) : '',
  );
  const [details, setDetails] = useState('');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);

  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [copiedPreview, setCopiedPreview] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open && initialFareDemanded != null && !fareDemanded) {
      setFareDemanded(String(initialFareDemanded));
    }
  }, [open, initialFareDemanded, fareDemanded]);

  useEffect(() => {
    return () => {
      if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    };
  }, [photoPreviewUrl]);

  const formValues: RtoComplaintFormValues = useMemo(
    () => ({
      name,
      mobile,
      vehicleNo,
      issue,
      fareDemanded,
      details,
      hasPhoto: Boolean(photoFile),
      confirmed,
    }),
    [name, mobile, vehicleNo, issue, fareDemanded, details, photoFile, confirmed],
  );

  const validation = useMemo(
    () => validateComplaint(formValues),
    [formValues],
  );

  const messagePreview = useMemo(
    () =>
      buildComplaintMessage({
        ...formValues,
        pickup,
        drop,
        distanceKm,
        expectedFare,
        lat,
        lng,
      }),
    [formValues, pickup, drop, distanceKm, expectedFare, lat, lng],
  );

  if (!open) return null;

  const showPhotoShare = canSharePhotoWithRto(photoFile, messagePreview);

  const markTouched = (field: string) =>
    setTouched((prev) => ({ ...prev, [field]: true }));

  const handlePhotoChange = (file: File | undefined) => {
    if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    if (!file) {
      setPhotoFile(null);
      setPhotoPreviewUrl(null);
      return;
    }
    setPhotoFile(file);
    setPhotoPreviewUrl(URL.createObjectURL(file));
  };

  const handleWhatsAppSend = () => {
    setTouched({
      name: true,
      mobile: true,
      vehicleNo: true,
      issue: true,
      fareDemanded: true,
      confirmed: true,
    });
    if (!validation.valid) return;
    sendToRTO(messagePreview, 'pune');
    setToastMsg('Complaint copied. Just tap Send in WhatsApp.');
  };

  const handleSharePhoto = async () => {
    if (!validation.valid || !photoFile) return;
    try {
      await shareWithPhoto(messagePreview, photoFile);
      setToastMsg('Complaint copied. Just tap Send in WhatsApp.');
    } catch {
      // User dismissed native share sheet
    }
  };

  const handleCopyPreview = () => {
    copyComplaintBackup(messagePreview);
    setCopiedPreview(true);
    window.setTimeout(() => setCopiedPreview(false), 1800);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55"
      role="dialog"
      aria-modal="true"
      aria-labelledby={`${baseId}-title`}
      onClick={onClose}
    >
      <div
        className="max-h-[90dvh] w-full max-w-[430px] overflow-y-auto rounded-t-[24px] bg-white p-5 text-[#111418] shadow-2xl"
        style={{ paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#E6E8EC] pb-3">
          <div>
            <h2
              id={`${baseId}-title`}
              className="text-[20px] font-extrabold text-[#111418]"
            >
              Report to RTO on WhatsApp
            </h2>
            <p className="text-[13px] text-[#5F6673]">
              Pune RTO Helpline: 8275330101
            </p>
          </div>
          <button
            type="button"
            aria-label="Close report sheet"
            onClick={onClose}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-[#E6E8EC] text-[#111418]"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {/* Auto-filled trip summary */}
        <div className="mt-3 rounded-[14px] border border-[#E6E8EC] bg-[#EAF7EE] px-3.5 py-2.5 text-[13px]">
          <div className="font-bold text-[#111418]">
            {pickup} → {drop}
            {distanceKm != null ? ` (${distanceKm} km)` : ''}
          </div>
          <div className="mt-0.5 text-[#1E8E3E] font-semibold">
            RTO chart fare: ₹{expectedFare ?? '—'}
          </div>
        </div>

        <form
          className="mt-4 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            handleWhatsAppSend();
          }}
        >
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label
                htmlFor={`${baseId}-name`}
                className="block text-[12px] font-bold text-[#5F6673]"
              >
                Name *
              </label>
              <input
                id={`${baseId}-name`}
                type="text"
                autoComplete="name"
                placeholder="Your full name"
                value={name}
                onBlur={() => markTouched('name')}
                onChange={(e) => setName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#E6E8EC] px-3 py-2 text-[14px] font-medium"
              />
              {touched.name && validation.errors.name && (
                <p className="mt-1 text-[11px] font-semibold text-[#E53935]">
                  {validation.errors.name}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor={`${baseId}-mobile`}
                className="block text-[12px] font-bold text-[#5F6673]"
              >
                Mobile *
              </label>
              <input
                id={`${baseId}-mobile`}
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                placeholder="98XXXXXXXX"
                value={mobile}
                onBlur={() => markTouched('mobile')}
                onChange={(e) =>
                  setMobile(e.target.value.replace(/[^\d]/g, '').slice(0, 10))
                }
                className="mt-1 w-full rounded-xl border border-[#E6E8EC] px-3 py-2 text-[14px] font-medium"
              />
              {touched.mobile && validation.errors.mobile && (
                <p className="mt-1 text-[11px] font-semibold text-[#E53935]">
                  {validation.errors.mobile}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label
                htmlFor={`${baseId}-plate`}
                className="block text-[12px] font-bold text-[#5F6673]"
              >
                Vehicle No *
              </label>
              <input
                id={`${baseId}-plate`}
                type="text"
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                placeholder="MH 12 AB 1234"
                value={vehicleNo}
                onBlur={() => {
                  markTouched('vehicleNo');
                  setVehicleNo(normalizePlate(vehicleNo));
                }}
                onChange={(e) => setVehicleNo(e.target.value.toUpperCase())}
                className="mt-1 w-full rounded-xl border border-[#E6E8EC] px-3 py-2 text-[14px] font-bold"
              />
              {touched.vehicleNo && validation.errors.vehicleNo && (
                <p className="mt-1 text-[11px] font-semibold text-[#E53935]">
                  {validation.errors.vehicleNo}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor={`${baseId}-demanded`}
                className="block text-[12px] font-bold text-[#5F6673]"
              >
                Fare demanded (₹)
              </label>
              <input
                id={`${baseId}-demanded`}
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                placeholder="e.g. 120"
                value={fareDemanded}
                onBlur={() => markTouched('fareDemanded')}
                onChange={(e) =>
                  setFareDemanded(e.target.value.replace(/[^\d]/g, ''))
                }
                className="mt-1 w-full rounded-xl border border-[#E6E8EC] px-3 py-2 text-[14px] font-bold"
              />
              {touched.fareDemanded && validation.errors.fareDemanded && (
                <p className="mt-1 text-[11px] font-semibold text-[#E53935]">
                  {validation.errors.fareDemanded}
                </p>
              )}
            </div>
          </div>

          <div>
            <label
              htmlFor={`${baseId}-issue`}
              className="block text-[12px] font-bold text-[#5F6673]"
            >
              Issue type *
            </label>
            <select
              id={`${baseId}-issue`}
              value={issue}
              onChange={(e) => setIssue(e.target.value as RtoIssueOption)}
              className="mt-1 w-full rounded-xl border border-[#E6E8EC] bg-white px-3 py-2 text-[14px] font-semibold"
            >
              {RTO_ISSUE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor={`${baseId}-details`}
              className="block text-[12px] font-bold text-[#5F6673]"
            >
              Details (optional)
            </label>
            <textarea
              id={`${baseId}-details`}
              rows={2}
              placeholder="Briefly note what happened…"
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[#E6E8EC] px-3 py-2 text-[14px]"
            />
          </div>

          {/* Optional Plate Photo */}
          <div>
            <span className="block text-[12px] font-bold text-[#5F6673]">
              Photo of auto with number plate (optional)
            </span>
            <div className="mt-1 flex items-center gap-2.5">
              <label
                htmlFor={`${baseId}-photo`}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#E6E8EC] bg-slate-50 px-3 py-2 text-[13px] font-bold text-[#4B1F78]"
              >
                <Camera size={16} aria-hidden="true" />
                <span>{photoFile ? 'Replace photo' : 'Attach / take photo'}</span>
              </label>
              <input
                id={`${baseId}-photo`}
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                onChange={(e) => {
                  handlePhotoChange(e.target.files?.[0]);
                  e.currentTarget.value = '';
                }}
              />
              {photoPreviewUrl && (
                <div className="flex items-center gap-2">
                  <img
                    src={photoPreviewUrl}
                    alt="Auto number plate preview"
                    className="h-10 w-10 rounded-lg border border-[#E6E8EC] object-cover"
                  />
                  <button
                    type="button"
                    aria-label="Remove photo"
                    onClick={() => handlePhotoChange(undefined)}
                    className="grid h-8 w-8 place-items-center rounded-lg border border-[#E6E8EC] text-[#5F6673]"
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Required Fairness Confirmation Checkbox */}
          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#E6E8EC] bg-[#FFF4E3] p-3 text-[13px] font-semibold text-[#111418]">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => {
                markTouched('confirmed');
                setConfirmed(e.target.checked);
              }}
              className="mt-0.5 h-4 w-4 shrink-0 accent-[#4B1F78]"
            />
            <span>
              I confirm this complaint is genuine. False complaints can harm drivers.
            </span>
          </label>
          {touched.confirmed && validation.errors.confirmed && (
            <p className="text-[11px] font-semibold text-[#E53935]">
              {validation.errors.confirmed}
            </p>
          )}

          {/* Exact Message Preview */}
          <div className="rounded-[16px] border border-[#E6E8EC] bg-slate-50 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wide text-[#5F6673]">
                WhatsApp Message Preview
              </span>
              <button
                type="button"
                onClick={handleCopyPreview}
                className="inline-flex items-center gap-1 rounded-lg border border-[#E6E8EC] bg-white px-2.5 py-1 text-[12px] font-bold text-[#4B1F78]"
              >
                {copiedPreview ? (
                  <>
                    <Check size={13} aria-hidden="true" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy size={13} aria-hidden="true" />
                    Copy message
                  </>
                )}
              </button>
            </div>
            <pre className="mt-2 max-h-40 overflow-y-auto whitespace-pre-wrap font-sans text-[12px] leading-relaxed text-[#111418]">
              {messagePreview}
            </pre>
          </div>

          {toastMsg && (
            <div
              role="status"
              className="rounded-xl bg-[#EAF7EE] px-3 py-2 text-center text-[13px] font-bold text-[#1E8E3E]"
            >
              {toastMsg}
            </div>
          )}

          {/* Action Buttons */}
          <div className="space-y-2 pt-1">
            <button
              type="submit"
              disabled={!validation.valid}
              className="flex h-[54px] w-full items-center justify-center gap-2 rounded-[16px] bg-[#1E8E3E] px-4 text-[15px] font-extrabold text-white shadow-md disabled:cursor-not-allowed disabled:opacity-45"
            >
              <MessageCircle size={19} aria-hidden="true" />
              <span>Report to RTO on WhatsApp</span>
            </button>

            {showPhotoShare && (
              <button
                type="button"
                disabled={!validation.valid}
                onClick={() => void handleSharePhoto()}
                className="mm-btn-primary flex w-full items-center justify-center gap-2 px-4 text-[14px] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Share2 size={17} aria-hidden="true" />
                <span>Send with photo</span>
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
