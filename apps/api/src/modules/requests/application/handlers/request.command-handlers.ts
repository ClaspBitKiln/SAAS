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
import { normalizeRfqLine } from '../services/rfq-line-normalizer';
import { assessTechnicalMatch } from '../services/technical-match.service';
import { REQUEST_REPOSITORY, RequestRepository } from '../../domain/repositories/request.repository';
import {
  CreateRequestCommand,
  MarkProposalDownloadedCommand,
  MarkProposalSentCommand,
  PrepareQuoteCommand,
  RecordRequestOutcomeCommand,
  SearchRequestCommand,
  UpdateRequestCommand,
} from '../commands/request.commands';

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
    const lines = request.lines.map((line) => {
      const normalized = normalizeRfqLine(line);
      return {
        gost: normalized.gost ?? undefined,
        steelGrade: normalized.steelGrade ?? undefined,
        productType: normalized.productType ?? undefined,
        dimensions: normalized.dimensions ?? undefined,
        length: normalized.length ?? undefined,
        thickness: normalized.thickness ?? undefined,
        coating: normalized.coating ?? undefined,
        quantity: normalized.quantity ?? undefined,
        unit: normalized.unit ?? undefined,
        rawLine: normalized.rawLine ?? undefined,
      };
    });
    const result = await this.eMetall.search({ lines });
    const offers = result.offers.map((offer) => {
      const index = Number.isInteger(offer.matchedLineIndex)
        ? offer.matchedLineIndex
        : lines.length === 1
          ? 0
          : undefined;
      if (index === undefined || index < 0 || index >= lines.length) {
        return {
          ...offer,
          matchAssessment: {
            status: 'INCOMPLETE' as const,
            reasons: ['Источник не связал предложение с конкретной строкой заявки.'],
            missingFields: ['связь предложения со строкой заявки'],
          },
        };
      }
      return {
        ...offer,
        matchedLineIndex: index,
        matchAssessment: assessTechnicalMatch(lines[index], offer, offer.isAnalogue === true),
      };
    });
    request.applySearchResult({ status: result.status, offers, jobId: result.jobId ?? null });
    await this.requestRepo.save(request);
    request.pullEvents().forEach((e) => this.eventBus.publish(e));
  }
}
