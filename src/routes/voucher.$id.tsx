import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getAcompanhantes, getContatoEmergencia, type Agendamento } from "@/lib/agendamentos";
import { formatarDataBR } from "@/lib/exporters";
import { Printer } from "lucide-react";

export const Route = createFileRoute("/voucher/$id")({
  head: () => ({ meta: [{ title: "Voucher de Transporte" }] }),
  component: VoucherPage,
});

function VoucherPage() {
  const { id } = Route.useParams();
  const { data, isLoading } = useQuery({
    queryKey: ["agendamento", id],
    queryFn: async () => {
      const { data, error } = await supabase.from("agendamentos").select("*").eq("id", id).single();
      if (error) throw error;
      return data as Agendamento;
    },
  });

  useEffect(() => {
    if (data) {
      const t = setTimeout(() => window.print(), 400);
      return () => clearTimeout(t);
    }
  }, [data]);

  if (isLoading || !data) {
    return <div className="p-8 text-center text-muted-foreground">Carregando voucher…</div>;
  }

  const numero = `TRP-${data.data_viagem.replaceAll("-", "")}-${data.id.slice(0, 6).toUpperCase()}`;

  return (
    <>
      <div className="no-print fixed top-4 right-4 z-50 flex gap-2">
        <button onClick={() => window.print()} className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold shadow">
          <Printer className="h-4 w-4" /> Imprimir
        </button>
      </div>

      <div className="voucher-page">
        <VoucherCopy data={data} numero={numero} via="1ª VIA — PACIENTE" comAssinatura />
        <div className="voucher-divider" />
        <VoucherCopy data={data} numero={numero} via="2ª VIA — SECRETARIA" comAssinatura />
      </div>

      <style>{`
        @page { size: A4 portrait; margin: 8mm; }
        body { background: #f1f5f9; }
        .voucher-page { width: 194mm; height: 281mm; margin: 0 auto; background: white; display: flex; flex-direction: column; }
        .voucher-divider { border-top: 2px dashed #94a3b8; margin: 2mm 0; position: relative; flex-shrink: 0; }
        .voucher-divider::before { content: "✂  recorte aqui"; position: absolute; left: 50%; top: -9px; transform: translateX(-50%); background: white; padding: 0 8px; font-size: 9px; color: #64748b; }
        .voucher-copy { padding: 4mm 6mm; flex: 1; display: flex; flex-direction: column; overflow: hidden; }
        @media print { .no-print { display: none !important; } body { background: white; } .voucher-page { box-shadow: none; margin: 0; width: 100%; height: auto; } }
        @media screen { .voucher-page { box-shadow: 0 4px 24px rgba(0,0,0,0.1); margin-top: 24px; margin-bottom: 24px; } }
      `}</style>
    </>
  );
}

function VoucherCopy({ data, numero, via, comAssinatura }: {
  data: Agendamento; numero: string; via: string; comAssinatura?: boolean;
}) {
  const acomp = getAcompanhantes(data);
  const emerg = getContatoEmergencia(data);

  return (
    <div className="voucher-copy" style={{ fontFamily: "system-ui, sans-serif", color: "#0f172a" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", borderBottom: "2px solid #1e40af", paddingBottom: "3px" }}>
        <div>
          <div style={{ fontSize: "8px", letterSpacing: "1.2px", color: "#475569", textTransform: "uppercase" }}>
            Secretaria Municipal de Saúde · Barra do Piraí
          </div>
          <div style={{ fontSize: "13px", fontWeight: 700, marginTop: "1px" }}>
            Voucher de Transporte de Pacientes
          </div>
        </div>
        <div style={{ textAlign: "right" }}>
          <div style={{ fontSize: "8px", color: "#475569", textTransform: "uppercase" }}>{via}</div>
          <div style={{ fontSize: "12px", fontWeight: 700, fontFamily: "monospace", color: "#1e40af", marginTop: "1px" }}>
            Nº {numero}
          </div>
        </div>
      </div>

      <Section title="Dados do Paciente">
        <Field label="Nome" value={data.nome_paciente} wide />
        <Field label="CPF" value={data.cpf} />
        <Field label="CNS" value={data.cns ?? "—"} />
        <Field label="Idade" value={data.idade !== null && data.idade !== undefined ? `${data.idade} anos` : "—"} />
        <Field label="Telefone" value={data.telefone} />
        <Field label="CEP" value={data.cep ?? "—"} />
        <Field label="Raça/Cor" value={data.raca_cor ?? "—"} />
      </Section>

      <Section title="Dados da Viagem">
        <Field label="Data da viagem" value={formatarDataBR(data.data_viagem)} />
        <Field label="Horário do procedimento" value={data.horario_procedimento.slice(0, 5)} />
        <Field label="Horário de saída" value={data.horario_saida ? data.horario_saida.slice(0, 5) : "—"} />
        <Field label="Município de destino" value={data.municipio_destino} />
        <Field label="Local de saída" value={data.local_saida || "—"} wide />
        <Field label="Unidade de destino" value={data.unidade_destino} wide />
        <Field label="Procedimento" value={data.procedimento} wide />
        <Field label="Unidade solicitante" value={data.unidade_solicitante} wide />
      </Section>

      {(data.veiculo || data.veiculo_placa || data.motorista_nome) && (
        <Section title="Transporte">
          <Field label="Veículo" value={data.veiculo ?? "—"} />
          <Field label="Placa" value={data.veiculo_placa ?? "—"} />
          <Field label="Motorista" value={data.motorista_nome ?? "—"} />
          <Field label="Tel. motorista" value={data.motorista_telefone ?? "—"} />
        </Section>
      )}

      {acomp.length > 0 && (
        <div style={{ marginTop: "2.5mm" }}>
          <div style={{ fontSize: "8px", fontWeight: 700, color: "#1e40af", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: "1px" }}>
            Acompanhantes ({acomp.length})
          </div>
          <div style={{ border: "1px solid #cbd5e1", padding: "3px 6px", borderRadius: "3px", fontSize: "9px" }}>
            {acomp.map((a, i) => (
              <div key={i} style={{ marginBottom: "1px" }}>
                <strong>{i + 1}. {a.nome}</strong>
                {a.vinculo ? ` · ${a.vinculo}` : ""}
                {a.cpf ? ` · CPF ${a.cpf}` : ""}
                {a.telefone ? ` · ${a.telefone}` : ""}
              </div>
            ))}
          </div>
        </div>
      )}

      {emerg && (
        <div style={{ marginTop: "2mm", fontSize: "9px" }}>
          <strong style={{ color: "#1e40af" }}>Emergência:</strong> {emerg.nome}
          {emerg.vinculo ? ` (${emerg.vinculo})` : ""} · {emerg.telefone}
        </div>
      )}

      {data.observacoes && (
        <div style={{ marginTop: "2mm", fontSize: "9px" }}>
          <strong>Observações:</strong> {data.observacoes}
        </div>
      )}

      {comAssinatura && (
        <div style={{ marginTop: "auto", paddingTop: "5mm", display: "flex", justifyContent: "space-between", gap: "10mm" }}>
          <SignatureLine label="Assinatura do Paciente / Responsável" />
          <SignatureLine label="Servidor Responsável" />
        </div>
      )}

      <div style={{ marginTop: "2mm", fontSize: "7px", color: "#64748b", textAlign: "center", borderTop: "1px solid #e2e8f0", paddingTop: "2px" }}>
        Apresente este voucher no embarque · Emitido em {new Date().toLocaleString("pt-BR")}
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ marginTop: "2.5mm" }}>
      <div style={{ fontSize: "8px", fontWeight: 700, color: "#1e40af", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: "1px" }}>
        {title}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "2px 8px", border: "1px solid #cbd5e1", padding: "3px 6px", borderRadius: "3px" }}>
        {children}
      </div>
    </div>
  );
}

function Field({ label, value, wide }: { label: string; value: string; wide?: boolean }) {
  return (
    <div style={{ gridColumn: wide ? "1 / -1" : "auto", fontSize: "10px", lineHeight: 1.3 }}>
      <span style={{ color: "#64748b", fontSize: "8px", textTransform: "uppercase", letterSpacing: "0.4px", display: "block" }}>{label}</span>
      <span style={{ fontWeight: 600 }}>{value || "—"}</span>
    </div>
  );
}

function SignatureLine({ label }: { label: string }) {
  return (
    <div style={{ flex: 1, textAlign: "center" }}>
      <div style={{ borderTop: "1px solid #0f172a", marginTop: "10mm", paddingTop: "2px", fontSize: "9px", color: "#475569" }}>
        {label}
      </div>
    </div>
  );
}
