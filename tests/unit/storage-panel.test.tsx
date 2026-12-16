import { fireEvent, render, screen, within } from '@testing-library/react';
import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { afterEach, expect, it, vi } from 'vitest';
import { StoragePanel } from '../../src/components/performance/storage-panel';
import apiClient from '../../src/lib/api-client';
import { panelQueryClient } from '../../src/lib/query-client';
import english from '../../src/i18n/locales/en.json';

const report = {
  scan_id: '123',
  core_bytes: 2048,
  data_bytes: 7168,
  categories: [
    { id: 'logs', cleanable: true, count: 2, bytes: 3072 },
    { id: 'exports', cleanable: true, count: 1, bytes: 1024 },
    { id: 'updates', cleanable: true, count: 0, bytes: 0 },
    { id: 'databases', cleanable: false, count: 1, bytes: 3072 },
  ],
};

async function mount(role: string, compact = false) {
  const i18n = createInstance();
  await i18n.init({ lng: 'en', resources: { en: { translation: english } } });
  vi.spyOn(apiClient, 'get').mockImplementation(
    async (url) =>
      ({
        code: 0,
        message: 'ok',
        data: url === '/auth/status' ? { role } : report,
      }) as any,
  );
  render(
    <I18nextProvider i18n={i18n}>
      <StoragePanel compact={compact} />
    </I18nextProvider>,
  );
  expect(await screen.findByText('7.0 KiB')).toBeVisible();
}

afterEach(() => {
  vi.restoreAllMocks();
  panelQueryClient.clear();
});

it('shows core and data sizes without requesting permissions or cleanup for a summary', async () => {
  await mount('full', true);
  expect(screen.getByText('2.0 KiB')).toBeVisible();
  expect(apiClient.get).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('checkbox')).toBeNull();
});

it('only sends confirmed categories and updates the displayed size after cleanup', async () => {
  const post = vi.spyOn(apiClient, 'post').mockResolvedValue({
    code: 0,
    message: 'ok',
    data: {
      ...report,
      categories: report.categories.slice(1),
      data_bytes: 4096,
      removed: 2,
      released_bytes: 3072,
    },
  });
  await mount('full');
  expect(await screen.findAllByRole('checkbox')).toHaveLength(3);
  expect(screen.getByRole('checkbox', { name: /Incomplete/ })).toBeDisabled();
  expect(screen.getByRole('button', { name: /Clear selected/ })).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox', { name: /Program logs/ }));
  fireEvent.click(screen.getByRole('button', { name: /Clear selected.*3.0 KiB/ }));
  const dialog = await screen.findByRole('dialog');
  expect(post).not.toHaveBeenCalled();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Clear selected' }));
  expect(await screen.findByText('Removed 2 files (3.0 KiB).')).toBeVisible();
  expect(post).toHaveBeenCalledWith(
    '/system/storage',
    { scan_id: '123', categories: ['logs'] },
    expect.anything(),
  );
  expect(screen.getByText('4.0 KiB')).toBeVisible();
});

it('keeps the list read-only for restricted administrators', async () => {
  await mount('admin');
  expect(await screen.findByText(english.storage.readOnly)).toBeVisible();
  expect(screen.queryByRole('checkbox')).toBeNull();
  expect(screen.queryByRole('button', { name: /Clear selected/ })).toBeNull();
});
