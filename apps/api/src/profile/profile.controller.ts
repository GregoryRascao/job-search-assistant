import { Body, Controller, Get, Put } from '@nestjs/common';
import { ProfileService } from './profile.service';

@Controller()
export class ProfileController {
  constructor(private readonly profiles: ProfileService) {}

  @Get('health') health() { return { status: 'ok', service: 'job-search-assistant-api', timestamp: new Date().toISOString() }; }
  @Get('profile') getProfile() { return this.profiles.getProfile(); }
  @Get('profiles') getTargetProfiles() { return this.profiles.getTargetProfiles(); }
  @Put('profile') updateProfile(@Body() body: any) { return this.profiles.updateProfile(body); }
}
