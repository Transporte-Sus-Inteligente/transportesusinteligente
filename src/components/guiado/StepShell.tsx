import { ArrowLeft, ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";

export type StepShellProps = {
  /** Rótulo do grupo de etapas (ex.: "Paciente" ou "Agendamento"). */
  grupo: string;
  /** Índice 1-based da etapa dentro do grupo. */
  passo: number;
  total: number;
  pergunta: string;
  ajuda?: string;
  children: React.ReactNode;
  onVoltar?: () => void;
  onAvancar?: () => void;
  avancarLabel?: string;
  avancarHabilitado?: boolean;
  /** Rodapé alternativo (quando as ações são botões grandes na própria etapa). */
  rodape?: React.ReactNode;
};

/**
 * Casca visual do assistente: uma pergunta principal por tela, progresso discreto
 * no topo e ações fixas na região inferior (mobile-first, cartão amplo em telas maiores).
 */
export function StepShell({
  grupo,
  passo,
  total,
  pergunta,
  ajuda,
  children,
  onVoltar,
  onAvancar,
  avancarLabel = "Próximo",
  avancarHabilitado = true,
  rodape,
}: StepShellProps) {
  return (
    <div className="min-h-[70dvh] flex flex-col">
      <div className="px-3 pt-4 pb-2 sm:px-4 md:px-8 max-w-2xl w-full mx-auto">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          <span>{grupo}</span>
          <span className="flex items-center gap-1" aria-label={`Etapa ${passo} de ${total}`}>
            {Array.from({ length: total }, (_, i) => (
              <span
                key={i}
                className={cn(
                  "h-1.5 w-1.5 rounded-full",
                  i < passo ? "bg-primary" : "bg-muted-foreground/30",
                )}
              />
            ))}
          </span>
          <span className="normal-case font-normal">
            {passo} de {total}
          </span>
        </div>
      </div>

      <div className="flex-1 px-3 sm:px-4 md:px-8 pb-40 max-w-2xl w-full mx-auto">
        <div className="rounded-2xl border bg-card p-4 sm:p-5 md:p-7 shadow-sm overflow-hidden">
          <h2 className="text-xl md:text-2xl font-semibold text-foreground break-words">{pergunta}</h2>
          {ajuda && <p className="mt-1 text-sm text-muted-foreground break-words">{ajuda}</p>}
          <div className="mt-5 space-y-4">{children}</div>
        </div>
      </div>

      <div
        className="fixed bottom-0 left-0 right-0 z-30 border-t bg-card/95 backdrop-blur px-3 py-3 sm:px-4 md:px-8"
        style={{ paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom))" }}
      >
        <div className="max-w-2xl mx-auto flex items-center gap-2 sm:gap-3">
          {onVoltar && (
            <button
              type="button"
              onClick={onVoltar}
              className="inline-flex shrink-0 items-center gap-2 h-14 px-4 rounded-xl border text-base font-semibold hover:bg-muted"
            >
              <ArrowLeft className="h-4 w-4" /> <span className="hidden xs:inline sm:inline">Voltar</span>
            </button>
          )}
          {rodape ?? (
            onAvancar && (
              <button
                type="button"
                onClick={onAvancar}
                disabled={!avancarHabilitado}
                className="flex-1 min-w-0 inline-flex items-center justify-center gap-2 h-14 px-4 rounded-xl bg-primary text-primary-foreground text-base font-semibold disabled:opacity-50"
              >
                <span className="truncate">{avancarLabel}</span> <ArrowRight className="h-4 w-4 shrink-0" />
              </button>
            )
          )}
        </div>
      </div>
    </div>
  );
}


/** Campo de texto grande, confortável para uso em celular. */
export function CampoGrande(props: React.ComponentProps<"input">) {
  const { className, ...rest } = props;
  return (
    <input
      {...rest}
      className={cn(
        "w-full h-14 rounded-xl border bg-background px-4 text-lg outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
    />
  );
}

/** Botão de opção grande (respostas Sim/Não, quantidades, etc.). */
export function BotaoOpcao({
  ativo,
  className,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { ativo?: boolean }) {
  return (
    <button
      type="button"
      {...rest}
      className={cn(
        "h-14 px-4 rounded-xl border text-base font-semibold transition-colors",
        ativo ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted",
        className,
      )}
    />
  );
}
