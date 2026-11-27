import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { SavedSearchesService } from './saved-searches.service';
import { CreateSavedSearchDto, SavedSearchSelectionDto, UpdateSavedSearchDto } from './saved-searches.dto';

@Controller('saved-searches')
export class SavedSearchesController {
  constructor(private readonly savedSearches: SavedSearchesService) {}

  @Get() list() { return this.savedSearches.list(); }
  @Get('digest') digest() { return this.savedSearches.digest(); }
  @Post('digest/mark-reviewed') markDigestReviewed() { return this.savedSearches.markDigestReviewed(); }
  @Post() create(@Body() body: CreateSavedSearchDto) { return this.savedSearches.create(body); }
  @Get(':id/results') results(@Param('id') id: string) { return this.savedSearches.getResults(id); }
  @Post(':id/run') run(@Param('id') id: string) { return this.savedSearches.runNow(id); }
  @Post(':id/mark-reviewed') markReviewed(@Param('id') id: string, @Body() body: SavedSearchSelectionDto) { return this.savedSearches.markReviewed(id, body?.sourceUrls); }
  @Post(':id/import') importResults(@Param('id') id: string, @Body() body: SavedSearchSelectionDto) { return this.savedSearches.importResults(id, body?.sourceUrls || []); }
  @Patch(':id') update(@Param('id') id: string, @Body() body: UpdateSavedSearchDto) { return this.savedSearches.update(id, body); }
  @Delete(':id') remove(@Param('id') id: string) { return this.savedSearches.remove(id); }
}
