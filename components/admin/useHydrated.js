"use client";

import { useEffect, useState } from "react";

/**
 * False on the server and on the first browser render, true right after.
 *
 * Use it for `forceRender={hydrated}` on an antd Modal whose form must stay
 * mounted while the modal is closed. A plain `forceRender` renders the hidden
 * dialog during hydration but not on the server, so React reports "Hydration
 * failed" and the dev overlay shows an error on that screen.
 */
export default function useHydrated() {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  return hydrated;
}
