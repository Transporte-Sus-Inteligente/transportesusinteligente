import type { ReactNode } from "react";
import { AlertTriangle, Car, HeartPulse, Stethoscope, Users, Ambulance, ShieldAlert } from "lucide-react";
import type { Agendamento } from "@/lib/agendamentos";
import { getRestricaoVeiculo } from "@/lib/veiculos";
import {
  temMaqueiro, temComorbidade, temCuidadosEspeciais, temAcompanhantePendente,
} from "@/lib/alertasOperacionais";
import { cn } from "@/lib/utils";

type Tom = "prioridade" | "comorbidade" | "cuidado" | "maqueiro" | "ambulancia" | "pendente" | "incompativel";

const TOM_CLASSES: Record<Tom, string> = {
  prioridade: "bg-alerta-prioridade text-alerta-prioridade-foreground border-alerta-prioridade",
  comorbidade: "bg-alerta-comorbidade text-alerta-comorbidade-foreground border-alerta-comorbidade",
  cuidado: "bg-alerta-cuidado text-alerta-cuidado-foreground border-alerta-cuidado",
  maqueiro: "bg-alerta-maqueiro text-alerta-maqueiro-foreground border-alerta-maqueiro",
  ambulancia: "bg-destructive text-destructive-foreground border-destructive",
  pendente: "bg-warning text-warning-foreground border-warning",
  incompativel: "bg-destructive text-destructive-foreground border-destructive",
};

export type AlertaBadgeProps = {
  tom: Tom;
  icon?: ReactNode;
  children: ReactNode;
  title?: string;
  /** `sm` para a tabela compacta, `md` para expansão e modais. */
  size?: "sm" | "md";
  className?: string;
};

export function AlertaBadge({ tom, icon, children, title, size = "sm", className }: AlertaBadgeProps) {
  return (
    <span
      title={title}
      className={cn(
        "inline-flex items-center gap-1 rounded-full border font-semibold whitespace-nowrap shadow-sm",
        size === "sm" ? "text-[10px] px-1.5 py-0.5" : "text-[11px] px-2.5 py-1",
        TOM_CLASSES[tom],
        className,
      )}
    >
      {icon}
      {children}
    </span>
  );
}

const ICON_SM = "h-3 w-3";

/**
 * Badges de alerta operacional. Nunca exibe conteúdo clínico — apenas o rótulo.
 * O texto completo permanece na expansão e nos modais.
 */
export function AlertasBadges({
  row,
  size = "sm",
  incluirPendencias = true,
  className,
}: {
  row: Agendamento;
  size?: "sm" | "md";
  incluirPendencias?: boolean;
  className?: string;
}) {
  const rest = getRestricaoVeiculo(row);
  const itens: ReactNode[] = [];

  if (temMaqueiro(row)) {
    itens.push(
      <AlertaBadge key="maq" tom="maqueiro" size={size} icon={<HeartPulse className={ICON_SM} />} title="Paciente necessita de maqueiro para embarque e desembarque">
        Maqueiro
      </AlertaBadge>,
    );
  }
  if (temComorbidade(row)) {
    itens.push(
      <AlertaBadge key="com" tom="comorbidade" size={size} icon={<AlertTriangle className={ICON_SM} />} title="Há comorbidade informada — ver detalhes na expansão do paciente">
        Comorbidade informada
      </AlertaBadge>,
    );
  }
  if (temCuidadosEspeciais(row)) {
    itens.push(
      <AlertaBadge key="cui" tom="cuidado" size={size} icon={<Stethoscope className={ICON_SM} />} title="Há cuidados especiais para o transporte — ver detalhes na expansão do paciente">
        Cuidado especial
      </AlertaBadge>,
    );
  }
  if (rest === "carro_passeio") {
    itens.push(
      <AlertaBadge key="pri" tom="prioridade" size={size} icon={<Car className={ICON_SM} />} title="Prioridade operacional: carro de passeio. Não bloqueia outros veículos, mas exige ciência da logística.">
        Prioridade: carro de passeio
      </AlertaBadge>,
    );
  }
  if (rest === "ambulancia") {
    itens.push(
      <AlertaBadge key="amb" tom="ambulancia" size={size} icon={<Ambulance className={ICON_SM} />} title="Ambulância obrigatória — outros veículos são bloqueados">
        Ambulância obrigatória
      </AlertaBadge>,
    );
  }
  if (rest === "carro_passeio_ou_ambulancia") {
    itens.push(
      <AlertaBadge key="pa" tom="ambulancia" size={size} icon={<Ambulance className={ICON_SM} />} title="Aceita apenas carro de passeio ou ambulância">
        Carro de passeio ou ambulância
      </AlertaBadge>,
    );
  }
  if (incluirPendencias && temAcompanhantePendente(row)) {
    itens.push(
      <AlertaBadge key="acp" tom="pendente" size={size} icon={<Users className={ICON_SM} />} title="Acompanhante previsto ainda não identificado">
        Acompanhante pendente
      </AlertaBadge>,
    );
  }

  if (itens.length === 0) return null;
  return <div className={cn("flex flex-wrap gap-1", className)}>{itens}</div>;
}

export function BadgePrioridadeNaoAtendida({ size = "sm" }: { size?: "sm" | "md" }) {
  return (
    <AlertaBadge tom="incompativel" size={size} icon={<ShieldAlert className={ICON_SM} />} title="A prioridade por carro de passeio não foi atendida neste transporte">
      Prioridade não atendida
    </AlertaBadge>
  );
}
