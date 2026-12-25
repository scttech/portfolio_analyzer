import type { Profile } from './allocation';

export const ACCOUNT_TYPES = { taxable: 'Taxable', ira: 'Traditional IRA', roth: 'Roth IRA' } as const;
export type AccountType = keyof typeof ACCOUNT_TYPES;

export const isAccountType = (v: unknown): v is AccountType => typeof v === 'string' && Object.hasOwn(ACCOUNT_TYPES, v);

export const TAX_NOTES: Record<AccountType, string> = {
  taxable: 'Dividends are taxed in the year they are paid, even when reinvested, and selling at a gain can be taxed.',
  ira: 'Nothing is taxed while it stays in the account. Withdrawals are generally taxed as ordinary income, so you keep less than the figures shown.',
  roth: 'Nothing is taxed while it stays in the account, and qualified withdrawals are tax-free.',
};

/** The portfolio's own type decides; without one, the answer on the Plan tab stands. */
export function withAccount(profile: Profile, account: AccountType | undefined): Profile {
  if (!account) return profile;
  return { ...profile, account: account === 'taxable' ? 'taxable' : 'sheltered' };
}

/** A guess from a broker's account name, such as "ROTH IRA" or "Individual - TOD". */
export function guessAccountType(name: string): AccountType | undefined {
  if (/roth/i.test(name)) return 'roth';
  if (/\bira\b|401\s*\(?k|403\s*\(?b|rollover/i.test(name)) return 'ira';
  if (/individual|joint|brokerage|taxable|\btod\b/i.test(name)) return 'taxable';
  return undefined;
}
