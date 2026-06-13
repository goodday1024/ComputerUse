import { ArrowDown, ArrowUp, Check, CheckCircle2, CircleGauge, Folder, KeyRound, Pencil, ShieldCheck, SlidersHorizontal, Trash2, Wifi, WifiOff, X, XCircle } from 'lucide-react';
import { useEffect, useState } from 'react';

export function ContextPanel({ settings, session, onClose, onQueueUpdate, onQueueDelete, onQueueMove }) {
  const toolCalls = session?.messages?.filter((message) => message.role === 'tool_request').length || 0;
  const runningTools = session?.messages?.filter((message) => message.role === 'tool_request' && message.status === 'running').length || 0;
  const approvals = session?.messages?.filter((message) => message.role === 'approval' && message.status === 'pending').length || 0;
  const queue = session?.taskQueue || [];
  const queueVisible = queue.length > 0 || approvals > 0 || ['running', 'stopping'].includes(session?.runStatus);
  return (
    <aside className="context-panel">
      <div className="context-title"><span>运行上下文</span><button className="icon-button" onClick={onClose} title="关闭"><X size={15} /></button></div>
      <section className="context-section">
        <h3>环境</h3>
        <InfoRow icon={Folder} label="工作区" value={shortPath(settings.workspace)} />
        <InfoRow icon={settings.allowNetwork ? Wifi : WifiOff} label="网络" value={settings.allowNetwork ? '允许' : '已禁用'} />
        <InfoRow icon={KeyRound} label="API Key" value={settings.hasApiKey ? '已配置' : '未配置'} warning={!settings.hasApiKey} />
      </section>
      <section className="context-section">
        <h3>策略</h3>
        <InfoRow icon={ShieldCheck} label="审批" value={approvalLabels[settings.approvalMode]} />
        <InfoRow icon={SlidersHorizontal} label="推理" value={settings.reasoningEffort} />
        <InfoRow icon={CircleGauge} label="步骤上限" value={settings.maxSteps} />
        <InfoRow icon={CircleGauge} label="任务状态" value={runStatusLabels[session?.runStatus || 'idle']} />
      </section>
      <section className="context-section activity-section">
        <h3>本次任务</h3>
        <div className="metric-row"><span>工具调用</span><strong>{toolCalls}</strong></div>
        <div className="metric-row"><span>执行中</span><strong>{runningTools}</strong></div>
        <div className="metric-row"><span>等待审批</span><strong>{approvals}</strong></div>
        <div className="metric-row"><span>队列</span><strong>{queue.length}</strong></div>
        <div className="status-line"><CheckCircle2 size={14} />本地 API 已连接</div>
      </section>
      {queueVisible && <section className="context-section queue-section">
        <h3>任务队列</h3>
        {!queue.length && <p className="empty-copy">暂无排队任务。</p>}
        {queue.map((item, index) => (
          <QueueItem
            key={item.id}
            item={item}
            index={index}
            total={queue.length}
            onUpdate={onQueueUpdate}
            onDelete={onQueueDelete}
            onMove={onQueueMove}
          />
        ))}
      </section>}
    </aside>
  );
}

function QueueItem({ item, index, total, onUpdate, onDelete, onMove }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(item.content);

  useEffect(() => {
    setValue(item.content);
  }, [item.content]);

  async function save() {
    const content = value.trim();
    if (!content) return;
    await onUpdate?.(item.id, content);
    setValue(content);
    setEditing(false);
  }

  return (
    <div className="queue-item">
      <div className="queue-item-head">
        <strong>#{index + 1}</strong>
        <span>{item.status || 'queued'}</span>
      </div>
      {editing ? (
        <textarea value={value} onChange={(event) => setValue(event.target.value)} rows={4} />
      ) : (
        <p>{item.content}</p>
      )}
      <div className="queue-actions">
        <button type="button" onClick={() => onMove?.(item.id, 'up')} disabled={index === 0} title="上移"><ArrowUp size={13} />上移</button>
        <button type="button" onClick={() => onMove?.(item.id, 'down')} disabled={index === total - 1} title="下移"><ArrowDown size={13} />下移</button>
        {editing ? (
          <>
            <button type="button" onClick={save} disabled={!value.trim()} title="保存"><Check size={13} />保存</button>
            <button type="button" onClick={() => { setValue(item.content); setEditing(false); }} title="取消"><XCircle size={13} />取消</button>
          </>
        ) : (
          <button type="button" onClick={() => setEditing(true)} title="编辑"><Pencil size={13} />编辑</button>
        )}
        <button className="danger" type="button" onClick={() => onDelete?.(item.id)} title="删除"><Trash2 size={13} />删除</button>
      </div>
    </div>
  );
}

function InfoRow({ icon: Icon, label, value, warning }) {
  return <div className="info-row"><Icon size={15} /><span>{label}</span><strong className={warning ? 'warning' : ''}>{value}</strong></div>;
}

function shortPath(value = '') {
  const parts = value.split('/').filter(Boolean);
  return parts.length > 3 ? `…/${parts.slice(-2).join('/')}` : value;
}

const approvalLabels = { 'ask-always': '每次询问', 'ask-risky': '风险操作', 'never': '自动执行' };
const runStatusLabels = { idle: '空闲', running: '运行中', stopping: '停止中', stopped: '已停止', completed: '已完成', failed: '失败' };
