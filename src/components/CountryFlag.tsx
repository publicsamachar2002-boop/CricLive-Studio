import React from 'react';
import {
  getCountryFlagDataUrl,
  resolveTeamCountry,
  findCountryByCodeOrName,
  type CricketCountry,
} from '../shared/countryFlags.ts';
import type { Team } from '../shared/types.ts';

interface CountryFlagProps {
  team?: Pick<Team, 'flag' | 'name' | 'shortName'> | null;
  country?: CricketCountry | string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<CountryFlagProps['size']>, string> = {
  xs: 'w-4 h-[11px] rounded-[2px]',
  sm: 'w-5 h-[14px] rounded-[3px]',
  md: 'w-7 h-[19px] rounded-[3px]',
  lg: 'w-9 h-[24px] rounded-[4px]',
  xl: 'w-12 h-8 rounded-md',
};

export const CountryFlag: React.FC<CountryFlagProps> = ({
  team,
  country,
  size = 'sm',
  className = '',
}) => {
  const resolved = country
    ? typeof country === 'string'
      ? findCountryByCodeOrName(country)
      : country
    : resolveTeamCountry(team);

  if (!resolved) return null;
  const src = getCountryFlagDataUrl(resolved);
  if (!src) return null;

  return (
    <img
      src={src}
      alt={`${resolved.name} flag`}
      title={resolved.name}
      className={`inline-block object-cover border border-white/25 shadow-sm shrink-0 select-none ${SIZE_CLASSES[size]} ${className}`}
      draggable={false}
    />
  );
};
