import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { ApiClient } from '@app/core/api/api-client.service';

import { ConversionsApiService } from './conversions-api.service';

describe('ConversionsApiService', () => {
  let post: jest.Mock;
  let service: ConversionsApiService;

  beforeEach(() => {
    post = jest.fn(() => of({ jobId: 'job-1' }));
    TestBed.configureTestingModule({
      providers: [{ provide: ApiClient, useValue: { post, get: jest.fn() } }],
    });
    service = TestBed.inject(ConversionsApiService);
  });

  const sentForm = (): FormData => post.mock.calls[0][1] as FormData;
  const photo = new Blob(['x'], { type: 'image/jpeg' });

  it('sends the chosen bead line for fuse beads', () => {
    service
      .create('proj-1', photo, {
        targetType: 'fuse_bead',
        width: 29,
        height: 29,
        colorCount: 12,
        beadCatalogueId: 'hama-midi',
      })
      .subscribe();

    expect(post).toHaveBeenCalledWith('/conversions', expect.any(FormData));
    expect(sentForm().get('beadCatalogueId')).toBe('hama-midi');
    expect(sentForm().get('targetType')).toBe('fuse_bead');
    expect(sentForm().get('projectId')).toBe('proj-1');
  });

  it('sends the bead line to the advisor too', () => {
    service
      .analyze(photo, {
        targetType: 'fuse_bead',
        width: 29,
        height: 29,
        colorCount: 12,
        beadCatalogueId: 'artkal-c',
      })
      .subscribe();

    expect(sentForm().get('beadCatalogueId')).toBe('artkal-c');
  });

  it('sends every setting that is given, and leaves out the ones that are not', () => {
    service
      .create('proj-1', photo, {
        targetType: 'cross_stitch',
        width: 80,
        height: 60,
        colorCount: 30,
        enhance: true,
        cleanup: false,
        dither: 'light',
      })
      .subscribe();

    const form = sentForm();
    expect(form.get('width')).toBe('80');
    expect(form.get('enhance')).toBe('true');
    expect(form.get('cleanup')).toBe('false');
    expect(form.get('dither')).toBe('light');
    expect(form.has('beadCatalogueId')).toBe(false);
  });
});
