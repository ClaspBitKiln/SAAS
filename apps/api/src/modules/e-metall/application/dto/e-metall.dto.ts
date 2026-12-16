import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsBoolean, IsIn, IsNumber, IsOptional, IsString, IsUUID, Length, Min, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

export class EMetallFilterRequestDto {
  @ApiProperty() @IsString() @Length(1, 50000) rawText!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() subject?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() fromEmail?: string;
}

export class EMetallFilterResultDto {
  @ApiProperty() relevant!: boolean;
  @ApiPropertyOptional() confidence?: number;
  @ApiPropertyOptional() reason?: string;
  @ApiProperty() status!: 'OK' | 'NOT_CONFIGURED' | 'ERROR';
  @ApiPropertyOptional() jobId?: string;
}

export class EMetallParsedLineDto {
  @ApiPropertyOptional() gost?: string;
  @ApiPropertyOptional() steelGrade?: string;
  @ApiPropertyOptional() productType?: string;
  @ApiPropertyOptional() dimensions?: string;
  @ApiPropertyOptional() length?: string;
  @ApiPropertyOptional() thickness?: string;
  @ApiPropertyOptional() coating?: string;
  @ApiPropertyOptional() quantity?: string;
  @ApiPropertyOptional() unit?: string;
  @ApiPropertyOptional() rawLine?: string;
}

export class EMetallParseRequestDto {
  @ApiPropertyOptional() @IsOptional() @IsString() rawText?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() fileUrl?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() mimeType?: string;
}

export class EMetallParseResultDto {
  @ApiProperty({ type: [EMetallParsedLineDto] }) lines!: EMetallParsedLineDto[];
  @ApiProperty() status!: 'OK' | 'NOT_CONFIGURED' | 'ERROR';
  @ApiPropertyOptional() jobId?: string;
}

export class EMetallSearchRequestDto {
  @ApiProperty({ type: [EMetallParsedLineDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => EMetallParsedLineDto)
  lines!: EMetallParsedLineDto[];

  @ApiPropertyOptional() @IsOptional() @IsString() region?: string;
}

export class EMetallOfferDto {
  @ApiPropertyOptional() @IsOptional() @IsString() id?: string;
  @ApiProperty() supplierName!: string;
  @ApiPropertyOptional() region?: string;
  @ApiPropertyOptional() price?: number;
  @ApiPropertyOptional() currency?: string;
  @ApiPropertyOptional() leadTimeDays?: number;
  @ApiPropertyOptional() inStock?: boolean;
  @ApiPropertyOptional() isAnalogue?: boolean;
  @ApiPropertyOptional() matchedLineIndex?: number;
  // Structured stock and logistics facts are optional; missing values stay unknown.
  @ApiPropertyOptional() @IsOptional() @IsString() warehouseId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() warehouseName?: string;
  @ApiPropertyOptional({ minimum: 0 }) @IsOptional() @Type(() => Number) @IsNumber() @Min(0) unitPricePerKg?: number;
  @ApiPropertyOptional({ minimum: 0 }) @IsOptional() @Type(() => Number) @IsNumber() @Min(0) stockKg?: number;
  @ApiPropertyOptional({ enum: ['CONFIRMED', 'ESTIMATED', 'PARTIAL', 'UNKNOWN'] }) @IsOptional() @IsIn(['CONFIRMED', 'ESTIMATED', 'PARTIAL', 'UNKNOWN']) stockConfidence?: 'CONFIRMED' | 'ESTIMATED' | 'PARTIAL' | 'UNKNOWN';
  @ApiPropertyOptional({ enum: ['EXACT', 'ANALOGUE', 'INCOMPATIBLE'] }) @IsOptional() @IsIn(['EXACT', 'ANALOGUE', 'INCOMPATIBLE']) technicalMatch?: 'EXACT' | 'ANALOGUE' | 'INCOMPATIBLE';
  @ApiPropertyOptional() @IsOptional() @IsBoolean() analogueApproved?: boolean;
  @ApiPropertyOptional({ minimum: 0, nullable: true }) @IsOptional() @Type(() => Number) @IsNumber() @Min(0) freightPerTrip?: number | null;
  @ApiPropertyOptional({ enum: ['CONFIRMED', 'ESTIMATED', 'PARTIAL', 'UNKNOWN'] }) @IsOptional() @IsIn(['CONFIRMED', 'ESTIMATED', 'PARTIAL', 'UNKNOWN']) freightConfidence?: 'CONFIRMED' | 'ESTIMATED' | 'PARTIAL' | 'UNKNOWN';
  @ApiPropertyOptional({ minimum: 0 }) @IsOptional() @Type(() => Number) @IsNumber() @Min(0) truckCapacityKg?: number;
  @ApiPropertyOptional({ minimum: 0, nullable: true }) @IsOptional() @Type(() => Number) @IsNumber() @Min(0) handlingCost?: number | null;
  @ApiPropertyOptional({ enum: ['CONFIRMED', 'ESTIMATED', 'PARTIAL', 'UNKNOWN'] }) @IsOptional() @IsIn(['CONFIRMED', 'ESTIMATED', 'PARTIAL', 'UNKNOWN']) handlingConfidence?: 'CONFIRMED' | 'ESTIMATED' | 'PARTIAL' | 'UNKNOWN';
}

export class EMetallSearchResultDto {
  @ApiProperty({ type: [EMetallOfferDto] }) offers!: EMetallOfferDto[];
  @ApiProperty() status!: 'OK' | 'NOT_CONFIGURED' | 'ERROR';
  @ApiPropertyOptional() jobId?: string;
}

export class EMetallStatusDto {
  @ApiProperty() enabled!: boolean;
  @ApiProperty() configured!: boolean;
  @ApiPropertyOptional() baseUrl?: string;
}

export class EMetallWebhookPayloadDto {
  @ApiProperty() @IsString() jobId!: string;
  @ApiProperty() @IsString() jobType!: 'filter' | 'parse' | 'search';
  @ApiProperty() @IsUUID() tenantId!: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() organizationId?: string;
  @ApiProperty() @IsBoolean() success!: boolean;
  @ApiPropertyOptional() result?: Record<string, unknown>;
  @ApiPropertyOptional() error?: string;
}
