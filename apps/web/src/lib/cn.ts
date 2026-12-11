import clsx, { type ClassValue } from "clsx";

/** Class-name joiner (no Tailwind merging: variants are explicit maps, never overridden by callers). */
export const cn = (...inputs: ClassValue[]): string => clsx(inputs);
