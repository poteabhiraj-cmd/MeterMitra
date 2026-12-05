import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import multer from 'multer';
import { z } from 'zod';
import { clearGeocodeCache, reverseGeocode } from './services/geocode.js';
import { autocompletePunePlaces, resolvePunePlace } from './services/places.js';
import {
  GEMINI_MODEL,
  explainFareWithGemini,
  extractEvidenceWithGemini,
  generateComplaintDraft,
  type ExtractContext,
  type UploadedMediaFile,
} from './services/gemini.js';
import { computeRoute } from './services/routes.js';
import { clearStandsCache, findNearbyStands } from './services/stands.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

const RouteBodySchema = z.object({
  origin: z.object({ lat: z.number().finite(), lng: z.number().finite() }),
  destination: z.object({ lat: z.number().finite(), lng: z.number().finite() }),
  mode: z.enum(['DRIVE', 'WALK']).default('DRIVE'),
});

const ExplainBodySchema = z.object({
  breakdown: z.object({
    minFare: z.number(),
    distanceCharge: z.number(),
    nightCharge: z.number(),
    luggage: z.number(),
    total: z.number(),
    rangeLow: z.number(),
    rangeHigh: z.number(),
    isNight: z.boolean(),
  }),
  language: z.enum(['en', 'mr', 'hi']).default('en'),
});

const DraftBodySchema = z.object({
  extracted: z.object({
    vehicle_number: z.string().nullable(),
    amount_demanded: z.number().nullable(),
    transcript_summary: z.string(),
    issue_type: z.string(),
    needs_retake: z.boolean().optional(),
  }),
  from: z.string(),
  to: z.string(),
  km: z.number().finite().nonnegative(),
  rtoFare: z.number().finite().nonnegative(),
  rangeHigh: z.number().finite().nonnegative(),
  gpsLabel: z.string(),
  timestamp: z.string(),
  language: z.enum(['en', 'mr', 'hi']).default('en'),
  tripTime: z.string().optional(),
  bags: z.number().optional(),
});

const DevKeysBodySchema = z.object({
  geminiApiKey: z.string().optional(),
  mapsServerKey: z.string().optional(),
  mapsBrowserKey: z.string().optional(),
});

function isLocalDevRequest(req: Request): boolean {
  if (process.env.NODE_ENV === 'production') return false;
  const host = (req.hostname || '').toLowerCase();
  return host === 'localhost' || host === '127.0.0.1' || host === '::1';
}

function resolveRootEnvPath(): string {
  const candidates = [
    path.resolve(process.cwd(), '../.env'),
    path.resolve(process.cwd(), '.env'),
  ];
  const existing = candidates.find((p) => fs.existsSync(p));
  if (existing) return existing;
  // Default to monorepo root if running inside /server
  return fs.existsSync(path.resolve(process.cwd(), '../package.json'))
    ? path.resolve(process.cwd(), '../.env')
    : path.resolve(process.cwd(), '.env');
}

function upsertEnvFile(updates: Record<string, string>): void {
  const envPath = resolveRootEnvPath();
  const existingText = fs.existsSync(envPath)
    ? fs.readFileSync(envPath, 'utf8')
    : '';
  const lines = existingText ? existingText.split(/\r?\n/) : [];
  const nextLines = [...lines];

  for (const [key, value] of Object.entries(updates)) {
    const cleanVal = value.replace(/[\r\n]/g, '').trim();
    const idx = nextLines.findIndex((line) => line.startsWith(`${key}=`));
    if (cleanVal) {
      const entry = `${key}=${cleanVal}`;
      if (idx >= 0) nextLines[idx] = entry;
      else nextLines.push(entry);
    }
  }

  const output = nextLines.filter((l, i) => i < nextLines.length - 1 || l !== '').join('\n') + '\n';
  fs.writeFileSync(envPath, output, { encoding: 'utf8', mode: 0o600 });
}

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: [
            "'self'",
            "'unsafe-inline'",
            'https://maps.googleapis.com',
          ],
          styleSrc: [
            "'self'",
            "'unsafe-inline'",
            'https://fonts.googleapis.com',
          ],
          fontSrc: ["'self'", 'https://fonts.gstatic.com'],
          imgSrc: [
            "'self'",
            'data:',
            'blob:',
            'https://maps.gstatic.com',
            'https://maps.googleapis.com',
          ],
          mediaSrc: ["'self'", 'blob:', 'data:'],
          connectSrc: [
            "'self'",
            'https://maps.googleapis.com',
            'https://routes.googleapis.com',
            'https://places.googleapis.com',
          ],
        },
      },
    }),
  );

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests, please try again in a minute.' },
  });

  app.use('/api', apiLimiter);
  app.use('/api', express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, model: GEMINI_MODEL });
  });

  app.get('/api/dev/keys/status', (req, res) => {
    if (!isLocalDevRequest(req)) {
      res.json({
        devEditable: false,
        hasGeminiKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
        hasMapsServerKey: Boolean(process.env.MAPS_SERVER_KEY?.trim()),
        hasMapsBrowserKey: Boolean(process.env.VITE_MAPS_BROWSER_KEY?.trim()),
      });
      return;
    }
    res.json({
      devEditable: true,
      hasGeminiKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
      hasMapsServerKey: Boolean(process.env.MAPS_SERVER_KEY?.trim()),
      hasMapsBrowserKey: Boolean(process.env.VITE_MAPS_BROWSER_KEY?.trim()),
    });
  });

  app.post('/api/dev/keys', (req, res) => {
    if (!isLocalDevRequest(req)) {
      res.status(403).json({ error: 'Key editing is disabled outside local dev.' });
      return;
    }
    const parsed = DevKeysBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid keys payload.' });
      return;
    }

    const updates: Record<string, string> = {};
    if (parsed.data.geminiApiKey?.trim()) {
      const val = parsed.data.geminiApiKey.trim();
      process.env.GEMINI_API_KEY = val;
      updates.GEMINI_API_KEY = val;
    }
    if (parsed.data.mapsServerKey?.trim()) {
      const val = parsed.data.mapsServerKey.trim();
      process.env.MAPS_SERVER_KEY = val;
      updates.MAPS_SERVER_KEY = val;
      clearStandsCache();
      clearGeocodeCache();
    }
    if (parsed.data.mapsBrowserKey?.trim()) {
      const val = parsed.data.mapsBrowserKey.trim();
      process.env.VITE_MAPS_BROWSER_KEY = val;
      updates.VITE_MAPS_BROWSER_KEY = val;
    }

    if (Object.keys(updates).length > 0) {
      upsertEnvFile(updates);
    }

    res.json({
      ok: true,
      hasGeminiKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
      hasMapsServerKey: Boolean(process.env.MAPS_SERVER_KEY?.trim()),
      hasMapsBrowserKey: Boolean(process.env.VITE_MAPS_BROWSER_KEY?.trim()),
    });
  });

  app.get('/api/geocode/reverse', async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      res.status(400).json({ error: 'Valid lat and lng query params required.' });
      return;
    }
    const result = await reverseGeocode(lat, lng, process.env.MAPS_SERVER_KEY);
    res.json(result);
  });

  app.get('/api/places/autocomplete', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const suggestions = await autocompletePunePlaces(q, process.env.MAPS_SERVER_KEY);
    res.json({ suggestions });
  });

  app.get('/api/places/details', async (req, res) => {
    const placeId =
      typeof req.query.placeId === 'string' ? req.query.placeId : undefined;
    const query = typeof req.query.q === 'string' ? req.query.q : undefined;
    const place = await resolvePunePlace(
      { placeId, query },
      process.env.MAPS_SERVER_KEY,
    );
    if (!place) {
      res.status(404).json({ error: 'Place not found inside Pune & PCMC.' });
      return;
    }
    res.json(place);
  });

  app.post('/api/route', async (req, res) => {
    const parsed = RouteBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid origin, destination, or mode.' });
      return;
    }
    const route = await computeRoute(parsed.data, process.env.MAPS_SERVER_KEY);
    res.json(route);
  });

  app.get('/api/stands/nearby', async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      res.status(400).json({ error: 'Valid lat and lng query params required.' });
      return;
    }
    const destLat = Number(req.query.destLat);
    const destLng = Number(req.query.destLng);
    const radiusParam = Number(req.query.radius);
    const dest =
      Number.isFinite(destLat) && Number.isFinite(destLng)
        ? { lat: destLat, lng: destLng }
        : null;

    const stands = await findNearbyStands(
      {
        user: { lat, lng },
        dest,
        radius: Number.isFinite(radiusParam) ? radiusParam : 1500,
      },
      process.env.MAPS_SERVER_KEY,
    );
    res.json(stands);
  });

  app.post(
    '/api/evidence/extract',
    upload.fields([
      { name: 'video', maxCount: 1 },
      { name: 'voice', maxCount: 1 },
      { name: 'photo', maxCount: 1 },
    ]),
    async (req, res) => {
      try {
        const uploaded = (req.files ?? {}) as Record<
          string,
          Express.Multer.File[] | undefined
        >;
        const toMedia = (
          arr?: Express.Multer.File[],
        ): UploadedMediaFile | undefined =>
          arr?.[0]
            ? {
                buffer: arr[0].buffer,
                mimetype: arr[0].mimetype,
                originalname: arr[0].originalname,
              }
            : undefined;

        let ctx: ExtractContext = {
          from: 'FC Road',
          to: 'Swargate',
          km: 4.8,
          language: 'en',
        };
        if (typeof req.body?.context === 'string') {
          ctx = { ...ctx, ...(JSON.parse(req.body.context) as Partial<ExtractContext>) };
        }

        const result = await extractEvidenceWithGemini(
          {
            video: toMedia(uploaded.video),
            voice: toMedia(uploaded.voice),
            photo: toMedia(uploaded.photo),
          },
          ctx,
          process.env.GEMINI_API_KEY,
        );
        res.json(result);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Extraction failed.';
        const status = msg.includes('not configured')
          ? 503
          : msg.includes('Please attach')
            ? 400
            : 502;
        res.status(status).json({ error: msg });
      }
    },
  );

  app.post('/api/complaint/draft', async (req, res) => {
    const parsed = DraftBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid complaint draft payload.' });
      return;
    }

    try {
      const result = await generateComplaintDraft(
        parsed.data,
        process.env.GEMINI_API_KEY,
      );
      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Draft failed.';
      if (msg.startsWith('400:')) {
        res.status(400).json({ error: msg.slice(4) });
        return;
      }
      res.status(502).json({ error: msg });
    }
  });

  app.post('/api/fare/explain', async (req, res) => {
    const parsed = ExplainBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid fare breakdown payload.' });
      return;
    }
    const result = await explainFareWithGemini(
      parsed.data.breakdown,
      parsed.data.language,
      process.env.GEMINI_API_KEY,
    );
    res.json(result);
  });

  // Error handler for Multer size limits / invalid JSON
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof multer.MulterError) {
      res.status(413).json({ error: 'Upload exceeds 25 MB limit.' });
      return;
    }
    res.status(500).json({ error: 'Internal server error.' });
  });

  // Serve built /web/dist in production (single Cloud Run container)
  const candidateDistPaths = [
    path.resolve(import.meta.dirname, '../../../../web/dist'),
    path.resolve(import.meta.dirname, '../../../web/dist'),
    path.resolve(process.cwd(), '../web/dist'),
    path.resolve(process.cwd(), 'web/dist'),
  ];
  const staticDir = candidateDistPaths.find((p) =>
    fs.existsSync(path.join(p, 'index.html')),
  );

  if (staticDir) {
    app.use(express.static(staticDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) {
        next();
        return;
      }
      res.sendFile(path.join(staticDir, 'index.html'));
    });
  }

  return app;
}
