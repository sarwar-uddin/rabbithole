import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useEscape } from '../common/hooks.ts';
import { IconClose } from '../common/icons.tsx';
import { CroppedImage } from './CroppedImage.tsx';

/** The exhibit photo, larger, at the same crop. */
export function Lightbox(props: {
  open: boolean;
  onClose(): void;
  src: string;
  step: number;
  focus?: { x: number; y: number } | undefined;
  caption: string;
}) {
  useEscape(props.onClose, props.open);
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (props.open) closeRef.current?.focus();
  }, [props.open]);
  const size = typeof window === 'undefined' ? 600 : Math.min(window.innerWidth - 32, 900);
  const maxH = typeof window === 'undefined' ? 600 : window.innerHeight - 140;

  return createPortal(
    <AnimatePresence>
      {props.open && (
        <motion.div
          className="fixed inset-0 z-[90] flex flex-col items-center justify-center gap-3 bg-black/85 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Exhibit photo"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={props.onClose}
        >
          <motion.div
            initial={{ scale: 0.94 }}
            animate={{ scale: 1 }}
            exit={{ scale: 0.96 }}
            onClick={(e) => e.stopPropagation()}
            className="shadow-2xl ring-1 ring-desk-line"
          >
            <CroppedImage src={props.src} step={props.step} focus={props.focus} width={size} maxHeight={maxH} />
          </motion.div>
          <p className="font-type text-sm text-chalk-soft">{props.caption}</p>
          <button
            ref={closeRef}
            type="button"
            onClick={props.onClose}
            className="icon-btn absolute top-3 right-3"
            aria-label="Close photo"
          >
            <IconClose />
          </button>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
