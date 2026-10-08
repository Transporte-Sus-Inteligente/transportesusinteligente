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
      access_log: {
        Row: {
          acao: string
          created_at: string
          detalhes: Json | null
          id: string
          user_id: string | null
        }
        Insert: {
          acao: string
          created_at?: string
          detalhes?: Json | null
          id?: string
          user_id?: string | null
        }
        Update: {
          acao?: string
          created_at?: string
          detalhes?: Json | null
          id?: string
          user_id?: string | null
        }
        Relationships: []
      }
      agendamentos: {
        Row: {
          acompanhantes: Json
          atualizado_por: string | null
          bairro: string | null
          cep: string | null
          cidade: string | null
          cns: string | null
          comorbidades: string | null
          complemento: string | null
          contato_emergencia: Json | null
          cpf: string
          created_at: string
          criado_por: string | null
          criado_por_user_id: string | null
          data_nascimento: string | null
          data_viagem: string
          diaria_atualizado_em: string | null
          diaria_atualizado_por: string | null
          estado: string | null
          grupo_agendamento_id: string | null
          horario_procedimento: string
          horario_retorno_previsto: string | null
          horario_saida: string | null
          id: string
          idade: number | null
          km_final: number | null
          km_informado_em: string | null
          km_informado_por: string | null
          km_inicial: number | null
          local_embarque: string | null
          local_saida: string | null
          logradouro: string | null
          modo_motorista: string
          motorista_id: string | null
          motorista_nome: string | null
          motorista_telefone: string | null
          municipio_destino: string
          necessidade_especial: boolean
          necessita_acompanhante: boolean
          necessita_maqueiro: boolean
          nome_acompanhante: string | null
          nome_paciente: string
          numero: string | null
          observacao_viagem: string | null
          observacoes: string | null
          observacoes_comorbidades_transporte: string | null
          paciente_id: string | null
          possui_diaria: boolean
          procedimento: string
          programacao_hemodialise_id: string | null
          raca_cor: string | null
          restricao_veiculo: string
          status: Database["public"]["Enums"]["agendamento_status"]
          telefone: string
          telefone_viagem: string | null
          ponto_referencia_embarque: string | null
          tipo_atendimento_municipal: string | null
          tipo_transporte: string
          unidade_destino: string
          unidade_solicitante: string
          updated_at: string
          valor_diaria: number | null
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
          comorbidades?: string | null
          complemento?: string | null
          contato_emergencia?: Json | null
          cpf: string
          created_at?: string
          criado_por?: string | null
          criado_por_user_id?: string | null
          data_nascimento?: string | null
          data_viagem: string
          diaria_atualizado_em?: string | null
          diaria_atualizado_por?: string | null
          estado?: string | null
          grupo_agendamento_id?: string | null
          horario_procedimento: string
          horario_retorno_previsto?: string | null
          horario_saida?: string | null
          id?: string
          idade?: number | null
          km_final?: number | null
          km_informado_em?: string | null
          km_informado_por?: string | null
          km_inicial?: number | null
          local_embarque?: string | null
          local_saida?: string | null
          logradouro?: string | null
          modo_motorista?: string
          motorista_id?: string | null
          motorista_nome?: string | null
          motorista_telefone?: string | null
          municipio_destino: string
          necessidade_especial?: boolean
          necessita_acompanhante?: boolean
          necessita_maqueiro?: boolean
          nome_acompanhante?: string | null
          nome_paciente: string
          numero?: string | null
          observacao_viagem?: string | null
          observacoes?: string | null
          observacoes_comorbidades_transporte?: string | null
          paciente_id?: string | null
          possui_diaria?: boolean
          procedimento: string
          programacao_hemodialise_id?: string | null
          raca_cor?: string | null
          restricao_veiculo?: string
          status?: Database["public"]["Enums"]["agendamento_status"]
          telefone: string
          telefone_viagem?: string | null
          ponto_referencia_embarque?: string | null
          tipo_atendimento_municipal?: string | null
          tipo_transporte?: string
          unidade_destino: string
          unidade_solicitante: string
          updated_at?: string
          valor_diaria?: number | null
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
          comorbidades?: string | null
          complemento?: string | null
          contato_emergencia?: Json | null
          cpf?: string
          created_at?: string
          criado_por?: string | null
          criado_por_user_id?: string | null
          data_nascimento?: string | null
          data_viagem?: string
          diaria_atualizado_em?: string | null
          diaria_atualizado_por?: string | null
          estado?: string | null
          grupo_agendamento_id?: string | null
          horario_procedimento?: string
          horario_retorno_previsto?: string | null
          horario_saida?: string | null
          id?: string
          idade?: number | null
          km_final?: number | null
          km_informado_em?: string | null
          km_informado_por?: string | null
          km_inicial?: number | null
          local_embarque?: string | null
          local_saida?: string | null
          logradouro?: string | null
          modo_motorista?: string
          motorista_id?: string | null
          motorista_nome?: string | null
          motorista_telefone?: string | null
          municipio_destino?: string
          necessidade_especial?: boolean
          necessita_acompanhante?: boolean
          necessita_maqueiro?: boolean
          nome_acompanhante?: string | null
          nome_paciente?: string
          numero?: string | null
          observacao_viagem?: string | null
          observacoes?: string | null
          observacoes_comorbidades_transporte?: string | null
          paciente_id?: string | null
          possui_diaria?: boolean
          procedimento?: string
          programacao_hemodialise_id?: string | null
          raca_cor?: string | null
          restricao_veiculo?: string
          status?: Database["public"]["Enums"]["agendamento_status"]
          telefone?: string
          telefone_viagem?: string | null
          ponto_referencia_embarque?: string | null
          tipo_atendimento_municipal?: string | null
          tipo_transporte?: string
          unidade_destino?: string
          unidade_solicitante?: string
          updated_at?: string
          valor_diaria?: number | null
          veiculo?: string | null
          veiculo_id?: string | null
          veiculo_placa?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "agendamentos_motorista_id_fkey"
            columns: ["motorista_id"]
            isOneToOne: false
            referencedRelation: "motoristas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agendamentos_paciente_id_fkey"
            columns: ["paciente_id"]
            isOneToOne: false
            referencedRelation: "pacientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agendamentos_programacao_hemodialise_id_fkey"
            columns: ["programacao_hemodialise_id"]
            isOneToOne: false
            referencedRelation: "programacoes_hemodialise"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agendamentos_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "veiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      ceps_importacoes: {
        Row: {
          arquivo_nome: string | null
          ceps_atualizados: number | null
          ceps_novos: number | null
          created_at: string | null
          criado_por: string | null
          detalhes: Json | null
          id: string
          pacientes_analisados: number | null
          pacientes_corrigidos: number | null
          total_registros: number | null
        }
        Insert: {
          arquivo_nome?: string | null
          ceps_atualizados?: number | null
          ceps_novos?: number | null
          created_at?: string | null
          criado_por?: string | null
          detalhes?: Json | null
          id?: string
          pacientes_analisados?: number | null
          pacientes_corrigidos?: number | null
          total_registros?: number | null
        }
        Update: {
          arquivo_nome?: string | null
          ceps_atualizados?: number | null
          ceps_novos?: number | null
          created_at?: string | null
          criado_por?: string | null
          detalhes?: Json | null
          id?: string
          pacientes_analisados?: number | null
          pacientes_corrigidos?: number | null
          total_registros?: number | null
        }
        Relationships: []
      }
      ceps_referencia: {
        Row: {
          bairro: string | null
          cep: string
          codigo_ibge: string | null
          complemento_cep: string | null
          created_at: string | null
          fonte_consulta: string | null
          id: string
          importacao_id: string | null
          logradouro: string | null
          municipio: string | null
          status: string | null
          uf: string | null
          updated_at: string | null
        }
        Insert: {
          bairro?: string | null
          cep: string
          codigo_ibge?: string | null
          complemento_cep?: string | null
          created_at?: string | null
          fonte_consulta?: string | null
          id?: string
          importacao_id?: string | null
          logradouro?: string | null
          municipio?: string | null
          status?: string | null
          uf?: string | null
          updated_at?: string | null
        }
        Update: {
          bairro?: string | null
          cep?: string
          codigo_ibge?: string | null
          complemento_cep?: string | null
          created_at?: string | null
          fonte_consulta?: string | null
          id?: string
          importacao_id?: string | null
          logradouro?: string | null
          municipio?: string | null
          status?: string | null
          uf?: string | null
          updated_at?: string | null
        }
        Relationships: []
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
      motoristas: {
        Row: {
          ativo: boolean
          cnh: string | null
          cpf: string | null
          created_at: string
          criado_por_user_id: string | null
          id: string
          matricula: string | null
          nome: string
          observacoes: string | null
          telefone: string | null
          updated_at: string
        }
        Insert: {
          ativo?: boolean
          cnh?: string | null
          cpf?: string | null
          created_at?: string
          criado_por_user_id?: string | null
          id?: string
          matricula?: string | null
          nome: string
          observacoes?: string | null
          telefone?: string | null
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          cnh?: string | null
          cpf?: string | null
          created_at?: string
          criado_por_user_id?: string | null
          id?: string
          matricula?: string | null
          nome?: string
          observacoes?: string | null
          telefone?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      observacoes_do_paciente: {
        Row: {
          ativo: boolean
          created_at: string
          criado_por: string | null
          criado_por_nome: string | null
          id: string
          observacao: string
          paciente_id: string
          tipo_observacao: string
          updated_at: string
          visibilidade: string
        }
        Insert: {
          ativo?: boolean
          created_at?: string
          criado_por?: string | null
          criado_por_nome?: string | null
          id?: string
          observacao: string
          paciente_id: string
          tipo_observacao?: string
          updated_at?: string
          visibilidade?: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          criado_por?: string | null
          criado_por_nome?: string | null
          id?: string
          observacao?: string
          paciente_id?: string
          tipo_observacao?: string
          updated_at?: string
          visibilidade?: string
        }
        Relationships: [
          {
            foreignKeyName: "observacoes_do_paciente_paciente_id_fkey"
            columns: ["paciente_id"]
            isOneToOne: false
            referencedRelation: "pacientes"
            referencedColumns: ["id"]
          },
        ]
      }
      paciente_comorbidades: {
        Row: {
          created_at: string
          data_fim: string | null
          data_inicio: string
          descricao: string
          encerrado_por_nome: string | null
          encerrado_por_user_id: string | null
          id: string
          motivo_encerramento: string | null
          observacao: string | null
          paciente_id: string
          registrado_por_nome: string | null
          registrado_por_user_id: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          data_fim?: string | null
          data_inicio?: string
          descricao: string
          encerrado_por_nome?: string | null
          encerrado_por_user_id?: string | null
          id?: string
          motivo_encerramento?: string | null
          observacao?: string | null
          paciente_id: string
          registrado_por_nome?: string | null
          registrado_por_user_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          data_fim?: string | null
          data_inicio?: string
          descricao?: string
          encerrado_por_nome?: string | null
          encerrado_por_user_id?: string | null
          id?: string
          motivo_encerramento?: string | null
          observacao?: string | null
          paciente_id?: string
          registrado_por_nome?: string | null
          registrado_por_user_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "paciente_comorbidades_paciente_id_fkey"
            columns: ["paciente_id"]
            isOneToOne: false
            referencedRelation: "pacientes"
            referencedColumns: ["id"]
          },
        ]
      }
      paciente_enderecos_historico: {
        Row: {
          campo: string
          cep_utilizado: string | null
          created_at: string | null
          criado_por_user_id: string | null
          id: string
          importacao_id: string | null
          motivo: string | null
          paciente_id: string | null
          valor_anterior: string | null
          valor_novo: string | null
        }
        Insert: {
          campo: string
          cep_utilizado?: string | null
          created_at?: string | null
          criado_por_user_id?: string | null
          id?: string
          importacao_id?: string | null
          motivo?: string | null
          paciente_id?: string | null
          valor_anterior?: string | null
          valor_novo?: string | null
        }
        Update: {
          campo?: string
          cep_utilizado?: string | null
          created_at?: string | null
          criado_por_user_id?: string | null
          id?: string
          importacao_id?: string | null
          motivo?: string | null
          paciente_id?: string | null
          valor_anterior?: string | null
          valor_novo?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "paciente_enderecos_historico_importacao_id_fkey"
            columns: ["importacao_id"]
            isOneToOne: false
            referencedRelation: "ceps_importacoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "paciente_enderecos_historico_paciente_id_fkey"
            columns: ["paciente_id"]
            isOneToOne: false
            referencedRelation: "pacientes"
            referencedColumns: ["id"]
          },
        ]
      }
      paciente_notas_internas: {
        Row: {
          ativo: boolean
          created_at: string
          criado_por: string | null
          criado_por_nome: string | null
          id: string
          nota: string
          paciente_id: string
          updated_at: string
        }
        Insert: {
          ativo?: boolean
          created_at?: string
          criado_por?: string | null
          criado_por_nome?: string | null
          id?: string
          nota: string
          paciente_id: string
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          criado_por?: string | null
          criado_por_nome?: string | null
          id?: string
          nota?: string
          paciente_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "paciente_notas_internas_paciente_id_fkey"
            columns: ["paciente_id"]
            isOneToOne: false
            referencedRelation: "pacientes"
            referencedColumns: ["id"]
          },
        ]
      }
      pacientes: {
        Row: {
          bairro: string | null
          cep: string | null
          cidade: string | null
          cns: string | null
          comorbidades: string | null
          complemento: string | null
          cpf: string
          created_at: string
          criado_por_user_id: string | null
          data_nascimento: string | null
          estado: string | null
          id: string
          logradouro: string | null
          nome: string
          numero: string | null
          observacoes: string | null
          telefone: string | null
          updated_at: string
        }
        Insert: {
          bairro?: string | null
          cep?: string | null
          cidade?: string | null
          cns?: string | null
          comorbidades?: string | null
          complemento?: string | null
          cpf: string
          created_at?: string
          criado_por_user_id?: string | null
          data_nascimento?: string | null
          estado?: string | null
          id?: string
          logradouro?: string | null
          nome: string
          numero?: string | null
          observacoes?: string | null
          telefone?: string | null
          updated_at?: string
        }
        Update: {
          bairro?: string | null
          cep?: string | null
          cidade?: string | null
          cns?: string | null
          comorbidades?: string | null
          complemento?: string | null
          cpf?: string
          created_at?: string
          criado_por_user_id?: string | null
          data_nascimento?: string | null
          estado?: string | null
          id?: string
          logradouro?: string | null
          nome?: string
          numero?: string | null
          observacoes?: string | null
          telefone?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          aprovado_em: string | null
          aprovado_por: string | null
          ativo: boolean
          created_at: string
          email: string
          id: string
          nome: string
          status: Database["public"]["Enums"]["access_status"]
          updated_at: string
          user_id: string
        }
        Insert: {
          aprovado_em?: string | null
          aprovado_por?: string | null
          ativo?: boolean
          created_at?: string
          email: string
          id?: string
          nome?: string
          status?: Database["public"]["Enums"]["access_status"]
          updated_at?: string
          user_id: string
        }
        Update: {
          aprovado_em?: string | null
          aprovado_por?: string | null
          ativo?: boolean
          created_at?: string
          email?: string
          id?: string
          nome?: string
          status?: Database["public"]["Enums"]["access_status"]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      profissionais: {
        Row: {
          ativo: boolean
          cargo: string | null
          cpf: string | null
          created_at: string
          criado_por: string | null
          email: string | null
          id: string
          nome: string
          perfil_acesso: string | null
          telefone: string | null
          updated_at: string
        }
        Insert: {
          ativo?: boolean
          cargo?: string | null
          cpf?: string | null
          created_at?: string
          criado_por?: string | null
          email?: string | null
          id?: string
          nome: string
          perfil_acesso?: string | null
          telefone?: string | null
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          cargo?: string | null
          cpf?: string | null
          created_at?: string
          criado_por?: string | null
          email?: string | null
          id?: string
          nome?: string
          perfil_acesso?: string | null
          telefone?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      programacoes_hemodialise: {
        Row: {
          acompanhante: Json | null
          ativo: boolean
          created_at: string
          criado_por: string | null
          criado_por_user_id: string | null
          data_fim: string | null
          data_inicio: string
          dias_semana: number[]
          horario_retorno_previsto: string | null
          horario_saida: string | null
          horario_sessao: string
          id: string
          motorista_id: string | null
          municipio_clinica: string
          necessita_maqueiro: boolean
          observacoes: string | null
          paciente_id: string
          unidade_clinica: string | null
          unidade_saude_id: string | null
          updated_at: string
          veiculo_id: string | null
        }
        Insert: {
          acompanhante?: Json | null
          ativo?: boolean
          created_at?: string
          criado_por?: string | null
          criado_por_user_id?: string | null
          data_fim?: string | null
          data_inicio: string
          dias_semana?: number[]
          horario_retorno_previsto?: string | null
          horario_saida?: string | null
          horario_sessao: string
          id?: string
          motorista_id?: string | null
          municipio_clinica: string
          necessita_maqueiro?: boolean
          observacoes?: string | null
          paciente_id: string
          unidade_clinica?: string | null
          unidade_saude_id?: string | null
          updated_at?: string
          veiculo_id?: string | null
        }
        Update: {
          acompanhante?: Json | null
          ativo?: boolean
          created_at?: string
          criado_por?: string | null
          criado_por_user_id?: string | null
          data_fim?: string | null
          data_inicio?: string
          dias_semana?: number[]
          horario_retorno_previsto?: string | null
          horario_saida?: string | null
          horario_sessao?: string
          id?: string
          motorista_id?: string | null
          municipio_clinica?: string
          necessita_maqueiro?: boolean
          observacoes?: string | null
          paciente_id?: string
          unidade_clinica?: string | null
          unidade_saude_id?: string | null
          updated_at?: string
          veiculo_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "programacoes_hemodialise_motorista_id_fkey"
            columns: ["motorista_id"]
            isOneToOne: false
            referencedRelation: "motoristas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "programacoes_hemodialise_paciente_id_fkey"
            columns: ["paciente_id"]
            isOneToOne: false
            referencedRelation: "pacientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "programacoes_hemodialise_unidade_saude_id_fkey"
            columns: ["unidade_saude_id"]
            isOneToOne: false
            referencedRelation: "unidades_saude"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "programacoes_hemodialise_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "veiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      transportes_hemodialise_trechos: {
        Row: {
          agendamento_id: string
          created_at: string
          criado_por: string | null
          criado_por_user_id: string | null
          horario_chegada: string | null
          horario_saida: string | null
          id: string
          motorista_id: string | null
          observacao: string | null
          programacao_hemodialise_id: string | null
          status: string
          tipo_trecho: string
          updated_at: string
          veiculo_id: string | null
        }
        Insert: {
          agendamento_id: string
          created_at?: string
          criado_por?: string | null
          criado_por_user_id?: string | null
          horario_chegada?: string | null
          horario_saida?: string | null
          id?: string
          motorista_id?: string | null
          observacao?: string | null
          programacao_hemodialise_id?: string | null
          status?: string
          tipo_trecho: string
          updated_at?: string
          veiculo_id?: string | null
        }
        Update: {
          agendamento_id?: string
          created_at?: string
          criado_por?: string | null
          criado_por_user_id?: string | null
          horario_chegada?: string | null
          horario_saida?: string | null
          id?: string
          motorista_id?: string | null
          observacao?: string | null
          programacao_hemodialise_id?: string | null
          status?: string
          tipo_trecho?: string
          updated_at?: string
          veiculo_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "transportes_hemodialise_trechos_agendamento_id_fkey"
            columns: ["agendamento_id"]
            isOneToOne: false
            referencedRelation: "agendamentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transportes_hemodialise_trechos_motorista_id_fkey"
            columns: ["motorista_id"]
            isOneToOne: false
            referencedRelation: "motoristas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transportes_hemodialise_trechos_programacao_hemodialise_id_fkey"
            columns: ["programacao_hemodialise_id"]
            isOneToOne: false
            referencedRelation: "programacoes_hemodialise"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transportes_hemodialise_trechos_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "veiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      unidades_importacoes: {
        Row: {
          arquivo: string | null
          atualizadas: number
          created_at: string
          criadas: number
          erros: Json | null
          id: string
          ignoradas: number
          total_linhas: number
          user_id: string | null
          usuario_nome: string | null
        }
        Insert: {
          arquivo?: string | null
          atualizadas?: number
          created_at?: string
          criadas?: number
          erros?: Json | null
          id?: string
          ignoradas?: number
          total_linhas?: number
          user_id?: string | null
          usuario_nome?: string | null
        }
        Update: {
          arquivo?: string | null
          atualizadas?: number
          created_at?: string
          criadas?: number
          erros?: Json | null
          id?: string
          ignoradas?: number
          total_linhas?: number
          user_id?: string | null
          usuario_nome?: string | null
        }
        Relationships: []
      }
      unidades_saude: {
        Row: {
          ativo: boolean
          bairro: string
          cep: string
          complemento: string | null
          created_at: string
          criado_por_user_id: string | null
          endereco: string
          estado: string
          id: string
          municipio: string
          nome: string
          referencia: string | null
          updated_at: string
        }
        Insert: {
          ativo?: boolean
          bairro: string
          cep: string
          complemento?: string | null
          created_at?: string
          criado_por_user_id?: string | null
          endereco: string
          estado: string
          id?: string
          municipio: string
          nome: string
          referencia?: string | null
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          bairro?: string
          cep?: string
          complemento?: string | null
          created_at?: string
          criado_por_user_id?: string | null
          endereco?: string
          estado?: string
          id?: string
          municipio?: string
          nome?: string
          referencia?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      utilizacoes_veiculo_extra: {
        Row: {
          created_at: string
          criado_por_nome: string | null
          criado_por_user_id: string | null
          data_utilizacao: string
          destino: string | null
          finalidade: string
          hora_retorno: string | null
          hora_saida: string
          id: string
          modo_motorista: string
          motivo_cancelamento: string | null
          motorista_id: string | null
          motorista_nome: string | null
          municipio: string | null
          observacoes: string | null
          solicitante: string | null
          status: string
          tipo_utilizacao: string
          updated_at: string
          veiculo_id: string
        }
        Insert: {
          created_at?: string
          criado_por_nome?: string | null
          criado_por_user_id?: string | null
          data_utilizacao: string
          destino?: string | null
          finalidade: string
          hora_retorno?: string | null
          hora_saida: string
          id?: string
          modo_motorista?: string
          motivo_cancelamento?: string | null
          motorista_id?: string | null
          motorista_nome?: string | null
          municipio?: string | null
          observacoes?: string | null
          solicitante?: string | null
          status?: string
          tipo_utilizacao: string
          updated_at?: string
          veiculo_id: string
        }
        Update: {
          created_at?: string
          criado_por_nome?: string | null
          criado_por_user_id?: string | null
          data_utilizacao?: string
          destino?: string | null
          finalidade?: string
          hora_retorno?: string | null
          hora_saida?: string
          id?: string
          modo_motorista?: string
          motivo_cancelamento?: string | null
          motorista_id?: string | null
          motorista_nome?: string | null
          municipio?: string | null
          observacoes?: string | null
          solicitante?: string | null
          status?: string
          tipo_utilizacao?: string
          updated_at?: string
          veiculo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "utilizacoes_veiculo_extra_motorista_id_fkey"
            columns: ["motorista_id"]
            isOneToOne: false
            referencedRelation: "motoristas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "utilizacoes_veiculo_extra_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "veiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      veiculo_intercorrencias: {
        Row: {
          created_at: string
          criado_por_user_id: string | null
          data_parada: string
          data_retorno: string | null
          hora_parada: string | null
          hora_retorno: string | null
          id: string
          motivo: string
          observacao: string | null
          observacao_retorno: string | null
          tipo: string
          updated_at: string
          veiculo_id: string
        }
        Insert: {
          created_at?: string
          criado_por_user_id?: string | null
          data_parada: string
          data_retorno?: string | null
          hora_parada?: string | null
          hora_retorno?: string | null
          id?: string
          motivo: string
          observacao?: string | null
          observacao_retorno?: string | null
          tipo: string
          updated_at?: string
          veiculo_id: string
        }
        Update: {
          created_at?: string
          criado_por_user_id?: string | null
          data_parada?: string
          data_retorno?: string | null
          hora_parada?: string | null
          hora_retorno?: string | null
          id?: string
          motivo?: string
          observacao?: string | null
          observacao_retorno?: string | null
          tipo?: string
          updated_at?: string
          veiculo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "veiculo_intercorrencias_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "veiculos"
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
          oficial: boolean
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
          oficial?: boolean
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
          oficial?: boolean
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
      check_conflito_trecho_hemodialise: {
        Args: {
          _chegada: string
          _data: string
          _ignorar_trecho_id?: string
          _saida: string
          _veiculo_id: string
        }
        Returns: {
          conflito_agendamento_id: string
          conflito_chegada: string
          conflito_saida: string
          conflito_tipo_trecho: string
          conflito_trecho_id: string
        }[]
      }
      check_conflito_veiculo: {
        Args: {
          _data: string
          _ignorar_id?: string
          _retorno: string
          _saida: string
          _veiculo_id: string
        }
        Returns: {
          conflito_id: string
          conflito_retorno: string
          conflito_saida: string
        }[]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      importar_base_ceps: {
        Args: {
          _arquivo_nome: string
          _ceps: Json
          _detalhes?: Json
          _total_registros: number
        }
        Returns: {
          ceps_atualizados: number
          ceps_novos: number
          ceps_processados: number
          importacao_id: string
        }[]
      }
      is_aprovado: { Args: { _user_id: string }; Returns: boolean }
      reset_agendamentos_controlado: {
        Args: { p_simular?: boolean }
        Returns: Json
      }
    }
    Enums: {
      access_status: "pendente" | "aprovado" | "negado"
      agendamento_status:
        | "Agendado"
        | "Confirmado"
        | "Realizado"
        | "Faltou"
        | "Cancelado"
        | "Solicitado"
        | "Aguardando logistica"
        | "Veiculo definido"
        | "Sem contato"
      app_role: "admin" | "logistica" | "marcacao" | "atendente"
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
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
      access_status: ["pendente", "aprovado", "negado"],
      agendamento_status: [
        "Agendado",
        "Confirmado",
        "Realizado",
        "Faltou",
        "Cancelado",
        "Solicitado",
        "Aguardando logistica",
        "Veiculo definido",
        "Sem contato",
      ],
      app_role: ["admin", "logistica", "marcacao", "atendente"],
    },
  },
} as const
