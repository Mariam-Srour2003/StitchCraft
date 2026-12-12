import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { of } from 'rxjs';

import { BeginnerModeStore } from '@app/core/beginner/beginner-mode.store';
import { ColorSetsApiService } from '@app/data-access/color-sets-api.service';
import { ConversionsApiService } from '@app/data-access/conversions-api.service';

import { ConverterPage } from './converter-page';

// The live preview's worker (#32) is created with import.meta, which Jest can't load.
jest.mock('./live-preview/create-preview-worker', () => ({ createPreviewWorker: () => null }));

describe('ConverterPage', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [ConverterPage],
      providers: [
        {
          provide: ConversionsApiService,
          useValue: {
            visionAdviceStatus: () => of({ enabled: false }),
            textDesignStatus: () => of({ enabled: false }),
          },
        },
        { provide: ColorSetsApiService, useValue: { list: () => of([]) } },
        { provide: Router, useValue: { navigate: jest.fn() } },
      ],
    }).compileComponents();
  });

  function render() {
    const fixture = TestBed.createComponent(ConverterPage);
    fixture.componentRef.setInput('projectId', 'proj-1');
    fixture.detectChanges();
    return fixture;
  }

  it('shows the full converter normally', () => {
    const el = render().nativeElement as HTMLElement;
    expect(el.querySelector('sc-converter')).not.toBeNull();
    expect(el.querySelector('sc-beginner-converter')).toBeNull();
  });

  it('shows the guided flow in beginner mode, and all options on request', () => {
    TestBed.inject(BeginnerModeStore).set(true);
    const fixture = render();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('sc-beginner-converter')).not.toBeNull();

    const showAll = Array.from(el.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Show all options',
    )!;
    showAll.click();
    fixture.detectChanges();
    expect(el.querySelector('sc-converter')).not.toBeNull();
    expect(el.querySelector('sc-beginner-converter')).toBeNull();
  });
});
