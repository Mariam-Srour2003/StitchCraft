import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { ApiClient } from '@app/core/api/api-client.service';

import { ConversionsApiService } from './conversions-api.service';

describe('ConversionsApiService', () => {
  let service: ConversionsApiService;
  let post: jest.Mock;

  beforeEach(() => {
    post = jest.fn(() => of({ jobId: 'job-1' }));
    TestBed.configureTestingModule({ providers: [{ provide: ApiClient, useValue: { post } }] });
    service = TestBed.inject(ConversionsApiService);
  });

  const params = {
    targetType: 'fuse_bead' as const,
    width: 16,
    height: 16,
    colorCount: 12,
    cleanup: true,
  };
  const sentForm = (): FormData => post.mock.calls[0][1] as FormData;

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
