import {
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsNotEmpty,
  IsString,
  Matches,
  Min,
  Max,
  Length,
  MaxLength,
  MinLength,
  IsISO8601,
  IsArray,
  IsUUID,
  ArrayMinSize,
  ArrayMaxSize,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { PartialType } from '@nestjs/mapped-types';
import { MAX_COMBO_LEGS } from './shared-database';
import { AssetCategory, AssetVisibility, UserRoles, IAssetMetadata, MarketOutcome, ComboLegSpec } from './shared-types';

export class CreateUserDto {
  @IsString()
  @IsNotEmpty()
  @IsEmail()
  @MaxLength(100)
  readonly email: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(8)
  readonly password: string;
}

export class UpdateUserDto extends PartialType(CreateUserDto) {}

export class LoginUserDto {
  @IsString()
  @IsNotEmpty()
  @IsEmail()
  @MaxLength(100)
  readonly email: string;

  @IsString()
  @IsNotEmpty()
  readonly password: string;
}

export class ForgotPasswordDto {

  @IsString()
  @IsNotEmpty()
  @IsEmail()
  @MaxLength(100)
  readonly email: string;
}

export class ChangeUserRoleDto {
  @IsEnum(UserRoles)
  @IsNotEmpty()
  role: UserRoles;
}

export class ResetUserPasswordDto {
  @IsString()
  @IsNotEmpty()
  @MinLength(8)
  newPassword: string;
}

/**
 * Request DTO for uploading an asset.
 */
export interface UploadAssetDto {
  /** Asset category (e.g., 'characters', 'backgrounds') */
  category: AssetCategory;
  /** Sub-path within category (e.g., 'player/male/default') */
  subPath?: string;
  /** Original filename */
  filename: string;
  /** MIME type (e.g., 'image/png') */
  mimeType: string;
  /** File size in bytes */
  fileSize: number;
  /** Optional metadata */
  metadata?: Record<string, unknown>;
}

/**
 * Response DTO containing presigned upload URL.
 */
export interface PresignedUploadResponseDto {
  /** Unique asset identifier */
  assetId: string;
  /** Presigned PUT URL for direct upload */
  uploadUrl: string;
  /** Public/final access URL after upload */
  accessUrl: string;
  /** Asset key in bucket */
  assetKey: string;
  /** Expiration time of presigned URL (ISO 8601) */
  expiresAt: string;
}

/**
 * Response DTO for asset metadata queries.
 */
export interface AssetMetadataResponseDto extends Omit<IAssetMetadata, 'ownerId'> {
  /** Public access URL */
  url: string;
  /** Presigned URL (if private and requested) */
  presignedUrl?: string;
}

/**
 * Query parameters for listing assets.
 */
export interface ListAssetsQueryDto {
  /** Filter by category */
  category?: AssetCategory;
  /** Filter by sub-path prefix */
  subPath?: string;
  /** Filter by visibility */
  visibility?: AssetVisibility;
  /** Pagination: page number (default: 1) */
  page?: number;
  /** Pagination: items per page (default: 20, max: 100) */
  limit?: number;
  /** Sort field (createdAt, filename, fileSize) */
  sortBy?: 'createdAt' | 'filename' | 'fileSize';
  /** Sort order */
  sortOrder?: 'asc' | 'desc';
}

/**
 * Paginated response for asset listings.
 */
export interface PaginatedAssetsResponseDto {
  /** Array of asset metadata */
  items: AssetMetadataResponseDto[];
  /** Total count of matching assets */
  total: number;
  /** Current page number */
  page: number;
  /** Items per page */
  limit: number;
  /** Total pages */
  totalPages: number;
}

/**
 * Request DTO for generating presigned download URL.
 */
export interface PresignedDownloadRequestDto {
  /** Asset ID or key */
  assetId: string;
  /** Expiration in seconds (default: 3600) */
  expiresIn?: number;
}

/**
 * Response DTO with presigned download URL.
 */
export interface PresignedDownloadResponseDto {
  /** Presigned GET URL */
  downloadUrl: string;
  /** Expiration timestamp */
  expiresAt: string;
}

// ===================================================================
// SYSTEM CONFIG DTOS
// ===================================================================

export class UpsertSystemConfigDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  key: string;

  @IsString()
  @IsOptional()
  valueText?: string;

  @IsString()
  @IsOptional()
  @Matches(/^\d{1,22}(\.\d{1,6})?$/)
  valueNumeric?: string;

  @IsString()
  @IsOptional()
  @MaxLength(500)
  description?: string;
}

export class SystemConfigResponseDto {
  key: string;
  valueText?: string;
  valueNumeric?: string;
  description?: string;
  updatedBy?: string;
  updatedAt: Date;
}

/**
 * Payload for admin market creation. Mirrors the `CreateMarketData`
 * interface from @project/shared-types with validation decorators added.
 */
export class CreateMarketDto {
  @IsString()
  @Length(3, 200)
  title: string;

  @IsOptional()
  @IsString()
  @Length(0, 5000)
  description?: string;

  @IsOptional()
  @IsString()
  category?: string;

  @IsOptional()
  @IsString()
  resolutionSource?: string;

  @IsISO8601()
  expiresAt: string;

  @IsOptional()
  @IsString()
  liquidityParameterB?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  feeBasisPoints?: number;
}

export class TradeSharesDto {
  @IsIn(Object.values(MarketOutcome))
  outcome: MarketOutcome;

  /** Decimal string or number, e.g. "12.5" — must parse to a positive value */
  @IsString()
  quantity: string;
}

export class ResolveMarketDto {
  @IsIn(Object.values(MarketOutcome))
  outcome: MarketOutcome;
}

// ===================================================================
// COMBO (PARLAY) DTOS
// ===================================================================

/**
 * A single leg of a combo ticket. Each leg must reference a distinct
 * open binary market and the outcome selected on that market.
 */
export class ComboLegSpecDto implements ComboLegSpec {
  @IsUUID()
  marketId: string;

  @IsIn(Object.values(MarketOutcome))
  outcome: MarketOutcome;
}

/**
 * Request DTO for purchasing a combo (parlay) ticket across multiple
 * distinct binary markets. The stake is debited up-front; the ticket's
 * potential payout is stake / product-of-selected-prices.
 */
export class CreateComboDto {
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(MAX_COMBO_LEGS)
  @ValidateNested({ each: true })
  @Type(() => ComboLegSpecDto)
  legs: ComboLegSpecDto[];

  /** Decimal string, e.g. "10.50" — must parse to a positive value */
  @IsString()
  @Matches(/^\d+(\.\d{1,18})?$/, { message: 'stake must be a positive decimal string' })
  stake: string;
}

/**
 * Request DTO for selling back (cashing out) an open combo position.
 * Cash-out is only permitted while every leg remains unresolved.
 */
export class SellComboDto {
  /** Reserved for partial cash-outs in a future iteration; must be omitted/100 for now. */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  percent?: number;
}