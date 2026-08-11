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
          veiculo?: string | null
          horario_saida?: string | null
          horario_retorno_previsto?: string | null
          local_saida?: string | null
          contato_emergencia?: Json | null
          veiculos?: Json | null
          data_nascimento?: string | null
          observacao_viagem?: string | null
        }
        Insert: Partial<Database["public"]["Tables"]["agendamentos"]["Row"]>
        Update: Partial<Database["public"]["Tables"]["agendamentos"]["Row"]>
      }
      pacientes: {
        Row: {
          id: string
          nome: string | null
          cpf: string | null
          cns: string | null
          data_nascimento: string | null
          telefone: string | null
          criado_at: string | null
          bairro: string | null
          comorbidades: string | null
          cep?: string | null
          logradouro?: string | null
          numero?: string | null
          complemento?: string | null
          cidade?: string | null
          estado?: string | null
        }
        Insert: Partial<Database["public"]["Tables"]["pacientes"]["Row"]>
        Update: Partial<Database["public"]["Tables"]["pacientes"]["Row"]>
      }
      ceps_referencia: {
        Row: {
          cep: string
          logradouro: string | null
          bairro: string | null
          cidade: string | null
          uf: string | null
          municipio?: string | null
        }
        Insert: Partial<Database["public"]["Tables"]["ceps_referencia"]["Row"]>
        Update: Partial<Database["public"]["Tables"]["ceps_referencia"]["Row"]>
      }
      ceps_importacoes: {
        Row: {
          id: string
          ceps_processados: number | null
          importacao_id: string | null
        }
        Insert: Partial<Database["public"]["Tables"]["ceps_importacoes"]["Row"]>
        Update: Partial<Database["public"]["Tables"]["ceps_importacoes"]["Row"]>
      }
      veiculo_intercorrencias: {
        Row: {
          id: string
          veiculo_id: string | null
          data_parada: string | null
          data_retorno: string | null
          hora_retorno: string | null
          motivo: string | null
          observacao: string | null
          tipo: string | null
          observacao_retorno?: string | null
          hora_parada?: string | null
        }
        Insert: Partial<Database["public"]["Tables"]["veiculo_intercorrencias"]["Row"]>
        Update: Partial<Database["public"]["Tables"]["veiculo_intercorrencias"]["Row"]>
      }
      profiles: {
        Row: {
          user_id: string
          nome: string | null
          email: string | null
          status: string | null
          ativo: boolean | null
          aprovado_por: string | null
          aprovado_em: string | null
        }
        Insert: Partial<Database["public"]["Tables"]["profiles"]["Row"]>
        Update: Partial<Database["public"]["Tables"]["profiles"]["Row"]>
      }
      historico_alteracoes: {
        Row: {
          id: string
          agendamento_id: string | null
          usuario_responsavel: string | null
          acao: string | null
          dados_anteriores: Json | null
          dados_novos: Json | null
          criado_at: string | null
        }
        Insert: Partial<Database["public"]["Tables"]["historico_alteracoes"]["Row"]>
        Update: Partial<Database["public"]["Tables"]["historico_alteracoes"]["Row"]>
      }
      user_roles: {
        Row: {
          id: string
          user_id: string | null
          role: string | null
        }
        Insert: Partial<Database["public"]["Tables"]["user_roles"]["Row"]>
        Update: Partial<Database["public"]["Tables"]["user_roles"]["Row"]>
      }
      unidades: {
        Row: {
          id: string
          nome: string | null
          municipio: string | null
        }
        Insert: Partial<Database["public"]["Tables"]["unidades"]["Row"]>
        Update: Partial<Database["public"]["Tables"]["unidades"]["Row"]>
      }
      veiculos: {
        Row: {
          id: string
          placa: string | null
          tipo: string | null
          capacidade: number | null
        }
        Insert: Partial<Database["public"]["Tables"]["veiculos"]["Row"]>
        Update: Partial<Database["public"]["Tables"]["veiculos"]["Row"]>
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
      has_role: {
        Args: {
          _user_id: string
          _role: string
        }
        Returns: boolean
      }
      importar_base_ceps: {
        Args: {
          p_ceps: Json
        }
        Returns: Json
      }
    }
    Enums: {
      agendamento_status: "Agendado" | "Confirmado" | "Realizado" | "Faltou" | "Cancelado" | "Sem contato" | "Solicitado" | "Aguardando logistica" | "Veiculo definido"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}
