import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length } from 'class-validator';

export class Metal100BuyerRequestParseDto {
  @ApiProperty({ description: 'Original buyer request text from Metal100' })
  @IsString()
  @Length(1, 50000)
  rawText!: string;
}
