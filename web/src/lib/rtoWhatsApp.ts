export type RtoCityKey = 'pune';

export const RTO_HELPLINES: Record<
  RtoCityKey,
  { city: string; displayPhone: string; waPhone: string }
> = {
  pune: {
    city: 'Pune',
    displayPhone: '8275330101',
    waPhone: '918275330101',
  },
};

export const RTO_ISSUE_OPTIONS = [
  'Overcharging / fare above meter',
  'Refused to use meter',
  'Ride refusal',
  'Took a longer route',
  'Misbehaviour',
  'Other',
] as const;

export type RtoIssueOption = (typeof RTO_ISSUE_OPTIONS)[number];

export interface RtoComplaintFormValues {
  name: string;
  mobile: string;
  vehicleNo: string;
  issue: RtoIssueOption;
  fareDemanded: string;
  details: string;
  hasPhoto: boolean;
  confirmed: boolean;
}

export interface RtoComplaintMessageInput extends RtoComplaintFormValues {
  pickup: string;
  drop: string;
  distanceKm: number | null;
  expectedFare: number | null;
  lat: number | null;
  lng: number | null;
  date?: Date;
}

export interface ValidationResult {
  valid: boolean;
  errors: Partial<Record<keyof RtoComplaintFormValues, string>>;
}

const PLATE_VALID_REGEX = /^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}$/;
const MOBILE_VALID_REGEX = /^[6-9]\d{9}$/;

/**
 * Strips spaces/punctuation, uppercases, and formats plates like "mh12ab1234" -> "MH 12 AB 1234".
 */
export function normalizePlate(raw: string): string {
  const compact = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!compact) return '';
  const match = compact.match(/^([A-Z]{2})(\d{1,2})([A-Z]{0,3})(\d{4})$/);
  if (!match) {
    return raw.toUpperCase().replace(/\s+/g, ' ').trim();
  }
  return [match[1], match[2], match[3], match[4]].filter(Boolean).join(' ');
}

export function validateComplaint(values: RtoComplaintFormValues): ValidationResult {
  const errors: Partial<Record<keyof RtoComplaintFormValues, string>> = {};

  if (!values.name.trim()) {
    errors.name = 'Enter your name.';
  }

  const cleanMobile = values.mobile.replace(/[\s-]/g, '');
  if (!MOBILE_VALID_REGEX.test(cleanMobile)) {
    errors.mobile = 'Enter a valid 10-digit Indian mobile starting with 6–9.';
  }

  const compactPlate = values.vehicleNo.toUpperCase().replace(/\s+/g, '');
  if (!PLATE_VALID_REGEX.test(compactPlate)) {
    errors.vehicleNo = 'Enter a valid vehicle number (e.g. MH 12 AB 1234).';
  }

  if (!values.issue) {
    errors.issue = 'Select an issue type.';
  }

  if (values.fareDemanded.trim()) {
    const num = Number(values.fareDemanded.trim());
    if (!Number.isFinite(num) || num <= 0) {
      errors.fareDemanded = 'Enter a valid fare amount in ₹.';
    }
  }

  if (!values.confirmed) {
    errors.confirmed = 'Please confirm that this complaint is genuine.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function formatIndianDateTime(date: Date): string {
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

export function buildComplaintMessage(input: RtoComplaintMessageInput): string {
  const lines: string[] = ['*Auto-rickshaw complaint (via MeterMitra)*', ''];

  const name = input.name.trim();
  if (name) lines.push(`*Name:* ${name}`);

  const mobile = input.mobile.replace(/[\s-]/g, '');
  if (mobile) lines.push(`*Mobile:* ${mobile}`);

  const plate = normalizePlate(input.vehicleNo);
  if (plate) lines.push(`*Vehicle No:* ${plate}`);

  const dateText = formatIndianDateTime(input.date ?? new Date());
  if (dateText) lines.push(`*Date & Time:* ${dateText}`);

  const pickup = input.pickup.trim();
  const drop = input.drop.trim();
  if (pickup && drop) {
    const kmPart =
      input.distanceKm != null && Number.isFinite(input.distanceKm)
        ? ` (${input.distanceKm} km)`
        : '';
    lines.push(`*Route:* ${pickup} → ${drop}${kmPart}`);
  }

  if (input.issue) {
    lines.push(`*Issue:* ${input.issue}`);
  }

  if (input.expectedFare != null && Number.isFinite(input.expectedFare)) {
    lines.push(`*Fare as per RTO chart:* ₹${Math.round(input.expectedFare)}`);
  }

  const demandedNum = Number(input.fareDemanded.trim());
  if (input.fareDemanded.trim() && Number.isFinite(demandedNum) && demandedNum > 0) {
    lines.push(`*Fare demanded:* ₹${Math.round(demandedNum)}`);
  }

  if (
    input.lat != null &&
    input.lng != null &&
    Number.isFinite(input.lat) &&
    Number.isFinite(input.lng)
  ) {
    lines.push(
      `*Location:* https://maps.google.com/?q=${input.lat.toFixed(5)},${input.lng.toFixed(5)}`,
    );
  }

  const details = input.details.trim();
  if (details) {
    lines.push('', `*Details:* ${details}`);
  }

  lines.push(
    '',
    input.hasPhoto
      ? 'Photo of the vehicle with number plate attached.'
      : 'I can share a photo if needed.',
  );

  return lines.join('\n');
}

export function getRtoPhone(city: RtoCityKey = 'pune'): string {
  const demoMode = import.meta.env?.VITE_DEMO_MODE === 'true';
  const demoPhone = (import.meta.env?.VITE_DEMO_WHATSAPP as string | undefined)?.trim();
  if (demoMode && demoPhone) {
    return demoPhone.replace(/[^\d]/g, '');
  }
  return RTO_HELPLINES[city].waPhone;
}

export function whatsappLink(message: string, city: RtoCityKey = 'pune'): string {
  return `https://wa.me/${getRtoPhone(city)}?text=${encodeURIComponent(message)}`;
}

/**
 * Copies text synchronously/fire-and-forget without awaiting so window.open isn't blocked.
 */
export function copyComplaintBackup(text: string): boolean {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    void navigator.clipboard.writeText(text).catch(() => {
      // Fallback ignored if async clipboard fails
    });
    return true;
  }

  if (typeof document !== 'undefined') {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    document.body.removeChild(textarea);
    return ok;
  }
  return false;
}

export function sendToRTO(message: string, city: RtoCityKey = 'pune'): void {
  copyComplaintBackup(message);
  const url = whatsappLink(message, city);
  const popup = window.open(url, '_blank', 'noopener,noreferrer');
  if (!popup) {
    window.location.href = url;
  }
}

export function canSharePhotoWithRto(
  photoFile: File | null,
  message: string,
): boolean {
  if (!photoFile || typeof navigator === 'undefined') return false;
  if (typeof navigator.canShare !== 'function') return false;
  try {
    return navigator.canShare({ text: message, files: [photoFile] });
  } catch {
    return false;
  }
}

export async function shareWithPhoto(
  message: string,
  photoFile: File,
): Promise<void> {
  copyComplaintBackup(message);
  await navigator.share({
    text: message,
    files: [photoFile],
  });
}
