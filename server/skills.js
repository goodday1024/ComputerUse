import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const namePattern = /^[a-z0-9][a-z0-9-]{0,62}[a-z0-9]$/;
const maxUploadFiles = 80;
const maxUploadBytes = 8 * 1024 * 1024;

export async function listSkillRecords({ includeSystem = true } = {}) {
  const root = skillsRoot();
  const rows = [];
  await collectSkills(root, root, includeSystem, rows);
  return rows.sort((a, b) => a.name.localeCompare(b.name));
}

export async function readSkillRecord(name) {
  const record = await findSkillRecord(name);
  if (!record) throw new Error(`Skill not found: ${name}`);
  const content = await fs.readFile(path.join(record.directoryPath, 'SKILL.md'), 'utf8');
  return { ...publicRecord(record), content };
}

export async function createSkillRecord({ name, description, content }) {
  const skillName = normalizeSkillName(name);
  validateSkillName(skillName);
  const directory = resolveSkillDirectory(skillName);
  const exists = await pathExists(directory);
  if (exists) throw new Error(`Skill already exists: ${skillName}`);

  const body = String(content || '').trim();
  const skillContent = body.startsWith('---')
    ? body
    : renderSkillMarkdown(skillName, description, body);

  await fs.mkdir(directory, { recursive: true });
  await fs.writeFile(path.join(directory, 'SKILL.md'), `${skillContent.trim()}\n`, 'utf8');
  return readSkillRecord(skillName);
}

export async function importSkillRecord({ name, files, overwrite = false }) {
  if (!Array.isArray(files) || !files.length) throw new Error('No skill files uploaded');
  if (files.length > maxUploadFiles) throw new Error(`A skill upload can include at most ${maxUploadFiles} files`);

  const normalized = files.map(normalizeUploadFile);
  const skillFile = findUploadedSkillFile(normalized);
  const skillContent = Buffer.from(skillFile.contentBase64, 'base64').toString('utf8');
  const meta = parseSkillMeta(skillContent);
  const skillName = normalizeSkillName(name || meta.name || inferSkillName(skillFile.path));
  validateSkillName(skillName);

  const totalBytes = normalized.reduce((sum, file) => sum + file.size, 0);
  if (totalBytes > maxUploadBytes) throw new Error(`Skill upload is limited to ${formatBytes(maxUploadBytes)}`);

  const directory = resolveSkillDirectory(skillName);
  if (await pathExists(directory)) {
    if (!overwrite) throw new Error(`Skill already exists: ${skillName}`);
    const existing = await findSkillRecord(skillName);
    if (existing?.system) throw new Error('System skills cannot be overwritten');
    await fs.rm(directory, { recursive: true, force: true });
  }
  await fs.mkdir(directory, { recursive: true });

  const commonRoot = commonUploadRoot(normalized);
  for (const file of normalized) {
    const relativePath = normalizeRelativeUploadPath(file.path, commonRoot);
    const target = resolveSkillResourcePath(directory, relativePath);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, Buffer.from(file.contentBase64, 'base64'));
  }

  const skillPath = path.join(directory, 'SKILL.md');
  if (!(await pathExists(skillPath))) {
    await fs.writeFile(skillPath, `${skillContent.trim()}\n`, 'utf8');
  }
  return readSkillRecord(skillName);
}

export async function updateSkillRecord(name, { content }) {
  const record = await findSkillRecord(name);
  if (!record) throw new Error(`Skill not found: ${name}`);
  if (record.system) throw new Error('System skills are read-only');
  await fs.writeFile(path.join(record.directoryPath, 'SKILL.md'), `${String(content || '').trim()}\n`, 'utf8');
  return readSkillRecord(record.name);
}

export async function deleteSkillRecord(name) {
  const record = await findSkillRecord(name);
  if (!record) throw new Error(`Skill not found: ${name}`);
  if (record.system) throw new Error('System skills cannot be deleted');
  await fs.rm(record.directoryPath, { recursive: true, force: true });
}

export function skillsRoot() {
  const codexHome = process.env.CODEX_HOME || path.join(os.homedir(), '.codex');
  return path.join(codexHome, 'skills');
}

async function collectSkills(directory, root, includeSystem, rows) {
  let entries = [];
  try { entries = await fs.readdir(directory, { withFileTypes: true }); } catch { return; }
  const hasSkill = entries.some((entry) => entry.isFile() && entry.name === 'SKILL.md');
  const relative = path.relative(root, directory);
  const system = relative.split(path.sep).includes('.system');

  if (hasSkill) {
    if (includeSystem || !system) {
      const content = await fs.readFile(path.join(directory, 'SKILL.md'), 'utf8').catch(() => '');
      const meta = parseSkillMeta(content);
      rows.push(publicRecord({
        name: meta.name || path.basename(directory),
        description: meta.description || '',
        directory: relative || '.',
        directoryPath: directory,
        system,
      }));
    }
    return;
  }

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    if (entry.name.startsWith('.') && entry.name !== '.system') continue;
    await collectSkills(path.join(directory, entry.name), root, includeSystem, rows);
  }
}

async function findSkillRecord(name) {
  const target = normalizeLookupName(name);
  const root = skillsRoot();
  const rows = [];
  await collectSkillRecordsRaw(root, root, rows);
  return rows.find((row) => normalizeLookupName(row.name) === target || normalizeLookupName(row.directory) === target);
}

async function collectSkillRecordsRaw(directory, root, rows) {
  let entries = [];
  try { entries = await fs.readdir(directory, { withFileTypes: true }); } catch { return; }
  const hasSkill = entries.some((entry) => entry.isFile() && entry.name === 'SKILL.md');
  const relative = path.relative(root, directory);
  const system = relative.split(path.sep).includes('.system');
  if (hasSkill) {
    const content = await fs.readFile(path.join(directory, 'SKILL.md'), 'utf8').catch(() => '');
    const meta = parseSkillMeta(content);
    rows.push({
      name: meta.name || path.basename(directory),
      description: meta.description || '',
      directory: relative || '.',
      directoryPath: directory,
      system,
    });
    return;
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    if (entry.name.startsWith('.') && entry.name !== '.system') continue;
    await collectSkillRecordsRaw(path.join(directory, entry.name), root, rows);
  }
}

function resolveSkillDirectory(name) {
  const root = path.resolve(skillsRoot());
  const resolved = path.resolve(root, name);
  if (resolved !== root && !resolved.startsWith(`${root}${path.sep}`)) throw new Error('Skill path escapes skills root');
  return resolved;
}

function resolveSkillResourcePath(skillDirectory, relativePath) {
  const root = path.resolve(skillDirectory);
  const resolved = path.resolve(root, relativePath);
  if (resolved !== root && !resolved.startsWith(`${root}${path.sep}`)) throw new Error('Uploaded file path escapes skill directory');
  return resolved;
}

function publicRecord(record) {
  return {
    name: record.name,
    description: record.description,
    directory: record.directory,
    system: Boolean(record.system),
  };
}

function renderSkillMarkdown(name, description, body) {
  return `---\nname: ${name}\ndescription: ${String(description || '').trim() || 'Custom local skill.'}\n---\n\n# ${name}\n\n${body || 'Describe when to use this skill and the workflow the Agent should follow.'}`;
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
  return String(value).trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').replace(/-{2,}/g, '-');
}

function normalizeUploadFile(file) {
  if (!file || typeof file !== 'object') throw new Error('Invalid uploaded file');
  const name = String(file.name || '').trim();
  const pathValue = String(file.path || name).replace(/\\/g, '/');
  const contentBase64 = typeof file.contentBase64 === 'string' ? file.contentBase64 : '';
  const size = Number(file.size);
  if (!name || !pathValue) throw new Error('Uploaded file is missing a name');
  if (!Number.isFinite(size) || size < 0) throw new Error(`${name} has invalid size`);
  if (size > maxUploadBytes) throw new Error(`${name} exceeds ${formatBytes(maxUploadBytes)}`);
  if (size > 0 && !contentBase64) throw new Error(`${name} has no content`);
  if (pathValue.split('/').some((part) => part === '..')) throw new Error(`${name} has an unsafe path`);
  return { name, path: pathValue.replace(/^\/+/, ''), size, contentBase64 };
}

function findUploadedSkillFile(files) {
  const exact = files.find((file) => path.posix.basename(file.path) === 'SKILL.md');
  if (!exact) throw new Error('Uploaded skill must include SKILL.md');
  return exact;
}

function inferSkillName(filePath) {
  const parts = filePath.split('/').filter(Boolean);
  const index = parts.findIndex((part) => part === 'SKILL.md');
  return index > 0 ? parts[index - 1] : 'uploaded-skill';
}

function commonUploadRoot(files) {
  const skillFile = findUploadedSkillFile(files);
  const parts = skillFile.path.split('/').filter(Boolean);
  const index = parts.findIndex((part) => part === 'SKILL.md');
  return index > 0 ? parts.slice(0, index).join('/') : '';
}

function normalizeRelativeUploadPath(filePath, root) {
  const normalized = filePath.split('/').filter(Boolean).join('/');
  if (root && normalized.startsWith(`${root}/`)) return normalized.slice(root.length + 1);
  return path.posix.basename(normalized);
}

function formatBytes(bytes = 0) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function normalizeLookupName(value = '') {
  return String(value).toLowerCase().replace(/^\.system\//, '').replace(/\\/g, '/').replace(/\/skill\.md$/, '').trim();
}

function validateSkillName(name) {
  if (!namePattern.test(name)) {
    throw new Error('Skill name must use lowercase letters, digits, and hyphens, and be 2-64 characters long');
  }
}

async function pathExists(value) {
  try {
    await fs.access(value);
    return true;
  } catch {
    return false;
  }
}
