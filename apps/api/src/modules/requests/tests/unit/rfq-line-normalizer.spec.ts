import { describe, expect, it } from 'vitest';
import { normalizeRfqLine } from '../../application/services/rfq-line-normalizer';

describe('normalizeRfqLine', () => {
  it('normalizes dimensions, steel grade, standard, quantity and unit', () => {
    const result = normalizeRfqLine({
      rawLine: 'Лист 5х1500х6000 09г2с ГОСТ 19281-2014 — 10,5 тонн',
      productType: 'Лист',
      steelGrade: '09г2с',
      gost: 'гост   19281-2014',
      dimensions: '5 x 1500 × 6000',
      quantity: '10,5',
      unit: 'тонн.',
    });

    expect(result).toMatchObject({
      rawLine: 'Лист 5х1500х6000 09г2с ГОСТ 19281-2014 — 10,5 тонн',
      productType: 'Лист',
      steelGrade: '09Г2С',
      gost: 'ГОСТ 19281-2014',
      dimensions: '5х1500х6000',
      quantity: '10.5',
      unit: 'т',
    });
  });

  it('preserves the distinction between seamless and ERW pipes', () => {
    const seamless = normalizeRfqLine({ productType: 'Труба бесшовная', dimensions: '57х3,5' });
    const erw = normalizeRfqLine({ productType: 'Труба электросварная', dimensions: '57х3,5' });

    expect(seamless.productType).toBe('Труба бесшовная');
    expect(erw.productType).toBe('Труба электросварная');
    expect(seamless.productType).not.toBe(erw.productType);
    expect(seamless.dimensions).toBe('57х3.5');
  });

  it('does not fill missing technical fields or rewrite the original line', () => {
    const result = normalizeRfqLine({
      rawLine: 'Труба 57х3,5 — 2 т',
      productType: 'Труба',
      dimensions: '57х3,5',
      quantity: '2',
      unit: 'т',
    });

    expect(result.steelGrade).toBeNull();
    expect(result.gost).toBeNull();
    expect(result.rawLine).toBe('Труба 57х3,5 — 2 т');
  });
});
