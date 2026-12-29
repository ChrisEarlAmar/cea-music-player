/** Native rejections carry a stable code; never parse message text to decide behaviour. */
export function describeError(error: unknown): string {
  const { code, message } = (error ?? {}) as { code?: string; message?: string };
  return code ? `${code}: ${message ?? ''}` : String(message ?? error);
}
