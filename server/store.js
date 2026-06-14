import fs from 'node:fs/promises';
import path from 'node:path';
import { randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';

const DATA_FILE = path.resolve('data/state.json');
const scrypt = promisify(scryptCallback);
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 14;

const defaults = {
  auth: {
    users: [],
    sessions: [],
  },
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
    state.auth = normalizeAuthState(state.auth);
    state.settings = { ...defaults.settings, ...state.settings };
    state.sessions = (state.sessions || []).map(normalizeSession);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    await saveStore();
  }
  return state;
}

function normalizeAuthState(auth = {}) {
  const now = Date.now();
  return {
    users: Array.isArray(auth.users) ? auth.users : [],
    sessions: Array.isArray(auth.sessions)
      ? auth.sessions.filter((session) => new Date(session.expiresAt).getTime() > now)
      : [],
  };
}

export async function registerUser({ name, email, password }) {
  const normalizedEmail = normalizeEmail(email);
  const displayName = String(name || '').trim() || normalizedEmail.split('@')[0];
  if (!normalizedEmail) throw new Error('Email is required');
  if (!isValidEmail(normalizedEmail)) throw new Error('Email is invalid');
  if (String(password || '').length < 8) throw new Error('Password must be at least 8 characters');
  if (state.auth.users.some((user) => user.email === normalizedEmail)) throw new Error('Email is already registered');
  const now = new Date().toISOString();
  const passwordRecord = await hashPassword(String(password));
  const user = {
    id: randomUUID(),
    email: normalizedEmail,
    name: displayName,
    passwordHash: passwordRecord.hash,
    passwordSalt: passwordRecord.salt,
    createdAt: now,
    updatedAt: now,
    lastLoginAt: null,
  };
  state.auth.users.push(user);
  const { token, session } = createAuthSession(user.id);
  user.lastLoginAt = now;
  await saveStore();
  return { user: publicUser(user), token, expiresAt: session.expiresAt };
}

export async function loginUser({ email, password }) {
  const normalizedEmail = normalizeEmail(email);
  const user = state.auth.users.find((item) => item.email === normalizedEmail);
  if (!user || !(await verifyPassword(String(password || ''), user))) {
    throw new Error('Email or password is incorrect');
  }
  const now = new Date().toISOString();
  const { token, session } = createAuthSession(user.id);
  user.lastLoginAt = now;
  user.updatedAt = now;
  await saveStore();
  return { user: publicUser(user), token, expiresAt: session.expiresAt };
}

export async function logoutUser(token) {
  const tokenHash = hashToken(token);
  state.auth.sessions = state.auth.sessions.filter((session) => session.tokenHash !== tokenHash);
  await saveStore();
}

export async function getUserBySessionToken(token) {
  const tokenHash = hashToken(token);
  if (!tokenHash) return null;
  const now = Date.now();
  state.auth.sessions = state.auth.sessions.filter((session) => new Date(session.expiresAt).getTime() > now);
  const session = state.auth.sessions.find((item) => item.tokenHash === tokenHash);
  if (!session) return null;
  const user = state.auth.users.find((item) => item.id === session.userId);
  if (!user) return null;
  session.lastSeenAt = new Date().toISOString();
  await saveStore();
  return publicUser(user);
}

function createAuthSession(userId) {
  const now = new Date();
  const token = randomBytes(32).toString('base64url');
  const session = {
    id: randomUUID(),
    userId,
    tokenHash: hashToken(token),
    createdAt: now.toISOString(),
    lastSeenAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + SESSION_TTL_MS).toISOString(),
  };
  state.auth.sessions.push(session);
  return { token, session };
}

async function hashPassword(password) {
  const salt = randomBytes(16).toString('base64url');
  const derived = await scrypt(password, salt, 64);
  return { salt, hash: Buffer.from(derived).toString('base64url') };
}

async function verifyPassword(password, user) {
  const derived = await scrypt(password, user.passwordSalt, 64);
  const expected = Buffer.from(user.passwordHash, 'base64url');
  const actual = Buffer.from(derived);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function hashToken(token) {
  if (!token) return '';
  return createHash('sha256').update(String(token)).digest('hex');
}

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function publicUser(user) {
  return { id: user.id, email: user.email, name: user.name, createdAt: user.createdAt, lastLoginAt: user.lastLoginAt };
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
