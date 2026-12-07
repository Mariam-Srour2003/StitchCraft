import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { ApiClient } from '@app/core/api/api-client.service';

import { ConversionsApiService } from './conversions-api.service';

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
