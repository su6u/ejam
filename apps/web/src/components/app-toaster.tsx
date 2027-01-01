"use client";

import dynamic from "next/dynamic";

/**
 * loaded after hydration: the toaster is an empty aria-live region until a toast is queued,
 * and sonner keeps queued toasts in a module-level store, so a toast fired before the chunk
 * lands still shows once it mounts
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
