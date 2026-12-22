import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthGate } from '../../src/components/auth-gate';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

function open(nonstandard: string | undefined, ...logins: Response[]) {
  const sent: Record<string, unknown>[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/auth/status')
        return Promise.resolve(
          json({
            code: 0,
            data: { required: true, authed: false, nonstandard_password: nonstandard },
          }),
        );
      sent.push(JSON.parse(String(init?.body)));
      return Promise.resolve(logins.shift() ?? json({ code: 0 }));
    }),
  );
  render(
    <AuthGate>
      <p>panel</p>
    </AuthGate>,
  );
  return sent;
}
async function change(old: string, next = 'Dice@2026!') {
  if (old) await userEvent.type(await screen.findByLabelText('auth.change_old'), old);
  await userEvent.type(screen.getByLabelText('auth.setup_password'), next);
  await userEvent.type(screen.getByLabelText('auth.setup_confirm'), next);
  await userEvent.click(screen.getByRole('button', { name: 'auth.change_submit' }));
}
afterEach(() => vi.unstubAllGlobals());

describe('admin password characters', () => {
  it('leaves non-standard characters out of the login field', async () => {
    const sent = open('no');
    const field = await screen.findByLabelText('auth.password');
    await userEvent.type(field, '密');
    expect(field).toHaveValue('');
    expect(screen.getByText('auth.ascii_only')).toBeInTheDocument();
    await userEvent.type(field, 'Dice 1!');
    expect(screen.queryByText('auth.ascii_only')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'auth.change_entry' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'auth.login' }));
    expect(await screen.findByText('panel')).toBeInTheDocument();
    expect(sent).toEqual([{ password: 'Dice 1!', trust_device: false }]);
  });

  it('replaces the login page when the old password contains other characters', async () => {
    const sent = open('yes', json({ code: 401 }, 401));
    expect(await screen.findByLabelText('auth.change_old')).toBeInTheDocument();
    expect(screen.queryByLabelText('auth.password')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'common.back' })).not.toBeInTheDocument();
    await change('旧密码1');
    expect(await screen.findByText('auth.wrong')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'auth.change_submit' }));
    expect(await screen.findByText('panel')).toBeInTheDocument();
    expect(sent[1]).toEqual({
      password: '旧密码1',
      new_password: 'Dice@2026!',
      trust_device: false,
    });
  });

  it('refuses a new password with other characters', async () => {
    const sent = open('yes');
    await change('旧密码', '新密码新密码新密码');
    expect(screen.getByLabelText('auth.setup_password')).toHaveValue('');
    expect(sent).toEqual([]);
  });

  it('offers the page when only a hash is stored', async () => {
    const sent = open('unknown');
    await userEvent.click(await screen.findByRole('button', { name: 'auth.change_entry' }));
    await userEvent.click(screen.getByRole('button', { name: 'common.back' }));
    await userEvent.click(await screen.findByRole('button', { name: 'auth.change_entry' }));
    await change('旧密码');
    expect(await screen.findByText('panel')).toBeInTheDocument();
    expect(sent).toHaveLength(1);
  });

  it('keeps the entered password when the core asks for a stronger one', async () => {
    const sent = open('no', json({ code: 409, data: { must_change_password: true } }, 409));
    await userEvent.type(await screen.findByLabelText('auth.password'), 'weak123');
    await userEvent.click(screen.getByRole('button', { name: 'auth.login' }));
    expect(await screen.findByLabelText('auth.change_old')).toHaveValue('weak123');
    await change('');
    expect(await screen.findByText('panel')).toBeInTheDocument();
    expect(sent[1]).toMatchObject({ password: 'weak123', new_password: 'Dice@2026!' });
  });
});
