import type { DepartmentId } from "@corp/shared";
import type { Theme } from "./theme";

/** Department hues for WebGL materials (CSS uses the matching --dept-* tokens in tokens.css). */
const LIGHT: Record<DepartmentId, string> = {
  exec: "#a8742a",
  marketing: "#d6457a",
  engineering: "#2878c8",
  finance: "#4f9a2e",
  research: "#7a4fe0",
  people: "#b4469c",
  ops: "#5d7189",
};
const DARK: Record<DepartmentId, string> = {
  exec: "#d9a85c",
  marketing: "#ff6f9f",
  engineering: "#5aa8f0",
  finance: "#7fcb5b",
  research: "#a183ff",
  people: "#e27ccb",
  ops: "#93a7bf",
};

export const DEPT_HEX = LIGHT;
export const deptHex = (theme: Theme) => (theme === "dark" ? DARK : LIGHT);

export const deptVar = (d: DepartmentId) => `var(--dept-${d})`;
