import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import OpenAI from 'openai';
import { runBrowserAction } from './browser.js';
import { getApiKey } from './store.js';

const baseToolDefinitions = [
  {
    type: 'function',
    name: 'run_command',
    description: 'Run a shell command inside the configured workspace and return its output.',
    parameters: {
      type: 'object',
      properties: {
        command: { type: 'string', description: 'Shell command to execute.' },
        timeout_ms: { type: 'integer', minimum: 100, maximum: 120000 },
      },
      required: ['command'],
      additionalProperties: false,
    },
  },
  {
    type: 'function',
    name: 'list_files',
    description: 'List files and directories inside the configured workspace.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Directory path relative to the workspace.' },
        recursive: { type: 'boolean' },
        limit: { type: 'integer', minimum: 1, maximum: 1000 },
      },
      required: [],
      additionalProperties: false,
    },
  },
  {
    type: 'function',
    name: 'read_file',
    description: 'Read a UTF-8 text file from the configured workspace.',
    parameters: {
      type: 'object',
      properties: { path: { type: 'string' } },
      required: ['path'],
      additionalProperties: false,
    },
  },
  {
    type: 'function',
    name: 'search_files',
    description: 'Search text in workspace files using ripgrep-compatible behavior.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        path: { type: 'string' },
        case_sensitive: { type: 'boolean' },
        limit: { type: 'integer', minimum: 1, maximum: 500 },
      },
      required: ['query'],
      additionalProperties: false,
    },
  },
  {
    type: 'function',
    name: 'write_file',
    description: 'Write a complete UTF-8 text file inside the configured workspace.',
    parameters: {
      type: 'object',
      properties: { path: { type: 'string' }, content: { type: 'string' } },
      required: ['path', 'content'],
      additionalProperties: false,
    },
  },
  {
    type: 'function',
    name: 'append_file',
    description: 'Append UTF-8 text to a file inside the configured workspace.',
    parameters: {
      type: 'object',
      properties: { path: { type: 'string' }, content: { type: 'string' } },
      required: ['path', 'content'],
      additionalProperties: false,
    },
  },
  {
    type: 'function',
    name: 'browser_action',
    description: 'Control a Playwright browser. Use inspect after navigation or interaction to retrieve page text plus structured links/forms/buttons with stable selector suggestions. Navigation is constrained by browser network settings and the domain allowlist.',
    parameters: {
      type: 'object',
      properties: {
        command: { type: 'string', enum: ['navigate', 'click', 'type', 'press', 'wait', 'inspect', 'screenshot', 'select', 'evaluate', 'set_viewport'] },
        url: { type: 'string' },
        selector: { type: 'string', description: 'CSS selector. Prefer selectors returned by snapshot.links/forms/buttons.' },
        value: { type: 'string', description: 'Text to type, select option value, or wait duration in milliseconds.' },
        values: { type: 'array', items: { type: 'string' }, description: 'Multiple option values for select controls.' },
        key: { type: 'string' },
        script: { type: 'string', description: 'Short JavaScript expression or function body for evaluate. Return JSON-serializable data.' },
        viewportWidth: { type: 'integer', minimum: 320, maximum: 3840, description: 'Optional viewport width for this browser action.' },
        viewportHeight: { type: 'integer', minimum: 320, maximum: 2400, description: 'Optional viewport height for this browser action.' },
      },
      required: ['command'],
      additionalProperties: false,
    },
  },
  {
    type: 'function',
    name: 'computer_action',
    description: 'Control the physical macOS desktop using screenshots, visual inspection, coordinate-based mouse actions, scrolling, and keyboard input. This does not rely on any app API. Use inspect or screenshot before acting, click using macOS point coordinates, then inspect again after the action.',
    parameters: {
      type: 'object',
      properties: {
        command: { type: 'string', enum: ['screenshot', 'inspect', 'click', 'double_click', 'right_click', 'drag', 'scroll', 'key', 'type_text', 'wait'] },
        x: { type: 'integer' },
        y: { type: 'integer' },
        to_x: { type: 'integer' },
        to_y: { type: 'integer' },
        region_x: { type: 'integer', description: 'For inspect: optional region x in screen points.' },
        region_y: { type: 'integer', description: 'For inspect: optional region y in screen points.' },
        region_width: { type: 'integer', description: 'For inspect: optional region width in screen points.' },
        region_height: { type: 'integer', description: 'For inspect: optional region height in screen points.' },
        delta_x: { type: 'integer' },
        delta_y: { type: 'integer' },
        duration_ms: { type: 'integer', minimum: 50, maximum: 10000, description: 'For wait: duration in milliseconds.' },
        key: { type: 'string', description: 'Keyboard shortcut such as Return, Tab, Escape, Cmd+L, Cmd+C, Shift+Tab.' },
        text: { type: 'string', description: 'Text to type at the current cursor/focus.' },
        objective: { type: 'string', description: 'For inspect: what UI target or state to locate on the current screen.' },
        coordinate_space: { type: 'string', enum: ['screen_points', 'image_pixels'], description: 'Mouse coordinate space. Default screen_points. If using screenshot pixel coordinates, set image_pixels so the tool converts Retina pixels to macOS points.' },
        scale_factor: { type: 'number', description: 'Retina scale factor from the latest screenshot/inspect result. Required for accurate coordinate_space=image_pixels conversion; defaults to 2.' },
      },
      required: ['command'],
      additionalProperties: false,
    },
  },
  {
    type: 'function',
    name: 'desktop_action',
    description: 'Use macOS desktop automation for screenshots, app control, mouse, keyboard, and accessibility actions.',
    parameters: {
      type: 'object',
      properties: {
        command: { type: 'string', enum: ['screenshot', 'open_app', 'click', 'double_click', 'right_click', 'drag', 'scroll', 'keystroke', 'type_text', 'apple_script'] },
        app_name: { type: 'string' },
        key: { type: 'string' },
        text: { type: 'string' },
        script: { type: 'string' },
        x: { type: 'integer' },
        y: { type: 'integer' },
        to_x: { type: 'integer' },
        to_y: { type: 'integer' },
        delta_x: { type: 'integer' },
        delta_y: { type: 'integer' },
      },
      required: ['command'],
      additionalProperties: false,
    },
  },
  {
    type: 'function',
    name: 'team_action',
    description: 'Spawn a small team of parallel sub-agents to complete multiple independent deliverables and return clickable artifacts for each result.',
    parameters: {
      type: 'object',
      properties: {
        objective: { type: 'string', description: 'Overall goal for the team.' },
        shared_context: { type: 'string', description: 'Shared context passed to every worker.' },
        parallelism: { type: 'integer', minimum: 1, maximum: 8, description: 'Maximum worker concurrency.' },
        tasks: {
          type: 'array',
          minItems: 1,
          maxItems: 8,
          items: {
            type: 'object',
            properties: {
              title: { type: 'string', description: 'Short task title.' },
              prompt: { type: 'string', description: 'Specific instructions for this worker.' },
              kind: { type: 'string', enum: ['markdown', 'text', 'json'], description: 'Artifact format to produce.' },
              filename: { type: 'string', description: 'Optional filename for the artifact.' },
            },
            required: ['title', 'prompt'],
            additionalProperties: false,
          },
        },
      },
      required: ['objective', 'tasks'],
      additionalProperties: false,
    },
  },
  {
    type: 'function',
    name: 'skill_action',
    description: 'Discover and read local Codex Skills. Use list to find relevant skills, read to load SKILL.md instructions, and read_resource to load a file inside that skill directory. All access is restricted to ~/.codex/skills.',
    parameters: {
      type: 'object',
      properties: {
        command: { type: 'string', enum: ['list', 'read', 'read_resource'] },
        name: { type: 'string', description: 'Skill name from list, such as frontend-design or webapp-testing.' },
        path: { type: 'string', description: 'Relative path inside the skill directory for read_resource.' },
        include_system: { type: 'boolean', description: 'Include .system skills when listing.' },
        max_chars: { type: 'integer', minimum: 1000, maximum: 30000 },
      },
      required: ['command'],
      additionalProperties: false,
    },
  },
  {
    type: 'function',
    name: 'generate_image',
    description: 'Generate an image from a text prompt and save it into the workspace. Return a local URL and workspace-relative path.',
    parameters: {
      type: 'object',
      properties: {
        prompt: { type: 'string' },
        size: { type: 'string', enum: ['1024x1024', '1024x1536', '1536x1024'] },
        quality: { type: 'string', enum: ['low', 'medium', 'high', 'auto'] },
        output_filename: { type: 'string', description: 'Optional filename ending in .png inside generated-images.' },
      },
      required: ['prompt'],
      additionalProperties: false,
    },
  },
];

const toolCategories = {
  run_command: 'terminal',
  list_files: 'filesystem',
  read_file: 'filesystem',
  search_files: 'filesystem',
  write_file: 'filesystem',
  append_file: 'filesystem',
  browser_action: 'browser',
  computer_action: 'desktop',
  desktop_action: 'desktop',
  generate_image: 'image',
  skill_action: 'skills',
};

export const toolDefinitions = baseToolDefinitions;

export function getEnabledToolDefinitions(settings) {
  return baseToolDefinitions.filter((tool) => isCapabilityEnabled(tool.name, settings));
}

function resolveWorkspacePath(inputPath, workspace) {
  const root = path.resolve(workspace);
  const resolved = path.resolve(root, inputPath);
  if (resolved !== root && !resolved.startsWith(`${root}${path.sep}`)) {
    throw new Error('Path escapes the configured workspace');
  }
  return resolved;
}

export function isRiskyTool(name, args) {
  if (name === 'write_file') return true;
  if (name === 'append_file') return true;
  if (name === 'browser_action') return ['click', 'type', 'press', 'select', 'evaluate', 'set_viewport'].includes(args.command);
  if (name === 'computer_action') return ['click', 'double_click', 'right_click', 'drag', 'scroll', 'key', 'type_text'].includes(args.command);
  if (name === 'desktop_action') return ['open_app', 'click', 'double_click', 'right_click', 'drag', 'scroll', 'keystroke', 'type_text', 'apple_script'].includes(args.command);
  if (name === 'generate_image') return true;
  if (name === 'team_action') return false;
  if (name === 'run_command') {
    return /(^|\s)(rm|sudo|chmod|chown|kill|pkill|git\s+(push|reset|clean|checkout)|npm\s+publish|curl|wget|osascript|open)(\s|$)/i.test(args.command);
  }
  return false;
}

export function toolSummary(name, args) {
  if (name === 'run_command') return `运行命令：${args.command}`;
  if (name === 'list_files') return `列出文件：${args.path || '.'}`;
  if (name === 'read_file') return `读取文件：${args.path}`;
  if (name === 'search_files') return `搜索文件：${args.query}`;
  if (name === 'write_file') return `写入文件：${args.path}`;
  if (name === 'append_file') return `追加文件：${args.path}`;
  if (name === 'browser_action') return `浏览器 ${args.command}：${args.url || args.selector || args.key || ''}`;
  if (name === 'computer_action') return `电脑 ${args.command}：${args.key || args.text || coordinateSummary(args)}`;
  if (name === 'desktop_action') return `桌面 ${args.command}：${args.app_name || args.key || args.text || coordinateSummary(args)}`;
  if (name === 'team_action') return `团队并行任务：${Number.isFinite(args.tasks?.length) ? args.tasks.length : (args.tasks || []).length || 0} 个子任务`;
  if (name === 'generate_image') return `生成图片：${String(args.prompt || '').slice(0, 48)}`;
  if (name === 'skill_action') return `Skill ${args.command}：${args.name || ''}${args.path ? `/${args.path}` : ''}`;
  return name;
}

export async function executeTool(name, args, settings, options = {}) {
  ensureCapability(name, settings);
  if (name === 'list_files') return listFiles(args, settings);
  if (name === 'read_file') {
    const content = await fs.readFile(resolveWorkspacePath(args.path, settings.workspace), 'utf8');
    const limit = settings.maxOutputChars || 30000;
    return { content: content.slice(0, limit), truncated: content.length > limit };
  }
  if (name === 'search_files') return searchFiles(args, settings);
  if (name === 'append_file') {
    const filePath = resolveWorkspacePath(args.path, settings.workspace);
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.appendFile(filePath, args.content, 'utf8');
    return { ok: true, path: filePath, bytes: Buffer.byteLength(args.content) };
  }
  if (name === 'write_file') {
    const filePath = resolveWorkspacePath(args.path, settings.workspace);
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, args.content, 'utf8');
    return { ok: true, path: filePath, bytes: Buffer.byteLength(args.content) };
  }
  if (name === 'run_command') return runCommand(args, settings);
  if (name === 'browser_action') return runBrowserAction(args, settings);
  if (name === 'computer_action') return runComputerAction(args, settings);
  if (name === 'desktop_action') return runDesktopAction(args);
  if (name === 'team_action') return runTeamAction(args, settings, options);
  if (name === 'generate_image') return generateImage(args, settings, options);
  if (name === 'skill_action') return runSkillAction(args, settings);
  throw new Error(`Unknown tool: ${name}`);
}

function isCapabilityEnabled(name, settings) {
  const category = toolCategories[name];
  if (category === 'filesystem') return settings.allowFilesystem !== false;
  if (category === 'terminal') return settings.allowTerminal !== false;
  if (category === 'browser') return settings.allowBrowser !== false;
  if (category === 'desktop') return settings.allowDesktop !== false;
  if (category === 'image') return settings.allowImageGeneration !== false;
  if (category === 'skills') return settings.allowSkills !== false;
  return true;
}

function ensureCapability(name, settings) {
  if (!isCapabilityEnabled(name, settings)) {
    const category = toolCategories[name] || name;
    throw new Error(`Tool capability is disabled: ${category}`);
  }
}

async function listFiles(args, settings) {
  const root = resolveWorkspacePath(args.path || '.', settings.workspace);
  const limit = Math.min(Number(args.limit) || 200, 1000);
  const rows = [];
  await walk(root, args.recursive, rows, limit, root);
  return { path: root, entries: rows, truncated: rows.length >= limit };
}

async function walk(directory, recursive, rows, limit, base) {
  if (rows.length >= limit) return;
  const entries = await fs.readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    if (rows.length >= limit) break;
    if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'dist') continue;
    const fullPath = path.join(directory, entry.name);
    const relative = path.relative(base, fullPath) || entry.name;
    rows.push({ path: relative, type: entry.isDirectory() ? 'directory' : 'file' });
    if (recursive && entry.isDirectory()) await walk(fullPath, recursive, rows, limit, base);
  }
}

async function searchFiles(args, settings) {
  const targetPath = resolveWorkspacePath(args.path || '.', settings.workspace);
  const outputLimit = settings.maxOutputChars || 30000;
  const limit = Math.min(Number(args.limit) || 100, 500);
  const rgArgs = ['--line-number', '--no-heading', '--color', 'never', '--max-count', String(limit)];
  if (!args.case_sensitive) rgArgs.push('--ignore-case');
  rgArgs.push(args.query, targetPath);
  const result = await runProcess('rg', rgArgs, Math.min(settings.commandTimeoutMs || 30000, 120000), { cwd: path.resolve(settings.workspace) });
  if (result.code === null || result.code > 1) return result;
  return {
    code: result.code,
    stdout: result.stdout.slice(0, outputLimit),
    stderr: result.stderr,
    truncated: result.stdout.length > outputLimit,
  };
}

async function runDesktopAction(args) {
  const screenshotDir = path.resolve('data/screenshots');
  await fs.mkdir(screenshotDir, { recursive: true });
  if (args.command === 'screenshot') {
    const fileName = `${Date.now()}-${randomUUID().slice(0, 6)}-desktop.png`;
    const filePath = path.join(screenshotDir, fileName);
    const result = await runProcess('screencapture', ['-x', filePath], 15000);
    return { ...result, screenshot: `/screenshots/${fileName}` };
  }
  if (args.command === 'open_app') {
    if (!args.app_name) throw new Error('app_name is required');
    const appName = resolveDesktopAppName(args.app_name);
    const result = await runProcess('open', ['-a', appName], 15000);
    if (result.code !== 0) return result;
    return withDesktopScreenshot(result, screenshotDir, {
      note: `Opened ${appName}. Inspect the app window before the next action.`,
      nextActionHint: 'open_app only starts the app; continue with screenshot, inspect, search, or input inside the app until the task is done.',
    });
  }
  if (args.command === 'click') return runMouseScript(args, 'click');
  if (args.command === 'double_click') return runMouseScript(args, 'double_click');
  if (args.command === 'right_click') return runMouseScript(args, 'right_click');
  if (args.command === 'drag') return runMouseScript(args, 'drag');
  if (args.command === 'scroll') return runMouseScript(args, 'scroll');
  if (args.command === 'type_text') {
    return runOsaScript(`tell application "System Events" to keystroke ${JSON.stringify(args.text || '')}`);
  }
  if (args.command === 'keystroke') {
    if (!args.key) throw new Error('key is required');
    return runOsaScript(`tell application "System Events" to keystroke ${JSON.stringify(args.key)}`);
  }
  if (args.command === 'apple_script') {
    if (!args.script) throw new Error('script is required');
    return runOsaScript(args.script);
  }
  throw new Error(`Unknown desktop command: ${args.command}`);
}

function resolveDesktopAppName(appName) {
  const normalized = String(appName || '').trim();
  if (!normalized) return normalized;
  const aliases = new Map([
    ['微信', 'WeChat'],
    ['wechat', 'WeChat'],
    ['WeChat', 'WeChat'],
    ['wechat2', 'wechat2'],
  ]);
  return aliases.get(normalized) || aliases.get(normalized.toLowerCase()) || normalized;
}

async function runSkillAction(args, _settings) {
  const roots = skillRoots();
  if (args.command === 'list') {
    const skills = await listSkills(Boolean(args.include_system));
    return { roots: roots.map((root) => path.relative(os.homedir(), root)), skills };
  }

  if (!args.name) throw new Error('name is required');
  const skill = await findSkill(args.name, true);
  if (!skill) throw new Error(`Skill not found: ${args.name}`);
  const limit = Math.min(Number(args.max_chars) || 12000, 30000);

  if (args.command === 'read') {
    const content = await fs.readFile(path.join(skill.directory, 'SKILL.md'), 'utf8');
    return { name: skill.name, description: skill.description, directory: skill.safeDirectory, content: content.slice(0, limit), truncated: content.length > limit };
  }

  if (args.command === 'read_resource') {
    if (!args.path) throw new Error('path is required');
    const filePath = resolveSkillResource(skill.directory, args.path);
    const content = await fs.readFile(filePath, 'utf8');
    return { name: skill.name, path: path.relative(skill.directory, filePath), content: content.slice(0, limit), truncated: content.length > limit };
  }

  throw new Error(`Unknown skill command: ${args.command}`);
}

async function runTeamAction(args, settings, options = {}) {
  const objective = String(args.objective || '').trim();
  const sharedContext = String(args.shared_context || '').trim();
  const tasks = Array.isArray(args.tasks) ? args.tasks.slice(0, 8) : [];
  if (!objective) throw new Error('objective is required');
  if (!tasks.length) throw new Error('tasks is required');
  if (!getApiKey()) throw new Error('Team orchestration requires an API key');

  const teamRunId = `team-${Date.now()}-${randomUUID().slice(0, 6)}`;
  const artifactRoot = path.resolve('data/artifacts', safeArtifactSegment(teamRunId));
  await fs.mkdir(artifactRoot, { recursive: true });

  const client = new OpenAI({ apiKey: getApiKey(), baseURL: process.env.OPENAI_BASE_URL || settings.baseUrl });
  const model = process.env.OPENAI_TEAM_MODEL || settings.model;
  const maxWorkers = Math.max(1, Math.min(Number(args.parallelism) || tasks.length, 8));
  const results = await runParallel(tasks, maxWorkers, async (task, index) => runTeamWorker({
    client,
    model,
    objective,
    sharedContext,
    task,
    index,
    artifactRoot,
    teamRunId,
    settings,
    signal: options.signal,
  }));

  const artifacts = results
    .filter((item) => item && !item.error)
    .map((item) => item.artifact)
    .filter(Boolean);

  return {
    ok: true,
    teamRunId,
    objective,
    workerCount: tasks.length,
    artifacts,
    workers: results.map((item) => ({
      title: item.title,
      status: item.error ? 'failed' : 'completed',
      summary: item.summary,
      artifactUrl: item.artifact?.url,
    })),
  };
}

async function runParallel(items, concurrency, worker) {
  const results = new Array(items.length);
  let nextIndex = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (nextIndex < items.length) {
      const currentIndex = nextIndex;
      nextIndex += 1;
      const item = items[currentIndex];
      try {
        results[currentIndex] = await worker(item, currentIndex);
      } catch (error) {
        results[currentIndex] = { error: error.message || String(error), title: item?.title || `task-${currentIndex + 1}` };
      }
    }
  });
  await Promise.all(runners);
  return results;
}

async function runTeamWorker({ client, model, objective, sharedContext, task, index, artifactRoot, teamRunId, settings, signal }) {
  const title = String(task?.title || `任务 ${index + 1}`).trim();
  const prompt = String(task?.prompt || '').trim();
  const kind = normalizeArtifactKind(task?.kind);
  if (!title) throw new Error('Task title is required');
  if (!prompt) throw new Error(`Task prompt is required for ${title}`);

  const response = await client.chat.completions.create({
    model,
    messages: [
      {
        role: 'system',
        content: [
          'You are one member of a local agent team.',
          'Work on exactly one assigned task.',
          'Return concise JSON only with keys: title, summary, artifact.',
          'artifact must be an object with keys: kind, filename, content.',
          `Use artifact.kind "${kind}" unless the task clearly requires another text format.`,
          'If you are blocked, still return the best partial artifact you can and explain the blocker in summary.',
        ].join('\n'),
      },
      {
        role: 'user',
        content: JSON.stringify({
          objective,
          shared_context: sharedContext,
          task: {
            title,
            prompt,
            kind,
            filename: task?.filename,
          },
          output_rules: {
            artifact_kinds: ['markdown', 'text', 'json'],
            keep_output_self_contained: true,
          },
        }, null, 2),
      },
    ],
    temperature: 0.2,
    max_tokens: Math.min(1800, Math.max(800, settings.maxOutputChars ? Math.floor(settings.maxOutputChars / 8) : 1400)),
  }, { signal });

  const raw = response.choices?.[0]?.message?.content || '';
  const parsed = parseTeamWorkerOutput(raw);
  const workerTitle = String(parsed.title || title).trim();
  const summary = String(parsed.summary || parsed.artifact?.summary || raw.slice(0, 280)).trim();
  const artifact = await materializeArtifact({
    artifactRoot,
    teamRunId,
    index,
    task,
    title: workerTitle,
    summary,
    parsed,
    fallbackContent: raw,
  });

  return { title: workerTitle, summary, artifact };
}

function parseTeamWorkerOutput(raw) {
  const text = String(raw || '').trim();
  if (!text) return {};
  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === 'object') return parsed;
  } catch {
    /* fall through */
  }
  return {
    title: '',
    summary: text.slice(0, 280),
    artifact: {
      kind: 'text',
      filename: 'result.txt',
      content: text,
    },
  };
}

async function materializeArtifact({ artifactRoot, teamRunId, index, task, title, summary, parsed, fallbackContent }) {
  const artifact = parsed?.artifact && typeof parsed.artifact === 'object' ? parsed.artifact : {};
  const kind = normalizeArtifactKind(artifact.kind || task?.kind);
  const filename = safeArtifactFilename(artifact.filename || task?.filename || `${String(title || task?.title || `artifact-${index + 1}`).slice(0, 48)}.${extensionForArtifactKind(kind)}`);
  const content = String(artifact.content || fallbackContent || '').trim();
  const filePath = path.join(artifactRoot, filename);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, kind === 'json' ? ensureJsonString(content) : content, 'utf8');
  const relativeUrl = path.posix.join('/artifacts', teamRunId, filename);
  return {
    id: `artifact-${teamRunId}-${index + 1}`,
    kind,
    title: String(title || task?.title || `产物 ${index + 1}`),
    summary: String(summary || '').trim(),
    path: filePath,
    url: relativeUrl,
    openLabel: artifact.openLabel || '打开',
  };
}

function ensureJsonString(value) {
  if (!value) return '{}';
  try {
    const parsed = JSON.parse(value);
    return `${JSON.stringify(parsed, null, 2)}\n`;
  } catch {
    return `${JSON.stringify({ content: value }, null, 2)}\n`;
  }
}

function normalizeArtifactKind(value) {
  const kind = String(value || 'text').toLowerCase();
  if (kind === 'markdown' || kind === 'md') return 'markdown';
  if (kind === 'json') return 'json';
  return 'text';
}

function extensionForArtifactKind(kind) {
  if (kind === 'markdown') return 'md';
  if (kind === 'json') return 'json';
  return 'txt';
}

function safeArtifactFilename(value) {
  const base = String(value || '').trim().replace(/[\\/]+/g, '-').replace(/[^\w.\- ()[\]\u4e00-\u9fff]/g, '_').replace(/^\.+/, '');
  const withExt = base || `artifact-${randomUUID().slice(0, 6)}.txt`;
  return withExt.includes('.') ? withExt : `${withExt}.txt`;
}

function safeArtifactSegment(value) {
  return String(value || '').replace(/[^\w-]/g, '_') || 'team';
}

function skillRoots() {
  const codexHome = process.env.CODEX_HOME || path.join(os.homedir(), '.codex');
  return [path.join(codexHome, 'skills')];
}

async function listSkills(includeSystem = false) {
  const rows = [];
  for (const root of skillRoots()) {
    await collectSkills(root, root, includeSystem, rows);
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name));
}

async function collectSkills(directory, root, includeSystem, rows) {
  let entries = [];
  try { entries = await fs.readdir(directory, { withFileTypes: true }); } catch { return; }
  const skillFile = entries.find((entry) => entry.isFile() && entry.name === 'SKILL.md');
  if (skillFile && (includeSystem || !path.relative(root, directory).split(path.sep).includes('.system'))) {
    const content = await fs.readFile(path.join(directory, 'SKILL.md'), 'utf8').catch(() => '');
    const meta = parseSkillMeta(content);
    rows.push({
      name: meta.name || path.basename(directory),
      description: meta.description || '',
      directory: path.relative(root, directory),
      system: path.relative(root, directory).split(path.sep).includes('.system'),
    });
    return;
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    if (entry.name.startsWith('.') && entry.name !== '.system') continue;
    await collectSkills(path.join(directory, entry.name), root, includeSystem, rows);
  }
}

async function findSkill(name, includeSystem = true) {
  const normalized = normalizeSkillName(name);
  for (const root of skillRoots()) {
    const rows = await listSkills(includeSystem);
    const row = rows.find((item) => normalizeSkillName(item.name) === normalized || normalizeSkillName(item.directory) === normalized);
    if (!row) continue;
    const directory = resolveSkillDirectory(root, row.directory);
    return { ...row, directory, safeDirectory: path.relative(os.homedir(), directory) };
  }
  return null;
}

function resolveSkillDirectory(root, relativePath) {
  const resolved = path.resolve(root, relativePath);
  const rootResolved = path.resolve(root);
  if (resolved !== rootResolved && !resolved.startsWith(`${rootResolved}${path.sep}`)) throw new Error('Skill path escapes skills root');
  return resolved;
}

function resolveSkillResource(skillDirectory, relativePath) {
  const resolved = path.resolve(skillDirectory, relativePath);
  const root = path.resolve(skillDirectory);
  if (resolved !== root && !resolved.startsWith(`${root}${path.sep}`)) throw new Error('Skill resource path escapes skill directory');
  return resolved;
}

function parseSkillMeta(content) {
  const match = content.match(/^---\n([\s\S]*?)\n---/);
  if (!match) return {};
  const meta = {};
  for (const line of match[1].split('\n')) {
    const index = line.indexOf(':');
    if (index === -1) continue;
    const key = line.slice(0, index).trim();
    const value = line.slice(index + 1).trim().replace(/^["']|["']$/g, '');
    meta[key] = value;
  }
  return meta;
}

function normalizeSkillName(value = '') {
  return String(value).toLowerCase().replace(/^\.system\//, '').replace(/\\/g, '/').replace(/\/skill\.md$/, '').trim();
}

async function runComputerAction(args, settings) {
  const screenshotDir = path.resolve('data/screenshots');
  await fs.mkdir(screenshotDir, { recursive: true });
  if (args.command === 'screenshot') return publicScreenshotCapture(await captureComputerScreenshot(screenshotDir));
  if (args.command === 'inspect') return inspectComputerScreen(args, settings, screenshotDir);
  if (args.command === 'click') return withPostActionScreenshot(await runMouseScript(args, 'click'), screenshotDir);
  if (args.command === 'double_click') return withPostActionScreenshot(await runMouseScript(args, 'double_click'), screenshotDir);
  if (args.command === 'right_click') return withPostActionScreenshot(await runMouseScript(args, 'right_click'), screenshotDir);
  if (args.command === 'drag') return withPostActionScreenshot(await runMouseScript(args, 'drag'), screenshotDir);
  if (args.command === 'scroll') return withPostActionScreenshot(await runMouseScript(args, 'scroll'), screenshotDir);
  if (args.command === 'type_text') return withPostActionScreenshot(await runOsaScript(`tell application "System Events" to keystroke ${JSON.stringify(args.text || '')}`), screenshotDir);
  if (args.command === 'key') return withPostActionScreenshot(await runKeyStroke(args.key), screenshotDir);
  if (args.command === 'wait') {
    await new Promise((resolve) => setTimeout(resolve, Math.min(Math.max(Number(args.duration_ms || 600), 50), 10000)));
    return publicScreenshotCapture(await captureComputerScreenshot(screenshotDir));
  }
  throw new Error(`Unknown computer command: ${args.command}`);
}

async function captureComputerScreenshot(screenshotDir) {
  const fileName = `${Date.now()}-${randomUUID().slice(0, 6)}-computer.png`;
  const filePath = path.join(screenshotDir, fileName);
  const result = await runProcess('screencapture', ['-x', filePath], 15000);
  const geometry = await getScreenGeometry(filePath);
  return {
    ...result,
    screenshot: `/screenshots/${fileName}`,
    screenshotPath: filePath,
    ...geometry,
    note: 'Use macOS screen point coordinates for mouse actions. On Retina displays, screenshot pixels are larger than point coordinates; divide image pixel coordinates by scaleFactor, or set coordinate_space=image_pixels.',
  };
}

async function inspectComputerScreen(args, settings, screenshotDir) {
  const capture = await captureComputerScreenshot(screenshotDir);
  if (!getApiKey()) return { ...publicScreenshotCapture(capture), observation: 'API Key 未配置，无法进行视觉识别。请根据截图手动推断坐标。' };
  const inspected = await prepareInspectionImage(capture, args, screenshotDir);
  const content = await fs.readFile(inspected.path);
  const client = new OpenAI({ apiKey: getApiKey(), baseURL: process.env.OPENAI_BASE_URL || settings.baseUrl });
  const model = process.env.OPENAI_VISION_MODEL || process.env.OPENAI_COMPUTER_VISION_MODEL || settings.model;
  const objective = String(args.objective || 'Identify visible UI elements, current app/window, and likely clickable targets.').slice(0, 800);
  const response = await client.chat.completions.create({
    model,
    messages: [{
      role: 'user',
      content: [
        {
          type: 'text',
          text: [
            'Inspect this macOS desktop screenshot for computer control.',
            `Objective: ${objective}`,
            `Coordinate system: return macOS screen point coordinates. Full screenshot pixels are ${capture.imagePixels.width}x${capture.imagePixels.height}; screen points are ${capture.screenPoints.width}x${capture.screenPoints.height}; scaleFactor is ${capture.scaleFactor}.`,
            inspected.region ? `You are viewing a cropped region. Region origin in screen points: x=${inspected.region.x}, y=${inspected.region.y}, width=${inspected.region.width}, height=${inspected.region.height}. Return absolute full-screen point coordinates, not crop-local coordinates.` : 'You are viewing the full screen.',
            'Return concise Chinese as JSON with keys: state, visible_text, targets (array of {label,x,y,reason}), next_action, confidence, uncertain_region. Always prefer specific coordinates on the screen point grid. If uncertain, set uncertain_region instead of guessing.',
          ].join('\n'),
        },
        { type: 'image_url', image_url: { url: `data:image/png;base64,${content.toString('base64')}` } },
      ],
    }],
    max_tokens: 900,
  });
  return {
    ...publicScreenshotCapture(capture),
    inspectedRegion: inspected.region,
    model,
    observation: response.choices?.[0]?.message?.content || '',
  };
}

async function prepareInspectionImage(capture, args, screenshotDir) {
  const region = normalizeInspectRegion(args);
  if (!region) return { path: capture.screenshotPath, region: null };
  const fileName = `${Date.now()}-${randomUUID().slice(0, 6)}-computer-region.png`;
  const filePath = path.join(screenshotDir, fileName);
  const pixelRegion = {
    x: Math.max(0, Math.round(region.x * capture.scaleFactor)),
    y: Math.max(0, Math.round(region.y * capture.scaleFactor)),
    width: Math.max(1, Math.round(region.width * capture.scaleFactor)),
    height: Math.max(1, Math.round(region.height * capture.scaleFactor)),
  };
  const result = await runProcess('sips', ['-c', String(pixelRegion.height), String(pixelRegion.width), '--cropOffset', `${pixelRegion.y} ${pixelRegion.x}`, capture.screenshotPath, '--out', filePath], 15000);
  if (result.code !== 0) return { path: capture.screenshotPath, region: null };
  try {
    await fs.access(filePath);
    return { path: filePath, region };
  } catch {
    return { path: capture.screenshotPath, region: null };
  }
}

function normalizeInspectRegion(args) {
  const keys = ['region_x', 'region_y', 'region_width', 'region_height'];
  if (!keys.every((key) => Number.isFinite(args[key]))) return null;
  return {
    x: Math.max(0, Math.round(args.region_x)),
    y: Math.max(0, Math.round(args.region_y)),
    width: Math.max(1, Math.round(args.region_width)),
    height: Math.max(1, Math.round(args.region_height)),
  };
}

async function withPostActionScreenshot(result, screenshotDir) {
  await new Promise((resolve) => setTimeout(resolve, 350));
  const capture = await captureComputerScreenshot(screenshotDir);
  return {
    ...result,
    postActionScreenshot: capture.screenshot,
    postActionGeometry: {
      screenPoints: capture.screenPoints,
      imagePixels: capture.imagePixels,
      scaleFactor: capture.scaleFactor,
    },
    note: 'Action completed. Inspect the postActionScreenshot before the next precise action.',
  };
}

async function withDesktopScreenshot(result, screenshotDir, extra = {}) {
  await new Promise((resolve) => setTimeout(resolve, 350));
  const capture = await captureComputerScreenshot(screenshotDir);
  return {
    ...result,
    ...extra,
    screenshot: capture.screenshot,
    screenPoints: capture.screenPoints,
    imagePixels: capture.imagePixels,
    scaleFactor: capture.scaleFactor,
  };
}

function publicScreenshotCapture(capture) {
  const publicCapture = { ...capture };
  delete publicCapture.screenshotPath;
  return publicCapture;
}

async function generateImage(args, settings, options = {}) {
  if (!getApiKey()) throw new Error('Image generation requires an API key');
  const client = new OpenAI({ apiKey: getApiKey(), baseURL: process.env.OPENAI_BASE_URL || settings.baseUrl });
  const model = process.env.OPENAI_IMAGE_MODEL || 'gpt-image-2';
  const timeoutMs = clampImageTimeout(process.env.OPENAI_IMAGE_TIMEOUT_MS || settings.imageTimeoutMs || 180000);
  const signal = timeoutSignal(options.signal, timeoutMs);
  let response;
  try {
    response = await client.images.generate({
      model,
      prompt: String(args.prompt || ''),
      size: args.size || '1024x1024',
      quality: args.quality || 'auto',
    }, { signal, timeout: timeoutMs });
  } catch (error) {
    if (signal.aborted && signal.reason instanceof Error) throw signal.reason;
    throw error;
  }
  const b64 = response.data?.[0]?.b64_json;
  if (!b64) throw new Error('Image generation returned no image data');
  const imageDir = path.resolve(settings.workspace, 'generated-images');
  const publicDir = path.resolve('data/generated-images');
  await fs.mkdir(imageDir, { recursive: true });
  await fs.mkdir(publicDir, { recursive: true });
  const fileName = safeImageName(args.output_filename) || `${Date.now()}-${randomUUID().slice(0, 6)}.png`;
  const filePath = path.join(imageDir, fileName);
  const buffer = Buffer.from(b64, 'base64');
  await fs.writeFile(filePath, buffer);
  await fs.writeFile(path.join(publicDir, fileName), buffer);
  return {
    ok: true,
    path: path.relative(path.resolve(settings.workspace), filePath),
    image: `/generated-images/${fileName}`,
    bytes: buffer.byteLength,
    model,
    prompt: String(args.prompt || '').slice(0, 300),
  };
}

function clampImageTimeout(value) {
  const number = Number.parseInt(value, 10);
  if (!Number.isFinite(number)) return 180000;
  return Math.min(600000, Math.max(30000, number));
}

function timeoutSignal(parentSignal, timeoutMs) {
  const controller = new AbortController();
  const abort = () => {
    const error = new Error('Task stopped by user');
    error.name = 'AbortError';
    controller.abort(parentSignal?.reason || error);
  };
  if (parentSignal?.aborted) {
    abort();
    return controller.signal;
  }
  const timer = setTimeout(() => {
    const error = new Error(`Image generation timed out after ${timeoutMs}ms`);
    error.name = 'TimeoutError';
    controller.abort(error);
  }, timeoutMs);
  timer.unref?.();
  parentSignal?.addEventListener('abort', abort, { once: true });
  controller.signal.addEventListener('abort', () => {
    clearTimeout(timer);
    parentSignal?.removeEventListener('abort', abort);
  }, { once: true });
  return controller.signal;
}

function coordinateSummary(args) {
  if (Number.isFinite(args.x) && Number.isFinite(args.y)) return `${args.x},${args.y}`;
  if (Number.isFinite(args.delta_y)) return `deltaY ${args.delta_y}`;
  return '';
}

function runMouseScript(args, command) {
  const normalized = normalizeMouseArgs(args);
  if (command === 'scroll') {
    return runOsaScript(`tell application "System Events" to scroll ${Number(normalized.delta_y || 0)} horizontal scroll ${Number(normalized.delta_x || 0)}`);
  }
  requirePoint(normalized, 'x', 'y');
  if (command === 'click') return runOsaScript(`tell application "System Events" to click at {${normalized.x}, ${normalized.y}}`);
  if (command === 'double_click') return runOsaScript(`tell application "System Events" to double click at {${normalized.x}, ${normalized.y}}`);
  if (command === 'right_click') return runOsaScript(`tell application "System Events" to right click at {${normalized.x}, ${normalized.y}}`);
  requirePoint(normalized, 'to_x', 'to_y');
  return runOsaScript(`tell application "System Events" to drag from {${normalized.x}, ${normalized.y}} to {${normalized.to_x}, ${normalized.to_y}}`);
}

function normalizeMouseArgs(args) {
  if (args.coordinate_space !== 'image_pixels') return args;
  const scale = Number(args.scale_factor || 2);
  const convert = (value) => Number.isFinite(value) ? Math.round(value / scale) : value;
  return {
    ...args,
    x: convert(args.x),
    y: convert(args.y),
    to_x: convert(args.to_x),
    to_y: convert(args.to_y),
  };
}

async function getScreenGeometry(filePath) {
  const [image, screens] = await Promise.all([
    readImageSize(filePath),
    readMacScreens(),
  ]);
  const main = screens[0] || { x: 0, y: 0, width: image.width, height: image.height, scale: 1 };
  const scaleFactor = Number(main.scale) || Math.max(1, Math.round(image.width / main.width) || 1);
  return {
    screenPoints: { x: main.x, y: main.y, width: main.width, height: main.height },
    imagePixels: image,
    scaleFactor,
  };
}

async function readImageSize(filePath) {
  const result = await runProcess('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', filePath], 10000);
  const width = Number(result.stdout.match(/pixelWidth:\s*(\d+)/)?.[1]);
  const height = Number(result.stdout.match(/pixelHeight:\s*(\d+)/)?.[1]);
  return { width: width || 0, height: height || 0 };
}

async function readMacScreens() {
  const script = 'ObjC.import("AppKit"); const rows=[]; const screens=$.NSScreen.screens; for (let i=0;i<screens.count;i++){ const s=screens.objectAtIndex(i); const f=s.frame; rows.push({x:f.origin.x,y:f.origin.y,width:f.size.width,height:f.size.height,scale:s.backingScaleFactor}); } JSON.stringify(rows)';
  const result = await runProcess('osascript', ['-l', 'JavaScript', '-e', script], 10000);
  try { return JSON.parse(result.stdout || '[]'); } catch { return []; }
}

function requirePoint(args, xKey, yKey) {
  if (!Number.isFinite(args[xKey]) || !Number.isFinite(args[yKey])) {
    throw new Error(`${xKey} and ${yKey} are required`);
  }
}

function runOsaScript(script) {
  return runProcess('osascript', ['-e', script], 30000);
}

function runKeyStroke(value = '') {
  const parts = String(value).split('+').map((part) => part.trim()).filter(Boolean);
  if (!parts.length) throw new Error('key is required');
  const key = parts.pop();
  const modifiers = parts.map(normalizeModifier).filter(Boolean);
  const using = modifiers.length ? ` using {${modifiers.join(', ')}}` : '';
  return runOsaScript(`tell application "System Events" to keystroke ${JSON.stringify(normalizeKey(key))}${using}`);
}

function normalizeModifier(value) {
  const key = value.toLowerCase();
  if (key === 'cmd' || key === 'command' || key === 'meta') return 'command down';
  if (key === 'shift') return 'shift down';
  if (key === 'ctrl' || key === 'control') return 'control down';
  if (key === 'alt' || key === 'option') return 'option down';
  return '';
}

function normalizeKey(value) {
  const key = String(value);
  const named = { Return: '\r', Enter: '\r', Tab: '\t', Space: ' ', Escape: String.fromCharCode(27) };
  return named[key] || named[key[0]?.toUpperCase() + key.slice(1)] || key.toLowerCase();
}

function safeImageName(value) {
  if (!value) return '';
  const base = path.basename(String(value)).replace(/[^\w.\- ()[\]\u4e00-\u9fff]/g, '_').replace(/^\.+/, '');
  if (!base) return '';
  return base.toLowerCase().endsWith('.png') ? base : `${base}.png`;
}

function runCommand(args, settings) {
  const timeoutMs = Math.min(args.timeout_ms || settings.commandTimeoutMs || 30000, 120000);
  return runProcess(settings.shell, ['-lc', args.command], timeoutMs, {
    cwd: path.resolve(settings.workspace),
    env: { ...process.env, FORCE_COLOR: '0' },
    maxOutputChars: settings.maxOutputChars || 30000,
  });
}

function runProcess(command, args, timeoutMs, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, options);
    const chunks = [];
    const errors = [];
    child.stdout.on('data', (chunk) => chunks.push(chunk));
    child.stderr.on('data', (chunk) => errors.push(chunk));
    const timeout = setTimeout(() => child.kill('SIGTERM'), timeoutMs);
    child.on('error', reject);
    child.on('close', (code, signal) => {
      clearTimeout(timeout);
      const limit = options.maxOutputChars || 30000;
      resolve({
        code,
        signal,
        stdout: Buffer.concat(chunks).toString('utf8').slice(-limit),
        stderr: Buffer.concat(errors).toString('utf8').slice(-limit),
      });
    });
  });
}
