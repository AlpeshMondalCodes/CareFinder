import { createContext, useContext } from "react";
import type { CareController } from "../lib/careTypes";

export const CareContext = createContext<CareController | null>(null);

export function useCare(): CareController {
  const value = useContext(CareContext);
  if (!value) throw new Error("useCare must be used inside CareContext.");
  return value;
}
