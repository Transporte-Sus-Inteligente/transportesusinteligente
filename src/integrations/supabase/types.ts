export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      agendamentos: {
        Row: {
          acompanhantes: Json
          atualizado_por: string | null
          bairro: string | null
          cep: string | null
          cidade: string | null
          cns: string | null
          complemento: string | null
          contato_emergencia: Json | null
          cpf: string
          created_at: string
          criado_por: string | null
          data_nascimento: string | null
          data_viagem: string
          estado: string | null
          horario_procedimento: string
          horario_saida: string | null
          id: string
          idade: number | null
          local_saida: string | null
          logradouro: string | null
          motorista_nome: string | null
          motorista_telefone: string | null
          municipio_destino: string
          necessita_acompanhante: boolean
          nome_acompanhante: string | null
          nome_paciente: string
          numero: string | null
          observacao_viagem: string | null
          observacoes: string | null
          procedimento: string
          raca_cor: string | null
          status: Database["public"]["Enums"]["agendamento_status"]
          telefone: string
          unidade_destino: string
          unidade_solicitante: string
          updated_at: string
          veiculo: string | null
          veiculo_id: string | null
          veiculo_placa: string | null
        }
        Insert: {
          acompanhantes?: Json
          atualizado_por?: string | null
          bairro?: string | null
          cep?: string | null
          cidade?: string | null
          cns?: string | null
          complemento?: string | null
          contato_emergencia?: Json | null
          cpf: string
          created_at?: string
          criado_por?: string | null
          data_nascimento?: string | null
          data_viagem: string
          estado?: string | null
          horario_procedimento: string
          horario_saida?: string | null
          id?: string
          idade?: number | null
          local_saida?: string | null
          logradouro?: string | null
          motorista_nome?: string | null
          motorista_telefone?: string | null
          municipio_destino: string
          necessita_acompanhante?: boolean
          nome_acompanhante?: string | null
          nome_paciente: string
          numero?: string | null
          observacao_viagem?: string | null
          observacoes?: string | null
          procedimento: string
          raca_cor?: string | null
          status?: Database["public"]["Enums"]["agendamento_status"]
          telefone: string
          unidade_destino: string
          unidade_solicitante: string
          updated_at?: string
          veiculo?: string | null
          veiculo_id?: string | null
          veiculo_placa?: string | null
        }
        Update: {
          acompanhantes?: Json
          atualizado_por?: string | null
          bairro?: string | null
          cep?: string | null
          cidade?: string | null
          cns?: string | null
          complemento?: string | null
          contato_emergencia?: Json | null
          cpf?: string
          created_at?: string
          criado_por?: string | null
          data_nascimento?: string | null
          data_viagem?: string
          estado?: string | null
          horario_procedimento?: string
          horario_saida?: string | null
          id?: string
          idade?: number | null
          local_saida?: string | null
          logradouro?: string | null
          motorista_nome?: string | null
          motorista_telefone?: string | null
          municipio_destino?: string
          necessita_acompanhante?: boolean
          nome_acompanhante?: string | null
          nome_paciente?: string
          numero?: string | null
          observacao_viagem?: string | null
          observacoes?: string | null
          procedimento?: string
          raca_cor?: string | null
          status?: Database["public"]["Enums"]["agendamento_status"]
          telefone?: string
          unidade_destino?: string
          unidade_solicitante?: string
          updated_at?: string
          veiculo?: string | null
          veiculo_id?: string | null
          veiculo_placa?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "agendamentos_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "veiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      historico_alteracoes: {
        Row: {
          acao: string
          agendamento_id: string
          created_at: string
          dados_anteriores: Json | null
          dados_novos: Json | null
          id: string
          usuario_responsavel: string
        }
        Insert: {
          acao: string
          agendamento_id: string
          created_at?: string
          dados_anteriores?: Json | null
          dados_novos?: Json | null
          id?: string
          usuario_responsavel: string
        }
        Update: {
          acao?: string
          agendamento_id?: string
          created_at?: string
          dados_anteriores?: Json | null
          dados_novos?: Json | null
          id?: string
          usuario_responsavel?: string
        }
        Relationships: [
          {
            foreignKeyName: "historico_alteracoes_agendamento_id_fkey"
            columns: ["agendamento_id"]
            isOneToOne: false
            referencedRelation: "agendamentos"
            referencedColumns: ["id"]
          },
        ]
      }
      veiculos: {
        Row: {
          ativo: boolean
          capacidade: number
          created_at: string
          id: string
          motorista_nome: string | null
          motorista_telefone: string | null
          nome: string
          placa: string
          tipo: string
          updated_at: string
        }
        Insert: {
          ativo?: boolean
          capacidade: number
          created_at?: string
          id?: string
          motorista_nome?: string | null
          motorista_telefone?: string | null
          nome: string
          placa: string
          tipo: string
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          capacidade?: number
          created_at?: string
          id?: string
          motorista_nome?: string | null
          motorista_telefone?: string | null
          nome?: string
          placa?: string
          tipo?: string
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      [_ in never]: never
    }
    Enums: {
      agendamento_status:
        | "Agendado"
        | "Confirmado"
        | "Realizado"
        | "Faltou"
        | "Cancelado"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      agendamento_status: [
        "Agendado",
        "Confirmado",
        "Realizado",
        "Faltou",
        "Cancelado",
      ],
    },
  },
} as const
