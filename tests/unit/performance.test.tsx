import { fireEvent, render, screen } from '@testing-library/react';
import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PerformancePage } from '../../src/pages/performance-page';
import { HardwareInfo } from '../../src/components/performance/hardware-info';
import apiClient from '../../src/lib/api-client';
import { panelQueryClient } from '../../src/lib/query-client';
import {
  chartSegments,
  chartSpan,
  formatMetric,
  formatReading,
  mergePerformance,
} from '../../src/lib/performance-history';
import english from '../../src/i18n/locales/en.json';

vi.mock('@/components/onboarding/tour-data', () => ({ useTourActive: () => false }));
vi.mock('@tanstack/react-router', () => ({ useLocation: () => false }));
const linux = { os: 'Linux', os_id: 'linux' };
const sample = (t: number, proc_rss_mb: number | null = 20) => ({ t, proc_rss_mb });
const snapshot = (first_ts: number, ...times: number[]) => ({
  ...linux,
  history: { first_ts, resources: times.map((t) => sample(t)) },
});

describe('performance history', () => {
  afterEach(() => panelQueryClient.clear());

  it('expands the time axis from one minute to the selected range', () => {
    expect(chartSpan([sample(100), sample(105)], 60)).toBe(60);
    expect(chartSpan([sample(100), sample(165)], 60)).toBe(120);
    expect(chartSpan([sample(100), sample(1100)], 10)).toBe(600);
  });

  it('merges incremental replies, expires old samples and resets after restart or clock changes', () => {
    const old = mergePerformance(undefined, snapshot(100, 100, 105, 110));
    const next = mergePerformance(old, snapshot(105, 110, 115));
    expect(next.rows.map((p) => p.t)).toEqual([105, 110, 115]);
    expect(mergePerformance(next, snapshot(105)).cursor).toBe(115);
    expect(mergePerformance(next, snapshot(119, 119)).rows).toEqual([sample(119)]);
    expect(mergePerformance(next, snapshot(1, 1)).rows).toEqual([sample(1)]);
    expect(mergePerformance(next, snapshot(100, 3715)).rows).toEqual([sample(3715)]);
  });

  it('distinguishes missing values, gaps and measured zero, including on older macOS cores', () => {
    expect(formatMetric(null)).toBe('—');
    expect(formatMetric(0)).toBe('0 MiB');
    expect(formatMetric(0.25)).toBe('256 KiB');
    expect(formatReading('net_tx_bps', 0)).toBe('0 B/s');
    expect(formatReading('disk_read_bps', 1572864)).toBe('1.5 MiB/s');
    expect(formatReading('load_15', 1.25)).toBe('1.25');
    expect(formatReading('load_1', null)).toBe('—');
    const points = [sample(10, 0), sample(15, null), sample(20), sample(40), sample(45)];
    expect(chartSegments(points, 'proc_rss_mb').map((s) => s.length)).toEqual([1, 1, 2]);
    const old = mergePerformance(undefined, { os: 'macOS', os_id: 'macos', proc_mem_mb: 42 });
    expect(old.legacy).toBe(true);
    expect(old.snapshot.proc_rss_mb).toBeUndefined();
    expect(mergePerformance(old, { ...linux, proc_mem_mb: 123 }).snapshot.proc_rss_mb).toBe(123);
  });

  it('shows precise data volume readings and hides absent hardware details without hiding zero', async () => {
    const i18n = createInstance();
    await i18n.init({ lng: 'en', resources: { en: { translation: english } } });
    render(
      <I18nextProvider i18n={i18n}>
        <HardwareInfo
          info={{
            ...linux,
            cpu_model: 'Test CPU',
            cpu_physical: 0,
            cpu_mhz: 0,
            swap_used_mb: 0,
            disk_total_mb: 4096,
            disk_used_mb: 1536,
            disks: [
              { mount: '/data', label: '', fs: 'ext4', model: 'unknown', used_gb: 1, total_gb: 4, load: 38 },
            ],
          }}
        />
      </I18nextProvider>,
    );
    expect(screen.getByText('Test CPU')).toBeVisible();
    expect(screen.getByText('ext4')).toBeVisible();
    expect(screen.getByText('2.50 GiB')).toBeVisible();
    expect(screen.getByText('0 MiB')).toBeVisible();
    expect(screen.queryByText('unknown')).toBeNull();
    expect(screen.queryByText(english.hardware.frequency)).toBeNull();
    expect(screen.queryByText(english.hardware.physical)).toBeNull();
  });

  it('does not flag Android restrictions before the first rate can be calculated', async () => {
    const i18n = createInstance();
    await i18n.init({ lng: 'en', resources: { en: { translation: english } } });
    const point = {
      ...sample(100),
      proc_swap_mb: 0,
      cpu_load: 0,
      mem_used_mb: 256,
      swap_used_mb: 0,
      disk_used_mb: 512,
      load_1: 0,
      load_5: 0,
      load_15: 0,
    };
    vi.spyOn(apiClient, 'get').mockResolvedValue({
      code: 0,
      message: 'ok',
      data: {
        ...point,
        mem_total_mb: 4096,
        os_id: 'android',
        os: 'Android 14',
        history: { resources: [point] },
      },
    });
    render(
      <I18nextProvider i18n={i18n}>
        <PerformancePage />
      </I18nextProvider>,
    );
    expect(await screen.findByText('Load average')).toBeVisible();
    expect(screen.queryByText(english.performance.android_unavailable)).toBeNull();
    expect(screen.queryByText('Network')).toBeNull();
    expect(screen.queryByText('Disk I/O')).toBeNull();
  });

  it('keeps Android history across gaps and hides missing directions in the chosen range', async () => {
    const i18n = createInstance();
    await i18n.init({ lng: 'en', resources: { en: { translation: english } } });
    vi.spyOn(apiClient, 'get').mockResolvedValue({
      code: 0,
      message: 'ok',
      data: {
        os_id: 'android',
        os: 'Android 14',
        disk_used_mb: 512,
        history: {
          resources: [
            { t: 100, net_tx_bps: 0 },
            { t: 1000, disk_used_mb: 512 },
          ],
        },
      },
    });
    render(
      <I18nextProvider i18n={i18n}>
        <PerformancePage />
      </I18nextProvider>,
    );
    expect(await screen.findByText(english.performance.android_unavailable)).toBeVisible();
    expect(screen.getByText('Peak 0 B/s')).toBeVisible();
    expect(screen.queryByText('Received')).toBeNull();
    expect(screen.queryByText('Core process')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '10 min' }));
    expect(screen.queryByText('Network')).toBeNull();
    expect(screen.getByText('Disk usage')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: '60 min' }));
    expect(screen.getByText('Sent')).toBeVisible();
  });

  it('shows core values and updates peaks for the selected interval', async () => {
    const i18n = createInstance();
    await i18n.init({ lng: 'en', resources: { en: { translation: english } } });
    const get = vi.spyOn(apiClient, 'get').mockResolvedValue({
      data: {
        ...linux,
        proc_rss_mb: 20,
        swap_used_mb: 0,
        swap_total_mb: 2048,
        history: { resources: [sample(100, 620), sample(1000)] },
      },
    } as any);
    render(
      <I18nextProvider i18n={i18n}>
        <PerformancePage />
      </I18nextProvider>,
    );
    expect(await screen.findByText('Peak 620 MiB')).toBeVisible();
    expect(get).toHaveBeenCalledWith('/system/sysinfo?performance=1&since=0');
    expect(screen.getByText('0 MiB')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: '10 min' }));
    expect(screen.getByText('Peak 20 MiB')).toBeVisible();
    expect(screen.queryByRole('img', { name: 'Network' })).toBeNull();
    const svg = screen.getByRole('img', { name: /Core RSS/ });
    fireEvent.keyDown(svg, { key: 'ArrowLeft' });
    expect(screen.getByRole('status')).toHaveTextContent('20 MiB');
  });
});
