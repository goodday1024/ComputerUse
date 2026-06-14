import { Bot, LogOut, MessageSquareText, MoreHorizontal, PanelLeftClose, Plus, Settings, Trash2 } from 'lucide-react';

export function Sidebar({ sessions, activeId, onSelect, onCreate, onDelete, onSettings, collapsed, onCollapse, user, onLogout }) {
  if (collapsed) {
    return (
      <aside className="sidebar sidebar-collapsed">
        <button className="brand-mark" onClick={onCollapse} title="展开侧栏"><Bot size={18} /></button>
        <button className="icon-button" onClick={onCreate} title="新建任务"><Plus size={17} /></button>
        <span className="sidebar-spacer" />
        <button className="icon-button" onClick={onSettings} title="设置"><Settings size={17} /></button>
        <button className="icon-button" onClick={onLogout} title="退出登录"><LogOut size={17} /></button>
      </aside>
    );
  }

  return (
    <aside className="sidebar">
      <div className="sidebar-top">
        <div className="brand-lockup"><span className="brand-mark"><Bot size={18} /></span><strong>Cogent</strong></div>
        <button className="icon-button" onClick={onCollapse} title="收起侧栏"><PanelLeftClose size={17} /></button>
      </div>
      <button className="new-task" onClick={onCreate}><Plus size={16} />新任务</button>
      <div className="section-label"><span>最近任务</span><MoreHorizontal size={15} /></div>
      <div className="session-list">
        {sessions.map((session) => (
          <button className={`session-row ${session.id === activeId ? 'active' : ''}`} key={session.id} onClick={() => onSelect(session.id)}>
            <MessageSquareText size={15} />
            <span>{session.title}</span>
            <span className="session-time">{relativeTime(session.updatedAt)}</span>
            <span className="delete-session" role="button" tabIndex={0} title="删除" onClick={(event) => { event.stopPropagation(); onDelete(session.id); }}><Trash2 size={13} /></span>
          </button>
        ))}
        {!sessions.length && <p className="empty-copy">还没有任务。创建一个任务开始。</p>}
      </div>
      <div className="sidebar-bottom">
        <div className="sidebar-account">
          <strong>{user?.name || 'Cogent'}</strong>
          <span>{user?.email || 'LOCAL · 0.1'}</span>
        </div>
        <div className="sidebar-bottom-actions">
          <button className="icon-button" onClick={onSettings} title="设置"><Settings size={16} /></button>
          <button className="icon-button" onClick={onLogout} title="退出登录"><LogOut size={16} /></button>
        </div>
      </div>
    </aside>
  );
}

function relativeTime(value) {
  const diff = Date.now() - new Date(value).getTime();
  if (diff < 60000) return '刚刚';
  if (diff < 3600000) return `${Math.floor(diff / 60000)} 分钟`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)} 小时`;
  return `${Math.floor(diff / 86400000)} 天`;
}
