import { describe, expect, it } from 'vitest';
import { AiRfqParserService, RfqAiProvider } from '../../application/services/ai-rfq-parser.service';

describe('AiRfqParserService', () => {
  it('maps structured fields and retains only source-backed raw lines', async () => {
    const provider: RfqAiProvider = {
      extract: async () => ({
        lines: [
          {
            rawLine: 'Труба бесшовная 57х3,5 Ст20 ГОСТ 8732-78 — 2 т',
            productType: 'Труба бесшовная',
            steelGrade: 'Ст20',
            gost: 'ГОСТ 8732-78',
            dimensions: '57х3,5',
            length: null,
            thickness: '3,5',
            coating: null,
            quantity: '2',
            unit: 'т',
          },
          {
            rawLine: 'Несуществующая позиция 999',
            productType: 'Лист',
            steelGrade: null,
            gost: null,
            dimensions: null,
            length: null,
            thickness: null,
            coating: null,
            quantity: '100',
            unit: 'т',
          },
        ],
      }),
    };
    const parser = new AiRfqParserService(provider);
    const result = await parser.parse(
      'Добрый день!\nТруба бесшовная 57х3,5 Ст20 ГОСТ 8732-78 — 2 т',
    );

    expect(result).toHaveLength(1);
    expect(result?.[0]).toMatchObject({
      rawLine: 'Труба бесшовная 57х3,5 Ст20 ГОСТ 8732-78 — 2 т',
      productType: 'Труба бесшовная',
      steelGrade: 'Ст20',
      gost: 'ГОСТ 8732-78',
      dimensions: '57х3,5',
      quantity: '2',
      unit: 'т',
      recognitionConfidence: 100,
      reviewWarnings: [],
    });
  });

  it('keeps absent technical fields unknown and flags them for review', async () => {
    const provider: RfqAiProvider = {
      extract: async () => ({
        lines: [
          {
            rawLine: 'Труба 57х3,5 — 2 т',
            productType: 'Труба',
            steelGrade: null,
            gost: null,
            dimensions: '57х3,5',
            length: null,
            thickness: '3,5',
            coating: null,
            quantity: '2',
            unit: 'т',
          },
        ],
      }),
    };
    const parser = new AiRfqParserService(provider);
    const result = await parser.parse('Труба 57х3,5 — 2 т');

    expect(result?.[0].steelGrade).toBeUndefined();
    expect(result?.[0].gost).toBeUndefined();
    expect(result?.[0].recognitionConfidence).toBe(80);
    expect(result?.[0].reviewWarnings).toEqual(['steelGrade']);
  });

  it('returns null when the provider finds no product lines', async () => {
    const parser = new AiRfqParserService({ extract: async () => ({ lines: [] }) });
    await expect(parser.parse('Добрый день, пришлите прайс')).resolves.toBeNull();
  });
});
