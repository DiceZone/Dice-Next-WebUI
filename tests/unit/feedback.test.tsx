import { fireEvent, render, screen } from '@testing-library/react';
import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { afterEach, expect, it, vi } from 'vitest';
import { FeedbackPage, redactReport } from '../../src/pages/feedback-page';
import apiClient from '../../src/lib/api-client';
import english from '../../src/i18n/locales/en.json';

const item = {
  id: 'M12345678',
  title: 'Something broke',
  updated: 1,
  status: 'open',
  unread: true,
  name: 'Alice',
};
async function mount(role: string) {
  const i18n = createInstance();
  await i18n.init({ lng: 'en', resources: { en: { translation: english } } });
  vi.spyOn(apiClient, 'get').mockResolvedValue({
    code: 0,
    message: '',
    data: { role, version: '3.1.2', buildNumber: '0' },
  });
  const post = vi.spyOn(apiClient, 'post').mockImplementation(
    async (_, body) =>
      ({
        code: 0,
        message: '',
        data:
          (body as { action: string }).action === 'list'
            ? { items: [item], enabled: true }
            : { ...item, messages: [{ role: 'user', text: 'phone 123456789 token=abc', time: 1 }] },
      }) as never,
  );
  render(
    <I18nextProvider i18n={i18n}>
      <FeedbackPage />
    </I18nextProvider>,
  );
  return post;
}
afterEach(() => vi.restoreAllMocks());
it('does not read the inbox as a restricted administrator', async () => {
  const post = await mount('admin');
  expect(await screen.findByText(english.feedbackCenter.readOnly)).toBeVisible();
  expect(post).not.toHaveBeenCalled();
});
it('requires preview before forwarding and strips identifiers', async () => {
  const post = await mount('full');
  fireEvent.click(await screen.findByText(item.title));
  fireEvent.click(await screen.findByText(english.feedbackCenter.forward));
  expect(await screen.findByDisplayValue('phone [ID] [redacted]')).toBeVisible();
  fireEvent.click(screen.getByText(english.feedbackCenter.preview));
  const confirm = await screen.findByText(english.feedbackCenter.confirm);
  expect(post).toHaveBeenCalledTimes(2);
  fireEvent.click(confirm);
  expect(post.mock.calls[2][1]).toMatchObject({
    action: 'forward',
    id: item.id,
    text: 'phone [ID] [redacted]',
  });
  expect(JSON.stringify(post.mock.calls[2][1])).not.toContain('Alice');
});
it('keeps failed submissions visible in the preview so they can be retried', async () => {
  const post = await mount('full');
  fireEvent.click(await screen.findByText(item.title));
  fireEvent.click(await screen.findByText(english.feedbackCenter.forward));
  fireEvent.click(await screen.findByText(english.feedbackCenter.preview));
  post.mockRejectedValueOnce(new Error('rate'));
  fireEvent.click(await screen.findByText(english.feedbackCenter.confirm));
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent(english.feedbackCenter.rate);
  expect(screen.getByRole('dialog')).toContainElement(alert);
});
it('masks diagnostic data', () => {
  expect(redactReport('Authorization: Bearer test\nsecret=guess 127.0.0.1')).toBe(
    '[redacted]\n[redacted] [IP]',
  );
});
