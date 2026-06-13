import { ArrowLeft, Camera, Check, ChevronRight, Cpu, Eye, FileText, Folder, KeyRound, Monitor, Moon, MousePointer2, Network, Palette, Save, Shield, Sun, Terminal, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';

const sections = [
  { id: 'model', label: '模型与 API', icon: Cpu },
  { id: 'environment', label: '运行环境', icon: Terminal },
  { id: 'permissions', label: '权限与审批', icon: Shield },
  { id: 'skills', label: '自定义 Skills', icon: FileText },
  { id: 'appearance', label: '外观', icon: Palette },
];

export function Settings({ settings, onSave, onClose, busy }) {
  const [draft, setDraft] = useState(settings);
  const [section, setSection] = useState('model');
  useEffect(() => setDraft(settings), [settings]);
  const set = (key, value) => setDraft((current) => ({ ...current, [key]: value }));

  return (
    <div className="settings-page">
      <header className="settings-header">
        <button className="icon-button" onClick={onClose} title="返回"><ArrowLeft size={17} /></button>
        <div><strong>设置</strong><span>配置 Operator Studio 的模型、环境和权限</span></div>
        <button className="save-settings" onClick={() => onSave(draft)} disabled={busy}><Save size={15} />{busy ? '保存中' : '保存设置'}</button>
      </header>
      <div className="settings-layout">
        <nav className="settings-nav">
          {sections.map(({ id, label, icon: Icon }) => <button key={id} className={section === id ? 'active' : ''} onClick={() => setSection(id)}><Icon size={16} /><span>{label}</span><ChevronRight size={14} /></button>)}
        </nav>
        <main className="settings-content">
          {section === 'model' && <ModelSettings draft={draft} set={set} />}
          {section === 'environment' && <EnvironmentSettings draft={draft} set={set} />}
          {section === 'permissions' && <PermissionSettings draft={draft} set={set} />}
          {section === 'skills' && <SkillSettings />}
          {section === 'appearance' && <AppearanceSettings draft={draft} set={set} />}
        </main>
      </div>
    </div>
  );
}

function ModelSettings({ draft, set }) {
  return <SettingsSection title="模型与 API" description="连接兼容 OpenAI Responses API 的模型服务。">
    <Field label="服务商"><Segmented value={draft.provider} options={[['openai', 'OpenAI'], ['compatible', '兼容服务']]} onChange={(value) => set('provider', value)} /></Field>
    <Field label="模型" hint="需支持 Responses API 与函数工具调用"><input value={draft.model} onChange={(e) => set('model', e.target.value)} placeholder="gpt-4.1" /></Field>
    <Field label="API Base URL"><input value={draft.baseUrl} onChange={(e) => set('baseUrl', e.target.value)} /></Field>
    <Field label="API Key" hint={draft.hasApiKey ? '已经配置。留空可继续使用当前密钥。' : '密钥保存在本地 data/state.json；也可使用 OPENAI_API_KEY。'}>
      <div className="input-with-icon"><KeyRound size={15} /><input type="password" value={draft.apiKey || ''} onChange={(e) => set('apiKey', e.target.value)} placeholder={draft.hasApiKey ? '••••••••••••••••' : 'sk-...'} /></div>
    </Field>
    <Field label="推理强度"><Segmented value={draft.reasoningEffort} options={[['low', '低'], ['medium', '中'], ['high', '高']]} onChange={(value) => set('reasoningEffort', value)} /></Field>
  </SettingsSection>;
}

function EnvironmentSettings({ draft, set }) {
  return <SettingsSection title="运行环境" description="工具调用只会在指定工作区和本机进程中执行。">
    <Field label="工作区" hint="读写文件与终端命令都限制在该目录"><div className="input-with-icon"><Folder size={15} /><input value={draft.workspace} onChange={(e) => set('workspace', e.target.value)} /></div></Field>
    <Field label="Shell"><div className="input-with-icon"><Terminal size={15} /><input value={draft.shell} onChange={(e) => set('shell', e.target.value)} /></div></Field>
    <Field label="浏览器"><select value={draft.browser} onChange={(e) => set('browser', e.target.value)}><option value="chromium">Chromium</option><option value="firefox">Firefox</option><option value="webkit">WebKit</option></select></Field>
    <ToggleRow icon={Eye} title="无头浏览器" description="在后台运行，不显示浏览器窗口" checked={draft.headless} onChange={(value) => set('headless', value)} />
    <Field label="浏览器默认视口" hint="浏览器工具启动和检查页面时使用的宽高">
      <div className="split-controls">
        <NumberControl label="宽" value={draft.viewportWidth} min="640" max="3840" onChange={(value) => set('viewportWidth', value)} />
        <NumberControl label="高" value={draft.viewportHeight} min="480" max="2400" onChange={(value) => set('viewportHeight', value)} />
      </div>
    </Field>
    <Field label="命令超时" hint="终端与搜索工具的默认执行上限">
      <NumberControl suffix="ms" value={draft.commandTimeoutMs} min="1000" max="120000" step="1000" onChange={(value) => set('commandTimeoutMs', value)} />
    </Field>
    <Field label="输出字符上限" hint="限制工具结果回传长度，避免上下文被大输出占满">
      <NumberControl value={draft.maxOutputChars} min="4000" max="120000" step="1000" onChange={(value) => set('maxOutputChars', value)} />
    </Field>
    <Field label="单次任务最大步骤"><div className="range-row"><input type="range" min="3" max="80" value={draft.maxSteps} onChange={(e) => set('maxSteps', Number(e.target.value))} /><output>{draft.maxSteps}</output></div></Field>
  </SettingsSection>;
}

function PermissionSettings({ draft, set }) {
  return <SettingsSection title="权限与审批" description="敏感动作默认暂停，并明确展示模型即将执行的操作。">
    <Field label="审批策略"><div className="choice-list">
      <Choice selected={draft.approvalMode === 'ask-always'} title="每次工具调用都询问" text="最严格，适合首次体验" onClick={() => set('approvalMode', 'ask-always')} />
      <Choice selected={draft.approvalMode === 'ask-risky'} title="仅风险操作询问" text="写文件、交互和危险命令需要批准" onClick={() => set('approvalMode', 'ask-risky')} />
      <Choice selected={draft.approvalMode === 'never'} title="自动执行" text="所有操作直接运行，风险最高" onClick={() => set('approvalMode', 'never')} />
    </div></Field>
    <ToggleRow icon={Folder} title="文件系统工具" description="允许列目录、读文件、搜索、写入和追加工作区文件" checked={draft.allowFilesystem} onChange={(value) => set('allowFilesystem', value)} />
    <ToggleRow icon={Terminal} title="终端命令工具" description="允许在工作区内运行配置的 shell 命令" checked={draft.allowTerminal} onChange={(value) => set('allowTerminal', value)} />
    <ToggleRow icon={Monitor} title="浏览器工具" description="允许模型控制 Playwright 浏览器" checked={draft.allowBrowser} onChange={(value) => set('allowBrowser', value)} />
    <ToggleRow icon={MousePointer2} title="电脑操控工具" description="允许截图，并通过坐标鼠标、滚动和键盘直接操作电脑" checked={draft.allowDesktop} onChange={(value) => set('allowDesktop', value)} />
    <ToggleRow icon={Camera} title="生图工具" description="允许 Agent 调用图像模型生成 PNG 并保存到 generated-images" checked={draft.allowImageGeneration} onChange={(value) => set('allowImageGeneration', value)} />
    <ToggleRow icon={FileText} title="Skill 调用" description="允许 Agent 发现并读取本机 Codex Skills 的调用说明和资源" checked={draft.allowSkills} onChange={(value) => set('allowSkills', value)} />
    <ToggleRow icon={Monitor} title="运行时保活" description="任务运行时自动调用 caffeinate 防止系统闲置睡眠；关盖强制睡眠仍可能中断任务" checked={draft.keepAwakeDuringRun} onChange={(value) => set('keepAwakeDuringRun', value)} />
    <ToggleRow icon={Network} title="允许外部网络" description="关闭后，浏览器只能访问 localhost" checked={draft.allowNetwork} onChange={(value) => set('allowNetwork', value)} />
    <Field label="域名白名单" hint="留空表示允许任意外部域名；支持逗号或换行分隔">
      <textarea value={draft.allowedDomains || ''} onChange={(e) => set('allowedDomains', e.target.value)} placeholder="example.com, docs.example.com" rows={3} />
    </Field>
    <ToggleRow icon={Camera} title="自动截图" description="浏览器动作后自动附带当前视口截图；显式截图命令不受影响" checked={draft.autoScreenshot} onChange={(value) => set('autoScreenshot', value)} />
    <div className="permission-note"><Shield size={17} /><div><strong>macOS 系统权限</strong><span>桌面键盘动作与截图可能需要在“系统设置 → 隐私与安全性”中允许终端使用辅助功能和屏幕录制。</span></div></div>
  </SettingsSection>;
}

function AppearanceSettings({ draft, set }) {
  return <SettingsSection title="外观" description="选择适合你工作环境的界面主题。">
    <div className="theme-grid">
      <Theme icon={Monitor} label="跟随系统" value="system" selected={draft.theme === 'system'} onClick={() => set('theme', 'system')} />
      <Theme icon={Sun} label="浅色" value="light" selected={draft.theme === 'light'} onClick={() => set('theme', 'light')} />
      <Theme icon={Moon} label="深色" value="dark" selected={draft.theme === 'dark'} onClick={() => set('theme', 'dark')} />
    </div>
  </SettingsSection>;
}

function SkillSettings() {
  const [skills, setSkills] = useState([]);
  const [selected, setSelected] = useState('');
  const [draft, setDraft] = useState('');
  const [newName, setNewName] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const skillFileRef = useRef(null);
  const skillFolderRef = useRef(null);

  useEffect(() => {
    loadSkills();
  }, []);

  async function loadSkills(nextSelected = selected) {
    setBusy(true);
    setMessage('');
    try {
      const list = await api.listSkills();
      setSkills(list);
      const target = list.find((skill) => skill.name === nextSelected) || list.find((skill) => !skill.system) || list[0];
      if (target) await loadSkill(target.name, list);
    } catch (error) {
      setMessage(error.message || String(error));
    } finally {
      setBusy(false);
    }
  }

  async function loadSkill(name, list = skills) {
    setBusy(true);
    setMessage('');
    try {
      const value = await api.getSkill(name);
      setSelected(value.name);
      setDraft(value.content || '');
      setSkills((current) => current.length ? current : list);
    } catch (error) {
      setMessage(error.message || String(error));
    } finally {
      setBusy(false);
    }
  }

  async function createSkill() {
    setBusy(true);
    setMessage('');
    try {
      const created = await api.createSkill({
        name: newName,
        description: newDescription,
        content: `## When To Use\n\nUse this skill when...\n\n## Workflow\n\n1. Inspect the task context.\n2. Follow this custom procedure.\n3. Validate the result before responding.`,
      });
      setNewName('');
      setNewDescription('');
      await loadSkills(created.name);
      setMessage(`已创建 ${created.name}`);
    } catch (error) {
      setMessage(error.message || String(error));
    } finally {
      setBusy(false);
    }
  }

  async function saveSkill() {
    if (!selected) return;
    setBusy(true);
    setMessage('');
    try {
      const saved = await api.updateSkill(selected, draft);
      await loadSkills(saved.name);
      setMessage(`已保存 ${saved.name}`);
    } catch (error) {
      setMessage(error.message || String(error));
    } finally {
      setBusy(false);
    }
  }

  async function removeSkill() {
    if (!selected) return;
    const current = skills.find((skill) => skill.name === selected);
    if (current?.system) return;
    setBusy(true);
    setMessage('');
    try {
      await api.deleteSkill(selected);
      setSelected('');
      setDraft('');
      await loadSkills('');
      setMessage(`已删除 ${selected}`);
    } catch (error) {
      setMessage(error.message || String(error));
    } finally {
      setBusy(false);
    }
  }

  async function importSkill(event, mode) {
    const files = [...(event.target.files || [])];
    event.target.value = '';
    if (!files.length) return;
    setBusy(true);
    setMessage('');
    try {
      const imported = await api.importSkill({ files, overwrite: false });
      await loadSkills(imported.name);
      setMessage(`已上传 ${imported.name}`);
    } catch (error) {
      setMessage(`${mode === 'folder' ? '文件夹' : '文件'}上传失败：${error.message || String(error)}`);
    } finally {
      setBusy(false);
    }
  }

  const selectedSkill = skills.find((skill) => skill.name === selected);

  return <SettingsSection title="自定义 Skills" description="创建和编辑本机 Codex Skills。自定义 Skill 会保存到 ~/.codex/skills，并可被 Agent 通过 Skill 调用工具读取。">
    <div className="skill-manager">
      <div className="skill-list">
        {skills.map((skill) => (
          <button type="button" key={`${skill.directory}-${skill.name}`} className={skill.name === selected ? 'selected' : ''} onClick={() => loadSkill(skill.name)} disabled={busy}>
            <strong>{skill.name}</strong>
            <small>{skill.system ? '系统 Skill · 只读' : skill.description || '自定义 Skill'}</small>
          </button>
        ))}
      </div>
      <div className="skill-editor">
        <div className="skill-upload-panel">
          <input ref={skillFileRef} className="file-input" type="file" accept=".md,text/markdown,text/plain" onChange={(event) => importSkill(event, 'file')} />
          <input ref={skillFolderRef} className="file-input" type="file" multiple webkitdirectory="" onChange={(event) => importSkill(event, 'folder')} />
          <button type="button" className="tool-button" onClick={() => skillFileRef.current?.click()} disabled={busy}><FileText size={15} />上传 SKILL.md</button>
          <button type="button" className="tool-button" onClick={() => skillFolderRef.current?.click()} disabled={busy}><Folder size={15} />上传 Skill 文件夹</button>
          <small>上传内容必须包含 SKILL.md；同名 Skill 默认不会覆盖。</small>
        </div>
        <Field label="新建 Skill" hint="名称会规范化为小写连字符形式">
          <div className="skill-create-row">
            <input value={newName} onChange={(event) => setNewName(event.target.value)} placeholder="my-workflow" />
            <button type="button" className="tool-button" onClick={createSkill} disabled={busy || !newName.trim()}>创建</button>
          </div>
        </Field>
        <Field label="描述" hint="用于帮助 Agent 判断何时触发该 Skill">
          <input value={newDescription} onChange={(event) => setNewDescription(event.target.value)} placeholder="Use when..." />
        </Field>
        <Field label={selectedSkill ? `编辑 ${selectedSkill.name}` : '编辑 Skill'} hint={selectedSkill?.system ? '系统 Skill 只能查看，不能保存或删除' : '必须保留 name 和 description frontmatter'}>
          <textarea className="skill-textarea" value={draft} onChange={(event) => setDraft(event.target.value)} rows={18} readOnly={selectedSkill?.system || busy} />
        </Field>
        <div className="skill-actions">
          <button type="button" className="save-settings" onClick={saveSkill} disabled={busy || !selected || selectedSkill?.system}><Save size={15} />保存 Skill</button>
          <button type="button" className="tool-button" onClick={removeSkill} disabled={busy || !selected || selectedSkill?.system}><X size={15} />删除</button>
          {message && <span>{message}</span>}
        </div>
      </div>
    </div>
  </SettingsSection>;
}

function SettingsSection({ title, description, children }) { return <section className="settings-section"><div className="settings-intro"><h1>{title}</h1><p>{description}</p></div><div className="settings-fields">{children}</div></section>; }
function Field({ label, hint, children }) { return <label className="field"><span className="field-copy"><strong>{label}</strong>{hint && <small>{hint}</small>}</span><span className="field-control">{children}</span></label>; }
function Segmented({ value, options, onChange }) { return <span className="segmented">{options.map(([id, label]) => <button type="button" key={id} className={value === id ? 'active' : ''} onClick={() => onChange(id)}>{label}</button>)}</span>; }
function NumberControl({ label, suffix, value, onChange, ...props }) { return <span className="number-control">{label && <span>{label}</span>}<input type="number" value={value} onChange={(e) => onChange(Number(e.target.value))} {...props} />{suffix && <small>{suffix}</small>}</span>; }
function ToggleRow({ icon: Icon, title, description, checked, onChange }) { return <button type="button" className="toggle-row" onClick={() => onChange(!checked)}><Icon size={16} /><span><strong>{title}</strong><small>{description}</small></span><i className={checked ? 'checked' : ''}><b /></i></button>; }
function Choice({ selected, title, text, onClick }) { return <button type="button" className={`choice ${selected ? 'selected' : ''}`} onClick={onClick}><span>{selected ? <Check size={14} /> : <X size={14} />}</span><div><strong>{title}</strong><small>{text}</small></div></button>; }
function Theme({ icon: Icon, label, selected, onClick }) { return <button type="button" className={`theme-choice ${selected ? 'selected' : ''}`} onClick={onClick}><div><Icon size={22} /></div><span>{label}</span>{selected && <Check size={14} />}</button>; }
