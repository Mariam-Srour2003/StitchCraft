import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { ApiClient } from '@app/core/api/api-client.service';

import { ConversionsApiService } from './conversions-api.service';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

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

  const params = {
    targetType: 'fuse_bead' as const,
    width: 16,
    height: 16,
    colorCount: 12,
    cleanup: true,
  };

  it('sends pixelArt as a form field when it is set', () => {
    service
      .create('proj-1', new Blob(['png']), { ...params, pixelArt: true }, 'sprite.png')
      .subscribe();
    expect(post.mock.calls[0][0]).toBe('/conversions');
    const form = sentForm();
    expect(form.get('pixelArt')).toBe('true');
    expect(form.get('width')).toBe('16');
    expect(form.get('projectId')).toBe('proj-1');
  });

  it('leaves pixelArt out when it is not set', () => {
    service.analyze(new Blob(['png']), params).subscribe();
    expect(post.mock.calls[0][0]).toBe('/conversions/analyze');
    expect(sentForm().has('pixelArt')).toBe(false);
    expect(sentForm().get('cleanup')).toBe('true');
  });
});

describe('#31 subject weighting', () => {
  describe('ConversionsApiService', () => {
    let post: jest.Mock;
    let service: ConversionsApiService;

    beforeEach(() => {
      post = jest.fn(() => of({}));
      TestBed.configureTestingModule({
        providers: [{ provide: ApiClient, useValue: { post, get: jest.fn() } }],
      });
      service = TestBed.inject(ConversionsApiService);
    });

    const sentForm = (): FormData => post.mock.calls[0][1] as FormData;
    const params = { targetType: 'cross_stitch' as const, width: 60, height: 40, colorCount: 24 };

    it('sends "focus colours on faces" as a form field when it is set', () => {
      service.analyze(new Blob(['x']), { ...params, subjectWeighting: false }).subscribe();
      expect(sentForm().get('subjectWeighting')).toBe('false');
    });

    it('leaves it out when unset, so the server applies the craft default', () => {
      service.create('proj-1', new Blob(['x']), params).subscribe();
      expect(sentForm().has('subjectWeighting')).toBe(false);
      expect(sentForm().get('projectId')).toBe('proj-1');
    });
  });
});

describe('#34 colour sets', () => {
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
});
