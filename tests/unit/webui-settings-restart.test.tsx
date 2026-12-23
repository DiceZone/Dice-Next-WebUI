import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WebuiSettingsPage } from '../../src/pages/webui-settings-page';

const toast = vi.hoisted(() => vi.fn());
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../../src/hooks/use-toast', () => ({ useToast: () => toast }));
vi.mock('../../src/components/settings/sso-settings-card', () => ({ SsoSettingsCard: () => null }));
vi.mock('../../src/components/settings/skin-settings-card', () => ({ SkinSettingsCard: () => null }));
vi.mock('../../src/components/settings/install-app-card', () => ({ InstallAppCard: () => null }));

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

afterEach(() => {
  vi.unstubAllGlobals();
  toast.mockReset();
});

describe('WebuiSettingsPage manual core restart', () => {
  it('shows persistent restart button, confirms via dialog, shows spinner, and recovers automatically', async () => {
    let statusCalls = 0;
    const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/system/log-mode') {
        return json({ code: 0, data: { raw: false, level: 'info' } });
      }
      if (url === '/api/auth/status') {
        return json({ code: 0, data: { required: true, authed: true, passwordless: false } });
      }
      if (url === '/api/system/webui-auth') {
        return json({ code: 0, data: { enabled: true } });
      }
      if (url === '/api/system/server-config') {
        return json({ code: 0, data: { host: '0.0.0.0', port: 18088 } });
      }
      if (url === '/api/system/restart' && init?.method === 'POST') {
        return json({ code: 0, message: 'restarting' });
      }
      if (url === '/api/system/status') {
        statusCalls += 1;
        if (statusCalls === 1) throw new TypeError('connection reset');
        return json({ code: 0, data: { status: 'running', version: '3.0.0' } });
      }
      return json({ code: 0, data: {} });
    });
    vi.stubGlobal('fetch', fetcher);

    render(<WebuiSettingsPage />);

    const trigger = await screen.findByRole('button', { name: 'settings.restart_core' });
    await userEvent.click(trigger);

    // Confirmation dialog opens before calling /api/system/restart.
    expect(await screen.findByText('settings.restart_confirm_title')).toBeInTheDocument();
    expect(fetcher).not.toHaveBeenCalledWith('/api/system/restart', expect.anything());

    const buttons = screen.getAllByRole('button', { name: 'settings.restart_core' });
    await userEvent.click(buttons[buttons.length - 1]);

    // Shows calm waiting indicator while polling until /api/system/status recovers.
    expect(await screen.findByText('settings.restarting_wait')).toBeInTheDocument();
    expect(fetcher).toHaveBeenCalledWith('/api/system/restart', expect.objectContaining({ method: 'POST' }));

    await waitFor(
      () => {
        expect(toast).toHaveBeenCalledWith({ title: 'settings.restart_done' });
      },
      { timeout: 5000 },
    );
    expect(screen.queryByText('settings.restarting_wait')).not.toBeInTheDocument();
  });
});
