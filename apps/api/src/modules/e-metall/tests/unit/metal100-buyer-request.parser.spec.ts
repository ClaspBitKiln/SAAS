import { parseMetal100BuyerRequestLine } from '../../application/services/metal100-buyer-request.parser';

describe('parseMetal100BuyerRequestLine', () => {
  it('extracts explicit fields from an electric-welded pipe request', () => {
    const parsed = parseMetal100BuyerRequestLine(
      'Труба электросварная 159х8 ст20, длина 12м, 5 т, ГОСТ 10704-91',
    );

    expect(parsed.productKind).toBe('PIPE_ERW');
    expect(parsed.outerDiameterMm).toBe(159);
    expect(parsed.wallThicknessMm).toBe(8);
    expect(parsed.lengthMm).toBe(12000);
    expect(parsed.steelGrade).toBe('СТ20');
    expect(parsed.gost).toContain('10704-91');
    expect(parsed.quantity).toBe(5);
    expect(parsed.quantityUnit).toBe('TONNE');
    expect(parsed.warnings).toHaveLength(0);
  });

  it('does not guess pipe type, steel grade or quantity when absent', () => {
    const parsed = parseMetal100BuyerRequestLine('Труба 219x10');

    expect(parsed.productKind).toBe('UNKNOWN');
    expect(parsed.steelGrade).toBeUndefined();
    expect(parsed.quantity).toBeUndefined();
    expect(parsed.quantityUnit).toBe('UNKNOWN');
    expect(parsed.warnings.length).toBeGreaterThan(0);
  });

  it('recognizes seamless pipe requests and Cyrillic steel grades', () => {
    const parsed = parseMetal100BuyerRequestLine('Труба бесшовная 108x6 09Г2С');

    expect(parsed.productKind).toBe('PIPE_SEAMLESS');
    expect(parsed.outerDiameterMm).toBe(108);
    expect(parsed.wallThicknessMm).toBe(6);
    expect(parsed.steelGrade).toBe('09Г2С');
  });

  it('prefers the requested tonnage over the pipe cut length', () => {
    const parsed = parseMetal100BuyerRequestLine('Труба электросварная 159х8, 12м, 5тн');

    expect(parsed.quantity).toBe(5);
    expect(parsed.quantityUnit).toBe('TONNE');
    expect(parsed.lengthMm).toBe(12000);
  });

  it('recognizes piece quantity even when a length is also present', () => {
    const parsed = parseMetal100BuyerRequestLine('Труба бесшовная 108х6 длина 6м, 24 шт');

    expect(parsed.quantity).toBe(24);
    expect(parsed.quantityUnit).toBe('PIECE');
    expect(parsed.lengthMm).toBe(6000);
  });
});
