"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import jsQR from "jsqr";
import { buttonClass } from "@/components/ui";

// Reads QR passes with the device camera. Safari on iPad has no built-in
// barcode reader, hence jsQR.
export function Scanner() {
  const router = useRouter();
  const video = useRef<HTMLVideoElement>(null);
  const [on, setOn] = useState(false);
  // An iPad on a stand faces the parent, so staff may want the front camera.
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!on) return;
    let stopped = false;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setInterval> | undefined;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });

    function read() {
      const el = video.current;
      if (!el || !ctx || !el.videoWidth) return;
      // Full camera resolution is slow to search and no more accurate.
      const scale = Math.min(1, 640 / el.videoWidth);
      canvas.width = Math.round(el.videoWidth * scale);
      canvas.height = Math.round(el.videoHeight * scale);
      ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
      const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const text = jsQR(img.data, img.width, img.height)?.data;
      if (!text) return;
      const token = /\/care\/([A-Za-z0-9_-]{22})$/.exec(text)?.[1];
      if (!token) {
        setMessage("That isn't a Ri'aya child pass.");
        return;
      }
      clearInterval(timer);
      setMessage("Opening…");
      router.push(`/admin/care/${token}`);
    }

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: facing },
        });
        // Closed while the permission prompt was up.
        if (stopped || !video.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        video.current.srcObject = stream;
        await video.current.play();
        timer = setInterval(read, 200);
      } catch {
        if (stopped) return;
        setOn(false);
        setMessage(
          "The camera didn't open. Allow camera access for riaya.ca in this device's settings, or find the child by name.",
        );
      }
    })();

    return () => {
      stopped = true;
      clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [on, facing, router]);

  return (
    <div className="space-y-3">
      {on ? (
        <>
          <video
            ref={video}
            playsInline
            muted
            className="aspect-square w-full rounded-xl bg-black object-cover"
          />
          <div className="flex gap-2">
            <button
              type="button"
              className={`${buttonClass("secondary")} flex-1 py-3`}
              onClick={() =>
                setFacing(facing === "user" ? "environment" : "user")
              }
            >
              Switch camera
            </button>
            <button
              type="button"
              className={`${buttonClass("secondary")} flex-1 py-3`}
              onClick={() => setOn(false)}
            >
              Stop
            </button>
          </div>
        </>
      ) : (
        <button
          type="button"
          className={`${buttonClass()} w-full py-6 text-xl`}
          onClick={() => {
            setMessage(null);
            setOn(true);
          }}
        >
          Scan a QR pass
        </button>
      )}
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
    </div>
  );
}
