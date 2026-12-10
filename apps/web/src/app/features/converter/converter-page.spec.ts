import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { of } from 'rxjs';

import { BeginnerModeStore } from '@app/core/beginner/beginner-mode.store';
import { ConversionsApiService } from '@app/data-access/conversions-api.service';

import { ConverterPage } from './converter-page';

describe('ConverterPage', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [ConverterPage],
      providers: [
        {
          provide: ConversionsApiService,
          useValue: { visionAdviceStatus: () => of({ enabled: false }) },
        },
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
