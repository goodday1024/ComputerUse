import { AlertTriangle, Bot, Check, ChevronRight, Circle, ExternalLink, FileText, Globe2, Monitor, Terminal, User, X } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';

export function Messages({ messages, onApproval, onStarter }) {
  const scrollRef = useRef(null);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    element.scrollTop = element.scrollHeight;
  }, [messages]);

  if (!messages.length) {
    return (
      <div className="messages messages-empty" ref={scrollRef}>
        <Welcome onStarter={onStarter} />
      </div>
    );
  }

  return (
    <div className="messages" ref={scrollRef}>
      {messages.map((message) => <Message key={message.id} message={message} onApproval={onApproval} />)}
    </div>
  );
}

function Welcome({ onStarter }) {
  return (
    <div className="welcome">
      <div className="welcome-orbit"><Bot size={27} /></div>
      <p className="eyebrow">COGENT LOCAL AGENT</p>
      <h1>让任务在你的电脑上完成。</h1>
      <p>可以要求我检查项目、运行命令、浏览网页，或操作 macOS 应用。高风险动作会先等待你的批准。</p>
      <div className="starter-grid">
        <Starter icon={FileText} text="梳理这个工作区并写一份 README" onClick={onStarter} />
        <Starter icon={Globe2} text="打开网页并检查核心流程" onClick={onStarter} />
        <Starter icon={Terminal} text="运行项目并修复构建错误" onClick={onStarter} />
      </div>
    </div>
  );
}

function Starter({ icon: Icon, text, onClick }) {
  return <button type="button" className="starter" onClick={() => onClick?.(text)}><Icon size={16} /><span>{text}</span><ChevronRight size={15} /></button>;
}

function Message({ message, onApproval }) {
  const content = useMemo(() => (message.content == null ? '' : String(message.content)), [message.content]);

  if (message.role === 'tool_request') return <ToolRequest message={message} />;
  if (message.role === 'tool_result') return <ToolResult message={message} />;
  if (message.role === 'approval') return <Approval message={message} onApproval={onApproval} />;
  if (!content.trim() && !message.streaming) return null;

  return (
    <article className={`message ${message.role} ${message.streaming ? 'streaming' : ''}`}>
      <div className="message-avatar">{message.role === 'user' ? <User size={15} /> : <Bot size={15} />}</div>
      <div className="message-body">
        <span className="message-author">{message.role === 'user' ? '你' : 'Cogent'}</span>
        <div className="message-content markdown">
          <Markdown content={content} />
          {message.streaming && <span className="typing-caret" aria-hidden="true" />}
        </div>
      </div>
    </article>
  );
}

function ToolRequest({ message }) {
  const Icon = message.name === 'browser_action' ? Globe2 : ['desktop_action', 'computer_action'].includes(message.name) ? Monitor : Terminal;
  return (
    <div className={`timeline-row tool-${message.status || 'queued'}`}>
      <span className="timeline-dot"><Icon size={13} /></span>
      <div><strong>{message.summary}</strong><span>{toolStatusLabel(message.status)}</span></div>
    </div>
  );
}

function ToolResult({ message }) {
  let value = {};
  try { value = JSON.parse(message.content); } catch { value = { result: message.content }; }
  if (message.name === 'team_action' && Array.isArray(value.artifacts) && value.artifacts.length) {
    return <TeamArtifacts message={message} value={value} />;
  }
  const failed = Boolean(value.error || (typeof value.code === 'number' && value.code !== 0));
  return (
    <details className={`tool-result ${failed ? 'failed' : ''}`}>
      <summary><span>{failed ? <AlertTriangle size={14} /> : <Check size={14} />}</span>{message.name} 完成<ChevronRight size={14} /></summary>
      {value.screenshot && <img src={value.screenshot} alt="工具截图" />}
      {value.postActionScreenshot && <img src={value.postActionScreenshot} alt="动作后截图" />}
      {value.image && <img src={value.image} alt="生成图片" />}
      <pre>{formatResult(value)}</pre>
    </details>
  );
}

function TeamArtifacts({ message, value }) {
  const failed = Boolean(value.error);
  return (
    <div className={`artifact-stack ${failed ? 'failed' : ''}`}>
      <div className="artifact-stack-head">
        <div>
          <strong>{message.name} 完成</strong>
          <span>{value.objective || '团队并行产物'}</span>
        </div>
        <div className="artifact-stack-badge">{value.artifacts.length} 个产物</div>
      </div>
      <div className="artifact-grid">
        {value.artifacts.map((artifact) => <ArtifactCard key={artifact.url || artifact.title} artifact={artifact} />)}
      </div>
      {!!value.workers?.length && <details className="artifact-workers">
        <summary>查看子 Agent 结果</summary>
        <div className="artifact-worker-list">
          {value.workers.map((worker) => (
            <div key={`${worker.title}-${worker.artifactUrl || worker.summary}`} className={`artifact-worker ${worker.status}`}>
              <strong>{worker.title}</strong>
              <span>{worker.summary}</span>
            </div>
          ))}
        </div>
      </details>}
      {failed && <pre>{formatResult(value)}</pre>}
    </div>
  );
}

function ArtifactCard({ artifact }) {
  const href = artifact.url || artifact.path || '#';
  function openArtifact(event) {
    if (!href || href === '#') {
      event.preventDefault();
      return;
    }
    const target = resolveArtifactUrl(href);
    event.preventDefault();
    window.open(target, '_blank', 'noopener,noreferrer');
  }
  return (
    <a className="artifact-card" href={resolveArtifactUrl(href)} target="_blank" rel="noreferrer" onClick={openArtifact}>
      <div className="artifact-card-top">
        <span className={`artifact-kind kind-${artifact.kind || 'text'}`}>{artifact.kind || 'text'}</span>
        <span className="artifact-open"><ExternalLink size={13} />{artifact.openLabel || '打开'}</span>
      </div>
      <strong>{artifact.title || '未命名产物'}</strong>
      <p>{artifact.summary || '点击打开产物'}</p>
    </a>
  );
}

function resolveArtifactUrl(href) {
  const value = String(href || '#');
  if (value === '#') return value;
  try {
    return new URL(value, window.location.origin).toString();
  } catch {
    return value;
  }
}

function Approval({ message, onApproval }) {
  const resolved = message.status !== 'pending';
  return (
    <div className={`approval ${resolved ? 'resolved' : ''}`}>
      <span className="approval-icon">{resolved ? <Circle size={15} /> : <AlertTriangle size={16} />}</span>
      <div className="approval-copy"><strong>{resolved ? '审批已处理' : '需要你的批准'}</strong><span>{message.summary}</span></div>
      {!resolved && <div className="approval-actions">
        <button className="deny" onClick={() => onApproval(message.id, 'denied')}><X size={14} />拒绝</button>
        <button className="approve" onClick={() => onApproval(message.id, 'approved')}><Check size={14} />批准</button>
      </div>}
      {resolved && <span className="decision">{message.status === 'approved' ? '已批准' : '已拒绝'}</span>}
    </div>
  );
}

function formatResult(value) {
  if (value.stdout || value.stderr) return [value.stdout, value.stderr].filter(Boolean).join('\n').slice(0, 6000);
  if (value.text) return value.text.slice(0, 3000);
  return JSON.stringify(value, null, 2).slice(0, 6000);
}

function toolStatusLabel(status) {
  return {
    queued: '排队中',
    running: '正在执行',
    completed: '已完成',
    failed: '执行失败',
  }[status || 'queued'] || '排队中';
}

function Markdown({ content }) {
  const blocks = useMemo(() => {
    try {
      return renderMarkdownBlocks(content);
    } catch {
      return [{ type: 'paragraph', text: String(content || '') }];
    }
  }, [content]);
  return blocks.map((block, index) => <MarkdownBlock key={`${block.type}-${index}`} block={block} />);
}

function MarkdownBlock({ block }) {
  if (block.type === 'heading') {
    const Tag = `h${Math.min(6, block.level + 1)}`;
    return <Tag>{renderInline(block.inline)}</Tag>;
  }
  if (block.type === 'math_block') {
    return <MathBlock tex={block.text} />;
  }
  if (block.type === 'table') {
    return (
      <div className="markdown-table-wrap">
        <table>
          <thead>
            <tr>{block.headers.map((cell, index) => <th key={index}>{renderInline(cell)}</th>)}</tr>
          </thead>
          <tbody>
            {block.rows.map((row, rowIndex) => (
              <tr key={rowIndex}>
                {row.map((cell, cellIndex) => <td key={cellIndex}>{renderInline(cell)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  if (block.type === 'list') {
    return <ul>{block.items.map((item, index) => <li key={index}>{renderInline(item)}</li>)}</ul>;
  }
  if (block.type === 'quote') {
    return <blockquote>{renderInline(block.text)}</blockquote>;
  }
  if (block.type === 'code') {
    return <pre><code>{block.code}</code></pre>;
  }
  if (block.type === 'hr') {
    return <hr />;
  }
  return <p>{renderInline(block.text)}</p>;
}

function MarkdownInline({ content }) {
  const parts = useMemo(() => {
    try {
      return parseInlineMarkdown(content);
    } catch {
      return [{ type: 'text', text: String(content || '') }];
    }
  }, [content]);
  return <>{parts.map((part, index) => renderPart(part, index))}</>;
}

function renderInline(content) {
  return <MarkdownInline content={content} />;
}

function renderPart(part, index) {
  if (part.type === 'strong') return <strong key={index}>{part.text}</strong>;
  if (part.type === 'em') return <em key={index}>{part.text}</em>;
  if (part.type === 'code') return <code key={index}>{part.text}</code>;
  if (part.type === 'math_inline') return <MathInline key={index} tex={part.text} />;
  if (part.type === 'math_block') return <MathBlock key={index} tex={part.text} />;
  if (part.type === 'link') return <a key={index} href={part.href} target="_blank" rel="noreferrer">{part.text}</a>;
  return <span key={index}>{part.text}</span>;
}

function renderMarkdownBlocks(content = '') {
  const lines = String(content || '').replace(/\r\n/g, '\n').split('\n');
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i += 1;
      continue;
    }
    if (/^#{1,6}\s+/.test(line)) {
      const match = line.match(/^(#{1,6})\s+(.*)$/);
      blocks.push({ type: 'heading', level: match[1].length, inline: match[2] });
      i += 1;
      continue;
    }
    const trimmed = line.trim();
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }
    if (trimmed === '$$' || trimmed === '\\[' || /^\$\$(.+)\$\$$/.test(trimmed) || /^\\\[(.+)\\\]$/.test(trimmed)) {
      const inline = trimmed.match(/^\$\$(.+)\$\$$/) || trimmed.match(/^\\\[(.+)\\\]$/);
      if (inline) {
        blocks.push({ type: 'math_block', text: inline[1].trim() });
        i += 1;
        continue;
      }
      const math = [];
      i += 1;
      let closed = false;
      while (i < lines.length) {
        const closing = lines[i].trim();
        if (closing === '$$' || closing === '\\]') {
          closed = true;
          i += 1;
          break;
        }
        math.push(lines[i]);
        i += 1;
      }
      if (closed) {
        blocks.push({ type: 'math_block', text: math.join('\n').trim() });
        continue;
      }
      blocks.push({ type: 'paragraph', text: [trimmed, ...math].join(' ') });
      continue;
    }
    if (isStandaloneMathLine(trimmed)) {
      blocks.push({ type: 'math_block', text: trimmed });
      i += 1;
      continue;
    }
    const table = parseMarkdownTable(lines, i);
    if (table) {
      blocks.push({ type: 'table', headers: table.headers, rows: table.rows });
      i = table.nextIndex;
      continue;
    }
    if (/^\s*([-*+]|\d+\.)\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*([-*+]|\d+\.)\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*([-*+]|\d+\.)\s+/, ''));
        i += 1;
      }
      blocks.push({ type: 'list', items });
      continue;
    }
    if (/^>\s?/.test(line)) {
      const parts = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        parts.push(lines[i].replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push({ type: 'quote', text: parts.join(' ') });
      continue;
    }
    if (/^```/.test(line)) {
      const code = [];
      i += 1;
      while (i < lines.length && !/^```/.test(lines[i])) {
        code.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({ type: 'code', code: code.join('\n') });
      continue;
    }
    const text = [line];
    i += 1;
    while (i < lines.length && lines[i].trim() && !/^#{1,6}\s+/.test(lines[i]) && !/^\s*([-*+]|\d+\.)\s+/.test(lines[i]) && !/^>\s?/.test(lines[i]) && !/^```/.test(lines[i]) && !isMathBlockDelimiter(lines[i].trim())) {
      text.push(lines[i]);
      i += 1;
    }
    blocks.push({ type: 'paragraph', text: text.join(' ') });
  }
  return blocks;
}

function parseInlineMarkdown(text = '') {
  const input = String(text);
  const parts = [];
  let index = 0;
  while (index < input.length) {
    const rest = input.slice(index);
    const bracketBlockMath = rest.match(/^\\\[((?:[\s\S]*?))\\\]/);
    if (bracketBlockMath) {
      parts.push({ type: 'math_block', text: bracketBlockMath[1].trim() });
      index += bracketBlockMath[0].length;
      continue;
    }
    const parenInlineMath = rest.match(/^\\\((.+?)\\\)/);
    if (parenInlineMath) {
      parts.push({ type: 'math_inline', text: parenInlineMath[1].trim() });
      index += parenInlineMath[0].length;
      continue;
    }
    const dollarBlockMath = rest.match(/^\$\$([\s\S]+?)\$\$/);
    if (dollarBlockMath) {
      parts.push({ type: 'math_block', text: dollarBlockMath[1].trim() });
      index += dollarBlockMath[0].length;
      continue;
    }
    const dollarInlineMath = rest.match(/^\$([^\n$]+?)\$/);
    if (dollarInlineMath) {
      parts.push({ type: 'math_inline', text: dollarInlineMath[1].trim() });
      index += dollarInlineMath[0].length;
      continue;
    }
    const link = rest.match(/^\[([^\]]+)\]\(([^)]+)\)/);
    if (link) {
      parts.push({ type: 'link', text: link[1], href: link[2] });
      index += link[0].length;
      continue;
    }
    const strong = rest.match(/^\*\*([^*]+)\*\*/);
    if (strong) {
      parts.push({ type: 'strong', text: strong[1] });
      index += strong[0].length;
      continue;
    }
    const em = rest.match(/^\*([^*]+)\*/);
    if (em) {
      parts.push({ type: 'em', text: em[1] });
      index += em[0].length;
      continue;
    }
    const code = rest.match(/^`([^`]+)`/);
    if (code) {
      parts.push({ type: 'code', text: code[1] });
      index += code[0].length;
      continue;
    }
    const nextSpecial = rest.search(/\[|\*|`|\$|\\/);
    if (nextSpecial <= 0) {
      parts.push({ type: 'text', text: input[index] });
      index += 1;
      continue;
    }
    const end = index + nextSpecial;
    parts.push({ type: 'text', text: input.slice(index, end) });
    index = end;
  }
  return parts.filter((part) => part.text !== '');
}

function MathInline({ tex }) {
  return <span className="math-inline" dangerouslySetInnerHTML={{ __html: renderKatex(tex, false) }} />;
}

function MathBlock({ tex }) {
  return <div className="math-block" dangerouslySetInnerHTML={{ __html: renderKatex(tex, true) }} />;
}

function renderKatex(tex, displayMode) {
  try {
    return katex.renderToString(tex, { displayMode, throwOnError: false, strict: 'ignore' });
  } catch {
    return escapeHtml(displayMode ? `$$${tex}$$` : `$${tex}$`);
  }
}

function isMathBlockDelimiter(value) {
  return value === '$$' || value === '\\[' || value === '\\]' || /^\$\$(.+)\$\$$/.test(value) || /^\\\[(.+)\\\]$/.test(value);
}

function parseMarkdownTable(lines, startIndex) {
  const headerLine = lines[startIndex]?.trim();
  const separatorLine = lines[startIndex + 1]?.trim();
  if (!headerLine || !separatorLine) return null;
  if (!headerLine.includes('|')) return null;
  const headers = splitTableRow(headerLine);
  const separatorCells = splitTableRow(separatorLine);
  if (!headers.length || separatorCells.length !== headers.length) return null;
  if (separatorCells.some((cell) => !/^:?-{3,}:?$/.test(cell))) return null;
  const rows = [];
  let index = startIndex + 2;
  while (index < lines.length) {
    const rowLine = lines[index].trim();
    if (!rowLine || !rowLine.includes('|')) break;
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(rowLine)) break;
    rows.push(splitTableRow(rowLine));
    index += 1;
  }
  if (!headers.length || !rows.length) return null;
  return { headers, rows, nextIndex: index };
}

function splitTableRow(line) {
  return line.replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim());
}

function isStandaloneMathLine(value) {
  if (!value) return false;
  if (/^(-{3,}|\*{3,}|_{3,})$/.test(value)) return false;
  if (/[一-龥]/.test(value)) return false;
  if (!/[=^_\\{}×÷*/+-]/.test(value)) return false;
  if (!/\\[A-Za-z]+/.test(value) && !/[=^_{}×÷*/+-]/.test(value)) return false;
  if (/^[\d\s.,:;'"(){}[\]\\/*+=^_-]+$/.test(value)) return true;
  return /\\[A-Za-z]+/.test(value) || /\b\d/.test(value);
}

function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
