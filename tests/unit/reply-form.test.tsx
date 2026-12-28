import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { describe, expect, it, vi } from 'vitest';
import { ReplyForm } from '../../src/components/reply/reply-form';
import en from '../../src/i18n/locales/en.json';
import type { ReplyRule } from '../../src/types/reply';

const rule = {
  id: 1,
  enabled: true,
  priority: 100,
  logic: 'or',
  conditions: [{ type: 'keyword', content: 'hello' }],
  results: ['{$t玩家}'],
  resultWeights: [1],
  sealTemplate: true,
} as unknown as ReplyRule;

async function open(reply?: ReplyRule, eventTrigger = false) {
  const i18n = createInstance();
  await i18n.init({ lng: 'en', resources: { en: { translation: en } } });
  const onSubmit = vi.fn(async () => {});
  render(
    <I18nextProvider i18n={i18n}>
      <ReplyForm open onOpenChange={() => {}} onSubmit={onSubmit} reply={reply} eventTrigger={eventTrigger} />
    </I18nextProvider>,
  );
  return onSubmit;
}

describe('SealDice template switch', () => {
  it('keeps the stored state and submits a change', async () => {
    const onSubmit = await open(rule);
    const user = userEvent.setup();
    const toggle = document.getElementById('reply-seal-template') as HTMLElement;
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    await user.click(screen.getByRole('button', { name: en.common.save_changes }));
    await waitFor(() =>
      expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({ sealTemplate: true })),
    );
    await user.click(toggle);
    await user.click(screen.getByRole('button', { name: en.common.save_changes }));
    await waitFor(() =>
      expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({ sealTemplate: false })),
    );
  });

  it('is not offered for event replies', async () => {
    await open({ ...rule, sealTemplate: undefined } as ReplyRule, true);
    expect(document.getElementById('reply-seal-template')).toBeNull();
  });
});
