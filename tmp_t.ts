import { gerarFolhasSaidaConjuntoPDF, gerarFolhaSaidaPDF } from "./src/lib/folhaSaida";
import fs from "fs";
const mk=(n:number,acomp:number,uni:string,hora:string)=>({data_viagem:"2026-09-03",horario_saida:hora,modo_motorista:"proprio",motorista_nome:"JOSE",veiculo:{tipo:"van",capacidade:15},veiculo_nome:"VAN 1",veiculo_placa:"ABC-1234",unidade_destino_principal:uni,municipio_destino_principal:"RIO",pacientes:Array.from({length:n},(_,i)=>({nome_paciente:`PACIENTE ${i+1}`,acompanhantes:Array.from({length:acomp},(_,k)=>({nome:"A"+k})),logradouro:"RUA TESTE",numero:"100",bairro:"CENTRO",horario_procedimento:"08:00",horario_saida:hora,procedimento:"CONSULTA",telefone:"24999998888",unidade_destino:i%2?uni:"HOSPITAL SEGUNDO",municipio_destino:"RIO"}))} as any);
const a=mk(5,0,"HOSPITAL A","06:00"), b=mk(3,1,"HOSPITAL B","07:00"), c=mk(2,2,"HOSPITAL C","08:00"), d=mk(40,0,"HOSPITAL D","09:00");
const doc:any = await gerarFolhaSaidaPDF(a, new (await import("jspdf")).default({orientation:"landscape",unit:"mm",format:"a4"}));
console.log("individual pages", doc.getNumberOfPages());
const doc2:any = await gerarFolhaSaidaPDF(d, new (await import("jspdf")).default({orientation:"landscape",unit:"mm",format:"a4"}));
console.log("40 pacientes pages", doc2.getNumberOfPages());
fs.writeFileSync("/tmp/fs/out.pdf", Buffer.from(doc2.output("arraybuffer")));
