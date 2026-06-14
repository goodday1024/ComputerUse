import { Bot, LockKeyhole, Mail, UserRound } from 'lucide-react';
import { useState } from 'react';

export function AuthPage({ onSubmit, busy, error }) {
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const isRegister = mode === 'register';
  const canSubmit = email.trim() && password.length >= 8 && (!isRegister || name.trim());

  function submit(event) {
    event.preventDefault();
    if (!canSubmit || busy) return;
    onSubmit?.({ mode, name, email, password });
  }

  function switchMode(nextMode) {
    setMode(nextMode);
  }

  return (
    <main className="auth-page">
      <section className="auth-shell">
        <div className="auth-intro">
          <span className="brand-mark"><Bot size={19} /></span>
          <p className="eyebrow">COGENT</p>
          <h1>让本机 Agent 清楚地完成任务。</h1>
          <p>账号用于保护控制台入口。后续云端控制器和本地执行器配对也会沿用这套身份入口。</p>
        </div>
        <form className="auth-panel" onSubmit={submit}>
          <div className="auth-tabs" role="tablist" aria-label="认证模式">
            <button type="button" className={mode === 'login' ? 'active' : ''} onClick={() => switchMode('login')}>登录</button>
            <button type="button" className={mode === 'register' ? 'active' : ''} onClick={() => switchMode('register')}>注册</button>
          </div>
          <div className="auth-heading">
            <h2>{isRegister ? '创建账号' : '欢迎回来'}</h2>
            <p>{isRegister ? '密码至少 8 位，账号会保存在本地状态文件中。' : '使用已注册邮箱进入控制台。'}</p>
          </div>
          {isRegister && (
            <label className="auth-field">
              <span>姓名</span>
              <div><UserRound size={16} /><input value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" placeholder="你的名字" /></div>
            </label>
          )}
          <label className="auth-field">
            <span>邮箱</span>
            <div><Mail size={16} /><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" placeholder="you@example.com" /></div>
          </label>
          <label className="auth-field">
            <span>密码</span>
            <div><LockKeyhole size={16} /><input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete={isRegister ? 'new-password' : 'current-password'} placeholder="至少 8 位" /></div>
          </label>
          {error && <div className="auth-error">{error}</div>}
          <button className="auth-submit" type="submit" disabled={!canSubmit || busy}>{busy ? '处理中' : isRegister ? '注册并进入' : '登录'}</button>
        </form>
      </section>
    </main>
  );
}
