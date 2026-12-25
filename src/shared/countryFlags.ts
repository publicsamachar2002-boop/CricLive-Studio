export interface CricketCountry {
  code: string;
  name: string;
  aliases: string[];
  accentColor: string;
  emoji: string;
  /** Compact inline SVG markup (3:2 ratio, viewBox 0 0 36 24) for 100% offline cross-platform rendering */
  svgBody: string;
}

const toDataUri = (svgBody: string): string => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 24" width="72" height="48">${svgBody}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
};

export const CRICKET_COUNTRIES: CricketCountry[] = [
  {
    code: 'IND',
    name: 'India',
    aliases: ['india', 'ind', 'bharat', 'team india'],
    accentColor: '#1D4ED8',
    emoji: '🇮🇳',
    svgBody:
      '<rect width="36" height="8" fill="#FF9933"/><rect y="8" width="36" height="8" fill="#FFFFFF"/><rect y="16" width="36" height="8" fill="#138808"/><circle cx="18" cy="12" r="3" fill="none" stroke="#000080" stroke-width="0.9"/><circle cx="18" cy="12" r="0.8" fill="#000080"/>',
  },
  {
    code: 'PAK',
    name: 'Pakistan',
    aliases: ['pakistan', 'pak'],
    accentColor: '#15803D',
    emoji: '🇵🇰',
    svgBody:
      '<rect width="36" height="24" fill="#01411C"/><rect width="9" height="24" fill="#FFFFFF"/><circle cx="23.5" cy="12" r="6" fill="#FFFFFF"/><circle cx="25.2" cy="10.7" r="5" fill="#01411C"/><polygon points="27,8.5 27.6,10.2 29.4,10.2 27.9,11.2 28.5,12.9 27,11.9 25.5,12.9 26.1,11.2 24.6,10.2 26.4,10.2" fill="#FFFFFF"/>',
  },
  {
    code: 'AUS',
    name: 'Australia',
    aliases: ['australia', 'aus', 'aussies'],
    accentColor: '#EAB308',
    emoji: '🇦🇺',
    svgBody:
      '<rect width="36" height="24" fill="#00008B"/><rect width="16" height="12" fill="#012169"/><path d="M0,0 L16,12 M16,0 L0,12" stroke="#FFFFFF" stroke-width="2.2"/><path d="M0,0 L16,12 M16,0 L0,12" stroke="#C8102E" stroke-width="1"/><path d="M8,0 V12 M0,6 H16" stroke="#FFFFFF" stroke-width="3.2"/><path d="M8,0 V12 M0,6 H16" stroke="#C8102E" stroke-width="1.8"/><circle cx="8" cy="18" r="2.2" fill="#FFFFFF"/><circle cx="27" cy="6" r="1.3" fill="#FFFFFF"/><circle cx="24" cy="11" r="1.3" fill="#FFFFFF"/><circle cx="30" cy="10" r="1.3" fill="#FFFFFF"/><circle cx="27" cy="17.5" r="1.5" fill="#FFFFFF"/>',
  },
  {
    code: 'ENG',
    name: 'England',
    aliases: ['england', 'eng', 'uk'],
    accentColor: '#DC2626',
    emoji: '🏴󠁧󠁢󠁥󠁮󠁧󠁿',
    svgBody:
      '<rect width="36" height="24" fill="#FFFFFF"/><rect x="15" width="6" height="24" fill="#CF142B"/><rect y="9" width="36" height="6" fill="#CF142B"/>',
  },
  {
    code: 'SA',
    name: 'South Africa',
    aliases: ['south africa', 'rsa', 'sa', 'proteas'],
    accentColor: '#16A34A',
    emoji: '🇿🇦',
    svgBody:
      '<rect width="36" height="12" fill="#E03C31"/><rect y="12" width="36" height="12" fill="#001489"/><polygon points="0,0 16,12 0,24" fill="#000000"/><path d="M0,0 L15,12 L0,24 M15,12 H36" fill="none" stroke="#FFFFFF" stroke-width="6"/><path d="M0,0 L15,12 L0,24 M15,12 H36" fill="none" stroke="#007749" stroke-width="4"/><polygon points="0,4.5 9.5,12 0,19.5" fill="#FFB81C"/><polygon points="0,7 6.5,12 0,17" fill="#000000"/>',
  },
  {
    code: 'NZ',
    name: 'New Zealand',
    aliases: ['new zealand', 'nz', 'blackcaps', 'kiwis'],
    accentColor: '#334155',
    emoji: '🇳🇿',
    svgBody:
      '<rect width="36" height="24" fill="#00247D"/><rect width="16" height="12" fill="#012169"/><path d="M0,0 L16,12 M16,0 L0,12" stroke="#FFFFFF" stroke-width="2.2"/><path d="M0,0 L16,12 M16,0 L0,12" stroke="#C8102E" stroke-width="1"/><path d="M8,0 V12 M0,6 H16" stroke="#FFFFFF" stroke-width="3.2"/><path d="M8,0 V12 M0,6 H16" stroke="#C8102E" stroke-width="1.8"/><circle cx="27" cy="5.5" r="1.4" fill="#CC142B" stroke="#FFFFFF" stroke-width="0.6"/><circle cx="24" cy="11" r="1.4" fill="#CC142B" stroke="#FFFFFF" stroke-width="0.6"/><circle cx="30" cy="10" r="1.4" fill="#CC142B" stroke="#FFFFFF" stroke-width="0.6"/><circle cx="27" cy="18" r="1.6" fill="#CC142B" stroke="#FFFFFF" stroke-width="0.6"/>',
  },
  {
    code: 'SL',
    name: 'Sri Lanka',
    aliases: ['sri lanka', 'sl', 'lanka'],
    accentColor: '#1E40AF',
    emoji: '🇱🇰',
    svgBody:
      '<rect width="36" height="24" fill="#FFBE29"/><rect x="2" y="2" width="5" height="20" fill="#00534E"/><rect x="7" y="2" width="5" height="20" fill="#EB7400"/><rect x="14" y="2" width="20" height="20" fill="#8D153A"/><circle cx="24" cy="12" r="5" fill="#FFBE29"/><rect x="22" y="10" width="4" height="5" fill="#8D153A"/>',
  },
  {
    code: 'BAN',
    name: 'Bangladesh',
    aliases: ['bangladesh', 'ban', 'tigers'],
    accentColor: '#059669',
    emoji: '🇧🇩',
    svgBody: '<rect width="36" height="24" fill="#006A4E"/><circle cx="16" cy="12" r="6.5" fill="#F42A41"/>',
  },
  {
    code: 'AFG',
    name: 'Afghanistan',
    aliases: ['afghanistan', 'afg'],
    accentColor: '#2563EB',
    emoji: '🇦🇫',
    svgBody:
      '<rect width="12" height="24" fill="#000000"/><rect x="12" width="12" height="24" fill="#BF0000"/><rect x="24" width="12" height="24" fill="#009900"/><circle cx="18" cy="12" r="4" fill="none" stroke="#FFFFFF" stroke-width="1.2"/>',
  },
  {
    code: 'WI',
    name: 'West Indies',
    aliases: ['west indies', 'wi', 'windies'],
    accentColor: '#991B1B',
    emoji: '🌴',
    svgBody:
      '<rect width="36" height="24" fill="#7B002C"/><circle cx="18" cy="12" r="7" fill="#F5B742" stroke="#FFFFFF" stroke-width="1.2"/><rect x="15.2" y="8" width="1.2" height="8" fill="#7B002C"/><rect x="17.4" y="8" width="1.2" height="8" fill="#7B002C"/><rect x="19.6" y="8" width="1.2" height="8" fill="#7B002C"/><rect x="14.5" y="7.5" width="7" height="1.2" fill="#7B002C"/>',
  },
  {
    code: 'ZIM',
    name: 'Zimbabwe',
    aliases: ['zimbabwe', 'zim'],
    accentColor: '#DC2626',
    emoji: '🇿🇼',
    svgBody:
      '<rect width="36" height="3.4" fill="#006400"/><rect y="3.4" width="36" height="3.4" fill="#FFD200"/><rect y="6.8" width="36" height="3.4" fill="#D40000"/><rect y="10.2" width="36" height="3.6" fill="#000000"/><rect y="13.8" width="36" height="3.4" fill="#D40000"/><rect y="17.2" width="36" height="3.4" fill="#FFD200"/><rect y="20.6" width="36" height="3.4" fill="#006400"/><polygon points="0,0 13,12 0,24" fill="#FFFFFF" stroke="#000000" stroke-width="1"/><circle cx="4.5" cy="12" r="2.2" fill="#D40000"/>',
  },
  {
    code: 'IRE',
    name: 'Ireland',
    aliases: ['ireland', 'ire'],
    accentColor: '#16A34A',
    emoji: '🇮🇪',
    svgBody:
      '<rect width="12" height="24" fill="#169B62"/><rect x="12" width="12" height="24" fill="#FFFFFF"/><rect x="24" width="12" height="24" fill="#FF883E"/>',
  },
  {
    code: 'NED',
    name: 'Netherlands',
    aliases: ['netherlands', 'ned', 'holland', 'dutch'],
    accentColor: '#EA580C',
    emoji: '🇳🇱',
    svgBody:
      '<rect width="36" height="8" fill="#AE1C28"/><rect y="8" width="36" height="8" fill="#FFFFFF"/><rect y="16" width="36" height="8" fill="#21468B"/>',
  },
  {
    code: 'SCO',
    name: 'Scotland',
    aliases: ['scotland', 'sco'],
    accentColor: '#1E3A8A',
    emoji: '🏴󠁧󠁢󠁳󠁣󠁴󠁿',
    svgBody:
      '<rect width="36" height="24" fill="#0065BD"/><path d="M0,0 L36,24 M36,0 L0,24" stroke="#FFFFFF" stroke-width="4.5"/>',
  },
  {
    code: 'NEP',
    name: 'Nepal',
    aliases: ['nepal', 'nep'],
    accentColor: '#DC2626',
    emoji: '🇳🇵',
    svgBody:
      '<rect width="36" height="24" fill="#0B1220"/><polygon points="6,2 24,11 13,11 26,22 6,22" fill="#DC143C" stroke="#003893" stroke-width="1.6"/><circle cx="12" cy="8" r="2" fill="#FFFFFF"/><circle cx="12.5" cy="17" r="2.6" fill="#FFFFFF"/>',
  },
  {
    code: 'USA',
    name: 'USA',
    aliases: ['usa', 'united states', 'america'],
    accentColor: '#1D4ED8',
    emoji: '🇺🇸',
    svgBody:
      '<rect width="36" height="24" fill="#FFFFFF"/><rect width="36" height="2.4" fill="#B22234"/><rect y="4.8" width="36" height="2.4" fill="#B22234"/><rect y="9.6" width="36" height="2.4" fill="#B22234"/><rect y="14.4" width="36" height="2.4" fill="#B22234"/><rect y="19.2" width="36" height="2.4" fill="#B22234"/><rect width="15" height="12" fill="#3C3B6E"/><circle cx="4" cy="3.5" r="0.9" fill="#FFFFFF"/><circle cx="8" cy="3.5" r="0.9" fill="#FFFFFF"/><circle cx="12" cy="3.5" r="0.9" fill="#FFFFFF"/><circle cx="6" cy="6.5" r="0.9" fill="#FFFFFF"/><circle cx="10" cy="6.5" r="0.9" fill="#FFFFFF"/><circle cx="4" cy="9.5" r="0.9" fill="#FFFFFF"/><circle cx="8" cy="9.5" r="0.9" fill="#FFFFFF"/><circle cx="12" cy="9.5" r="0.9" fill="#FFFFFF"/>',
  },
  {
    code: 'UAE',
    name: 'UAE',
    aliases: ['uae', 'emirates', 'united arab emirates'],
    accentColor: '#16A34A',
    emoji: '🇦🇪',
    svgBody:
      '<rect width="36" height="8" fill="#00732F"/><rect y="8" width="36" height="8" fill="#FFFFFF"/><rect y="16" width="36" height="8" fill="#000000"/><rect width="9" height="24" fill="#FF0000"/>',
  },
  {
    code: 'OMA',
    name: 'Oman',
    aliases: ['oman', 'oma'],
    accentColor: '#DC2626',
    emoji: '🇴🇲',
    svgBody:
      '<rect width="36" height="8" fill="#FFFFFF"/><rect y="8" width="36" height="8" fill="#DB161B"/><rect y="16" width="36" height="8" fill="#008000"/><rect width="9" height="24" fill="#DB161B"/><circle cx="4.5" cy="4.5" r="1.8" fill="#FFFFFF"/>',
  },
  {
    code: 'NAM',
    name: 'Namibia',
    aliases: ['namibia', 'nam'],
    accentColor: '#1D4ED8',
    emoji: '🇳🇦',
    svgBody:
      '<rect width="36" height="24" fill="#003580"/><polygon points="0,24 36,0 36,24" fill="#009543"/><path d="M0,24 L36,0" stroke="#FFFFFF" stroke-width="6.5"/><path d="M0,24 L36,0" stroke="#D21034" stroke-width="4.2"/><circle cx="7" cy="6.5" r="3.2" fill="#FFCE00"/>',
  },
  {
    code: 'CAN',
    name: 'Canada',
    aliases: ['canada', 'can'],
    accentColor: '#DC2626',
    emoji: '🇨🇦',
    svgBody:
      '<rect width="36" height="24" fill="#FFFFFF"/><rect width="9" height="24" fill="#FF0000"/><rect x="27" width="9" height="24" fill="#FF0000"/><polygon points="18,6 19.8,10.5 23,10 20.5,13 21.8,16 18,14.5 14.2,16 15.5,13 13,10 16.2,10.5" fill="#FF0000"/><rect x="17.4" y="14.5" width="1.2" height="3.8" fill="#FF0000"/>',
  },
  {
    code: 'UGA',
    name: 'Uganda',
    aliases: ['uganda', 'uga'],
    accentColor: '#F59E0B',
    emoji: '🇺🇬',
    svgBody:
      '<rect width="36" height="4" fill="#000000"/><rect y="4" width="36" height="4" fill="#FCDC04"/><rect y="8" width="36" height="4" fill="#D90000"/><rect y="12" width="36" height="4" fill="#000000"/><rect y="16" width="36" height="4" fill="#FCDC04"/><rect y="20" width="36" height="4" fill="#D90000"/><circle cx="18" cy="12" r="4" fill="#FFFFFF"/><circle cx="18" cy="12" r="1.6" fill="#000000"/>',
  },
  {
    code: 'PNG',
    name: 'Papua New Guinea',
    aliases: ['papua new guinea', 'png'],
    accentColor: '#DC2626',
    emoji: '🇵🇬',
    svgBody:
      '<polygon points="0,0 36,0 36,24" fill="#CE1126"/><polygon points="0,0 36,24 0,24" fill="#000000"/><circle cx="27" cy="7.5" r="3.2" fill="#FCD116"/><circle cx="9" cy="17" r="1.3" fill="#FFFFFF"/><circle cx="12" cy="14" r="1.1" fill="#FFFFFF"/><circle cx="6" cy="14" r="1.1" fill="#FFFFFF"/><circle cx="9" cy="11" r="1.1" fill="#FFFFFF"/>',
  },
  {
    code: 'HK',
    name: 'Hong Kong',
    aliases: ['hong kong', 'hk', 'hkg'],
    accentColor: '#DC2626',
    emoji: '🇭🇰',
    svgBody:
      '<rect width="36" height="24" fill="#DE2910"/><circle cx="18" cy="12" r="5" fill="#FFFFFF"/><circle cx="18" cy="12" r="2.2" fill="#DE2910"/>',
  },
  {
    code: 'KEN',
    name: 'Kenya',
    aliases: ['kenya', 'ken'],
    accentColor: '#15803D',
    emoji: '🇰🇪',
    svgBody:
      '<rect width="36" height="7" fill="#000000"/><rect y="7" width="36" height="1.5" fill="#FFFFFF"/><rect y="8.5" width="36" height="7" fill="#BB0000"/><rect y="15.5" width="36" height="1.5" fill="#FFFFFF"/><rect y="17" width="36" height="7" fill="#006600"/><ellipse cx="18" cy="12" rx="3.2" ry="6" fill="#BB0000" stroke="#FFFFFF" stroke-width="0.9"/>',
  },
];

const BY_CODE = new Map<string, CricketCountry>();
const BY_ALIAS = new Map<string, CricketCountry>();
const DATA_URI_CACHE = new Map<string, string>();

for (const c of CRICKET_COUNTRIES) {
  BY_CODE.set(c.code.toUpperCase(), c);
  BY_ALIAS.set(c.name.toLowerCase(), c);
  BY_ALIAS.set(c.code.toLowerCase(), c);
  for (const a of c.aliases) {
    BY_ALIAS.set(a.toLowerCase(), c);
  }
}

export function findCountryByCodeOrName(input?: string | null): CricketCountry | null {
  if (!input) return null;
  const clean = input.trim().toLowerCase();
  if (!clean) return null;
  const direct = BY_ALIAS.get(clean);
  if (direct) return direct;
  // Exact word match fallback (e.g., "India XI" -> India, "Pakistan Stars" -> Pakistan)
  for (const c of CRICKET_COUNTRIES) {
    const escaped = c.name.toLowerCase();
    if (clean === escaped || clean.startsWith(`${escaped} `) || clean.endsWith(` ${escaped}`)) {
      return c;
    }
  }
  return null;
}

export function resolveTeamCountry(team?: {
  flag?: string;
  name?: string;
  shortName?: string;
} | null): CricketCountry | null {
  if (!team) return null;
  return (
    findCountryByCodeOrName(team.flag) ??
    findCountryByCodeOrName(team.name) ??
    findCountryByCodeOrName(team.shortName)
  );
}

export function getCountryFlagDataUrl(codeOrCountry: string | CricketCountry | null | undefined): string | null {
  if (!codeOrCountry) return null;
  const country =
    typeof codeOrCountry === 'string'
      ? findCountryByCodeOrName(codeOrCountry)
      : codeOrCountry;
  if (!country) return null;
  let uri = DATA_URI_CACHE.get(country.code);
  if (!uri) {
    uri = toDataUri(country.svgBody);
    DATA_URI_CACHE.set(country.code, uri);
  }
  return uri;
}
