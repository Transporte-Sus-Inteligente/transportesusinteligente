import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, Search } from "lucide-react";
import { PageHeader } from "@/components/AppShell";
import { listarProgramacoesHemodialise, formatarDiasSemana } from "@/lib/hemodialise";
import { listarVeiculos } from "@/lib/veiculos";
import { listarMotoristas } from "@/lib/motoristas";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/hemodialise/pacientes/")({
  head: () => ({ meta: [{ title: "Pacientes Hemodiálise" }] }),
  component: HemodialisePacientes,
});

type PacienteMini = { id: string; nome: string; cpf: string | null };

function HemodialisePacientes() {
  const [termo, setTermo] = useState("");
  const [somenteAtivos, setSomenteAtivos] = useState(true);

  const { data: progs = [], isLoading } = useQuery({
    queryKey: ["programacoes_hemodialise"],
    queryFn: listarProgramacoesHemodialise,
  });
  const { data: veiculos = [] } = useQuery({ queryKey: ["veiculos"], queryFn: listarVeiculos });
  const { data: motoristas = [] } = useQuery({ queryKey: ["motoristas"], queryFn: listarMotoristas });

  const pacIds = useMemo(() => [...new Set(progs.map((p) => p.paciente_id))], [progs]);
  const { data: pacientes = [] } = useQuery({
    queryKey: ["pacientes-hemodialise", pacIds.sort().join(",")],
    enabled: pacIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.from("pacientes").select("id, nome, cpf").in("id", pacIds);
      if (error) throw error;
      return (data as PacienteMini[]) ?? [];
    },
  });
  const pacMap = new Map(pacientes.map((p) => [p.id, p]));
  const vMap = new Map(veiculos.map((v) => [v.id, v]));
  const mMap = new Map(motoristas.map((m) => [m.id, m]));

  const filtradas = useMemo(() => {
    const t = termo.trim().toLowerCase();
    return progs.filter((p) => {
      if (somenteAtivos && !p.ativo) return false;
      if (!t) return true;
      const pac = pacMap.get(p.paciente_id);
      return (
        pac?.nome?.toLowerCase().includes(t) ||
        pac?.cpf?.toLowerCase().includes(t) ||
        p.municipio_clinica.toLowerCase().includes(t) ||
        (p.unidade_clinica ?? "").toLowerCase().includes(t)
      );
    });
  }, [progs, termo, somenteAtivos, pacMap]);

  return (
    <>
      <PageHeader
        title="Pacientes em Hemodiálise"
        description="Programações recorrentes cadastradas."
        actions={
          <Link
            to="/hemodialise/pacientes/novo"
            className="h-9 px-3 rounded bg-primary text-primary-foreground text-sm font-medium inline-flex items-center gap-2"
          >
            <Plus className="h-4 w-4" /> Nova programação
          </Link>
        }
      />
      <div className="p-6 space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex-1 min-w-64 flex items-center gap-2 rounded-lg border bg-card px-3 h-10">
            <Search className="h-4 w-4 text-muted-foreground" />
            <input
              value={termo}
              onChange={(e) => setTermo(e.target.value)}
              placeholder="Buscar por paciente, CPF, município ou clínica…"
              className="flex-1 bg-transparent outline-none text-sm"
            />
          </div>
          <label className="text-xs inline-flex items-center gap-2">
            <input type="checkbox" checked={somenteAtivos} onChange={(e) => setSomenteAtivos(e.target.checked)} />
            Somente ativos
          </label>
        </div>

        <div className="rounded-xl border bg-card overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="text-left px-3 py-2">Paciente</th>
                <th className="text-left px-3 py-2">Município</th>
                <th className="text-left px-3 py-2">Clínica</th>
                <th className="text-left px-3 py-2">Dias</th>
                <th className="text-left px-3 py-2">Sessão</th>
                <th className="text-left px-3 py-2">Veículo</th>
                <th className="text-left px-3 py-2">Motorista</th>
                <th className="text-left px-3 py-2">Vigência</th>
                <th className="text-left px-3 py-2">Status</th>
                <th className="px-3 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {isLoading && (
                <tr><td colSpan={10} className="px-3 py-6 text-center text-xs text-muted-foreground">Carregando…</td></tr>
              )}
              {!isLoading && filtradas.length === 0 && (
                <tr><td colSpan={10} className="px-3 py-6 text-center text-xs text-muted-foreground">Nenhuma programação encontrada.</td></tr>
              )}
              {filtradas.map((p) => {
                const pac = pacMap.get(p.paciente_id);
                const v = p.veiculo_id ? vMap.get(p.veiculo_id) : null;
                const m = p.motorista_id ? mMap.get(p.motorista_id) : null;
                return (
                  <tr key={p.id} className="border-t hover:bg-muted/30">
                    <td className="px-3 py-2">
                      <div className="font-medium">{pac?.nome ?? "—"}</div>
                      {pac?.cpf && <div className="text-[11px] text-muted-foreground">CPF {pac.cpf}</div>}
                    </td>
                    <td className="px-3 py-2">{p.municipio_clinica}</td>
                    <td className="px-3 py-2">{p.unidade_clinica ?? "—"}</td>
                    <td className="px-3 py-2 text-xs">{formatarDiasSemana(p.dias_semana)}</td>
                    <td className="px-3 py-2 font-mono text-xs">{p.horario_sessao?.slice(0, 5) ?? "—"}</td>
                    <td className="px-3 py-2">{v ? `${v.nome} · ${v.placa}` : "—"}</td>
                    <td className="px-3 py-2">{m?.nome ?? "—"}</td>
                    <td className="px-3 py-2 text-xs">
                      {p.data_inicio.split("-").reverse().join("/")}
                      {p.data_fim ? ` → ${p.data_fim.split("-").reverse().join("/")}` : ""}
                    </td>
                    <td className="px-3 py-2">
                      {p.ativo ? (
                        <span className="text-xs rounded-full bg-success/15 text-success border border-success/30 px-2 py-0.5">Ativo</span>
                      ) : (
                        <span className="text-xs rounded-full bg-muted text-muted-foreground border px-2 py-0.5">Inativo</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <Link
                        to="/hemodialise/pacientes/$id"
                        params={{ id: p.id }}
                        className="text-xs px-2 py-1 rounded border hover:bg-muted"
                      >
                        Editar
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
