import { Inject } from '@nestjs/common';
import { CommandBus, CommandHandler, EventBus, ICommandHandler } from '@nestjs/cqrs';
import {
  ORGANIZATION_REPOSITORY,
  OrganizationRepository,
} from '../../../platform/domain/repositories/organization.repository';
import {
  CONTACT_REPOSITORY,
  ContactRepository,
} from '../../../contacts/domain/repositories/contact.repository';
import { EMetallIntegrationService } from '../../../e-metall/application/services/e-metall-integration.service';
import { CreateTaskCommand } from '../../../tasks/application/commands/task.commands';
import { TaskTypeEnum } from '../../../tasks/domain/value-objects/task-enums';
import { Request } from '../../domain/entities/request.entity';
import { LandedCostOptimizer, LandedCostOffer } from '../../domain/services/landed-cost-optimizer';
import { REQUEST_REPOSITORY, RequestRepository } from '../../domain/repositories/request.repository';
import {
  CreateRequestCommand,
  MarkProposalDownloadedCommand,
  MarkProposalSentCommand,
  PrepareQuoteCommand,
  RecordRequestOutcomeCommand,
  RecordSupplierSelectionCommand,
  SearchRequestCommand,
  UpdateRequestCommand,
} from '../commands/request.commands';


function quantityInKg(quantity: string | null, unit: string | null): number | null {
  if (!quantity || !unit) return null;
  const parsed = Number(quantity.trim().replace(/\s/g, '').replace(',', '.'));
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  const normalized = unit.trim().toLowerCase().replace(/\./g, '');
  if (['кг', 'kg', 'kgs'].includes(normalized)) return parsed;
  if (['т', 'тн', 'тонна', 'тонны', 'тонн', 't', 'ton', 'tons'].includes(normalized)) return parsed * 1000;
  return null;
}

function buildLandedCostResult(request: Request, offers: Array<Record<string, unknown>>) {
  const lines = request.lines.map((line) => ({
    lineId: line.id,
    quantityKg: quantityInKg(line.quantity, line.unit),
  }));
  if (lines.some((line) => line.quantityKg === null)) {
    return { status: 'INSUFFICIENT_DATA', reason: 'Для расчёта нужны количество и единица измерения кг/т по каждой позиции.', scenarios: [] };
  }

  const structuredOffers: LandedCostOffer[] = offers.flatMap((offer) => {
    const index = offer.matchedLineIndex;
    if (typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= lines.length) return [];
    if (
      typeof offer.id !== 'string' ||
      typeof offer.supplierName !== 'string' ||
      typeof offer.currency !== 'string' || !/^[A-Za-z]{3}$/.test(offer.currency) ||
      typeof offer.warehouseId !== 'string' ||
      typeof offer.warehouseName !== 'string' ||
      typeof offer.unitPricePerKg !== 'number' ||
      typeof offer.stockKg !== 'number' ||
      offer.stockConfidence !== 'CONFIRMED' ||
      typeof offer.truckCapacityKg !== 'number' ||
      !['EXACT', 'ANALOGUE', 'INCOMPATIBLE'].includes(String(offer.technicalMatch))
    ) return [];
    const freightPerTrip = typeof offer.freightPerTrip === 'number' ? offer.freightPerTrip : null;
    const handlingCost = typeof offer.handlingCost === 'number' ? offer.handlingCost : null;
    const confidence = (value: unknown, cost: number | null): LandedCostOffer['freightConfidence'] =>
      ['CONFIRMED', 'ESTIMATED', 'PARTIAL', 'UNKNOWN'].includes(String(value))
        ? value as LandedCostOffer['freightConfidence']
        : cost === null ? 'UNKNOWN' : 'PARTIAL';
    return [{
      id: offer.id,
      lineId: lines[index].lineId,
      supplierName: offer.supplierName,
      currency: offer.currency.toUpperCase(),
      warehouseId: offer.warehouseId,
      warehouseName: offer.warehouseName,
      unitPricePerKg: offer.unitPricePerKg,
      stockKg: offer.stockKg,
      stockConfidence: 'CONFIRMED',
      technicalMatch: offer.technicalMatch as LandedCostOffer['technicalMatch'],
      analogueApproved: offer.analogueApproved === true,
      freightPerTrip,
      freightConfidence: confidence(offer.freightConfidence, freightPerTrip),
      truckCapacityKg: offer.truckCapacityKg,
      handlingCost,
      handlingConfidence: confidence(offer.handlingConfidence, handlingCost),
    }];
  });

  if (structuredOffers.length === 0) {
    return { status: 'INSUFFICIENT_DATA', reason: 'Нужны склад, валюта, цена за кг, подтверждённый запас в кг и грузоподъёмность машины.', scenarios: [] };
  }
  const scenarios = new LandedCostOptimizer().optimize(
    lines.map((line) => ({ lineId: line.lineId, quantityKg: line.quantityKg as number })),
    structuredOffers,
  );
  return {
    status: scenarios.length ? 'READY' : 'NO_COMPLETE_MATCH',
    reason: scenarios.length ? undefined : 'Нет полного технически подходящего предложения с достаточным запасом.',
    scenarios,
  };
}

@CommandHandler(CreateRequestCommand)
export class CreateRequestHandler implements ICommandHandler<CreateRequestCommand> {
  constructor(
    @Inject(REQUEST_REPOSITORY) private readonly requestRepo: RequestRepository,
    @Inject(ORGANIZATION_REPOSITORY) private readonly orgRepo: OrganizationRepository,
    @Inject(CONTACT_REPOSITORY) private readonly contactRepo: ContactRepository,
    private readonly eventBus: EventBus,
  ) {}

  async execute(cmd: CreateRequestCommand): Promise<{ id: string }> {
    const org = await this.orgRepo.findById(cmd.organizationId);
    if (!org) throw new Error('Organization not found');
    if (cmd.contactId) {
      const contact = await this.contactRepo.findById(cmd.contactId, cmd.organizationId);
      if (!contact) throw new Error('Contact not found');
    }
    const request = Request.create({
      tenantId: org.tenantId,
      organizationId: cmd.organizationId,
      contactId: cmd.contactId,
      title: cmd.title,
      notes: cmd.notes,
      sourceText: cmd.sourceText,
      source: cmd.source,
      lines: cmd.lines,
    });
    await this.requestRepo.save(request);
    request.pullEvents().forEach((e) => this.eventBus.publish(e));
    return { id: request.id };
  }
}

@CommandHandler(UpdateRequestCommand)
export class UpdateRequestHandler implements ICommandHandler<UpdateRequestCommand> {
  constructor(
    @Inject(REQUEST_REPOSITORY) private readonly requestRepo: RequestRepository,
    @Inject(CONTACT_REPOSITORY) private readonly contactRepo: ContactRepository,
    private readonly eventBus: EventBus,
  ) {}

  async execute(cmd: UpdateRequestCommand): Promise<void> {
    const request = await this.requestRepo.findById(cmd.id, cmd.organizationId);
    if (!request) throw new Error('Request not found');
    if (cmd.contactId) {
      const contact = await this.contactRepo.findById(cmd.contactId, cmd.organizationId);
      if (!contact) throw new Error('Contact not found');
    }
    request.updateDetails({
      contactId: cmd.contactId,
      title: cmd.title,
      notes: cmd.notes,
      lines: cmd.lines,
    });
    await this.requestRepo.save(request);
    request.pullEvents().forEach((e) => this.eventBus.publish(e));
  }
}

@CommandHandler(PrepareQuoteCommand)
export class PrepareQuoteHandler implements ICommandHandler<PrepareQuoteCommand> {
  constructor(
    @Inject(REQUEST_REPOSITORY) private readonly requestRepo: RequestRepository,
    private readonly commandBus: CommandBus,
    private readonly eventBus: EventBus,
  ) {}

  async execute(cmd: PrepareQuoteCommand): Promise<void> {
    const request = await this.requestRepo.findById(cmd.id, cmd.organizationId);
    if (!request) throw new Error('Request not found');

    const issuedAt = new Date();
    const datePart = issuedAt.toISOString().slice(0, 10).replace(/-/g, '');
    const proposalNumber = request.proposalNumber ?? `КП-${datePart}-${request.id.slice(0, 6).toUpperCase()}`;
    request.prepareQuote({
      lines: cmd.lines,
      currency: cmd.currency,
      sellerName: cmd.sellerName,
      deliveryTerms: cmd.deliveryTerms,
      logisticsCost: cmd.logisticsCost,
      otherCosts: cmd.otherCosts,
      proposalNumber,
      proposalIssuedAt: issuedAt,
      proposalValidityDays: cmd.proposalValidityDays,
      followUpAt: cmd.followUpAt,
      priceSourceFileName: cmd.priceSourceFileName,
    });
    await this.requestRepo.save(request);
    request.pullEvents().forEach((e) => this.eventBus.publish(e));

    await this.commandBus.execute(
      new CreateTaskCommand(
        cmd.organizationId,
        `Связаться по ${proposalNumber}: ${request.title ?? 'заявка на металл'}`,
        cmd.followUpAt,
        TaskTypeEnum.CALL,
        undefined,
        request.contactId,
        undefined,
        cmd.currentUserId,
      ),
    );
  }
}

@CommandHandler(MarkProposalSentCommand)
export class MarkProposalSentHandler implements ICommandHandler<MarkProposalSentCommand> {
  constructor(
    @Inject(REQUEST_REPOSITORY) private readonly requestRepo: RequestRepository,
    private readonly eventBus: EventBus,
  ) {}

  async execute(cmd: MarkProposalSentCommand): Promise<void> {
    const request = await this.requestRepo.findById(cmd.id, cmd.organizationId);
    if (!request) throw new Error('Request not found');

    request.markProposalSent(cmd.sentVia, new Date(), cmd.sentTo);
    await this.requestRepo.save(request);
    request.pullEvents().forEach((event) => this.eventBus.publish(event));
  }
}

@CommandHandler(MarkProposalDownloadedCommand)
export class MarkProposalDownloadedHandler
  implements ICommandHandler<MarkProposalDownloadedCommand>
{
  constructor(
    @Inject(REQUEST_REPOSITORY) private readonly requestRepo: RequestRepository,
    private readonly eventBus: EventBus,
  ) {}

  async execute(cmd: MarkProposalDownloadedCommand): Promise<void> {
    const request = await this.requestRepo.findById(cmd.id, cmd.organizationId);
    if (!request) throw new Error('Request not found');

    request.markProposalDownloaded(new Date());
    await this.requestRepo.save(request);
    request.pullEvents().forEach((event) => this.eventBus.publish(event));
  }
}

@CommandHandler(RecordRequestOutcomeCommand)
export class RecordRequestOutcomeHandler implements ICommandHandler<RecordRequestOutcomeCommand> {
  constructor(
    @Inject(REQUEST_REPOSITORY) private readonly requestRepo: RequestRepository,
    private readonly eventBus: EventBus,
  ) {}

  async execute(cmd: RecordRequestOutcomeCommand): Promise<void> {
    const request = await this.requestRepo.findById(cmd.id, cmd.organizationId);
    if (!request) throw new Error('Request not found');

    request.recordOutcome(cmd.outcome, cmd.reason, new Date());
    await this.requestRepo.save(request);
    request.pullEvents().forEach((event) => this.eventBus.publish(event));
  }
}

@CommandHandler(RecordSupplierSelectionCommand)
export class RecordSupplierSelectionHandler
  implements ICommandHandler<RecordSupplierSelectionCommand>
{
  constructor(
    @Inject(REQUEST_REPOSITORY) private readonly requestRepo: RequestRepository,
    private readonly eventBus: EventBus,
  ) {}

  async execute(cmd: RecordSupplierSelectionCommand): Promise<void> {
    const request = await this.requestRepo.findById(cmd.id, cmd.organizationId);
    if (!request) throw new Error('Request not found');

    request.recordSupplierSelection({
      lineId: cmd.lineId,
      offerIndex: cmd.offerIndex,
      reason: cmd.reason,
      comment: cmd.comment,
      approveAnalogue: cmd.approveAnalogue,
      selectedByUserId: cmd.selectedByUserId,
      selectedAt: new Date(),
      allocations: cmd.allocations,
    });
    await this.requestRepo.save(request);
    request.pullEvents().forEach((event) => this.eventBus.publish(event));
  }
}

@CommandHandler(SearchRequestCommand)
export class SearchRequestHandler implements ICommandHandler<SearchRequestCommand> {
  constructor(
    @Inject(REQUEST_REPOSITORY) private readonly requestRepo: RequestRepository,
    private readonly eMetall: EMetallIntegrationService,
    private readonly eventBus: EventBus,
  ) {}

  async execute(cmd: SearchRequestCommand): Promise<void> {
    const request = await this.requestRepo.findById(cmd.id, cmd.organizationId);
    if (!request) throw new Error('Request not found');
    const lines = request.lines.map((l) => ({
      gost: l.gost ?? undefined,
      steelGrade: l.steelGrade ?? undefined,
      productType: l.productType ?? undefined,
      dimensions: l.dimensions ?? undefined,
      length: l.length ?? undefined,
      thickness: l.thickness ?? undefined,
      coating: l.coating ?? undefined,
      quantity: l.quantity ?? undefined,
      unit: l.unit ?? undefined,
      rawLine: l.rawLine ?? undefined,
    }));
    const result = await this.eMetall.search({ lines });
    const offers = Array.isArray(result.offers) ? result.offers : [];
    const landedCost = buildLandedCostResult(
      request,
      offers as unknown as Array<Record<string, unknown>>,
    );
    request.applySearchResult({
      status: result.status,
      offers,
      jobId: result.jobId ?? null,
      landedCost,
    });
    await this.requestRepo.save(request);
    request.pullEvents().forEach((e) => this.eventBus.publish(e));
  }
}
