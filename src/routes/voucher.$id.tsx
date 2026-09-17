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
            <div className="text-xs text-slate-500">80mm × 100mm · Retrato · Térmica</div>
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
            <div style={{ width: "100mm", height: "80mm", transform: "scale(2.4)", transformOrigin: "top left" }}>
              <VoucherTermico data={data} numero={numero} acomp={acomp} reimpressao={reimpressao} />
            </div>
            <div style={{ width: `${100 * 2.4}mm`, height: `${80 * 2.4}mm` }} />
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
  const quantidadeAcompanhantes = acomp.length;

  return (
    <div
      style={{
        width: "100mm",
        height: "80mm",
        padding: "3mm",
        boxSizing: "border-box",
        fontFamily: "Arial, Helvetica, sans-serif",
        color: "#000",
        background: "#fff",
        display: "flex",
        flexDirection: "column",
        fontSize: "9pt",
        lineHeight: 1.2,
        overflow: "hidden",
        position: "relative",
        textTransform: "uppercase",
        fontWeight: 700,
      }}
    >
      {/* Cabeçalho */}
      <div style={{ textAlign: "center", background: "#000", color: "#fff", padding: "1.5mm 1mm", marginBottom: "1.5mm" }}>
        <div style={{ fontSize: "13pt", fontWeight: 900, letterSpacing: "1px" }}>TRANSPORTE SUS</div>
        <div style={{ fontSize: "7pt", display: "flex", justifyContent: "space-between", marginTop: "0.5mm", fontWeight: 700 }}>
          <span>BARRA DO PIRAÍ</span>
          <span style={{ fontFamily: "monospace" }}>{numero}</span>
        </div>
      </div>

      {/* Data e Hora */}
      <div style={{ display: "flex", gap: "1.5mm" }}>
        <div style={{ flex: 1, border: "2px solid #000", padding: "1mm", textAlign: "center" }}>
          <div style={{ fontSize: "7pt", fontWeight: 900, letterSpacing: "1px" }}>DATA</div>
          <div style={{ fontSize: "13pt", fontWeight: 900, lineHeight: 1 }}>{dataBR}</div>
        </div>
        <div style={{ flex: 1, border: "2px solid #000", padding: "1mm", textAlign: "center" }}>
          <div style={{ fontSize: "7pt", fontWeight: 900, letterSpacing: "1px" }}>HORA</div>
          <div style={{ fontSize: "13pt", fontWeight: 900, lineHeight: 1 }}>{hora}</div>
        </div>
      </div>
      {/* Passageiro */}
      <div style={{ marginTop: "1.5mm", background: "#000", color: "#fff", padding: "1.5mm" }}>
        <div style={{ fontSize: "7pt", fontWeight: 900, letterSpacing: "1px" }}>PASSAGEIRO</div>
        <div
          style={{
            fontSize: data.nome_paciente.length > 28 ? "11pt" : "13pt",
            fontWeight: 900,
            lineHeight: 1.1,
            wordBreak: "break-word",
          }}
        >
          {data.nome_paciente}
        </div>
        <div style={{ fontSize: "7.5pt", fontWeight: 700, marginTop: "0.5mm" }}>
          CPF {data.cpf}
          {data.telefone ? ` · TEL ${data.telefone}` : ""}
        </div>
      </div>

>>>>>>> REPLACE

FILE: src/routes/voucher.$id.tsx
<<<<<<< SEARCH
      {/* Comorbidade */}
      <div style={{ marginTop: "1mm", fontSize: "8pt", lineHeight: 1.2, fontWeight: 900 }}>
        COMORBIDADE:{" "}
        <span style={{ background: data.comorbidades || data.necessidade_especial ? "#000" : "transparent", color: data.comorbidades || data.necessidade_especial ? "#fff" : "#000", padding: "0 1mm" }}>
          {data.comorbidades || data.necessidade_especial ? "SIM" : "NÃO"}
        </span>
        {data.comorbidades && (
          <div style={{ fontSize: "7pt", fontWeight: 700, marginTop: "0.5mm", textTransform: "uppercase" }}>{data.comorbidades}</div>
        )}
      </div>

=======
      {/* Destino */}
      <div style={{ marginTop: "1.5mm" }}>
        <div style={{ fontSize: "7pt", fontWeight: 900, letterSpacing: "1px" }}>DESTINO</div>
        <div style={{ display: "flex", gap: "1.5mm", alignItems: "stretch" }}>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: "10pt", fontWeight: 900, lineHeight: 1.15 }}>{data.municipio_destino}</div>
            <div style={{ fontSize: "8pt", fontWeight: 700, lineHeight: 1.15, wordBreak: "break-word" }}>
              {data.unidade_destino}
            </div>
          </div>
          <div
            style={{
              minWidth: "16mm",
              background: "#000",
              color: "#fff",
              padding: "0.5mm",
              textAlign: "center",
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
            }}
          >
            <div style={{ fontSize: "6.5pt", fontWeight: 900 }}>ACOMP.</div>
            <div style={{ fontSize: "16pt", fontWeight: 900, lineHeight: 1 }}>{acomp.length}</div>
          </div>
        </div>
      </div>


      {/* Comorbidade */}
      <div style={{ marginTop: "1mm", fontSize: "8pt", lineHeight: 1.2, fontWeight: 900 }}>
        COMORBIDADE:{" "}
        <span style={{ background: data.comorbidades || data.necessidade_especial ? "#000" : "transparent", color: data.comorbidades || data.necessidade_especial ? "#fff" : "#000", padding: "0 1mm" }}>
          {data.comorbidades || data.necessidade_especial ? "SIM" : "NÃO"}
        </span>
        {data.comorbidades && (
          <div style={{ fontSize: "7pt", fontWeight: 700, marginTop: "0.5mm", textTransform: "uppercase" }}>{data.comorbidades}</div>
        )}
      </div>

      {/* Acompanhantes */}
      {acomp.filter((a) => (a.nome ?? "").trim()).length > 0 && (
        <div style={{ marginTop: "1mm", fontSize: "7.5pt", lineHeight: 1.25, fontWeight: 700 }}>
          <span style={{ fontWeight: 900 }}>ACOMP.: </span>
          {acomp.filter((a) => (a.nome ?? "").trim()).map((a, i) => (
            <span key={i}>
              {i > 0 ? " · " : ""}
              {a.nome}
              {a.vinculo ? ` (${a.vinculo})` : ""}
            </span>
          ))}
        </div>
      )}


      {/* Orientação ao paciente */}
      <div style={{ marginTop: "auto", border: "2px solid #000", padding: "1.5mm", fontSize: "6.5pt", lineHeight: 1.2, fontWeight: 900 }}>
        <div style={{ fontSize: "7pt", marginBottom: "0.5mm" }}>OBSERVAÇÃO:</div>
        O LOCAL E O HORÁRIO DE EMBARQUE DEVERÃO SER CONFIRMADOS NO DIA ANTERIOR À VIAGEM, ATRAVÉS DO NÚMERO (24) 99986-1857, PREFERENCIALMENTE POR WHATSAPP, NO HORÁRIO DE 18:00H ÀS 20:00H.
      </div>

      {/* Veículo / Motorista */}
      {false && (data.veiculo || data.veiculo_placa || data.motorista_nome) && (
        <div
          style={{
            marginTop: "auto",
            borderTop: "2px solid #000",
            paddingTop: "1mm",
            fontSize: "7.5pt",
            lineHeight: 1.3,
            fontWeight: 700,
          }}
        >
          <div>
            <span style={{ fontWeight: 900 }}>MOTORISTA: </span>
            {data.motorista_nome || "—"}
            {data.motorista_telefone ? ` · ${data.motorista_telefone}` : ""}
          </div>
          <div>
            <span style={{ fontWeight: 900 }}>VEÍCULO: </span>
            {[data.veiculo, data.veiculo_placa].filter(Boolean).join(" · ") || "—"}
          </div>
        </div>
      )}


      {/* Rodapé com flag de reimpressão */}
      {reimpressao && (
        <div
          style={{
            position: "absolute",
            bottom: "1mm",
            right: "2mm",
            fontSize: "7pt",
            fontWeight: 900,
            color: "#fff",
            background: "#000",
            padding: "0.5mm 1.5mm",
          }}
        >
          REIMPRESSÃO
        </div>
      )}
    </div>
  );
}
