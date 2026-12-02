/**
 * supabase-js reports any non-2xx Edge Function response as `error` and drops the
 * body. Our functions still send a JSON body with a user-facing `error` message
 * (e.g. 402 "out of credits"), so read it back from the response.
 */
export async function functionErrorBody(error: unknown): Promise<Record<string, unknown> | null> {
  const ctx = (error as { context?: unknown } | null)?.context;
  if (!ctx || typeof (ctx as Response).json !== "function") return null;
  try {
    const body = await (ctx as Response).clone().json();
    return body && typeof body === "object" ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** HTTP status of a failed function call, if known. */
export function functionErrorStatus(error: unknown): number | null {
  const status = ((error as { context?: { status?: unknown } } | null)?.context as { status?: unknown } | undefined)?.status;
  return typeof status === "number" ? status : null;
}
