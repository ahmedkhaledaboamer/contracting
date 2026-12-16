import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Provider } from 'react-redux';
import { store } from '../../../store';
import { i18n, loadLanguage } from '../../../lib/i18n';
import { notificationPrefsOf, setNotificationPrefs } from '../notificationPrefs';
import { pushDevicesOf, resetPushDevices, subscribePush, unsubscribePush } from '../pushDevices';
import { NotificationPrefsDialog } from './NotificationPrefsDialog';
import { PushDevicesPanel } from './PushDevicesPanel';

const ME = 'emp-77';
const calls = vi.hoisted(() => ({ subscribe: [] as unknown[], prefs: [] as unknown[] }));

/* The repository answers from the mock's own rules, for one person. */
vi.mock('../repository', async () => {
  const prefs = await import('../notificationPrefs');
  const push = await import('../pushDevices');
  const { pushDeviceKeys } = await import('../../../lib/api/queryKeys');
  const op = <I, O>(run: (input: I) => O) =>
    Object.assign((input: I) => Promise.resolve(run(input)), { invalidates: [pushDeviceKeys.all] });
  return {
    insightsRepository: {
      pushDevices: op(() => push.pushDevicesOf('emp-77')),
      subscribePush: op((input: Parameters<typeof push.subscribePush>[1]) => {
        calls.subscribe.push(input);
        return push.subscribePush('emp-77', input, 'Test browser');
      }),
      unsubscribePush: op(({ id }: { id: string }) => push.unsubscribePush('emp-77', id)),
      notificationPrefs: op(() => prefs.notificationPrefsOf('emp-77')),
      setNotificationPrefs: op((input: Parameters<typeof prefs.setNotificationPrefs>[1]) => {
        calls.prefs.push(input);
        return prefs.setNotificationPrefs('emp-77', input);
      })
    }
  };
});

const SUBSCRIPTION = {
  endpoint: 'https://push.example.com/send/device-1',
  keys: {
    p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
    auth: 'tBHItJI5svbpez7KI4CCXg'
  }
};

/** A browser with push: Notification, PushManager and a service worker whose pushManager is mocked. */
function browserWithPush(permission: NotificationPermission, answer: NotificationPermission = 'granted') {
  const unsubscribe = vi.fn(async () => true);
  const pushManager = {
    getSubscription: vi.fn(async () => null),
    subscribe: vi.fn(async () => ({ toJSON: () => SUBSCRIPTION, unsubscribe }))
  };
  vi.stubGlobal('PushManager', function PushManager() {});
  vi.stubGlobal('Notification', { permission, requestPermission: vi.fn(async () => answer) });
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: {
      getRegistration: vi.fn(async () => ({ pushManager })),
      register: vi.fn(),
      ready: Promise.resolve({ pushManager })
    }
  });
  return pushManager;
}

const show = async (ui: React.ReactNode) => {
  await loadLanguage('en');
  await i18n.changeLanguage('en');
  return render(
    <Provider store={store}>
      <QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>
    </Provider>
  );
};

beforeEach(() => {
  resetPushDevices();
  localStorage.clear();
  calls.subscribe.length = 0;
  calls.prefs.length = 0;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'serviceWorker');
});

describe('INT-01 push on this device', () => {
  it('subscribes with the VAPID key, records the browser and removes it', async () => {
    const pushManager = browserWithPush('default');
    await show(<PushDevicesPanel />);
    fireEvent.click(await screen.findByRole('button', { name: 'Enable push on this device' }));

    await screen.findByText('(this device)');
    expect(pushManager.subscribe).toHaveBeenCalledWith(expect.objectContaining({ userVisibleOnly: true }));
    const key = (pushManager.subscribe.mock.calls[0] as unknown as [{ applicationServerKey: Uint8Array }])[0]
      .applicationServerKey;
    expect(key).toHaveLength(65);
    expect(calls.subscribe).toEqual([SUBSCRIPTION]);
    expect(pushDevicesOf(ME).devices).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Remove device' }));
    await screen.findByRole('button', { name: 'Enable push on this device' });
    expect(pushDevicesOf(ME).devices).toHaveLength(0);
  });

  it('says so when the browser has no push or the person blocks notifications', async () => {
    await show(<PushDevicesPanel />);
    expect(await screen.findByText('This browser does not support push notifications.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Enable push on this device' })).toBeNull();
    cleanup();

    const pushManager = browserWithPush('default', 'denied');
    await show(<PushDevicesPanel />);
    fireEvent.click(await screen.findByRole('button', { name: 'Enable push on this device' }));
    await waitFor(() => expect(Notification.requestPermission).toHaveBeenCalled());
    expect(pushManager.subscribe).not.toHaveBeenCalled();
    expect(pushDevicesOf(ME).devices).toHaveLength(0);
    cleanup();

    browserWithPush('denied');
    await show(<PushDevicesPanel />);
    expect(await screen.findByText(/Notifications are blocked for this site/)).toBeTruthy();
  });

  it('lists the other browsers too, each with a remove action', async () => {
    browserWithPush('granted');
    subscribePush(ME, { ...SUBSCRIPTION, endpoint: 'https://push.example.com/send/phone' }, 'Phone browser');
    await show(<PushDevicesPanel />);
    expect(await screen.findByText('Phone browser')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Remove device' }));
    await waitFor(() => expect(pushDevicesOf(ME).devices).toHaveLength(0));
    expect(() => unsubscribePush(ME, 'psh-none')).toThrow('common.notFound');
  });
});

describe('INT-01 notification preferences: push kinds and the weekly digest', () => {
  it('saves a weekly digest on the chosen weekday', async () => {
    await show(<NotificationPrefsDialog open onClose={() => {}} />);
    const digest = await screen.findByLabelText<HTMLSelectElement>('Email summary');
    expect(screen.queryByLabelText('Day of the week')).toBeNull();
    fireEvent.change(digest, { target: { value: 'weekly' } });
    fireEvent.change(await screen.findByLabelText('Day of the week'), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(calls.prefs).toHaveLength(1));
    expect(calls.prefs[0]).toMatchObject({ digest: 'weekly', digestDay: 4, push: ['approval', 'overdue', 'sla'] });
    expect(notificationPrefsOf(ME)).toMatchObject({ digest: 'weekly', digestDay: 4 });
    setNotificationPrefs(ME, { inApp: ['approval'], email: [], digest: 'off', quiet: null });
  });
});
