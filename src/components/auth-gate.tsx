import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { ADMIN_PASSWORD_MAX_LENGTH, isValidAdminPassword, sanitizeAdminPassword, sanitizeLoginPassword } from '@/lib/admin-password';
import { isHttpsPanel, ssoProviderLogo, ssoStartUrl, takeSsoResult, type SsoLoginProvider } from '@/lib/sso';
import { PANEL_LOGGED_OUT } from '@/lib/panel-session';

/**
 * WebUI 登录门（C#34）。挂在 AppRouter 外层：
 * - 先查 /api/auth/status；未设口令或已登录 → 直接渲染应用。
 * - 局域网访问且尚未设口令 → 提示先到手机上设置，不提供设密表单。
 * - 设了口令且未登录 → 显示登录框，登录成功后写入会话 Cookie（浏览器自动随后续请求带上）。
 * - 登录框只收标准字符。旧口令含有中文等字符的（nonstandard_password）：核心确定时直接显示更换口令页，
 *   只存了哈希而无从确定时，登录框下方提供进入更换口令页的入口。
 * 探测失败（后端不可达）时放行，避免把用户锁在外面。
 */
export const AuthGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { t } = useTranslation();
  const [state, setState] = useState<'loading' | 'login' | 'setup' | 'wait_device' | 'change' | 'ok'>('loading');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [newPw, setNewPw] = useState('');
  const [newPw2, setNewPw2] = useState('');
  const [trustDevice, setTrustDevice] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  // 旧口令是否含有登录框不收的字符：yes 确定有，unknown 无从确定，no 没有
  const [nonstandard, setNonstandard] = useState('no');
  const [ssoProviders, setSsoProviders] = useState<SsoLoginProvider[]>([]);

  const check = async () => {
    try {
      const r = await fetch('/api/auth/status');
      const j = await r.json();
      const d = j.data || {};
      setSsoProviders(Array.isArray(d.sso) ? d.sso : []);
      setNonstandard(d.nonstandard_password || 'no');
      if (d.passwordless) setState('ok');
      else if (d.setup_on_device) setState('wait_device');
      else if (d.need_setup) setState('setup');
      else if (d.required && !d.authed) setState('login');
      else setState('ok');
    } catch {
      setState('ok');
    }
  };
  useEffect(() => {
    const loggedOut = () => {
      setPw(''); setPw2(''); setNewPw(''); setNewPw2('');
      setTrustDevice(false); setErr(''); setBusy(false); setState('login');
    };
    window.addEventListener(PANEL_LOGGED_OUT, loggedOut);
    // 第三方登录回调带回的结果只显示一次，随即从地址栏清掉。
    const result = takeSsoResult();
    if (result.error) setErr(t(result.error));
    void check();
    return () => window.removeEventListener(PANEL_LOGGED_OUT, loggedOut);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (state !== 'wait_device') return;
    const timer = window.setInterval(() => { void check(); }, 4000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const setup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidAdminPassword(pw)) { setErr(t('auth.setup_short')); return; }
    if (pw !== pw2) { setErr(t('auth.setup_mismatch')); return; }
    setBusy(true); setErr('');
    try {
      const r = await fetch('/api/auth/setup', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: pw, trust_device: trustDevice }),
      });
      if (!r.ok) { setErr(t('auth.setup_short')); setBusy(false); return; }
      setPw(''); setPw2(''); setState('ok');
    } catch {
      setErr(t('auth.error'));
    }
    setBusy(false);
  };

  const login = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      const r = await fetch('/api/auth/login', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: pw, trust_device: trustDevice }),
      });
      const j = await r.json();
      if (j?.data?.must_change_password) {
        setNewPw(''); setNewPw2(''); setErr(''); setState('change'); setBusy(false); return;
      }
      if (!r.ok || j?.code !== 0) { setErr(t('auth.wrong')); setBusy(false); return; }
      setPw(''); setNonstandard('no');
      setState('ok');
    } catch {
      setErr(t('auth.error'));
    }
    setBusy(false);
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidAdminPassword(newPw)) { setErr(t('auth.setup_short')); return; }
    if (newPw !== newPw2) { setErr(t('auth.setup_mismatch')); return; }
    setBusy(true); setErr('');
    try {
      const r = await fetch('/api/auth/login', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: pw, new_password: newPw, trust_device: trustDevice }),
      });
      const j = await r.json();
      if (!r.ok || j?.code !== 0) { setErr(t(r.status === 401 ? 'auth.wrong' : 'auth.change_failed')); setBusy(false); return; }
      setPw(''); setNewPw(''); setNewPw2(''); setNonstandard('no'); setState('ok');
    } catch {
      setErr(t('auth.error'));
    }
    setBusy(false);
  };
  const ssoLogin = ssoProviders.length > 0 && (
    <div className="mt-5 space-y-2">
      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        <span className="h-px flex-1 bg-border" />{t('sso.login_divider')}<span className="h-px flex-1 bg-border" />
      </div>
      {ssoProviders.map((provider) => {
        const logo = ssoProviderLogo(provider);
        return (
          <button
            key={provider.id}
            type="button"
            disabled={!isHttpsPanel()}
            onClick={() => { window.location.href = ssoStartUrl(provider.id); }}
            className="flex w-full items-center justify-center gap-2 rounded-md border bg-background px-3 py-2 text-sm font-medium transition-colors hover:bg-muted disabled:opacity-50"
          >
            {logo && <img src={logo} alt="" aria-hidden="true" className="h-4 w-4 shrink-0 object-contain" />}
            {t('sso.login_with', { name: provider.kind === 'bdc' ? t('sso.bdc_name') : provider.name })}
          </button>
        );
      })}
      {!isHttpsPanel() && <p className="text-xs text-muted-foreground">{t('sso.https_required')}</p>}
    </div>
  );
  if (state === 'loading') return <div role="status" aria-label={t('common.loading')} className="flex min-h-screen items-center justify-center"><div className="h-10 w-10 animate-spin rounded-full border-4 border-muted border-t-primary" /></div>;
  if (state === 'ok') return <>{children}</>;

  if (state === 'wait_device') {
    return (
      <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-background text-foreground px-4">
        <div aria-hidden className="login-orb login-orb-a" />
        <div aria-hidden className="login-orb login-orb-b" />
        <div data-testid="auth-setup-on-device" data-skin="card" className="relative w-full max-w-sm rounded-xl border bg-card/95 p-8 shadow-lg backdrop-blur-sm">
          <div className="mb-7 text-center">
            <img src="./favicon.svg" alt="Dice!Next" className="mx-auto mb-4 h-16 w-16" />
            <h1 className="text-2xl font-bold tracking-tight">Dice!Next</h1>
            <p className="mt-0.5 text-sm font-medium text-muted-foreground">{t('auth.setup_on_device_title')}</p>
          </div>
          <p className="mb-3 text-sm text-muted-foreground">{t('auth.setup_on_device_desc')}</p>
          <p className="mb-6 text-sm text-muted-foreground">{t('auth.setup_on_device_hint')}</p>
          <button
            type="button"
            onClick={() => { void check(); }}
            className="w-full rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            {t('auth.setup_on_device_retry')}
          </button>
        </div>
        <p className="relative mt-6 text-xs text-muted-foreground">Dice!Next © 2025-2026 DiceZone</p>
      </div>
    );
  }

  if (state === 'setup') {
    return (
      <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-background text-foreground px-4">
        <div aria-hidden className="login-orb login-orb-a" />
        <div aria-hidden className="login-orb login-orb-b" />

        <form onSubmit={setup} data-skin="card" className="relative w-full max-w-sm rounded-xl border bg-card/95 p-8 shadow-lg backdrop-blur-sm">
          <div className="mb-7 text-center">
            <img src="./favicon.svg" alt="Dice!Next" className="mx-auto mb-4 h-16 w-16" />
            <h1 className="text-2xl font-bold tracking-tight">Dice!Next</h1>
            <p className="mt-0.5 text-sm font-medium text-muted-foreground">{t('auth.setup_title')}</p>
          </div>
          <p className="mb-4 text-xs text-muted-foreground">{t('auth.setup_desc')}</p>
          <label className="mb-1.5 block text-sm font-medium" htmlFor="setup-pw">{t('auth.setup_password')}</label>
          <input
            id="setup-pw"
            type="password"
            autoFocus
            autoComplete="new-password"
            autoCapitalize="none"
            spellCheck={false}
            inputMode="text"
            pattern="[!-~]*"
            maxLength={ADMIN_PASSWORD_MAX_LENGTH}
            value={pw}
            onChange={(e) => setPw(sanitizeAdminPassword(e.target.value))}
            className="mb-4 w-full rounded-md border bg-background px-3 py-2 text-sm outline-none transition-shadow focus:ring-2 focus:ring-ring/40"
          />
          <label className="mb-1.5 block text-sm font-medium" htmlFor="setup-pw2">{t('auth.setup_confirm')}</label>
          <input
            id="setup-pw2"
            type="password"
            autoComplete="new-password"
            autoCapitalize="none"
            spellCheck={false}
            inputMode="text"
            pattern="[!-~]*"
            maxLength={ADMIN_PASSWORD_MAX_LENGTH}
            value={pw2}
            onChange={(e) => setPw2(sanitizeAdminPassword(e.target.value))}
            className="mb-4 w-full rounded-md border bg-background px-3 py-2 text-sm outline-none transition-shadow focus:ring-2 focus:ring-ring/40"
          />
          <label className="mb-4 flex cursor-pointer items-center gap-2 text-sm text-muted-foreground">
            <input type="checkbox" checked={trustDevice} onChange={(e) => setTrustDevice(e.target.checked)} />
            {t('auth.trust_device')}
          </label>
          {err && <p className="mb-3 text-sm text-destructive">{err}</p>}
          <button
            type="submit"
            disabled={busy || !pw || !pw2}
            className="w-full rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
          >
            {busy ? t('auth.logging_in') : t('auth.setup_submit')}
          </button>
        </form>

        <p className="relative mt-6 text-xs text-muted-foreground">Dice!Next © 2025-2026 DiceZone</p>
      </div>
    );
  }

  if (state === 'change' || nonstandard === 'yes') {
    return (
      <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-background text-foreground px-4">
        <div aria-hidden className="login-orb login-orb-a" />
        <div aria-hidden className="login-orb login-orb-b" />

        <form onSubmit={changePassword} data-skin="card" className="relative w-full max-w-sm rounded-xl border bg-card/95 p-8 shadow-lg backdrop-blur-sm">
          <div className="mb-7 text-center">
            <img src="./favicon.svg" alt="Dice!Next" className="mx-auto mb-4 h-16 w-16" />
            <h1 className="text-2xl font-bold tracking-tight">Dice!Next</h1>
            <p className="mt-0.5 text-sm font-medium text-muted-foreground">{t('auth.change_title')}</p>
          </div>
          <p className="mb-4 text-xs text-muted-foreground">{t('auth.change_desc')}</p>
          <label className="mb-1.5 block text-sm font-medium" htmlFor="change-old">{t('auth.change_old')}</label>
          <input
            id="change-old"
            type="password"
            autoFocus={!pw}
            autoComplete="current-password"
            autoCapitalize="none"
            spellCheck={false}
            value={pw}
            onChange={(e) => setPw(e.target.value)}
            className="mb-4 w-full rounded-md border bg-background px-3 py-2 text-sm outline-none transition-shadow focus:ring-2 focus:ring-ring/40"
          />
          <label className="mb-1.5 block text-sm font-medium" htmlFor="change-pw">{t('auth.setup_password')}</label>
          <input
            id="change-pw"
            type="password"
            autoFocus={Boolean(pw)}
            autoComplete="new-password"
            autoCapitalize="none"
            spellCheck={false}
            inputMode="text"
            pattern="[!-~]*"
            maxLength={ADMIN_PASSWORD_MAX_LENGTH}
            value={newPw}
            onChange={(e) => setNewPw(sanitizeAdminPassword(e.target.value))}
            className="mb-4 w-full rounded-md border bg-background px-3 py-2 text-sm outline-none transition-shadow focus:ring-2 focus:ring-ring/40"
          />
          <label className="mb-1.5 block text-sm font-medium" htmlFor="change-pw2">{t('auth.setup_confirm')}</label>
          <input
            id="change-pw2"
            type="password"
            autoComplete="new-password"
            autoCapitalize="none"
            spellCheck={false}
            inputMode="text"
            pattern="[!-~]*"
            maxLength={ADMIN_PASSWORD_MAX_LENGTH}
            value={newPw2}
            onChange={(e) => setNewPw2(sanitizeAdminPassword(e.target.value))}
            className="mb-4 w-full rounded-md border bg-background px-3 py-2 text-sm outline-none transition-shadow focus:ring-2 focus:ring-ring/40"
          />
          <label className="mb-4 flex cursor-pointer items-center gap-2 text-sm text-muted-foreground">
            <input type="checkbox" checked={trustDevice} onChange={(e) => setTrustDevice(e.target.checked)} />
            {t('auth.trust_device')}
          </label>
          {err && <p className="mb-3 text-sm text-destructive">{err}</p>}
          <button
            type="submit"
            disabled={busy || !pw || !newPw || !newPw2}
            className="w-full rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
          >
            {busy ? t('auth.logging_in') : t('auth.change_submit')}
          </button>
          {nonstandard !== 'yes' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => { setPw(''); setNewPw(''); setNewPw2(''); setErr(''); setState('login'); }}
              className="mt-3 w-full text-center text-xs text-muted-foreground hover:text-foreground"
            >
              {t('common.back')}
            </button>
          )}
          {ssoLogin}
        </form>

        <p className="relative mt-6 text-xs text-muted-foreground">Dice!Next © 2025-2026 DiceZone</p>
      </div>
    );
  }
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-background text-foreground px-4">
      {/* 动态背景：仅 transform 动画的渐变光晕（GPU 合成，低消耗） */}
      <div aria-hidden className="login-orb login-orb-a" />
      <div aria-hidden className="login-orb login-orb-b" />

      <form onSubmit={login} data-skin="card" className="relative w-full max-w-sm rounded-xl border bg-card/95 p-8 shadow-lg backdrop-blur-sm">
        <div className="mb-7 text-center">
          <img src="./favicon.svg" alt="Dice!Next" className="mx-auto mb-4 h-16 w-16" />
          <h1 className="text-2xl font-bold tracking-tight">Dice!Next</h1>
          <p className="mt-0.5 text-sm font-medium text-muted-foreground">{t('header.panel_title')}</p>
        </div>
        <label className="mb-1.5 block text-sm font-medium" htmlFor="login-pw">{t('auth.password')}</label>
        <input
          id="login-pw"
          type="password"
          autoFocus
          autoComplete="current-password"
          value={pw}
          onChange={(e) => {
            const kept = sanitizeLoginPassword(e.target.value);
            setErr(kept === e.target.value ? '' : t('auth.ascii_only'));
            setPw(kept);
          }}
          placeholder={t('auth.prompt')}
          className="mb-4 w-full rounded-md border bg-background px-3 py-2 text-sm outline-none transition-shadow focus:ring-2 focus:ring-ring/40"
        />
        <label className="mb-4 flex cursor-pointer items-center gap-2 text-sm text-muted-foreground">
          <input type="checkbox" checked={trustDevice} onChange={(e) => setTrustDevice(e.target.checked)} />
          {t('auth.trust_device')}
        </label>
        {err && <p className="mb-3 text-sm text-destructive">{err}</p>}
        <button
          type="submit"
          disabled={busy || !pw}
          className="w-full rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
        >
          {busy ? t('auth.logging_in') : t('auth.login')}
        </button>
        {nonstandard === 'unknown' && (
          <button
            type="button"
            disabled={busy}
            onClick={() => { setPw(''); setNewPw(''); setNewPw2(''); setErr(''); setState('change'); }}
            className="mt-3 w-full text-center text-xs text-muted-foreground hover:text-foreground"
          >
            {t('auth.change_entry')}
          </button>
        )}
        {ssoLogin}
      </form>

      <p className="relative mt-6 text-xs text-muted-foreground">Dice!Next © 2025-2026 DiceZone</p>
    </div>
  );
};

export default AuthGate;
