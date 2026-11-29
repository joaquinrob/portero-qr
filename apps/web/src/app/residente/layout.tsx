import { ResidentCalls } from '@/components/calls/ResidentCalls';

/** Todas las páginas del residente reciben llamadas del portero. */
export default function ResidentLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <ResidentCalls />
    </>
  );
}
