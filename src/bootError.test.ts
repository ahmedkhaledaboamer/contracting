import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BootTimeoutError, handlePreloadErrors, recoverOrReport, renderBootError, withBootTimeout } from './bootError';

let root: HTMLElement;

beforeEach(() => {
  root = document.createElement('div');
  document.body.append(root);
  localStorage.clear();
  sessionStorage.clear();
  document.documentElement.className = '';
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  root.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const save = (prefs: object) => localStorage.setItem('hh.ui', JSON.stringify(prefs));

describe('renderBootError', () => {
  it('shows an English message with a reload button by default', () => {
    renderBootError(root);
    expect(root.querySelector('[role=alert] h1')?.textContent).toBe('Apexaora ERP could not start');
    expect(root.querySelector('button')?.textContent).toContain('Reload');
    expect(document.documentElement.dir).toBe('ltr');
  });

  it('follows the saved Arabic language and direction, and still shows English', () => {
    save({ language: 'ar', theme: 'light' });
    renderBootError(root);
    expect(root.querySelector('h1')?.textContent).toBe('تعذّر تشغيل Apexaora ERP');
    expect(document.documentElement.dir).toBe('rtl');
    expect(document.documentElement.lang).toBe('ar');
    expect(root.querySelector('p[lang=en]')).not.toBeNull();
  });

  it('applies the saved dark theme', () => {
    save({ theme: 'dark' });
    renderBootError(root);
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('applies the saved light theme', () => {
    document.documentElement.classList.add('dark');
    save({ theme: 'light' });
    renderBootError(root);
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('survives unreadable saved preferences', () => {
    localStorage.setItem('hh.ui', '{broken');
    renderBootError(root);
    expect(root.querySelector('h1')?.textContent).toBe('Apexaora ERP could not start');
  });

  it('reloads the page from the button', () => {
    const reload = vi.fn();
    vi.stubGlobal('location', { ...window.location, reload });
    renderBootError(root);
    root.querySelector('button')?.click();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('replaces whatever was in the root', () => {
    root.innerHTML = '<p>stale</p>';
    renderBootError(root);
    expect(root.textContent).not.toContain('stale');
  });
});

describe('handlePreloadErrors', () => {
  const fire = () => {
    const event = new Event('vite:preloadError', { cancelable: true });
    window.dispatchEvent(event);
    return event;
  };

  it('reloads once and records when', () => {
    const reload = vi.fn();
    vi.stubGlobal('location', { ...window.location, reload });
    handlePreloadErrors(root, () => 1_000_000);
    const event = fire();
    expect(event.defaultPrevented).toBe(true);
    expect(reload).toHaveBeenCalledOnce();
    expect(sessionStorage.getItem('hh.preloadReloadAt')).toBe('1000000');
  });

  it('shows the error instead of reloading again within a minute', () => {
    const reload = vi.fn();
    vi.stubGlobal('location', { ...window.location, reload });
    sessionStorage.setItem('hh.preloadReloadAt', '1000000');
    handlePreloadErrors(root, () => 1_030_000);
    fire();
    expect(reload).not.toHaveBeenCalled();
    expect(root.querySelector('[role=alert]')).not.toBeNull();
  });

  it('reloads again once the minute has passed', () => {
    const reload = vi.fn();
    vi.stubGlobal('location', { ...window.location, reload });
    sessionStorage.setItem('hh.preloadReloadAt', '1000000');
    handlePreloadErrors(root, () => 1_070_000);
    fire();
    expect(reload).toHaveBeenCalledOnce();
  });
});

describe('recoverOrReport', () => {
  it('reloads first, then shows the error if it fails again within a minute', () => {
    const reload = vi.fn();
    vi.stubGlobal('location', { ...window.location, reload });
    recoverOrReport(root, new Error('boom'), () => 5_000_000);
    expect(reload).toHaveBeenCalledOnce();
    recoverOrReport(root, new Error('boom'), () => 5_010_000);
    expect(reload).toHaveBeenCalledOnce();
    expect(root.querySelector('[role=alert]')).not.toBeNull();
  });
});

describe('withBootTimeout', () => {
  it('passes a result through when start-up finishes in time', async () => {
    await expect(withBootTimeout(Promise.resolve('ok'), 1000, () => 'app')).resolves.toBe('ok');
  });

  it('passes a failure through unchanged', async () => {
    await expect(withBootTimeout(Promise.reject(new Error('load failed')), 1000, () => 'app')).rejects.toThrow(
      'load failed'
    );
  });

  it('rejects with the stuck step when start-up never settles', async () => {
    vi.useFakeTimers();
    const stuck = withBootTimeout(new Promise(() => {}), 15_000, () => 'mocks');
    const assertion = expect(stuck).rejects.toThrow(new BootTimeoutError('mocks'));
    await vi.advanceTimersByTimeAsync(15_000);
    await assertion;
    vi.useRealTimers();
  });
});
