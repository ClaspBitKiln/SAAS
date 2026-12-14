export type CostConfidence = 'CONFIRMED' | 'ESTIMATED' | 'PARTIAL' | 'UNKNOWN';

export interface LandedCostLine {
  lineId: string;
  quantityKg: number;
}

export interface LandedCostOffer {
  id: string;
  lineId: string;
  supplierName: string;
  warehouseId: string;
  warehouseName: string;
  unitPricePerKg: number;
  stockKg: number;
  technicalMatch: 'EXACT' | 'ANALOGUE' | 'INCOMPATIBLE';
  analogueApproved?: boolean;
  freightPerTrip: number | null;
  freightConfidence: CostConfidence;
  truckCapacityKg: number;
  handlingCost: number | null;
  handlingConfidence: CostConfidence;
}

export interface LandedCostScenario {
  status: 'CONFIRMED' | 'PARTIAL';
  warehouses: Array<{
    warehouseId: string;
    warehouseName: string;
    supplierNames: string[];
    materialCost: number;
    freightCost: number | null;
    freightConfidence: CostConfidence;
    handlingCost: number | null;
    handlingConfidence: CostConfidence;
    trips: number;
    weightKg: number;
  }>;
  materialCost: number;
  confirmedLogisticsCost: number;
  estimatedLogisticsCost: number;
  totalCost: number | null;
  costPerKg: number | null;
  warehouseCount: number;
  missingCostComponents: string[];
  allocations: Array<{ lineId: string; offerId: string; supplierName: string; quantityKg: number; materialCost: number }>;
}

/**
 * Deterministic baseline optimizer. It assigns each RFQ line to one offer
 * (no quantity splitting yet), then compares complete 1-3 warehouse plans.
 * Missing freight/handling is never treated as zero and such plans are
 * returned as PARTIAL, never ranked as a confirmed cheapest plan.
 */
export class LandedCostOptimizer {
  optimize(
    lines: LandedCostLine[],
    offers: LandedCostOffer[],
    options: { maxWarehouses?: number; allowAnalogue?: boolean } = {},
  ): LandedCostScenario[] {
    if (!lines.length) throw new Error('Optimizer: at least one request line is required');
    const maxWarehouses = options.maxWarehouses ?? 3;
    if (!Number.isInteger(maxWarehouses) || maxWarehouses < 1 || maxWarehouses > 3) {
      throw new Error('Optimizer: maxWarehouses must be between 1 and 3');
    }
    for (const line of lines) {
      if (!Number.isFinite(line.quantityKg) || line.quantityKg <= 0) {
        throw new Error(`Optimizer: invalid quantity for line ${line.lineId}`);
      }
    }

    const eligible = lines.map((line) => offers.filter((offer) =>
      offer.lineId === line.lineId &&
      (offer.technicalMatch === 'EXACT' ||
        (options.allowAnalogue === true && offer.technicalMatch === 'ANALOGUE' && offer.analogueApproved === true)) &&
      Number.isFinite(offer.unitPricePerKg) && offer.unitPricePerKg >= 0 &&
      Number.isFinite(offer.stockKg) && offer.stockKg >= line.quantityKg &&
      Number.isFinite(offer.truckCapacityKg) && offer.truckCapacityKg > 0,
    ));
    if (eligible.some((items) => items.length === 0)) return [];

    const plans: LandedCostScenario[] = [];
    const selected: LandedCostOffer[] = [];
    const visit = (index: number): void => {
      if (index < lines.length) {
        for (const offer of eligible[index]) {
          selected.push(offer);
          visit(index + 1);
          selected.pop();
        }
        return;
      }

      const byWarehouse = new Map<string, LandedCostOffer[]>();
      for (const offer of selected) {
        const bucket = byWarehouse.get(offer.warehouseId) ?? [];
        bucket.push(offer);
        byWarehouse.set(offer.warehouseId, bucket);
      }
      if (byWarehouse.size > maxWarehouses) return;

      const warehouses: LandedCostScenario['warehouses'] = [];
      const missing: string[] = [];
      let materialCost = 0;
      let confirmedLogisticsCost = 0;
      let estimatedLogisticsCost = 0;
      let allConfirmed = true;
      let totalWeight = 0;
      const allocations: LandedCostScenario['allocations'] = [];

      for (const [warehouseId, items] of byWarehouse) {
        const weightKg = items.reduce((sum, item) => {
          const line = lines.find((entry) => entry.lineId === item.lineId)!;
          return sum + line.quantityKg;
        }, 0);
        const trips = items.length ? Math.ceil(weightKg / Math.min(...items.map((item) => item.truckCapacityKg))) : 0;
        const warehouseMaterial = items.reduce((sum, item) => {
          const line = lines.find((entry) => entry.lineId === item.lineId)!;
          const cost = line.quantityKg * item.unitPricePerKg;
          allocations.push({ lineId: line.lineId, offerId: item.id, supplierName: item.supplierName, quantityKg: line.quantityKg, materialCost: cost });
          return sum + cost;
        }, 0);
        materialCost += warehouseMaterial;
        totalWeight += weightKg;

        const freightKnown = items.every((item) => item.freightPerTrip !== null && item.freightConfidence === 'CONFIRMED');
        const freightEstimated = !freightKnown && items.every((item) => item.freightPerTrip !== null && item.freightConfidence === 'ESTIMATED');
        const freightPerTrip = items.every((item) => item.freightPerTrip !== null)
          ? Math.max(...items.map((item) => item.freightPerTrip as number))
          : null;
        const freightCost = freightPerTrip === null ? null : freightPerTrip * trips;
        if (freightCost === null) { missing.push(`freight:${warehouseId}`); allConfirmed = false; }
        else if (freightKnown) confirmedLogisticsCost += freightCost;
        else { estimatedLogisticsCost += freightCost; allConfirmed = false; }

        const handlingKnown = items.every((item) => item.handlingCost !== null && item.handlingConfidence === 'CONFIRMED');
        const handlingEstimated = !handlingKnown && items.every((item) => item.handlingCost !== null && item.handlingConfidence === 'ESTIMATED');
        const handlingCost = items.every((item) => item.handlingCost !== null)
          ? items.reduce((sum, item) => sum + (item.handlingCost as number), 0)
          : null;
        if (handlingCost === null) { missing.push(`handling:${warehouseId}`); allConfirmed = false; }
        else if (handlingKnown) confirmedLogisticsCost += handlingCost;
        else { estimatedLogisticsCost += handlingCost; allConfirmed = false; }

        warehouses.push({
          warehouseId,
          warehouseName: items[0].warehouseName,
          supplierNames: [...new Set(items.map((item) => item.supplierName))],
          materialCost: warehouseMaterial,
          freightCost,
          freightConfidence: freightCost === null ? 'UNKNOWN' : freightKnown ? 'CONFIRMED' : freightEstimated ? 'ESTIMATED' : 'PARTIAL',
          handlingCost,
          handlingConfidence: handlingCost === null ? 'UNKNOWN' : handlingKnown ? 'CONFIRMED' : handlingEstimated ? 'ESTIMATED' : 'PARTIAL',
          trips,
          weightKg,
        });
      }

      plans.push({
        status: allConfirmed ? 'CONFIRMED' : 'PARTIAL',
        warehouses,
        materialCost,
        confirmedLogisticsCost,
        estimatedLogisticsCost,
        totalCost: allConfirmed ? materialCost + confirmedLogisticsCost : null,
        costPerKg: allConfirmed && totalWeight > 0 ? (materialCost + confirmedLogisticsCost) / totalWeight : null,
        warehouseCount: warehouses.length,
        missingCostComponents: missing,
        allocations,
      });
    };
    visit(0);

    return plans.sort((a, b) => {
      if (a.status !== b.status) return a.status === 'CONFIRMED' ? -1 : 1;
      if (a.status === 'CONFIRMED' && b.status === 'CONFIRMED') return (a.totalCost ?? Infinity) - (b.totalCost ?? Infinity);
      const aKnown = a.materialCost + a.confirmedLogisticsCost;
      const bKnown = b.materialCost + b.confirmedLogisticsCost;
      return aKnown - bKnown;
    });
  }
}
