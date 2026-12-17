/**
 * Metal100 is a buyer-request corpus. It must never be treated as supplier
 * inventory, supplier pricing, or an offer source.
 */
export type Metal100ProductKind = 'PIPE_SEAMLESS' | 'PIPE_ERW' | 'UNKNOWN';
export type Metal100QuantityUnit = 'TONNE' | 'KG' | 'METER' | 'PIECE' | 'UNKNOWN';

export interface Metal100ParsedRequestLine {
  sourceText: string;
  productKind: Metal100ProductKind;
  outerDiameterMm?: number;
  wallThicknessMm?: number;
  lengthMm?: number;
  steelGrade?: string;
  gost?: string;
  quantity?: number;
  quantityUnit: Metal100QuantityUnit;
  confidence: {
    productKind: number;
    dimensions: number;
    material: number;
    quantity: number;
  };
  warnings: string[];
}

export interface Metal100BuyerRequestRecord {
  source: 'METAL100';
  sourceUrl?: string;
  externalId?: string;
  observedAt: string;
  originalText: string;
  parsedLines: Metal100ParsedRequestLine[];
  parserVersion: string;
  reviewRequired: boolean;
}
