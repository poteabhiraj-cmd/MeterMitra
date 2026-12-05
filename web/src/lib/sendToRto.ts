import { copyComplaintBackup, getRtoPhone } from './rtoWhatsApp';

export function isDemoMode(): boolean {
  return import.meta.env.VITE_DEMO_MODE === 'true';
}

export function getTargetWhatsappNumber(): string {
  const demoPhone = (import.meta.env.VITE_DEMO_WHATSAPP as string | undefined)?.trim();
  if (isDemoMode() && demoPhone) {
    return demoPhone.replace(/[^\d]/g, '');
  }
  return getRtoPhone('pune');
}

export function buildEvidenceFiles(params: {
  plate: string;
  videoBlob: Blob | null;
  photoBlob?: Blob | null;
}): File[] {
  const cleanPlate = params.plate.replace(/\s+/g, '') || 'AUTO';
  const files: File[] = [];

  if (params.videoBlob) {
    const ext = params.videoBlob.type.includes('mp4') ? 'mp4' : 'webm';
    files.push(
      new File([params.videoBlob], `video_evidence_${cleanPlate}.${ext}`, {
        type: params.videoBlob.type || 'video/webm',
      }),
    );
  }
  if (params.photoBlob) {
    files.push(
      new File([params.photoBlob], `plate_${cleanPlate}.jpg`, {
        type: params.photoBlob.type || 'image/jpeg',
      }),
    );
  }
  return files;
}

export function canUseNativeMediaShare(params: {
  draft: string;
  plate: string;
  videoBlob: Blob | null;
  photoBlob?: Blob | null;
}): boolean {
  const files = buildEvidenceFiles(params);
  if (
    files.length === 0 ||
    typeof navigator === 'undefined' ||
    typeof navigator.canShare !== 'function'
  ) {
    return false;
  }
  try {
    return navigator.canShare({ files, text: params.draft });
  } catch {
    return false;
  }
}

export function sendToRto(params: {
  draft: string;
  plate: string;
  videoBlob: Blob | null;
  photoBlob?: Blob | null;
}): { method: 'share_sheet' | 'wa_me'; message: string } {
  const files = buildEvidenceFiles(params);

  // Copy draft synchronously/fire-and-forget before opening WhatsApp so popup isn't blocked
  copyComplaintBackup(params.draft);

  if (canUseNativeMediaShare(params)) {
    void navigator.share({ files, text: params.draft }).catch(() => {
      // User dismissed share sheet
    });
    return {
      method: 'share_sheet',
      message: "In WhatsApp, pick 'Pune RTO' and tap Send.",
    };
  }

  if (files[0]) {
    const url = URL.createObjectURL(files[0]);
    const a = document.createElement('a');
    a.href = url;
    a.download = files[0].name;
    a.click();
    URL.revokeObjectURL(url);
  }

  const target = getTargetWhatsappNumber();
  const waUrl = `https://wa.me/${target}?text=${encodeURIComponent(params.draft)}`;
  const popup = window.open(waUrl, '_blank', 'noopener,noreferrer');
  if (!popup) {
    window.location.href = waUrl;
  }

  return {
    method: 'wa_me',
    message: files[0]
      ? 'Complaint copied. Just tap Send in WhatsApp and attach the saved video with 📎.'
      : 'Complaint copied. Just tap Send in WhatsApp.',
  };
}

export function downloadPuneRtoContactVcf(): void {
  const vcf = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    'FN:Pune RTO WhatsApp Helpline',
    'ORG:Regional Transport Office Pune',
    'TEL;TYPE=CELL:+918275330101',
    'END:VCARD',
  ].join('\r\n');
  const blob = new Blob([vcf], { type: 'text/vcard;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'Pune-RTO-Helpline.vcf';
  a.click();
  URL.revokeObjectURL(url);
}
