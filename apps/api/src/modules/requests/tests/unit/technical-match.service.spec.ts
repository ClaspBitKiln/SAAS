import { describe, expect, it } from 'vitest';
import { assessTechnicalMatch } from '../../application/services/technical-match.service';

describe('assessTechnicalMatch', () => {
  const request = {
    productType: 'Труба бесшовная',
    dimensions: '57х3,5',
    steelGrade: 'Ст20',
    gost: 'ГОСТ 8732-78',
  };

  it('marks a fully matching offer as exact', () => {
    expect(assessTechnicalMatch(request, {
      productType: 'труба БЕСШОВНАЯ',
      dimensions: '57 x 3.5',
      steelGrade: 'ст20',
      gost: 'гост 8732-78',
    }).status).toBe('EXACT');
  });

  it('matches equivalent seamless pipe descriptions', () => {
    expect(assessTechnicalMatch(
      { ...request, productType: 'Труба бесшовная' },
      { ...request, productType: 'Бесшовная стальная труба' },
    ).status).toBe('EXACT');
  });

  it('does not treat a generic pipe description as proof of seamless manufacture', () => {
    const result = assessTechnicalMatch(
      { ...request, productType: 'Труба бесшовная' },
      { ...request, productType: 'Труба стальная' },
    );
    expect(result.status).toBe('INCOMPLETE');
    expect(result.missingFields).toContain('тип/способ изготовления');
  });

  it('compares explicit metric units after conversion', () => {
    expect(assessTechnicalMatch(
      { productType: 'Труба бесшовная', dimensions: '5.7 x 0.35 cm', steelGrade: 'Ст20' },
      { productType: 'Труба бесшовная', dimensions: '57 x 3.5 мм', steelGrade: 'Ст20' },
    ).status).toBe('EXACT');
  });

  it('does not infer units when only one side specifies them', () => {
    const result = assessTechnicalMatch(
      { productType: 'Труба бесшовная', dimensions: '57 x 3.5', steelGrade: 'Ст20' },
      { productType: 'Труба бесшовная', dimensions: '57 x 3.5 мм', steelGrade: 'Ст20' },
    );
    expect(result.status).toBe('INCOMPLETE');
    expect(result.missingFields).toContain('размеры');
  });

  it('does not call an under-specified request an exact match', () => {
    const result = assessTechnicalMatch(
      { productType: 'Труба бесшовная' },
      { productType: 'Труба бесшовная' },
    );
    expect(result.status).toBe('INCOMPLETE');
  });

  it('rejects a different manufacturing method even when dimensions match', () => {
    const result = assessTechnicalMatch(request, {
      productType: 'Труба электросварная',
      dimensions: '57х3,5',
      steelGrade: 'Ст20',
      gost: 'ГОСТ 8732-78',
    });
    expect(result.status).toBe('REJECTED');
    expect(result.reasons[0]).toContain('тип/способ изготовления');
  });

  it('rejects a different steel grade and does not let analogue metadata override it', () => {
    const result = assessTechnicalMatch(request, {
      productType: 'Труба бесшовная',
      dimensions: '57х3,5',
      steelGrade: '09Г2С',
      gost: 'ГОСТ 8732-78',
    }, true);
    expect(result.status).toBe('REJECTED');
    expect(result.reasons[0]).toContain('марка стали');
  });

  it('marks missing supplier attributes as incomplete, never exact', () => {
    const result = assessTechnicalMatch(request, {
      productType: 'Труба бесшовная',
      dimensions: '57х3,5',
    });
    expect(result.status).toBe('INCOMPLETE');
    expect(result.missingFields).toContain('марка стали');
    expect(result.missingFields).toContain('ГОСТ/ТУ');
  });

  it('does not require fields that the customer did not specify', () => {
    expect(assessTechnicalMatch(
      { productType: 'Лист', dimensions: '10х1500х6000' },
      { productType: 'лист', dimensions: '10 x 1500 x 6000' },
    ).status).toBe('EXACT');
  });

  it('keeps source-declared analogues distinct from exact matches', () => {
    expect(assessTechnicalMatch(request, {
      productType: 'Труба бесшовная',
      dimensions: '57х3,5',
      steelGrade: 'Ст20',
      gost: 'ГОСТ 8732-78',
    }, true).status).toBe('ANALOGUE');
  });
});
