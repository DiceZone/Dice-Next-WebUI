/**
 * Dashboard statistics types.
 *
 * Used by the dashboard overview page and its query.
 */

/** Statistical summary displayed on the main dashboard.
 *  Matches the Dice!Next backend GET /api/dashboard/stats response. */
export interface DashboardStats {
  /** Server uptime in seconds. */
  uptime_seconds: number;
  /** Number of adapters currently connected. */
  active_connections: number;
  /** Distinct player profiles known to this bot. */
  player_count?: number;
  /** Distinct groups that are still present in group settings. */
  group_count?: number;
  /** Game logs currently recording (status active). */
  active_logs?: number;
  /** All game logs, including paused and finished ones. */
  total_logs?: number;
  /** Total number of configured adapters (for the "connected / total" display). */
  total_adapters: number;
  /** Commands handled since the process started. */
  total_commands: number;
  /** Total number of custom reply rules. */
  total_rules: number;
  /** Number of active game sessions (.log sessions). */
  active_sessions: number;
  /** Host system metrics (CPU / memory / disk). */
  system?: SystemInfo;
  /** Recent log entries (max 10 from server). */
  recent_logs: RecentLogEntry[];
}

/** The filesystem containing the running instance's main database, not folder size. */
export interface DiskInfo {
  /** Resolved data path; optional for older backends. */
  path?: string;
  mount: string;
  label: string;
  fs: string;
  model: string;
  total_gb: number;
  used_gb: number;
  load: number;
}

/** Host machine metrics from GET /api/system/sysinfo (and dashboard `system`). */
export interface SystemInfo {
  os: string;
  os_id: string;          // logo key: windows/ubuntu/debian/centos/rocky/linux/macos/android
  cpu_model: string;
  cpu_cores: number;      // logical
  cpu_physical: number;   // physical cores
  cpu_mhz: number;        // base frequency
  /** CPU load percentage, or -1 if unavailable. */
  cpu_load: number;
  mem_total_mb: number;
  mem_used_mb: number;
  mem_load: number;
  mem_speed_mhz: number;  // module speed (0 = unknown)
  proc_mem_mb: number;
  proc_rss_mb?: number | null;
  proc_virtual_mb?: number | null;
  disk_write_bps?: number | null;
  disk_read_bps?: number | null;
  net_tx_bps?: number | null;
  net_rx_bps?: number | null;
  disks: DiskInfo[];
}

/** A single log entry shown in the recent logs stream. */
export interface RecentLogEntry {
  id: string;
  timestamp: string;
  level: 'trace' | 'debug' | 'info' | 'success' | 'warn' | 'error';
  module?: string;
  message: string;
  msg_id?: string;
  details?: Record<string, unknown>;
}
