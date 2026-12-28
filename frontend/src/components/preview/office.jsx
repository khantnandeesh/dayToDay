import { useEffect, useRef, useState } from 'react';
import { renderAsync } from 'docx-preview';
import { PptxViewer } from '@aiden0z/pptx-renderer';
import { Spinner } from '@/components/ui/spinner';

/** Draws into its own shadow tree, so styles inside a document cannot touch the site. */
function Drawn({ draw, source, onError, className }) {
  const holder = useRef(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let current = true;
    let cleanup;
    const root = holder.current.shadowRoot || holder.current.attachShadow({ mode: 'open' });
    const stage = document.createElement('div');
    root.replaceChildren(stage);
    source.blob()
      .then((blob) => (current ? draw(blob, stage, holder.current) : null))
      .then((done) => {
        cleanup = done;
        if (current) setReady(true);
        else cleanup?.();
      })
      .catch((error) => {
        console.error(error);
        if (current) onError(new Error('This file could not be opened. It may be damaged or protected with a password.'));
      });
    return () => {
      current = false;
      cleanup?.();
    };
  }, [draw, source, onError]);
  return (
    <div className="relative size-full min-w-0">
      {!ready && <Spinner className="absolute inset-0 z-10 m-auto size-5" />}
      <div ref={holder} className={className} />
    </div>
  );
}

async function drawWord(blob, stage, frame) {
  const styles = document.createElement('div');
  stage.before(styles);
  await renderAsync(blob, stage, styles, { useBase64URL: true, renderAltChunks: false });
  const fix = document.createElement('style');
  fix.textContent = '.docx-wrapper{background:none!important;padding:0!important}.docx-wrapper>section.docx{box-shadow:none!important;border:1px solid #ddd;margin-bottom:12px!important;color:#000}';
  styles.append(fix);
  // Shrink pages to fit narrow screens.
  const fit = () => {
    const page = stage.querySelector('section.docx');
    if (page) stage.style.zoom = Math.min(1, frame.clientWidth / (page.offsetWidth + 2));
  };
  const observer = new ResizeObserver(fit);
  observer.observe(frame);
  return () => observer.disconnect();
}

async function drawSlides(blob, stage, frame) {
  stage.style.cssText = 'max-width:960px;margin:0 auto';
  const viewer = await PptxViewer.open(blob, stage, {
    externalMedia: 'block', // opening a file must not contact anyone
    pdfjs: false,
    lazySlides: true,
    lazyMedia: true,
    scrollContainer: frame,
    renderMode: 'list',
    listOptions: { windowed: true },
  });
  return () => viewer.destroy();
}

export const Word = (props) => <Drawn {...props} draw={drawWord} className="size-full overflow-auto" />;
export const Slides = (props) => <Drawn {...props} draw={drawSlides} className="size-full overflow-auto" />;
