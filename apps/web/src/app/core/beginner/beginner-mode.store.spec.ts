import { TestBed } from '@angular/core/testing';

import { BEGINNER_MODE_KEY, BeginnerModeStore } from './beginner-mode.store';

describe('BeginnerModeStore', () => {
  beforeEach(() => localStorage.clear());

  const create = () => TestBed.runInInjectionContext(() => new BeginnerModeStore());

  it('is off until switched on', () => {
    expect(create().enabled()).toBe(false);
  });

  it('remembers the choice in this browser', () => {
    const store = create();
    store.set(true);
    expect(localStorage.getItem(BEGINNER_MODE_KEY)).toBe('true');
    expect(create().enabled()).toBe(true);

    store.toggle();
    expect(store.enabled()).toBe(false);
    expect(create().enabled()).toBe(false);
  });

  it('ignores anything stored that is not exactly true', () => {
    localStorage.setItem(BEGINNER_MODE_KEY, '"yes"');
    expect(create().enabled()).toBe(false);
    localStorage.setItem(BEGINNER_MODE_KEY, '{broken');
    expect(create().enabled()).toBe(false);
  });

  it('keeps working when storage is blocked', () => {
    const setItem = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const store = create();
    store.set(true);
    expect(store.enabled()).toBe(true);
    setItem.mockRestore();
  });
});
