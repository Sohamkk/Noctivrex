import { describe, expect, it } from 'vitest';
import { cmToIn, kgToLb, lbToKg } from './units';

describe('units', () => {
  it('round-trips kg and lb', () => expect(lbToKg(kgToLb(70))).toBeCloseTo(70, 6));
  it('converts cm to inches', () => expect(cmToIn(254)).toBeCloseTo(100, 6));
});
