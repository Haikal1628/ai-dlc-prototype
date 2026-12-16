import { AidlcProvider } from "@/features/aidlc/store";
import { AidlcShell } from "@/features/aidlc/shell";
import { NameMark, NameWordmark } from "@/features/aidlc/brand";

export default function AidlcLayout({ children }: { children: React.ReactNode }) {
  return (
    <AidlcProvider>
      <AidlcShell mark={<NameMark />} wordmark={<NameWordmark />}>{children}</AidlcShell>
    </AidlcProvider>
  );
}
