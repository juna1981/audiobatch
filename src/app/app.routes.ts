import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: 'preparar',
    title: 'Preparar conversión · Conversor de audio',
    loadComponent: () => import('./features/prepare/prepare').then((m) => m.Prepare),
  },
  {
    path: 'convirtiendo',
    title: 'Convirtiendo · Conversor de audio',
    loadComponent: () => import('./features/converting/converting').then((m) => m.Converting),
  },
  {
    path: 'resumen',
    title: 'Resumen final · Conversor de audio',
    loadComponent: () => import('./features/summary/summary').then((m) => m.Summary),
  },
  { path: '**', redirectTo: 'preparar' },
];
