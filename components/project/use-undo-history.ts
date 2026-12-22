import { useCallback, useEffect, useRef, useState } from "react";

const COALESCE_MS = 1000;
const MAX_STEPS = 200;

export function useUndoHistory(path: string, value: string | undefined, setValue: (next: string) => void) {
  const undoStacks = useRef<Record<string, string[]>>({});
  const redoStacks = useRef<Record<string, string[]>>({});
  const prev = useRef<{ path: string; value: string | undefined }>({ path, value });
  const skip = useRef(false);
  const lastAt = useRef(0);
  const [, setTick] = useState(0);

  useEffect(() => {
    const p = prev.current;
    if (p.path !== path) {
      prev.current = { path, value };
      return;
    }
    if (value === p.value) return;
    if (skip.current) {
      skip.current = false;
      prev.current = { path, value };
      return;
    }
    if (p.value !== undefined) {
      const stack = undoStacks.current[path] ?? [];
      undoStacks.current[path] = stack;
      const now = Date.now();
      const small = Math.abs((value ?? "").length - p.value.length) <= 2;
      if (!(small && stack.length > 0 && now - lastAt.current < COALESCE_MS)) {
        stack.push(p.value);
        if (stack.length > MAX_STEPS) stack.shift();
      }
      lastAt.current = now;
      redoStacks.current[path] = [];
    }
    prev.current = { path, value };
    setTick((t) => t + 1);
  }, [path, value]);

  const undo = useCallback(() => {
    const stack = undoStacks.current[path];
    const target = stack?.pop();
    if (target === undefined || value === undefined) return;
    const redoStack = redoStacks.current[path] ?? [];
    redoStacks.current[path] = redoStack;
    redoStack.push(value);
    skip.current = true;
    lastAt.current = 0;
    setValue(target);
    setTick((t) => t + 1);
  }, [path, value, setValue]);

  const redo = useCallback(() => {
    const stack = redoStacks.current[path];
    const target = stack?.pop();
    if (target === undefined || value === undefined) return;
    const undoStack = undoStacks.current[path] ?? [];
    undoStacks.current[path] = undoStack;
    undoStack.push(value);
    skip.current = true;
    lastAt.current = 0;
    setValue(target);
    setTick((t) => t + 1);
  }, [path, value, setValue]);

  return {
    undo,
    redo,
    canUndo: (undoStacks.current[path]?.length ?? 0) > 0,
    canRedo: (redoStacks.current[path]?.length ?? 0) > 0,
  };
}
