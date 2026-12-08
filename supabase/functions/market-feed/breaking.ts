// Decides which headlines count as big news for the bullion market.
// Pure helpers (no Deno APIs) so the app's tests can exercise the rules.

export interface Headline { title: string; url: string; source: string; published_at: string | null }
export interface MarketAlert extends Headline { reason: string }

const METAL = /\b(gold|silver|bullion|precious metals?)\b/i;
// Previews, forecasts and opinion pieces are not events.
const SOFT = /\b(ahead of|awaits?|awaiting|in focus|eyes?|expected|expects?|could|may|might|outlook|forecasts?|preview|what to expect|analysis|opinion|op-ed|looming|why|how)\b|\?/i;

const RULES: { reason: string; needsMetal: boolean; all: RegExp[] }[] = [
  {
    reason: "Sharp price move",
    needsMetal: true,
    all: [/\b(record high|all-time high|record low|hits? (a |new )?record|surges?|soars?|skyrockets?|plunges?|plummets?|crash(es)?|tumbles?|slumps?|biggest (one-day |daily |weekly )?(gain|drop|fall|rise|jump))\b/i],
  },
  {
    reason: "Interest rate decision",
    needsMetal: false,
    all: [
      /\b(fed|federal reserve|fomc|ecb|rbi|reserve bank of india|nepal rastra bank|nrb)\b/i,
      /\b(cuts?|hikes?|raises?|lowers?|slash(es)?|holds?|keeps?|emergency)\b/i,
      /\b(rates?|interest)\b/i,
    ],
  },
  {
    reason: "Duty or import rule change",
    needsMetal: true,
    all: [
      /\b(duty|duties|tariffs?|quota|import (ban|curbs?|limit)|ban|tax)\b/i,
      /\b(hikes?|raises?|cuts?|slash(es)?|imposes?|lifts?|scraps?|bans?|increases?|reduces?|doubles?|halves?)\b/i,
    ],
  },
  {
    reason: "World event moving bullion",
    needsMetal: true,
    all: [/\b(war|invasion|missiles?|air ?strikes?|attacks?|sanctions?|ceasefire|crisis|default|bank(ing)? collapse|safe[- ]haven (rush|demand|buying))\b/i],
  },
];

/** Why a headline is big news for bullion, or null when it is ordinary. */
export function breakingReason(title: string): string | null {
  if (SOFT.test(title)) return null;
  for (const r of RULES) {
    if (r.needsMetal && !METAL.test(title)) continue;
    if (r.all.every((re) => re.test(title))) return r.reason;
  }
  return null;
}

/** Recent big-news headlines, newest first, one per story. */
export function pickAlerts(items: Headline[], now: number, maxAgeHours = 12, limit = 4): MarketAlert[] {
  const seen = new Set<string>();
  const out: MarketAlert[] = [];
  const recent = items
    .filter((a) => a.published_at && now - new Date(a.published_at).getTime() <= maxAgeHours * 3600_000 && new Date(a.published_at).getTime() <= now + 3600_000)
    .sort((a, b) => (b.published_at ?? "").localeCompare(a.published_at ?? ""));
  for (const a of recent) {
    const reason = breakingReason(a.title);
    if (!reason) continue;
    const key = a.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").slice(0, 50);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ title: a.title, url: a.url, source: a.source, published_at: a.published_at, reason });
    if (out.length >= limit) break;
  }
  return out;
}
