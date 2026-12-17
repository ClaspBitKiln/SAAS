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

type ValueComparison = 'EQUAL' | 'DIFFERENT' | 'UNKNOWN';

function normalizeText(value?: string | null): string | undefined {
  return value
    ?.normalize('NFKC')
    .toLocaleLowerCase('ru-RU')
    .replace(/[х×*]/gu, 'x')
    .replace(/(\d),(\d)/gu, '$1.$2')
    .replace(/\s+/gu, '')
    .trim() || undefined;
}

function compareProductType(requested?: string | null, offered?: string | null): ValueComparison {
  const wanted = normalizeText(requested);
  const actual = normalizeText(offered);
  if (!wanted || !actual) return 'UNKNOWN';
  if (wanted === actual) return 'EQUAL';

  const pipePattern = /труб/iu;
  const isWantedPipe = pipePattern.test(wanted);
  const isActualPipe = pipePattern.test(actual);
  if (!isWantedPipe || !isActualPipe) return 'DIFFERENT';

  const subtype = (value: string): 'SEAMLESS' | 'WELDED' | 'UNSPECIFIED' => {
    if (/бесшов|горячедеформ|холоднодеформ|теплодеформ/iu.test(value)) return 'SEAMLESS';
    if (/электросвар|прямошов|спиралешов|сварн/iu.test(value)) return 'WELDED';
    return 'UNSPECIFIED';
  };
  const wantedSubtype = subtype(wanted);
  const actualSubtype = subtype(actual);
  if (wantedSubtype === 'UNSPECIFIED' || actualSubtype === 'UNSPECIFIED') return 'UNKNOWN';
  return wantedSubtype === actualSubtype ? 'EQUAL' : 'DIFFERENT';
}

function parseNumericSpec(value: string): { values: number[]; unit: 'mm' | 'cm' | 'm' | null } | undefined {
  const normalized = value
    .normalize('NFKC')
    .toLocaleLowerCase('ru-RU')
    .replace(/[х×*]/gu, 'x')
    .replace(/(\d),(\d)/gu, '$1.$2')
    .replace(/[ø⌀]/gu, '')
    .replace(/диаметр/gu, '')
    .trim();
  const match = normalized.match(/^([\d.]+(?:\s*x\s*[\d.]+)*)(?:\s*(мм|mm|см|cm|м|m))?$/u);
  if (!match) return undefined;
  const values = match[1].split(/\s*x\s*/u).map(Number);
  if (values.length === 0 || values.some((number) => !Number.isFinite(number))) return undefined;
  const rawUnit = match[2];
  const unit = rawUnit
    ? /^(мм|mm)$/u.test(rawUnit) ? 'mm'
      : /^(см|cm)$/u.test(rawUnit) ? 'cm'
        : 'm'
    : null;
  return { values, unit };
}

function compareValue(requested?: string | null, offered?: string | null): ValueComparison {
  const wanted = normalizeText(requested);
  const actual = normalizeText(offered);
  if (!wanted || !actual) return 'UNKNOWN';
  if (wanted === actual) return 'EQUAL';

  const wantedSpec = parseNumericSpec(requested!);
  const actualSpec = parseNumericSpec(offered!);
  if (!wantedSpec || !actualSpec || wantedSpec.values.length !== actualSpec.values.length) {
    return 'DIFFERENT';
  }

  if (wantedSpec.unit !== actualSpec.unit && (wantedSpec.unit === null || actualSpec.unit === null)) {
    return 'UNKNOWN';
  }
  const toMillimetres = (value: number, unit: 'mm' | 'cm' | 'm' | null): number => {
    if (unit === 'cm') return value * 10;
    if (unit === 'm') return value * 1000;
    return value;
  };
  const wantedValues = wantedSpec.values.map((value) => toMillimetres(value, wantedSpec.unit));
  const actualValues = actualSpec.values.map((value) => toMillimetres(value, actualSpec.unit));
  return wantedValues.every((value, index) => Math.abs(value - actualValues[index]) < 0.000001)
    ? 'EQUAL'
    : 'DIFFERENT';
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

export function assessTechnicalMatch(
  requested: TechnicalMatchInput,
  offered: TechnicalMatchInput,
  sourceMarksAnalogue = false,
): TechnicalMatchAssessment {
  const reasons: string[] = [];
  const missingFields: string[] = [];
  const requestedFields = FIELD_LABELS.filter(([field]) => Boolean(normalizeText(requested[field])));
  const hasProductFamily = Boolean(normalizeText(requested.productType));
  const hasAdditionalSpec = requestedFields.some(([field]) => field !== 'productType');

  if (!hasProductFamily || !hasAdditionalSpec) {
    return {
      status: 'INCOMPLETE',
      reasons: ['В заявке недостаточно распознанных технических характеристик для подтверждения точного совпадения.'],
      missingFields: [
        ...(!hasProductFamily ? ['тип/семейство изделия'] : []),
        ...(!hasAdditionalSpec ? ['размеры, марка, стандарт или другая техническая характеристика'] : []),
      ],
    };
  }

  for (const [field, label] of requestedFields) {
    const actual = offered[field];
    if (!normalizeText(actual)) {
      missingFields.push(label);
      continue;
    }

    const comparison = field === 'productType'
      ? compareProductType(requested.productType, offered.productType)
      : compareValue(requested[field], actual);

    if (comparison === 'UNKNOWN') {
      missingFields.push(label);
      reasons.push(`Не удалось проверить ${label}: описание или единицы измерения неоднозначны.`);
    } else if (comparison === 'DIFFERENT') {
      reasons.push(`Несовпадение: ${label} (заявка: «${requested[field]}», предложение: «${actual}»)`);
    }
  }

  if (reasons.some((reason) => reason.startsWith('Несовпадение:'))) {
    return { status: 'REJECTED', reasons, missingFields };
  }
  if (missingFields.length > 0) {
    if (sourceMarksAnalogue) {
      reasons.push('Источник пометил предложение как аналог, но технических данных недостаточно для проверки.');
    }
    return { status: 'INCOMPLETE', reasons, missingFields };
  }
  if (sourceMarksAnalogue) {
    return {
      status: 'ANALOGUE',
      reasons: ['Источник пометил предложение как аналог; основание замены требует отдельной проверки.'],
      missingFields: [],
    };
  }
  return { status: 'EXACT', reasons: [], missingFields: [] };
}
