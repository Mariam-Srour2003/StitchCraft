import { TestBed } from '@angular/core/testing';

import { BeginnerModeStore } from '@app/core/beginner/beginner-mode.store';

import { BeginnerToggle } from './beginner-toggle';

describe('BeginnerToggle', () => {
  beforeEach(() => localStorage.clear());

  it('is a labelled switch that turns beginner mode on and off', () => {
    const fixture = TestBed.createComponent(BeginnerToggle);
    fixture.detectChanges();
    const button = (fixture.nativeElement as HTMLElement).querySelector('button')!;
    const store = TestBed.inject(BeginnerModeStore);

    expect(button.getAttribute('role')).toBe('switch');
    expect(button.textContent).toContain('Beginner mode');
    expect(button.getAttribute('aria-checked')).toBe('false');

    button.click();
    fixture.detectChanges();
    expect(store.enabled()).toBe(true);
    expect(button.getAttribute('aria-checked')).toBe('true');
  });
});
