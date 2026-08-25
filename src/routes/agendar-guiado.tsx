import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, Search, UserPlus, MapPin, Pencil } from "lucide-react";
import { PageHeader } from "@/components/AppShell";
import { StepShell, CampoGrande, BotaoOpcao } from "@/components/guiado/StepShell";
import { UnidadeCombobox, MunicipioCombobox } from "@/components/UnidadeCombobox";
import { useAuth } from "@/lib/auth";
import {
  buscarPacientes, upsertPaciente, formatarCPF, validarCPF, normalizarCPF,
  type Paciente, type PacienteInsert,
} from "@/lib/pacientes";
import { pacientePorCpf, criarAgendamentoGuiado, type DadosAgendamentoGuiado } from "@/lib/guiado";
import { listarComorbidades } from "@/lib/comorbidades";
import { buscarCepLocal, buscarLogradourosCep } from "@/lib/ceps.functions";
import { formatarCEP, normalizarCEP } from "@/lib/cep";
import { RESTRICAO_VEICULO_LABEL, type RestricaoVeiculo } from "@/lib/veiculos";

export const Route = createFileRoute("/agendar-guiado")({
  head: () => ({
    meta: [
      { title: "Agendamento Guiado — Transporte de Pacientes" },
      { name: "description", content: "Assistente rápido para cadastrar paciente e agendar a viagem em poucos toques." },
      { property: "og:title", content: "Agendamento Guiado — Transporte de Pacientes" },
      { property: "og:description", content: "Assistente rápido para cadastrar paciente e agendar a viagem em poucos toques." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AgendamentoGuiado,
});

// ---------- utilidades de máscara ----------
function mascaraCPF(v: string) {
  const d = normalizarCPF(v).slice(0, 11);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}
function mascaraTelefone(v: string) {
  const d = v.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 2) return d;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}
function mascaraData(v: string) {
  const d = v.replace(/\D/g, "").slice(0, 8);
  if (d.length <= 2) return d;
  if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`;
  return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
}
function dataBRparaISO(v: string): string | null {
  const m = v.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return null;
  const iso = `${m[3]}-${m[2]}-${m[1]}`;
  const d = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  return iso;
}
function isoParaBR(v?: string | null) {
  if (!v) return "";
  return v.slice(0, 10).split("-").reverse().join("/");
}
function cpfMascarado(cpf?: string | null) {
  const d = normalizarCPF(cpf);
  if (d.length !== 11) return cpf ?? "—";
  return `***.***.***-${d.slice(9)}`;
}

/**
 * Etapas do assistente após a otimização de UX:
 * - Paciente novo: nome → CPF+nascimento → endereço completo → contato → revisão (5).
 * - Agendamento: data → destino (município+unidade+procedimento) → horário →
 *   acompanhantes → necessidades especiais → revisão (6).
 * Paciente já cadastrado passa somente por busca + as 6 etapas de agendamento.
 */
type Etapa =
  | "buscar" | "encontrado"
  | "p_nome" | "p_identificacao" | "p_endereco" | "p_contato" | "p_revisao"
  | "a_data" | "a_destino" | "a_horario" | "a_acompanhantes" | "a_necessidades" | "a_revisao"
  | "sucesso";

const ETAPAS_PACIENTE: Etapa[] = ["p_nome", "p_identificacao", "p_endereco", "p_contato", "p_revisao"];
const ETAPAS_AGENDA: Etapa[] = ["a_data", "a_destino", "a_horario", "a_acompanhantes", "a_necessidades", "a_revisao"];
const TOTAL_PACIENTE = ETAPAS_PACIENTE.length;
const TOTAL_AGENDA = ETAPAS_AGENDA.length;

type FormPaciente = {
  nome: string; cpf: string; nascimento: string; cep: string;
  logradouro: string; numero: string; complemento: string; referencia: string;
  bairro: string; cidade: string; estado: string;
  telefone: string; telefoneDe: "paciente" | "familiar";
};

const formPacienteVazio: FormPaciente = {
  nome: "", cpf: "", nascimento: "", cep: "",
  logradouro: "", numero: "", complemento: "", referencia: "",
  bairro: "", cidade: "", estado: "", telefone: "", telefoneDe: "paciente",
};

function hojeISO() {
  return new Date().toISOString().slice(0, 10);
}

const formAgendaVazio: DadosAgendamentoGuiado = {
  data_viagem: hojeISO(),
  horario_procedimento: "",
  municipio_destino: "",
  unidade_destino: "",
  procedimento: "",
  acompanhantes: 0,
  restricao_veiculo: "sem_restricao",
  necessita_maqueiro: false,
  observacoes_transporte: "",
  observacoes: "",
};

function AgendamentoGuiado() {
  const nav = useNavigate();
  const { isAdmin, isLogistica } = useAuth();
  const statusInicial = isAdmin || isLogistica ? "Agendado" : "Aguardando logistica";

  const [etapa, setEtapa] = useState<Etapa>("buscar");
  const [paciente, setPaciente] = useState<Paciente | null>(null);
  const [form, setForm] = useState<FormPaciente>(formPacienteVazio);
  const [agenda, setAgenda] = useState<DadosAgendamentoGuiado>(formAgendaVazio);
  const [salvando, setSalvando] = useState(false);
  /** Controla a expansão dos campos opcionais de necessidades especiais. */
  const [necessidades, setNecessidades] = useState(false);
  const [verComorbidades, setVerComorbidades] = useState(false);

  const setF = (patch: Partial<FormPaciente>) => setForm((s) => ({ ...s, ...patch }));
  const setA = (patch: Partial<DadosAgendamentoGuiado>) => setAgenda((s) => ({ ...s, ...patch }));

  const passoPaciente = ETAPAS_PACIENTE.indexOf(etapa) + 1;
  const passoAgenda = ETAPAS_AGENDA.indexOf(etapa) + 1;

  // ---------- busca de paciente ----------
  const [termo, setTermo] = useState("");
  const { data: sugestoes = [], isFetching: buscando } = useQuery({
    queryKey: ["guiado-busca", termo],
    queryFn: () => buscarPacientes(termo),
    enabled: termo.trim().length >= 2,
  });

  function usarPaciente(p: Paciente) {
    setPaciente(p);
    setEtapa("encontrado");
  }

  function iniciarCadastro() {
    const t = termo.trim();
    const digitos = normalizarCPF(t);
    setForm({
      ...formPacienteVazio,
      nome: digitos.length >= 3 ? "" : t,
      cpf: digitos.length === 11 ? mascaraCPF(digitos) : "",
    });
    setEtapa("p_nome");
  }

  // ---------- CEP / endereço (etapa única, preenchimento progressivo) ----------
  const [buscandoCep, setBuscandoCep] = useState(false);
  async function aplicarCep(cep: string) {
    const c = normalizarCEP(cep);
    if (c.length !== 8) { toast.error("Informe um CEP com 8 dígitos."); return; }
    setBuscandoCep(true);
    try {
      const ref = await buscarCepLocal({ data: { cep: c } });
      if (ref) {
        setF({
          logradouro: ref.logradouro ?? "",
          bairro: ref.bairro ?? "",
          cidade: ref.municipio ?? "",
          estado: ref.uf ?? "",
        });
        toast.success("Endereço preenchido pela Base de CEP.");
      } else {
        toast.message("CEP não encontrado na base interna — informe a rua.");
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao consultar CEP.");
    } finally {
      setBuscandoCep(false);
    }
  }

  const [ruaTermo, setRuaTermo] = useState("");
  const { data: opcoesRua = [], isFetching: buscandoRua } = useQuery({
    queryKey: ["guiado-rua", ruaTermo, form.cidade],
    queryFn: () => buscarLogradourosCep({ data: { logradouro: ruaTermo, municipio: form.cidade || null } }),
    enabled: etapa === "p_endereco" && ruaTermo.trim().length >= 3,
  });

  // ---------- comorbidades do paciente (aviso discreto, sem etapa própria) ----------
  const { data: comorbidades = [] } = useQuery({
    queryKey: ["guiado-comorbidades", paciente?.id],
    queryFn: () => listarComorbidades(paciente!.id),
    enabled: !!paciente?.id && etapa === "a_necessidades",
  });
  const comorbidadesAtivas = useMemo(
    () => comorbidades.filter((c) => !c.data_fim),
    [comorbidades],
  );

  // ---------- gravação ----------
  async function salvarPaciente() {
    const iso = dataBRparaISO(form.nascimento);
    try {
      setSalvando(true);
      const notas = [
        form.telefoneDe === "familiar" ? "Telefone informado é de familiar/responsável." : null,
        form.referencia.trim() ? `Referência: ${form.referencia.trim()}` : null,
      ].filter(Boolean).join(" ");
      const payload: PacienteInsert = {
        nome: form.nome.trim(),
        cpf: normalizarCPF(form.cpf),
        data_nascimento: iso,
        telefone: form.telefone || null,
        cep: normalizarCEP(form.cep) || null,
        logradouro: form.logradouro || null,
        numero: form.numero || null,
        complemento: form.complemento || null,
        bairro: form.bairro || null,
        cidade: form.cidade || null,
        estado: form.estado || null,
        observacoes: notas || null,
      };
      const p = await upsertPaciente(payload);
      setPaciente(p);
      toast.success("Paciente cadastrado.");
      setEtapa("a_data");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao cadastrar paciente.");
    } finally {
      setSalvando(false);
    }
  }

  async function salvarAgendamento() {
    if (!paciente) return;
    try {
      setSalvando(true);
      await criarAgendamentoGuiado(paciente, agenda, statusInicial);
      setEtapa("sucesso");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao salvar agendamento.");
    } finally {
      setSalvando(false);
    }
  }

  // ---------- foco automático ----------
  const focoRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => { focoRef.current?.focus(); }, [etapa]);

  function enterAvanca(valido: boolean, avancar: () => void) {
    return (e: React.KeyboardEvent) => {
      if (e.key === "Enter" && valido) { e.preventDefault(); avancar(); }
    };
  }

  const resumoAcomp = agenda.acompanhantes === 0
    ? "Somente o paciente"
    : `Paciente + ${agenda.acompanhantes} acompanhante(s)`;

  const temNecessidade =
    agenda.restricao_veiculo !== "sem_restricao" ||
    agenda.necessita_maqueiro ||
    agenda.observacoes_transporte.trim().length > 0 ||
    agenda.observacoes.trim().length > 0;

  /** Marca "sem necessidade especial" e avança imediatamente (evita telas vazias). */
  function semNecessidades() {
    setA({
      restricao_veiculo: "sem_restricao",
      necessita_maqueiro: false,
      observacoes_transporte: "",
      observacoes: "",
    });
    setNecessidades(false);
    setEtapa("a_revisao");
  }

  // ===================== render por etapa =====================
  let conteudo: React.ReactNode = null;

  if (etapa === "buscar") {
    conteudo = (
      <StepShell grupo="Paciente" passo={1} total={TOTAL_PACIENTE} pergunta="Quem será transportado?"
        ajuda="Digite o nome ou o CPF — buscamos no cadastro existente.">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
          <CampoGrande ref={focoRef} value={termo} onChange={(e) => setTermo(e.target.value)}
            placeholder="Nome ou CPF" className="pl-11" autoComplete="off" />
        </div>
        <div className="space-y-2">
          {sugestoes.slice(0, 8).map((p) => (
            <button key={p.id} type="button" onClick={() => usarPaciente(p)}
              className="w-full text-left rounded-xl border p-3 hover:bg-muted">
              <div className="font-semibold">{p.nome}</div>
              <div className="text-sm text-muted-foreground">
                CPF {cpfMascarado(p.cpf)}
                {p.data_nascimento ? ` · Nascimento: ${isoParaBR(p.data_nascimento)}` : ""}
                {p.bairro ? ` · ${p.bairro}` : ""}
              </div>
            </button>
          ))}
          {termo.trim().length >= 2 && !buscando && (
            <div className="rounded-xl border border-dashed p-4 space-y-3">
              <p className="text-sm text-muted-foreground">
                {sugestoes.length === 0
                  ? "Paciente não encontrado."
                  : "Se não for nenhum dos pacientes acima, cadastre um novo CPF."}
              </p>
              <BotaoOpcao onClick={iniciarCadastro} className="w-full inline-flex items-center justify-center gap-2">
                <UserPlus className="h-4 w-4" /> Cadastrar novo paciente
              </BotaoOpcao>
            </div>
          )}
        </div>
      </StepShell>
    );
  }

  if (etapa === "encontrado" && paciente) {
    conteudo = (
      <StepShell
        grupo="Paciente" passo={1} total={TOTAL_PACIENTE}
        pergunta="Paciente encontrado"
        ajuda="Confirme e siga direto para o agendamento."
        onVoltar={() => setEtapa("buscar")}
        rodape={
          <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setEtapa("a_data")}
              className="h-12 rounded-xl bg-primary text-primary-foreground font-semibold"
            >
              Usar este paciente
            </button>
            <button
              type="button"
              onClick={() => nav({ to: "/pacientes" })}
              className="h-12 rounded-xl border font-semibold hover:bg-muted"
            >
              Atualizar cadastro
            </button>
          </div>
        }
      >
        <div className="space-y-1 text-sm">
          <div className="text-lg font-semibold">{paciente.nome}</div>
          <div>CPF: {cpfMascarado(paciente.cpf)}</div>
          <div>Nascimento: {isoParaBR(paciente.data_nascimento) || "—"}</div>
          <div>Telefone: {paciente.telefone || "—"}</div>
          <div>Endereço: {[paciente.logradouro, paciente.numero].filter(Boolean).join(", ") || "—"}</div>
          <div>Bairro: {paciente.bairro || "—"}</div>
          <div>CEP: {formatarCEP(paciente.cep) || "—"}</div>
        </div>
      </StepShell>
    );
  }

  if (etapa === "p_nome") {
    const valido = form.nome.trim().length >= 3;
    const avancar = () => setEtapa("p_identificacao");
    conteudo = (
      <StepShell grupo="Paciente" passo={passoPaciente} total={TOTAL_PACIENTE} pergunta="Qual o nome do paciente?"
        onVoltar={() => setEtapa("buscar")} onAvancar={avancar} avancarHabilitado={valido}>
        <CampoGrande ref={focoRef} value={form.nome} onChange={(e) => setF({ nome: e.target.value })}
          onKeyDown={enterAvanca(valido, avancar)} placeholder="Nome completo" autoComplete="off" />
        <SemelhantesNome nome={form.nome} onUsar={usarPaciente} />
      </StepShell>
    );
  }

  // CPF + nascimento na mesma tela: dois campos curtos, sem perder conforto no mobile.
  if (etapa === "p_identificacao") {
    const cpfOk = validarCPF(form.cpf);
    const nascOk = !!dataBRparaISO(form.nascimento);
    const valido = cpfOk && nascOk;
    const avancar = async () => {
      const existente = await pacientePorCpf(form.cpf);
      if (existente) { setPaciente(existente); setEtapa("encontrado"); return; }
      setEtapa("p_endereco");
    };
    conteudo = (
      <StepShell grupo="Paciente" passo={passoPaciente} total={TOTAL_PACIENTE} pergunta="Dados do paciente"
        ajuda="Se o CPF já existir, usamos o cadastro atual — sem duplicar."
        onVoltar={() => setEtapa("p_nome")} onAvancar={() => void avancar()} avancarHabilitado={valido}>
        <div className="space-y-2">
          <label className="text-xs font-semibold uppercase text-muted-foreground">CPF</label>
          <CampoGrande ref={focoRef} value={form.cpf} inputMode="numeric"
            onChange={(e) => setF({ cpf: mascaraCPF(e.target.value) })}
            placeholder="000.000.000-00" />
          {form.cpf.length >= 14 && !cpfOk && <p className="text-sm text-destructive">CPF inválido.</p>}
        </div>
        <div className="space-y-2">
          <label className="text-xs font-semibold uppercase text-muted-foreground">Nascimento</label>
          <CampoGrande value={form.nascimento} inputMode="numeric"
            onChange={(e) => setF({ nascimento: mascaraData(e.target.value) })}
            onKeyDown={enterAvanca(valido, () => void avancar())} placeholder="dd/mm/aaaa" />
          <input type="date" value={dataBRparaISO(form.nascimento) ?? ""}
            onChange={(e) => setF({ nascimento: isoParaBR(e.target.value) })}
            className="w-full h-12 rounded-xl border bg-background px-4" />
        </div>
      </StepShell>
    );
  }

  // Endereço completo em uma etapa: CEP → rua ou rua → CEP, ambos pela Base de CEP.
  if (etapa === "p_endereco") {
    const cepOk = normalizarCEP(form.cep).length === 8;
    const valido = form.logradouro.trim().length >= 3;
    const avancar = () => setEtapa("p_contato");
    conteudo = (
      <StepShell grupo="Paciente" passo={passoPaciente} total={TOTAL_PACIENTE} pergunta="Endereço do paciente"
        ajuda="Informe o CEP ou digite a rua — a Base de CEP completa o restante."
        onVoltar={() => setEtapa("p_identificacao")} onAvancar={avancar} avancarHabilitado={valido}>
        <div className="space-y-2">
          <label className="text-xs font-semibold uppercase text-muted-foreground">CEP</label>
          <div className="flex gap-3">
            <CampoGrande ref={focoRef} value={form.cep} inputMode="numeric"
              onChange={(e) => setF({ cep: formatarCEP(e.target.value) })}
              onKeyDown={enterAvanca(cepOk, () => void aplicarCep(form.cep))} placeholder="00000-000" />
            <button type="button" disabled={!cepOk || buscandoCep} onClick={() => void aplicarCep(form.cep)}
              className="h-14 shrink-0 px-4 rounded-xl bg-primary text-primary-foreground font-semibold disabled:opacity-50">
              {buscandoCep ? "…" : "Buscar"}
            </button>
          </div>
        </div>
        <div className="space-y-2">
          <label className="text-xs font-semibold uppercase text-muted-foreground">Rua</label>
          <CampoGrande value={form.logradouro}
            onChange={(e) => { setF({ logradouro: e.target.value }); setRuaTermo(e.target.value); }}
            placeholder="Rua / Avenida" autoComplete="off" />
        </div>
        {buscandoRua && <p className="text-sm text-muted-foreground">Consultando Base de CEP…</p>}
        {opcoesRua.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase text-muted-foreground">
              {opcoesRua.length === 1 ? "Correspondência encontrada" : "Escolha o endereço correto"}
            </p>
            {opcoesRua.slice(0, 8).map((o) => (
              <button key={`${o.cep}-${o.logradouro}`} type="button"
                onClick={() => setF({
                  logradouro: o.logradouro ?? form.logradouro,
                  cep: formatarCEP(o.cep),
                  bairro: o.bairro ?? "",
                  cidade: o.municipio ?? "",
                  estado: o.uf ?? "",
                })}
                className="w-full text-left rounded-xl border p-3 hover:bg-muted text-sm">
                <span className="font-semibold flex items-center gap-2"><MapPin className="h-4 w-4" /> {o.logradouro}</span>
                <span className="block text-muted-foreground">
                  {formatarCEP(o.cep)} · {o.bairro || "—"} · {o.municipio || "—"}/{o.uf || "—"}
                </span>
              </button>
            ))}
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <CampoGrande value={form.numero} onChange={(e) => setF({ numero: e.target.value })} placeholder="Número" inputMode="numeric" />
          <CampoGrande value={form.complemento} onChange={(e) => setF({ complemento: e.target.value })} placeholder="Complemento (opcional)" />
        </div>
        <CampoGrande value={form.referencia} onChange={(e) => setF({ referencia: e.target.value })}
          placeholder="Ponto de referência (opcional)" />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <CampoGrande value={form.bairro} onChange={(e) => setF({ bairro: e.target.value })} placeholder="Bairro" />
          <CampoGrande value={form.cidade} onChange={(e) => setF({ cidade: e.target.value })} placeholder="Município" />
          <CampoGrande value={form.estado} onChange={(e) => setF({ estado: e.target.value.toUpperCase().slice(0, 2) })} placeholder="UF" />
        </div>
      </StepShell>
    );
  }

  if (etapa === "p_contato") {
    const valido = form.telefone.replace(/\D/g, "").length >= 10;
    const avancar = () => setEtapa("p_revisao");
    conteudo = (
      <StepShell grupo="Paciente" passo={passoPaciente} total={TOTAL_PACIENTE} pergunta="Qual o telefone de contato?"
        onVoltar={() => setEtapa("p_endereco")} onAvancar={avancar} avancarHabilitado={valido} avancarLabel="Revisar">
        <CampoGrande ref={focoRef} value={form.telefone} inputMode="tel"
          onChange={(e) => setF({ telefone: mascaraTelefone(e.target.value) })}
          onKeyDown={enterAvanca(valido, avancar)} placeholder="(24) 99999-9999" />
        <div className="grid grid-cols-2 gap-3">
          <BotaoOpcao ativo={form.telefoneDe === "paciente"} onClick={() => setF({ telefoneDe: "paciente" })}>Paciente</BotaoOpcao>
          <BotaoOpcao ativo={form.telefoneDe === "familiar"} onClick={() => setF({ telefoneDe: "familiar" })}>Familiar / responsável</BotaoOpcao>
        </div>
      </StepShell>
    );
  }

  if (etapa === "p_revisao") {
    conteudo = (
      <StepShell grupo="Paciente" passo={TOTAL_PACIENTE} total={TOTAL_PACIENTE} pergunta="Confira os dados"
        ajuda="Toque em um bloco para corrigir diretamente."
        onVoltar={() => setEtapa("p_contato")}
        rodape={
          <button type="button" disabled={salvando} onClick={() => void salvarPaciente()}
            className="flex-1 h-12 rounded-xl bg-primary text-primary-foreground font-semibold disabled:opacity-50">
            {salvando ? "Cadastrando…" : "Cadastrar paciente"}
          </button>
        }
      >
        <BlocoRevisao titulo="Identificação" onEditar={() => setEtapa("p_nome")}>
          <div className="font-semibold">{form.nome || "—"}</div>
          <div>CPF {formatarCPF(form.cpf) || "—"} · Nascimento {form.nascimento || "—"}</div>
        </BlocoRevisao>
        <BlocoRevisao titulo="Endereço" onEditar={() => setEtapa("p_endereco")}>
          <div>{[form.logradouro, form.numero, form.complemento].filter(Boolean).join(", ") || "—"}</div>
          <div>{[form.bairro, [form.cidade, form.estado].filter(Boolean).join("/")].filter(Boolean).join(" · ") || "—"}</div>
          <div>CEP {formatarCEP(form.cep) || "—"}{form.referencia ? ` · Ref.: ${form.referencia}` : ""}</div>
        </BlocoRevisao>
        <BlocoRevisao titulo="Contato" onEditar={() => setEtapa("p_contato")}>
          <div>{form.telefone || "—"} ({form.telefoneDe === "familiar" ? "familiar/responsável" : "paciente"})</div>
        </BlocoRevisao>
      </StepShell>
    );
  }

  // ================= agendamento =================
  if (etapa === "a_data") {
    const valido = !!agenda.data_viagem;
    const avancar = () => setEtapa("a_destino");
    conteudo = (
      <StepShell grupo="Agendamento" passo={passoAgenda} total={TOTAL_AGENDA} pergunta="Qual a data do atendimento?"
        ajuda={paciente?.nome} onVoltar={() => setEtapa(paciente ? "encontrado" : "buscar")}
        onAvancar={avancar} avancarHabilitado={valido}>
        <input ref={focoRef} type="date" min={hojeISO()} value={agenda.data_viagem}
          onChange={(e) => setA({ data_viagem: e.target.value })}
          onKeyDown={enterAvanca(valido, avancar)}
          className="w-full h-14 rounded-xl border bg-background px-4 text-lg" />
      </StepShell>
    );
  }

  // Município + unidade + procedimento na mesma etapa (revelação progressiva).
  if (etapa === "a_destino") {
    const temMunicipio = agenda.municipio_destino.trim().length > 1;
    const temUnidade = agenda.unidade_destino.trim().length > 1;
    const valido = temMunicipio && temUnidade && agenda.procedimento.trim().length >= 2;
    conteudo = (
      <StepShell grupo="Agendamento" passo={passoAgenda} total={TOTAL_AGENDA} pergunta="Onde será o atendimento?"
        onVoltar={() => setEtapa("a_data")} onAvancar={() => setEtapa("a_horario")} avancarHabilitado={valido}>
        <div className="space-y-2">
          <label className="text-xs font-semibold uppercase text-muted-foreground">Município</label>
          <MunicipioCombobox value={agenda.municipio_destino}
            onChange={(m) => setA({ municipio_destino: m, unidade_destino: "" })} />
        </div>
        {temMunicipio && (
          <div className="space-y-2">
            <label className="text-xs font-semibold uppercase text-muted-foreground">Unidade</label>
            <UnidadeCombobox value={agenda.unidade_destino} municipio={agenda.municipio_destino}
              onChange={(u) => setA({ unidade_destino: u })} />
          </div>
        )}
        {temUnidade && (
          <div className="space-y-2">
            <label className="text-xs font-semibold uppercase text-muted-foreground">Procedimento</label>
            <CampoGrande value={agenda.procedimento}
              onChange={(e) => setA({ procedimento: e.target.value })}
              placeholder="Ex.: Consulta cardiologia" />
          </div>
        )}
      </StepShell>
    );
  }

  if (etapa === "a_horario") {
    const valido = /^\d{2}:\d{2}$/.test(agenda.horario_procedimento);
    const avancar = () => setEtapa("a_acompanhantes");
    conteudo = (
      <StepShell grupo="Agendamento" passo={passoAgenda} total={TOTAL_AGENDA} pergunta="Qual o horário do atendimento?"
        onVoltar={() => setEtapa("a_destino")} onAvancar={avancar} avancarHabilitado={valido}>
        <input ref={focoRef} type="time" value={agenda.horario_procedimento}
          onChange={(e) => setA({ horario_procedimento: e.target.value })}
          onKeyDown={enterAvanca(valido, avancar)}
          className="w-full h-16 rounded-xl border bg-background px-4 text-2xl font-mono" />
      </StepShell>
    );
  }

  // Toque único: seleciona a quantidade e avança na mesma ação.
  if (etapa === "a_acompanhantes") {
    conteudo = (
      <StepShell grupo="Agendamento" passo={passoAgenda} total={TOTAL_AGENDA} pergunta="Quantos acompanhantes?"
        ajuda="Toque na quantidade para continuar. Passageiros = 1 paciente + acompanhantes."
        onVoltar={() => setEtapa("a_horario")}
        rodape={<span className="flex-1 text-sm text-muted-foreground">{resumoAcomp}</span>}>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[0, 1, 2, 3].map((n) => (
            <BotaoOpcao key={n} ativo={agenda.acompanhantes === n}
              onClick={() => { setA({ acompanhantes: n }); setEtapa("a_necessidades"); }}>
              {n === 0 ? "Nenhum" : n}
            </BotaoOpcao>
          ))}
        </div>
        <div className="grid grid-cols-[1fr_auto] gap-3 items-end">
          <div>
            <label className="text-xs font-semibold uppercase text-muted-foreground">Outro</label>
            <CampoGrande type="number" min={0} max={10} value={agenda.acompanhantes}
              onChange={(e) => setA({ acompanhantes: Math.max(0, Math.min(10, Number(e.target.value) || 0)) })} />
          </div>
          <button type="button" onClick={() => setEtapa("a_necessidades")}
            className="h-14 px-5 rounded-xl border font-semibold hover:bg-muted">Próximo</button>
        </div>
      </StepShell>
    );
  }

  // Necessidades especiais unificadas: veículo, maqueiro, cuidados e observação.
  if (etapa === "a_necessidades") {
    const aberto = necessidades || temNecessidade;
    conteudo = (
      <StepShell grupo="Agendamento" passo={passoAgenda} total={TOTAL_AGENDA} pergunta="Existe alguma necessidade especial?"
        onVoltar={() => setEtapa("a_acompanhantes")}
        rodape={
          aberto
            ? (
              <button type="button" onClick={() => setEtapa("a_revisao")}
                className="flex-1 h-12 rounded-xl bg-primary text-primary-foreground font-semibold">Revisar</button>
            )
            : (
              <div className="flex-1 grid grid-cols-2 gap-3">
                <button type="button" onClick={semNecessidades}
                  className="h-12 rounded-xl bg-primary text-primary-foreground font-semibold">Não</button>
                <button type="button" onClick={() => setNecessidades(true)}
                  className="h-12 rounded-xl border font-semibold hover:bg-muted">Sim</button>
              </div>
            )
        }
      >
        {comorbidadesAtivas.length > 0 && (
          <div className="rounded-xl border bg-muted/40 p-3 text-sm">
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">Paciente possui comorbidades cadastradas</span>
              <button type="button" onClick={() => setVerComorbidades((v) => !v)}
                className="text-primary underline text-xs font-semibold shrink-0">
                {verComorbidades ? "Ocultar" : "Ver"}
              </button>
            </div>
            {verComorbidades && (
              <ul className="mt-2 list-disc pl-5">
                {comorbidadesAtivas.map((c) => <li key={c.id}>{c.descricao}</li>)}
              </ul>
            )}
          </div>
        )}
        {!aberto && (
          <p className="text-sm text-muted-foreground">
            Responda <strong>Não</strong> para seguir direto à revisão, ou <strong>Sim</strong> para detalhar veículo,
            maqueiro, cuidados e observações.
          </p>
        )}
        {aberto && (
          <div className="space-y-4">
            <div className="space-y-2">
              <label className="text-xs font-semibold uppercase text-muted-foreground">Necessidade de veículo</label>
              <div className="grid grid-cols-1 gap-3">
                {(Object.keys(RESTRICAO_VEICULO_LABEL) as RestricaoVeiculo[]).map((k) => (
                  <BotaoOpcao key={k} ativo={agenda.restricao_veiculo === k}
                    onClick={() => setA({ restricao_veiculo: k })} className="text-left">
                    {RESTRICAO_VEICULO_LABEL[k]}
                  </BotaoOpcao>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                Prioridade de carro de passeio é preferência, não obrigatoriedade.
              </p>
            </div>
            <label className="flex items-center gap-3 text-sm font-semibold">
              <input type="checkbox" checked={agenda.necessita_maqueiro}
                onChange={(e) => setA({ necessita_maqueiro: e.target.checked })} className="h-5 w-5" />
              Necessita maqueiro
            </label>
            <div className="space-y-2">
              <label className="text-xs font-semibold uppercase text-muted-foreground">Cuidados no transporte</label>
              <textarea value={agenda.observacoes_transporte}
                onChange={(e) => setA({ observacoes_transporte: e.target.value })}
                rows={2} placeholder="Opcional" className="w-full rounded-xl border bg-background p-3" />
            </div>
            <div className="space-y-2">
              <label className="text-xs font-semibold uppercase text-muted-foreground">Observação da viagem</label>
              <textarea value={agenda.observacoes} onChange={(e) => setA({ observacoes: e.target.value })}
                rows={2} placeholder="Opcional" className="w-full rounded-xl border bg-background p-3" />
            </div>
          </div>
        )}
      </StepShell>
    );
  }

  if (etapa === "a_revisao" && paciente) {
    const completo = !!(agenda.data_viagem && agenda.horario_procedimento && agenda.municipio_destino && agenda.unidade_destino && agenda.procedimento);
    conteudo = (
      <StepShell grupo="Agendamento" passo={TOTAL_AGENDA} total={TOTAL_AGENDA} pergunta="Confira o agendamento"
        ajuda="Toque em qualquer bloco para corrigir diretamente."
        onVoltar={() => setEtapa("a_necessidades")}
        rodape={
          <button type="button" disabled={salvando || !completo} onClick={() => void salvarAgendamento()}
            className="flex-1 h-12 rounded-xl bg-primary text-primary-foreground font-semibold disabled:opacity-50">
            {salvando ? "Salvando…" : "Confirmar agendamento"}
          </button>
        }
      >
        <BlocoRevisao titulo="Paciente" onEditar={() => setEtapa("buscar")}>
          <div className="font-semibold">{paciente.nome}</div>
          <div>CPF {cpfMascarado(paciente.cpf)}</div>
        </BlocoRevisao>
        <BlocoRevisao titulo="Data" onEditar={() => setEtapa("a_data")}>
          <div className="font-mono">{isoParaBR(agenda.data_viagem) || "—"}</div>
        </BlocoRevisao>
        <BlocoRevisao titulo="Destino" onEditar={() => setEtapa("a_destino")}>
          <div>{agenda.unidade_destino || "—"}</div>
          <div>{agenda.municipio_destino || "—"}</div>
          <div>{agenda.procedimento || "—"}</div>
        </BlocoRevisao>
        <BlocoRevisao titulo="Horário" onEditar={() => setEtapa("a_horario")}>
          <div className="font-mono">{agenda.horario_procedimento || "—"}</div>
        </BlocoRevisao>
        <BlocoRevisao titulo="Acompanhantes" onEditar={() => setEtapa("a_acompanhantes")}>
          <div>{resumoAcomp}</div>
        </BlocoRevisao>
        <BlocoRevisao titulo="Transporte" onEditar={() => setEtapa("a_necessidades")}>
          <div>{RESTRICAO_VEICULO_LABEL[agenda.restricao_veiculo]}{agenda.necessita_maqueiro ? " · com maqueiro" : ""}</div>
          {agenda.observacoes_transporte.trim() && <div>{agenda.observacoes_transporte}</div>}
          {agenda.observacoes.trim() && <div>{agenda.observacoes}</div>}
        </BlocoRevisao>
        {!completo && <p className="text-sm text-destructive">Faltam informações obrigatórias — toque no bloco correspondente.</p>}
      </StepShell>
    );
  }

  if (etapa === "sucesso") {
    conteudo = (
      <div className="px-4 md:px-8 py-10 max-w-2xl mx-auto space-y-5">
        <div className="rounded-2xl border border-success/40 bg-success/5 p-6 flex items-center gap-3">
          <Check className="h-7 w-7 text-success" />
          <p className="text-lg font-semibold">Agendamento realizado com sucesso</p>
        </div>
        <div className="grid grid-cols-1 gap-3">
          <BotaoOpcao onClick={() => { setAgenda({ ...formAgendaVazio }); setNecessidades(false); setEtapa("a_data"); }}>
            Novo agendamento para este paciente
          </BotaoOpcao>
          <BotaoOpcao onClick={() => {
            setPaciente(null); setForm(formPacienteVazio); setAgenda({ ...formAgendaVazio });
            setNecessidades(false); setTermo(""); setEtapa("buscar");
          }}>
            Agendar outro paciente
          </BotaoOpcao>
          <BotaoOpcao onClick={() => nav({ to: "/agenda" })}>Finalizar</BotaoOpcao>
        </div>
      </div>
    );
  }

  return (
    <>
      <PageHeader title="Agendamento Guiado" description="Assistente rápido: poucas telas, sem perguntas repetidas." />
      {conteudo}
    </>
  );
}

/** Bloco de revisão tocável: leva direto à etapa correspondente. */
function BlocoRevisao({
  titulo, onEditar, children,
}: { titulo: string; onEditar: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onEditar}
      className="w-full text-left rounded-xl border p-3 hover:bg-muted transition-colors">
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{titulo}</span>
        <Pencil className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
      </div>
      <div className="mt-1 text-sm space-y-0.5">{children}</div>
    </button>
  );
}

/** Sugestões por nome: ajudam na busca, mas não bloqueiam cadastro por CPF diferente. */
function SemelhantesNome({ nome, onUsar }: { nome: string; onUsar: (p: Paciente) => void }) {
  const termo = nome.trim();
  const { data = [] } = useQuery({
    queryKey: ["guiado-semelhantes", termo],
    queryFn: () => buscarPacientes(termo),
    enabled: termo.length >= 4,
  });
  const lista = useMemo(() => data.slice(0, 3), [data]);
  if (lista.length === 0) return null;
  return (
    <div className="rounded-xl border border-warning/40 bg-warning/5 p-3 space-y-2 text-sm">
      <p className="font-semibold">Sugestões de pacientes semelhantes (não bloqueiam o cadastro)</p>
      {lista.map((p) => (
        <button key={p.id} type="button" onClick={() => onUsar(p)} className="block w-full text-left rounded-lg border p-2 hover:bg-muted">
          {p.nome} — CPF {cpfMascarado(p.cpf)}
        </button>
      ))}
    </div>
  );
}
