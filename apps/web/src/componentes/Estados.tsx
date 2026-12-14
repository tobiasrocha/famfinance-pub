import type { ReactNode } from "react";

export function Carregando() {
  return (
    <div role="status" className="space-y-3 py-4">
      <span className="sr-only">Carregando…</span>
      {["w-1/2", "w-full", "w-5/6"].map((largura) => (
        <div
          key={largura}
          className={`h-4 rounded-sm bg-border/30 motion-safe:animate-pulse ${largura}`}
        />
      ))}
    </div>
  );
}

export function Aviso({ children, alerta }: { children: ReactNode; alerta?: boolean }) {
  return (
    <div
      role={alerta ? "alert" : "status"}
      className="my-4 rounded-md border border-border bg-surface p-4"
    >
      {children}
    </div>
  );
}
