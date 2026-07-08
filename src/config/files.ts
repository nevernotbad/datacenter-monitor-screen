export const FILES = {
  hosts: '/data/raw/host_detail.dat',
  mods: '/data/raw/mod_detail.dat',
  disk: '/data/raw/disk_tsar.dat',
  pref: '/data/raw/pref_tsar.dat',
} as const;

export const DESIGN_WIDTH = 1920;
export const DESIGN_HEIGHT = 1080;
export const DEFAULT_INTERVAL_MS = 4000;
export const THEME_STORAGE_KEY = 'dc-monitor-theme';
export const LOG_LEVEL_STORAGE_KEY = 'dc-monitor-log-level';
