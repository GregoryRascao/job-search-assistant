import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';

const PROFILE_IDS = ['nodejs-backend-medior', 'fullstack-medior', 'java-junior-internship'];
const AREAS = ['brussels', 'wallonia', 'belgium'];
const INTERVALS = [6, 12, 24, 48, 72];

export class CreateSavedSearchDto {
  @IsString() @MaxLength(120) name: string;
  @IsOptional() @IsString() @MaxLength(160) query?: string;
  @IsIn(AREAS) area: 'brussels' | 'wallonia' | 'belgium';
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(3) @IsIn(PROFILE_IDS, { each: true }) profileIds: string[];
  @Type(() => Number) @IsInt() @IsIn(INTERVALS) intervalHours: number;
  @IsOptional() @IsBoolean() enabled?: boolean;
}

export class UpdateSavedSearchDto {
  @IsOptional() @IsString() @MaxLength(120) name?: string;
  @IsOptional() @IsIn(AREAS) area?: 'brussels' | 'wallonia' | 'belgium';
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(3) @IsIn(PROFILE_IDS, { each: true }) profileIds?: string[];
  @IsOptional() @IsString() @MaxLength(160) query?: string;
  @IsOptional() @Type(() => Number) @IsInt() @IsIn(INTERVALS) intervalHours?: number;
  @IsOptional() @IsBoolean() enabled?: boolean;
}

export class SavedSearchSelectionDto {
  @IsOptional() @IsArray() @ArrayMaxSize(100) @IsString({ each: true }) sourceUrls?: string[];
}
