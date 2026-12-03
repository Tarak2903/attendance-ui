import { Routes } from '@angular/router';
import { authGuard, guestGuard, pendingLoginGuard } from './core/guards';
import { DashboardPage } from './pages/dashboard';
import { HistoryPage } from './pages/history';
import { LoginPage } from './pages/login';
import { NewPasswordPage } from './pages/new-password';
import { SignupPage } from './pages/signup';
import { VerifyPage } from './pages/verify';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
  { path: 'login', component: LoginPage, canActivate: [guestGuard], title: 'Sign in' },
  { path: 'signup', component: SignupPage, canActivate: [guestGuard], title: 'Create account' },
  { path: 'new-password', component: NewPasswordPage, canActivate: [pendingLoginGuard], title: 'New password' },
  { path: 'verify', component: VerifyPage, canActivate: [pendingLoginGuard], title: 'Verify' },
  { path: 'dashboard', component: DashboardPage, canActivate: [authGuard], title: 'Dashboard' },
  { path: 'history', component: HistoryPage, canActivate: [authGuard], title: 'History' },
  { path: '**', redirectTo: 'dashboard' },
];
