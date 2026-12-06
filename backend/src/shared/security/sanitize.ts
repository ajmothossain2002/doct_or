const SENSITIVE_KEY_PATTERN =
  /^(password|password_hash|passwordhash|token|access_token|refresh_token|secret|authorization|cookie|csrf_token)$/i;

export function sanitizeAuditSnapshot(value: unknown): unknown {
  if (value === null || value === undefined) {
    return null;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeAuditSnapshot(item));
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        continue;
      }
      clean[key] = sanitizeAuditSnapshot(val);
    }
    return clean;
  }
  return value;
}
