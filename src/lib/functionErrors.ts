import { FunctionsHttpError } from "@supabase/supabase-js";

/** The `error` code an edge function answered with, if it answered at all. */
export async function functionErrorCode(
  error: unknown,
): Promise<string | null> {
  if (!(error instanceof FunctionsHttpError)) return null;
  const body = await (error.context as Response)
    .clone()
    .json()
    .catch(() => null);
  return typeof body?.error === "string" ? body.error : null;
}
