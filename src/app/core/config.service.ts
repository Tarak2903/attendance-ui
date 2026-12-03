import { Injectable } from '@angular/core';

export interface AppConfig {
  /** API Gateway stage URL, no trailing slash. */
  apiBaseUrl: string;
  environment: string;
}

/**
 * Runtime configuration, loaded from config.json before the app starts.
 * The same build is deployed to dev and prod; the pipeline only swaps config.json.
 */
@Injectable({ providedIn: 'root' })
export class ConfigService {
  private cfg: AppConfig | null = null;

  async load(): Promise<void> {
    const res = await fetch('config.json', { cache: 'no-store' });
    if (!res.ok) {
      throw new Error(`Could not load config.json (${res.status})`);
    }
    const raw = (await res.json()) as AppConfig;
    this.cfg = { ...raw, apiBaseUrl: raw.apiBaseUrl.replace(/\/+$/, '') };
  }

  get apiBaseUrl(): string {
    if (!this.cfg) {
      throw new Error('Config not loaded');
    }
    return this.cfg.apiBaseUrl;
  }

  get environment(): string {
    return this.cfg?.environment ?? '';
  }

  /** For tests. */
  set(cfg: AppConfig): void {
    this.cfg = cfg;
  }
}
