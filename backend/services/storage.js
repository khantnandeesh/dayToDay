import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { env } from '../config/env.js';
import { HttpError } from '../lib/http.js';

const { endpoint, region, bucket, accessKeyId, secretAccessKey } = env.r2;
export const storageReady = Boolean(endpoint && bucket && accessKeyId && secretAccessKey);

const client = storageReady
  ? new S3Client({
      region,
      endpoint,
      credentials: { accessKeyId, secretAccessKey },
      forcePathStyle: endpoint.startsWith('http://'), // local S3 stand-ins
      requestChecksumCalculation: 'WHEN_REQUIRED', // R2 rejects some presigned checksums
      responseChecksumValidation: 'WHEN_REQUIRED',
    })
  : null;

function s3() {
  if (!client) throw new HttpError(503, 'File storage is not configured on the server.');
  return client;
}

const HOUR = 3600;

/** RFC 6266 header that cannot be broken out of by quotes or line breaks in a file name. */
function disposition(type, name) {
  const ascii = name.replace(/[^\x20-\x7e]|["\\]/g, '_');
  const encoded = encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `${type}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

export const uploadUrl = (key, mimeType) =>
  getSignedUrl(s3(), new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: mimeType }), { expiresIn: HOUR });

export const downloadUrl = (file, { download = false, seconds = HOUR } = {}) =>
  getSignedUrl(
    s3(),
    new GetObjectCommand({
      Bucket: bucket,
      Key: file.r2Key,
      ResponseContentDisposition: disposition(download ? 'attachment' : 'inline', file.name),
    }),
    { expiresIn: seconds }
  );

export const putObject = (key, body, mimeType) =>
  s3().send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: mimeType }));

export async function headObject(key) {
  try {
    return await s3().send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
  } catch (error) {
    if (error instanceof HttpError) throw error;
    if (error.$metadata?.httpStatusCode === 404) return null;
    throw error;
  }
}

export async function getObject(key) {
  const { Body } = await s3().send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  return Buffer.from(await Body.transformToByteArray());
}

export const removeObject = (key) => s3().send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
