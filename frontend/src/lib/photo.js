import { extension } from '@/lib/file-source';

/** iPhone photos, TIFF scans and Photoshop files, turned into something a browser can show. */
export async function toPng(source) {
  const blob = await source.blob();
  const type = extension(source.name);
  if (type.startsWith('hei')) {
    const { heicTo } = await import('heic-to/csp');
    return heicTo({ blob, type: 'image/jpeg', quality: 0.9 });
  }
  const buffer = await blob.arrayBuffer();
  let canvas = document.createElement('canvas');
  if (type === 'psd') {
    const { readPsd } = await import('ag-psd');
    canvas = readPsd(buffer, { skipLayerImageData: true, skipThumbnail: true }).canvas;
    if (!canvas) throw new Error('This Photoshop file was saved without a preview image.');
  } else {
    const { default: UTIF } = await import('utif2');
    const [page] = UTIF.decode(buffer);
    UTIF.decodeImage(buffer, page);
    canvas.width = page.width;
    canvas.height = page.height;
    canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(UTIF.toRGBA8(page)), page.width, page.height), 0, 0);
  }
  return new Promise((resolve, reject) => {
    canvas.toBlob((png) => (png ? resolve(png) : reject(new Error('This image could not be opened.'))));
  });
}
