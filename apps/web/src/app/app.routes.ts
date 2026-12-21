import type { Routes } from '@angular/router';

import { authGuard } from '@app/core/auth/auth.guard';
import { moderatorGuard } from '@app/core/auth/moderator.guard';
import { unsavedChangesGuard } from '@app/features/editor/unsaved-changes.guard';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    title: 'Hobbygrid',
    loadComponent: () => import('@app/features/home/home.component').then((m) => m.HomeComponent),
  },
  {
    path: 'sign-in',
    title: 'Sign in · Hobbygrid',
    loadComponent: () =>
      import('@app/features/auth/sign-in.component').then((m) => m.SignInComponent),
  },
  {
    path: 'register',
    title: 'Create account · Hobbygrid',
    loadComponent: () =>
      import('@app/features/auth/register.component').then((m) => m.RegisterComponent),
  },
  {
    path: 'projects',
    title: 'Projects · Hobbygrid',
    canActivate: [authGuard],
    loadComponent: () =>
      import('@app/features/projects/projects-list.component').then((m) => m.ProjectsListComponent),
  },
  {
    path: 'projects/new-3d',
    title: 'New 3D bead project · Hobbygrid',
    canActivate: [authGuard],
    loadComponent: () =>
      import('@app/features/bead-3d/new-bead-3d-project.component').then(
        (m) => m.NewBead3dProjectComponent,
      ),
  },
  {
    path: 'projects/:id/3d',
    title: '3D bead project · Hobbygrid',
    canActivate: [authGuard],
    loadComponent: () =>
      import('@app/features/bead-3d/bead-3d-project.component').then(
        (m) => m.Bead3dProjectComponent,
      ),
  },
  {
    path: 'projects/:id/3d/guide',
    title: 'Assembly guide · Hobbygrid',
    canActivate: [authGuard],
    loadComponent: () =>
      import('@app/features/bead-3d/assembly-guide.component').then(
        (m) => m.AssemblyGuideComponent,
      ),
  },
  {
    path: 'templates',
    title: 'Templates · Hobbygrid',
    loadComponent: () =>
      import('@app/features/templates/templates.component').then((m) => m.TemplatesComponent),
  },
  {
    path: 'tools',
    title: 'Calculators · Hobbygrid',
    loadComponent: () =>
      import('@app/features/tools/tools.component').then((m) => m.ToolsComponent),
  },
  {
    path: 'threads',
    title: 'My stash · Hobbygrid',
    loadComponent: () =>
      import('@app/features/stash/stash.component').then((m) => m.StashComponent),
  },
  {
    path: 'shopping',
    title: 'Shopping list · Hobbygrid',
    canActivate: [authGuard],
    loadComponent: () =>
      import('@app/features/shopping/shopping.component').then((m) => m.ShoppingComponent),
  },
  {
    path: 'palettes',
    title: 'DMC colors · Hobbygrid',
    loadComponent: () =>
      import('@app/features/palettes/dmc-browse.component').then((m) => m.DmcBrowseComponent),
  },
  {
    path: 'my-palettes',
    title: 'My palettes · Hobbygrid',
    canActivate: [authGuard],
    loadComponent: () =>
      import('@app/features/palettes/my-palettes.component').then((m) => m.MyPalettesComponent),
  },
  {
    path: 'my-colours',
    title: 'My colours · Hobbygrid',
    canActivate: [authGuard],
    loadComponent: () =>
      import('@app/features/color-sets/my-colours.component').then((m) => m.MyColoursComponent),
  },
  {
    path: 'editor/:id',
    title: 'Editor · Hobbygrid',
    canActivate: [authGuard],
    canDeactivate: [unsavedChangesGuard],
    loadComponent: () =>
      import('@app/features/editor/editor.component').then((m) => m.EditorComponent),
  },
  {
    path: 'converter/:projectId',
    title: 'Convert an image · Hobbygrid',
    canActivate: [authGuard],
    loadComponent: () =>
      import('@app/features/converter/converter-page').then((m) => m.ConverterPage),
  },
  {
    path: 'patterns/:id/labels',
    title: 'Colour labels · Hobbygrid',
    canActivate: [authGuard],
    loadComponent: () =>
      import('@app/features/colour-labels/colour-labels.component').then(
        (m) => m.ColourLabelsComponent,
      ),
  },
  {
    path: 'patterns/:id/follow',
    title: 'Follow row by row · Hobbygrid',
    canActivate: [authGuard],
    loadComponent: () =>
      import('@app/features/follow/follow.component').then((m) => m.FollowComponent),
  },
  {
    path: 'patterns/:id',
    title: 'Pattern · Hobbygrid',
    canActivate: [authGuard],
    loadComponent: () =>
      import('@app/features/pattern-view/pattern-view.component').then(
        (m) => m.PatternViewComponent,
      ),
  },
  {
    path: 'gallery',
    title: 'Gallery · Hobbygrid',
    loadComponent: () =>
      import('@app/features/gallery/gallery.component').then((m) => m.GalleryComponent),
  },
  {
    path: 'challenges',
    title: 'Challenges · Hobbygrid',
    loadComponent: () =>
      import('@app/features/challenges/challenges-list.component').then(
        (m) => m.ChallengesListComponent,
      ),
  },
  {
    path: 'challenges/new',
    title: 'New challenge · Hobbygrid',
    canActivate: [moderatorGuard],
    loadComponent: () =>
      import('@app/features/challenges/challenge-form.component').then(
        (m) => m.ChallengeFormComponent,
      ),
  },
  {
    path: 'challenges/:id',
    title: 'Challenge · Hobbygrid',
    loadComponent: () =>
      import('@app/features/challenges/challenge-detail.component').then(
        (m) => m.ChallengeDetailComponent,
      ),
  },
  {
    path: 'challenges/:id/edit',
    title: 'Edit challenge · Hobbygrid',
    canActivate: [moderatorGuard],
    loadComponent: () =>
      import('@app/features/challenges/challenge-form.component').then(
        (m) => m.ChallengeFormComponent,
      ),
  },
  {
    path: 'sals',
    title: 'Stitch-alongs · Hobbygrid',
    loadComponent: () =>
      import('@app/features/sals/sals-list.component').then((m) => m.SalsListComponent),
  },
  {
    path: 'sals/new',
    title: 'Host a stitch-along · Hobbygrid',
    canActivate: [authGuard],
    loadComponent: () =>
      import('@app/features/sals/sal-create.component').then((m) => m.SalCreateComponent),
  },
  {
    path: 'sals/:id',
    title: 'Stitch-along · Hobbygrid',
    loadComponent: () =>
      import('@app/features/sals/sal-detail.component').then((m) => m.SalDetailComponent),
  },
  {
    // Public page for a pattern shared by link; the component sets its own title and description.
    path: 'p/:token',
    title: 'Shared pattern · Hobbygrid',
    loadComponent: () =>
      import('@app/features/shared-pattern/shared-pattern.component').then(
        (m) => m.SharedPatternComponent,
      ),
  },
  {
    path: 'moderation',
    title: 'Moderation · Hobbygrid',
    canActivate: [moderatorGuard],
    loadComponent: () =>
      import('@app/features/moderation/moderation.component').then((m) => m.ModerationComponent),
  },
  {
    path: 'help',
    title: 'Help · Hobbygrid',
    loadComponent: () => import('@app/features/help/help.component').then((m) => m.HelpComponent),
  },
  {
    path: 'settings',
    title: 'Settings · Hobbygrid',
    loadComponent: () =>
      import('@app/features/settings/settings.component').then((m) => m.SettingsComponent),
  },
  {
    path: '**',
    title: 'Not found · Hobbygrid',
    loadComponent: () =>
      import('@app/features/not-found/not-found.component').then((m) => m.NotFoundComponent),
  },
];
