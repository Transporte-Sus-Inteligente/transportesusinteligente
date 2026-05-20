import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getAcompanhantes, type Agendamento } from "@/lib/agendamentos";
import { formatarDataBR } from "@/lib/exporters";
import { Printer, RotateCcw, Eye } from "lucide-react";

export const Route = createFileRoute("/voucher/$id")({
  head: () => ({ meta: [{ title: "Voucher de Transporte" }] }),
  component: VoucherPage,
});

function VoucherPage() {
  const { id } = Route.useParams();
  const [reimpressao, setReimpressao] = useState(false);
  const { data, isLoading } = useQuery({
    queryKey: ["agendamento", id],
    queryFn: async () => {
      const { data, error } = await supabase.from("agendamentos").select("*").eq("id", id).single();
      if (error) throw error;
      return data as Agendamento;
    },
  });

  if (isLoading || !data) {
    return <div className="p-8 text-center text-muted-foreground">Carregando voucher…</div>;
  }

  const numero = `TRP-${data.data_viagem.replaceAll("-", "")}-${data.id.slice(0, 6).toUpperCase()}`;
  const acomp = getAcompanhantes(data);

  const imprimir = (re: boolean) => {
    setReimpressao(re);
    setTimeout(() => window.print(), 100);
  };

  return (
    <>
      <div className="no-print bg-slate-100 min-h-screen py-8">
        <div className="max-w-2xl mx-auto px-4">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2 text-slate-700">
              <Eye className="h-5 w-5" />
              <h1 className="text-lg font-semibold">Pré-visualização do Voucher</h1>
            </div>
            <div className="text-xs text-slate-500">80mm × 100mm · Paisagem · Térmica</div>
          </div>

          <div className="flex gap-2 mb-6">
            <button
              onClick={() => imprimir(false)}
              className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold shadow hover:opacity-90"
            >
              <Printer className="h-4 w-4" /> Imprimir Voucher
            </button>
            <button
              onClick={() => imprimir(true)}
              className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-slate-700 text-white text-sm font-semibold shadow hover:opacity-90"
            >
              <RotateCcw className="h-4 w-4" /> Reimprimir Voucher
            </button>
          </div>

          <div className="bg-white shadow-lg rounded p-4 inline-block">
            <div style={{ width: "100mm", height: "80mm", transform: "scale(2.2)", transformOrigin: "top left" }}>
              <VoucherTermico data={data} numero={numero} acomp={acomp} reimpressao={reimpressao} />
            </div>
            <div style={{ width: `${100 * 2.2}mm`, height: `${80 * 2.2}mm` }} />
          </div>
        </div>
      </div>

      <div className="print-only">
        <VoucherTermico data={data} numero={numero} acomp={acomp} reimpressao={reimpressao} />
      </div>

      <style>{`
        @page { size: 100mm 80mm; margin: 0; }
        .print-only { display: none; }
        @media print {
          .no-print { display: none !important; }
          .print-only { display: block !important; }
          html, body { margin: 0; padding: 0; background: white; }
        }
      `}</style>
    </>
  );
}

function VoucherTermico({
  data, numero, acomp, reimpressao,
}: {
  data: Agendamento; numero: string; acomp: ReturnType<typeof getAcompanhantes>; reimpressao: boolean;
}) {
  const dataBR = formatarDataBR(data.data_viagem);
  const hora = data.horario_procedimento.slice(0, 5);
  const horaSaida = data.horario_saida ? data.horario_saida.slice(0, 5) : null;

  return (
    <div
      style={{
        width: "100mm",
        height: "80mm",
        padding: "3mm 4mm",
        boxSizing: "border-box",
        fontFamily: "'Arial Narrow', Arial, sans-serif",
        color: "#000",
        background: "#fff",
        display: "flex",
        flexDirection: "column",
        fontSize: "9pt",
        lineHeight: 1.15,
        overflow: "hidden",
      }}
    >
      {/* Cabeçalho */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1.5px solid #000", paddingBottom: "1mm" }}>
        <div style={{ fontSize: "12pt", fontWeight: 900, letterSpacing: "0.5px" }}>TRANSPORTE SUS</div>
        <div style={{ fontSize: "7pt", textAlign: "right", lineHeight: 1.1 }}>
          <div style={{ fontWeight: 700 }}>Barra do Piraí</div>
          <div style={{ fontFamily: "monospace" }}>{numero}</div>
        </div>
      </div>

      {/* Data e Hora — alto destaque */}
      <div style={{ display: "flex", gap: "2mm", marginTop: "1.5mm" }}>
        <div style={{ flex: 1, border: "1.5px solid #000", padding: "1mm 2mm", textAlign: "center" }}>
          <div style={{ fontSize: "6.5pt", fontWeight: 700, letterSpacing: "0.5px" }}>DATA</div>
          <div style={{ fontSize: "13pt", fontWeight: 900, lineHeight: 1 }}>{dataBR}</div>
        </div>
        <div style={{ flex: 1, border: "1.5px solid #000", padding: "1mm 2mm", textAlign: "center" }}>
          <div style={{ fontSize: "6.5pt", fontWeight: 700, letterSpacing: "0.5px" }}>HORA</div>
          <div style={{ fontSize: "13pt", fontWeight: 900, lineHeight: 1 }}>{hora}</div>
        </div>
        {horaSaida && (
          <div style={{ flex: 1, border: "1px solid #000", padding: "1mm 2mm", textAlign: "center" }}>
            <div style={{ fontSize: "6.5pt", fontWeight: 700, letterSpacing: "0.5px" }}>SAÍDA</div>
            <div style={{ fontSize: "11pt", fontWeight: 800, lineHeight: 1 }}>{horaSaida}</div>
          </div>
        )}
      </div>

      {/* Passageiro */}
      <div style={{ marginTop: "1.5mm" }}>
        <div style={{ fontSize: "6.5pt", fontWeight: 700, letterSpacing: "0.5px" }}>PASSAGEIRO</div>
        <div
          style={{
            fontSize: data.nome_paciente.length > 32 ? "11pt" : "13pt",
            fontWeight: 900,
            textTransform: "uppercase",
            lineHeight: 1.05,
            wordBreak: "break-word",
          }}
        >
          {data.nome_paciente}
        </div>
        <div style={{ fontSize: "7.5pt" }}>
          CPF {data.cpf}
          {data.telefone ? ` · Tel ${data.telefone}` : ""}
        </div>
      </div>

      {/* Destino */}
      <div style={{ marginTop: "1.5mm", display: "flex", gap: "2mm", alignItems: "stretch" }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: "6.5pt", fontWeight: 700, letterSpacing: "0.5px" }}>DESTINO</div>
          <div style={{ fontSize: "9pt", fontWeight: 800, lineHeight: 1.15 }}>{data.municipio_destino}</div>
          <div style={{ fontSize: "8pt", fontWeight: 600, lineHeight: 1.15, wordBreak: "break-word" }}>
            {data.unidade_destino}
          </div>
        </div>
        <div
          style={{
            minWidth: "18mm",
            border: "1.5px solid #000",
            padding: "1mm",
            textAlign: "center",
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
          }}
        >
          <div style={{ fontSize: "6.5pt", fontWeight: 700, letterSpacing: "0.3px" }}>ACOMP.</div>
          <div style={{ fontSize: "16pt", fontWeight: 900, lineHeight: 1 }}>{acomp.length}</div>
        </div>
      </div>

      {/* Acompanhantes */}
      {acomp.length > 0 && (
        <div style={{ marginTop: "1mm", fontSize: "7pt", lineHeight: 1.2 }}>
          <span style={{ fontWeight: 700 }}>Acomp.: </span>
          {acomp.map((a, i) => (
            <span key={i}>
              {i > 0 ? " · " : ""}
              {a.nome}
              {a.vinculo ? ` (${a.vinculo})` : ""}
            </span>
          ))}
        </div>
      )}

      {/* Local de saída */}
      {data.local_saida && (
        <div style={{ marginTop: "1mm", fontSize: "7.5pt", lineHeight: 1.15 }}>
          <span style={{ fontWeight: 700 }}>Local de saída: </span>
          {data.local_saida}
        </div>
      )}

      {/* Veículo / Motorista */}
      {(data.veiculo || data.veiculo_placa || data.motorista_nome) && (
        <div
          style={{
            marginTop: "auto",
            borderTop: "1px dashed #000",
            paddingTop: "1mm",
            display: "flex",
            justifyContent: "space-between",
            fontSize: "7.5pt",
            gap: "2mm",
          }}
        >
          <div style={{ flex: 1 }}>
            <span style={{ fontWeight: 700 }}>Motorista: </span>
            {data.motorista_nome || "—"}
            {data.motorista_telefone ? ` · ${data.motorista_telefone}` : ""}
          </div>
          <div style={{ flex: 1, textAlign: "right" }}>
            <span style={{ fontWeight: 700 }}>Veículo: </span>
            {[data.veiculo, data.veiculo_placa].filter(Boolean).join(" · ") || "—"}
          </div>
        </div>
      )}

      {/* Rodapé com flag de reimpressão */}
      {reimpressao && (
        <div
          style={{
            position: "absolute",
            fontSize: "6.5pt",
            fontWeight: 700,
            color: "#000",
            marginTop: "0.5mm",
          }}
        >
          REIMPRESSÃO
        </div>
      )}
    </div>
  );
}
