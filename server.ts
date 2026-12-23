import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL = 'gemini-helium';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, model: MODEL });
  });

  // 1. AI Engine Architect: Natural language prompt (English or Hinglish) -> structured engine + transmission spec
  app.post('/api/ai/design', async (req, res) => {
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    if (!prompt || prompt.length < 3) {
      res.status(400).json({ error: 'Please describe the engine you want to design.' });
      return;
    }

    try {
      const ai = getGeminiClient();
      const interaction = await ai.interactions.create({
        model: MODEL,
        store: false,
        system_instruction:
          'You are a master motorsport engine architect inside an interactive 3D engine builder game. ' +
          'The user may write in English or Hinglish (Hindi in Roman script). ' +
          'Translate their intent into a physically realistic automotive/motorcycle internal combustion engine specification and matching transmission preset. ' +
          'Valid cylinders: 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 24. ' +
          'Valid layouts: "inline" (Straight, 1/2/3/4/5/6/8/10/12), "v" (V-block, 2/4/6/8/10/12/14/16/18/20/24, bankAngleDeg 45/60/72/90/120), "boxer" (Flat 180°, 2/4/6/8/10/12/16), "w" (W-block, 8/12/16/18/24), "vr" (15° narrow VR, 4/5/6/8/12), "radial" (star aero, 3/5/7/9/14/18). ' +
          'Set fuelType "diesel" for diesel requests (compressionRatio 15.0..20.5, redlineRpm 4000..5200) or "petrol" otherwise (compressionRatio 8.0..14.0, redlineRpm 5000..11500). ' +
          'Keep boreMm in 65..112, strokeMm in 55..112, boostPsi 0 if na or 6..28 if turbo/twin_turbo/supercharger. ' +
          'Reply strictly with JSON matching the schema.',
        input: `Design an engine for this brief: "${prompt.slice(0, 500)}"`,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              engine: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  subtitle: { type: 'string' },
                  fuelType: { type: 'string', enum: ['petrol', 'diesel'] },
                  layout: { type: 'string', enum: ['inline', 'v', 'boxer', 'w', 'vr', 'radial'] },
                  cylinders: { type: 'integer' },
                  bankAngleDeg: { type: 'integer' },
                  boreMm: { type: 'number' },
                  strokeMm: { type: 'number' },
                  pistonDesign: {
                    type: 'string',
                    enum: ['flat_cast', 'dish_forged', 'dome_billet', 'ceramic_race'],
                  },
                  compressionRatio: { type: 'number' },
                  aspiration: {
                    type: 'string',
                    enum: ['na', 'turbo', 'twin_turbo', 'supercharger'],
                  },
                  boostPsi: { type: 'number' },
                  blockMaterial: {
                    type: 'string',
                    enum: ['cast_iron', 'aluminum', 'billet_steel', 'titanium_alloy'],
                  },
                  valvetrain: {
                    type: 'string',
                    enum: ['sohc_2v', 'dohc_4v', 'high_cam_4v'],
                  },
                  exhaust: {
                    type: 'string',
                    enum: ['street', 'header', 'equal_length', 'straight_pipe'],
                  },
                  redlineRpm: { type: 'integer' },
                  crankPlane: { type: 'string', enum: ['crossplane', 'flatplane'] },
                  valveCoverColor: { type: 'string' },
                },
                required: [
                  'name',
                  'subtitle',
                  'layout',
                  'cylinders',
                  'boreMm',
                  'strokeMm',
                  'pistonDesign',
                  'compressionRatio',
                  'aspiration',
                  'boostPsi',
                  'blockMaterial',
                  'valvetrain',
                  'exhaust',
                  'redlineRpm',
                ],
              },
              transmissionType: {
                type: 'string',
                enum: ['5mt', '6mt_close', '7dct', '8at'],
              },
              finalDrive: { type: 'number' },
              engineerNotes: { type: 'string' },
            },
            required: ['engine', 'transmissionType', 'finalDrive', 'engineerNotes'],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        throw new Error('Empty response received from Gemini.');
      }
      const parsed = JSON.parse(rawText);
      res.json({
        engine: parsed.engine,
        transmission: {
          type: parsed.transmissionType,
          finalDrive: Math.min(5.1, Math.max(2.8, Number(parsed.finalDrive) || 3.73)),
        },
        engineerNotes: parsed.engineerNotes || 'Custom blueprint generated.',
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to generate engine design.';
      console.error('[/api/ai/design error]', msg);
      const status = msg.includes('GEMINI_API_KEY') ? 503 : 500;
      res.status(status).json({ error: msg });
    }
  });

  // 2. AI Chief Engineer Dyno Critique & Tuning Tweaks
  app.post('/api/ai/critique', async (req, res) => {
    const { engine, dyno, speedTest, transmission } = req.body ?? {};
    if (!engine || !dyno) {
      res.status(400).json({ error: 'Engine specification and dyno results are required.' });
      return;
    }

    try {
      const ai = getGeminiClient();
      const interaction = await ai.interactions.create({
        model: MODEL,
        store: false,
        system_instruction:
          'You are an experienced Formula / street-tuning chief engineer reviewing a player-built engine and its dyno + speed test telemetry. ' +
          'Give crisp, encouraging, mechanically accurate feedback (no fluff). Return concrete optional recommendedTweaks that improve power-to-weight, reliability, or gearing. ' +
          'Reply strictly with JSON matching the schema.',
        input: JSON.stringify({
          engine,
          dyno: {
            displacementL: dyno.displacementL,
            peakHp: dyno.peakHp,
            peakHpRpm: dyno.peakHpRpm,
            peakTorqueNm: dyno.peakTorqueNm,
            peakTorqueRpm: dyno.peakTorqueRpm,
            specificHpPerL: dyno.specificHpPerL,
            maxPistonSpeedMs: dyno.maxPistonSpeedMs,
            peakStressPct: dyno.peakStressPct,
            estimatedWeightKg: dyno.estimatedWeightKg,
            warnings: dyno.warnings,
          },
          transmission: transmission
            ? {
                type: transmission.type,
                finalDrive: transmission.finalDrive,
                vehicleMassKg: transmission.vehicleMassKg,
              }
            : null,
          speedTest: speedTest || null,
        }),
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              summary: { type: 'string' },
              verdict: { type: 'string' },
              strengths: { type: 'array', items: { type: 'string' } },
              bottlenecks: { type: 'array', items: { type: 'string' } },
              recommendations: { type: 'array', items: { type: 'string' } },
              recommendedTweaks: {
                type: 'object',
                properties: {
                  boreMm: { type: 'number' },
                  strokeMm: { type: 'number' },
                  compressionRatio: { type: 'number' },
                  boostPsi: { type: 'number' },
                  redlineRpm: { type: 'integer' },
                  finalDrive: { type: 'number' },
                  pistonDesign: {
                    type: 'string',
                    enum: ['flat_cast', 'dish_forged', 'dome_billet', 'ceramic_race'],
                  },
                  aspiration: {
                    type: 'string',
                    enum: ['na', 'turbo', 'twin_turbo', 'supercharger'],
                  },
                  valvetrain: {
                    type: 'string',
                    enum: ['sohc_2v', 'dohc_4v', 'high_cam_4v'],
                  },
                  exhaust: {
                    type: 'string',
                    enum: ['street', 'header', 'equal_length', 'straight_pipe'],
                  },
                },
              },
            },
            required: ['summary', 'verdict', 'strengths', 'bottlenecks', 'recommendations'],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        throw new Error('Empty response received from Gemini.');
      }
      res.json(JSON.parse(rawText));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to analyze engine telemetry.';
      console.error('[/api/ai/critique error]', msg);
      const status = msg.includes('GEMINI_API_KEY') ? 503 : 500;
      res.status(status).json({ error: msg });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ...(hmrDisabled ? { hmr: false, ws: false } : {}),
      },
      appType: 'spa',
    });
    if (hmrDisabled) {
      app.get('/@vite/client', async (req, res, next) => {
        try {
          const result = await vite.transformRequest(req.originalUrl);
          if (!result) return next();
          const patched = result.code
            .replace('transport.connect(createHMRHandler(handleMessage));', '/* HMR WebSocket disabled */')
            .replace('setupForwardConsoleHandler(transport, forwardConsole);', '/* forward console disabled */');
          res.type('application/javascript').setHeader('Cache-Control', 'no-cache').send(patched);
        } catch {
          next();
        }
      });
    }
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath, { dotfiles: 'allow' }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ForgeBlock server running at http://localhost:${PORT}`);
  });
}

startServer();
