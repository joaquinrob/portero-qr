import { PushPrompt } from '@/components/calls/PushPrompt';
import { ResidentCalls } from '@/components/calls/ResidentCalls';

/** Todas las páginas del residente reciben llamadas del portero y mensajes dejados. */
export default function ResidentLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <PushPrompt />
      {children}
      <ResidentCalls />
    </>
  );
}
