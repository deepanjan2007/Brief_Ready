import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  aiAnalyzeAnswer,
  aiDashboardRecommendations,
  aiDetectScopeCreep,
  aiExtractWorkspace,
  aiProjectChat,
  aiRewriteSection,
} from './server/gemini.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_REWRITE_MODES = new Set([
  'Make Professional',
  'Simplify Language',
  'Make More Technical',
  'Expand Details',
  'Make Concise',
  'Improve Clarity',
]);

function clampStr(val: unknown, max: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, max);
}

function sendApiError(res: express.Response, err: unknown) {
  const status =
    err && typeof err === 'object' && 'status' in err && typeof (err as { status: unknown }).status === 'number'
      ? (err as { status: number }).status
      : 500;
  const message = err instanceof Error ? err.message : 'Unexpected server error';
  res.status(status).json({ error: message });
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '512kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/ai/rewrite', async (req, res) => {
    try {
      const sectionTitle = clampStr(req.body?.sectionTitle, 160);
      const sectionContent = clampStr(req.body?.sectionContent, 12000);
      const mode = clampStr(req.body?.mode, 60);
      const projectTitle = clampStr(req.body?.projectTitle, 200) || 'Project Brief';
      const originalInput = clampStr(req.body?.originalInput, 12000);

      if (!sectionTitle || !sectionContent) {
        res.status(400).json({ error: 'Section title and content are required.' });
        return;
      }
      if (!ALLOWED_REWRITE_MODES.has(mode)) {
        res.status(400).json({ error: 'Invalid rewrite mode selected.' });
        return;
      }

      const data = await aiRewriteSection({
        sectionTitle,
        sectionContent,
        mode,
        projectTitle,
        originalInput,
      });
      res.json(data);
    } catch (err) {
      sendApiError(res, err);
    }
  });

  app.post('/api/ai/extract-workspace', async (req, res) => {
    try {
      const originalInput = clampStr(req.body?.originalInput, 15000);
      const deterministicSummary = clampStr(req.body?.deterministicSummary, 8000);
      const lang = clampStr(req.body?.lang, 10) || 'en';

      if (!originalInput) {
        res.status(400).json({ error: 'Client request text is required.' });
        return;
      }

      const data = await aiExtractWorkspace({
        originalInput,
        deterministicSummary,
        lang,
      });
      res.json(data);
    } catch (err) {
      sendApiError(res, err);
    }
  });

  app.post('/api/ai/analyze-answer', async (req, res) => {
    try {
      const originalInput = clampStr(req.body?.originalInput, 12000);
      const questionTitle = clampStr(req.body?.questionTitle, 400);
      const questionWhy = clampStr(req.body?.questionWhy, 500);
      const clientAnswer = clampStr(req.body?.clientAnswer, 4000);
      const relatedDeliverable =
        req.body?.relatedDeliverable && typeof req.body.relatedDeliverable === 'object'
          ? {
              name: clampStr(req.body.relatedDeliverable.name, 200),
              status: clampStr(req.body.relatedDeliverable.status, 40),
              description: clampStr(req.body.relatedDeliverable.description, 1000),
              acceptanceCriteria: Array.isArray(req.body.relatedDeliverable.acceptanceCriteria)
                ? req.body.relatedDeliverable.acceptanceCriteria
                    .slice(0, 15)
                    .map((c: unknown) => clampStr(c, 300))
                    .filter(Boolean)
                : [],
            }
          : null;
      const sections = Array.isArray(req.body?.sections)
        ? req.body.sections.slice(0, 25).map((s: { title?: unknown; content?: unknown }) => ({
            title: clampStr(s?.title, 160),
            content: clampStr(s?.content, 4000),
          }))
        : [];

      if (!questionTitle || !clientAnswer) {
        res.status(400).json({ error: 'Question and client answer are required.' });
        return;
      }

      const data = await aiAnalyzeAnswer({
        originalInput,
        questionTitle,
        questionWhy,
        clientAnswer,
        relatedDeliverable,
        sections,
      });
      res.json(data);
    } catch (err) {
      sendApiError(res, err);
    }
  });

  app.post('/api/ai/chat', async (req, res) => {
    try {
      const projectContext = clampStr(req.body?.projectContext, 24000);
      const userMessage = clampStr(req.body?.userMessage, 4000);
      const history = Array.isArray(req.body?.history)
        ? req.body.history.slice(-10).map((m: { role?: unknown; content?: unknown }) => ({
            role: m?.role === 'assistant' ? ('assistant' as const) : ('user' as const),
            content: clampStr(m?.content, 2000),
          }))
        : [];

      if (!projectContext || !userMessage) {
        res.status(400).json({ error: 'Project context and message are required.' });
        return;
      }

      const data = await aiProjectChat({
        projectContext,
        history,
        userMessage,
      });
      res.json(data);
    } catch (err) {
      sendApiError(res, err);
    }
  });

  app.post('/api/ai/scope-detect', async (req, res) => {
    try {
      const originalInput = clampStr(req.body?.originalInput, 12000);
      const newClientMessage = clampStr(req.body?.newClientMessage, 8000);
      const sections = Array.isArray(req.body?.sections)
        ? req.body.sections.slice(0, 25).map((s: { title?: unknown; content?: unknown }) => ({
            title: clampStr(s?.title, 160),
            content: clampStr(s?.content, 4000),
          }))
        : [];
      const deliverables = Array.isArray(req.body?.deliverables)
        ? req.body.deliverables
            .slice(0, 30)
            .map((d: { name?: unknown; description?: unknown; status?: unknown }) => ({
              name: clampStr(d?.name, 200),
              description: clampStr(d?.description, 1000),
              status: clampStr(d?.status, 40),
            }))
        : [];

      if (!originalInput || !newClientMessage) {
        res.status(400).json({ error: 'Original brief and new client message are required.' });
        return;
      }

      const data = await aiDetectScopeCreep({
        originalInput,
        sections,
        deliverables,
        newClientMessage,
      });
      res.json(data);
    } catch (err) {
      sendApiError(res, err);
    }
  });

  app.post('/api/ai/recommendations', async (req, res) => {
    try {
      const projectContext = clampStr(req.body?.projectContext, 20000);
      if (!projectContext) {
        res.status(400).json({ error: 'Project context is required.' });
        return;
      }
      const data = await aiDashboardRecommendations({ projectContext });
      res.json(data);
    } catch (err) {
      sendApiError(res, err);
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`BriefReady server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start BriefReady server:', err);
  process.exit(1);
});
