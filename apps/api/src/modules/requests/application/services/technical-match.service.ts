export type TechnicalMatchStatus = 'EXACT' | 'ANALOGUE' | 'INCOMPLETE' | 'REJECTED';

export interface TechnicalMatchInput {
  productType?: string | null;
  dimensions?: string | null;
  steelGrade?: string | null;
  gost?: string | null;
  thickness?: string | null;
  length?: string | null;
  coating?: string | null;
}

export interface TechnicalMatchAssessment {
  status: TechnicalMatchStatus;
  reasons: string[];
  missingFields: string[];
}

function normalize(value?: string | null): string | undefined {
  return value
    ?.normalize('NFKC')
    .toLocaleLowerCase('ru-RU')
    .replace(/[х×*]/gu, 'x')
    .replace(/(\d),(\d)/gu, '$1.$2')
    .replace(/\s+/gu, '')
    .trim() || undefined;
}

const FIELD_LABELS: Array<[keyof TechnicalMatchInput, string]> = [
  ['productType', 'тип/способ изготовления'],
  ['dimensions', 'размеры'],
  ['steelGrade', 'марка стали'],
  ['gost', 'ГОСТ/ТУ'],
  ['thickness', 'толщина стенки'],
  ['length', 'длина'],
  ['coating', 'покрытие'],
];

/**
 * Deterministic guardrail: semantic similarity and supplier analogue flags never
 * override a known mismatch in an explicitly requested technical characteristic.
 */
export function assessTechnicalMatch(
  requested: TechnicalMatchInput,
  offered: TechnicalMatchInput,
  sourceMarksAnalogue = false,
): TechnicalMatchAssessment {
  const reasons: string[] = [];
  const missingFields: string[] = [];

  for (const [field, label] of FIELD_LABELS) {
    const wanted = normalize(requested[field]);
    if (!wanted) continue;

    const actual = normalize(offered[field]);
    if (!actual) {
      missingFields.push(label);
      continue;
    }
    if (wanted !== actual) {
      reasons.push(`Несовпадение: ${label} (заявка: «${requested[field]}», предложение: «${offered[field]}»)`);
    }
  }

  if (reasons.length > 0) {
    return { status: 'REJECTED', reasons, missingFields };
  }

  if (missingFields.length > 0) {
    if (sourceMarksAnalogue) {
      reasons.push('Источник пометил предложение как аналог, но не предоставил достаточно характеристик для проверки.');
    }
    return { status: 'INCOMPLETE', reasons, missingFields };
  }

  if (sourceMarksAnalogue) {
    return {
      status: 'ANALOGUE',
      reasons: ['Источник пометил предложение как аналог; техническое основание замены не раскрыто. Требуется отдельная проверка.'],
      missingFields: [],
    };
  }

  return { status: 'EXACT', reasons: [], missingFields: [] };
}
