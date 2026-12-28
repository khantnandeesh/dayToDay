import dns from 'node:dns';
import https from 'node:https';
import net from 'node:net';
import { HttpError } from './http.js';

/** Download a public https URL without letting it reach this server's own network. */
const blocked = new net.BlockList();
for (const [address, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
]) blocked.addSubnet(address, prefix, 'ipv4');

function isPublic(address) {
  if (net.isIPv4(address)) return !blocked.check(address, 'ipv4');
  // Only global unicast (2000::/3), minus ranges that tunnel to IPv4 or are for documentation.
  return /^[23]/.test(address) && !/^(2002:|2001:0?:|2001:db8:)/i.test(address);
}

// Checked at connection time, so a DNS answer cannot change between the check and the request.
function lookup(hostname, options, callback) {
  dns.lookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error);
    if (!addresses.length || !addresses.every((entry) => isPublic(entry.address))) return callback(new Error('Address is not public'));
    return options.all ? callback(null, addresses) : callback(null, addresses[0].address, addresses[0].family);
  });
}

export async function safeFetch(input, { maxBytes, redirects = 3 }) {
  let url;
  try {
    url = new URL(input);
  } catch {
    throw new HttpError(400, 'That is not a valid URL.');
  }
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (url.protocol !== 'https:' || (net.isIP(host) && !isPublic(host))) throw new HttpError(400, 'Only public https URLs are allowed.');

  const result = await new Promise((resolve, reject) => {
    const request = https.get(url, { lookup, agent: false, signal: AbortSignal.timeout(30_000), headers: { 'User-Agent': 'daytoday' } }, (response) => {
      const { statusCode, headers } = response;
      if (statusCode >= 300 && statusCode < 400 && headers.location) {
        response.destroy();
        return resolve({ redirect: new URL(headers.location, url).href });
      }
      if (statusCode !== 200) {
        response.destroy();
        return reject(new HttpError(400, `The URL answered with status ${statusCode}.`));
      }
      const chunks = [];
      let size = 0;
      response.on('data', (chunk) => {
        size += chunk.length;
        if (size > maxBytes) return response.destroy(new HttpError(413, 'That file is too large.'));
        return chunks.push(chunk);
      });
      response.on('end', () => resolve({ buffer: Buffer.concat(chunks), mimeType: headers['content-type']?.split(';')[0] }));
      return response.on('error', reject);
    });
    request.on('error', reject);
  }).catch((error) => {
    throw error instanceof HttpError ? error : new HttpError(400, 'That URL could not be downloaded.');
  });

  if (!result.redirect) return result;
  if (!redirects) throw new HttpError(400, 'Too many redirects.');
  return safeFetch(result.redirect, { maxBytes, redirects: redirects - 1 });
}
