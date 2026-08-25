import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, Search, UserPlus, MapPin, Loader2 } from "lucide-react";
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

type Etapa =
  | "buscar" | "encontrado"
  | "p_nome" | "p_cpf" | "p_nascimento" | "p_cep" | "p_endereco" | "p_telefone" | "p_revisao"
  | "a_data" | "a_municipio" | "a_unidade" | "a_procedimento" | "a_horario"
  | "a_acompanhantes" | "a_cuidados" | "a_veiculo" | "a_observacao" | "a_revisao"
  | "sucesso";

const ETAPAS_PACIENTE: Etapa[] = ["p_nome", "p_cpf", "p_nascimento", "p_cep", "p_endereco", "p_telefone", "p_revisao"];
const ETAPAS_AGENDA: Etapa[] = [
  "a_data", "a_municipio", "a_unidade", "a_procedimento", "a_horario",
  "a_acompanhantes", "a_cuidados", "a_veiculo", "a_observacao", "a_revisao",
];

type FormPaciente = {
  nome: string; cpf: string; nascimento: string; cep: string;
  logradouro: string; numero: string; complemento: string;
  bairro: string; cidade: string; estado: string;
  telefone: string; telefoneDe: "paciente" | "familiar";
};

const formPacienteVazio: FormPaciente = {
  nome: "", cpf: "", nascimento: "", cep: "",
  logradouro: "", numero: "", complemento: "",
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

  // ---------- CEP / endereço ----------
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
      setEtapa("p_endereco");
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
    enabled: etapa === "p_endereco" && ruaTermo.trim().length >= 3 && !normalizarCEP(form.cep),
  });

  // ---------- comorbidades do paciente ----------
  const { data: comorbidades = [] } = useQuery({
    queryKey: ["guiado-comorbidades", paciente?.id],
    queryFn: () => listarComorbidades(paciente!.id),
    enabled: !!paciente?.id && etapa === "a_cuidados",
  });

  // ---------- gravação ----------
  async function salvarPaciente() {
    const iso = dataBRparaISO(form.nascimento);
    try {
      setSalvando(true);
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
        observacoes: form.telefoneDe === "familiar" ? "Telefone informado é de familiar/responsável." : null,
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

  // ===================== render por etapa =====================
  let conteudo: React.ReactNode = null;

  if (etapa === "buscar") {
    conteudo = (
      <StepShell grupo="Paciente" passo={1} total={7} pergunta="Quem será transportado?" ajuda="Digite o nome ou o CPF — buscamos no cadastro existente.">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
          <CampoGrande
            ref={focoRef}
            value={termo}
            onChange={(e) => setTermo(e.target.value)}
            placeholder="Nome ou CPF"
            className="pl-11"
            autoComplete="off"
          />
        </div>
        {buscando && <p className="text-sm text-muted-foreground flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> Buscando…</p>}
        <div className="space-y-2">
          {sugestoes.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => usarPaciente(p)}
              className="w-full text-left rounded-xl border p-4 hover:bg-muted"
            >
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
        grupo="Paciente" passo={7} total={7}
        pergunta="Paciente encontrado"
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
    const avancar = () => setEtapa("p_cpf");
    conteudo = (
      <StepShell grupo="Paciente" passo={passoPaciente} total={7} pergunta="Qual o nome do paciente?"
        onVoltar={() => setEtapa("buscar")} onAvancar={avancar} avancarHabilitado={valido}>
        <CampoGrande ref={focoRef} value={form.nome} onChange={(e) => setF({ nome: e.target.value })}
          onKeyDown={enterAvanca(valido, avancar)} placeholder="Nome completo" autoComplete="off" />
        <SemelhantesNome nome={form.nome} onUsar={usarPaciente} />
      </StepShell>
    );
  }

  if (etapa === "p_cpf") {
    const valido = validarCPF(form.cpf);
    const avancar = async () => {
      const existente = await pacientePorCpf(form.cpf);
      if (existente) { setPaciente(existente); setEtapa("encontrado"); return; }
      setEtapa("p_nascimento");
    };
    conteudo = (
      <StepShell grupo="Paciente" passo={passoPaciente} total={7} pergunta="Qual o CPF?"
        ajuda="Se o CPF já existir, usamos o cadastro atual — sem duplicar."
        onVoltar={() => setEtapa("p_nome")} onAvancar={() => void avancar()} avancarHabilitado={valido}>
        <CampoGrande ref={focoRef} value={form.cpf} inputMode="numeric"
          onChange={(e) => setF({ cpf: mascaraCPF(e.target.value) })}
          onKeyDown={enterAvanca(valido, () => void avancar())} placeholder="000.000.000-00" />
        {form.cpf.length >= 14 && !valido && <p className="text-sm text-destructive">CPF inválido.</p>}
      </StepShell>
    );
  }

  if (etapa === "p_nascimento") {
    const valido = !!dataBRparaISO(form.nascimento);
    const avancar = () => setEtapa("p_cep");
    conteudo = (
      <StepShell grupo="Paciente" passo={passoPaciente} total={7} pergunta="Qual a data de nascimento?"
        onVoltar={() => setEtapa("p_cpf")} onAvancar={avancar} avancarHabilitado={valido}>
        <CampoGrande ref={focoRef} value={form.nascimento} inputMode="numeric"
          onChange={(e) => setF({ nascimento: mascaraData(e.target.value) })}
          onKeyDown={enterAvanca(valido, avancar)} placeholder="dd/mm/aaaa" />
        <input type="date" value={dataBRparaISO(form.nascimento) ?? ""}
          onChange={(e) => setF({ nascimento: isoParaBR(e.target.value) })}
          className="w-full h-12 rounded-xl border bg-background px-4" />
      </StepShell>
    );
  }

  if (etapa === "p_cep") {
    const cepOk = normalizarCEP(form.cep).length === 8;
    conteudo = (
      <StepShell grupo="Paciente" passo={passoPaciente} total={7} pergunta="Você sabe o CEP?"
        onVoltar={() => setEtapa("p_nascimento")}
        rodape={
          <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button type="button" disabled={!cepOk || buscandoCep} onClick={() => void aplicarCep(form.cep)}
              className="h-12 rounded-xl bg-primary text-primary-foreground font-semibold disabled:opacity-50">
              {buscandoCep ? "Consultando…" : "Informar CEP"}
            </button>
            <button type="button" onClick={() => { setF({ cep: "" }); setEtapa("p_endereco"); }}
              className="h-12 rounded-xl border font-semibold hover:bg-muted">
              Não sei o CEP
            </button>
          </div>
        }
      >
        <CampoGrande ref={focoRef} value={form.cep} inputMode="numeric"
          onChange={(e) => setF({ cep: formatarCEP(e.target.value) })}
          onKeyDown={enterAvanca(cepOk, () => void aplicarCep(form.cep))} placeholder="00000-000" />
      </StepShell>
    );
  }

  if (etapa === "p_endereco") {
    const valido = form.logradouro.trim().length >= 3;
    const avancar = () => setEtapa("p_telefone");
    conteudo = (
      <StepShell grupo="Paciente" passo={passoPaciente} total={7} pergunta="Qual o endereço?"
        ajuda="Digite a rua para localizar CEP, bairro e município na Base de CEP."
        onVoltar={() => setEtapa("p_cep")} onAvancar={avancar} avancarHabilitado={valido}>
        <CampoGrande ref={focoRef} value={form.logradouro}
          onChange={(e) => { setF({ logradouro: e.target.value }); setRuaTermo(e.target.value); }}
          placeholder="Rua / Avenida" autoComplete="off" />
        {buscandoRua && <p className="text-sm text-muted-foreground">Consultando Base de CEP…</p>}
        {!normalizarCEP(form.cep) && opcoesRua.length > 0 && (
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
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <CampoGrande value={form.bairro} onChange={(e) => setF({ bairro: e.target.value })} placeholder="Bairro" />
          <CampoGrande value={form.cidade} onChange={(e) => setF({ cidade: e.target.value })} placeholder="Município" />
          <CampoGrande value={form.estado} onChange={(e) => setF({ estado: e.target.value.toUpperCase().slice(0, 2) })} placeholder="UF" />
        </div>
      </StepShell>
    );
  }

  if (etapa === "p_telefone") {
    const valido = form.telefone.replace(/\D/g, "").length >= 10;
    const avancar = () => setEtapa("p_revisao");
    conteudo = (
      <StepShell grupo="Paciente" passo={passoPaciente} total={7} pergunta="Qual o telefone de contato?"
        onVoltar={() => setEtapa("p_endereco")} onAvancar={avancar} avancarHabilitado={valido}>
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
      <StepShell grupo="Paciente" passo={7} total={7} pergunta="Confira os dados"
        onVoltar={() => setEtapa("p_telefone")}
        rodape={
          <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button type="button" onClick={() => setEtapa("p_nome")} className="h-12 rounded-xl border font-semibold hover:bg-muted">Corrigir</button>
            <button type="button" disabled={salvando} onClick={() => void salvarPaciente()}
              className="h-12 rounded-xl bg-primary text-primary-foreground font-semibold disabled:opacity-50">
              {salvando ? "Cadastrando…" : "Cadastrar paciente"}
            </button>
          </div>
        }
      >
        <dl className="text-sm space-y-1">
          <Linha rotulo="Nome" valor={form.nome} />
          <Linha rotulo="CPF" valor={formatarCPF(form.cpf)} />
          <Linha rotulo="Nascimento" valor={form.nascimento} />
          <Linha rotulo="Telefone" valor={form.telefone} />
          <Linha rotulo="Endereço" valor={[form.logradouro, form.numero, form.complemento].filter(Boolean).join(", ")} />
          <Linha rotulo="Bairro" valor={form.bairro} />
          <Linha rotulo="Município" valor={[form.cidade, form.estado].filter(Boolean).join("/")} />
          <Linha rotulo="CEP" valor={formatarCEP(form.cep)} />
        </dl>
      </StepShell>
    );
  }

  // ================= agendamento =================
  if (etapa === "a_data") {
    const valido = !!agenda.data_viagem;
    const avancar = () => setEtapa("a_municipio");
    conteudo = (
      <StepShell grupo="Agendamento" passo={passoAgenda} total={10} pergunta="Qual a data do atendimento?"
        ajuda={paciente?.nome} onVoltar={() => setEtapa(paciente ? "encontrado" : "buscar")}
        onAvancar={avancar} avancarHabilitado={valido}>
        <input ref={focoRef} type="date" min={hojeISO()} value={agenda.data_viagem}
          onChange={(e) => setA({ data_viagem: e.target.value })}
          onKeyDown={enterAvanca(valido, avancar)}
          className="w-full h-14 rounded-xl border bg-background px-4 text-lg" />
      </StepShell>
    );
  }

  if (etapa === "a_municipio") {
    const valido = agenda.municipio_destino.trim().length > 1;
    conteudo = (
      <StepShell grupo="Agendamento" passo={passoAgenda} total={10} pergunta="Em qual município será o atendimento?"
        onVoltar={() => setEtapa("a_data")} onAvancar={() => setEtapa("a_unidade")} avancarHabilitado={valido}>
        <MunicipioCombobox value={agenda.municipio_destino}
          onChange={(m) => setA({ municipio_destino: m, unidade_destino: "" })} />
      </StepShell>
    );
  }

  if (etapa === "a_unidade") {
    const valido = agenda.unidade_destino.trim().length > 1;
    conteudo = (
      <StepShell grupo="Agendamento" passo={passoAgenda} total={10} pergunta="Qual a unidade de atendimento?"
        ajuda={agenda.municipio_destino} onVoltar={() => setEtapa("a_municipio")}
        onAvancar={() => setEtapa("a_procedimento")} avancarHabilitado={valido}>
        <UnidadeCombobox value={agenda.unidade_destino} municipio={agenda.municipio_destino}
          onChange={(u) => setA({ unidade_destino: u })} />
      </StepShell>
    );
  }

  if (etapa === "a_procedimento") {
    const valido = agenda.procedimento.trim().length >= 2;
    const avancar = () => setEtapa("a_horario");
    conteudo = (
      <StepShell grupo="Agendamento" passo={passoAgenda} total={10} pergunta="Qual o local / procedimento?"
        onVoltar={() => setEtapa("a_unidade")} onAvancar={avancar} avancarHabilitado={valido}>
        <CampoGrande ref={focoRef} value={agenda.procedimento}
          onChange={(e) => setA({ procedimento: e.target.value })}
          onKeyDown={enterAvanca(valido, avancar)} placeholder="Ex.: Consulta cardiologia" />
      </StepShell>
    );
  }

  if (etapa === "a_horario") {
    const valido = /^\d{2}:\d{2}$/.test(agenda.horario_procedimento);
    const avancar = () => setEtapa("a_acompanhantes");
    conteudo = (
      <StepShell grupo="Agendamento" passo={passoAgenda} total={10} pergunta="Qual o horário do atendimento?"
        onVoltar={() => setEtapa("a_procedimento")} onAvancar={avancar} avancarHabilitado={valido}>
        <input ref={focoRef} type="time" value={agenda.horario_procedimento}
          onChange={(e) => setA({ horario_procedimento: e.target.value })}
          onKeyDown={enterAvanca(valido, avancar)}
          className="w-full h-16 rounded-xl border bg-background px-4 text-2xl font-mono" />
      </StepShell>
    );
  }

  if (etapa === "a_acompanhantes") {
    conteudo = (
      <StepShell grupo="Agendamento" passo={passoAgenda} total={10} pergunta="Quantos acompanhantes?"
        ajuda="Passageiros = 1 paciente + acompanhantes."
        onVoltar={() => setEtapa("a_horario")} onAvancar={() => setEtapa("a_cuidados")}>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[0, 1, 2, 3].map((n) => (
            <BotaoOpcao key={n} ativo={agenda.acompanhantes === n} onClick={() => setA({ acompanhantes: n })}>
              {n === 0 ? "Nenhum" : n}
            </BotaoOpcao>
          ))}
        </div>
        <div>
          <label className="text-xs font-semibold uppercase text-muted-foreground">Outro</label>
          <CampoGrande type="number" min={0} max={10} value={agenda.acompanhantes}
            onChange={(e) => setA({ acompanhantes: Math.max(0, Math.min(10, Number(e.target.value) || 0)) })} />
        </div>
      </StepShell>
    );
  }

  if (etapa === "a_cuidados") {
    const temCuidado = agenda.observacoes_transporte.trim().length > 0;
    conteudo = (
      <StepShell grupo="Agendamento" passo={passoAgenda} total={10} pergunta="Existe algum cuidado especial para esta viagem?"
        onVoltar={() => setEtapa("a_acompanhantes")} onAvancar={() => setEtapa("a_veiculo")}>
        {comorbidades.length > 0 && (
          <div className="rounded-xl border bg-muted/40 p-4 text-sm">
            <p className="text-xs font-semibold uppercase text-muted-foreground">Comorbidades já cadastradas</p>
            <ul className="mt-1 list-disc pl-5">
              {comorbidades.filter((c) => !c.data_fim).map((c) => <li key={c.id}>{c.descricao}</li>)}
            </ul>
            <button type="button" onClick={() => nav({ to: "/pacientes" })} className="mt-2 text-primary underline text-xs">
              Editar cadastro do paciente
            </button>
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <BotaoOpcao ativo={!temCuidado} onClick={() => setA({ observacoes_transporte: "" })}>Não</BotaoOpcao>
          <BotaoOpcao ativo={temCuidado} onClick={() => setA({ observacoes_transporte: agenda.observacoes_transporte || " " })}>Sim</BotaoOpcao>
        </div>
        {temCuidado && (
          <textarea value={agenda.observacoes_transporte} onChange={(e) => setA({ observacoes_transporte: e.target.value })}
            rows={3} placeholder="Cuidados no transporte" className="w-full rounded-xl border bg-background p-3" />
        )}
      </StepShell>
    );
  }

  if (etapa === "a_veiculo") {
    conteudo = (
      <StepShell grupo="Agendamento" passo={passoAgenda} total={10} pergunta="Necessidade de veículo"
        ajuda="Prioridade de carro de passeio é preferência, não obrigatoriedade."
        onVoltar={() => setEtapa("a_cuidados")} onAvancar={() => setEtapa("a_observacao")}>
        <div className="grid grid-cols-1 gap-3">
          {(Object.keys(RESTRICAO_VEICULO_LABEL) as RestricaoVeiculo[]).map((k) => (
            <BotaoOpcao key={k} ativo={agenda.restricao_veiculo === k} onClick={() => setA({ restricao_veiculo: k })}
              className="text-left">
              {RESTRICAO_VEICULO_LABEL[k]}
            </BotaoOpcao>
          ))}
        </div>
        <label className="flex items-center gap-3 text-sm font-semibold">
          <input type="checkbox" checked={agenda.necessita_maqueiro}
            onChange={(e) => setA({ necessita_maqueiro: e.target.checked })} className="h-5 w-5" />
          Necessita maqueiro
        </label>
      </StepShell>
    );
  }

  if (etapa === "a_observacao") {
    const tem = agenda.observacoes.trim().length > 0;
    conteudo = (
      <StepShell grupo="Agendamento" passo={passoAgenda} total={10} pergunta="Alguma observação especial para esta viagem?"
        onVoltar={() => setEtapa("a_veiculo")} onAvancar={() => setEtapa("a_revisao")} avancarLabel="Revisar">
        <div className="grid grid-cols-2 gap-3">
          <BotaoOpcao ativo={!tem} onClick={() => setA({ observacoes: "" })}>Não</BotaoOpcao>
          <BotaoOpcao ativo={tem} onClick={() => setA({ observacoes: agenda.observacoes || " " })}>Sim</BotaoOpcao>
        </div>
        {tem && (
          <textarea value={agenda.observacoes} onChange={(e) => setA({ observacoes: e.target.value })}
            rows={3} placeholder="Observação da viagem" className="w-full rounded-xl border bg-background p-3" />
        )}
      </StepShell>
    );
  }

  if (etapa === "a_revisao" && paciente) {
    const completo = !!(agenda.data_viagem && agenda.horario_procedimento && agenda.municipio_destino && agenda.unidade_destino && agenda.procedimento);
    conteudo = (
      <StepShell grupo="Agendamento" passo={10} total={10} pergunta="Confira o agendamento"
        onVoltar={() => setEtapa("a_observacao")}
        rodape={
          <button type="button" disabled={salvando || !completo} onClick={() => void salvarAgendamento()}
            className="flex-1 h-12 rounded-xl bg-primary text-primary-foreground font-semibold disabled:opacity-50">
            {salvando ? "Salvando…" : "Confirmar agendamento"}
          </button>
        }
      >
        <div className="space-y-1 text-sm">
          <div className="text-lg font-semibold">{paciente.nome}</div>
          <div className="font-mono">{isoParaBR(agenda.data_viagem)} • {agenda.horario_procedimento}</div>
          <div>{agenda.unidade_destino}</div>
          <div>{agenda.municipio_destino}</div>
          <div>{agenda.procedimento}</div>
          <div>{resumoAcomp}</div>
          <div>{RESTRICAO_VEICULO_LABEL[agenda.restricao_veiculo]}{agenda.necessita_maqueiro ? " · com maqueiro" : ""}</div>
        </div>
        {!completo && <p className="text-sm text-destructive">Faltam informações obrigatórias — volte e complete as etapas.</p>}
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
          <BotaoOpcao onClick={() => { setAgenda({ ...formAgendaVazio }); setEtapa("a_data"); }}>
            Novo agendamento para este paciente
          </BotaoOpcao>
          <BotaoOpcao onClick={() => {
            setPaciente(null); setForm(formPacienteVazio); setAgenda({ ...formAgendaVazio });
            setTermo(""); setEtapa("buscar");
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
      <PageHeader title="Agendamento Guiado" description="Assistente rápido: uma pergunta por tela." />
      {conteudo}
    </>
  );
}

function Linha({ rotulo, valor }: { rotulo: string; valor?: string | null }) {
  return (
    <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-2">
      <dt className="shrink-0 text-muted-foreground sm:w-32">{rotulo}</dt>
      <dd className="font-medium break-words">{valor || "—"}</dd>
    </div>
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
      <p className="font-semibold">Sugestões de pacientes semelhantes</p>
      {lista.map((p) => (
        <button key={p.id} type="button" onClick={() => onUsar(p)} className="block w-full text-left rounded-lg border p-2 hover:bg-muted">
          {p.nome} — CPF {cpfMascarado(p.cpf)}
        </button>
      ))}
    </div>
  );
}
