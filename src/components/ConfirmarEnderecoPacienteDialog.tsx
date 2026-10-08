import { useEffect, useState } from "react";
import { toast } from "sonner";
import { buscarLogradourosCep } from "@/lib/ceps.functions";
import { atualizarEnderecoPaciente, type Paciente } from "@/lib/pacientes";

type Endereco = Pick<
  Paciente,
  "cep" | "logradouro" | "numero" | "complemento" | "bairro" | "cidade" | "estado"
>;

type Props = {
  paciente: Paciente;
  open: boolean;
  onConfirm: (paciente: Paciente) => void;
  onClose?: () => void;
};

export function ConfirmarEnderecoPacienteDialog({
  paciente,
  open,
  onConfirm,
  onClose,
}: Props) {
  const [corrigindo, setCorrigindo] = useState(false);
  const [saving, setSaving] = useState(false);
  const [v, setV] = useState<Endereco>(() => ({
    cep: paciente.cep,
    logradouro: paciente.logradouro,
    numero: paciente.numero,
    complemento: paciente.complemento,
    bairro: paciente.bairro,
    cidade: paciente.cidade,
    estado: paciente.estado,
  }));
  const [sugestoes, setSugestoes] = useState<Array<{
    cep: string | null;
    logradouro: string | null;
    bairro: string | null;
    municipio: string | null;
    uf: string | null;
  }>>([]);

  useEffect(() => {
    if (!open) return;
    setCorrigindo(false);
    setSugestoes([]);
    setV({
      cep: paciente.cep,
      logradouro: paciente.logradouro,
      numero: paciente.numero,
      complemento: paciente.complemento,
      bairro: paciente.bairro,
      cidade: paciente.cidade,
      estado: paciente.estado,
    });
  }, [open, paciente]);

  if (!open) return null;

  function up<K extends keyof Endereco>(campo: K, valor: Endereco[K]) {
    setV((atual) => ({ ...atual, [campo]: valor }));
  }

  async function buscarRua() {
    if (!v.logradouro || v.logradouro.trim().length < 3) return;
    try {
      const rows = await buscarLogradourosCep({
        data: { logradouro: v.logradouro, municipio: v.cidade },
      });
      setSugestoes(rows);
      if (rows.length === 0) toast.info("Nenhum endereço compatível foi encontrado.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível buscar o logradouro.");
    }
  }

  function selecionarSugestao(s: (typeof sugestoes)[number]) {
    setV((atual) => ({
      ...atual,
      cep: s.cep,
      logradouro: s.logradouro,
      bairro: s.bairro,
      cidade: s.municipio,
      estado: s.uf,
    }));
    setSugestoes([]);
  }

  async function salvar() {
    setSaving(true);
    try {
      const atualizado = await atualizarEnderecoPaciente(paciente.id, v);
      toast.success("Endereço atualizado.");
      onConfirm(atualizado);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível atualizar o endereço.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[70] bg-black/50 grid place-items-center p-4">
      <div className="bg-card rounded-xl border shadow-2xl max-w-lg w-full max-h-[90vh] overflow-auto">
        <header className="px-6 py-4 border-b">
          <h2 className="font-semibold">CONFIRMAR ENDEREÇO DO PACIENTE</h2>
          <p className="text-xs text-muted-foreground mt-1">{paciente.nome}</p>
        </header>

        <div className="p-6 space-y-3 text-sm">
          {!corrigindo ? (
            <div className="rounded-lg border bg-muted/30 p-4 space-y-1">
              <div><strong>CEP:</strong> {paciente.cep || "—"}</div>
              <div><strong>Logradouro:</strong> {paciente.logradouro || "—"}</div>
              <div><strong>Número:</strong> {paciente.numero || "—"}</div>
              <div><strong>Complemento:</strong> {paciente.complemento || "—"}</div>
              <div><strong>Bairro:</strong> {paciente.bairro || "—"}</div>
              <div><strong>Cidade:</strong> {paciente.cidade || "—"}</div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {([
                ["cep", "CEP"],
                ["logradouro", "Logradouro"],
                ["numero", "Número"],
                ["complemento", "Complemento"],
                ["bairro", "Bairro"],
                ["cidade", "Cidade"],
                ["estado", "UF"],
              ] as const).map(([campo, label]) => (
                <label key={campo} className={campo === "logradouro" ? "md:col-span-2" : ""}>
                  <span className="block text-xs font-medium text-muted-foreground mb-1">{label}</span>
                  <input
                    className="w-full h-10 rounded border bg-background px-3 text-sm"
                    value={v[campo] ?? ""}
                    onChange={(e) => up(campo, e.target.value)}
                    onBlur={campo === "logradouro" ? () => void buscarRua() : undefined}
                  />
                </label>
              ))}

              {sugestoes.length > 0 && (
                <div className="md:col-span-2 rounded-lg border overflow-hidden">
                  {sugestoes.map((s, i) => (
                    <button
                      key={`${s.cep}-${i}`}
                      type="button"
                      onClick={() => selecionarSugestao(s)}
                      className="w-full text-left px-3 py-2 border-t first:border-t-0 hover:bg-muted"
                    >
                      <div className="font-medium">{s.logradouro || "Logradouro"}</div>
                      <div className="text-xs text-muted-foreground">
                        {s.bairro || "—"} · {s.municipio || "—"} · CEP {s.cep || "—"}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <footer className="px-6 py-4 border-t flex justify-end gap-2">
          {onClose && (
            <button type="button" onClick={onClose} className="h-10 px-4 rounded border text-sm">
              Cancelar
            </button>
          )}
          {!corrigindo ? (
            <>
              <button type="button" onClick={() => setCorrigindo(true)} className="h-10 px-4 rounded border text-sm">
                Corrigir endereço
              </button>
              <button type="button" onClick={() => onConfirm(paciente)} className="h-10 px-4 rounded bg-primary text-primary-foreground text-sm font-semibold">
                Endereço está correto
              </button>
            </>
          ) : (
            <button type="button" onClick={() => void salvar()} disabled={saving} className="h-10 px-4 rounded bg-primary text-primary-foreground text-sm font-semibold disabled:opacity-60">
              {saving ? "Salvando…" : "Salvar endereço"}
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}