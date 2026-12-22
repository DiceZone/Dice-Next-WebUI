export const ADMIN_PASSWORD_MAX_LENGTH = 64;

export function sanitizeAdminPassword(value: string): string {
  return value.replace(/[^\x21-\x7E]/g, '').slice(0, ADMIN_PASSWORD_MAX_LENGTH);
}

/** 登录框：旧口令可以含空格，其余与新口令相同，只收标准字符。 */
export function sanitizeLoginPassword(value: string): string {
  return value.replace(/[^\x20-\x7E]/g, '');
}

export function isValidAdminPassword(value: string, allowEmpty = false): boolean {
  if (!value) return allowEmpty;
  return /^[\x21-\x7E]{8,64}$/.test(value)
    && /[A-Z]/.test(value)
    && /[a-z]/.test(value)
    && /[0-9]/.test(value)
    && /[^A-Za-z0-9]/.test(value);
}