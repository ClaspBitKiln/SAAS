import { Inject, Injectable, Optional } from '@nestjs/common';
import { ParsedRequestLineDto, RequestLineDto } from '../dto/request.dto';

export const RFQ_AI_PROVIDER = Symbol('RFQ_AI_PROVIDER');

export interface RfqAiProvider {
  extract(rawText: string): Promise<unknown | null>;
}

interface AiExtractedLine {
  rawLine: string;
  productType: string | null;
  steelGrade: string | null;
  gost: string | null;
  dimensions: string | null;
  length: string | null;
  thickness: string | null;
  coating: string | null;
  quantity: string | null;
  unit: string | null;
}

const RESPONSE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    lines: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          rawLine: { type: 'string' },
          productType: { type: ['string', 'null'] },
          steelGrade: { type: ['string', 'null'] },
          gost: { type: ['string', 'null'] },
          dimensions: { type: ['string', 'null'] },
          length: { type: ['string', 'null'] },
          thickness: { type: ['string', 'null'] },
          coating: { type: ['string', 'null'] },
          quantity: { type: ['string', 'null'] },
          unit: { type: ['string', 'null'] },
        },
        required: [
          'rawLine',
          'productType',
          'steelGrade',
          'gost',
          'dimensions',
          'length',
          'thickness',
          'coating',
          'quantity',
          'unit',
        ],
      },
    },
  },
  required: ['lines'],
} as const;

@Injectable()
export class OpenAiRfqProvider implements RfqAiProvider {
  async extract(rawText: string): Promise<unknown | null> {
    const apiKey = process.env.OPENAI_API_KEY?.trim();
    if (!apiKey) return null;

    const model = process.env.OPENAI_MODEL?.trim() || 'gpt-4.1-mini';
    const response = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        store: false,
        instructions: [
          'Ты — технический парсер заявок на металлопрокат для B2B-закупок.',
          'Разбей исходный текст на отдельные товарные позиции. Не включай приветствия, условия доставки и подписи.',
          'Извлекай только явно указанные сведения. Не угадывай марку стали, ГОСТ, размеры, количество или единицу измерения.',
          'Сохраняй различие между бесшовной и электросварной трубой. Не считай их взаимозаменяемыми.',
          'Нормализуй обозначения единиц и типовые названия, но сохраняй исходную строку в rawLine.',
          'Если поле не указано или неоднозначно — верни null. Не добавляй пояснения.',
          'rawLine должен быть дословной непрерывной строкой из исходного текста.',
        ].join(' '),
        input: rawText,
        text: {
          format: {
            type: 'json_schema',
            name: 'metal_rfq_extraction',
            strict: true,
            schema: RESPONSE_SCHEMA,
          },
        },
      }),
      signal: AbortSignal.timeout(25000),
    });

    if (!response.ok) {
      throw new Error(`AI provider returned HTTP ${response.status}`);
    }

    const payload = (await response.json()) as {
      output_text?: string;
      output?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }>;
      status?: string;
      error?: { message?: string };
    };
    const outputText = payload.output_text ?? payload.output
      ?.flatMap((item) => item.content ?? [])
      .find((item) => item.type === 'output_text' && typeof item.text === 'string')?.text;
    if (payload.status === 'incomplete' || !outputText) {
      throw new Error(payload.error?.message || 'AI response is incomplete');
    }
    return JSON.parse(outputText) as unknown;
  }
}

@Injectable()
export class AiRfqParserService {
  constructor(
    @Inject(RFQ_AI_PROVIDER)
    @Optional()
    private readonly provider?: RfqAiProvider,
  ) {}

  async parse(rawText: string): Promise<ParsedRequestLineDto[] | null> {
    if (!this.provider || !rawText.trim()) return null;

    const result = await this.provider.extract(rawText);
    if (!result || typeof result !== 'object' || !('lines' in result)) return null;

    const lines = (result as { lines?: unknown }).lines;
    if (!Array.isArray(lines) || lines.length === 0) return null;

    const parsed: ParsedRequestLineDto[] = [];
    for (const candidate of lines) {
      if (!candidate || typeof candidate !== 'object') continue;
      const line = candidate as Partial<AiExtractedLine>;
      if (typeof line.rawLine !== 'string' || !line.rawLine.trim()) continue;
      // The model must point to an actual source fragment; fabricated rows are discarded.
      if (!rawText.includes(line.rawLine)) continue;

      const dto: RequestLineDto = {
        rawLine: line.rawLine,
        productType: this.stringOrUndefined(line.productType),
        steelGrade: this.stringOrUndefined(line.steelGrade),
        gost: this.stringOrUndefined(line.gost),
        dimensions: this.stringOrUndefined(line.dimensions),
        length: this.stringOrUndefined(line.length),
        thickness: this.stringOrUndefined(line.thickness),
        coating: this.stringOrUndefined(line.coating),
        quantity: this.stringOrUndefined(line.quantity),
        unit: this.stringOrUndefined(line.unit),
      };
      parsed.push(this.assess(dto));
    }

    return parsed.length > 0 ? parsed : null;
  }

  private stringOrUndefined(value: unknown): string | undefined {
    return typeof value === 'string' && value.trim() ? value.trim() : undefined;
  }

  private assess(line: RequestLineDto): ParsedRequestLineDto {
    // This is a deterministic completeness score, not a calibrated probability of correctness.
    const checks: Array<[keyof RequestLineDto, string]> = [
      ['productType', 'productType'],
      ['steelGrade', 'steelGrade'],
      ['dimensions', 'dimensions'],
      ['quantity', 'quantity'],
      ['unit', 'unit'],
    ];
    const reviewWarnings = checks
      .filter(([field]) => !line[field])
      .map(([, warning]) => warning);
    const recognitionConfidence = checks.reduce(
      (score, [field]) => score + (line[field] ? 20 : 0),
      0,
    );
    return { ...line, recognitionConfidence, reviewWarnings };
  }
}
