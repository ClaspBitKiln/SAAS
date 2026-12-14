import {
  Metal100ParsedRequestLine,
  Metal100ProductKind,
  Metal100QuantityUnit,
} from '../dto/metal100-request.types';

const normalize = (value: string): string =>
  value.toLowerCase().replace(/ё/g, 'е').replace(/[×х]/g, 'x').replace(/\s+/g, ' ').trim();

function productKindOf(text: string): Metal100ProductKind {
  if (/(?:бесшовн|горячедеформированн|холоднодеформированн)/u.test(text)) return 'PIPE_SEAMLESS';
  if (/(?:электросварн|эл\.?\s*сварн|прямошовн|спиральношовн|(?<![\p{L}])эсв(?![\p{L}]))/u.test(text)) return 'PIPE_ERW';
  return 'UNKNOWN';
}

function quantityOf(text: string): { quantity?: number; unit: Metal100QuantityUnit } {
  const pattern = /(?<![\p{L}\d])(\d+(?:[.,]\d+)?)\s*(тн\.?|тонн(?:а|ы|у|е)?|т|кг|килограмм(?:а|ов)?|пог\.?\s*м\.?|п\.?\s*м\.?|мп|метр(?:а|ов)?|м|шт\.?|штук(?:а|и)?)(?![\p{L}])/giu;
  const matches = [...text.matchAll(pattern)];
  if (matches.length === 0) return { unit: 'UNKNOWN' };

  const classify = (raw: string): { unit: Metal100QuantityUnit; priority: number } => {
    const unit = raw.toLowerCase().replace(/\./g, '').replace(/\s+/g, '');
    if (/^(тн|тонн(?:а|ы|у|е)?|т)$/.test(unit)) return { unit: 'TONNE', priority: 4 };
    if (/^(кг|килограмм(?:а|ов)?)$/.test(unit)) return { unit: 'KG', priority: 4 };
    if (/^(шт|штук(?:а|и)?)$/.test(unit)) return { unit: 'PIECE', priority: 3 };
    if (/^(погм|пм|мп|метр(?:а|ов)?|м)$/.test(unit)) return { unit: 'METER', priority: 2 };
    return { unit: 'UNKNOWN', priority: 0 };
  };

  // A single bare "12 м" is normally a pipe length, not an order quantity.
  // Accept metres as quantity only when the unit is explicit (пог.м/п.м/мп),
  // quantity is labelled, or a second metre token distinguishes quantity from cut length.
  const metreCount = matches.filter((match) => classify(match[2]).unit === 'METER').length;
  const ranked = matches
    .map((match, index) => {
      const classified = classify(match[2]);
      const prefix = text.slice(Math.max(0, (match.index ?? 0) - 32), match.index ?? 0);
      const rawUnit = match[2].toLowerCase().replace(/\s+/g, '');
      const explicitRunningMetres = /^(?:пог\.?м\.?|п\.?м\.?|мп)$/u.test(rawUnit);
      const labelledQuantity = /(?:количеств[\p{L}]*|объем|объём|потребност[\p{L}]*|требуется|всего|заказано)\\s*[:=]?\\s*$/u.test(prefix);
      const acceptableMetres = classified.unit !== 'METER' || explicitRunningMetres || labelledQuantity || metreCount > 1;
      return { quantity: Number(match[1].replace(',', '.')), ...classified, index, acceptable: acceptableMetres };
    })
    .filter((item) => item.unit !== 'UNKNOWN' && item.acceptable)
    .sort((a, b) => b.priority - a.priority || b.index - a.index);
  const selected = ranked[0];
  return selected
    ? { quantity: selected.quantity, unit: selected.unit }
    : { unit: 'UNKNOWN' };
}

function extractLengthMm(text: string): number | undefined {
  const explicit = text.match(/(?:длина|дл\.?|мерная|немерная)\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*(мм|м)(?![\p{L}])/u);
  // Without a length label, only bare metres are accepted; "8 мм" is usually wall thickness.
  const standalone = explicit ?? text.match(/(?<![\p{L}\d])(\d+(?:[.,]\d+)?)\s*(м)(?![\p{L}])/u);
  if (!standalone) return undefined;
  const value = Number(standalone[1].replace(',', '.'));
  return value * (standalone[2] === 'м' ? 1000 : 1);
}

/**
 * Conservative first-pass parser for Russian pipe requests. It extracts only
 * explicit tokens; ambiguous grades, standards, analogues and inferred units
 * are never fabricated. Confidence values are heuristic routing signals, not
 * calibrated probabilities; production evaluation must calibrate them.
 */
export function parseMetal100BuyerRequestLine(sourceText: string): Metal100ParsedRequestLine {
  const text = normalize(sourceText);
  const warnings: string[] = [];
  const productKind = productKindOf(text);
  const dimensions = text.match(/(?:ду\s*)?(\d{2,4}(?:[.,]\d+)?)\s*x\s*(\d{1,2}(?:[.,]\d+)?)/u);
  const outerDiameterMm = dimensions ? Number(dimensions[1].replace(',', '.')) : undefined;
  const wallThicknessMm = dimensions ? Number(dimensions[2].replace(',', '.')) : undefined;
  const lengthMm = extractLengthMm(text);

  const gradeMatch = text.match(/(?<![\p{L}\d])(?:ст\.?\s*\d{1,2}(?:(?:сп|пс|кп)\d?)?|\d{1,2}г\d{1,2}с|09г2с|10хснд|17г1с)(?![\p{L}\d])/u);
  const gostMatch = text.match(/(?<![\p{L}\d])гост\s*\d{2,5}(?:-\d{2,4})?(?:\s*[-–]\s*\d+)?(?![\p{L}\d])/u);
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
    ...(gradeMatch ? { steelGrade: gradeMatch[0].replace(/\s+/g, '').toUpperCase() } : {}),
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
