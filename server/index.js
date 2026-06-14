import express from 'express';
import cors from 'cors';
import path from 'node:path';
import { closeBrowser } from './browser.js';
import { continueAgent, deleteAgentQueueItem, directAgentMessage, enqueueAgentTask, guideAgent, moveAgentQueueItem, resolveApproval, resolveApprovalStream, runAgent, runAgentStream, stopAgent, updateAgentQueueItem } from './agent.js';
import { createSession, deleteSession, getSession, getSettings, getUserBySessionToken, listSessions, loadStore, loginUser, logoutUser, registerUser, updateSettings } from './store.js';
import { saveSessionFiles } from './uploads.js';
import { createSkillRecord, deleteSkillRecord, importSkillRecord, listSkillRecords, readSkillRecord, updateSkillRecord } from './skills.js';

await loadStore();

const app = express();
const port = Number(process.env.PORT || 4318);
const AUTH_COOKIE = 'cogent_session';

app.use(cors());
app.use(express.json({ limit: '64mb' }));
app.use('/screenshots', express.static(path.resolve('data/screenshots')));
app.use('/generated-images', express.static(path.resolve('data/generated-images')));
app.use('/artifacts', express.static(path.resolve('data/artifacts')));

app.get('/api/health', (_req, res) => res.json({ ok: true }));

app.get('/api/auth/me', async (req, res, next) => {
  try {
    const user = await getUserBySessionToken(readCookie(req, AUTH_COOKIE));
    if (!user) return res.status(401).json({ error: 'Not authenticated' });
    return res.json({ user });
  } catch (error) {
    next(error);
  }
});

app.post('/api/auth/register', async (req, res, next) => {
  try {
    const result = await registerUser(req.body || {});
    setAuthCookie(res, result.token);
    res.status(201).json({ user: result.user });
  } catch (error) {
    next(error);
  }
});

app.post('/api/auth/login', async (req, res, next) => {
  try {
    const result = await loginUser(req.body || {});
    setAuthCookie(res, result.token);
    res.json({ user: result.user });
  } catch (error) {
    next(error);
  }
});

app.post('/api/auth/logout', async (req, res, next) => {
  try {
    await logoutUser(readCookie(req, AUTH_COOKIE));
    clearAuthCookie(res);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

app.use('/api', requireAuth);

app.get('/api/settings', (_req, res) => res.json(getSettings()));
app.put('/api/settings', async (req, res, next) => {
  try {
    res.json(await updateSettings(req.body));
  } catch (error) {
    next(error);
  }
});

app.get('/api/skills', async (_req, res, next) => {
  try {
    res.json(await listSkillRecords());
  } catch (error) {
    next(error);
  }
});
app.post('/api/skills', async (req, res, next) => {
  try {
    res.status(201).json(await createSkillRecord(req.body));
  } catch (error) {
    next(error);
  }
});
app.post('/api/skills/import', async (req, res, next) => {
  try {
    res.status(201).json(await importSkillRecord(req.body));
  } catch (error) {
    next(error);
  }
});
app.get('/api/skills/:name', async (req, res, next) => {
  try {
    res.json(await readSkillRecord(req.params.name));
  } catch (error) {
    next(error);
  }
});
app.put('/api/skills/:name', async (req, res, next) => {
  try {
    res.json(await updateSkillRecord(req.params.name, req.body));
  } catch (error) {
    next(error);
  }
});
app.delete('/api/skills/:name', async (req, res, next) => {
  try {
    await deleteSkillRecord(req.params.name);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

app.get('/api/sessions', (_req, res) => res.json(listSessions()));
app.post('/api/sessions', async (req, res, next) => {
  try {
    res.status(201).json(await createSession(req.body?.title));
  } catch (error) {
    next(error);
  }
});
app.get('/api/sessions/:id', (req, res) => {
  const session = getSession(req.params.id);
  if (!session) return res.status(404).json({ error: 'Session not found' });
  return res.json(session);
});
app.delete('/api/sessions/:id', async (req, res, next) => {
  try {
    await deleteSession(req.params.id);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

app.post('/api/sessions/:id/messages', async (req, res, next) => {
  try {
    res.json(await runAgent(req.params.id, req.body.content));
  } catch (error) {
    next(error);
  }
});

app.post('/api/sessions/:id/messages/stream', async (req, res) => {
  await streamAgentResponse(res, (emit) => runAgentStream(req.params.id, req.body.content, emit));
});

app.post('/api/sessions/:id/files', async (req, res, next) => {
  try {
    const session = getSession(req.params.id);
    if (!session) return res.status(404).json({ error: 'Session not found' });
    res.status(201).json(await saveSessionFiles(req.params.id, req.body?.files, getSettings({ includeSecret: true })));
  } catch (error) {
    next(error);
  }
});

app.post('/api/sessions/:id/continue', async (req, res, next) => {
  try {
    res.json(await continueAgent(req.params.id));
  } catch (error) {
    next(error);
  }
});

app.post('/api/sessions/:id/stop', async (req, res, next) => {
  try {
    res.json(await stopAgent(req.params.id));
  } catch (error) {
    next(error);
  }
});

app.post('/api/sessions/:id/queue', async (req, res, next) => {
  try {
    res.status(201).json(await enqueueAgentTask(req.params.id, req.body.content));
  } catch (error) {
    next(error);
  }
});

app.post('/api/sessions/:id/guide', async (req, res, next) => {
  try {
    res.json(await guideAgent(req.params.id, req.body.content));
  } catch (error) {
    next(error);
  }
});

app.post('/api/sessions/:id/direct', async (req, res, next) => {
  try {
    res.json(await directAgentMessage(req.params.id, req.body.content));
  } catch (error) {
    next(error);
  }
});

app.put('/api/sessions/:id/queue/:taskId', async (req, res, next) => {
  try {
    res.json(await updateAgentQueueItem(req.params.id, req.params.taskId, req.body));
  } catch (error) {
    next(error);
  }
});

app.post('/api/sessions/:id/queue/:taskId/move', async (req, res, next) => {
  try {
    res.json(await moveAgentQueueItem(req.params.id, req.params.taskId, req.body.direction));
  } catch (error) {
    next(error);
  }
});

app.delete('/api/sessions/:id/queue/:taskId', async (req, res, next) => {
  try {
    res.json(await deleteAgentQueueItem(req.params.id, req.params.taskId));
  } catch (error) {
    next(error);
  }
});

app.post('/api/sessions/:id/approvals/:approvalId', async (req, res, next) => {
  try {
    res.json(await resolveApproval(req.params.id, req.params.approvalId, req.body.decision));
  } catch (error) {
    next(error);
  }
});

app.post('/api/sessions/:id/approvals/:approvalId/stream', async (req, res) => {
  await streamAgentResponse(res, (emit) => resolveApprovalStream(req.params.id, req.params.approvalId, req.body.decision, emit));
});

app.use((error, _req, res, _next) => {
  console.error(error);
  const status = ['Email is required', 'Email is invalid', 'Password must be at least 8 characters', 'Email is already registered', 'Email or password is incorrect'].includes(error.message) ? 400 : 500;
  res.status(status).json({ error: error.message || 'Internal server error' });
});

async function requireAuth(req, res, next) {
  try {
    const user = await getUserBySessionToken(readCookie(req, AUTH_COOKIE));
    if (!user) return res.status(401).json({ error: 'Not authenticated' });
    req.user = user;
    next();
  } catch (error) {
    next(error);
  }
}

function setAuthCookie(res, token) {
  const maxAge = 1000 * 60 * 60 * 24 * 14;
  res.cookie(AUTH_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge,
    path: '/',
  });
}

function clearAuthCookie(res) {
  res.clearCookie(AUTH_COOKIE, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
  });
}

function readCookie(req, name) {
  const header = req.headers.cookie || '';
  const pair = header.split(';').map((item) => item.trim()).find((item) => item.startsWith(`${name}=`));
  if (!pair) return '';
  return decodeURIComponent(pair.slice(name.length + 1));
}

async function streamAgentResponse(res, run) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });

  const emit = async (event, data) => {
    res.write(`event: ${event}\n`);
    res.write(`data: ${JSON.stringify(data ?? {})}\n\n`);
  };

  try {
    const session = await run(emit);
    await emit('done', session);
  } catch (error) {
    await emit('error', { error: error.message || 'Internal server error' });
  } finally {
    res.end();
  }
}

const server = app.listen(port, () => {
  console.log(`Cogent API listening on http://localhost:${port}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    await closeBrowser().catch(() => undefined);
    server.close(() => process.exit(0));
  });
}
