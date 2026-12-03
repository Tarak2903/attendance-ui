import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { ApplicationConfig, inject, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withHashLocation } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { routes } from './app.routes';
import { authInterceptor } from './core/auth.interceptor';
import { AuthService } from './core/auth.service';
import { ConfigService } from './core/config.service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // Hash routing: S3 static website hosting has no server-side rewrite, so deep links and
    // page reloads (e.g. /#/history) keep working without custom error documents.
    provideRouter(routes, withHashLocation()),
    provideHttpClient(withInterceptors([authInterceptor])),
    provideAppInitializer(async () => {
      // inject() only works synchronously: grab everything before the first await (else NG0203).
      const config = inject(ConfigService);
      const auth = inject(AuthService);
      await config.load();
      // After a page reload, restore the session from the refresh token (if any).
      await firstValueFrom(auth.restoreSession());
    }),
  ],
};
