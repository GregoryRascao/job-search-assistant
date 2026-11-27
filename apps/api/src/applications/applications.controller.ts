import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApplicationsService } from './applications.service';

@Controller('applications')
export class ApplicationsController {
  constructor(private readonly applications: ApplicationsService) {}

  @Get() list(@Query('profileId') profileId?: string) { return this.applications.list(profileId); }
  @Put() upsert(@Body() body: any) { return this.applications.upsert(body); }
  @Patch(':id') update(@Param('id') id: string, @Body() body: any) { return this.applications.update(id, body); }
  @Delete(':id') remove(@Param('id') id: string) { return this.applications.remove(id); }
}
