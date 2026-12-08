import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { expect, it, vi } from 'vitest';
import { CloudSettingsPage } from '../../src/pages/cloud-settings-page';
import { zustandAdapterStore } from '../../src/store/adapter-store';
import english from '../../src/i18n/locales/en.json';

it('follows adapter keys until the operator explicitly saves a heartbeat preference', async () => {
  const i18n = createInstance();
  await i18n.init({ lng: 'en', resources: { en: { translation: english } } });
  const adapter = { id: '1', name: 'Built-in QQ', type: 'openopq', heartApiKeyConfigured: false };
  const heartbeat = { automatic: true, enabled: false, configured_adapters: 0 };
  const saved: Record<string, unknown>[] = [];
  const user = userEvent.setup();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      let data: unknown = {};
      if (url === '/api/adapters') data = [adapter];
      if (url === '/api/system/heartbeat') {
        if (init?.method === 'PUT') {
          const patch = JSON.parse(String(init.body));
          saved.push(patch);
          if ('enabled' in patch) Object.assign(heartbeat, { automatic: false, enabled: patch.enabled });
        }
        data = heartbeat;
      }
      return Response.json({ code: 0, data });
    }),
  );
  try {
    render(
      <I18nextProvider i18n={i18n}>
        <CloudSettingsPage />
      </I18nextProvider>,
    );
    const toggle = screen.getByRole('switch', { name: english.settings.heartbeat_enable });
    const card = within(toggle.closest('[data-setting-anchor="settings-heartbeat"]')! as HTMLElement);
    await waitFor(() => expect(zustandAdapterStore.getState().adapters).toHaveLength(1));
    function setKey(configured: boolean) {
      act(() =>
        zustandAdapterStore.setState(({ adapters }) => ({
          adapters: adapters.map((a) => ({ ...a, heartApiKeyConfigured: configured })),
        })),
      );
    }
    setKey(true);
    await waitFor(() => expect(toggle).toBeChecked());
    const save = card.getByRole('button', { name: english.common.save });
    await user.click(save);
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]).not.toHaveProperty('enabled');
    setKey(false);
    expect(toggle).not.toBeChecked();
    setKey(true);
    await user.click(toggle);
    await user.click(save);
    await waitFor(() => expect(saved[1]?.enabled).toBe(false));
    setKey(false);
    setKey(true);
    expect(toggle).not.toBeChecked();
  } finally {
    vi.unstubAllGlobals();
    zustandAdapterStore.setState({ adapters: [] });
  }
});
