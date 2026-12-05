import { GoogleGenAI, Type, type Part, type Schema } from '@google/genai';
import { z } from 'zod';
import {
  calcFare,
  canComplain,
  evidenceTier,
  timeStringToDate,
  verdict,
  type EvidenceTierLevel,
  type FareResult,
  type VerdictResult,
} from '../../../shared/fareEngine.js';

export const GEMINI_MODEL = 'gemini-3.8-flash';
const INLINE_MEDIA_LIMIT_BYTES = 15 * 1024 * 1024;
const MH_PLATE_REGEX = /^MH\s?\d{2}\s?[A-Z]{1,3}\s?\d{4}$/;

const EXTRACTION_SYSTEM_INSTRUCTION = `You read evidence from a Pune auto-rickshaw passenger (video with audio, voice note, photos).
Extract facts only. Never calculate a fare. Never call the driver a cheat.
Use null when unsure and list every doubt in issues.
Set needs_retake true if the number plate is unreadable or sources conflict.`;

const EXTRACTION_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    vehicle_number: {
      type: Type.STRING,
      nullable: true,
      description: 'Maharashtra plate format like MH 12 QX 4567, or null if unreadable.',
    },
    amount_demanded: {
      type: Type.NUMBER,
      nullable: true,
      description: 'Amount demanded by the driver in INR, or null if unsure.',
    },
    transcript_summary: {
      type: Type.STRING,
      description: 'Short factual summary of what the passenger or driver said.',
    },
    issue_type: {
      type: Type.STRING,
      enum: ['overcharged', 'refused_meter', 'refused_to_go', 'rude', 'other'],
    },
    language: {
      type: Type.STRING,
      enum: ['mr', 'hi', 'en'],
    },
    issues: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    needs_retake: {
      type: Type.BOOLEAN,
    },
  },
  required: [
    'vehicle_number',
    'amount_demanded',
    'transcript_summary',
    'issue_type',
    'language',
    'issues',
    'needs_retake',
  ],
};

export const ExtractedZodSchema = z.object({
  vehicle_number: z.string().nullable(),
  amount_demanded: z.number().finite().positive().nullable(),
  transcript_summary: z.string(),
  issue_type: z.enum([
    'overcharged',
    'refused_meter',
    'refused_to_go',
    'rude',
    'other',
  ]),
  language: z.enum(['mr', 'hi', 'en']),
  issues: z.array(z.string()),
  needs_retake: z.boolean(),
});

export type ExtractedEvidence = z.infer<typeof ExtractedZodSchema>;

export interface UploadedMediaFile {
  buffer: Buffer;
  mimetype: string;
  originalname?: string;
}

export interface ExtractContext {
  from: string;
  to: string;
  km: number;
  rtoFare?: number;
  rangeHigh?: number;
  tripTime?: string;
  bags?: number;
  language?: 'en' | 'mr' | 'hi';
}

export function normalizeMhPlate(raw: string | null): string | null {
  if (!raw) return null;
  const compact = raw.toUpperCase().replace(/[^A-Z0-9\s]/g, '').replace(/\s+/g, ' ').trim();
  if (!MH_PLATE_REGEX.test(compact)) return null;
  const noSpace = compact.replace(/\s+/g, '');
  const match = noSpace.match(/^(MH)(\d{2})([A-Z]{1,3})(\d{4})$/);
  if (!match) return null;
  return `${match[1]} ${match[2]} ${match[3]} ${match[4]}`;
}

async function waitForFileActive(
  ai: GoogleGenAI,
  fileName: string,
): Promise<void> {
  for (let i = 0; i < 20; i += 1) {
    const file = await ai.files.get({ name: fileName });
    if (file.state === 'ACTIVE') return;
    if (file.state === 'FAILED') {
      throw new Error('Gemini file processing failed.');
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error('Timed out waiting for Gemini media processing.');
}

export async function extractEvidenceWithGemini(
  files: {
    video?: UploadedMediaFile;
    voice?: UploadedMediaFile;
    photo?: UploadedMediaFile;
  },
  context: ExtractContext,
  geminiApiKey: string | undefined,
): Promise<{
  extracted: ExtractedEvidence;
  verdict: VerdictResult;
  evidenceTier: EvidenceTierLevel;
  canComplain: boolean;
}> {
  const key = geminiApiKey?.trim();
  if (!key) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }

  const mediaList = [files.video, files.voice, files.photo].filter(
    (f): f is UploadedMediaFile => Boolean(f && f.buffer.length > 0),
  );
  if (mediaList.length === 0) {
    throw new Error('Please attach a video, voice note, or photo.');
  }

  const totalBytes = mediaList.reduce((acc, f) => acc + f.buffer.length, 0);
  const ai = new GoogleGenAI({ apiKey: key });
  const uploadedGeminiFileNames: string[] = [];

  try {
    const parts: Part[] = [];

    if (totalBytes <= INLINE_MEDIA_LIMIT_BYTES) {
      for (const item of mediaList) {
        parts.push({
          inlineData: {
            mimeType: item.mimetype || 'application/octet-stream',
            data: item.buffer.toString('base64'),
          },
        });
      }
    } else {
      for (const item of mediaList) {
        const blob = new Blob([new Uint8Array(item.buffer)], {
          type: item.mimetype || 'application/octet-stream',
        });
        const uploaded = await ai.files.upload({
          file: blob,
          config: { mimeType: item.mimetype || 'application/octet-stream' },
        });
        if (uploaded.name) {
          uploadedGeminiFileNames.push(uploaded.name);
          await waitForFileActive(ai, uploaded.name);
        }
        if (uploaded.uri && uploaded.mimeType) {
          parts.push({
            fileData: {
              fileUri: uploaded.uri,
              mimeType: uploaded.mimeType,
            },
          });
        }
      }
    }

    parts.push({
      text: `Context (do not recalculate): Route ${context.from} to ${context.to}, language hint ${context.language ?? 'en'}. Extract observed facts only.`,
    });

    let validated: ExtractedEvidence | null = null;
    let lastErr: unknown = null;

    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const response = await ai.models.generateContent({
          model: GEMINI_MODEL,
          contents: parts,
          config: {
            systemInstruction: EXTRACTION_SYSTEM_INSTRUCTION,
            responseMimeType: 'application/json',
            responseSchema: EXTRACTION_SCHEMA,
            temperature: 0.1,
          },
        });
        const rawJson = JSON.parse(response.text || '{}');
        validated = ExtractedZodSchema.parse(rawJson);
        break;
      } catch (err) {
        lastErr = err;
      }
    }

    if (!validated) {
      throw new Error(
        lastErr instanceof Error
          ? `Could not validate Gemini extraction: ${lastErr.message}`
          : 'Gemini returned invalid JSON.',
      );
    }

    const normalizedIssues = [...validated.issues];
    const normalizedPlate = normalizeMhPlate(validated.vehicle_number);
    if (validated.vehicle_number && !normalizedPlate) {
      normalizedIssues.push('Plate format did not match MH XX XX XXXX');
    }

    const extracted: ExtractedEvidence = {
      ...validated,
      vehicle_number: normalizedPlate,
      issues: normalizedIssues,
    };

    const tripDate = context.tripTime
      ? timeStringToDate(context.tripTime)
      : new Date();
    const fareResult = calcFare(
      Number.isFinite(context.km) ? context.km : 4.8,
      tripDate,
      context.bags ?? 0,
    );
    const missing: string[] = [];
    if (extracted.needs_retake) missing.push('clear_plate');

    const v = verdict(fareResult, extracted.amount_demanded, missing);
    const tier = evidenceTier({
      vehicle_number: extracted.vehicle_number,
      amount_demanded: extracted.amount_demanded,
      rtoFare: fareResult.total,
      needs_retake: extracted.needs_retake,
    });

    return {
      extracted,
      verdict: v,
      evidenceTier: tier,
      canComplain: canComplain(v, tier),
    };
  } finally {
    // Delete uploaded files from Gemini Files API and clear buffers from memory
    for (const name of uploadedGeminiFileNames) {
      try {
        await ai.files.delete({ name });
      } catch {
        // Ignore cleanup failures
      }
    }
    for (const item of mediaList) {
      item.buffer.fill(0);
    }
  }
}

export interface DraftComplaintInput {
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
  tripTime?: string;
  bags?: number;
}

export function buildFallbackComplaintDraft(input: DraftComplaintInput): {
  draft: string;
  marathiDraft?: string;
} {
  const plate = input.extracted.vehicle_number || 'Not noted';
  const asked = input.extracted.amount_demanded ?? input.rtoFare;
  const issueDesc =
    input.extracted.issue_type === 'refused_meter'
      ? 'Refusal to use Meter'
      : input.extracted.issue_type === 'refused_to_go'
        ? 'Refusal to ply'
        : 'Overcharging & Refusal to Use Meter';

  const enDraft = [
    'RTO Auto Complaint',
    `1. Vehicle No: ${plate}`,
    `2. Issue: ${issueDesc} (asked ₹${asked} for ${input.from} to ${input.to}, RTO estimate ₹${input.rtoFare})`,
    `3. GPS Location: ${input.gpsLabel}`,
    `4. Date & Time: ${input.timestamp}`,
    '5. Evidence: Video captured via MeterMitra (transcribed)',
  ]
    .join('\n')
    .slice(0, 700);

  if (input.language === 'mr') {
    const mrDraft = [
      'RTO रिक्षा तक्रार',
      `1. रिक्षा क्रमांक: ${plate}`,
      `2. समस्या: ${issueDesc} (${input.from} ते ${input.to} साठी ₹${asked} मागितले, RTO अंदाज ₹${input.rtoFare})`,
      `3. GPS ठिकाण: ${input.gpsLabel}`,
      `4. तारीख व वेळ: ${input.timestamp}`,
      '5. पुरावा: MeterMitra द्वारे व्हिडिओ पुरावा',
    ]
      .join('\n')
      .slice(0, 700);
    return { draft: mrDraft, marathiDraft: mrDraft };
  }

  return { draft: enDraft };
}

export async function generateComplaintDraft(
  input: DraftComplaintInput,
  geminiApiKey: string | undefined,
): Promise<{ draft: string; source: 'gemini' | 'template' }> {
  // Re-verify gate strictly in code via shared/fareEngine
  const fareResult = calcFare(
    input.km,
    input.tripTime ? timeStringToDate(input.tripTime) : new Date(),
    input.bags ?? 0,
  );
  const v = verdict(
    fareResult,
    input.extracted.amount_demanded,
    input.extracted.needs_retake ? ['plate'] : [],
  );
  const tier = evidenceTier({
    vehicle_number: input.extracted.vehicle_number,
    amount_demanded: input.extracted.amount_demanded,
    rtoFare: fareResult.total,
    needs_retake: Boolean(input.extracted.needs_retake),
  });

  if (!canComplain(v, tier)) {
    if (v.status !== 'above') {
      throw new Error('400:Amount is within the 15% fair range — no complaint needed');
    }
    throw new Error('400:Evidence too weak');
  }

  const fallback = buildFallbackComplaintDraft(input);
  const key = geminiApiKey?.trim();
  if (!key) {
    return { draft: fallback.draft, source: 'template' };
  }

  try {
    const ai = new GoogleGenAI({ apiKey: key });
    const targetLang = input.language === 'mr' ? 'Marathi' : 'English';
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: [
        {
          text: `Write the complaint in ${targetLang} using ONLY these fields and this exact 5-point numbered format (max 700 chars, no insults, no invented facts):
RTO Auto Complaint
1. Vehicle No: <plate>
2. Issue: <issue> (asked ₹<amount> for <from> to <to>, RTO estimate ₹<rtoFare>)
3. GPS Location: <gpsLabel>
4. Date & Time: <timestamp>
5. Evidence: Video captured via MeterMitra (transcribed)

Confirmed data:
${JSON.stringify(input)}`,
        },
      ],
      config: {
        systemInstruction:
          'Format the complaint strictly from the given fields. Never call the driver a cheat. Never alter numbers. Max 700 characters.',
        temperature: 0.15,
      },
    });
    const text = response.text?.trim();
    if (text && text.length <= 700) {
      return { draft: text, source: 'gemini' };
    }
    if (text) {
      return { draft: text.slice(0, 700), source: 'gemini' };
    }
  } catch {
    // Complaint must never block on AI
  }

  return { draft: fallback.draft, source: 'template' };
}

export async function explainFareWithGemini(
  breakdown: FareResult,
  language: 'en' | 'mr' | 'hi',
  geminiApiKey: string | undefined,
): Promise<{ explanation: string; source: 'gemini' | 'template' }> {
  const fallbackMap = {
    en: `Your base Pune RTO fare is ₹${breakdown.minFare} for the first 1.5 km plus ₹${breakdown.distanceCharge} for extra distance${
      breakdown.nightCharge > 0
        ? ` and ₹${breakdown.nightCharge} night surcharge (25% between 00:00–05:00)`
        : ''
    }${breakdown.luggage > 0 ? ` and ₹${breakdown.luggage} luggage fee` : ''}, totalling ₹${breakdown.total}. With a 15% route/traffic margin, ₹${breakdown.rangeLow}–₹${breakdown.rangeHigh} is a fair range.`,
    mr: `पुणे आरटीओ दरानुसार पहिल्या 1.5 किमीसाठी ₹${breakdown.minFare} व पुढील अंतरासाठी ₹${breakdown.distanceCharge}${
      breakdown.nightCharge > 0 ? `, तसेच रात्रीचा दर ₹${breakdown.nightCharge}` : ''
    } असे एकूण ₹${breakdown.total} भाडे होते. 15% ट्रॅफिक मार्जिनसह ₹${breakdown.rangeLow}–₹${breakdown.rangeHigh} ही योग्य रेंज आहे.`,
    hi: `पुणे RTO दर के अनुसार पहले 1.5 किमी का किराया ₹${breakdown.minFare} और अतिरिक्त दूरी का ₹${breakdown.distanceCharge}${
      breakdown.nightCharge > 0 ? ` व रात्रि शुल्क ₹${breakdown.nightCharge}` : ''
    } मिलाकर कुल ₹${breakdown.total} बनता है। 15% ट्रैफ़िक मार्जिन के साथ ₹${breakdown.rangeLow}–₹${breakdown.rangeHigh} उचित रेंज है।`,
  };

  const key = geminiApiKey?.trim();
  if (!key) {
    return { explanation: fallbackMap[language], source: 'template' };
  }

  try {
    const ai = new GoogleGenAI({ apiKey: key });
    const langName =
      language === 'mr' ? 'Marathi' : language === 'hi' ? 'Hindi' : 'English';
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: [
        {
          text: `Explain this Pune auto-rickshaw fare breakdown in 2-3 short, friendly sentences in ${langName}. Use the exact numbers given:\n${JSON.stringify(
            breakdown,
          )}`,
        },
      ],
      config: {
        systemInstruction:
          'Do not recalculate or change any number. Explain the given numbers only in 2-3 short sentences.',
        temperature: 0.2,
      },
    });
    const txt = response.text?.trim();
    if (txt) return { explanation: txt, source: 'gemini' };
  } catch {
    // Fallback below
  }

  return { explanation: fallbackMap[language], source: 'template' };
}
