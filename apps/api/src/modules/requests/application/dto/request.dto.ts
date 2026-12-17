import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsEnum,
  IsInt,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { RequestSourceEnum } from '../../domain/value-objects/request-source.vo';
import { RequestStatusEnum } from '../../domain/value-objects/request-status.vo';
import { ProposalSentViaEnum } from '../../domain/value-objects/proposal-sent-via.vo';
import { RequestOutcomeEnum } from '../../domain/value-objects/request-outcome.vo';

export class RequestLineDto {
  @ApiPropertyOptional() @IsOptional() @IsString() gost?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() steelGrade?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() productType?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() dimensions?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() length?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() thickness?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() coating?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() quantity?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() unit?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() rawLine?: string;
}

export class ParsedRequestLineDto extends RequestLineDto {
  @ApiPropertyOptional({ minimum: 0, maximum: 100 })
  recognitionConfidence!: number;
  @ApiPropertyOptional({ type: [String] })
  reviewWarnings!: string[];
}

export class CreateRequestDto {
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() contactId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(0, 255) title?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(0, 2000) notes?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(0, 100000) sourceText?: string;
  @ApiPropertyOptional({ enum: RequestSourceEnum }) @IsOptional() @IsEnum(RequestSourceEnum) source?: RequestSourceEnum;
  @ApiProperty({ type: [RequestLineDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RequestLineDto)
  lines!: RequestLineDto[];
}

export class UpdateRequestDto {
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() contactId?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() title?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() notes?: string | null;
  @ApiPropertyOptional({ type: [RequestLineDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RequestLineDto)
  lines?: RequestLineDto[];
}

export enum ManagerSelectionReason {
  PRICE = 'price',
  AVAILABILITY = 'availability',
  DELIVERY = 'delivery',
  LEAD_TIME = 'lead_time',
  PAYMENT_TERMS = 'payment_terms',
  SUPPLIER_RELIABILITY = 'supplier_reliability',
  TECHNICAL_FIT = 'technical_fit',
  OTHER = 'other',
}

export class SupplierAllocationDto {
  @ApiProperty({ minimum: 0, maximum: 10000 })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10000)
  offerIndex!: number;

  @ApiProperty({ minimum: 0.000001 })
  @Type(() => Number)
  @IsNumber()
  @Min(0.000001)
  quantityKg!: number;
}

export class RecordSupplierSelectionDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  lineId!: string;

  @ApiProperty({ minimum: 0, maximum: 10000 })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10000)
  offerIndex!: number;

  @ApiProperty({ enum: Object.values(ManagerSelectionReason) })
  @IsString()
  @IsIn(Object.values(ManagerSelectionReason))
  reason!: ManagerSelectionReason;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @Length(1, 1000)
  comment?: string;

  @ApiPropertyOptional({ type: [SupplierAllocationDto], description: 'Optional split allocation of the line quantity across supplier offers' })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SupplierAllocationDto)
  allocations?: SupplierAllocationDto[];

  @ApiPropertyOptional({ description: 'Explicit manager approval when selecting a technical analogue' })
  @IsOptional()
  @IsBoolean()
  approveAnalogue?: boolean;
}

export class QuoteLineDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() lineId!: string;
  @ApiProperty({ minimum: 0 }) @Type(() => Number) @IsNumber() @Min(0) purchaseAmount!: number;
  @ApiProperty({ minimum: 0 }) @Type(() => Number) @IsNumber() @Min(0) saleAmount!: number;
}

export class PrepareQuoteDto {
  @ApiProperty({ type: [QuoteLineDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => QuoteLineDto)
  lines!: QuoteLineDto[];

  @ApiProperty({ example: 'RUB' })
  @IsString()
  @Matches(/^[A-Za-z]{3}$/)
  currency!: string;

  @ApiProperty({ example: 'ООО «Мэджик Металл»' })
  @IsString()
  @Length(2, 255)
  sellerName!: string;

  @ApiPropertyOptional({ example: 'DAP Ташкент, срок поставки 20–25 дней' })
  @IsOptional()
  @IsString()
  @Length(0, 500)
  deliveryTerms?: string;

  @ApiProperty({ minimum: 0 }) @Type(() => Number) @IsNumber() @Min(0) logisticsCost!: number;
  @ApiProperty({ minimum: 0 }) @Type(() => Number) @IsNumber() @Min(0) otherCosts!: number;

  @ApiPropertyOptional({ default: 5, minimum: 1, maximum: 90 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(90)
  proposalValidityDays?: number;

  @ApiProperty({ description: 'ISO datetime for the mandatory next contact' })
  @IsDateString()
  followUpAt!: string;

  @ApiPropertyOptional({ description: 'Original supplier price file used for this quote' })
  @IsOptional()
  @IsString()
  @Length(1, 255)
  priceSourceFileName?: string;
}

export class MarkProposalSentDto {
  @ApiProperty({ enum: ProposalSentViaEnum })
  @IsEnum(ProposalSentViaEnum)
  sentVia!: ProposalSentViaEnum;

  @ApiPropertyOptional({ description: 'Email, phone, account, or other recipient reference' })
  @IsOptional()
  @IsString()
  @Length(1, 255)
  sentTo?: string;
}

export class SendProposalEmailDto {
  @ApiProperty({ example: 'buyer@example.com' })
  @IsEmail()
  @Length(3, 255)
  to!: string;
}

export class RecordRequestOutcomeDto {
  @ApiProperty({ enum: RequestOutcomeEnum })
  @IsEnum(RequestOutcomeEnum)
  outcome!: RequestOutcomeEnum;

  @ApiProperty({ minLength: 2, maxLength: 500 })
  @IsString()
  @Length(2, 500)
  reason!: string;
}

export class ParseRequestDto {
  @ApiProperty() @IsString() @Length(1, 100000) rawText!: string;
}

export class RequestLineResponseDto {
  @ApiProperty() id!: string;
  @ApiProperty() sortOrder!: number;
  @ApiPropertyOptional() gost?: string | null;
  @ApiPropertyOptional() steelGrade?: string | null;
  @ApiPropertyOptional() productType?: string | null;
  @ApiPropertyOptional() dimensions?: string | null;
  @ApiPropertyOptional() length?: string | null;
  @ApiPropertyOptional() thickness?: string | null;
  @ApiPropertyOptional() coating?: string | null;
  @ApiPropertyOptional() quantity?: string | null;
  @ApiPropertyOptional() unit?: string | null;
  @ApiPropertyOptional() rawLine?: string | null;
  @ApiPropertyOptional() purchaseAmount?: number | null;
  @ApiPropertyOptional() saleAmount?: number | null;
}

export enum RequestActivityType {
  REQUEST_CREATED = 'REQUEST_CREATED',
  QUOTE_PREPARED = 'QUOTE_PREPARED',
  FOLLOW_UP_SCHEDULED = 'FOLLOW_UP_SCHEDULED',
  PROPOSAL_DOWNLOADED = 'PROPOSAL_DOWNLOADED',
  PROPOSAL_SENT = 'PROPOSAL_SENT',
  OUTCOME_RECORDED = 'OUTCOME_RECORDED',
}

export class RequestActivityResponseDto {
  @ApiProperty({ enum: RequestActivityType }) type!: RequestActivityType;
  @ApiProperty() occurredAt!: string;
  @ApiProperty() details!: Record<string, string>;
}

export class RequestResponseDto {
  @ApiProperty() id!: string;
  @ApiProperty() tenantId!: string;
  @ApiProperty() organizationId!: string;
  @ApiPropertyOptional() contactId?: string | null;
  @ApiPropertyOptional() title?: string | null;
  @ApiPropertyOptional() notes?: string | null;
  @ApiPropertyOptional() sourceText?: string | null;
  @ApiProperty({ enum: RequestSourceEnum }) source!: RequestSourceEnum;
  @ApiProperty({ enum: RequestStatusEnum }) status!: RequestStatusEnum;
  @ApiPropertyOptional() searchResult?: Record<string, unknown> | null;
  @ApiProperty() currency!: string;
  @ApiPropertyOptional() sellerName!: string | null;
  @ApiPropertyOptional() deliveryTerms!: string | null;
  @ApiPropertyOptional() priceSourceFileName!: string | null;
  @ApiProperty() logisticsCost!: number;
  @ApiProperty() otherCosts!: number;
  @ApiProperty() purchaseTotal!: number;
  @ApiProperty() saleTotal!: number;
  @ApiProperty() profitAmount!: number;
  @ApiProperty() marginPercent!: number;
  @ApiPropertyOptional() proposalNumber!: string | null;
  @ApiPropertyOptional() proposalIssuedAt!: string | null;
  @ApiProperty() proposalValidityDays!: number;
  @ApiPropertyOptional() proposalDownloadedAt!: string | null;
  @ApiPropertyOptional() proposalSentAt!: string | null;
  @ApiPropertyOptional({ enum: ProposalSentViaEnum }) proposalSentVia!: ProposalSentViaEnum | null;
  @ApiPropertyOptional() proposalSentTo!: string | null;
  @ApiPropertyOptional() followUpAt!: string | null;
  @ApiPropertyOptional({ enum: RequestOutcomeEnum }) outcome!: RequestOutcomeEnum | null;
  @ApiPropertyOptional() outcomeReason!: string | null;
  @ApiPropertyOptional() outcomeAt!: string | null;
  @ApiProperty({ type: [RequestActivityResponseDto] }) activity!: RequestActivityResponseDto[];
  @ApiProperty({ type: [RequestLineResponseDto] }) lines!: RequestLineResponseDto[];
  @ApiProperty() createdAt!: string;
}

export class ParseRequestResponseDto {
  @ApiProperty({ type: [ParsedRequestLineDto] }) lines!: ParsedRequestLineDto[];
  @ApiProperty() parser!: 'e-metall' | 'built-in';
  @ApiPropertyOptional() sourceText?: string;
  @ApiPropertyOptional() sourceFileName?: string;
}

export class PriceImportLineDto {
  @ApiProperty() description!: string;
  @ApiProperty({ minimum: 0 }) purchaseAmount!: number;
  @ApiPropertyOptional({ minimum: 0 }) saleAmount?: number;
}

export class PriceImportResponseDto {
  @ApiProperty({ type: [PriceImportLineDto] }) lines!: PriceImportLineDto[];
  @ApiProperty() sourceFileName!: string;
}

export class RequestListResponseDto {
  @ApiProperty({ type: [RequestResponseDto] }) items!: RequestResponseDto[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() size!: number;
}
