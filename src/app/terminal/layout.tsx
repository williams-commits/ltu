import type { ReactNode } from "react";
import { AssetLogoProvider } from "@/components/asset-logo";

export default function ExplorerLayout({ children }: { children: ReactNode }) {
  return <AssetLogoProvider>{children}</AssetLogoProvider>;
}
