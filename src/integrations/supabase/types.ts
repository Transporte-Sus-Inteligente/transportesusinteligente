export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export interface Database {
  public: {
    Tables: {
      agendamentos: {
        Row: {
          id: string
          paciente_id: string | null
          nome_paciente: string | null
          cpf: string | null
          cns: string | null
          data_viagem: string | null
          horario_procedimento: string | null
          unidade_destino: string | null
          municipio_destino: string | null
          bairro: string | null
          procedimento: string | null
          status: Database["public"]["Enums"]["agendamento_status"] | null
          acompanhantes: Json | null
          veiculo_id: string | null
          veiculo_placa: string | null
          motorista_id: string | null
          motorista_nome: string | null
          motorista_telefone: string | null
          observacoes: string | null
          observacoes_comorbidades_transporte: string | null
          necessita_maqueiro: boolean | null
          restricao_veiculo: string | null
          criado_at: string | null
          created_at: string | null
          atualizado_at: string | null
          criado_por: string | null
          criado_por_user_id: string | null
          atualizado_por: string | null
          tipo_transporte: string | null
          idade: number | null
          cep: string | null
          logradouro: string | null
          cidade: string | null
          estado: string | null
          complemento: string | null
          numero: string | null
          telefone: string | null
        }
        Insert: Database["public"]["Tables"]["agendamentos"]["Row"]
        Update: Partial<Database["public"]["Tables"]["agendamentos"]["Row"]>
      }
      pacientes: {
        Row: {
          id: string
          nome: string
          cpf: string
          cns: string | null
          data_nascimento: string | null
          telefone: string | null
          criado_at: string | null
        }
        Insert: Partial<Database["public"]["Tables"]["pacientes"]["Row"]>
        Update: Partial<Database["public"]["Tables"]["pacientes"]["Row"]>
      }
      profiles: {
        Row: {
          user_id: string
          nome: string | null
        }
        Insert: Partial<Database["public"]["Tables"]["profiles"]["Row"]>
        Update: Partial<Database["public"]["Tables"]["profiles"]["Row"]>
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      limpar_duplicidades_importacao_1008: {
        Args: {
          p_pares: Json
          p_usuario_nome: string
        }
        Returns: Json
      }
    }
    Enums: {
      agendamento_status: "Agendado" | "Confirmado" | "Realizado" | "Faltou" | "Cancelado" | "Sem contato"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}
