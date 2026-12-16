export interface RfqLineInput {
  gost?: string | null;
  steelGrade?: string | null;
  productType?: string | null;
  dimensions?: string | null;
  length?: string | null;
  thickness?: string | null;
  coating?: string | null;
  quantity?: string | null;
  unit?: string | null;
  rawLine?: string | null;
}

function clean(value?: string | null): string | undefined {
  const normalized = value?.normalize('NFKC').replace(/\s+/gu, ' ').trim();
  return normalized || undefined;
}

function normalizeGrade(value?: string | null): string | undefined {
  const grade = clean(value);
  if (!grade) return undefined;
  const steel = grade.match(/^ст\s*(\d{1,2})(кп|пс|сп)?$/iu);
  if (steel) return `Ст${steel[1]}${steel[2]?.toLowerCase() ?? ''}`;
  return grade.toLocaleUpperCase('ru-RU');
}

function normalizeStandard(value?: string | null): string | undefined {
  const standard = clean(value);
  if (!standard) return undefined;
  return standard.replace(/^(гост|ту|ост)\s*/iu, (_, prefix: string) => `${prefix.toLocaleUpperCase('ru-RU')} `);
}

function normalizeDimensions(value?: string | null): string | undefined {
  const dimensions = clean(value);
  if (!dimensions) return undefined;
  return dimensions
    .replace(/\s*[xх×*]\s*/giu, 'х')
    .replace(/(\d),(\d)/gu, '$1.$2')
    .replace(/\s+/gu, '');
}

function normalizeQuantity(value?: string | null): string | undefined {
  const quantity = clean(value);
  if (!quantity) return undefined;
  return quantity.replace(/\s+/gu, '').replace(/(\d),(\d)/gu, '$1.$2');
}

function normalizeUnit(value?: string | null): string | undefined {
  const unit = clean(value)?.toLocaleLowerCase('ru-RU').replace(/\./gu, '');
  if (!unit) return undefined;
  if (/^(т|тн|тонн(?:а|ы|у)?)$/u.test(unit)) return 'т';
  if (/^(кг|килограмм(?:а|ов)?)$/u.test(unit)) return 'кг';
  if (/^(шт|штук(?:а|и)?)$/u.test(unit)) return 'шт';
  if (/^(м2|м²|кв\s*м)$/u.test(unit)) return 'м²';
  if (/^(м|мп|п\s*м|пог\s*м|метр(?:а|ов)?)$/u.test(unit)) return 'м';
  return unit;
}

/**
 * Conservative normalization for search keys. Original rawLine is never changed;
 * missing values remain missing and product qualifiers (e.g. seamless/ERW) are preserved.
 */
export function normalizeRfqLine<T extends RfqLineInput>(line: T): T {
  return {
    ...line,
    gost: normalizeStandard(line.gost) ?? null,
    steelGrade: normalizeGrade(line.steelGrade) ?? null,
    productType: clean(line.productType) ?? null,
    dimensions: normalizeDimensions(line.dimensions) ?? null,
    length: normalizeQuantity(line.length) ?? null,
    thickness: normalizeQuantity(line.thickness) ?? null,
    coating: clean(line.coating) ?? null,
    quantity: normalizeQuantity(line.quantity) ?? null,
    unit: normalizeUnit(line.unit) ?? null,
    rawLine: line.rawLine ?? null,
  };
}
