// The per-icon modules of lucide-react-native that `icon.tsx` imports one by one (S3-MOB-17).
// They are outside the package's "exports" map, so TypeScript finds no types for them there;
// each one is the same component type as the package root's named export.
declare module "lucide-react-native/dist/esm/icons/*.mjs" {
  import type { LucideIcon } from "lucide-react-native";

  const icon: LucideIcon;
  export default icon;
}
