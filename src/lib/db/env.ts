/**
 * Trims whitespace and strips accidental surrounding quotes from env vars
 * (common when pasting .env values into hosting dashboards).
 */
export function readSanitizedEnv(...keys: string[]): string | null {
  for (const key of keys) {
    const raw = process.env[key];
    if (!raw) continue;
    let val = raw.trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1).trim();
    }
    if (val.length > 0) {
      return val;
    }
  }
  return null;
}
