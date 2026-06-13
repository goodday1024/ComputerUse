import fs from 'node:fs/promises';
import path from 'node:path';

const maxFiles = 8;
const maxFileSize = 15 * 1024 * 1024;
const maxTotalSize = 40 * 1024 * 1024;

export async function saveSessionFiles(sessionId, files, settings) {
  if (!Array.isArray(files)) throw new Error('files must be an array');
  if (files.length > maxFiles) throw new Error(`最多只能上传 ${maxFiles} 个文件`);

  const normalized = files.map(normalizeFile);
  const totalSize = normalized.reduce((sum, file) => sum + file.size, 0);
  if (totalSize > maxTotalSize) throw new Error(`附件总大小不能超过 ${formatBytes(maxTotalSize)}`);

  const uploadRoot = resolveUploadRoot(settings.workspace, sessionId);
  await fs.mkdir(uploadRoot, { recursive: true });

  const usedNames = new Set();
  const saved = [];
  for (const file of normalized) {
    const name = uniqueName(safeFileName(file.name), usedNames);
    const buffer = Buffer.from(file.contentBase64, 'base64');
    if (buffer.byteLength !== file.size) throw new Error(`${file.name} 内容大小校验失败`);

    const filePath = path.join(uploadRoot, name);
    await fs.writeFile(filePath, buffer);
    saved.push({
      name: file.name,
      storedName: name,
      type: file.type,
      size: file.size,
      relativePath: path.relative(path.resolve(settings.workspace), filePath),
    });
  }

  return saved;
}

function normalizeFile(file) {
  if (!file || typeof file !== 'object') throw new Error('上传文件格式无效');
  const name = String(file.name || '').trim();
  const type = String(file.type || '').trim();
  const contentBase64 = typeof file.contentBase64 === 'string' ? file.contentBase64 : '';
  const size = Number(file.size);
  if (!name) throw new Error('上传文件缺少文件名');
  if (!Number.isFinite(size) || size < 0) throw new Error(`${name} 文件大小无效`);
  if (size > maxFileSize) throw new Error(`${name} 超过 ${formatBytes(maxFileSize)} 限制`);
  if (size > 0 && !contentBase64) throw new Error(`${name} 内容为空或格式无效`);
  return { name, type, size, contentBase64 };
}

function resolveUploadRoot(workspace, sessionId) {
  const root = path.resolve(workspace);
  const resolved = path.resolve(root, '.operator-uploads', safePathSegment(sessionId));
  if (!resolved.startsWith(`${root}${path.sep}`)) throw new Error('Upload path escapes workspace');
  return resolved;
}

function safeFileName(value) {
  const baseName = path.basename(value).replace(/[^\w.\- ()[\]\u4e00-\u9fff]/g, '_').replace(/^\.+/, '');
  return baseName || 'attachment';
}

function safePathSegment(value) {
  return String(value).replace(/[^\w-]/g, '_') || 'session';
}

function uniqueName(name, usedNames) {
  if (!usedNames.has(name)) {
    usedNames.add(name);
    return name;
  }
  const extension = path.extname(name);
  const stem = path.basename(name, extension);
  let index = 2;
  while (usedNames.has(`${stem}-${index}${extension}`)) index += 1;
  const next = `${stem}-${index}${extension}`;
  usedNames.add(next);
  return next;
}

function formatBytes(bytes = 0) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
