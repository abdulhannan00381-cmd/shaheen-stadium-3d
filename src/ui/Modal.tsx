'use client';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { motion } from 'motion/react';

/** Native modal dialog: the browser supplies the focus trap, the inert page behind it and Escape. */
export function Modal({ label, className, onClose, slide = 'y', children }: { label: string; className: string; onClose: () => void; slide?: 'x' | 'y'; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const d = ref.current!, opener = document.activeElement;
    if (!d.open) d.showModal();
    // Content that has to be read first takes focus, so a small screen starts at the top.
    const first = d.querySelector<HTMLElement>('[data-focus]');
    if (first) { first.focus({ preventScroll: true }); d.scrollTop = 0; }
    return () => {
      d.close();
      if (opener instanceof HTMLElement && opener !== document.body && opener.isConnected) opener.focus({ preventScroll: true });
      // The control that opened the dialog may be gone; carry on from the heading of the view behind it.
      else requestAnimationFrame(() => { if (document.activeElement === document.body) document.querySelector<HTMLElement>('.id-text h2')?.focus({ preventScroll: true }); });
    };
  }, []);
  return (
    <motion.dialog
      ref={ref} className={`modal ${className}`} aria-label={label}
      initial={{ opacity: 0, [slide]: 12 }} animate={{ opacity: 1, [slide]: 0 }} exit={{ opacity: 0, [slide]: 12 }} transition={{ duration: 0.2, ease: 'easeOut' }}
      onCancel={(e) => { if (e.target === e.currentTarget) { e.preventDefault(); onClose(); } }}
      // The effect's own close() also fires this event, but by then the dialog is open again or gone.
      onClose={(e) => { if (e.target === e.currentTarget && e.currentTarget.isConnected && !e.currentTarget.open) onClose(); }}
      onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="modal-body">{children}</div>
    </motion.dialog>
  );
}
