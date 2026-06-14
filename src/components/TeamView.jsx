import { CheckCircle2, ExternalLink, MonitorCog, PackageCheck, Send, UsersRound } from 'lucide-react';

const employeeNames = ['林溪', '周澈', '顾南', '沈一', '许岚', '陈序', '苏禾', '叶宁'];
const employeeRoles = ['研究员', '架构师', '撰写员', '质检员', '工程师', '分析师', '设计师', '交付员'];

export function TeamView({ agents = [] }) {
  const employees = agents.map((agent, index) => ({
    ...agent,
    personName: employeeNames[index % employeeNames.length],
    personRole: employeeRoles[index % employeeRoles.length],
    deskSlot: index % 8,
  }));
  const completed = employees.filter((agent) => agent.status === 'completed').length;
  const working = Math.max(0, employees.length - completed);
  const allDone = employees.length > 0 && completed === employees.length;
  const phase = allDone ? 'submitting' : working ? 'working' : 'dispatching';

  return (
    <section className={`teamview office-phase-${phase}`} aria-label="TeamView">
      <div className="teamview-header">
        <div>
          <span>TeamView</span>
          <strong>Cogent 办公室</strong>
        </div>
        <div className="teamview-metrics">
          <span><UsersRound size={14} />{employees.length}</span>
          <span><MonitorCog size={14} />{working}</span>
          <span><CheckCircle2 size={14} />{completed}</span>
        </div>
      </div>

      <div className="teamview-body">
        <div className="office-scene">
          <div className="office-wall">
            <span>Cogent Team Ops</span>
            <i />
          </div>
          <div className="office-carpet" />

          <div className="courier-track" aria-hidden="true">
            <Person className="courier-person" name="Niko" variant="courier" />
            <div className="task-parcel"><Send size={12} /><span>任务</span></div>
          </div>

          <div className="director-zone">
            <div className="director-desk">
              <div className="director-screen">
                <span />
                <span />
                <span />
              </div>
              <strong>Zihang</strong>
              <small>任务总监</small>
            </div>
            <Person className="director-person" name="Zihang" variant="director" />
            <div className="director-inbox"><PackageCheck size={13} />收件</div>
          </div>

          <div className="dispatch-streams" aria-hidden="true">
            {employees.map((agent) => <span key={`dispatch-${agent.id}`} className={`dispatch-note note-${agent.deskSlot}`}>{agent.index + 1}</span>)}
            {employees.filter((agent) => agent.status === 'completed').map((agent) => (
              <span key={`return-${agent.id}`} className={`return-note note-${agent.deskSlot}`}>产物</span>
            ))}
          </div>

          <div className="employee-grid">
            {employees.map((agent) => <EmployeeDesk key={agent.id} agent={agent} />)}
          </div>
        </div>

        <div className="office-roster">
          {employees.map((agent) => (
            <article key={`roster-${agent.id}`} className={`office-roster-card status-${agent.status}`}>
              <div>
                <strong>{agent.personName}</strong>
                <span>{agent.personRole} · {statusLabel(agent.status)}</span>
              </div>
              <p>{agent.summary || agent.prompt || agent.title}</p>
              {agent.artifactUrl && (
                <a href={resolveArtifactHref(agent.artifactUrl)} target="_blank" rel="noreferrer" title="打开产物">
                  <ExternalLink size={13} />产物
                </a>
              )}
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function EmployeeDesk({ agent }) {
  const done = agent.status === 'completed';
  const failed = agent.status === 'failed';
  return (
    <div className={`office-desk desk-${agent.deskSlot} ${done ? 'done' : 'working'} ${failed ? 'failed' : ''}`}>
      <div className="desk-name">
        <strong>{agent.personName}</strong>
        <span>{agent.personRole}</span>
      </div>
      <div className="mini-monitor">
        <span />
        <span />
        <span />
      </div>
      <Person className="employee-person" name={agent.personName} variant={`employee-${agent.deskSlot}`} />
      <div className="desk-keyboard">
        <i />
        <i />
        <i />
      </div>
      <div className="artifact-submit"><PackageCheck size={12} /><span>产物</span></div>
    </div>
  );
}

function Person({ className, name, variant }) {
  return (
    <div className={`office-person ${className || ''} ${variant || ''}`} title={name}>
      <div className="person-hair" />
      <div className="person-head">
        <i />
        <i />
        <b />
      </div>
      <div className="person-body">
        <span />
      </div>
      <div className="person-arm arm-left" />
      <div className="person-arm arm-right" />
      <div className="person-leg leg-left" />
      <div className="person-leg leg-right" />
    </div>
  );
}

function statusLabel(status) {
  return {
    queued: '等待派工',
    running: '正在工作',
    completed: '已提交',
    failed: '需要协助',
  }[status] || '正在工作';
}

function resolveArtifactHref(href) {
  const value = String(href || '#');
  if (value === '#') return value;
  try {
    return new URL(value, window.location.origin).toString();
  } catch {
    return value;
  }
}
