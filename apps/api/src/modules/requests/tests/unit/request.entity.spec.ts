import { describe, it, expect } from 'vitest';
import { Request } from '../../domain/entities/request.entity';
import { ProposalSentViaEnum } from '../../domain/value-objects/proposal-sent-via.vo';
import { RequestOutcomeEnum } from '../../domain/value-objects/request-outcome.vo';
import { RequestSourceEnum } from '../../domain/value-objects/request-source.vo';
import { RequestStatusEnum } from '../../domain/value-objects/request-status.vo';

function makeRequest(): Request {
  return Request.create({
    tenantId: '019f21bd-fa4e-786c-a1d5-9963d27fde55',
    organizationId: '019f21bd-fa86-79a2-beb6-f2f3c74371d8',
    source: RequestSourceEnum.MANUAL,
    lines: [{ rawLine: 'Лист 10мм 09Г2С', steelGrade: '09Г2С', thickness: '10' }],
  });
}

describe('Request entity', () => {
  it('creates request with lines', () => {
    const request = makeRequest();
    expect(request.lines).toHaveLength(1);
    expect(request.status).toBe(RequestStatusEnum.DRAFT);
  });

  it('retains pasted source text for manager review', () => {
    const request = Request.create({
      tenantId: '019f21bd-fa4e-786c-a1d5-9963d27fde55',
      organizationId: '019f21bd-fa86-79a2-beb6-f2f3c74371d8',
      source: RequestSourceEnum.PASTED,
      sourceText: 'Добрый день!\nЛист 5х1500х6000 09Г2С — 10 т',
      lines: [{ rawLine: 'Лист 5х1500х6000 09Г2С — 10 т' }],
    });

    expect(request.source).toBe(RequestSourceEnum.PASTED);
    expect(request.sourceText).toContain('Добрый день!');
  });

  it('rejects empty lines', () => {
    expect(() =>
      Request.create({
        tenantId: 't',
        organizationId: 'o',
        source: RequestSourceEnum.MANUAL,
        lines: [],
      }),
    ).toThrow('at least one line');
  });

  it('applySearchResult marks searched', () => {
    const request = makeRequest();
    request.applySearchResult({ offers: [] });
    expect(request.status).toBe(RequestStatusEnum.SEARCHED);
  });

  it('records a manager supplier choice with a reason against the selected request line', () => {
    const request = makeRequest();
    const lineId = request.lines[0].id;
    request.applySearchResult({
      status: 'OK',
      offers: [
        { supplierName: 'Поставщик А', price: 78000, matchedLineIndex: 0 },
        { supplierName: 'Поставщик Б', price: 75500, matchedLineIndex: 0 },
      ],
    });

    request.recordSupplierSelection({
      lineId,
      offerIndex: 1,
      reason: 'price',
      selectedByUserId: '019f21bd-fa4e-786c-a1d5-9963d27fde55',
      selectedAt: new Date('2026-12-14T09:00:00.000Z'),
    });

    const selections = request.searchResult?.managerSelections as Array<Record<string, unknown>>;
    expect(selections).toHaveLength(1);
    expect(selections[0]).toMatchObject({
      lineId,
      offerIndex: 1,
      reason: 'price',
      selectedByUserId: '019f21bd-fa4e-786c-a1d5-9963d27fde55',
      selectedAt: '2026-12-14T09:00:00.000Z',
      offerSnapshot: { supplierName: 'Поставщик Б', price: 75500 },
    });
    expect(request.pullEvents().some((event) => event.eventName === 'request.supplier_selected')).toBe(true);
  });

  it('records a split manager selection across offers with confirmed stock', () => {
    const request = Request.create({
      tenantId: '019f21bd-fa4e-786c-a1d5-9963d27fde55',
      organizationId: '019f21bd-fa86-79a2-beb6-f2f3c74371d8',
      source: RequestSourceEnum.MANUAL,
      lines: [{ rawLine: 'Труба 10 т', quantity: '10', unit: 'т' }],
    });
    const lineId = request.lines[0].id;
    request.applySearchResult({
      status: 'OK',
      offers: [
        { supplierName: 'Поставщик А', matchedLineIndex: 0, stockKg: 6000, stockConfidence: 'CONFIRMED' },
        { supplierName: 'Поставщик Б', matchedLineIndex: 0, stockKg: 5000, stockConfidence: 'CONFIRMED' },
      ],
    });

    request.recordSupplierSelection({
      lineId,
      offerIndex: 0,
      allocations: [
        { offerIndex: 0, quantityKg: 6000 },
        { offerIndex: 1, quantityKg: 4000 },
      ],
      reason: 'availability',
      selectedByUserId: '019f21bd-fa4e-786c-a1d5-9963d27fde55',
      selectedAt: new Date('2026-12-16T09:00:00.000Z'),
    });

    const selections = request.searchResult?.managerSelections as Array<Record<string, unknown>>;
    expect(selections[0].allocations).toMatchObject([
      { offerIndex: 0, quantityKg: 6000, offerSnapshot: { supplierName: 'Поставщик А' } },
      { offerIndex: 1, quantityKg: 4000, offerSnapshot: { supplierName: 'Поставщик Б' } },
    ]);
  });

  it('rejects split quantities that do not cover the full request line', () => {
    const request = Request.create({
      tenantId: '019f21bd-fa4e-786c-a1d5-9963d27fde55',
      organizationId: '019f21bd-fa86-79a2-beb6-f2f3c74371d8',
      source: RequestSourceEnum.MANUAL,
      lines: [{ rawLine: 'Труба 10 т', quantity: '10', unit: 'т' }],
    });
    const lineId = request.lines[0].id;
    request.applySearchResult({
      status: 'OK',
      offers: [{ supplierName: 'Поставщик А', matchedLineIndex: 0, stockKg: 10000, stockConfidence: 'CONFIRMED' }],
    });

    expect(() => request.recordSupplierSelection({
      lineId,
      offerIndex: 0,
      allocations: [{ offerIndex: 0, quantityKg: 9000 }],
      reason: 'availability',
      selectedByUserId: '019f21bd-fa4e-786c-a1d5-9963d27fde55',
      selectedAt: new Date('2026-12-16T09:00:00.000Z'),
    })).toThrow('must equal the full request line quantity');
  });

  it('rejects a manager selection when the offer belongs to another request line', () => {
    const request = makeRequest();
    const lineId = request.lines[0].id;
    request.applySearchResult({
      status: 'OK',
      offers: [{ supplierName: 'Поставщик Б', matchedLineIndex: 4 }],
    });

    expect(() =>
      request.recordSupplierSelection({
        lineId,
        offerIndex: 0,
        reason: 'price',
        selectedByUserId: '019f21bd-fa4e-786c-a1d5-9963d27fde55',
        selectedAt: new Date('2026-12-14T09:00:00.000Z'),
      }),
    ).toThrow('belongs to another request line');
  });

  it('requires explicit manager approval before selecting an analogue offer', () => {
    const request = makeRequest();
    const lineId = request.lines[0].id;
    request.applySearchResult({
      status: 'OK',
      offers: [{ supplierName: 'Поставщик-аналог', isAnalogue: true, matchedLineIndex: 0 }],
    });

    expect(() =>
      request.recordSupplierSelection({
        lineId,
        offerIndex: 0,
        reason: 'price',
        selectedByUserId: '019f21bd-fa4e-786c-a1d5-9963d27fde55',
        selectedAt: new Date('2026-12-14T09:00:00.000Z'),
      }),
    ).toThrow('analogue requires explicit manager approval');

    request.recordSupplierSelection({
      lineId,
      offerIndex: 0,
      reason: 'price',
      approveAnalogue: true,
      selectedByUserId: '019f21bd-fa4e-786c-a1d5-9963d27fde55',
      selectedAt: new Date('2026-12-14T09:01:00.000Z'),
    });
    const selections = request.searchResult?.managerSelections as Array<Record<string, unknown>>;
    expect(selections[0].analogueApproved).toBe(true);
  });

  it('retains the selection audit history when new supplier search results arrive', () => {
    const request = makeRequest();
    const lineId = request.lines[0].id;
    request.applySearchResult({
      status: 'OK',
      offers: [{ supplierName: 'Поставщик А', matchedLineIndex: 0 }],
    });
    request.recordSupplierSelection({
      lineId,
      offerIndex: 0,
      reason: 'availability',
      selectedByUserId: '019f21bd-fa4e-786c-a1d5-9963d27fde55',
      selectedAt: new Date('2026-12-14T09:00:00.000Z'),
    });

    request.applySearchResult({
      status: 'OK',
      offers: [{ supplierName: 'Поставщик Б', matchedLineIndex: 0 }],
    });

    expect(request.searchResult?.managerSelections).toEqual([]);
    expect(request.searchResult?.managerSelectionHistory).toHaveLength(1);
  });

  it('preserves manager selection history when request lines are edited', () => {
    const request = makeRequest();
    const lineId = request.lines[0].id;
    request.applySearchResult({
      status: 'OK',
      offers: [{ supplierName: 'Поставщик А', matchedLineIndex: 0 }],
    });
    request.recordSupplierSelection({
      lineId,
      offerIndex: 0,
      reason: 'price',
      selectedByUserId: '019f21bd-fa4e-786c-a1d5-9963d27fde55',
      selectedAt: new Date('2026-12-14T09:00:00.000Z'),
    });

    request.updateDetails({
      lines: [{ rawLine: 'Лист 10мм 09Г2С', steelGrade: '09Г2С', thickness: '10' }],
    });

    expect(request.searchResult?.managerSelections).toEqual([]);
    expect(request.searchResult?.managerSelectionHistory).toHaveLength(1);
  });

  it('calculates profit and margin when quote is prepared', () => {
    const request = makeRequest();
    request.prepareQuote({
      lines: [{ lineId: request.lines[0].id, purchaseAmount: 50000, saleAmount: 70000 }],
      currency: 'rub',
      sellerName: 'ООО Мэджик Металл',
      deliveryTerms: 'DAP Ташкент',
      logisticsCost: 2000,
      otherCosts: 1000,
      proposalNumber: 'КП-20260728-001',
      proposalIssuedAt: new Date('2026-07-28T12:00:00.000Z'),
      proposalValidityDays: 5,
      followUpAt: new Date('2026-07-29T09:00:00.000Z'),
      priceSourceFileName: 'прайс поставщика.xlsx',
    });

    expect(request.status).toBe(RequestStatusEnum.QUOTED);
    expect(request.currency).toBe('RUB');
    expect(request.purchaseTotal).toBe(50000);
    expect(request.saleTotal).toBe(70000);
    expect(request.profitAmount).toBe(17000);
    expect(request.marginPercent).toBe(24.29);
    expect(request.followUpAt?.toISOString()).toBe('2026-07-29T09:00:00.000Z');
    expect(request.priceSourceFileName).toBe('прайс поставщика.xlsx');
  });

  it('rejects a follow-up date that is not after the proposal date', () => {
    const request = makeRequest();
    expect(() =>
      request.prepareQuote({
        lines: [{ lineId: request.lines[0].id, purchaseAmount: 50000, saleAmount: 70000 }],
        currency: 'RUB',
        sellerName: 'ООО Мэджик Металл',
        logisticsCost: 0,
        otherCosts: 0,
        proposalNumber: 'КП-1',
        proposalIssuedAt: new Date('2026-07-28T12:00:00.000Z'),
        proposalValidityDays: 5,
        followUpAt: new Date('2026-07-28T11:59:59.000Z'),
      }),
    ).toThrow('must be in the future');
  });

  it('requires commercial amounts for every request line', () => {
    const request = makeRequest();
    expect(() =>
      request.prepareQuote({
        lines: [],
        currency: 'RUB',
        sellerName: 'ООО Мэджик Металл',
        logisticsCost: 0,
        otherCosts: 0,
        proposalNumber: 'КП-1',
        proposalIssuedAt: new Date('2026-07-28T12:00:00.000Z'),
        proposalValidityDays: 5,
        followUpAt: new Date('2026-07-29T12:00:00.000Z'),
      }),
    ).toThrow('every line');
  });

  it('records proposal delivery only after a quote is prepared', () => {
    const request = makeRequest();
    expect(() =>
      request.markProposalSent(ProposalSentViaEnum.EMAIL, new Date('2026-07-28T13:00:00.000Z')),
    ).toThrow('quote must be prepared');

    request.prepareQuote({
      lines: [{ lineId: request.lines[0].id, purchaseAmount: 50000, saleAmount: 70000 }],
      currency: 'RUB',
      sellerName: 'ООО Мэджик Металл',
      logisticsCost: 0,
      otherCosts: 0,
      proposalNumber: 'КП-1',
      proposalIssuedAt: new Date('2026-07-28T12:00:00.000Z'),
      proposalValidityDays: 5,
      followUpAt: new Date('2026-07-29T12:00:00.000Z'),
    });
    request.markProposalSent(
      ProposalSentViaEnum.EMAIL,
      new Date('2026-07-28T13:00:00.000Z'),
      ' buyer@example.com ',
    );

    expect(request.status).toBe(RequestStatusEnum.SENT);
    expect(request.proposalSentVia).toBe(ProposalSentViaEnum.EMAIL);
    expect(request.proposalSentTo).toBe('buyer@example.com');
    expect(request.proposalSentAt?.toISOString()).toBe('2026-07-28T13:00:00.000Z');
  });

  it('requires a recipient for a concrete delivery channel', () => {
    const request = makeRequest();
    request.prepareQuote({
      lines: [{ lineId: request.lines[0].id, purchaseAmount: 50000, saleAmount: 70000 }],
      currency: 'RUB',
      sellerName: 'ООО Мэджик Металл',
      logisticsCost: 0,
      otherCosts: 0,
      proposalNumber: 'КП-1',
      proposalIssuedAt: new Date('2026-07-28T12:00:00.000Z'),
      proposalValidityDays: 5,
      followUpAt: new Date('2026-07-29T12:00:00.000Z'),
    });

    expect(() =>
      request.markProposalSent(
        ProposalSentViaEnum.EMAIL,
        new Date('2026-07-28T13:00:00.000Z'),
      ),
    ).toThrow('recipient is required');
  });

  it('records a PDF download only after a quote is prepared', () => {
    const request = makeRequest();
    expect(() =>
      request.markProposalDownloaded(new Date('2026-07-28T12:30:00.000Z')),
    ).toThrow('quote must be prepared');

    request.prepareQuote({
      lines: [{ lineId: request.lines[0].id, purchaseAmount: 50000, saleAmount: 70000 }],
      currency: 'RUB',
      sellerName: 'ООО Мэджик Металл',
      logisticsCost: 0,
      otherCosts: 0,
      proposalNumber: 'КП-1',
      proposalIssuedAt: new Date('2026-07-28T12:00:00.000Z'),
      proposalValidityDays: 5,
      followUpAt: new Date('2026-07-29T12:00:00.000Z'),
    });
    request.markProposalDownloaded(new Date('2026-07-28T12:30:00.000Z'));

    expect(request.proposalDownloadedAt?.toISOString()).toBe('2026-07-28T12:30:00.000Z');
    expect(request.pullEvents().some((event) => event.eventName === 'request.proposal_downloaded')).toBe(true);
  });

  it('records a reasoned outcome only after proposal delivery', () => {
    const request = makeRequest();
    expect(() =>
      request.recordOutcome(
        RequestOutcomeEnum.WON,
        'Клиент подтвердил заказ',
        new Date('2026-07-28T14:00:00.000Z'),
      ),
    ).toThrow('proposal must be sent first');

    request.prepareQuote({
      lines: [{ lineId: request.lines[0].id, purchaseAmount: 50000, saleAmount: 70000 }],
      currency: 'RUB',
      sellerName: 'ООО Мэджик Металл',
      logisticsCost: 0,
      otherCosts: 0,
      proposalNumber: 'КП-1',
      proposalIssuedAt: new Date('2026-07-28T12:00:00.000Z'),
      proposalValidityDays: 5,
      followUpAt: new Date('2026-07-29T12:00:00.000Z'),
    });
    request.markProposalSent(
      ProposalSentViaEnum.EMAIL,
      new Date('2026-07-28T13:00:00.000Z'),
      'buyer@example.com',
    );
    request.recordOutcome(
      RequestOutcomeEnum.WON,
      'Клиент подтвердил заказ',
      new Date('2026-07-28T14:00:00.000Z'),
    );

    expect(request.outcome).toBe(RequestOutcomeEnum.WON);
    expect(request.outcomeReason).toBe('Клиент подтвердил заказ');
    expect(request.outcomeAt?.toISOString()).toBe('2026-07-28T14:00:00.000Z');
  });
});
