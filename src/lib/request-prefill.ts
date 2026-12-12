// Carrying what a visitor searched for through sign-up, verification and into
// the booking form, so nothing is typed twice. Plain query params: no child
// details beyond how many and what ages.

export type Prefill = {
  start?: string; // Toronto-local "YYYY-MM-DDTHH:mm"
  hours?: number;
  children?: number;
  ages?: string;
};

type Raw = Record<string, string | string[] | undefined>;

export function param(raw: Raw, key: string): string {
  const v = raw[key];
  return (Array.isArray(v) ? v[0] : v)?.trim() ?? "";
}

function int(value: string, min: number, max: number): number | undefined {
  const n = Number(value);
  return value && Number.isInteger(n) && n >= min && n <= max ? n : undefined;
}

export function parsePrefill(raw: Raw): Prefill {
  const start = param(raw, "start");
  return {
    start:
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(start) &&
      !Number.isNaN(new Date(start).getTime())
        ? start
        : undefined,
    hours: int(param(raw, "hours"), 1, 12),
    children: int(param(raw, "children"), 1, 10),
    ages: param(raw, "ages").slice(0, 40) || undefined,
  };
}

export function withPrefill(path: string, p: Prefill): string {
  const q = new URLSearchParams();
  if (p.start) q.set("start", p.start);
  if (p.hours) q.set("hours", String(p.hours));
  if (p.children) q.set("children", String(p.children));
  if (p.ages) q.set("ages", p.ages);
  const s = q.toString();
  return s ? `${path}?${s}` : path;
}

// Where to send someone after they sign up, log in or verify. Only our own
// parent pages, so a crafted link can't bounce them to another site.
export function safeNext(raw: string | null | undefined): string | null {
  if (!raw || raw.length > 500) return null;
  return /^\/parent\/(?:book\/[a-z0-9]+|requests\/new)(?:\?[^\\#\s]*)?$/i.test(raw)
    ? raw
    : null;
}

// The sign-up gate: a signed-in parent goes straight there, everyone else
// makes an account first and comes back to it.
export function gated(path: string, signedIn: boolean): string {
  return signedIn
    ? path
    : `/signup?role=PARENT&next=${encodeURIComponent(path)}`;
}

// The app runs in America/Toronto, so local getters are the family's clock.
export function localInputValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `T${pad(d.getHours())}:${pad(d.getMinutes())}`
  );
}
