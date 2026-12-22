// The visitor's cookie choice (Nigeria Data Protection Act 2023): ad pixels
// load only after "ads". Stored in a first-party cookie so the server can
// honour it too (server-side events are sent only with "ads").

export type Consent = "ads" | "essential";
export const CONSENT_COOKIE = "lumie_consent";
/** Cookies the ad platforms (and we, for TikTok's click id) set; removed on "essential". */
export const AD_COOKIES = ["_fbp", "_fbc", "_ttp", "lumie_ttclid"];
const DAYS = 180;

const listeners = new Set<() => void>();

function readCookie(name: string): string | null {
  const match = document.cookie.split("; ").find((part) => part.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : null;
}

function writeCookie(name: string, value: string, days: number) {
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${name}=${encodeURIComponent(value)}; Max-Age=${days * 86400}; Path=/; SameSite=Lax${secure}`;
}

function removeCookie(name: string) {
  // The pixels set theirs on the registrable domain; clear both forms.
  const host = location.hostname;
  const parent = host.split(".").slice(-2).join(".");
  for (const domain of ["", `; Domain=${host}`, `; Domain=.${parent}`]) {
    document.cookie = `${name}=; Max-Age=0; Path=/${domain}`;
  }
}

export const consentStore = {
  get(): Consent | null {
    const value = readCookie(CONSENT_COOKIE);
    return value === "ads" || value === "essential" ? value : null;
  },
  /** Server render: unknown, so nothing loads and no banner flashes. */
  getServer(): Consent | "unknown" {
    return "unknown";
  },
  set(value: Consent) {
    const before = consentStore.get();
    writeCookie(CONSENT_COOKIE, value, DAYS);
    if (value === "essential") AD_COOKIES.forEach(removeCookie);
    listeners.forEach((listener) => listener());
    // Withdrawing consent: reload so already-loaded pixel scripts are gone.
    if (before === "ads" && value === "essential") location.reload();
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

export const attributionCookie = { readCookie, writeCookie };
