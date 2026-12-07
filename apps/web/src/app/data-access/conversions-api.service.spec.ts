import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { ConversionsApiService } from './conversions-api.service';

describe('ConversionsApiService form fields', () => {
  let api: ConversionsApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(ConversionsApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const params = { targetType: 'fuse_bead' as const, width: 30, height: 20, colorCount: 12 };

  it('sends the colour set and bead line with a conversion', () => {
    api
      .create(
        'proj-1',
        new Blob(['x']),
        { ...params, beadCatalogueId: 'hama-midi', colorSetId: 'set-1' },
        'a.png',
      )
      .subscribe();
    const req = http.expectOne('/api/conversions');
    const body = req.request.body as FormData;
    expect(body.get('colorSetId')).toBe('set-1');
    expect(body.get('beadCatalogueId')).toBe('hama-midi');
    expect(body.get('projectId')).toBe('proj-1');
    req.flush({ jobId: 'j' });
  });

  it('sends the colour set to the advisor too, and leaves it out when none is chosen', () => {
    api.analyze(new Blob(['x']), { ...params, colorSetId: 'set-1' }).subscribe();
    const withSet = http.expectOne('/api/conversions/analyze');
    expect((withSet.request.body as FormData).get('colorSetId')).toBe('set-1');
    withSet.flush({});

    api.analyze(new Blob(['x']), params).subscribe();
    const without = http.expectOne('/api/conversions/analyze');
    expect((without.request.body as FormData).has('colorSetId')).toBe(false);
    without.flush({});
  });
});
