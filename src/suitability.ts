import type { Animal } from './verhuisdieren.ts';
import { isWantedBreed } from './match.ts';

type Fit = 'good' | 'partial' | 'poor' | 'unknown';
export interface FitEvidence {
  children?: Fit;
  temperament?: Fit;
  energy?: Fit;
  alone?: Fit;
  health?: Fit;
  training?: Fit;
  housing?: Fit;
}
const weights = { children: 30, temperament: 20, energy: 10, age: 10, breed: 10, alone: 5, health: 5, training: 5, housing: 5 } as const;
type Criterion = keyof typeof weights;
const factors: Record<Fit, number> = { good: 1, partial: 0.5, poor: 0, unknown: 0.5 };

export function ageFit(age: string | null): Fit {
  if (typeof age !== 'string') return 'unknown';
  const years = age.match(/(\d+(?:[.,]\d+)?)\s*(?:jaar|years?|yrs?)\b/i);
  const months = age.match(/(\d+)\s*(?:maand(?:en)?|months?)\b/i);
  if (!years && !months) return 'unknown';
  const n = Number(years?.[1]?.replace(',', '.') ?? 0) + Number(months?.[1] ?? 0) / 12;
  return n >= 2 && n <= 6 ? 'good' : n >= 1 && n <= 9 ? 'partial' : 'poor';
}

export function suitability(animal: Animal, evidence: FitEvidence = {}) {
  const criteria: Record<Criterion, Fit> = {
    children: evidence.children ?? 'unknown',
    temperament: evidence.temperament ?? 'unknown',
    energy: evidence.energy ?? 'unknown',
    age: ageFit(animal.age),
    breed: isWantedBreed(animal.race) ? 'good' : typeof animal.race === 'string' && /labrador/i.test(animal.race) ? 'partial' : animal.race ? 'poor' : 'unknown',
    alone: evidence.alone ?? 'unknown',
    health: evidence.health ?? 'unknown',
    training: evidence.training ?? 'unknown',
    housing: evidence.housing ?? 'unknown',
  };
  const keys = Object.keys(weights) as Criterion[];
  const known = keys.reduce((sum, key) => sum + (criteria[key] === 'unknown' ? 0 : weights[key]), 0);
  const raw = keys.reduce((sum, key) => sum + weights[key] * factors[criteria[key]], 0) / 10;
  // Never label a dog highly suitable when child compatibility is unconfirmed.
  const ceiling = criteria.children === 'poor' ? 4 : criteria.children === 'good' ? 10 : 7;
  return { score: Math.round(Math.min(raw, ceiling) * 10) / 10, confidence: known, criteria, unknown: keys.filter(key => criteria[key] === 'unknown') };
}
