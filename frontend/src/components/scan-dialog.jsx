import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { linkFrom } from '@/lib/screen';

const LARGEST = 720; // pixels across that are looked at: enough for a code across the room, and quick

/** Reads the QR code on a TV with the camera. Pictures never leave the phone. */
export default function ScanDialog({ close }) {
  const video = useRef(null);
  const navigate = useNavigate();
  const [note, setNote] = useState('');

  const found = useEffectEvent((text) => {
    const link = linkFrom(text);
    if (!link) {
      setNote('That is a different kind of code. Open this site on your TV and scan the one it shows.');
      return false;
    }
    close();
    navigate(link);
    return true;
  });

  useEffect(() => {
    let stream;
    let timer;
    let left = false;
    const watch = async () => {
      const { decodeQR } = await import('qr/decode.js');
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } } });
      if (left) return stream.getTracks().forEach((track) => track.stop());
      const view = video.current;
      view.srcObject = stream;
      await view.play();
      const canvas = document.createElement('canvas');
      const pen = canvas.getContext('2d', { willReadFrequently: true });
      const look = () => {
        if (left) return;
        const { videoWidth: width, videoHeight: height } = view;
        if (width) {
          // The middle square, as large as what is on show
          const side = Math.min(width, height);
          const size = Math.min(LARGEST, side);
          [canvas.width, canvas.height] = [size, size];
          pen.drawImage(view, (width - side) / 2, (height - side) / 2, side, side, 0, 0, size, size);
          try {
            if (found(decodeQR(pen.getImageData(0, 0, size, size)))) return;
          } catch {
            // Nothing to read in this picture. Most have nothing.
          }
        }
        timer = setTimeout(look, 160);
      };
      return look();
    };
    watch().catch((error) => {
      if (left) return;
      setNote(error.name === 'NotAllowedError' ? 'Allow the camera for this site, or use your phone’s own camera app: it can read the code too.' : 'No camera could be opened here. Use your phone’s own camera app: it can read the code too.');
    });
    return () => {
      left = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  return (
    <DialogContent className="sm:max-w-sm">
      <DialogHeader>
        <DialogTitle>Scan QR code</DialogTitle>
        <DialogDescription>Open this site on your TV and point your camera at the code it shows.</DialogDescription>
      </DialogHeader>
      <video ref={video} muted playsInline className="aspect-square w-full rounded-lg bg-muted object-cover" aria-label="What the camera sees" />
      {note && <p className="text-sm text-muted-foreground" role="status">{note}</p>}
    </DialogContent>
  );
}
