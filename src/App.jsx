import { PanelRightOpen, Settings as SettingsIcon, Square } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AuthPage } from './components/AuthPage.jsx';
import { Composer } from './components/Composer.jsx';
import { ContextPanel } from './components/ContextPanel.jsx';
import { Messages } from './components/Messages.jsx';
import { Settings } from './components/Settings.jsx';
import { Sidebar } from './components/Sidebar.jsx';
import { api } from './lib/api.js';

export function App() {
  const [user, setUser] = useState(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [sessions, setSessions] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [session, setSession] = useState(null);
  const [settings, setSettings] = useState(null);
  const [bootstrapping, setBootstrapping] = useState(true);
  const [bootstrapError, setBootstrapError] = useState('');
  const [screen, setScreen] = useState('task');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [contextOpen, setContextOpen] = useState(true);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const typingQueues = useRef(new Map());
  const mountedRef = useRef(true);

  const bootstrap = useCallback(async () => {
    mountedRef.current = true;
    setBootstrapping(true);
    setBootstrapError('');
    setError('');
    try {
      const [settingsValue, sessionList] = await Promise.all([api.getSettings(), api.listSessions()]);
      if (!mountedRef.current) return;
      setSettings(settingsValue);
      let list = sessionList;
      let active = list[0];
      if (!active) {
        active = await api.createSession();
        list = [active];
      }
      if (!mountedRef.current) return;
      setSessions(list);
      setActiveId(active.id);
      setSession(active);
    } catch (caught) {
      if (!mountedRef.current) return;
      setBootstrapError(caught.message || String(caught));
    } finally {
      if (mountedRef.current) setBootstrapping(false);
    }
  }, []);

  useEffect(() => {
    return () => {
      mountedRef.current = false;
      clearTypingQueues();
    };
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    api.getCurrentUser()
      .then(({ user: currentUser }) => setUser(currentUser))
      .catch(() => setUser(null))
      .finally(() => setAuthChecked(true));
  }, []);

  useEffect(() => {
    if (!authChecked || !user) return;
    mountedRef.current = true;
    bootstrap();
  }, [authChecked, user, bootstrap]);

  useEffect(() => {
    if (!settings) return;
    document.documentElement.dataset.theme = settings.theme;
  }, [settings]);
  useEffect(() => {
    if (!activeId) return;
    api.getSession(activeId).then(setSession).catch(showError);
  }, [activeId]);
  useEffect(() => {
    if (!activeId || !['running', 'stopping'].includes(session?.runStatus)) return undefined;
    const timer = window.setInterval(() => {
      api.getSession(activeId).then((next) => setSessionIfActive(activeId, next)).catch(showError);
      api.listSessions().then(setSessions).catch(() => undefined);
    }, 1400);
    return () => window.clearInterval(timer);
  }, [activeId, session?.runStatus]);

  const pendingApproval = useMemo(() => session?.messages?.some((message) => message.role === 'approval' && message.status === 'pending'), [session]);
  const taskActive = ['running', 'stopping'].includes(session?.runStatus);
  const queueMode = taskActive || pendingApproval;
  const currentSettings = settings || defaultSettings;
  const currentSession = session || defaultSession;
  const teamAgents = useMemo(() => deriveTeamAgents(currentSession.messages || [], currentSession.runStatus), [currentSession.messages, currentSession.runStatus]);

  async function refreshSessions(id = activeId) {
    const list = await api.listSessions();
    setSessions(list);
    if (id) {
      const nextSession = await api.getSession(id);
      setSessionIfActive(id, nextSession);
    }
  }

  async function createSession() {
    try {
      const next = await api.createSession();
      setSessions((current) => [next, ...current]);
      setActiveId(next.id);
      setSession(next);
      setScreen('task');
    } catch (caught) { showError(caught); }
  }

  async function deleteSession(id) {
    try {
      await api.deleteSession(id);
      const remaining = sessions.filter((item) => item.id !== id);
      if (!remaining.length) return createSession();
      setSessions(remaining);
      if (activeId === id) setActiveId(remaining[0].id);
    } catch (caught) { showError(caught); }
  }

  async function sendMessage(content, files = [], mode = 'queue') {
    setBusy(true);
    setError('');
    const sessionId = activeId;
    try {
      const attachments = files.length ? await api.uploadFiles(sessionId, files) : [];
      const messageContent = buildMessageContent(content, attachments);
      if (queueMode) {
        const next = mode === 'guide'
          ? await api.guideTask(sessionId, messageContent)
          : mode === 'direct'
            ? await api.directTask(sessionId, messageContent)
            : await api.enqueueTask(sessionId, messageContent);
        setSessionIfActive(sessionId, next);
        await refreshSessions(sessionId);
        return true;
      }
      const finalSession = await api.streamMessage(sessionId, messageContent, (event) => applyStreamEvent(sessionId, event));
      if (finalSession) setSessionIfActive(sessionId, finalSession);
      await refreshSessions(sessionId);
      return true;
    } catch (caught) { showError(caught); }
    finally { setBusy(false); }
    return false;
  }

  async function resolveApproval(approvalId, decision) {
    setBusy(true);
    setError('');
    const sessionId = activeId;
    try {
      const finalSession = await api.streamApproval(sessionId, approvalId, decision, (event) => applyStreamEvent(sessionId, event));
      if (finalSession) setSessionIfActive(sessionId, finalSession);
      await refreshSessions(sessionId);
    } catch (caught) { showError(caught); }
    finally { setBusy(false); }
  }

  async function saveSettings(draft) {
    setBusy(true);
    setError('');
    try {
      const saved = await api.updateSettings(draft);
      setSettings(saved);
      setScreen('task');
    } catch (caught) { showError(caught); }
    finally { setBusy(false); }
  }

  async function submitAuth({ mode, name, email, password }) {
    setAuthBusy(true);
    setAuthError('');
    try {
      const result = mode === 'register'
        ? await api.register({ name, email, password })
        : await api.login({ email, password });
      setUser(result.user);
      setSessions([]);
      setActiveId(null);
      setSession(null);
      setSettings(null);
      setScreen('task');
    } catch (caught) {
      setAuthError(caught.message || String(caught));
    } finally {
      setAuthBusy(false);
    }
  }

  async function logout() {
    setBusy(true);
    setError('');
    try {
      await api.logout();
    } catch {
      // Clearing local UI state is still correct if the server session already expired.
    } finally {
      clearTypingQueues();
      setUser(null);
      setSessions([]);
      setActiveId(null);
      setSession(null);
      setSettings(null);
      setScreen('task');
      setBusy(false);
    }
  }

  async function stopTask() {
    if (!activeId) return;
    setError('');
    try {
      const next = await api.stopSession(activeId);
      setSessionIfActive(activeId, next);
      await refreshSessions(activeId);
    } catch (caught) { showError(caught); }
  }

  async function updateQueueItem(taskId, content) {
    if (!activeId) return;
    setError('');
    try {
      const next = await api.updateQueuedTask(activeId, taskId, content);
      setSessionIfActive(activeId, next);
      await refreshSessions(activeId);
    } catch (caught) { showError(caught); }
  }

  async function deleteQueueItem(taskId) {
    if (!activeId) return;
    setError('');
    try {
      const next = await api.deleteQueuedTask(activeId, taskId);
      setSessionIfActive(activeId, next);
      await refreshSessions(activeId);
    } catch (caught) { showError(caught); }
  }

  async function moveQueueItem(taskId, direction) {
    if (!activeId) return;
    setError('');
    try {
      const next = await api.moveQueuedTask(activeId, taskId, direction);
      setSessionIfActive(activeId, next);
      await refreshSessions(activeId);
    } catch (caught) { showError(caught); }
  }

  function showError(caught) { setError(caught.message || String(caught)); }

  function applyStreamEvent(sessionId, event) {
    if (event.type === 'snapshot' || event.type === 'done') {
      clearTypingQueues();
      if (event.data) setSessionIfActive(sessionId, event.data);
      return;
    }
    if (event.type === 'assistant_start') {
      updateActiveSession(sessionId, (current) => ({
        ...current,
        messages: [...(current.messages || []), {
          id: event.data.id,
          role: 'assistant',
          content: '',
          streaming: true,
          createdAt: new Date().toISOString(),
        }],
      }));
      return;
    }
    if (event.type === 'delta') {
      queueTypewriterDelta(sessionId, event.data.id, event.data.content || '');
      return;
    }
    if (event.type === 'assistant_done') {
      updateActiveSession(sessionId, (current) => ({
        ...current,
        messages: (current.messages || []).map((message) => (
          message.id === event.data.id ? { ...message, streaming: false } : message
        )),
      }));
      return;
    }
    if (event.type === 'error') showError(event.data?.error || '流式响应失败');
  }

  function queueTypewriterDelta(sessionId, messageId, text) {
    if (!text) return;
    const key = `${sessionId}:${messageId}`;
    const queues = typingQueues.current;
    let queue = queues.get(key);
    if (!queue) {
      queue = { sessionId, messageId, pending: '', timer: null };
      queues.set(key, queue);
    }
    queue.pending += text;
    if (queue.timer) return;
    queue.timer = window.setInterval(() => {
      const currentQueue = queues.get(key);
      if (!currentQueue) return;
      const chunk = currentQueue.pending.slice(0, currentQueue.pending.startsWith('\n') ? 1 : 2);
      currentQueue.pending = currentQueue.pending.slice(chunk.length);
      appendStreamingText(currentQueue.sessionId, currentQueue.messageId, chunk);
      if (!currentQueue.pending) {
        window.clearInterval(currentQueue.timer);
        queues.delete(key);
      }
    }, 18);
  }

  function appendStreamingText(sessionId, messageId, text) {
    updateActiveSession(sessionId, (current) => {
      const messages = [...(current.messages || [])];
      const index = messages.findIndex((message) => message.id === messageId);
      if (index === -1) {
        messages.push({ id: messageId, role: 'assistant', content: text, streaming: true, createdAt: new Date().toISOString() });
      } else {
        messages[index] = { ...messages[index], content: `${messages[index].content || ''}${text}`, streaming: true };
      }
      return { ...current, messages };
    });
  }

  function clearTypingQueues() {
    for (const queue of typingQueues.current.values()) {
      if (queue.timer) window.clearInterval(queue.timer);
    }
    typingQueues.current.clear();
  }

  function setSessionIfActive(sessionId, nextSession) {
    setSession((current) => (current?.id === sessionId ? nextSession : current));
  }

  function updateActiveSession(sessionId, updater) {
    setSession((current) => {
      if (!current || current.id !== sessionId) return current;
      return updater(current);
    });
  }

  if (!authChecked) {
    return <div className="loading-screen">正在检查登录状态</div>;
  }

  if (!user) {
    return <AuthPage onSubmit={submitAuth} busy={authBusy} error={authError} />;
  }

  if (screen === 'settings') {
    return <Settings settings={currentSettings} onSave={saveSettings} onClose={() => setScreen('task')} busy={busy} />;
  }

  return (
    <div className={`app-shell ${contextOpen ? 'context-open' : 'context-closed'}`}>
      <Sidebar
        sessions={sessions}
        activeId={activeId}
        onSelect={setActiveId}
        onCreate={createSession}
        onDelete={deleteSession}
        onSettings={() => setScreen('settings')}
        collapsed={sidebarCollapsed}
        onCollapse={() => setSidebarCollapsed((value) => !value)}
        user={user}
        onLogout={logout}
      />
      <main className="task-surface">
        <header className="task-header">
          <div><p>{session ? `当前任务 · ${runStatusLabel(session.runStatus)}` : '正在启动'}</p><h2>{session?.title || 'Cogent'}</h2></div>
          <div className="header-actions">
            {taskActive && <button className="stop-button" onClick={stopTask} disabled={session?.runStatus === 'stopping'}><Square size={14} />{session?.runStatus === 'stopping' ? '停止中' : '停止'}</button>}
            <button className="tool-button" onClick={() => setScreen('settings')}><SettingsIcon size={16} />设置</button>
            <button className="icon-button" onClick={() => setContextOpen((value) => !value)} title="运行上下文"><PanelRightOpen size={17} /></button>
          </div>
        </header>
        <section className="conversation-region">
          {(!settings || !session) && (
            <div className="startup-state startup-inline">
              {bootstrapError ? (
                <>
                  <p className="eyebrow">启动失败</p>
                  <h1>Cogent 无法完成初始化</h1>
                  <p>{bootstrapError}</p>
                </>
              ) : (
                <>
                  <p className="eyebrow">启动中</p>
                  <h1>正在连接本地服务</h1>
                  <p>如果后端响应较慢，这里会在超时后显示错误并允许重试。</p>
                </>
              )}
              <div className="startup-actions">
                <button className="tool-button" onClick={bootstrap} disabled={bootstrapping}>重试启动</button>
              </div>
            </div>
          )}
          {error && <div className="error-banner">{error}</div>}
          <Messages messages={currentSession.messages || []} onApproval={resolveApproval} onStarter={sendMessage} />
        </section>
        <Composer onSubmit={sendMessage} busy={busy && !queueMode} disabled={!settings || !session} model={currentSettings.model} status={queueMode ? 'queueing' : currentSession.runStatus} teamAgents={teamAgents} />
      </main>
      {contextOpen && <ContextPanel
        settings={currentSettings}
        session={currentSession}
        onClose={() => setContextOpen(false)}
        onQueueUpdate={updateQueueItem}
        onQueueDelete={deleteQueueItem}
        onQueueMove={moveQueueItem}
      />}
    </div>
  );
}

function runStatusLabel(value) {
  return {
    idle: '空闲',
    running: '运行中',
    stopping: '停止中',
    stopped: '已停止',
    completed: '已完成',
    failed: '失败',
  }[value] || '空闲';
}

function buildMessageContent(content, attachments) {
  const text = content.trim() || '请查看这些附件。';
  if (!attachments.length) return text;
  const rows = attachments.map((file) => `- ${file.name} (${formatBytes(file.size)}${file.type ? `, ${file.type}` : ''}): ${file.relativePath}`);
  return `${text}\n\n已上传附件（工作区相对路径，可由文件工具读取）：\n${rows.join('\n')}`;
}

function formatBytes(bytes = 0) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

const defaultSettings = {
  workspace: '',
  allowNetwork: true,
  hasApiKey: false,
  approvalMode: 'ask-risky',
  reasoningEffort: 'medium',
  maxSteps: 0,
  model: '',
};

const defaultSession = {
  id: null,
  title: 'Cogent',
  runStatus: 'idle',
  messages: [],
  taskQueue: [],
};

function deriveTeamAgents(messages = [], runStatus = 'idle') {
  const latestRequestIndex = findLastIndex(messages, (message) => message.role === 'tool_request' && message.name === 'team_action');
  if (latestRequestIndex === -1) return [];
  const request = messages[latestRequestIndex];
  const result = messages.slice(latestRequestIndex + 1).find((message) => message.role === 'tool_result' && message.name === 'team_action' && message.callId === request.callId);
  const tasks = Array.isArray(request.arguments?.tasks) ? request.arguments.tasks : [];
  const parsedResult = parseJson(result?.content);
  const workers = Array.isArray(parsedResult?.workers) ? parsedResult.workers : [];
  const artifacts = Array.isArray(parsedResult?.artifacts) ? parsedResult.artifacts : [];
  if (!tasks.length && !workers.length) return [];

  const running = request.status === 'running' || (!result && runStatus === 'running');
  const count = Math.max(tasks.length, workers.length);
  const parallelism = Math.max(1, Math.min(Number(request.arguments?.parallelism) || count, count));
  return Array.from({ length: count }, (_, index) => {
    const task = tasks[index] || {};
    const worker = workers[index] || {};
    const title = worker.title || task.title || `Agent ${index + 1}`;
    const artifact = artifacts[index] || artifacts.find((item) => item?.url && item.url === worker.artifactUrl);
    return {
      id: `${request.callId || 'team'}-${index}`,
      index,
      title,
      prompt: task.prompt || '',
      kind: task.kind || artifact?.kind || 'markdown',
      filename: task.filename || artifact?.filename || '',
      status: worker.status || (result ? 'completed' : running && index < parallelism ? 'running' : request.status || 'queued'),
      summary: worker.summary || (running ? '正在执行分配的子任务' : '等待团队结果'),
      artifactUrl: worker.artifactUrl || artifact?.url || '',
      objective: request.arguments?.objective || parsedResult?.objective || '',
      teamRunId: parsedResult?.teamRunId || '',
    };
  });
}

function findLastIndex(items, predicate) {
  for (let index = items.length - 1; index >= 0; index -= 1) {
    if (predicate(items[index], index)) return index;
  }
  return -1;
}

function parseJson(value) {
  if (!value) return null;
  try { return JSON.parse(value); } catch { return null; }
}
