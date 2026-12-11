import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { describe, expect, it, vi } from 'vitest';
import { SnAutoSetting } from '../../src/components/settings/sn-auto-setting';
import apiClient from '../../src/lib/api-client';
import english from '../../src/i18n/locales/en.json';

const toast = vi.hoisted(() => vi.fn());
vi.mock('../../src/hooks/use-toast', () => ({ useToast: () => toast }));

async function mount() {
  const i18n = createInstance();
  await i18n.init({ lng: 'en', resources: { en: { translation: english } } });
  return render(
    <I18nextProvider i18n={i18n}>
      <SnAutoSetting />
    </I18nextProvider>,
  );
}

describe('default automatic group-card sync', () => {
  it('loads the saved value and prevents repeated writes while saving', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue({ data: { enabled: false } } as any);
    let complete!: (value: any) => void;
    const put = vi.spyOn(apiClient, 'put').mockImplementation(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    );
    await mount();
    const control = screen.getByRole('switch', { name: english.settings.sn_auto });
    await waitFor(() => expect(control).toBeEnabled());
    expect(control).not.toBeChecked();
    fireEvent.click(control);
    await waitFor(() => expect(control).toBeDisabled());
    fireEvent.click(control);
    expect(put).toHaveBeenCalledTimes(1);
    expect(put).toHaveBeenCalledWith('/system/sn-auto', { enabled: true });
    await act(async () => complete({ data: { enabled: true } }));
    await waitFor(() => expect(control).toBeChecked());
    expect(control).toBeEnabled();
    expect(toast).toHaveBeenCalledWith({ title: english.common.save_success });
  });

  it('retains the saved value and reports failed writes', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue({ data: { enabled: true } } as any);
    vi.spyOn(apiClient, 'put').mockRejectedValue(new Error('offline'));
    await mount();
    const control = screen.getByRole('switch');
    await waitFor(() => expect(control).toBeEnabled());
    fireEvent.click(control);
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: english.common.save_fail })),
    );
    expect(control).toBeChecked();
    expect(control).toBeEnabled();
  });

  it('disables an unavailable setting until a successful retry', async () => {
    const get = vi.spyOn(apiClient, 'get').mockRejectedValue(new Error('offline'));
    const put = vi.spyOn(apiClient, 'put');
    await mount();
    expect(await screen.findByRole('alert')).toHaveTextContent(english.common.load_fail);
    expect(screen.getByRole('switch')).toBeDisabled();
    get.mockResolvedValue({ data: { enabled: true } } as any);
    fireEvent.click(screen.getByRole('button', { name: english.common.retry }));
    await waitFor(() => expect(screen.getByRole('switch')).toBeEnabled());
    expect(screen.getByRole('switch')).toBeChecked();
    expect(put).not.toHaveBeenCalled();
  });

  it('rejects old backend responses without a boolean instead of displaying a saved off state', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue({ data: {} } as any);
    await mount();
    expect(await screen.findByRole('alert')).toBeVisible();
    expect(screen.getByRole('switch')).toBeDisabled();
  });
});
