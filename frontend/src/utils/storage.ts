import { VERSION_KEY, SCHEMA_VERSION } from './constants';

/**
 * 检查并执行数据迁移
 * 读取 kc_version, 如果 < CURRENT_VERSION 则执行迁移
 */
export function migrateIfNeeded(): void {
  const storedVersion = localStorage.getItem(VERSION_KEY);
  const version = storedVersion ? parseInt(storedVersion, 10) : 0;

  if (version < SCHEMA_VERSION) {
    // 未来版本迁移逻辑放在这里
    localStorage.setItem(VERSION_KEY, String(SCHEMA_VERSION));
  }
}

/**
 * 检查 localStorage 是否可用
 */
export function isStorageAvailable(): boolean {
  try {
    const key = '__storage_test__';
    localStorage.setItem(key, '1');
    localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

/**
 * 检查 localStorage 配额
 */
export function isStorageQuotaExceeded(error: unknown): boolean {
  return (
    error instanceof DOMException &&
    (error.name === 'QuotaExceededError' ||
      error.name === 'NS_ERROR_DOM_QUOTA_REACHED')
  );
}
