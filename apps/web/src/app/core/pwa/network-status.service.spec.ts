import { TestBed } from '@angular/core/testing';

import { NetworkStatus } from './network-status.service';

describe('NetworkStatus', () => {
  let onLine: jest.SpyInstance;

  beforeEach(() => {
    onLine = jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
  });
  afterEach(() => onLine.mockRestore());

  it('follows the browser going offline and back online', () => {
    const status = TestBed.inject(NetworkStatus);
    expect(status.online()).toBe(true);

    onLine.mockReturnValue(false);
    window.dispatchEvent(new Event('offline'));
    expect(status.online()).toBe(false);

    onLine.mockReturnValue(true);
    window.dispatchEvent(new Event('online'));
    expect(status.online()).toBe(true);
  });

  it('starts offline when the app opens without a connection', () => {
    onLine.mockReturnValue(false);
    expect(TestBed.inject(NetworkStatus).online()).toBe(false);
  });
});
