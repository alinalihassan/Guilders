import { useState } from "react";

/** Runs what was confirmed, and closes once it worked. What went wrong is for `run` to say. */
export function useConfirming(run: () => unknown, close: () => void) {
  const [isPending, setIsPending] = useState(false);

  const confirm = async () => {
    setIsPending(true);
    try {
      await run();
      close();
    } catch {
      // Stays open, to try again.
    }
    setIsPending(false);
  };

  return { isPending, confirm };
}
