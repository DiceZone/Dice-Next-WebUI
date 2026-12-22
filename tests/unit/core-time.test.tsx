import { act, renderHook, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { formatCoreTime, setCoreTimezone, useCoreTime } from '../../src/lib/core-time';

it('reads stored times as UTC with or without a zone and shows them at the configured offset', () => {
  for (const value of [
    '2026-12-22T18:24:14',
    '2026-12-22 18:24:14',
    '2026-12-22T18:24:14.200Z',
    1797963854,
    1797963854000,
  ])
    expect(formatCoreTime(value, 480)).toBe('2026-12-23 02:24:14');
  expect(formatCoreTime('2026-12-23T02:24:14+08:00', 540)).toBe('2026-12-23 03:24:14');
  expect(formatCoreTime('2026-12-22T18:24:14', -210, 'clock')).toBe('14:54:14');
  expect(formatCoreTime('2026-12-22T18:24:14', 480, 'date')).toBe('2026-12-23');
});

it('keeps missing and unreadable times harmless', () => {
  expect(['', null, undefined, 0].map((value) => formatCoreTime(value, 480))).toEqual(['—', '—', '—', '—']);
  expect(formatCoreTime('unknown', 480)).toBe('unknown');
});

it('loads the time zone once and follows a change made in Settings', async () => {
  const fetched = vi.fn(async () =>
    Response.json({ code: 0, data: { offset_minutes: 540, effective_offset_minutes: 540 } }),
  );
  vi.stubGlobal('fetch', fetched);
  try {
    const first = renderHook(() => useCoreTime());
    const second = renderHook(() => useCoreTime());
    await waitFor(() => expect(first.result.current('2026-12-22T18:24:14')).toBe('2026-12-23 03:24:14'));
    expect(second.result.current('2026-12-22T18:24:14')).toBe('2026-12-23 03:24:14');
    expect(fetched).toHaveBeenCalledTimes(1);
    act(() => setCoreTimezone(0));
    expect(first.result.current('2026-12-22T18:24:14')).toBe('2026-12-22 18:24:14');
  } finally {
    vi.unstubAllGlobals();
  }
});
