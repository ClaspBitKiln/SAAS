export type CostConfidence = 'CONFIRMED' | 'ESTIMATED' | 'PARTIAL' | 'UNKNOWN';

export interface LandedCostLine {
  lineId: string;
  quantityKg: number;
}

export interface LandedCostOffer {
  id: string;
  lineId: string;
  supplierName: string;
  currency: string;
  warehouseId: string;
  warehouseName: string;
  unitPricePerKg: number;
  stockKg: number;
  stockConfidence: CostConfidence;
  technicalMatch: 'EXACT' | 'ANALOGUE' | 'INCOMPATIBLE';
  analogueApproved?: boolean;
  freightPerTrip: number | null;
  freightConfidence: CostConfidence;
  truckCapacityKg: number;
  handlingCost: number | null;
  handlingConfidence: CostConfidence;
}

interface OfferAllocation {
  offer: LandedCostOffer;
  quantityKg: number;
}

export interface LandedCostScenario {
  currency: string;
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
 * Deterministic baseline optimizer. A request line may be split across offers
 * and warehouses, but an offer's stock is never exceeded. It compares
 * complete 1-3 warehouse plans. Missing freight/handling is never treated as
 * zero and such plans are returned as PARTIAL, never ranked as confirmed.
 */
export class LandedCostOptimizer {
  optimize(
    lines: LandedCostLine[],
    offers: LandedCostOffer[],
    options: { maxWarehouses?: number; allowAnalogue?: boolean } = {},
  ): LandedCostScenario[] {
    const maxWarehouses = options.maxWarehouses ?? 3;
    if (!Number.isInteger(maxWarehouses) || maxWarehouses < 1 || maxWarehouses > 3) {
      throw new Error('Optimizer: maxWarehouses must be between 1 and 3');
    }
    if (!lines.length) throw new Error('Optimizer: at least one request line is required');
    const lineIds = new Set<string>();
    for (const line of lines) {
      if (!Number.isFinite(line.quantityKg) || line.quantityKg <= 0) {
        throw new Error(`Optimizer: invalid quantity for line ${line.lineId}`);
      }
      if (lineIds.has(line.lineId)) throw new Error(`Optimizer: duplicate line ${line.lineId}`);
      lineIds.add(line.lineId);
    }

    const eligibleByLine = lines.map((line) => offers.filter((offer) =>
      offer.lineId === line.lineId &&
      (offer.technicalMatch === 'EXACT' ||
        (options.allowAnalogue === true && offer.technicalMatch === 'ANALOGUE' && offer.analogueApproved === true)) &&
      /^[A-Z]{3}$/.test(offer.currency) &&
      Number.isFinite(offer.unitPricePerKg) && offer.unitPricePerKg >= 0 &&
      Number.isFinite(offer.stockKg) && offer.stockKg > 0 && offer.stockConfidence === 'CONFIRMED' &&
      Number.isFinite(offer.truckCapacityKg) && offer.truckCapacityKg > 0 &&
      Boolean(offer.id) && Boolean(offer.warehouseId),
    ));
    const linePlans = lines.map((line, index) => this.buildLinePlans(line, eligibleByLine[index]));
    if (linePlans.some((plans) => plans.length === 0)) return [];

    const plans: LandedCostScenario[] = [];
    const selected: OfferAllocation[] = [];
    const maxScenarios = 5000;
    const visit = (lineIndex: number): void => {
      if (plans.length >= maxScenarios) return;
      if (lineIndex < lines.length) {
        for (const linePlan of linePlans[lineIndex]) {
          selected.push(...linePlan);
          visit(lineIndex + 1);
          selected.splice(selected.length - linePlan.length, linePlan.length);
          if (plans.length >= maxScenarios) break;
        }
        return;
      }

      const currencies = new Set(selected.map((item) => item.offer.currency));
      if (currencies.size !== 1) return;
      const currency = selected[0].offer.currency;
      const byWarehouse = new Map<string, OfferAllocation[]>();
      for (const allocation of selected) {
        const bucket = byWarehouse.get(allocation.offer.warehouseId) ?? [];
        bucket.push(allocation);
        byWarehouse.set(allocation.offer.warehouseId, bucket);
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
        const weightKg = items.reduce((sum, item) => sum + item.quantityKg, 0);
        const trips = Math.ceil(weightKg / Math.min(...items.map((item) => item.offer.truckCapacityKg)));
        const warehouseMaterial = items.reduce((sum, item) => {
          const cost = item.quantityKg * item.offer.unitPricePerKg;
          allocations.push({
            lineId: item.offer.lineId,
            offerId: item.offer.id,
            supplierName: item.offer.supplierName,
            quantityKg: item.quantityKg,
            materialCost: cost,
          });
          return sum + cost;
        }, 0);
        materialCost += warehouseMaterial;
        totalWeight += weightKg;

        const freightKnown = items.every((item) =>
          item.offer.freightPerTrip !== null && item.offer.freightConfidence === 'CONFIRMED');
        const freightEstimated = !freightKnown && items.every((item) =>
          item.offer.freightPerTrip !== null && item.offer.freightConfidence === 'ESTIMATED');
        const freightPerTrip = items.every((item) => item.offer.freightPerTrip !== null)
          ? Math.max(...items.map((item) => item.offer.freightPerTrip as number))
          : null;
        const freightCost = freightPerTrip === null ? null : freightPerTrip * trips;
        if (freightCost === null) {
          missing.push(`freight:${warehouseId}`);
          allConfirmed = false;
        } else if (freightKnown) confirmedLogisticsCost += freightCost;
        else {
          estimatedLogisticsCost += freightCost;
          allConfirmed = false;
        }

        const handlingKnown = items.every((item) =>
          item.offer.handlingCost !== null && item.offer.handlingConfidence === 'CONFIRMED');
        const handlingEstimated = !handlingKnown && items.every((item) =>
          item.offer.handlingCost !== null && item.offer.handlingConfidence === 'ESTIMATED');
        const handlingCost = items.every((item) => item.offer.handlingCost !== null)
          ? items.reduce((sum, item) => sum + (item.offer.handlingCost as number), 0)
          : null;
        if (handlingCost === null) {
          missing.push(`handling:${warehouseId}`);
          allConfirmed = false;
        } else if (handlingKnown) confirmedLogisticsCost += handlingCost;
        else {
          estimatedLogisticsCost += handlingCost;
          allConfirmed = false;
        }

        warehouses.push({
          warehouseId,
          warehouseName: items[0].offer.warehouseName,
          supplierNames: [...new Set(items.map((item) => item.offer.supplierName))],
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
        currency,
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

    const unique = new Map<string, LandedCostScenario>();
    for (const plan of plans) {
      const key = plan.allocations
        .map((item) => `${item.lineId}:${item.offerId}:${item.quantityKg.toFixed(6)}`)
        .sort()
        .join('|');
      if (!unique.has(key)) unique.set(key, plan);
    }
    return [...unique.values()].sort((a, b) => {
      if (a.status !== b.status) return a.status === 'CONFIRMED' ? -1 : 1;
      if (a.status === 'CONFIRMED' && b.status === 'CONFIRMED') {
        return (a.totalCost ?? Infinity) - (b.totalCost ?? Infinity);
      }
      const aKnown = a.materialCost + a.confirmedLogisticsCost + a.estimatedLogisticsCost;
      const bKnown = b.materialCost + b.confirmedLogisticsCost + b.estimatedLogisticsCost;
      return aKnown - bKnown;
    });
  }

  private buildLinePlans(line: LandedCostLine, offers: LandedCostOffer[]): OfferAllocation[][] {
    const plans = new Map<string, OfferAllocation[]>();
    const maxPermutationsPerStartingOffer = 500;

    const recordPlan = (ordered: LandedCostOffer[]): void => {
      let remaining = line.quantityKg;
      const allocations: OfferAllocation[] = [];
      for (const offer of ordered) {
        if (remaining <= 0.000001) break;
        const quantityKg = Math.min(remaining, offer.stockKg);
        if (quantityKg > 0) allocations.push({ offer, quantityKg });
        remaining -= quantityKg;
      }
      if (remaining > 0.000001) return;
      const key = allocations
        .map((item) => `${item.offer.id}:${item.quantityKg.toFixed(6)}`)
        .sort()
        .join('|');
      if (key) plans.set(key, allocations);
    };

    if (offers.length === 0) return [];
    for (let firstIndex = 0; firstIndex < offers.length; firstIndex += 1) {
      const used = new Set<number>([firstIndex]);
      const ordered = [offers[firstIndex]];
      let permutationsForFirst = 0;

      const visit = (): void => {
        if (permutationsForFirst >= maxPermutationsPerStartingOffer) return;
        if (ordered.length === offers.length) {
          permutationsForFirst += 1;
          recordPlan(ordered);
          return;
        }
        for (let index = 0; index < offers.length; index += 1) {
          if (used.has(index)) continue;
          used.add(index);
          ordered.push(offers[index]);
          visit();
          ordered.pop();
          used.delete(index);
          if (permutationsForFirst >= maxPermutationsPerStartingOffer) break;
        }
      };
      if (offers.length === 1) {
        permutationsForFirst = 1;
        recordPlan(ordered);
      } else {
        visit();
      }
    }
    return [...plans.values()];
  }
}
