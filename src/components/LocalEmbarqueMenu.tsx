import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, LoaderCircle, MapPin, RotateCcw } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { atualizarAgendamento } from "@/lib/agendamentos";
import { labelLocalEmbarque } from "@/lib/localEmbarque";

export interface LocalEmbarqueMenuProps {
  agendamentoId: string;
  valor: string | null | undefined;
  disabled?: boolean;
}

type LocalEmbarqueLogistica = "praca" | "polo" | null;

export function LocalEmbarqueMenu({
  agendamentoId,
  valor,
  disabled = false,
}: LocalEmbarqueMenuProps) {
  const queryClient = useQueryClient();
  const [salvando, setSalvando] = useState(false);
  const label = labelLocalEmbarque(valor);

  async function salvar(novoValor: LocalEmbarqueLogistica) {
    if (salvando || novoValor === valor) return;
    setSalvando(true);
    try {
      await atualizarAgendamento(agendamentoId, { local_embarque: novoValor });
      await queryClient.invalidateQueries({ queryKey: ["agendamentos"] });
      toast.success(novoValor ? `Embarque definido: ${labelLocalEmbarque(novoValor)}` : "Embarque voltou ao endereço residencial.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível alterar o local de embarque.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || salvando}
          className="h-7 max-w-36 justify-start px-2 text-[10px]"
          aria-label={label ? `Embarque: ${label}` : "Definir local de embarque"}
        >
          {salvando ? <LoaderCircle className="animate-spin" /> : <MapPin />}
          <span className="truncate">{label ? `Embarque: ${label}` : "Local de embarque"}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => void salvar("praca")}>
          {valor === "praca" && <Check />}
          Praça
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void salvar("polo")}>
          {valor === "polo" && <Check />}
          Polo
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void salvar(null)} disabled={!valor}>
          <RotateCcw />
          Limpar seleção
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}