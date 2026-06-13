import { ArrowUp, FileText, Globe2, ListPlus, MessageCircle, Monitor, Paperclip, Send, Sparkles, SquareTerminal, X } from 'lucide-react';
import { useRef, useState } from 'react';

const maxFiles = 8;
const maxFileSize = 15 * 1024 * 1024;
const maxTotalSize = 40 * 1024 * 1024;

export function Composer({ onSubmit, busy, disabled, model, status }) {
  const [value, setValue] = useState('');
  const [files, setFiles] = useState([]);
  const [fileError, setFileError] = useState('');
  const [mode, setMode] = useState('queue');
  const [submitting, setSubmitting] = useState(false);
  const inputRef = useRef(null);

  async function submit() {
    if ((!value.trim() && !files.length) || busy || submitting || disabled) return;
    setSubmitting(true);
    try {
      const sent = await onSubmit(value.trim(), files, mode);
      if (!sent) return;
      setValue('');
      setFiles([]);
      setFileError('');
      if (inputRef.current) inputRef.current.value = '';
    } finally {
      setSubmitting(false);
    }
  }

  function addFiles(fileList) {
    const next = [...files];
    let rejected = '';
    for (const file of [...fileList]) {
      if (next.length >= maxFiles) {
        rejected = `一次最多上传 ${maxFiles} 个文件`;
        break;
      }
      if (file.size > maxFileSize) {
        rejected = `${file.name} 超过 ${formatBytes(maxFileSize)} 限制`;
        continue;
      }
      const total = next.reduce((sum, item) => sum + item.size, 0) + file.size;
      if (total > maxTotalSize) {
        rejected = `附件总大小不能超过 ${formatBytes(maxTotalSize)}`;
        break;
      }
      const duplicate = next.some((item) => item.name === file.name && item.size === file.size && item.lastModified === file.lastModified);
      if (!duplicate) next.push(file);
    }
    setFiles(next);
    setFileError(rejected);
    if (inputRef.current) inputRef.current.value = '';
  }

  function removeFile(index) {
    setFiles((current) => current.filter((_, fileIndex) => fileIndex !== index));
  }

  const activeBusy = busy || submitting;
  const canSend = (value.trim() || files.length) && !activeBusy && !disabled;
  const running = status === 'running' || status === 'stopping' || status === 'queueing';

  return (
    <div className="composer-wrap">
      <div className={`composer ${activeBusy ? 'busy' : ''}`}>
        <input
          ref={inputRef}
          className="file-input"
          type="file"
          multiple
          onChange={(event) => addFiles(event.target.files)}
          disabled={activeBusy || disabled}
        />
        <textarea
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); submit(); }
          }}
          placeholder={disabled ? disabledPlaceholder(status) : running ? '任务运行中：下一条可以排队、直发或引导当前任务' : '描述你希望电脑完成的任务'}
          rows={2}
          disabled={disabled}
        />
        {!!files.length && <div className="attachment-list">
          {files.map((file, index) => (
            <span className="attachment-chip" key={`${file.name}-${file.size}-${file.lastModified}`}>
              <FileText size={14} />
              <span>{file.name}</span>
              <small>{formatBytes(file.size)}</small>
              <button type="button" onClick={() => removeFile(index)} disabled={busy} title="移除附件"><X size={13} /></button>
            </span>
          ))}
        </div>}
        <div className="composer-actions">
          <div className="composer-tools">
            <button className="icon-button" type="button" title="添加附件" onClick={() => inputRef.current?.click()} disabled={activeBusy || disabled}><Paperclip size={16} /></button>
            {running && <span className="composer-mode">
              <button type="button" className={mode === 'queue' ? 'active' : ''} onClick={() => setMode('queue')} title="加入任务队列"><ListPlus size={14} />排队</button>
              <button type="button" className={mode === 'direct' ? 'active' : ''} onClick={() => setMode('direct')} title="直接写入当前对话"><Send size={14} />直发</button>
              <button type="button" className={mode === 'guide' ? 'active' : ''} onClick={() => setMode('guide')} title="立即作为当前任务的引导消息"><MessageCircle size={14} />引导</button>
            </span>}
            <span className="capability"><Monitor size={14} />桌面</span>
            <span className="capability"><Globe2 size={14} />浏览器</span>
            <span className="capability"><SquareTerminal size={14} />终端</span>
            <span className="capability"><Sparkles size={14} />Skills</span>
          </div>
          <button className="send-button" onClick={submit} disabled={!canSend} title="发送">
            <ArrowUp size={17} />
          </button>
        </div>
      </div>
      <p className="composer-footnote">{fileError || `${model} · Cmd+Enter 发送 · 本地工具调用可能需要你的批准`}</p>
    </div>
  );
}

function disabledPlaceholder(status) {
  if (status === 'running') return '任务运行中，可以点击顶部停止...';
  if (status === 'stopping') return '正在停止任务...';
  if (status === 'queueing') return '当前任务未完成：可排队、直发或引导当前任务';
  return '先处理待审批操作...';
}

function formatBytes(bytes = 0) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
