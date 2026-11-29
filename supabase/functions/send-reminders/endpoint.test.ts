// Runs in the app's Jest (deno is not installed on this PC).
import { isPushEndpoint } from './endpoint';

describe('isPushEndpoint', () => {
  it.each([
    'https://fcm.googleapis.com/fcm/send/abc:APA91b',
    'https://fcm.googleapis.com',
    'https://updates.push.services.mozilla.com/wpush/v2/gAAAA',
    'https://wns2-par02p.notify.windows.com/w/?token=AwYAAA',
    'https://web.push.apple.com/QGx4kGm',
  ])('allows %s', (url) => {
    expect(isPushEndpoint(url)).toBe(true);
  });

  it.each([
    'https://fcm.googleapis.com.evil.com/x',
    'https://evil.com/?fcm.googleapis.com',
    'https://evil.com/#fcm.googleapis.com',
    'https://user@fcm.googleapis.com/x',
    'https://user:pw@fcm.googleapis.com/x',
    'https://evil.com@fcm.googleapis.com/x',
    'https://fcm.googleapis.com@evil.com/x',
    'https://fcm.googleapis.com:8443/x',
    'https://fcm.googleapis.com:443/x',
    'https://evil.com\\@fcm.googleapis.com/',
    'https://fcm.googleapis.com\\.evil.com/',
    'https://fcm%2Egoogleapis.com/x',
    'https://FCM.googleapis.com/x',
    'http://fcm.googleapis.com/x',
    'https://push.services.mozilla.com/x',
    'https://evilpush.services.mozilla.com/x',
    'https://a..notify.windows.com/x',
    'https://fcm.googleapis.com./x',
    'https://127.0.0.1/x',
    'https://localhost/x',
    ' https://fcm.googleapis.com/x',
    'https://fcm.googleapis.com/x y',
    `https://fcm.googleapis.com/${'a'.repeat(1000)}`,
    '',
    null,
  ])('refuses %s', (url) => {
    expect(isPushEndpoint(url)).toBe(false);
  });
});
