import { useEffect, useRef, useState } from "react";
import { Html5Qrcode, Html5QrcodeSupportedFormats as F } from "html5-qrcode";
import Modal from "./Modal";

const FORMATS = [F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.CODE_128, F.CODE_39, F.QR_CODE];

/**
 * Scans barcodes with the laptop webcam or phone camera.
 * A USB barcode gun doesn't need this - it types into the search box like a keyboard.
 */
export default function BarcodeScanner({ onDetected, onClose, keepOpen = false }) {
  const boxId = useRef(`scanner-${Math.random().toString(36).slice(2)}`).current;
  const scanner = useRef(null);
  const lastCode = useRef({ code: null, at: 0 });
  const [error, setError] = useState("");
  const [lastSeen, setLastSeen] = useState("");

  useEffect(() => {
    let html5 = null;
    // small delay: React (dev mode) mounts effects twice, and two scanners fighting
    // over the same camera means neither reads anything. The first timer gets cancelled.
    const timer = setTimeout(() => {
      html5 = new Html5Qrcode(boxId, {
        formatsToSupport: FORMATS, verbose: false,
        experimentalFeatures: { useBarCodeDetectorIfSupported: true }, // native, faster decoder where the browser has it
      });
      scanner.current = html5;
      html5.start(
        { facingMode: "environment" }, // back camera on phones
        { fps: 10, qrbox: (w, h) => ({ width: Math.floor(w * 0.9), height: Math.floor(Math.min(h, w) * 0.6) }) },
        (code) => {
          // the camera sees the same code many times a second - ignore repeats for 2s
          const now = Date.now();
          if (code === lastCode.current.code && now - lastCode.current.at < 2000) return;
          lastCode.current = { code, at: now };
          if (navigator.vibrate) navigator.vibrate(80);
          setLastSeen(code);
          onDetected(code);
          if (!keepOpen) onClose();
        },
        () => {}
      ).catch(() => setError("Couldn't open the camera. Allow camera access in the browser, or use a USB barcode scanner."));
    }, 60);

    return () => {
      clearTimeout(timer);
      if (html5?.isScanning) html5.stop().then(() => html5.clear()).catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <Modal title="Scan barcode" onClose={onClose}>
      <div id={boxId} className="w-full overflow-hidden rounded-lg bg-black min-h-[220px]" />
      {error ? <p className="text-sm text-red-600 mt-3">{error}</p>
        : <p className="help mt-3">Hold the barcode inside the box. {keepOpen && "Keep scanning, items are added one by one."}</p>}
      {lastSeen && <p className="text-sm mt-1">Last scanned: <b>{lastSeen}</b></p>}
    </Modal>
  );
}
