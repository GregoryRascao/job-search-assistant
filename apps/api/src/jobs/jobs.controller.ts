import { Body, Controller, Delete, Get, Param, Post, Query } from '@nestjs/common';
import { JobsService } from './jobs.service';
import { CreateJobDto, ForemSearchDto, ImportJobsDto, PreviewFeedDto, PreviewJobDto } from './jobs.dto';
import { JobPreviewService } from './job-preview.service';
import { JobFeedService } from './job-feed.service';
import { JobForemService } from './job-forem.service';

@Controller('jobs')
export class JobsController {
  constructor(private readonly jobs: JobsService, private readonly previewer: JobPreviewService, private readonly feeds: JobFeedService, private readonly forem: JobForemService) {}

  @Get() list(@Query('q') q?: string, @Query('profileId') profileId?: string, @Query('priority') priority?: string) {
    return this.jobs.list({ q, profileId, priority });
  }

  @Post('preview') preview(@Body() body: PreviewJobDto) { return this.previewer.preview(body); }
  @Post('feed-preview') previewFeed(@Body() body: PreviewFeedDto) { return this.feeds.preview(body.feedUrl); }
  @Post('forem-search') searchForem(@Body() body: ForemSearchDto) { return this.forem.search(body); }
  @Post() create(@Body() body: CreateJobDto) { return this.jobs.create(body); }
  @Post('import') importMany(@Body() body: ImportJobsDto) { return this.jobs.importMany(body.jobs || []); }
  @Get(':id') getOne(@Param('id') id: string) { return this.jobs.getById(id); }
  @Post(':id/draft') prepareDraft(@Param('id') id: string, @Body() body: { profileId?: string }) { return this.jobs.prepareDraft(id, body?.profileId || 'nodejs-backend-medior'); }
  @Delete(':id') delete(@Param('id') id: string) { return this.jobs.delete(id); }
}
