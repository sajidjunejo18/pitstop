// Browser side of Cloudflare Turnstile. Gets a fresh, single-use token right
// before each upload, so pages need no widget of their own. The widget only
// appears (bottom-right) if Cloudflare wants the person to click it.

const SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

type TurnstileApi = {
  render: (el: HTMLElement, options: Record<string, unknown>) => string;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let scriptPromise: Promise<TurnstileApi> | null = null;

function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  scriptPromise ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("Bot check failed to load.")));
    script.onerror = () => {
      scriptPromise = null;
      reject(new Error("Bot check failed to load. Check your connection."));
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

/**
 * A Turnstile token for one upload request, or null when no site key is set
 * (local development; the server skips the check there too).
 */
export async function getTurnstileToken(): Promise<string | null> {
  const sitekey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  if (!sitekey) return null;
  const turnstile = await loadTurnstile();

  return new Promise((resolve, reject) => {
    const el = document.createElement("div");
    el.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:9999";
    document.body.appendChild(el);

    // An object, not a const, because a callback could in theory run before render() returns.
    const widget: { id?: string } = {};
    const finish = (settle: () => void) => {
      if (widget.id) turnstile.remove(widget.id);
      el.remove();
      settle();
    };

    widget.id = turnstile.render(el, {
      sitekey,
      appearance: "interaction-only",
      callback: (token: string) => finish(() => resolve(token)),
      "error-callback": () => finish(() => reject(new Error("Bot check failed. Please try again."))),
      "timeout-callback": () => finish(() => reject(new Error("Bot check timed out. Please try again."))),
    });
  });
}
