const defaultTimeoutMs = 15000;

async function request(path, options = {}) {
  const { timeoutMs = defaultTimeoutMs, signal, headers, ...rest } = options;
  const controller = timeoutMs ? new AbortController() : null;
  const timeoutId = controller ? window.setTimeout(() => controller.abort(new DOMException('Request timed out', 'AbortError')), timeoutMs) : null;
  try {
    const response = await fetch(`/api${path}`, {
      headers: { 'Content-Type': 'application/json', ...headers },
      signal: signal || controller?.signal,
      ...rest,
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body.error || `Request failed: ${response.status}`);
    }
    if (response.status === 204) return undefined;
    return response.json();
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw new Error('请求超时，请稍后重试');
    }
    throw error;
  } finally {
    if (timeoutId) window.clearTimeout(timeoutId);
  }
}

async function streamRequest(path, options = {}, onEvent) {
  const { timeoutMs = defaultTimeoutMs, signal, headers, ...rest } = options;
  const controller = timeoutMs ? new AbortController() : null;
  const timeoutId = controller ? window.setTimeout(() => controller.abort(new DOMException('Request timed out', 'AbortError')), timeoutMs) : null;
  let response;
  try {
    response = await fetch(`/api${path}`, {
      headers: { 'Content-Type': 'application/json', ...headers },
      signal: signal || controller?.signal,
      ...rest,
    });
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw new Error('请求超时，请稍后重试');
    }
    throw error;
  } finally {
    if (timeoutId) window.clearTimeout(timeoutId);
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || `Request failed: ${response.status}`);
  }
  if (!response.body) throw new Error('当前浏览器不支持流式响应');

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finalSession = null;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const events = buffer.split('\n\n');
    buffer = events.pop() || '';
    for (const raw of events) {
      const event = parseEvent(raw);
      if (!event) continue;
      if (event.type === 'done') finalSession = event.data;
      onEvent?.(event);
      if (event.type === 'error') throw new Error(event.data?.error || '流式响应失败');
    }
  }

  if (buffer.trim()) {
    const event = parseEvent(buffer);
    if (event) {
      if (event.type === 'done') finalSession = event.data;
      onEvent?.(event);
    }
  }

  return finalSession;
}

function parseEvent(raw) {
  const lines = raw.split('\n');
  const type = lines.find((line) => line.startsWith('event:'))?.slice(6).trim() || 'message';
  const data = lines.filter((line) => line.startsWith('data:')).map((line) => line.slice(5).trimStart()).join('\n');
  if (!data) return { type, data: null };
  return { type, data: JSON.parse(data) };
}

async function filesToPayload(files) {
  return Promise.all(files.map(async (file) => ({
    name: file.name,
    path: file.webkitRelativePath || file.name,
    type: file.type,
    size: file.size,
    lastModified: file.lastModified,
    contentBase64: await readFileAsBase64(file),
  })));
}

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('load', () => resolve(String(reader.result || '').split(',')[1] || ''));
    reader.addEventListener('error', () => reject(reader.error || new Error(`读取 ${file.name} 失败`)));
    reader.readAsDataURL(file);
  });
}

export const api = {
  getCurrentUser: () => request('/auth/me'),
  register: ({ name, email, password }) => request('/auth/register', { method: 'POST', body: JSON.stringify({ name, email, password }) }),
  login: ({ email, password }) => request('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }),
  logout: () => request('/auth/logout', { method: 'POST', body: '{}' }),
  getSettings: () => request('/settings'),
  updateSettings: (settings) => request('/settings', { method: 'PUT', body: JSON.stringify(settings) }),
  listSkills: () => request('/skills'),
  createSkill: (skill) => request('/skills', { method: 'POST', body: JSON.stringify(skill) }),
  importSkill: async ({ name, files, overwrite }) => request('/skills/import', {
    method: 'POST',
    body: JSON.stringify({ name, overwrite, files: await filesToPayload(files) }),
  }),
  getSkill: (name) => request(`/skills/${encodeURIComponent(name)}`),
  updateSkill: (name, content) => request(`/skills/${encodeURIComponent(name)}`, { method: 'PUT', body: JSON.stringify({ content }) }),
  deleteSkill: (name) => request(`/skills/${encodeURIComponent(name)}`, { method: 'DELETE' }),
  listSessions: () => request('/sessions'),
  createSession: () => request('/sessions', { method: 'POST', body: '{}' }),
  getSession: (id) => request(`/sessions/${id}`),
  deleteSession: (id) => request(`/sessions/${id}`, { method: 'DELETE' }),
  uploadFiles: async (id, files) => request(`/sessions/${id}/files`, {
    method: 'POST',
    body: JSON.stringify({ files: await filesToPayload(files) }),
  }),
  sendMessage: (id, content) => request(`/sessions/${id}/messages`, { method: 'POST', body: JSON.stringify({ content }) }),
  streamMessage: (id, content, onEvent) => streamRequest(`/sessions/${id}/messages/stream`, {
    method: 'POST',
    body: JSON.stringify({ content }),
  }, onEvent),
  enqueueTask: (id, content) => request(`/sessions/${id}/queue`, { method: 'POST', body: JSON.stringify({ content }) }),
  guideTask: (id, content) => request(`/sessions/${id}/guide`, { method: 'POST', body: JSON.stringify({ content }) }),
  directTask: (id, content) => request(`/sessions/${id}/direct`, { method: 'POST', body: JSON.stringify({ content }) }),
  updateQueuedTask: (id, taskId, content) => request(`/sessions/${id}/queue/${taskId}`, { method: 'PUT', body: JSON.stringify({ content }) }),
  moveQueuedTask: (id, taskId, direction) => request(`/sessions/${id}/queue/${taskId}/move`, { method: 'POST', body: JSON.stringify({ direction }) }),
  deleteQueuedTask: (id, taskId) => request(`/sessions/${id}/queue/${taskId}`, { method: 'DELETE' }),
  resolveApproval: (sessionId, approvalId, decision) => request(`/sessions/${sessionId}/approvals/${approvalId}`, {
    method: 'POST', body: JSON.stringify({ decision }),
  }),
  streamApproval: (sessionId, approvalId, decision, onEvent) => streamRequest(`/sessions/${sessionId}/approvals/${approvalId}/stream`, {
    method: 'POST',
    body: JSON.stringify({ decision }),
  }, onEvent),
  stopSession: (id) => request(`/sessions/${id}/stop`, { method: 'POST', body: '{}' }),
};
