import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { panelQueryClient } from '../../src/lib/query-client';
import { apiClient, ApiError } from '../../src/lib/api-client';
import { QQAnnouncements, QQGroupStatus, qqGroupError } from '../../src/pages/qq-group-panel';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (s: string) => s }) }));

const scope = { path: '/groups/qq_official/g/qq-official-admin', adapterId: 'a', endpointId: 'ga' };
const wrap = (node: React.ReactNode) => (
  <QueryClientProvider client={panelQueryClient}>{node}</QueryClientProvider>
);
const ok = (data: unknown) => ({ data, code: 0, message: '' });

describe('QQ group tools', () => {
  it('separates state, owner, missing grants and the two bot accounts', async () => {
    vi.spyOn(apiClient, 'get').mockImplementation(async (path) => {
      const q = new URL(path, 'https://panel.invalid').searchParams;
      if (q.get('section') === 'info') throw new ApiError(11253, 'private');
      const first = q.get('adapterId') === 'a' && q.get('endpointId') === 'ga';
      return ok({
        member_role: first ? 'admin' : 'member',
        allow_proactive_msg: false,
        recv_msg_setting: 'only_mention',
        admin_permissions: first
          ? [
              { permission: 'remove_member', group_authorized: true },
              { permission: 'at_all_members', group_authorized: false },
            ]
          : [],
      });
    });
    const view = render(wrap(<QQGroupStatus scope={scope} />));
    expect(await screen.findByText('qq_group.yes')).toBeVisible();
    expect(screen.getByText('qq_group.no')).toBeVisible();
    expect(screen.getByText('common.unknown')).toBeVisible();
    expect(screen.getByText('qq_group.denied')).toBeVisible();
    view.rerender(wrap(<QQGroupStatus scope={{ ...scope, adapterId: 'b', endpointId: 'gb' }} />));
    expect(await screen.findByText('qq_group.member')).toBeVisible();
    expect(screen.queryByText('qq_group.yes')).toBeNull();
  });

  it('encodes opaque cursors, suppresses repeated instructions and stops a cursor cycle', async () => {
    const get = vi.spyOn(apiClient, 'get').mockImplementation(async (path) => {
      const cursor = new URL(path, 'https://panel.invalid').searchParams.get('cursor');
      return ok({
        announces: [
          { type: 'instruction', content: 'rules' },
          { type: 'announcement', content: cursor || 'first', images: ['javascript:bad'] },
        ],
        next_cursor: 'a+/=',
      });
    });
    render(wrap(<QQAnnouncements scope={scope} />));
    fireEvent.click(await screen.findByText('common.load_more'));
    expect(await screen.findByText('a+/=')).toBeVisible();
    expect(screen.getAllByText('rules')).toHaveLength(1);
    expect(screen.queryByText('common.load_more')).toBeNull();
    expect(screen.queryByRole('img')).toBeNull();
    expect(get.mock.calls.filter(([path]) => path.includes('section=announces'))).toHaveLength(2);
  });

  it('distinguishes unsupported cores, platform access, group permission and recall expiry', () => {
    expect(qqGroupError(new ApiError(1, 'unknown section'))).toBe('unsupported');
    expect(qqGroupError(new ApiError(11253, ''))).toBe('denied');
    expect(qqGroupError(new ApiError(40062003, ''))).toBe('no_recall');
    expect(qqGroupError(new ApiError(40064004, ''))).toBe('expired');
  });
});
