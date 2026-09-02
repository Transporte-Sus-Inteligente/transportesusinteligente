import { gerarFolhaSaidaPDF } from "./src/lib/folhaSaida";
import jsPDF from "jspdf";
import fs from "fs";
const mk=(n:number,acomp:number,uni:string,hora:string)=>({data_viagem:"2026-09-03",horario_saida:hora,modo_motorista:"proprio",motorista_nome:"JOSE",veiculo:{tipo:"van",capacidade:15},veiculo_nome:"VAN 1",veiculo_placa:"ABC-1234",unidade_destino_principal:uni,municipio_destino_principal:"RIO",pacientes:Array.from({length:n},(_,i)=>({nome_paciente:`MARIA DA SILVA SANTOS ${i+1}`,acompanhantes:Array.from({length:i%2?acomp:0},(_,k)=>({nome:"A"+k})),logradouro:"RUA TESTE",numero:"100",bairro:"CENTRO",horario_procedimento:"08:00",horario_saida:hora,procedimento:"CONSULTA",telefone:"24999998888",unidade_destino:i%2?uni:"HOSPITAL SEGUNDO DE LONGO NOME",municipio_destino:"RIO"}))} as any);
const doc:any=new jsPDF({orientation:"landscape",unit:"mm",format:"a4"});
await gerarFolhaSaidaPDF(mk(4,2,"HOSPITAL MUNICIPAL DO CORACAO","07:00"), doc);
fs.writeFileSync("/tmp/fs/out3.pdf", Buffer.from(doc.output("arraybuffer")));
