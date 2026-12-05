import type {
  EvidenceTierLevel,
  FareResult,
  VerdictResult,
} from '@shared/fareEngine';

export interface ExtractedPayload {
  vehicle_number: string | null;
  amount_demanded: number | null;
  transcript_summary: string;
  issue_type:
    | 'overcharged'
    | 'refused_meter'
    | 'refused_to_go'
    | 'rude'
    | 'other';
  language: 'mr' | 'hi' | 'en';
  issues: string[];
  needs_retake: boolean;
}

export interface ExtractApiResponse {
  extracted: ExtractedPayload;
  verdict: VerdictResult;
  evidenceTier: EvidenceTierLevel;
  canComplain: boolean;
}

export async function extractEvidenceMultipart(input: {
  video?: Blob | null;
  voice?: Blob | null;
  photo?: Blob | null;
  context: {
    from: string;
    to: string;
    km: number;
    rtoFare: number;
    rangeHigh: number;
    tripTime: string;
    bags: number;
    language: 'en' | 'mr' | 'hi';
  };
}): Promise<ExtractApiResponse> {
  const form = new FormData();
  if (input.video) {
    const ext = input.video.type.includes('mp4') ? 'mp4' : 'webm';
    form.append('video', input.video, `evidence.${ext}`);
  }
  if (input.voice) {
    form.append('voice', input.voice, 'voice_note.webm');
  }
  if (input.photo) {
    form.append('photo', input.photo, 'plate_photo.jpg');
  }
  form.append('context', JSON.stringify(input.context));

  const res = await fetch('/api/evidence/extract', {
    method: 'POST',
    body: form,
  });
  const json = (await res.json()) as ExtractApiResponse & { error?: string };
  if (!res.ok) {
    throw new Error(json.error || `Gemini analysis failed (${res.status}).`);
  }
  return json;
}

export async function requestComplaintDraft(payload: {
  extracted: {
    vehicle_number: string | null;
    amount_demanded: number | null;
    transcript_summary: string;
    issue_type: string;
    needs_retake?: boolean;
  };
  from: string;
  to: string;
  km: number;
  rtoFare: number;
  rangeHigh: number;
  gpsLabel: string;
  timestamp: string;
  language: 'en' | 'mr' | 'hi';
  tripTime: string;
  bags: number;
}): Promise<{ draft: string; source: 'gemini' | 'template' }> {
  const res = await fetch('/api/complaint/draft', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const json = (await res.json()) as {
    draft?: string;
    source?: 'gemini' | 'template';
    error?: string;
  };
  if (!res.ok || !json.draft) {
    throw new Error(json.error || `Draft failed (${res.status}).`);
  }
  return { draft: json.draft, source: json.source ?? 'template' };
}

export async function requestFareExplanation(
  breakdown: FareResult,
  language: 'en' | 'mr' | 'hi',
): Promise<{ explanation: string; source: 'gemini' | 'template' }> {
  const res = await fetch('/api/fare/explain', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ breakdown, language }),
  });
  const json = (await res.json()) as {
    explanation?: string;
    source?: 'gemini' | 'template';
    error?: string;
  };
  if (!res.ok || !json.explanation) {
    throw new Error(json.error || 'Could not explain fare.');
  }
  return {
    explanation: json.explanation,
    source: json.source ?? 'template',
  };
}
