// Our own funnel (home → product → cart → checkout → order). No personal
// data: a random id that lives only in this browser tab (sessionStorage), hashed
// again on the server. Each step is counted once per tab.

export type FunnelStep = "home" | "product" | "cart" | "checkout" | "order";

export function stepForPath(pathname: string): FunnelStep | null {
  if (pathname === "/") return "home";
  if (pathname.startsWith("/fan/")) return "product";
  if (pathname === "/cart") return "cart";
  if (pathname === "/checkout") return "checkout";
  if (/^\/order\/[^/]+\/thanks$/.test(pathname)) return "order";
  return null;
}

function tabId(): string | null {
  try {
    let id = sessionStorage.getItem("lumie_tab");
    if (!id) {
      id = crypto.randomUUID();
      sessionStorage.setItem("lumie_tab", id);
    }
    return id;
  } catch {
    return null;
  }
}

export function recordStep(step: FunnelStep | null) {
  if (!step || typeof navigator === "undefined") return;
  try {
    const seen = `lumie_step_${step}`;
    if (sessionStorage.getItem(seen)) return;
    const id = tabId();
    if (!id) return;
    sessionStorage.setItem(seen, "1");
    const body = JSON.stringify({ step, sid: id });
    if (!navigator.sendBeacon?.("/api/metrics", new Blob([body], { type: "text/plain" }))) {
      void fetch("/api/metrics", { method: "POST", body, keepalive: true }).catch(() => undefined);
    }
  } catch {
    // Funnel counts are best-effort; never break the page.
  }
}
