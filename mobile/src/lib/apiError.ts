import { i18n, serverMessage } from '@/i18n';

/** Why an action failed, in the app's language (shown to the player). */
export type Failure = { ok: false; message: string };

/**
 * What an action that can fail returns: done (with the fields of `T`, when it gives something
 * back), or the message that says why not.
 */
export type Result<T extends object = object> = ({ ok: true } & T) | Failure;

/**
 * The message in a server answer's body (`{ message }`, in English), in the app's language;
 * `fallback` when it has none or the body is not JSON.
 */
export function bodyMessage(body: unknown, fallback: string): string {
    const message = (body as { message?: unknown } | null)?.message;
    // Only strings are server texts: anything else is a malformed answer, so the fallback.
    return (typeof message === 'string' ? serverMessage(message) : null) ?? fallback;
}

/** The message a server answer carries (success or not); `fallback` when it has none. */
export async function responseMessage(res: Response, fallback: string): Promise<string> {
    try {
        return bodyMessage(await res.json(), fallback);
    } catch {
        return fallback;
    }
}

// The API client (lib/api.ts) uses fetch: a refused request resolves with a Response, an
// unreachable server rejects. Tests mock Responses as plain objects, so check by shape.
const isResponse = (failure: unknown): failure is Response => typeof (failure as Response | null)?.json === 'function';

/**
 * What to show the player for a failed API call. `failure` is either the server's answer (not ok:
 * its message, else `fallback`) or what the call threw (no answer: the server is out of reach).
 */
export async function apiErrorMessage(failure: unknown, fallback: string): Promise<string> {
    return isResponse(failure) ? responseMessage(failure, fallback) : i18n.t('errors.noServer');
}
