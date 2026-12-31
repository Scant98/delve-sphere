import { Glass } from "@/components/glass";
import { Shell } from "@/components/shell";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return <><Shell>{children}</Shell><Glass /></>;
}
