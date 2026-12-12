import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Countdown } from './countdown';

@Component({
  standalone: true,
  imports: [Countdown],
  template: `<sc-countdown
    [target]="target()"
    [offsetMs]="offset()"
    (reached)="hits = hits + 1"
  />`,
})
class Host {
  readonly target = signal(new Date(Date.parse('2026-12-10T12:00:10Z')).toISOString());
  readonly offset = signal(0);
  hits = 0;
}

describe('Countdown', () => {
  beforeEach(() => jest.useFakeTimers({ now: Date.parse('2026-12-10T12:00:00Z') }));
  afterEach(() => jest.useRealTimers());

  it('ticks down every second and emits once when it reaches zero', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const timer = () => fixture.nativeElement.querySelector('[role="timer"]') as HTMLElement;
    expect(timer().textContent?.trim()).toBe('10s');
    expect(timer().getAttribute('aria-label')).toBe('Time left: 10s');

    jest.advanceTimersByTime(4000);
    fixture.detectChanges();
    expect(timer().textContent?.trim()).toBe('6s');

    jest.advanceTimersByTime(7000);
    fixture.detectChanges();
    expect(timer().textContent?.trim()).toBe('now');
    expect(fixture.componentInstance.hits).toBe(1);
    jest.advanceTimersByTime(3000);
    fixture.detectChanges();
    expect(fixture.componentInstance.hits).toBe(1);
  });

  it('follows the server clock when it runs ahead', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.offset.set(5000);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent.trim()).toBe('5s');
  });
});
