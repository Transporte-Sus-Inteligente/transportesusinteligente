import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEnderecoAutoFill } from "@/hooks/useEnderecoAutoFill";
import { normalizarCEP } from "@/lib/cep";
import { toast } from "sonner";
import { PageHeader } from "@/components/AppShell";
import { useAuth } from "@/lib/auth";
import {
  listarUnidades, criarUnidade, atualizarUnidade, removerUnidade,
  importarPlanilhaUnidades, listarImportacoes, gerarModeloPlanilhaUnidades, buscarUnidadesSemelhantes,
  formatarCEP, type Unidade, type UnidadeInsert, type RelatorioImportacaoUnidades,
} from "@/lib/unidades";
import { Upload, FileDown, Plus, Search, Trash2, Pencil, Hospital, Lock } from "lucide-react";

export const Route = createFileRoute("/unidades")({
  head: () => ({
    meta: [
      { title: "Unidades de Saúde — Transporte de Pacientes" },
      { name: "description", content: "Base de unidades de saúde para destinos de transporte." },
    ],
  }),
  component: UnidadesPage,
});

function vazia(): UnidadeInsert {
  return { nome: "", endereco: "", cep: "", bairro: "", municipio: "", estado: "", complemento: "", referencia: "" };
}

function UnidadesPage() {
  const { loading, isAdmin, isLogistica, isMarcacao, isAprovado } = useAuth();
  if (loading) return <div className="p-10 text-sm text-muted-foreground">Carregando…</div>;
  if (!isAprovado || !(isAdmin || isLogistica || isMarcacao)) {
    return (
      <div className="p-10 max-w-md mx-auto text-center space-y-2">
        <Lock className="h-8 w-8 mx-auto text-muted-foreground" />
        <h2 className="font-semibold">Acesso restrito</h2>
        <p className="text-sm text-muted-foreground">Apenas Administrador, Logística ou Agendamento podem acessar a base de unidades.</p>
      </div>
    );
  }
  // Editar/excluir/importar seguem exclusivos de Admin e Logística.
  const podeEditar = isAdmin || isLogistica;
  // Agendamento (Marcação) pode consultar e cadastrar novas unidades.
  const podeCriar = podeEditar || isMarcacao;
  const qc = useQueryClient();
  const [termo, setTermo] = useState("");
  const [editando, setEditando] = useState<Unidade | null>(null);
  const [criando, setCriando] = useState<UnidadeInsert | null>(null);
  const [importando, setImportando] = useState(false);

  const { data: unidades = [], isLoading } = useQuery({
    queryKey: ["unidades", termo],
    queryFn: () => listarUnidades(termo),
  });

  const filtradas = useMemo(() => unidades, [unidades]);

  async function excluir(u: Unidade) {
    if (!confirm(`Excluir a unidade "${u.nome}"?`)) return;
    try { await removerUnidade(u.id); toast.success("Unidade removida."); qc.invalidateQueries({ queryKey: ["unidades"] }); }
    catch (err) { toast.error((err as Error).message); }
  }

  return (
    <>
      <PageHeader
        title="Unidades de Saúde"
        description="Base de unidades para destinos do transporte. Importe planilha ou cadastre manualmente."
        actions={
          <div className="flex items-center gap-2">
            {podeEditar && (
              <>
                <button onClick={() => gerarModeloPlanilhaUnidades()} className="inline-flex items-center gap-1.5 h-9 px-3 rounded border text-xs hover:bg-muted">
                  <FileDown className="h-3.5 w-3.5" /> Modelo de planilha
                </button>
                <button onClick={() => setImportando(true)} className="inline-flex items-center gap-1.5 h-9 px-3 rounded border text-xs hover:bg-muted">
                  <Upload className="h-3.5 w-3.5" /> Importar planilha
                </button>
              </>
            )}
            {podeCriar && (
              <button onClick={() => setCriando(vazia())} className="inline-flex items-center gap-1.5 h-9 px-3 rounded bg-primary text-primary-foreground text-xs">
                <Plus className="h-3.5 w-3.5" /> Nova unidade
              </button>
            )}
          </div>
        }
      />

      <div className="p-8 space-y-4">
        <div className="rounded-xl border bg-card p-3 flex items-center gap-2">
          <Search className="h-4 w-4 text-muted-foreground" />
          <input
            placeholder="Buscar por nome, CEP, bairro ou município…"
            value={termo}
            onChange={(e) => setTermo(e.target.value)}
            className="flex-1 bg-transparent outline-none text-sm h-9"
          />
        </div>

        <div className="rounded-xl border bg-card overflow-hidden">
          <table className="w-full text-sm">
            <thead className="text-xs uppercase text-muted-foreground bg-muted/40">
              <tr>
                <th className="text-left px-4 py-2">Unidade</th>
                <th className="text-left px-4 py-2">Endereço</th>
                <th className="text-left px-4 py-2">Bairro</th>
                <th className="text-left px-4 py-2">Município/UF</th>
                <th className="text-left px-4 py-2">CEP</th>
                {podeEditar && <th className="text-right px-4 py-2 w-28">Ações</th>}
              </tr>
            </thead>
            <tbody>
              {isLoading && (
                <tr><td colSpan={6} className="px-4 py-10 text-center text-muted-foreground text-xs">Carregando…</td></tr>
              )}
              {!isLoading && filtradas.length === 0 && (
                <tr><td colSpan={6} className="px-4 py-10 text-center text-muted-foreground text-xs">
                  <Hospital className="h-6 w-6 mx-auto mb-2 opacity-50" />
                  Nenhuma unidade cadastrada ainda.
                </td></tr>
              )}
              {filtradas.map((u) => (
                <tr key={u.id} className="border-t">
                  <td className="px-4 py-2 font-medium">{u.nome}</td>
                  <td className="px-4 py-2">{u.endereco}{u.complemento ? ` — ${u.complemento}` : ""}</td>
                  <td className="px-4 py-2">{u.bairro}</td>
                  <td className="px-4 py-2">{u.municipio}/{u.estado}</td>
                  <td className="px-4 py-2 font-mono text-xs">{formatarCEP(u.cep)}</td>
                  {podeEditar && (
                    <td className="px-4 py-2 text-right">
                      <button onClick={() => setEditando(u)} className="inline-flex items-center justify-center h-7 w-7 rounded hover:bg-muted" title="Editar">
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button onClick={() => excluir(u)} className="inline-flex items-center justify-center h-7 w-7 rounded hover:bg-destructive/10 text-destructive" title="Excluir">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {podeEditar && <HistoricoImportacoes />}

        <p className="text-xs text-muted-foreground">
          Total: {filtradas.length} unidade(s). <Link to="/agenda" className="text-primary underline">Voltar para a Agenda</Link>
        </p>
      </div>

      {(criando || editando) && (
        <UnidadeForm
          value={editando ?? criando!}
          editandoId={editando?.id ?? null}
          onClose={() => { setCriando(null); setEditando(null); }}
          onSaved={() => {
            // Atualiza a listagem e os seletores de unidade usados no agendamento (sem F5).
            qc.invalidateQueries({ queryKey: ["unidades"] });
            qc.invalidateQueries({ queryKey: ["unidades-todas"] });
            setCriando(null); setEditando(null);
          }}
        />
      )}

      {importando && (
        <ImportarModal
          onClose={() => setImportando(false)}
          onFinish={() => { qc.invalidateQueries({ queryKey: ["unidades", "importacoes-unidades"] }); }}
        />
      )}
    </>
  );
}

function UnidadeForm({ value, editandoId, onClose, onSaved }: { value: UnidadeInsert | Unidade; editandoId: string | null; onClose: () => void; onSaved: () => void }) {
  const [v, setV] = useState<UnidadeInsert>({ ...(value as UnidadeInsert) });
  const [saving, setSaving] = useState(false);
  // Candidatas a duplicidade no mesmo município; nunca unificam automaticamente.
  const [semelhantes, setSemelhantes] = useState<Unidade[] | null>(null);
  const [confirmadoNova, setConfirmadoNova] = useState(false);
  const { buscarEndereco, loading: buscandoCep } = useEnderecoAutoFill();

  function up<K extends keyof UnidadeInsert>(k: K, val: UnidadeInsert[K]) {
    setV((s: any) => ({ ...s, [k]: val }));
  }

  useEffect(() => {
    const cep = normalizarCEP(v.cep);
    if (cep.length === 8) {
      const timer = setTimeout(async () => {
        const res = await buscarEndereco(cep);
        if (res) {
          setV(s => ({
            ...s,
            endereco: res.logradouro || s.endereco,
            bairro: res.bairro || s.bairro,
            municipio: res.cidade || s.municipio,
            estado: res.estado || s.estado,
          }));
          if (res.origem === "local") {
            toast.success("Endereço preenchido via base interna oficial.");
          }
        }
      }, 500);
      return () => clearTimeout(timer);
    }
  }, [v.cep]);
  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      if (editandoId) {
        await atualizarUnidade(editandoId, v);
        toast.success("Unidade atualizada.");
      } else {
        if (!confirmadoNova) {
          const candidatas = await buscarUnidadesSemelhantes(v.nome ?? "", v.municipio ?? "");
          if (candidatas.length > 0) {
            setSemelhantes(candidatas);
            setSaving(false);
            return;
          }
        }
        await criarUnidade(v);
        toast.success("Unidade cadastrada.");
      }
      onSaved();
    } catch (err) { toast.error((err as Error).message); }
    finally { setSaving(false); }
  }
  return (
    <div className="fixed inset-0 bg-black/40 grid place-items-center z-50 p-4" onClick={onClose}>
      <div className="bg-card rounded-xl border shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-auto" onClick={(e) => e.stopPropagation()}>
        <div className="px-6 py-4 border-b">
          <h2 className="font-semibold">{editandoId ? "Editar unidade" : "Nova unidade"}</h2>
        </div>

        {semelhantes && semelhantes.length > 0 && (
          <div className="mx-6 mt-4 rounded-lg border border-warning/40 bg-warning/5 p-4 space-y-3">
            <p className="text-sm font-semibold text-warning-foreground">
              Encontramos unidades possivelmente correspondentes.
            </p>
            <ul className="space-y-2">
              {semelhantes.map((u) => (
                <li key={u.id} className="rounded border bg-card p-2 flex items-start justify-between gap-2">
                  <div className="text-xs">
                    <div className="font-semibold">{u.nome}</div>
                    <div className="text-muted-foreground">{u.endereco} — {u.bairro}, {u.municipio}/{u.estado}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => { toast.success(`Unidade já cadastrada: ${u.nome}`); onClose(); }}
                    className="h-8 px-3 rounded border text-xs whitespace-nowrap hover:bg-muted"
                  >
                    Usar esta unidade
                  </button>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => setSemelhantes(null)} className="h-9 px-3 rounded border text-xs">
                Revisar dados
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={async () => {
                  setConfirmadoNova(true);
                  setSemelhantes(null);
                  setSaving(true);
                  try {
                    await criarUnidade(v);
                    toast.success("Unidade cadastrada.");
                    onSaved();
                  } catch (err) { toast.error((err as Error).message); }
                  finally { setSaving(false); }
                }}
                className="h-9 px-3 rounded bg-primary text-primary-foreground text-xs font-semibold disabled:opacity-50"
              >
                É uma nova instituição — cadastrar
              </button>
            </div>
          </div>
        )}
        <form onSubmit={salvar} className="p-6 grid grid-cols-1 md:grid-cols-2 gap-3">
          <L label="Nome *" full><input required className="cinp" value={v.nome ?? ""} onChange={(e) => up("nome", e.target.value)} /></L>
          <L label="Endereço *" full><input required className="cinp" value={v.endereco ?? ""} onChange={(e) => up("endereco", e.target.value)} /></L>
          <L label="CEP *"><input required className="cinp" value={v.cep ?? ""} onChange={(e) => up("cep", e.target.value)} /></L>
          <L label="Bairro *"><input required className="cinp" value={v.bairro ?? ""} onChange={(e) => up("bairro", e.target.value)} /></L>
          <L label="Município *"><input required className="cinp" value={v.municipio ?? ""} onChange={(e) => up("municipio", e.target.value)} /></L>
          <L label="UF *"><input required maxLength={2} className="cinp" value={v.estado ?? ""} onChange={(e) => up("estado", e.target.value.toUpperCase())} /></L>
          <L label="Complemento" full><input className="cinp" value={v.complemento ?? ""} onChange={(e) => up("complemento", e.target.value)} /></L>
          <L label="Ponto de referência" full><input className="cinp" value={v.referencia ?? ""} onChange={(e) => up("referencia", e.target.value)} /></L>
          <div className="md:col-span-2 flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="h-10 px-4 rounded border text-sm">Cancelar</button>
            <button type="submit" disabled={saving} className="h-10 px-4 rounded bg-primary text-primary-foreground text-sm">
              {saving ? "Salvando…" : "Salvar"}
            </button>
          </div>
        </form>
        <style>{`
          .cinp { width:100%; height:2.5rem; padding:0 0.75rem; border:1px solid var(--color-border); border-radius:0.5rem; background:var(--color-card); font-size:0.875rem; outline:none; }
          .cinp:focus { border-color: var(--color-primary); }
        `}</style>
      </div>
    </div>
  );
}

function L({ label, full, children }: { label: string; full?: boolean; children: React.ReactNode }) {
  return (
    <label className={`block text-xs space-y-1 ${full ? "md:col-span-2" : ""}`}>
      <span className="text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

function ImportarModal({ onClose, onFinish }: { onClose: () => void; onFinish: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [relatorio, setRelatorio] = useState<RelatorioImportacaoUnidades | null>(null);
  const [erroGeral, setErroGeral] = useState<string | null>(null);

  async function processar(e: React.FormEvent) {
    e.preventDefault();
    if (!file) { toast.error("Selecione um arquivo primeiro."); return; }
    setLoading(true);
    setErroGeral(null);
    try {
      const r = await importarPlanilhaUnidades(file);
      setRelatorio(r);
      onFinish();
      if (r.criadas + r.atualizadas === 0) {
        toast.error(`Nenhuma unidade importada. ${r.ignoradas} linha(s) ignoradas.`);
      } else {
        toast.success(`Importação concluída: ${r.criadas} criadas, ${r.atualizadas} atualizadas.`);
      }
    } catch (err) {
      const msg = (err as Error).message || "Erro desconhecido na importação.";
      setErroGeral(msg);
      toast.error(msg);
    } finally { setLoading(false); }
  }
  return (
    <div className="fixed inset-0 bg-black/40 grid place-items-center z-50 p-4" onClick={onClose}>
      <div className="bg-card rounded-xl border shadow-2xl max-w-xl w-full" onClick={(e) => e.stopPropagation()}>
        <div className="px-6 py-4 border-b">
          <h2 className="font-semibold">Importar unidades por planilha</h2>
          <p className="text-xs text-muted-foreground">Aceita .xlsx, .xls ou .csv. Use o modelo para garantir os campos certos.</p>
        </div>
        <form onSubmit={processar} className="p-6 space-y-4">
          <label className="block">
            <span className="block text-xs font-medium text-muted-foreground mb-1">Arquivo</span>
            <input
              type="file"
              accept=".xlsx,.csv,.xls,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
              onChange={(e) => { setFile(e.target.files?.[0] ?? null); setRelatorio(null); setErroGeral(null); }}
              className="block w-full text-sm file:mr-3 file:h-9 file:px-3 file:rounded file:border-0 file:bg-primary file:text-primary-foreground file:cursor-pointer"
            />
            {file && (
              <p className="text-[11px] text-muted-foreground mt-1">
                Selecionado: <strong>{file.name}</strong> ({Math.round(file.size / 1024)} KB)
              </p>
            )}
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="h-10 px-4 rounded border text-sm">Fechar</button>
            <button type="submit" disabled={!file || loading} className="h-10 px-4 rounded bg-primary text-primary-foreground text-sm disabled:opacity-50">
              {loading ? "Processando…" : "Importar"}
            </button>
          </div>
          {erroGeral && (
            <div className="rounded border border-destructive/40 bg-destructive/5 p-3 text-xs text-destructive">
              {erroGeral}
            </div>
          )}
          {relatorio && (
            <div className="rounded border p-3 text-xs space-y-1">
              <div><strong>Total de linhas:</strong> {relatorio.total_linhas}</div>
              <div className="text-success"><strong>Criadas:</strong> {relatorio.criadas}</div>
              <div className="text-primary"><strong>Atualizadas:</strong> {relatorio.atualizadas}</div>
              <div className="text-destructive"><strong>Ignoradas:</strong> {relatorio.ignoradas}</div>
              {relatorio.erros.length > 0 && (
                <details className="mt-2" open>
                  <summary className="cursor-pointer">Ver erros ({relatorio.erros.length})</summary>
                  <ul className="mt-1 space-y-1 max-h-40 overflow-auto">
                    {relatorio.erros.map((e, i) => (
                      <li key={i}>Linha {e.linha}: {e.motivo}</li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          )}
        </form>
      </div>
    </div>
  );
}


function HistoricoImportacoes() {
  const { data: imps = [] } = useQuery({ queryKey: ["importacoes-unidades"], queryFn: listarImportacoes });
  if (imps.length === 0) return null;
  return (
    <div className="rounded-xl border bg-card p-4">
      <h3 className="text-sm font-semibold mb-2">Últimas importações</h3>
      <ul className="text-xs space-y-1">
        {imps.map((i) => (
          <li key={i.id} className="flex flex-wrap gap-x-3">
            <span className="font-mono">{new Date(i.created_at).toLocaleString("pt-BR")}</span>
            <span>{i.arquivo ?? "—"}</span>
            <span>{i.usuario_nome ?? ""}</span>
            <span className="text-success">+{i.criadas}</span>
            <span className="text-primary">~{i.atualizadas}</span>
            <span className="text-destructive">x{i.ignoradas}</span>
            <span className="text-muted-foreground">({i.total_linhas} linhas)</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
