import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsInt, IsOptional, IsString, IsUrl, Max, MaxLength, Min, ValidateNested } from 'class-validator';

export class CreateJobDto {
  @IsOptional() @IsString() @MaxLength(100) sourceName?: string;
  @IsOptional() @IsString() @MaxLength(250) sourceOfferId?: string;
  @IsUrl({ require_protocol: true }) @MaxLength(2000) sourceUrl: string;
  @IsOptional() @IsUrl({ require_protocol: true }) @MaxLength(2000) canonicalUrl?: string;
  @IsString() @MaxLength(250) title: string;
  @IsOptional() @IsString() @MaxLength(250) company?: string;
  @IsOptional() @IsString() @MaxLength(250) locationText?: string;
  @IsOptional() @IsString() @MaxLength(100) country?: string;
  @IsOptional() @IsIn(['remote', 'hybrid', 'onsite', 'unknown']) workMode?: string;
  @IsOptional() @IsIn(['permanent', 'fixed_term', 'contract_mission', 'internship', 'unknown']) employmentType?: string;
  @IsOptional() @IsIn(['internship', 'junior', 'medior', 'senior', 'lead', 'unknown']) seniority?: string;
  @IsOptional() @IsString() @MaxLength(30000) description?: string;
  @IsOptional() @IsString() @MaxLength(80) publishedAt?: string;
}

export class ImportJobsDto {
  @IsArray() @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => CreateJobDto)
  jobs: CreateJobDto[];
}


export class PreviewJobDto {
  @IsUrl({ require_protocol: true }) @MaxLength(2000) sourceUrl: string;
  @IsOptional() @IsIn(['url', 'description']) mode?: 'url' | 'description';
  @IsOptional() @IsString() @MaxLength(30000) description?: string;
}


export class PreviewFeedDto {
  @IsUrl({ require_protocol: true }) @MaxLength(2048) feedUrl: string;
}


export class ForemSearchDto {
  /** Optional extra terms; in multi-profile mode the backend adds profile-specific terms. */
  @IsOptional() @IsString() @MaxLength(160) query?: string;
  @IsOptional() @IsIn(['brussels', 'wallonia', 'belgium']) area?: 'brussels' | 'wallonia' | 'belgium';
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
  @IsOptional() @IsIn(['nodejs-backend-medior', 'fullstack-medior', 'java-junior-internship']) profileId?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(3) @IsIn(['nodejs-backend-medior', 'fullstack-medior', 'java-junior-internship'], { each: true }) profileIds?: string[];
}
