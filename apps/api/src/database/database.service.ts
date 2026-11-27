import { Injectable, OnModuleDestroy } from '@nestjs/common';
import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import profileSeed from '../data/profile.seed.json';

@Injectable()
export class DatabaseService implements OnModuleDestroy {
  readonly db: InstanceType<typeof Database>;

  constructor() {
    const dbPath = resolve(process.cwd(), process.env.DATABASE_PATH || 'data/jobs.sqlite');
    mkdirSync(dirname(dbPath), { recursive: true });
    this.db = new Database(dbPath);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');
    this.initializeSchema();
    this.seedProfile();
    console.log(`SQLite database: ${dbPath}`);
  }

  private initializeSchema() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS candidate_profile (
        id TEXT PRIMARY KEY,
        full_name TEXT NOT NULL,
        email TEXT,
        phone TEXT,
        city TEXT,
        country TEXT,
        profile_json TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS target_profiles (
        id TEXT PRIMARY KEY,
        label TEXT NOT NULL,
        priority INTEGER NOT NULL DEFAULT 99,
        profile_json TEXT NOT NULL,
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS job_offers (
        id TEXT PRIMARY KEY,
        source_name TEXT NOT NULL DEFAULT 'manual',
        source_offer_id TEXT,
        source_url TEXT NOT NULL,
        canonical_url TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        company TEXT,
        location_text TEXT,
        country TEXT DEFAULT 'Belgique',
        work_mode TEXT NOT NULL DEFAULT 'unknown',
        employment_type TEXT NOT NULL DEFAULT 'unknown',
        seniority TEXT NOT NULL DEFAULT 'unknown',
        description TEXT NOT NULL DEFAULT '',
        published_at TEXT,
        source_status TEXT NOT NULL DEFAULT 'unknown',
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_jobs_created ON job_offers(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_jobs_title ON job_offers(title);
      CREATE TABLE IF NOT EXISTS applications (
        id TEXT PRIMARY KEY,
        job_id TEXT NOT NULL REFERENCES job_offers(id) ON DELETE CASCADE,
        target_profile_id TEXT NOT NULL REFERENCES target_profiles(id) ON DELETE CASCADE,
        status TEXT NOT NULL DEFAULT 'to_review',
        applied_at TEXT,
        follow_up_at TEXT,
        notes TEXT,
        cover_letter TEXT,
        cv_recommendations TEXT,
        application_analysis TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(job_id, target_profile_id)
      );
      CREATE INDEX IF NOT EXISTS idx_applications_status ON applications(status);
      CREATE TABLE IF NOT EXISTS saved_searches (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        query TEXT NOT NULL DEFAULT '',
        area TEXT NOT NULL DEFAULT 'brussels',
        profile_ids_json TEXT NOT NULL,
        interval_hours INTEGER NOT NULL DEFAULT 24,
        enabled INTEGER NOT NULL DEFAULT 1,
        last_run_at TEXT,
        next_run_at TEXT,
        last_total_count INTEGER NOT NULL DEFAULT 0,
        last_new_count INTEGER NOT NULL DEFAULT 0,
        last_error TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_saved_searches_due ON saved_searches(enabled, next_run_at);
      CREATE TABLE IF NOT EXISTS saved_search_runs (
        id TEXT PRIMARY KEY,
        saved_search_id TEXT NOT NULL REFERENCES saved_searches(id) ON DELETE CASCADE,
        status TEXT NOT NULL DEFAULT 'running',
        total_count INTEGER NOT NULL DEFAULT 0,
        new_count INTEGER NOT NULL DEFAULT 0,
        started_at TEXT NOT NULL,
        finished_at TEXT,
        error TEXT,
        summary_json TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_saved_search_runs_search ON saved_search_runs(saved_search_id, started_at DESC);
      CREATE TABLE IF NOT EXISTS saved_search_results (
        id TEXT PRIMARY KEY,
        saved_search_id TEXT NOT NULL REFERENCES saved_searches(id) ON DELETE CASCADE,
        source_url TEXT NOT NULL,
        canonical_url TEXT NOT NULL,
        title TEXT NOT NULL,
        company TEXT,
        location_text TEXT,
        published_at TEXT,
        relevance_score INTEGER,
        unreviewed INTEGER NOT NULL DEFAULT 1,
        item_json TEXT NOT NULL,
        first_seen_at TEXT NOT NULL,
        last_seen_at TEXT NOT NULL,
        last_seen_run_id TEXT,
        UNIQUE(saved_search_id, canonical_url)
      );
      CREATE INDEX IF NOT EXISTS idx_saved_search_results_review ON saved_search_results(saved_search_id, unreviewed, first_seen_at DESC);
    `);
    // Additive migration for databases created by earlier MVP versions.
    const applicationColumns = this.db.pragma('table_info(applications)') as Array<{ name: string }>;
    if (!applicationColumns.some(column => column.name === 'application_analysis')) {
      this.db.exec('ALTER TABLE applications ADD COLUMN application_analysis TEXT');
    }
  }

  private seedProfile() {
    const profile = profileSeed as any;
    const p = profile.profile;
    this.db.prepare(`
      INSERT OR IGNORE INTO candidate_profile (id, full_name, email, phone, city, country, profile_json)
      VALUES ('candidate', @fullName, @email, @phone, @city, @country, @profileJson)
    `).run({
      fullName: p.fullName,
      email: p.contact.email,
      phone: p.contact.phone,
      city: p.contact.city,
      country: p.contact.country,
      profileJson: JSON.stringify(profile),
    });

    const insertTarget = this.db.prepare(`
      INSERT OR IGNORE INTO target_profiles (id, label, priority, profile_json)
      VALUES (@id, @label, @priority, @profileJson)
    `);
    const tx = this.db.transaction(() => {
      for (const target of p.targetProfiles) {
        insertTarget.run({ id: target.id, label: target.label, priority: target.priority, profileJson: JSON.stringify(target) });
      }
    });
    tx();
  }

  onModuleDestroy() {
    this.db.close();
  }
}
