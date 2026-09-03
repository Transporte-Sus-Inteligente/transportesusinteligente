import { gerarFolhaSaidaPDF } from "@/lib/folhaSaida";
import jsPDF from "jspdf";
const mk=(n:number,u:string[]):any=>({data_viagem:"2026-09-03",horario_saida:"05:00",veiculo_placa:"ABC1D23",veiculo_nome:"VAN",veiculo:{tipo:"Van"},motorista_nome:"JOSE",pacientes:Array.from({length:n},(_,i)=>({id:String(i),nome_paciente:"MARIA DA SILVA "+i,logradouro:"RUA X",numero:String(i),bairro:"CENTRO",horario_procedimento:"08:00",horario_saida:"05:00",procedimento:"CONSULTA",telefone:"24999998888",unidade_destino:u[i%u.length],municipio_destino:"VR",acompanhantes:i%3?[]:[{nome:"A"},{nome:"B"}]}))});
const doc=new jsPDF({orientation:"landscape",unit:"mm",format:"a4"});
const vs=[mk(5,["HOSP A"]),mk(8,["HOSP A","HOSP B","CLINICA C","UPA D"]),mk(3,["HOSP A"])];
for(let i=0;i<vs.length;i++){ if(i>0) doc.addPage(); await gerarFolhaSaidaPDF(vs[i],doc); }
console.log("paginas conjunto=", (doc as any).internal.getNumberOfPages());
require("fs").writeFileSync("/tmp/fs/conjunto.pdf", Buffer.from(doc.output("arraybuffer")));
