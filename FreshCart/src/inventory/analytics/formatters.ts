const inrCurrencyFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

const inrNumberFormatter = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 0,
});

export function formatINR(amount: number): string {
  return inrCurrencyFormatter.format(Math.round(amount));
}

export function formatNumberIN(value: number): string {
  return inrNumberFormatter.format(Math.round(value));
}

export function formatCompactINR(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 10000000) {
    return `₹${(value / 10000000).toFixed(1).replace(/\.0$/, '')}Cr`;
  }
  if (abs >= 100000) {
    return `₹${(value / 100000).toFixed(1).replace(/\.0$/, '')}L`;
  }
  if (abs >= 1000) {
    return `₹${(value / 1000).toFixed(value % 1000 === 0 ? 0 : 1).replace(/\.0$/, '')}k`;
  }
  return `₹${Math.round(value)}`;
}

export function formatCompactUnits(value: number): string {
  if (value >= 1000) {
    return `${(value / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  }
  return `${Math.round(value)}`;
}

export function formatSignedPercent(value: number): string {
  const prefix = value > 0 ? '+' : '';
  return `${prefix}${value.toFixed(1)}%`;
}

const AVATAR_COLORS = [
  { background: '#DCFCE7', color: '#166534' },
  { background: '#E0F2FE', color: '#075985' },
  { background: '#FEF3C7', color: '#92400E' },
  { background: '#EDE9FE', color: '#5B21B6' },
  { background: '#CCFBF1', color: '#0F766E' },
  { background: '#FEE2E2', color: '#991B1B' },
];

/** Initials on a soft colour that stays the same for the same name. */
export function avatarFor(name: string) {
  const words = name.trim().split(/\s+/);
  const letters = words.length > 1 ? [words[0], words[words.length - 1]] : words;
  const sum = [...name].reduce((total, letter) => total + (letter.codePointAt(0) ?? 0), 0);
  return {
    initials: letters.map((word) => ([...word][0] ?? '').toUpperCase()).join(''),
    ...AVATAR_COLORS[sum % AVATAR_COLORS.length],
  };
}
