export const CREATOR_MEMBERSHIP_TIER_LIMIT = 3;
export const CREATOR_MEMBERSHIP_BENEFIT_LIMIT = 5;

export interface CreatorMembershipTierInput {
  name: string;
  description: string;
  benefits: string[];
}

function cleanText(value: unknown, label: string, min: number, max: number): string {
  if (typeof value !== 'string') throw new Error(`${label} must be text.`);
  const normalized = value.normalize('NFKC').replace(/[\\u0000-\\u001F\\u007F]/g, '').replace(/\\s+/g, ' ').trim();
  if (normalized.length < min || normalized.length > max) throw new Error(`${label} must be between ${min} and ${max} characters.`);
  return normalized;
}

export function validateCreatorMembershipTierInput(value: unknown): CreatorMembershipTierInput {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Membership tier details are required.');
  const input = value as Record<string, unknown>;
  const name = cleanText(input.name, 'Tier name', 3, 40);
  const description = cleanText(input.description, 'Description', 10, 300);
  if (!Array.isArray(input.benefits) || input.benefits.length < 1 || input.benefits.length > CREATOR_MEMBERSHIP_BENEFIT_LIMIT) {
    throw new Error('Add between 1 and 5 membership benefits.');
  }
  const benefits = input.benefits.map(benefit => cleanText(benefit, 'Each benefit', 3, 80));
  const uniqueBenefits = new Set(benefits.map(benefit => benefit.normalize('NFKC').toLocaleLowerCase('en')));
  if (uniqueBenefits.size !== benefits.length) throw new Error('Membership benefits must be unique.');
  return { name, description, benefits };
}

export function validateCreatorMembershipTierId(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(value)) throw new Error('A valid membership tier reference is required.');
  return value;
}
