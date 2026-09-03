import { gerarFolhaSaidaPDF, gerarFolhasSaidaConjuntoPDF } from "@/lib/folhaSaida";
const mkP = (n:number, unid:string[], acomp=0) => Array.from({length:n},(_,i)=>({
 id:String(i), nome_paciente:"PACIENTE TESTE NOME LONGO "+i, logradouro:"RUA JOAO FERREIRA DA SILVA", numero:String(100+i),
 bairro:"CENTRO", horario_procedimento:"08:00", horario_saida:"05:00", procedimento:"CONSULTA CARDIOLOGIA",
 telefone:"24999998888", unidade_destino:unid[i%unid.length], municipio_destino:"VOLTA REDONDA",
 acompanhantes: acomp? Array.from({length:acomp},(_,k)=>({nome:"ACOMP"+k})):[],
}));
const mkV = (n:number, unid:string[], acomp=0):any => ({ data_viagem:"2026-09-03", horario_saida:"05:00", veiculo_placa:"ABC1D23", veiculo_nome:"VAN", veiculo:{tipo:"Van"}, motorista_nome:"JOSE", pacientes: mkP(n,unid,acomp) });
const casos:[string,any][] = [
 ["poucos-1un", mkV(4,["HOSPITAL MUNICIPAL DO CORACAO"])],
 ["muitos-1un", mkV(22,["HOSPITAL MUNICIPAL DO CORACAO"])],
 ["muitos-4un", mkV(18,["HOSPITAL A","HOSPITAL MUNICIPAL DO CORACAO","CLINICA B","UPA C"])],
 ["acomp", mkV(6,["HOSPITAL A"],2)],
];
for (const [nome,v] of casos){ const d:any = await gerarFolhaSaidaPDF(v, new (await import("jspdf")).default({orientation:"landscape",unit:"mm",format:"a4"})); console.log(nome, "paginas=", d.internal.getNumberOfPages()); require("fs").writeFileSync(`/tmp/fs/${nome}.pdf`, Buffer.from(d.output("arraybuffer"))); }
