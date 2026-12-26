// Barcode scanning (owner, 2026-12-26: "Bar code sccaner se purchase or sale ki entry ho jay").
//   - useScanner(): a USB or Bluetooth scanner, which types like a very fast keyboard. A scan is
//     caught wherever the cursor is, and its Enter never presses Save or closes a message.
//   - ScanDialog: the camera of a phone or laptop, with a box to type a barcode that won't read.
// What a scan does is up to the page (screens/transactions/scan.tsx, Stock Item).

import { cameraReader, cleanBarcode, scanReader } from '@qi/core';
import { useEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import { Dialog } from './Dialog.tsx';
import { Icon } from './Icon.tsx';
import './scan.css';
import { messageShown } from './Toast.tsx';

export const BARCODE = 'M3 8V5h3M18 5h3v3M21 16v3h-3M6 19H3v-3M7 9v6M10.3 9v6M13.7 9v6M17 9v6';

let audio: AudioContext | undefined;
/** A short high note for a barcode the camera read, a low one for a scan that did nothing. */
export function scanSound(good: boolean) {
  try {
    audio ??= new AudioContext();
    void audio.resume();
    const [note, volume, now] = [audio.createOscillator(), audio.createGain(), audio.currentTime];
    note.type = good ? 'sine' : 'square';
    note.frequency.value = good ? 1760 : 185;
    volume.gain.setValueAtTime(good ? 0.12 : 0.05, now);
    volume.gain.exponentialRampToValueAtTime(0.0001, now + (good ? 0.09 : 0.28));
    note.connect(volume).connect(audio.destination);
    note.start(now);
    note.stop(now + 0.3);
  } catch {
    // No sound on this device: what's on the screen says the same.
  }
}

type Box = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
const isBox = (t: EventTarget | null): t is Box =>
  t instanceof HTMLInputElement ||
  t instanceof HTMLTextAreaElement ||
  t instanceof HTMLSelectElement;

/** Puts a box back to what it held before the scanner typed into it. */
function putBack(box: Box, value: string) {
  if (!box.isConnected || box.value === value) return;
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(box), 'value')?.set?.call(box, value);
  const kind = box instanceof HTMLSelectElement ? 'change' : 'input';
  box.dispatchEvent(new Event(kind, { bubbles: true }));
}

/** Calls `onScan` with each barcode a scanner reads while `here()` is true (the page is the one
 *  on screen). A popup that is open keeps the keys: its own box may be waiting for them. */
export function useScanner(onScan: (code: string) => void, here: () => boolean) {
  const latest = useRef({ onScan, here });
  useEffect(() => {
    latest.current = { onScan, here };
  });
  useEffect(() => {
    const read = scanReader();
    let landed: { box: Box; value: string } | null = null;
    const onKey = (e: KeyboardEvent) => {
      // A browser filling a box by itself sends a key event without a key.
      const other = !e.key || e.ctrlKey || e.altKey || e.metaKey || e.repeat;
      const step = read(other ? 'Other' : e.key, e.timeStamp);
      if (step.start) landed = isBox(e.target) ? { box: e.target, value: e.target.value } : null;
      if (!step.code || !latest.current.here()) return;
      const popups = [...document.querySelectorAll<HTMLDialogElement>('dialog[open]')];
      const passing = popups.every((d) => d.hasAttribute('data-scan-closes'));
      if (!passing && !messageShown()) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      // An error stays until a person has read it.
      if (!passing) return scanSound(false);
      // "Saved": the next bill's first scan closes it.
      popups.forEach((d) => d.dispatchEvent(new Event('cancel', { cancelable: true })));
      if (landed) putBack(landed.box, landed.value);
      latest.current.onScan(cleanBarcode(step.code));
    };
    // Before the page's own keys.
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
}

const TROUBLE = {
  blocked: 'The camera is blocked. Allow it for this site in the browser, then try again.',
  none: 'No camera was found on this device.',
  busy: 'The camera could not be opened. Close other apps that use it, then try again.',
  insecure: 'The camera opens only on the site’s https address.',
};
const troubleOf = (err: unknown): keyof typeof TROUBLE => {
  const name = err instanceof DOMException ? err.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'blocked';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'none';
  return 'busy';
};

/** The back camera's picture, read about eight times a second. */
function Camera({
  onCode,
  onTrouble,
}: {
  onCode: (code: string) => void;
  onTrouble: (why: keyof typeof TROUBLE) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [on, setOn] = useState(false);
  /** Counts the barcodes read, so the frame flashes for each. */
  const [read, setRead] = useState(0);
  const latest = useRef(onCode);
  useEffect(() => {
    latest.current = onCode;
  });
  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | undefined;
    const run = async () => {
      if (!navigator.mediaDevices?.getUserMedia) return onTrouble('insecure');
      const reader = import('../lib/barcode-reader.ts');
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      });
      const { readBarcode } = await reader;
      const v = video.current;
      if (stopped || !v) return stream.getTracks().forEach((t) => t.stop());
      v.srcObject = stream;
      await v.play();
      setOn(true);
      const counts = cameraReader();
      const canvas = document.createElement('canvas');
      const draw = canvas.getContext('2d', { willReadFrequently: true })!;
      while (!stopped) {
        await new Promise((next) => setTimeout(next, 90));
        // Nothing is read behind a message or another popup.
        const top = [...document.querySelectorAll('dialog[open]')].filter((d) => !d.contains(v));
        if (stopped || top.length || !v.videoWidth || !v.clientWidth) continue;
        // Only the part of the picture that is on screen.
        const shape = v.clientWidth / v.clientHeight;
        const w = Math.min(v.videoWidth, v.videoHeight * shape);
        const h = w / shape;
        canvas.width = Math.min(1000, Math.round(w));
        canvas.height = Math.round(canvas.width / shape);
        const [x, y] = [(v.videoWidth - w) / 2, (v.videoHeight - h) / 2];
        draw.drawImage(v, x, y, w, h, 0, 0, canvas.width, canvas.height);
        const seen = await readBarcode(draw.getImageData(0, 0, canvas.width, canvas.height));
        const code = counts(seen, performance.now());
        if (!code || stopped) continue;
        setRead((n) => n + 1);
        navigator.vibrate?.(60);
        latest.current(cleanBarcode(code));
      }
    };
    run().catch((err: unknown) => {
      stream?.getTracks().forEach((t) => t.stop());
      if (!stopped) onTrouble(troubleOf(err));
    });
    return () => {
      stopped = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);
  return (
    <div className="scan-view" data-on={on || undefined}>
      {/* iPhones play it in place only with playsInline and muted. */}
      <video ref={video} playsInline muted aria-label="Camera" />
      <span aria-hidden="true" className="scan-beam" />
      {read > 0 && <span key={read} aria-hidden="true" className="scan-flash" />}
      {!on && <span className="scan-wait">Opening the camera…</span>}
    </div>
  );
}

/** Scan with the camera or type the number. It stays open for the next one, unless `single`. */
export function ScanDialog({
  open,
  single = false,
  onCode,
  onClose,
  children,
}: {
  open: boolean;
  single?: boolean;
  onCode: (code: string) => void;
  onClose: () => void;
  /** What was scanned so far. */
  children?: ReactNode;
}) {
  const touch = matchMedia('(pointer: coarse)').matches;
  // A phone's camera opens by itself; a computer's only when asked for.
  const [camera, setCamera] = useState(touch);
  const [trouble, setTrouble] = useState<keyof typeof TROUBLE | null>(null);
  const [typed, setTyped] = useState('');
  useEffect(() => {
    if (!open) return;
    setCamera(touch);
    setTrouble(null);
    setTyped('');
  }, [open]);
  const take = (code: string) => {
    if (!code) return;
    onCode(code);
    if (single) onClose();
  };
  const enter = () => {
    take(cleanBarcode(typed));
    setTyped('');
  };
  return (
    <Dialog open={open} onClose={onClose} title={['Scan', 'Barcode']} className="w-[480px]">
      <div
        // On a phone this takes the cursor, not the box: its keyboard would cover the camera. A
        // Bluetooth scanner's first key moves on to the box.
        tabIndex={touch ? -1 : undefined}
        onKeyDown={(e) => {
          if (e.target === e.currentTarget && e.key.length === 1)
            document.getElementById('scan-code')?.focus();
        }}
        className="flex flex-col gap-3.5 px-[26px] pb-[22px] pt-3 outline-none max-sm:px-4"
      >
        {camera && !trouble ? (
          <Camera onCode={take} onTrouble={setTrouble} />
        ) : (
          <div className="scan-rest">
            <Bars />
            {trouble && (
              <p role="alert" className="m-0 text-center text-[15px] text-destructive">
                {TROUBLE[trouble]}
              </p>
            )}
            <button
              type="button"
              onClick={() => {
                setTrouble(null);
                setCamera(true);
              }}
              className="flex h-11 cursor-pointer items-center gap-2 border-[1.5px] border-foreground bg-card px-5 text-[15px] font-semibold hover:bg-accent"
            >
              {trouble ? 'Try Again' : 'Use Camera'}
            </button>
          </div>
        )}
        <div className="flex gap-2">
          <input
            id="scan-code"
            value={typed}
            autoFocus={!touch}
            autoComplete="off"
            aria-label="Barcode"
            placeholder="Scan, or type the barcode number"
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              enter();
            }}
            className="field-box h-11 w-full min-w-0 px-3 font-mono text-[16px] text-foreground outline-none placeholder:font-sans placeholder:text-[15px] focus-visible:outline-none"
          />
          <button
            type="button"
            onClick={enter}
            disabled={!typed.trim()}
            className="h-11 flex-none cursor-pointer bg-primary px-5 text-[15px] font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-60"
          >
            {single ? 'Use' : 'Add'}
          </button>
        </div>
        {children}
        <div className="flex items-center justify-between gap-4">
          <p className="m-0 text-[13.5px] leading-snug text-muted-foreground">
            {touch
              ? 'Hold the barcode inside the frame.'
              : 'With a USB scanner you don’t need this window. Just scan.'}
          </p>
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 flex-none cursor-pointer items-center border-[1.5px] border-foreground px-5 text-[15px] font-semibold hover:bg-accent"
          >
            {single ? 'Cancel' : 'Done'}
          </button>
        </div>
      </div>
    </Dialog>
  );
}

/** A drawn barcode with the scanner's line running over it. */
export const Bars = ({ small }: { small?: boolean }) => (
  <span aria-hidden="true" className={`scan-bars ${small ? 'small' : ''}`}>
    <svg viewBox="0 0 120 44" preserveAspectRatio="none">
      <path d="M2 0h3v44H2zM8 0h2v44H8zM13 0h5v44h-5zM21 0h2v44h-2zM27 0h3v44h-3zM33 0h6v44h-6zM42 0h2v44h-2zM47 0h4v44h-4zM55 0h2v44h-2zM60 0h3v44h-3zM66 0h2v44h-2zM71 0h6v44h-6zM80 0h3v44h-3zM86 0h2v44h-2zM92 0h5v44h-5zM100 0h2v44h-2zM105 0h3v44h-3zM111 0h2v44h-2zM115 0h3v44h-3z" />
    </svg>
    <span className="scan-beam" />
  </span>
);

/** The small "Scan" button beside a box. */
export const ScanButton = ({
  onClick,
  className = '',
  ref,
}: {
  onClick: () => void;
  className?: string;
  ref?: Ref<HTMLButtonElement>;
}) => (
  <button
    ref={ref}
    type="button"
    tabIndex={-1}
    title="Scan a barcode"
    onClick={onClick}
    className={`scan-btn flex flex-none cursor-pointer items-center justify-center gap-2 whitespace-nowrap border-[1.5px] border-foreground bg-card px-3 text-[15px] font-semibold hover:bg-accent ${className}`}
  >
    <Icon d={BARCODE} size={19} width={1.8} />
    Scan
  </button>
);
