import { useEffect, useRef } from 'react';

const handlers = [];
let nextOrder = 1;

export function useBackHandler(isActive, onBack, priority = 10) {
  const callbackRef = useRef(onBack);
  callbackRef.current = onBack;

  useEffect(() => {
    if (!isActive) return undefined;

    const entry = {
      order: nextOrder++,
      priority,
      fn: () => callbackRef.current?.(),
    };
    handlers.push(entry);

    return () => {
      const idx = handlers.indexOf(entry);
      if (idx !== -1) handlers.splice(idx, 1);
    };
  }, [isActive, priority]);
}

export function runTopBackHandler() {
  if (handlers.length === 0) return false;
  const sorted = [...handlers].sort((a, b) =>
    b.priority !== a.priority ? b.priority - a.priority : b.order - a.order
  );
  const top = sorted[0];
  if (top?.fn) {
    top.fn();
    return true;
  }
  return false;
}
