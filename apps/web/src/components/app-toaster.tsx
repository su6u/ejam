"use client";

import dynamic from "next/dynamic";

/**
 * Sonner's toaster renders an aria-live region that stays empty until a toast is
 * queued, so it does not need to be in any route's initial bundle. Loading it
 * after hydration keeps ~12 kB brotli of JS off the critical path; sonner keeps
 * queued toasts in a module-level store, so a toast fired before the chunk lands
 * still shows up once it mounts.
 */
const Toaster = dynamic(() => import("sonner").then((mod) => mod.Toaster), {
  ssr: false,
});

export function AppToaster() {
  return (
    <Toaster
      position="bottom-right"
      toastOptions={{
        style: {
          fontFamily: "var(--font-sans)",
        },
      }}
    />
  );
}
