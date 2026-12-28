import crypto from 'node:crypto';
import UAParser from 'ua-parser-js';

/** For display only. Proxy headers can be forged, so never use this address for a security decision. */
export function getClientIp(req) {
  const forwarded = req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for']?.split(',')[0];
  return String(forwarded || req.ip || 'Unknown').trim().replace(/^::ffff:/, '').slice(0, 45);
}

export function parseDeviceInfo(req) {
  const agent = String(req.headers['user-agent'] || '').slice(0, 500);
  const { browser, os, device } = new UAParser(agent).getResult();
  const browserName = browser.name ? `${browser.name} ${browser.major || ''}`.trim() : 'Unknown browser';
  // Browsers freeze the macOS and Windows version, so showing it would mislead.
  const osName = os.name ? (/mac|windows/i.test(os.name) ? os.name.replace('Mac OS', 'macOS') : `${os.name} ${os.version || ''}`.trim()) : 'Unknown OS';
  const id = req.headers['x-device-id'];

  return {
    deviceId: /^[\w-]{8,64}$/.test(id || '') ? id : crypto.createHash('sha256').update(agent).digest('hex').slice(0, 32),
    deviceName: [device.vendor, device.model].filter(Boolean).join(' ') || osName,
    browser: browserName,
    os: osName,
    deviceType: device.type || 'desktop',
    ip: getClientIp(req),
  };
}
