import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { X, UserPlus, Search, AlertTriangle } from "lucide-react";
import {
  associarAgendamentosAViagem,
  getAcompanhantes,
  type Agendamento,
} from "@/lib/agendamentos";
import { lugaresDeAgendamento } from "@/lib/veiculos";
import type { Viagem } from "@/lib/viagens";

type Props = {
  viagem: Viagem;
  /** Todos os agendamentos carregados (nenhum novo é criado aqui). */
  rows: Agendamento[];
  /** Dados logísticos explícitos (usados quando a viagem ainda não tem pacientes). */
  motoristaId?: string | null;
  localSaida?: string | null;
  observacaoViagem?: string | null;
  onClose: () => void;
};


function norm(s: string | null | undefined): string {
  return (s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

/**
 * Seleciona agendamentos JÁ EXISTENTES (mesma data, mesmo município, sem veículo)
 * e os associa à viagem. Nunca cria agendamento nem paciente.
 */
export function AdicionarAgendadosViagemDialog({ viagem, rows, motoristaId, localSaida, observacaoViagem, onClose }: Props) {
  const qc = useQueryClient();
  const [busca, setBusca] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [salvando, setSalvando] = useState(false);

  const municipioViagem = norm(viagem.municipio_destino_principal);

  const disponiveis = useMemo(
    () =>
      rows
        .filter(
          (r) =>
            r.data_viagem === viagem.data_viagem &&
            r.status !== "Cancelado" &&
            !r.veiculo_id &&
            (!municipioViagem || norm(r.municipio_destino) === municipioViagem),
        )
        .sort((a, b) => a.nome_paciente.localeCompare(b.nome_paciente, "pt-BR")),
    [rows, viagem.data_viagem, municipioViagem],
  );

  const filtrados = useMemo(() => {
    const q = norm(busca);
    return q ? disponiveis.filter((r) => norm(r.nome_paciente).includes(q)) : disponiveis;
  }, [disponiveis, busca]);

  const ocupados = viagem.pacientes.reduce((s, p) => s + lugaresDeAgendamento(p), 0);
  const capacidade = viagem.veiculo?.capacidade ?? null;
  const restantes = capacidade === null ? null : Math.max(0, capacidade - ocupados);

  const selecionados = disponiveis.filter((r) => sel.has(r.id));
  const lugaresSelecionados = selecionados.reduce((s, r) => s + lugaresDeAgendamento(r), 0);
  const excedeu = restantes !== null && lugaresSelecionados > restantes;

  function toggle(r: Agendamento) {
    const lugares = lugaresDeAgendamento(r);
    setSel((prev) => {
      const next = new Set(prev);
      if (next.has(r.id)) {
        next.delete(r.id);
        return next;
      }
      if (restantes !== null && lugaresSelecionados + lugares > restantes) {
        toast.error(
          `Sem capacidade: ${r.nome_paciente} ocupa ${lugares} lugar(es) e restam ${restantes - lugaresSelecionados}.`,
        );
        return prev;
      }
      next.add(r.id);
      return next;
    });
  }

  async function confirmar() {
    if (sel.size === 0) {
      toast.error("Selecione ao menos um agendamento já existente.");
      return;
    }
    if (excedeu) {
      toast.error("Capacidade do veículo insuficiente para a seleção.");
      return;
    }
    setSalvando(true);
    try {
      const primeiro = viagem.pacientes[0];
      const res = await associarAgendamentosAViagem([...sel], {
        veiculo_id: viagem.veiculo_id,
        veiculo: viagem.veiculo?.nome ?? viagem.veiculo_nome ?? null,
        veiculo_placa: viagem.veiculo?.placa ?? viagem.veiculo_placa ?? null,
        motorista_id: viagem.modo_motorista === "plantao" ? null : (motoristaId ?? primeiro?.motorista_id ?? null),
        motorista_nome: viagem.modo_motorista === "plantao" ? null : (viagem.motorista_nome || null),
        motorista_telefone: viagem.modo_motorista === "plantao" ? null : (viagem.motorista_telefone || null),
        modo_motorista: viagem.modo_motorista ?? "motorista_definido",
        horario_saida: viagem.horario_saida,
        horario_retorno_previsto: viagem.horario_retorno_previsto || null,
        local_saida: localSaida ?? primeiro?.local_saida ?? null,
        observacao_viagem: observacaoViagem ?? primeiro?.observacao_viagem ?? null,
      });
      if (res.ok.length > 0) {
        toast.success(`${res.ok.length} paciente(s) adicionado(s) à viagem. Nenhum novo agendamento criado.`);
      }
      for (const e of res.erros) toast.error(e.mensagem);
      await qc.invalidateQueries({ queryKey: ["agendamentos"] });
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/40 grid place-items-center p-4" onClick={onClose}>
      <div
        className="bg-card rounded-xl shadow-xl max-w-2xl w-full max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="px-6 py-4 border-b flex items-start justify-between gap-3">
          <div>
            <h2 className="font-semibold">Adicionar pacientes já agendados</h2>
            <p className="text-xs text-muted-foreground">
              {viagem.veiculo_nome} · {viagem.veiculo_placa} · {viagem.municipio_destino_principal} ·{" "}
              {capacidade !== null ? (
                <span className="font-mono">
                  {ocupados}/{capacidade} ocupados ({restantes} livres)
                </span>
              ) : (
                "capacidade não informada"
              )}
            </p>
            <p className="text-xs text-muted-foreground">
              Apenas agendamentos existentes desta data e município, sem veículo.
            </p>
          </div>
          <button onClick={onClose} className="p-1 hover:bg-muted rounded">
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="px-6 pt-4">
          <div className="relative">
            <Search className="h-4 w-4 absolute left-2.5 top-2.5 text-muted-foreground" />
            <input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar paciente pelo nome"
              className="w-full h-9 pl-8 pr-3 border rounded text-sm bg-background outline-none"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-3">
          {filtrados.length === 0 ? (
            <p className="text-sm text-muted-foreground py-8 text-center">
              Nenhum paciente já agendado disponível para esta data e município.
            </p>
          ) : (
            <ul className="divide-y">
              {filtrados.map((r) => {
                const lugares = lugaresDeAgendamento(r);
                const acomp = getAcompanhantes(r).length;
                const marcado = sel.has(r.id);
                return (
                  <li key={r.id}>
                    <label className="flex items-start gap-3 py-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={marcado}
                        onChange={() => toggle(r)}
                        className="mt-1"
                      />
                      <span className="text-sm">
                        <span className="font-medium uppercase">{r.nome_paciente}</span>
                        <span className="block text-xs text-muted-foreground">
                          {r.horario_procedimento.slice(0, 5)} · {r.unidade_destino} ·{" "}
                          {lugares} passageiro(s){acomp > 0 ? ` (${acomp} acomp.)` : ""}
                          {r.bairro ? ` · ${r.bairro}` : ""}
                        </span>
                        {(r.necessita_maqueiro || r.necessidade_especial) && (
                          <span className="block text-xs text-warning font-medium">
                            {r.necessita_maqueiro ? "Necessita maqueiro" : "Necessidade especial"}
                          </span>
                        )}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {excedeu && (
          <div className="mx-6 mb-3 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-xs flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 text-destructive shrink-0" />
            <span>
              Seleção ocupa {lugaresSelecionados} lugar(es) e restam apenas {restantes}.
            </span>
          </div>
        )}

        <footer className="px-6 py-4 border-t flex items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">
            {sel.size} selecionado(s) · {lugaresSelecionados} lugar(es)
          </span>
          <div className="flex gap-2">
            <button onClick={onClose} className="h-9 px-4 rounded-lg border text-sm">
              Cancelar
            </button>
            <button
              onClick={confirmar}
              disabled={salvando || sel.size === 0 || excedeu}
              className="h-9 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-50"
            >
              <UserPlus className="h-4 w-4" /> {salvando ? "Adicionando..." : "Adicionar à viagem"}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
