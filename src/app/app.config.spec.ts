import { ApplicationInitStatus } from '@angular/core';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { appConfig } from './app.config';
import { AuthService } from './core/auth.service';
import { ConfigService } from './core/config.service';

/**
 * Runs the real startup initializer. A previous version called inject() after an await and crashed
 * the whole app (blank page, NG0203) while every other unit test still passed.
 */
describe('app startup initializer', () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ apiBaseUrl: 'https://api.example.test/dev/', environment: 'dev' }),
      }),
    );
    TestBed.configureTestingModule({ providers: [...appConfig.providers, provideHttpClientTesting()] });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('loads config.json (trailing slash trimmed) and starts signed out', async () => {
    await TestBed.inject(ApplicationInitStatus).donePromise;
    expect(TestBed.inject(ConfigService).apiBaseUrl).toBe('https://api.example.test/dev');
    expect(TestBed.inject(AuthService).isAuthenticated()).toBe(false);
  });
});
