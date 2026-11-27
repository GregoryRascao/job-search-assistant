import { Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

@Injectable()
export class ProfileService {
  constructor(private readonly database: DatabaseService) {}

  getProfile() {
    const row = this.database.db.prepare(`SELECT profile_json FROM candidate_profile WHERE id = 'candidate'`).get() as any;
    if (!row) throw new NotFoundException('Profil candidat introuvable.');
    return JSON.parse(row.profile_json);
  }

  getTargetProfiles() {
    return this.database.db.prepare(`SELECT id, label, priority, profile_json FROM target_profiles WHERE active = 1 ORDER BY priority`).all().map((row: any) => ({
      id: row.id,
      label: row.label,
      priority: row.priority,
      ...JSON.parse(row.profile_json),
    }));
  }

  updateProfile(input: any) {
    const current = this.getProfile();
    const next = { ...current, ...input, profile: { ...current.profile, ...(input.profile || {}) } };
    const p = next.profile;
    this.database.db.prepare(`
      UPDATE candidate_profile SET full_name = ?, email = ?, phone = ?, city = ?, country = ?, profile_json = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = 'candidate'
    `).run(p.fullName, p.contact?.email ?? null, p.contact?.phone ?? null, p.contact?.city ?? null, p.contact?.country ?? null, JSON.stringify(next));
    return next;
  }
}
