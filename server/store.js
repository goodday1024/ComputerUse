import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const DATA_FILE = path.resolve('data/state.json');

const defaults = {
  settings: {
    provider: 'openai',
    model: 'gpt-4.1',
    baseUrl: 'https://api.openai.com/v1',
    apiKey: '',
    workspace: process.cwd(),
    shell: process.env.SHELL || '/bin/zsh',
    browser: 'chromium',
    headless: false,
    viewportWidth: 1440,
    viewportHeight: 900,
    approvalMode: 'ask-risky',
    allowFilesystem: true,
    allowTerminal: true,
    allowBrowser: true,
    allowDesktop: true,
    allowImageGeneration: true,
    allowSkills: true,
    allowNetwork: true,
    keepAwakeDuringRun: true,
    allowedDomains: '',
    autoScreenshot: true,
    commandTimeoutMs: 30000,
    maxOutputChars: 30000,
    maxSteps: 20,
    reasoningEffort: 'medium',
    theme: 'system',
  },
  sessions: [],
};

let state = structuredClone(defaults);

export async function loadStore() {
  try {
    state = { ...structuredClone(defaults), ...JSON.parse(await fs.readFile(DATA_FILE, 'utf8')) };
    state.settings = { ...defaults.settings, ...state.settings };
    state.sessions = (state.sessions || []).map(normalizeSession);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    await saveStore();
  }
  return state;
}

export function getSettings({ includeSecret = false } = {}) {
  const settings = { ...state.settings };
  const key = process.env.OPENAI_API_KEY || settings.apiKey;
  settings.hasApiKey = Boolean(key);
  if (!includeSecret) delete settings.apiKey;
  return settings;
}

export async function updateSettings(next) {
  const stringKeys = ['provider', 'model', 'baseUrl', 'workspace', 'shell', 'browser', 'approvalMode', 'allowedDomains', 'reasoningEffort', 'theme'];
  const booleanKeys = ['headless', 'allowFilesystem', 'allowTerminal', 'allowBrowser', 'allowDesktop', 'allowImageGeneration', 'allowSkills', 'allowNetwork', 'autoScreenshot', 'keepAwakeDuringRun'];
  for (const key of stringKeys) if (Object.hasOwn(next, key)) state.settings[key] = String(next[key] ?? '').trim();
  for (const key of booleanKeys) if (Object.hasOwn(next, key)) state.settings[key] = Boolean(next[key]);
  if (Object.hasOwn(next, 'viewportWidth')) state.settings.viewportWidth = clampInteger(next.viewportWidth, 640, 3840);
  if (Object.hasOwn(next, 'viewportHeight')) state.settings.viewportHeight = clampInteger(next.viewportHeight, 480, 2400);
  if (Object.hasOwn(next, 'commandTimeoutMs')) state.settings.commandTimeoutMs = clampInteger(next.commandTimeoutMs, 1000, 120000);
  if (Object.hasOwn(next, 'maxOutputChars')) state.settings.maxOutputChars = clampInteger(next.maxOutputChars, 4000, 120000);
  if (Object.hasOwn(next, 'maxSteps')) state.settings.maxSteps = clampInteger(next.maxSteps, 3, 80);
  if (typeof next.apiKey === 'string' && next.apiKey.trim()) state.settings.apiKey = next.apiKey.trim();
  if (next.clearApiKey) state.settings.apiKey = '';
  await saveStore();
  return getSettings();
}

function clampInteger(value, min, max) {
  const number = Number.parseInt(value, 10);
  if (!Number.isFinite(number)) return min;
  return Math.min(max, Math.max(min, number));
}

export function getApiKey() {
  return process.env.OPENAI_API_KEY || state.settings.apiKey;
}

export function listSessions() {
  return [...state.sessions].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function getSession(id) {
  return state.sessions.find((session) => session.id === id);
}

function normalizeSession(session) {
  return {
    runStatus: 'idle',
    runStartedAt: null,
    runStoppedAt: null,
    stopRequested: false,
    taskQueue: [],
    ...session,
    messages: session.messages || [],
    taskQueue: session.taskQueue || [],
  };
}

export async function createSession(title = '新任务') {
  const now = new Date().toISOString();
  const session = { id: randomUUID(), title, createdAt: now, updatedAt: now, runStatus: 'idle', runStartedAt: null, runStoppedAt: null, stopRequested: false, taskQueue: [], messages: [] };
  state.sessions.unshift(session);
  await saveStore();
  return session;
}

export async function addMessage(sessionId, message) {
  const session = getSession(sessionId);
  if (!session) throw new Error('Session not found');
  session.messages.push({ id: randomUUID(), createdAt: new Date().toISOString(), ...message });
  session.updatedAt = new Date().toISOString();
  if (session.title === '新任务' && message.role === 'user') {
    session.title = message.content.slice(0, 28) || '新任务';
  }
  await saveStore();
  return session;
}

export async function updateMessage(sessionId, messageId, patch) {
  const session = getSession(sessionId);
  if (!session) throw new Error('Session not found');
  const message = session.messages.find((item) => item.id === messageId);
  if (!message) throw new Error('Message not found');
  Object.assign(message, patch);
  session.updatedAt = new Date().toISOString();
  await saveStore();
  return session;
}

export async function updateToolRequest(sessionId, callId, patch) {
  const session = getSession(sessionId);
  if (!session) throw new Error('Session not found');
  const message = session.messages.find((item) => item.role === 'tool_request' && item.callId === callId);
  if (!message) return session;
  Object.assign(message, patch);
  session.updatedAt = new Date().toISOString();
  await saveStore();
  return session;
}

export async function updateSessionRun(sessionId, patch) {
  const session = getSession(sessionId);
  if (!session) throw new Error('Session not found');
  Object.assign(session, patch, { updatedAt: new Date().toISOString() });
  await saveStore();
  return session;
}

export async function enqueueTask(sessionId, content) {
  const session = getSession(sessionId);
  if (!session) throw new Error('Session not found');
  const now = new Date().toISOString();
  const item = { id: randomUUID(), content: String(content || '').trim(), status: 'queued', createdAt: now, updatedAt: now };
  if (!item.content) throw new Error('Task content is required');
  session.taskQueue ||= [];
  session.taskQueue.push(item);
  session.updatedAt = now;
  await saveStore();
  return { session, item };
}

export async function updateQueuedTask(sessionId, taskId, patch) {
  const session = getSession(sessionId);
  if (!session) throw new Error('Session not found');
  const item = (session.taskQueue || []).find((task) => task.id === taskId);
  if (!item) throw new Error('Queued task not found');
  if (Object.hasOwn(patch, 'content')) {
    const content = String(patch.content || '').trim();
    if (!content) throw new Error('Task content is required');
    item.content = content;
  }
  item.updatedAt = new Date().toISOString();
  session.updatedAt = item.updatedAt;
  await saveStore();
  return session;
}

export async function deleteQueuedTask(sessionId, taskId) {
  const session = getSession(sessionId);
  if (!session) throw new Error('Session not found');
  session.taskQueue = (session.taskQueue || []).filter((task) => task.id !== taskId);
  session.updatedAt = new Date().toISOString();
  await saveStore();
  return session;
}

export async function moveQueuedTask(sessionId, taskId, direction) {
  const session = getSession(sessionId);
  if (!session) throw new Error('Session not found');
  const queue = session.taskQueue || [];
  const index = queue.findIndex((task) => task.id === taskId);
  if (index === -1) throw new Error('Queued task not found');
  const nextIndex = direction === 'up' ? index - 1 : index + 1;
  if (nextIndex < 0 || nextIndex >= queue.length) return session;
  const [item] = queue.splice(index, 1);
  queue.splice(nextIndex, 0, item);
  session.taskQueue = queue;
  session.updatedAt = new Date().toISOString();
  await saveStore();
  return session;
}

export async function shiftQueuedTask(sessionId) {
  const session = getSession(sessionId);
  if (!session) throw new Error('Session not found');
  const item = (session.taskQueue || []).shift();
  session.updatedAt = new Date().toISOString();
  await saveStore();
  return { session, item };
}

export async function deleteSession(id) {
  state.sessions = state.sessions.filter((session) => session.id !== id);
  await saveStore();
}

export async function persistStore() {
  await saveStore();
}

async function saveStore() {
  await fs.mkdir(path.dirname(DATA_FILE), { recursive: true });
  await fs.writeFile(DATA_FILE, JSON.stringify(state, null, 2));
}
