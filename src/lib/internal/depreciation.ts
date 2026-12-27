export interface LinearDepreciationInput {
  acquisitionValue: number;
  residualValue: number;
  usefulLifeMonths: number;
  acquisitionDate: Date;
  referenceDate?: Date;
}

export interface LinearDepreciationResult {
  acquisitionValue: number;
  residualValue: number;
  usefulLifeMonths: number;
  elapsedMonths: number;
  cappedMonths: number;
  monthlyDepreciation: number;
  accumulatedDepreciation: number;
  currentBookValue: number;
}

function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Calcula meses completos decorridos entre a data de aquisição e a data de referência (mínimo 0).
 */
export function calculateElapsedMonths(
  acquisitionDate: Date,
  referenceDate: Date = new Date()
): number {
  const startYear = acquisitionDate.getUTCFullYear();
  const startMonth = acquisitionDate.getUTCMonth();
  const startDay = acquisitionDate.getUTCDate();

  const endYear = referenceDate.getUTCFullYear();
  const endMonth = referenceDate.getUTCMonth();
  const endDay = referenceDate.getUTCDate();

  let months = (endYear - startYear) * 12 + (endMonth - startMonth);
  if (endDay < startDay) {
    months -= 1;
  }
  return Math.max(0, months);
}

/**
 * Depreciação Linear conforme MCASP / NBC T SP:
 * - monthlyDep = (acquisitionValue - residualValue) / usefulLifeMonths
 * - currentBookValue = max(residualValue, acquisitionValue - min(usefulLifeMonths, elapsedMonths) * monthlyDep)
 * Com clamping rigoroso: elapsedMonths >= 0 e usefulLifeMonths > 0.
 */
export function calculateLinearDepreciation(
  input: LinearDepreciationInput
): LinearDepreciationResult {
  const acquisitionValue = roundCurrency(Math.max(0, input.acquisitionValue));
  const usefulLifeMonths = Math.floor(input.usefulLifeMonths);

  if (!Number.isFinite(usefulLifeMonths) || usefulLifeMonths <= 0) {
    throw new Error("A vida útil (usefulLifeMonths) deve ser maior que zero.");
  }

  const residualValue = roundCurrency(
    Math.min(acquisitionValue, Math.max(0, input.residualValue))
  );
  const elapsedMonths = calculateElapsedMonths(
    input.acquisitionDate,
    input.referenceDate ?? new Date()
  );
  const cappedMonths = Math.min(usefulLifeMonths, Math.max(0, elapsedMonths));
  const depreciableBase = Math.max(0, acquisitionValue - residualValue);
  const monthlyDepreciation = depreciableBase / usefulLifeMonths;
  const rawAccumulated = cappedMonths * monthlyDepreciation;
  const currentBookValue = roundCurrency(
    Math.max(residualValue, acquisitionValue - rawAccumulated)
  );
  const accumulatedDepreciation = roundCurrency(
    Math.max(0, acquisitionValue - currentBookValue)
  );

  return {
    acquisitionValue,
    residualValue,
    usefulLifeMonths,
    elapsedMonths,
    cappedMonths,
    monthlyDepreciation: roundCurrency(monthlyDepreciation),
    accumulatedDepreciation,
    currentBookValue,
  };
}
