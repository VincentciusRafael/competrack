import type { PublicCompetition } from '../types';

/**
 * Country network for the hero globe.
 *
 * The database does not store a host country (all competitions are online),
 * so a competition's country is resolved in this order:
 *   1. `host_country` if the column exists later (ISO code or country name),
 *   2. an explicit city/organizer hint (e.g. Institut Teknologi Bandung),
 *   3. a country name mentioned in the title/organizer/description,
 *   4. a currency hint (₹ / Rs → India),
 *   5. the neutral "Global / Online" hub.
 *
 * This is display-only: nothing is written back to Supabase. The resolver is
 * isolated here so a real host-country field can replace it later.
 */

export const GLOBAL_COUNTRY = 'GLOBAL';

interface CountryInfo {
  name: string;
  lat: number;
  lon: number;
}

/** Approximate geographic centre for each country we know about. */
const COUNTRIES: Record<string, CountryInfo> = {
  AR: { name: 'Argentina', lat: -38.4, lon: -63.6 },
  AT: { name: 'Austria', lat: 47.5, lon: 14.6 },
  AU: { name: 'Australia', lat: -25.3, lon: 133.8 },
  BD: { name: 'Bangladesh', lat: 23.7, lon: 90.4 },
  BE: { name: 'Belgium', lat: 50.5, lon: 4.5 },
  BR: { name: 'Brazil', lat: -14.2, lon: -51.9 },
  CA: { name: 'Canada', lat: 56.1, lon: -106.3 },
  CH: { name: 'Switzerland', lat: 46.8, lon: 8.2 },
  CL: { name: 'Chile', lat: -35.7, lon: -71.5 },
  CN: { name: 'China', lat: 35.9, lon: 104.2 },
  CZ: { name: 'Czechia', lat: 49.8, lon: 15.5 },
  DE: { name: 'Germany', lat: 51.2, lon: 10.4 },
  DK: { name: 'Denmark', lat: 56.3, lon: 9.5 },
  EG: { name: 'Egypt', lat: 26.8, lon: 30.8 },
  ES: { name: 'Spain', lat: 40.5, lon: -3.7 },
  ET: { name: 'Ethiopia', lat: 9.1, lon: 40.5 },
  FI: { name: 'Finland', lat: 61.9, lon: 25.7 },
  FR: { name: 'France', lat: 46.2, lon: 2.2 },
  GB: { name: 'United Kingdom', lat: 55.4, lon: -3.4 },
  GH: { name: 'Ghana', lat: 7.9, lon: -1 },
  HK: { name: 'Hong Kong', lat: 22.3, lon: 114.2 },
  ID: { name: 'Indonesia', lat: -2.5, lon: 118 },
  IE: { name: 'Ireland', lat: 53.1, lon: -7.7 },
  IL: { name: 'Israel', lat: 31, lon: 34.9 },
  IN: { name: 'India', lat: 21, lon: 78 },
  IR: { name: 'Iran', lat: 32.4, lon: 53.7 },
  IT: { name: 'Italy', lat: 41.9, lon: 12.6 },
  JP: { name: 'Japan', lat: 36.2, lon: 138.2 },
  KE: { name: 'Kenya', lat: -0.02, lon: 37.9 },
  KH: { name: 'Cambodia', lat: 12.6, lon: 105 },
  KR: { name: 'South Korea', lat: 36.5, lon: 127.9 },
  KZ: { name: 'Kazakhstan', lat: 48, lon: 66.9 },
  LK: { name: 'Sri Lanka', lat: 7.9, lon: 80.8 },
  MA: { name: 'Morocco', lat: 31.8, lon: -7.1 },
  MM: { name: 'Myanmar', lat: 21.9, lon: 95.9 },
  MX: { name: 'Mexico', lat: 23.6, lon: -102.6 },
  MY: { name: 'Malaysia', lat: 4.2, lon: 101.9 },
  NG: { name: 'Nigeria', lat: 9.1, lon: 8.7 },
  NL: { name: 'Netherlands', lat: 52.1, lon: 5.3 },
  NO: { name: 'Norway', lat: 60.5, lon: 8.5 },
  NP: { name: 'Nepal', lat: 28.4, lon: 84.1 },
  NZ: { name: 'New Zealand', lat: -40.9, lon: 174.9 },
  PH: { name: 'Philippines', lat: 13, lon: 122 },
  PK: { name: 'Pakistan', lat: 30.4, lon: 69.3 },
  PL: { name: 'Poland', lat: 51.9, lon: 19.1 },
  PT: { name: 'Portugal', lat: 39.4, lon: -8.2 },
  QA: { name: 'Qatar', lat: 25.4, lon: 51.2 },
  RU: { name: 'Russia', lat: 61.5, lon: 105.3 },
  SA: { name: 'Saudi Arabia', lat: 23.9, lon: 45.1 },
  SE: { name: 'Sweden', lat: 60.1, lon: 18.6 },
  SG: { name: 'Singapore', lat: 1.35, lon: 103.8 },
  TH: { name: 'Thailand', lat: 15.9, lon: 101 },
  TR: { name: 'Türkiye', lat: 39, lon: 35.2 },
  TW: { name: 'Taiwan', lat: 23.7, lon: 121 },
  TZ: { name: 'Tanzania', lat: -6.4, lon: 34.9 },
  UA: { name: 'Ukraine', lat: 48.4, lon: 31.2 },
  US: { name: 'United States', lat: 39.8, lon: -98.6 },
  UZ: { name: 'Uzbekistan', lat: 41.4, lon: 64.6 },
  VN: { name: 'Vietnam', lat: 16, lon: 107.8 },
  ZA: { name: 'South Africa', lat: -30.6, lon: 22.9 },
};

const GLOBAL_INFO: CountryInfo = { name: 'Global / Online', lat: 8, lon: 12 };

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Explicit place/organizer hints first, then country names, then currencies. */
const COUNTRY_HINTS: [RegExp, string][] = [
  [/\b(bandung|jakarta|surabaya|yogyakarta|institut teknologi bandung|gdgoc|\bitb\b)\b/i, 'ID'],
  [/\b(bengaluru|bangalore|mumbai|new delhi|delhi|hyderabad|pune)\b/i, 'IN'],
  [/\b(san francisco|new york|seattle|austin)\b/i, 'US'],
  [/\b(london|manchester|oxford)\b/i, 'GB'],
  [/\b(tokyo|osaka|kyoto)\b/i, 'JP'],
  [/\b(singapore)\b/i, 'SG'],
  [/\b(kuala lumpur|penang)\b/i, 'MY'],
];

for (const [code, info] of Object.entries(COUNTRIES)) {
  COUNTRY_HINTS.push([new RegExp(`\\b${escapeRegExp(info.name)}\\b`, 'i'), code]);
}
COUNTRY_HINTS.push([/₹/, 'IN'], [/\brs\.?\b/i, 'IN'], [/\brupees?\b/i, 'IN']);

export interface CompetitionCountrySource {
  title: string;
  organizer: string;
  description: string;
  host_country?: string | null;
}

function normaliseCountry(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  const upper = value.toUpperCase();
  if (upper === GLOBAL_COUNTRY || upper === 'ONLINE' || upper === 'WEB') return GLOBAL_COUNTRY;
  if (COUNTRIES[upper]) return upper;
  const byName = Object.entries(COUNTRIES).find(([, info]) => info.name.toLowerCase() === value.toLowerCase());
  return byName ? byName[0] : null;
}

export function resolveCompetitionCountry(c: CompetitionCountrySource): string {
  const stored = c.host_country ? normaliseCountry(c.host_country) : null;
  if (stored) return stored;
  const haystack = `${c.title} ${c.organizer} ${c.description}`;
  for (const [pattern, code] of COUNTRY_HINTS) {
    if (pattern.test(haystack)) return code;
  }
  return GLOBAL_COUNTRY;
}

export function countryCoordinates(code: string): { lat: number; lon: number } {
  const info = COUNTRIES[code] ?? GLOBAL_INFO;
  return { lat: info.lat, lon: info.lon };
}

export function countryName(code: string): string {
  return COUNTRIES[code]?.name ?? GLOBAL_INFO.name;
}

export interface CountryNode {
  code: string;
  name: string;
  lat: number;
  lon: number;
  count: number;
  competitions: { title: string; date: string }[];
}

export interface GlobeNetwork {
  nodes: CountryNode[];
  /** Distinct countries in chronological competition order (oldest → newest). */
  route: string[];
}

export function buildGlobeNetwork(
  competitions: Pick<PublicCompetition, 'country' | 'date' | 'title'>[],
): GlobeNetwork {
  const byCountry = new Map<string, CountryNode>();

  for (const c of competitions) {
    const code = c.country || GLOBAL_COUNTRY;
    const { lat, lon } = countryCoordinates(code);
    const node = byCountry.get(code) ?? {
      code,
      name: countryName(code),
      lat,
      lon,
      count: 0,
      competitions: [],
    };
    node.count += 1;
    node.competitions.push({ title: c.title, date: c.date });
    byCountry.set(code, node);
  }

  const nodes = [...byCountry.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  const chronological = [...competitions].sort((a, b) => a.date.localeCompare(b.date));
  const route: string[] = [];
  for (const c of chronological) {
    const code = c.country || GLOBAL_COUNTRY;
    if (route[route.length - 1] !== code) route.push(code);
  }

  return { nodes, route };
}
