import { TestBed } from '@angular/core/testing';

import {
  AppUpdatesService,
  IS_PRODUCTION_BUILD,
  RELOAD_PAGE,
  SERVICE_WORKER_CONTAINER,
  shouldRegisterServiceWorker,
} from './app-updates.service';

/** Minimal stand-ins for the ServiceWorker API: EventTargets with the fields we read. */
class FakeWorker extends EventTarget {
  state = 'installing';
  postMessage = jest.fn();
  become(state: string): void {
    this.state = state;
    this.dispatchEvent(new Event('statechange'));
  }
}

class FakeRegistration extends EventTarget {
  waiting: FakeWorker | null = null;
  installing: FakeWorker | null = null;
  update = jest.fn().mockResolvedValue(undefined);
}

class FakeContainer extends EventTarget {
  controller: object | null = null;
  registration = new FakeRegistration();
  register = jest.fn(async () => this.registration);
}

describe('shouldRegisterServiceWorker', () => {
  const env = { production: true, supported: true, protocol: 'https:', hostname: 'hobbygrid.app' };

  it('registers in production over HTTPS', () => {
    expect(shouldRegisterServiceWorker(env)).toBe(true);
  });

  it('allows plain HTTP only on localhost', () => {
    expect(shouldRegisterServiceWorker({ ...env, protocol: 'http:' })).toBe(false);
    for (const hostname of ['localhost', '127.0.0.1', '[::1]']) {
      expect(shouldRegisterServiceWorker({ ...env, protocol: 'http:', hostname })).toBe(true);
    }
  });

  it('never registers in development builds or unsupported browsers', () => {
    expect(shouldRegisterServiceWorker({ ...env, production: false })).toBe(false);
    expect(shouldRegisterServiceWorker({ ...env, supported: false })).toBe(false);
  });
});

describe('AppUpdatesService', () => {
  let container: FakeContainer;
  let reload: jest.Mock;

  const setup = (production = true, withContainer = true) => {
    container = new FakeContainer();
    reload = jest.fn();
    TestBed.configureTestingModule({
      providers: [
        { provide: SERVICE_WORKER_CONTAINER, useValue: withContainer ? container : null },
        { provide: IS_PRODUCTION_BUILD, useValue: production },
        { provide: RELOAD_PAGE, useValue: reload },
      ],
    });
    return TestBed.inject(AppUpdatesService);
  };

  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('registers /sw.js at the root scope in production (jsdom runs on localhost)', async () => {
    const service = setup();
    expect(await service.register()).toBe(true);
    expect(container.register).toHaveBeenCalledWith('/sw.js', { scope: '/' });
  });

  it('does not register in development', async () => {
    const service = setup(false);
    expect(await service.register()).toBe(false);
    expect(container.register).not.toHaveBeenCalled();
  });

  it('does nothing where service workers are unsupported', async () => {
    const service = setup(true, false);
    expect(await service.register()).toBe(false);
  });

  it('reports a failed registration without throwing', async () => {
    const service = setup();
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    container.register.mockRejectedValueOnce(new Error('blocked'));
    expect(await service.register()).toBe(false);
    expect(warn).toHaveBeenCalled();
  });

  it('does not offer an update on the very first install', async () => {
    const service = setup();
    await service.register();
    const worker = new FakeWorker();
    container.registration.installing = worker;
    container.registration.dispatchEvent(new Event('updatefound'));
    worker.become('installed');
    expect(service.updateAvailable()).toBe(false);
  });

  it('offers an update when a new release installs while a worker is in control', async () => {
    const service = setup();
    container.controller = {};
    await service.register();
    const worker = new FakeWorker();
    container.registration.installing = worker;
    container.registration.dispatchEvent(new Event('updatefound'));
    expect(service.updateAvailable()).toBe(false);
    worker.become('installed');
    expect(service.updateAvailable()).toBe(true);
  });

  it('offers an update that was already waiting when the app opened', async () => {
    const service = setup();
    container.controller = {};
    container.registration.waiting = new FakeWorker();
    await service.register();
    expect(service.updateAvailable()).toBe(true);
  });

  it('activates the waiting release and reloads once it takes control', async () => {
    const service = setup();
    container.controller = {};
    const waiting = new FakeWorker();
    container.registration.waiting = waiting;
    await service.register();

    service.applyUpdate();
    expect(waiting.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    expect(reload).not.toHaveBeenCalled();
    container.dispatchEvent(new Event('controllerchange'));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('does not reload when the first worker claims the page', async () => {
    const service = setup();
    await service.register();
    container.dispatchEvent(new Event('controllerchange'));
    expect(reload).not.toHaveBeenCalled();
    service.applyUpdate(); // nothing waiting: a no-op
    expect(reload).not.toHaveBeenCalled();
  });

  it('checks for a new release every hour', async () => {
    const service = setup();
    await service.register();
    jest.advanceTimersByTime(60 * 60 * 1000);
    expect(container.registration.update).toHaveBeenCalledTimes(1);
  });
});
