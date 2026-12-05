import RAPIER from "@dimforge/rapier3d-compat";

let initialization: Promise<void> | null = null;

/** Share one WASM initialization across character and vehicle physics worlds. */
export function initializeRapier(): Promise<void> {
  if (!initialization) {
    initialization = RAPIER.init().catch((error) => {
      initialization = null;
      throw error;
    });
  }
  return initialization;
}
