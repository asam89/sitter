// Approximate places, from the first three characters of a postal code (the
// "forward sortation area", e.g. M1B). Server-only: a sitter's FSA is never
// sent to the browser, only a place name and a rounded distance.
//
// Data: GeoNames postal codes (geonames.org, CC BY 4.0), Ontario L/M/N only.

import FSA_DATA from "@/lib/data/fsa-ontario.json";

type Row = [name: string, lat: number, lng: number];
const FSAS = FSA_DATA as unknown as Record<string, Row>;

export const DEFAULT_AREA = "Greater Toronto Area";

type Point = { lat: number; lng: number };
// A postal area is one point. A city or neighbourhood name covers several, and
// anyone near any part of it counts as near it.
export type Place = { label: string; points: Point[] };

const pointOf = (fsa: string): Point => ({
  lat: FSAS[fsa][1],
  lng: FSAS[fsa][2],
});

// "M1B 2K9", "m1b2k9" and "M1B" all become "M1B"; anything else is null.
export function parseFsa(raw: string): string | null {
  const t = raw.toUpperCase().replace(/[\s-]/g, "");
  return /^[A-Z]\d[A-Z](\d[A-Z]\d)?$/.test(t) ? t.slice(0, 3) : null;
}

export function isKnownFsa(fsa: string): boolean {
  return fsa in FSAS;
}

function split(name: string): { main: string; inner: string[] } {
  const m = name.match(/^(.*?)\s*\((.*)\)$/);
  if (!m) return { main: name, inner: [] };
  return { main: m[1], inner: m[2].split("/").map((x) => x.trim()) };
}

const DIRECTION =
  /\s+(?:(?:Outer|Inner|North|South|East|West)\s+)?(?:North|South|East|West|Central|Northeast|Northwest|Southeast|Southwest)$/;

// "Malvern / Rouge River, Scarborough", "Ajax Southwest".
export function neighbourhoodOf(fsa: string): string | null {
  const row = FSAS[fsa];
  if (!row) return null;
  const { main, inner } = split(row[0]);
  if (inner.length === 0) return main;
  // Rural areas are named after a county, with the town in brackets.
  if (fsa[1] === "0") return inner[0];
  return `${inner.slice(0, 2).join(" / ")}, ${main}`;
}

// The municipality only: "Toronto", "Ajax", "Mississauga".
export function cityOf(fsa: string): string | null {
  const row = FSAS[fsa];
  if (!row) return null;
  if (fsa[0] === "M") return "Toronto";
  const { main, inner } = split(row[0]);
  if (fsa[1] === "0" && inner.length > 0) return inner[0];
  return main.replace(DIRECTION, "");
}

export function placeForFsa(fsa: string): Place | null {
  const label = neighbourhoodOf(fsa);
  return label ? { label, points: [pointOf(fsa)] } : null;
}

const fold = (t: string) =>
  t
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

// A postal code, or the name of a city or neighbourhood. Null when we don't
// recognise it (including postal codes outside the part of Ontario we cover).
export function resolvePlace(raw: string): Place | null {
  const fsa = parseFsa(raw);
  if (fsa) return placeForFsa(fsa);
  const q = fold(raw);
  if (q.length < 3) return null;

  const whole = Object.keys(FSAS).filter((f) => {
    const { main } = split(FSAS[f][0]);
    return fold(cityOf(f) ?? "") === q || fold(main) === q;
  });
  // Whole words only, so "York" doesn't also match "Yorkville".
  const hits =
    whole.length > 0
      ? whole
      : Object.keys(FSAS).filter((f) =>
          ` ${fold(FSAS[f][0])} `.includes(` ${q} `),
        );
  if (hits.length === 0) return null;
  const label = q.replace(/\b[a-z]/g, (c) => c.toUpperCase());
  return { label, points: hits.map(pointOf) };
}

// Closest approach between two places.
export function placeDistanceKm(a: Place, b: Place): number {
  return Math.min(
    ...a.points.flatMap((p) => b.points.map((q) => distanceKm(p, q))),
  );
}

function distanceKm(a: Point, b: Point): number {
  const rad = (x: number) => (x * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) *
      Math.cos(rad(b.lat)) *
      Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

// What anyone may see about where a sitter lives.
export function publicArea(sp: {
  homeFsa: string | null;
  city: string | null;
  showNeighbourhood: boolean;
}): string {
  if (sp.homeFsa) {
    const label = sp.showNeighbourhood
      ? neighbourhoodOf(sp.homeFsa)
      : cityOf(sp.homeFsa);
    if (label) return label;
  }
  return sp.city?.trim() || DEFAULT_AREA;
}
