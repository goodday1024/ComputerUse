import OpenAI from 'openai';
import { spawn } from 'node:child_process';
import { addMessage, enqueueTask, getApiKey, getSession, getSettings, persistStore, shiftQueuedTask, updateQueuedTask, deleteQueuedTask, moveQueuedTask, updateSessionRun, updateToolRequest } from './store.js';
import { executeTool, getEnabledToolDefinitions, isRiskyTool, toolSummary } from './tools.js';

const systemPrompt = `You are Operator Studio, a local computer-use coding and browser agent.
You can inspect files, run commands, control a browser, and use desktop automation tools.
Prefer small, inspectable steps. Explain results in Chinese when the user speaks Chinese.
For browser work, call browser_action inspect after page changes and prefer selectors returned in snapshot.links, snapshot.forms, and snapshot.buttons.
For physical desktop work, use computer_action inspect first. It returns the screenshot, screen dimensions, Retina scale factor, and likely UI targets. Click with macOS point coordinates, not raw image pixels; if you infer from screenshot pixels, divide by scaleFactor. Use small actions, avoid guessing, and call inspect again after each mouse/keyboard action to confirm the UI changed as intended. Do not rely on any app-specific API when the user asks for direct computer control.
When a desktop app is opened for a user task, do not stop at launch. Inspect or screenshot the new window, identify the relevant in-app controls, then continue with the task inside that app until the request is complete.
For app workflows in general, the usual sequence is: open the app, inspect the window, locate the target by search/menu/toolbar/sidebar, complete the action, verify the result, and only then respond. If the interface is ambiguous, inspect again and keep going rather than ending the task.
For messaging or chat workflows in any app, search the recipient/contact/thread, open the conversation, draft the message in the input box, verify the right conversation is active, and send.
When the user asks for multiple deliverables or distinct outputs, prefer a team workflow: break the work into parallel subtasks, assign one worker per deliverable, and return each deliverable as its own artifact card.
Use generate_image when the user asks to create or render an image asset.
When a task matches a specialized Codex Skill, use skill_action list/read first, then follow that skill's instructions. Read only the relevant skill resources with skill_action read_resource.
Save tokens: prefer search/list summaries over full file reads, request only the needed slices, and avoid repeating large tool output back to the user.
Never claim you completed an action until the relevant tool result confirms it.`;

const runningTasks = new Map();
const keepAwakeTasks = new Map();

export async function runAgent(sessionId, userMessage) {
  return withRun(sessionId, undefined, async (run) => {
    await addMessage(sessionId, { role: 'user', content: userMessage });
    await continueAgent(sessionId, undefined, run);
    return drainQueuedTasks(sessionId, undefined, run);
  });
}

export async function runAgentStream(sessionId, userMessage, emit) {
  return withRun(sessionId, emit, async (run) => {
    const session = await addMessage(sessionId, { role: 'user', content: userMessage });
    await emit('snapshot', session);
    await continueAgentStream(sessionId, emit, run);
    return drainQueuedTasks(sessionId, emit, run);
  });
}

export async function continueAgent(sessionId, emit, existingRun) {
  const execute = (run) => continueAgentLoop(sessionId, emit, run);
  if (existingRun) return execute(existingRun);
  return withRun(sessionId, emit, execute);
}

async function continueAgentLoop(sessionId, emit, run) {
  let session = getSession(sessionId);
  if (!session) throw new Error('Session not found');
  const settings = getSettings({ includeSecret: true });

  const pending = session.messages.find((message) => message.role === 'approval' && message.status === 'pending');
  if (pending) return session;

  if (!getApiKey()) {
    await addMessage(sessionId, demoAssistantMessage(session.messages));
    return getSession(sessionId);
  }

  let steps = 0;
  while (steps < settings.maxSteps) {
    assertNotStopped(sessionId, run);
    steps += 1;
    const response = await createResponse(session, settings, run);
    const message = response.choices?.[0]?.message || {};
    const functionCalls = message.tool_calls || [];
    const text = (message.content || '').trim();

    if (text) await addMessage(sessionId, { role: 'assistant', content: text });

    if (!functionCalls.length) return getSession(sessionId);

    for (const call of functionCalls) {
      const args = parseArgs(call.function?.arguments);
      const request = {
        role: 'tool_request',
        callId: call.id,
        name: call.function?.name,
        arguments: args,
        summary: toolSummary(call.function?.name, args),
      };
      await addMessage(sessionId, request);
      const needsApproval = settings.approvalMode === 'ask-always'
        || (settings.approvalMode === 'ask-risky' && isRiskyTool(request.name, args));

      if (needsApproval) {
        await addMessage(sessionId, { role: 'approval', status: 'pending', callId: request.callId, name: request.name, arguments: args, summary: request.summary });
        return getSession(sessionId);
      }
      await executeAndRecord(sessionId, request.callId, request.name, args, settings, emit, run);
    }
    session = getSession(sessionId);
  }

  await addMessage(sessionId, { role: 'assistant', content: `已达到最大步骤数 ${settings.maxSteps}。你可以提高设置里的步骤上限后继续。` });
  return getSession(sessionId);
}

export async function continueAgentStream(sessionId, emit, existingRun) {
  const execute = (run) => continueAgentStreamLoop(sessionId, emit, run);
  if (existingRun) return execute(existingRun);
  return withRun(sessionId, emit, execute);
}

async function continueAgentStreamLoop(sessionId, emit, run) {
  let session = getSession(sessionId);
  if (!session) throw new Error('Session not found');
  const settings = getSettings({ includeSecret: true });

  const pending = session.messages.find((message) => message.role === 'approval' && message.status === 'pending');
  if (pending) {
    await emit('snapshot', session);
    return session;
  }

  if (!getApiKey()) {
    const message = demoAssistantMessage(session.messages);
    await streamDemoMessage(message.content, emit);
    const next = await addMessage(sessionId, message);
    await emit('snapshot', next);
    return next;
  }

  let steps = 0;
  while (steps < settings.maxSteps) {
    assertNotStopped(sessionId, run);
    steps += 1;
    const response = await createResponseStream(session, settings, emit, run);
    const text = response.content.trim();

    if (text) {
      session = await addMessage(sessionId, { role: 'assistant', content: text });
      await emit('snapshot', session);
    }

    if (!response.toolCalls.length) return getSession(sessionId);

    for (const call of response.toolCalls) {
      const args = parseArgs(call.function?.arguments);
      const request = {
        role: 'tool_request',
        callId: call.id,
        name: call.function?.name,
        arguments: args,
        summary: toolSummary(call.function?.name, args),
      };
      session = await addMessage(sessionId, request);
      await emit('snapshot', session);
      const needsApproval = settings.approvalMode === 'ask-always'
        || (settings.approvalMode === 'ask-risky' && isRiskyTool(request.name, args));

      if (needsApproval) {
        session = await addMessage(sessionId, { role: 'approval', status: 'pending', callId: request.callId, name: request.name, arguments: args, summary: request.summary });
        await emit('snapshot', session);
        return session;
      }
      await executeAndRecord(sessionId, request.callId, request.name, args, settings, emit, run);
      session = getSession(sessionId);
      await emit('snapshot', session);
    }
    session = getSession(sessionId);
  }

  const final = await addMessage(sessionId, { role: 'assistant', content: `已达到最大步骤数 ${settings.maxSteps}。你可以提高设置里的步骤上限后继续。` });
  await emit('snapshot', final);
  return final;
}

export async function resolveApproval(sessionId, approvalId, decision) {
  return withRun(sessionId, undefined, async (run) => {
    const session = getSession(sessionId);
    if (!session) throw new Error('Session not found');
    const approval = session.messages.find((message) => message.id === approvalId && message.role === 'approval');
    if (!approval) throw new Error('Approval request not found');
    approval.status = decision;
    approval.resolvedAt = new Date().toISOString();
    await persistStore();

    if (decision === 'approved') {
      await executeAndRecord(sessionId, approval.callId, approval.name, approval.arguments, getSettings({ includeSecret: true }), undefined, run);
      await continueAgent(sessionId, undefined, run);
      return drainQueuedTasks(sessionId, undefined, run);
    }
    await addMessage(sessionId, {
      role: 'tool_result',
      callId: approval.callId,
      name: approval.name,
      content: JSON.stringify({ denied: true, reason: 'User denied approval' }),
    });
    await continueAgent(sessionId, undefined, run);
    return drainQueuedTasks(sessionId, undefined, run);
  });
}

export async function resolveApprovalStream(sessionId, approvalId, decision, emit) {
  return withRun(sessionId, emit, async (run) => {
    const session = getSession(sessionId);
    if (!session) throw new Error('Session not found');
    const approval = session.messages.find((message) => message.id === approvalId && message.role === 'approval');
    if (!approval) throw new Error('Approval request not found');
    approval.status = decision;
    approval.resolvedAt = new Date().toISOString();
    await persistStore();
    await emit('snapshot', session);

    if (decision === 'approved') {
      await executeAndRecord(sessionId, approval.callId, approval.name, approval.arguments, getSettings({ includeSecret: true }), emit, run);
      await emit('snapshot', getSession(sessionId));
      await continueAgentStream(sessionId, emit, run);
      return drainQueuedTasks(sessionId, emit, run);
    }
    await addMessage(sessionId, {
      role: 'tool_result',
      callId: approval.callId,
      name: approval.name,
      content: JSON.stringify({ denied: true, reason: 'User denied approval' }),
    });
    await emit('snapshot', getSession(sessionId));
    await continueAgentStream(sessionId, emit, run);
    return drainQueuedTasks(sessionId, emit, run);
  });
}

export async function stopAgent(sessionId) {
  const run = runningTasks.get(sessionId);
  const session = await updateSessionRun(sessionId, { runStatus: run ? 'stopping' : 'stopped', stopRequested: true, runStoppedAt: new Date().toISOString() });
  if (run) run.controller.abort();
  return session;
}

export async function enqueueAgentTask(sessionId, content) {
  const { session } = await enqueueTask(sessionId, content);
  return session;
}

export async function guideAgent(sessionId, content) {
  const session = await addMessage(sessionId, { role: 'user', content: `【运行中引导】${String(content || '').trim()}` });
  return session;
}

export async function directAgentMessage(sessionId, content) {
  const text = String(content || '').trim();
  if (!text) throw new Error('Message content is required');
  return addMessage(sessionId, { role: 'user', content: text, delivery: 'direct' });
}

export async function updateAgentQueueItem(sessionId, taskId, patch) {
  return updateQueuedTask(sessionId, taskId, patch);
}

export async function deleteAgentQueueItem(sessionId, taskId) {
  return deleteQueuedTask(sessionId, taskId);
}

export async function moveAgentQueueItem(sessionId, taskId, direction) {
  return moveQueuedTask(sessionId, taskId, direction);
}

async function executeAndRecord(sessionId, callId, name, args, settings, emit, run) {
  assertNotStopped(sessionId, run);
  await updateToolRequest(sessionId, callId, { status: 'running', startedAt: new Date().toISOString() });
  if (emit) await emit('snapshot', getSession(sessionId));
  try {
    const result = await executeTool(name, args, settings, { signal: run?.controller.signal });
    await updateToolRequest(sessionId, callId, { status: 'completed', completedAt: new Date().toISOString() });
    await addMessage(sessionId, { role: 'tool_result', callId, name, content: JSON.stringify(result), compactContent: compactToolResult(name, result) });
  } catch (error) {
    if (error.name === 'AbortError' || run?.controller.signal.aborted || getSession(sessionId)?.stopRequested) {
      await updateToolRequest(sessionId, callId, { status: 'failed', completedAt: new Date().toISOString() });
      throw error;
    }
    await updateToolRequest(sessionId, callId, { status: 'failed', completedAt: new Date().toISOString() });
    await addMessage(sessionId, { role: 'tool_result', callId, name, content: JSON.stringify({ error: error.message }), compactContent: JSON.stringify({ error: error.message }) });
  }
  if (emit) await emit('snapshot', getSession(sessionId));
}

async function createResponse(session, settings, run) {
  const client = new OpenAI({ apiKey: getApiKey(), baseURL: process.env.OPENAI_BASE_URL || settings.baseUrl });
  return client.chat.completions.create({
    model: settings.model,
    messages: buildChatMessages(session.messages),
    tools: getEnabledToolDefinitions(settings).map(toChatTool),
    tool_choice: 'auto',
  }, { signal: run?.controller.signal });
}

async function createResponseStream(session, settings, emit, run) {
  const client = new OpenAI({ apiKey: getApiKey(), baseURL: process.env.OPENAI_BASE_URL || settings.baseUrl });
  const stream = await client.chat.completions.create({
    model: settings.model,
    messages: buildChatMessages(session.messages),
    tools: getEnabledToolDefinitions(settings).map(toChatTool),
    tool_choice: 'auto',
    stream: true,
  }, { signal: run?.controller.signal });

  const id = `stream-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  let content = '';
  let started = false;
  const toolCalls = [];

  for await (const chunk of stream) {
    assertNotStopped(session.id, run);
    const delta = chunk.choices?.[0]?.delta || {};
    if (delta.content) {
      if (!started) {
        started = true;
        await emit('assistant_start', { id });
      }
      content += delta.content;
      await emit('delta', { id, content: delta.content });
    }
    for (const toolCall of delta.tool_calls || []) {
      const index = toolCall.index ?? toolCalls.length;
      toolCalls[index] ||= { id: '', type: 'function', function: { name: '', arguments: '' } };
      if (toolCall.id) toolCalls[index].id += toolCall.id;
      if (toolCall.type) toolCalls[index].type = toolCall.type;
      if (toolCall.function?.name) toolCalls[index].function.name += toolCall.function.name;
      if (toolCall.function?.arguments) toolCalls[index].function.arguments += toolCall.function.arguments;
    }
  }

  if (started) await emit('assistant_done', { id });
  return { content, toolCalls: toolCalls.filter((call) => call.id && call.function?.name) };
}

function buildChatMessages(messages) {
  const input = [{ role: 'system', content: systemPrompt }];
  const budgeted = compactHistory(messages);
  const toolResults = new Map(messages
    .filter((message) => message.role === 'tool_result' && message.callId)
    .map((message) => [message.callId, message]));

  for (const message of budgeted) {
    if (message.role === 'user' || message.role === 'assistant') {
      input.push({ role: message.role, content: message.content });
    } else if (message.role === 'tool_request') {
      const toolResult = toolResults.get(message.callId);
      input.push({
        role: 'assistant',
        content: null,
        tool_calls: [{
          id: message.callId,
          type: 'function',
          function: { name: message.name, arguments: JSON.stringify(message.arguments || {}) },
        }],
      });
      input.push({
        role: 'tool',
        tool_call_id: message.callId,
        content: toolResult?.compactContent || compactToolResult(message.name, parseToolContent(toolResult?.content)) || JSON.stringify({ error: 'Tool call was interrupted before a result was recorded' }),
      });
    }
  }
  return input;
}

async function withRun(sessionId, emit, work) {
  if (runningTasks.has(sessionId)) throw new Error('This session already has a running task');
  const controller = new AbortController();
  const run = { controller };
  runningTasks.set(sessionId, run);
  maybeStartKeepAwake(sessionId);
  let finalStatus = 'completed';
  try {
    const started = await updateSessionRun(sessionId, { runStatus: 'running', runStartedAt: new Date().toISOString(), runStoppedAt: null, stopRequested: false });
    if (emit) await emit('snapshot', started);
    const session = await work(run);
    return session;
  } catch (error) {
    if (error.name === 'AbortError' || getSession(sessionId)?.stopRequested) {
      finalStatus = 'stopped';
      await addMessage(sessionId, { role: 'assistant', content: '任务已终止。' });
      return getSession(sessionId);
    }
    finalStatus = 'failed';
    throw error;
  } finally {
    runningTasks.delete(sessionId);
    stopKeepAwake(sessionId);
    const session = getSession(sessionId);
    if (session) {
      const status = session.stopRequested ? 'stopped' : finalStatus;
      await updateSessionRun(sessionId, { runStatus: status, runStoppedAt: new Date().toISOString(), stopRequested: false });
      if (emit) await emit('snapshot', getSession(sessionId));
    }
  }
}

async function drainQueuedTasks(sessionId, emit, run) {
  let session = getSession(sessionId);
  while (!hasPendingApproval(session) && !session?.stopRequested && (session.taskQueue || []).length) {
    assertNotStopped(sessionId, run);
    const shifted = await shiftQueuedTask(sessionId);
    if (!shifted.item) break;
    session = await addMessage(sessionId, { role: 'user', content: shifted.item.content, queuedTaskId: shifted.item.id });
    if (emit) await emit('snapshot', session);
    if (emit) await continueAgentStream(sessionId, emit, run);
    else await continueAgent(sessionId, undefined, run);
    session = getSession(sessionId);
  }
  return getSession(sessionId);
}

function hasPendingApproval(session) {
  return Boolean(session?.messages?.some((message) => message.role === 'approval' && message.status === 'pending'));
}

function assertNotStopped(sessionId, run) {
  if (run?.controller.signal.aborted || getSession(sessionId)?.stopRequested) {
    const error = new Error('Task stopped by user');
    error.name = 'AbortError';
    throw error;
  }
}

function maybeStartKeepAwake(sessionId) {
  const settings = getSettings();
  if (!settings.keepAwakeDuringRun) return;
  if (keepAwakeTasks.has(sessionId)) return;
  const child = spawn('caffeinate', ['-dimsu']);
  child.on('error', () => undefined);
  child.on('close', () => keepAwakeTasks.delete(sessionId));
  keepAwakeTasks.set(sessionId, child);
}

function stopKeepAwake(sessionId) {
  const child = keepAwakeTasks.get(sessionId);
  if (!child) return;
  keepAwakeTasks.delete(sessionId);
  try { child.kill('SIGTERM'); } catch { undefined; }
}

function compactHistory(messages) {
  const conversational = messages.filter((message) => message.role === 'user' || message.role === 'assistant');
  const cutoff = Math.max(0, conversational.length - 12);
  let seenConversations = 0;
  const compacted = [];
  let omitted = 0;
  for (const message of messages) {
    if (message.role === 'user' || message.role === 'assistant') {
      if (seenConversations < cutoff) {
        omitted += 1;
        seenConversations += 1;
        continue;
      }
      seenConversations += 1;
    }
    compacted.push(message);
  }
  if (omitted) {
    compacted.unshift({ role: 'assistant', content: `上下文节省模式：已折叠 ${omitted} 条较早对话；如需细节，请使用文件/搜索工具重新读取事实来源。` });
  }
  return compacted.slice(-80);
}

function compactToolResult(name, value = {}) {
  if (!value || typeof value !== 'object') return String(value || '').slice(0, 1200);
  if (value.error) return JSON.stringify({ error: value.error });
  if (name === 'read_file') return JSON.stringify({ content: String(value.content || '').slice(0, 2400), truncated: value.truncated });
  if (name === 'search_files') return JSON.stringify({ code: value.code, stdout: String(value.stdout || '').split('\n').slice(0, 40).join('\n'), truncated: value.truncated });
  if (name === 'list_files') return JSON.stringify({ entries: (value.entries || []).slice(0, 120), truncated: value.truncated });
  if (name === 'browser_action') return JSON.stringify({ title: value.title, url: value.url, text: String(value.text || '').slice(0, 1600), screenshot: value.screenshot, snapshot: summarizeSnapshot(value.snapshot) });
  if (name === 'computer_action' || name === 'desktop_action') return JSON.stringify({
    code: value.code,
    signal: value.signal,
    stdout: String(value.stdout || '').slice(0, 600),
    stderr: String(value.stderr || '').slice(0, 600),
    screenshot: value.screenshot,
    postActionScreenshot: value.postActionScreenshot,
    screenPoints: value.screenPoints || value.postActionGeometry?.screenPoints,
    imagePixels: value.imagePixels || value.postActionGeometry?.imagePixels,
    scaleFactor: value.scaleFactor || value.postActionGeometry?.scaleFactor,
    observation: String(value.observation || '').slice(0, 1800),
    note: value.note,
  });
  if (name === 'generate_image') return JSON.stringify({ ok: value.ok, path: value.path, image: value.image, bytes: value.bytes, model: value.model, prompt: value.prompt });
  if (name === 'team_action') return JSON.stringify({
    ok: value.ok,
    objective: value.objective,
    teamRunId: value.teamRunId,
    artifacts: (value.artifacts || []).map((artifact) => ({
      title: artifact.title,
      kind: artifact.kind,
      url: artifact.url,
      summary: artifact.summary,
      openLabel: artifact.openLabel,
    })),
    workers: (value.workers || []).map((worker) => ({
      title: worker.title,
      status: worker.status,
      summary: worker.summary,
      artifactUrl: worker.artifactUrl,
    })),
  });
  if (name === 'skill_action') return JSON.stringify({ skills: value.skills, name: value.name, description: value.description, path: value.path, content: String(value.content || '').slice(0, 2400), truncated: value.truncated });
  return JSON.stringify(value).slice(0, 1800);
}

function summarizeSnapshot(snapshot = {}) {
  return {
    links: (snapshot.links || []).slice(0, 8),
    forms: (snapshot.forms || []).slice(0, 4),
    buttons: (snapshot.buttons || []).slice(0, 12),
  };
}

function parseToolContent(content) {
  if (!content) return undefined;
  try { return JSON.parse(content); } catch { return { text: String(content) }; }
}

async function streamDemoMessage(content, emit) {
  const id = `demo-${Date.now()}`;
  await emit('assistant_start', { id });
  for (const chunk of content.match(/.{1,16}/gs) || [content]) {
    await emit('delta', { id, content: chunk });
    await new Promise((resolve) => setTimeout(resolve, 18));
  }
  await emit('assistant_done', { id });
}

function toChatTool(tool) {
  return {
    type: 'function',
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters,
    },
  };
}

function parseArgs(value) {
  if (!value) return {};
  if (typeof value === 'object') return value;
  return JSON.parse(value);
}

function demoAssistantMessage(messages) {
  const latest = [...messages].reverse().find((message) => message.role === 'user')?.content || '';
  return {
    role: 'assistant',
    content: `当前未配置 API Key，所以我先运行在演示模式。\n\n我已经收到任务：${latest}\n\n你可以在“设置”里填入 OpenAI API Key、模型、工作区和审批策略。配置完成后，我就能通过工具读取文件、运行命令、控制浏览器或执行桌面自动化。`,
  };
}
