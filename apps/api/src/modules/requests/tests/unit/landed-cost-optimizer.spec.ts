import { describe, expect, it } from 'vitest';
import { LandedCostOptimizer, LandedCostOffer } from '../../domain/services/landed-cost-optimizer';

const base = (overrides: Partial<LandedCostOffer> = {}): LandedCostOffer => ({
  id: 'offer-1', lineId: 'line-1', supplierName: 'Поставщик А', currency: 'RUB',
  warehouseId: 'wh-1', warehouseName: 'Склад 1', unitPricePerKg: 100,
  stockKg: 10000, stockConfidence: 'CONFIRMED', technicalMatch: 'EXACT', freightPerTrip: 1000,
  freightConfidence: 'CONFIRMED', truckCapacityKg: 20000,
  handlingCost: 200, handlingConfidence: 'CONFIRMED', ...overrides,
});

describe('LandedCostOptimizer', () => {
  it('chooses the cheapest full cost, not the cheapest material price', () => {
    const optimizer = new LandedCostOptimizer();
    const result = optimizer.optimize([{ lineId: 'line-1', quantityKg: 1000 }], [
      base({ id: 'cheap-material', unitPricePerKg: 90, freightPerTrip: 6000 }),
      base({ id: 'best-landed', warehouseId: 'wh-2', warehouseName: 'Склад 2', unitPricePerKg: 95, freightPerTrip: 500 }),
    ]);
    expect(result[0].allocations[0].offerId).toBe('best-landed');
    expect(result[0].totalCost).toBe(95700);
  });

  it('excludes estimated or unknown stock quantities from confirmed allocation plans', () => {
    const result = new LandedCostOptimizer().optimize(
      [{ lineId: 'line-1', quantityKg: 1000 }],
      [base({ stockConfidence: 'ESTIMATED' })],
    );
    expect(result).toEqual([]);
  });

  it('does not compare supplier offers quoted in different currencies', () => {
    const result = new LandedCostOptimizer().optimize(
      [{ lineId: 'line-1', quantityKg: 1000 }],
      [
        base({ id: 'rub-offer', currency: 'RUB' }),
        base({ id: 'usd-offer', currency: 'USD' }),
      ],
    );
    expect(result.every((scenario) => scenario.currency === 'RUB' || scenario.currency === 'USD')).toBe(true);
    expect(result).toHaveLength(2);
    expect(result.map((scenario) => scenario.allocations[0].offerId)).toEqual(['rub-offer', 'usd-offer']);
  });

  it('considers every supplier even when the offer list is large', () => {
    const offers = Array.from({ length: 8 }, (_, index) =>
      base({
        id: `offer-${index}`,
        unitPricePerKg: index === 7 ? 80 : 100 + index,
      }),
    );
    const result = new LandedCostOptimizer().optimize(
      [{ lineId: 'line-1', quantityKg: 1000 }],
      offers,
    );
    expect(result[0].allocations[0].offerId).toBe('offer-7');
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

  it('splits one request line across suppliers when neither stock covers the full quantity', () => {
    const result = new LandedCostOptimizer().optimize(
      [{ lineId: 'line-1', quantityKg: 10000 }],
      [
        base({ id: 'supplier-a', stockKg: 6000, unitPricePerKg: 100 }),
        base({
          id: 'supplier-b',
          supplierName: 'Поставщик Б',
          warehouseId: 'wh-2',
          warehouseName: 'Склад 2',
          stockKg: 5000,
          unitPricePerKg: 105,
        }),
      ],
    );
    expect(result.length).toBeGreaterThan(0);
    expect(result[0].allocations).toHaveLength(2);
    expect(result[0].allocations.reduce((sum, item) => sum + item.quantityKg, 0)).toBe(10000);
    expect(result[0].allocations.map((item) => item.quantityKg).sort((a, b) => a - b)).toEqual([4000, 6000]);
    expect(result[0].warehouseCount).toBe(2);
  });

  it('does not create a split plan when combined stock is insufficient', () => {
    const result = new LandedCostOptimizer().optimize(
      [{ lineId: 'line-1', quantityKg: 10000 }],
      [
        base({ id: 'supplier-a', stockKg: 4000 }),
        base({ id: 'supplier-b', warehouseId: 'wh-2', stockKg: 5000 }),
      ],
    );
    expect(result).toEqual([]);
  });

  it('rejects a split that would require more than three warehouses', () => {
    const offers = [1, 2, 3, 4].map((number) =>
      base({
        id: `supplier-${number}`,
        warehouseId: `wh-${number}`,
        warehouseName: `Склад ${number}`,
        stockKg: 2500,
      }),
    );
    expect(new LandedCostOptimizer().optimize(
      [{ lineId: 'line-1', quantityKg: 10000 }],
      offers,
    )).toEqual([]);
  });

  it('limits normal scenarios to at most three warehouses', () => {
    expect(() => new LandedCostOptimizer().optimize([], [], { maxWarehouses: 4 }))
      .toThrow('maxWarehouses must be between 1 and 3');
  });
});
