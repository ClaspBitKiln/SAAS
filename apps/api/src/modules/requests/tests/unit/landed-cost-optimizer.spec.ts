import { describe, expect, it } from 'vitest';
import { LandedCostOptimizer, LandedCostOffer } from '../../domain/services/landed-cost-optimizer';

const base = (overrides: Partial<LandedCostOffer> = {}): LandedCostOffer => ({
  id: 'offer-1', lineId: 'line-1', supplierName: 'Поставщик А',
  warehouseId: 'wh-1', warehouseName: 'Склад 1', unitPricePerKg: 100,
  stockKg: 10000, technicalMatch: 'EXACT', freightPerTrip: 1000,
  freightConfidence: 'CONFIRMED', truckCapacityKg: 20000,
  handlingCost: 200, handlingConfidence: 'CONFIRMED', ...overrides,
});

describe('LandedCostOptimizer', () => {
  it('chooses the cheapest full cost, not the cheapest material price', () => {
    const optimizer = new LandedCostOptimizer();
    const result = optimizer.optimize([{ lineId: 'line-1', quantityKg: 1000 }], [
      base({ id: 'cheap-material', unitPricePerKg: 90, freightPerTrip: 5000 }),
      base({ id: 'best-landed', warehouseId: 'wh-2', warehouseName: 'Склад 2', unitPricePerKg: 95, freightPerTrip: 500 }),
    ]);
    expect(result[0].allocations[0].offerId).toBe('best-landed');
    expect(result[0].totalCost).toBe(95700);
  });

  it('does not treat unknown freight as zero or label a partial plan confirmed', () => {
    const result = new LandedCostOptimizer().optimize(
      [{ lineId: 'line-1', quantityKg: 1000 }],
      [base({ freightPerTrip: null, freightConfidence: 'UNKNOWN' })],
    );
    expect(result[0].status).toBe('PARTIAL');
    expect(result[0].totalCost).toBeNull();
    expect(result[0].missingCostComponents).toContain('freight:wh-1');
  });

  it('excludes technically incompatible and unapproved analogue offers', () => {
    const result = new LandedCostOptimizer().optimize(
      [{ lineId: 'line-1', quantityKg: 1000 }],
      [base({ technicalMatch: 'INCOMPATIBLE' }), base({ id: 'analogue', technicalMatch: 'ANALOGUE' })],
    );
    expect(result).toEqual([]);
  });

  it('allows an analogue only when the option and explicit approval are both present', () => {
    const optimizer = new LandedCostOptimizer();
    const analogue = base({ id: 'analogue', technicalMatch: 'ANALOGUE', analogueApproved: true });
    expect(optimizer.optimize([{ lineId: 'line-1', quantityKg: 1000 }], [analogue])).toEqual([]);
    expect(optimizer.optimize([{ lineId: 'line-1', quantityKg: 1000 }], [analogue], { allowAnalogue: true })[0].allocations[0].offerId)
      .toBe('analogue');
  });

  it('counts multiple truck trips for a warehouse', () => {
    const result = new LandedCostOptimizer().optimize(
      [{ lineId: 'line-1', quantityKg: 45000 }],
      [base({ stockKg: 50000, truckCapacityKg: 20000, freightPerTrip: 1000 })],
    );
    expect(result[0].warehouses[0].trips).toBe(3);
    expect(result[0].warehouses[0].freightCost).toBe(3000);
  });

  it('limits normal scenarios to at most three warehouses', () => {
    expect(() => new LandedCostOptimizer().optimize([], [], { maxWarehouses: 4 }))
      .toThrow('maxWarehouses must be between 1 and 3');
  });
});
