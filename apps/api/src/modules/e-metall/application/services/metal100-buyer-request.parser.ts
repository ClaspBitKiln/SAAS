import {
  Metal100ParsedRequestLine,
  Metal100ProductKind,
  Metal100QuantityUnit,
} from '../dto/metal100-request.types';

const normalize = (value: string): string =>
  value.toLowerCase().replace(/ё/g, 'е').replace(/[×х]/g, 'x').replace(/\s+/g, ' ').trim();

function productKindOf(text: string): Metal100ProductKind {
  if (/бесшовн/.test(text)) return 'PIPE_SEAMLESS';
  if (/электросварн|эл\.?\s*сварн|прямошовн|спиральношовн/.test(text)) return 'PIPE_ERW';
  return 'UNKNOWN';
}

function quantityOf(text: string): { quantity?: number; unit: Metal100QuantityUnit } {
  const matches = [...text.matchAll(/(?:^|\s)(\d+(?:[.,]\d+)?)\s*(тн\.?|тонн\w*|т\b|кг\b|пог\.?\s*м\b|м\b|метр\w*|шт\.?|штук\w*)/gi)];
  // The final explicit quantity token is preferred: length commonly appears
  // earlier in a pipe line (e.g. "12 м, 5 т").
  const match = matches[matches.length - 1];
  if (!match) return { unit: 'UNKNOWN' };
  const raw = match[2].toLowerCase();
  const unit: Metal100QuantityUnit = /^(тн\.?|тонн|т)$/.test(raw) ? 'TONNE'
    : /^кг$/.test(raw) ? 'KG'
    : /^(пог\.?\s*м|м|метр)/.test(raw) ? 'METER'
    : /^(шт|штук)/.test(raw) ? 'PIECE' : 'UNKNOWN';
  return { quantity: Number(match[1].replace(',', '.')), unit };
}

/**
 * Conservative first-pass parser for pipe requests. It extracts only explicit
 * tokens; ambiguous grades, standards, analogues and inferred units are never
 * fabricated. LLM enrichment can be layered on top with field-level provenance.
 */
export function parseMetal100BuyerRequestLine(sourceText: string): Metal100ParsedRequestLine {
  const text = normalize(sourceText);
  const warnings: string[] = [];
  const productKind = productKindOf(text);
  const dimensions = text.match(/(?:ду\s*)?(\d{2,4}(?:[.,]\d+)?)\s*x\s*(\d{1,2}(?:[.,]\d+)?)/i);
  const outerDiameterMm = dimensions ? Number(dimensions[1].replace(',', '.')) : undefined;
  const wallThicknessMm = dimensions ? Number(dimensions[2].replace(',', '.')) : undefined;

  const lengthMatch = text.match(/(?:длина|мерная|немерная)\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*(м|мм)\b/i)
    ?? text.match(/\b(\d+(?:[.,]\d+)?)\s*(м|мм)\s*(?:длина)?\b/i);
  const lengthMm = lengthMatch
    ? Number(lengthMatch[1].replace(',', '.')) * (lengthMatch[2] === 'м' ? 1000 : 1)
    : undefined;

  const gradeMatch = text.match(/\b(ст\s*\d{1,2}(?:сп|пс|кп)?|ст\.?\s*\d{1,2}|\d{2}г\d{1,2}с|09г2с|10хснд|17г1с)\b/i);
  const gostMatch = text.match(/\bгост\s*\d{2,5}(?:-\d{4})?(?:\s*[-–]\s*\d+)?\b/i);
  const quantity = quantityOf(text);

  if (productKind === 'UNKNOWN') warnings.push('Не определён тип трубы: бесшовная или электросварная.');
  if (!dimensions) warnings.push('Не найдена пара размеров диаметра и стенки.');
  if (!gradeMatch) warnings.push('Марка стали явно не указана или не распознана.');
  if (!gostMatch) warnings.push('ГОСТ явно не указан или не распознан.');
  if (quantity.unit === 'UNKNOWN') warnings.push('Количество или единица измерения не распознаны.');

  return {
    sourceText,
    productKind,
    ...(outerDiameterMm !== undefined ? { outerDiameterMm } : {}),
    ...(wallThicknessMm !== undefined ? { wallThicknessMm } : {}),
    ...(lengthMm !== undefined ? { lengthMm } : {}),
    ...(gradeMatch ? { steelGrade: gradeMatch[1].replace(/\s+/g, '').toUpperCase() } : {}),
    ...(gostMatch ? { gost: gostMatch[0].replace(/\s+/g, ' ').toUpperCase() } : {}),
    ...(quantity.quantity !== undefined ? { quantity: quantity.quantity } : {}),
    quantityUnit: quantity.unit,
    confidence: {
      productKind: productKind === 'UNKNOWN' ? 0.35 : 0.98,
      dimensions: dimensions ? 0.95 : 0,
      material: gradeMatch ? 0.85 : 0,
      quantity: quantity.unit === 'UNKNOWN' ? 0 : 0.9,
    },
    warnings,
  };
}
