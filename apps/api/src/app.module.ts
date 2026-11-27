import { Module } from '@nestjs/common';
import { DatabaseService } from './database/database.service';
import { ProfileController } from './profile/profile.controller';
import { ProfileService } from './profile/profile.service';
import { JobsController } from './jobs/jobs.controller';
import { JobsService } from './jobs/jobs.service';
import { JobPreviewService } from './jobs/job-preview.service';
import { JobFeedService } from './jobs/job-feed.service';
import { JobForemService } from './jobs/job-forem.service';
import { SavedSearchesController } from './jobs/saved-searches.controller';
import { SavedSearchesService } from './jobs/saved-searches.service';
import { ApplicationsController } from './applications/applications.controller';
import { ApplicationsService } from './applications/applications.service';

@Module({
  controllers: [ProfileController, JobsController, ApplicationsController, SavedSearchesController],
  providers: [DatabaseService, ProfileService, JobsService, ApplicationsService, JobPreviewService, JobFeedService, JobForemService, SavedSearchesService],
})
export class AppModule {}
