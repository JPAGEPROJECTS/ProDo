
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "prodo": {
          Tables: {
            "actuaciones": {
                  Row: {
                    "actor_id": string,"creado_en": string,"cuenta_id": string,"herramienta": string,"id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id": string,"creado_en"?: string,"cuenta_id": string,"herramienta": string,"id"?: string
                  }
                  Update: {
                    "actor_id"?: string,"creado_en"?: string,"cuenta_id"?: string,"herramienta"?: string,"id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"bloques": {
                  Row: {
                    "color": Database["prodo"]['Enums']["color_app"],"contenido": string,"creado_en": string,"id": string,"marcado": boolean,"nivel": number,"posicion": number,"tarea_id": string,"tipo": Database["prodo"]['Enums']["tipo_bloque"]
                  }
                  ComputedFields: never
                  Insert: {
                    "color"?: Database["prodo"]['Enums']["color_app"],"contenido"?: string,"creado_en"?: string,"id"?: string,"marcado"?: boolean,"nivel"?: number,"posicion": number,"tarea_id": string,"tipo": Database["prodo"]['Enums']["tipo_bloque"]
                  }
                  Update: {
                    "color"?: Database["prodo"]['Enums']["color_app"],"contenido"?: string,"creado_en"?: string,"id"?: string,"marcado"?: boolean,"nivel"?: number,"posicion"?: number,"tarea_id"?: string,"tipo"?: Database["prodo"]['Enums']["tipo_bloque"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "bloques_tarea_id_fkey"
      columns: ["tarea_id"]
isOneToOne: false
      referencedRelation: "mis_asignadas"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bloques_tarea_id_fkey"
      columns: ["tarea_id"]
isOneToOne: false
      referencedRelation: "tareas"
      referencedColumns: ["id"]
    }
                  ]
                },"codigos_vinculo": {
                  Row: {
                    "acceso_id": string,"codigo_hash": string,"creado_en": string,"id": string,"usado_en": string | null,"vence_en": string
                  }
                  ComputedFields: never
                  Insert: {
                    "acceso_id": string,"codigo_hash": string,"creado_en"?: string,"id"?: string,"usado_en"?: string | null,"vence_en"?: string
                  }
                  Update: {
                    "acceso_id"?: string,"codigo_hash"?: string,"creado_en"?: string,"id"?: string,"usado_en"?: string | null,"vence_en"?: string
                  }
                  Relationships: [
                    
                  ]
                },"compartidos": {
                  Row: {
                    "compartido_en": string,"grupo_id": string | null,"id": string,"rol": Database["prodo"]['Enums']["rol_compartido"],"tarea_id": string | null,"usuario_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "compartido_en"?: string,"grupo_id"?: string | null,"id"?: string,"rol"?: Database["prodo"]['Enums']["rol_compartido"],"tarea_id"?: string | null,"usuario_id": string
                  }
                  Update: {
                    "compartido_en"?: string,"grupo_id"?: string | null,"id"?: string,"rol"?: Database["prodo"]['Enums']["rol_compartido"],"tarea_id"?: string | null,"usuario_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "compartidos_grupo_id_fkey"
      columns: ["grupo_id"]
isOneToOne: false
      referencedRelation: "grupos"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "compartidos_tarea_id_fkey"
      columns: ["tarea_id"]
isOneToOne: false
      referencedRelation: "mis_asignadas"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "compartidos_tarea_id_fkey"
      columns: ["tarea_id"]
isOneToOne: false
      referencedRelation: "tareas"
      referencedColumns: ["id"]
    }
                  ]
                },"cuenta_alias": {
                  Row: {
                    "alias": string,"usuario_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "alias": string,"usuario_id": string
                  }
                  Update: {
                    "alias"?: string,"usuario_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"etiquetas": {
                  Row: {
                    "color": Database["prodo"]['Enums']["color_app"],"dueno_id": string,"id": string,"nombre": string
                  }
                  ComputedFields: never
                  Insert: {
                    "color"?: Database["prodo"]['Enums']["color_app"],"dueno_id": string,"id"?: string,"nombre": string
                  }
                  Update: {
                    "color"?: Database["prodo"]['Enums']["color_app"],"dueno_id"?: string,"id"?: string,"nombre"?: string
                  }
                  Relationships: [
                    
                  ]
                },"grupos": {
                  Row: {
                    "archivado": boolean,"color": Database["prodo"]['Enums']["color_app"],"creado_en": string,"descripcion": string | null,"dueno_id": string,"fondo": string | null,"icono": string | null,"id": string,"nombre": string,"padre_id": string | null,"posicion": number,"tipo": Database["prodo"]['Enums']["tipo_grupo"]
                  }
                  ComputedFields: never
                  Insert: {
                    "archivado"?: boolean,"color"?: Database["prodo"]['Enums']["color_app"],"creado_en"?: string,"descripcion"?: string | null,"dueno_id": string,"fondo"?: string | null,"icono"?: string | null,"id"?: string,"nombre": string,"padre_id"?: string | null,"posicion"?: number,"tipo"?: Database["prodo"]['Enums']["tipo_grupo"]
                  }
                  Update: {
                    "archivado"?: boolean,"color"?: Database["prodo"]['Enums']["color_app"],"creado_en"?: string,"descripcion"?: string | null,"dueno_id"?: string,"fondo"?: string | null,"icono"?: string | null,"id"?: string,"nombre"?: string,"padre_id"?: string | null,"posicion"?: number,"tipo"?: Database["prodo"]['Enums']["tipo_grupo"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "grupos_padre_id_fkey"
      columns: ["padre_id"]
isOneToOne: false
      referencedRelation: "grupos"
      referencedColumns: ["id"]
    }
                  ]
                },"intentos_codigo": {
                  Row: {
                    "en": string,"usuario_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "en"?: string,"usuario_id": string
                  }
                  Update: {
                    "en"?: string,"usuario_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"intentos_entrada": {
                  Row: {
                    "en": string,"usuario": string
                  }
                  ComputedFields: never
                  Insert: {
                    "en"?: string,"usuario": string
                  }
                  Update: {
                    "en"?: string,"usuario"?: string
                  }
                  Relationships: [
                    
                  ]
                },"mi_dia": {
                  Row: {
                    "creado_en": string,"fecha": string,"tarea_id": string,"usuario_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "creado_en"?: string,"fecha": string,"tarea_id": string,"usuario_id"?: string
                  }
                  Update: {
                    "creado_en"?: string,"fecha"?: string,"tarea_id"?: string,"usuario_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "mi_dia_tarea_id_fkey"
      columns: ["tarea_id"]
isOneToOne: false
      referencedRelation: "mis_asignadas"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_dia_tarea_id_fkey"
      columns: ["tarea_id"]
isOneToOne: false
      referencedRelation: "tareas"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_dia_usuario_id_fkey"
      columns: ["usuario_id"]
isOneToOne: false
      referencedRelation: "perfiles"
      referencedColumns: ["id"]
    }
                  ]
                },"notificaciones": {
                  Row: {
                    "creado_en": string,"cuerpo": string | null,"grupo_id": string | null,"id": string,"leida": boolean,"tarea_id": string | null,"tipo": string,"titulo": string,"url": string | null,"usuario_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "creado_en"?: string,"cuerpo"?: string | null,"grupo_id"?: string | null,"id"?: string,"leida"?: boolean,"tarea_id"?: string | null,"tipo": string,"titulo": string,"url"?: string | null,"usuario_id": string
                  }
                  Update: {
                    "creado_en"?: string,"cuerpo"?: string | null,"grupo_id"?: string | null,"id"?: string,"leida"?: boolean,"tarea_id"?: string | null,"tipo"?: string,"titulo"?: string,"url"?: string | null,"usuario_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notificaciones_grupo_id_fkey"
      columns: ["grupo_id"]
isOneToOne: false
      referencedRelation: "grupos"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notificaciones_tarea_id_fkey"
      columns: ["tarea_id"]
isOneToOne: false
      referencedRelation: "mis_asignadas"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notificaciones_tarea_id_fkey"
      columns: ["tarea_id"]
isOneToOne: false
      referencedRelation: "tareas"
      referencedColumns: ["id"]
    }
                  ]
                },"perfiles": {
                  Row: {
                    "apariencia": Json | null,"avatar": string | null,"correo": string,"fondo": string | null,"id": string,"nombre": string | null,"notif_asignaciones": boolean,"notif_compartidos": boolean,"notif_recordatorios": boolean,"posponer_min": number,"recordatorio_antes": number | null,"recordatorio_pantalla_completa": boolean,"usuario": string | null,"zona_horaria": string
                  }
                  ComputedFields: never
                  Insert: {
                    "apariencia"?: Json | null,"avatar"?: string | null,"correo": string,"fondo"?: string | null,"id": string,"nombre"?: string | null,"notif_asignaciones"?: boolean,"notif_compartidos"?: boolean,"notif_recordatorios"?: boolean,"posponer_min"?: number,"recordatorio_antes"?: number | null,"recordatorio_pantalla_completa"?: boolean,"usuario"?: string | null,"zona_horaria"?: string
                  }
                  Update: {
                    "apariencia"?: Json | null,"avatar"?: string | null,"correo"?: string,"fondo"?: string | null,"id"?: string,"nombre"?: string | null,"notif_asignaciones"?: boolean,"notif_compartidos"?: boolean,"notif_recordatorios"?: boolean,"posponer_min"?: number,"recordatorio_antes"?: number | null,"recordatorio_pantalla_completa"?: boolean,"usuario"?: string | null,"zona_horaria"?: string
                  }
                  Relationships: [
                    
                  ]
                },"plantillas": {
                  Row: {
                    "bloques": NonNullable<Json>,"color": Database["prodo"]['Enums']["color_app"],"creado_en": string,"dueno_id": string,"id": string,"nombre": string,"titulo": string
                  }
                  ComputedFields: never
                  Insert: {
                    "bloques"?: NonNullable<Json>,"color"?: Database["prodo"]['Enums']["color_app"],"creado_en"?: string,"dueno_id"?: string,"id"?: string,"nombre": string,"titulo"?: string
                  }
                  Update: {
                    "bloques"?: NonNullable<Json>,"color"?: Database["prodo"]['Enums']["color_app"],"creado_en"?: string,"dueno_id"?: string,"id"?: string,"nombre"?: string,"titulo"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "plantillas_dueno_id_fkey"
      columns: ["dueno_id"]
isOneToOne: false
      referencedRelation: "perfiles"
      referencedColumns: ["id"]
    }
                  ]
                },"recomendaciones": {
                  Row: {
                    "creado_en": string,"id": string,"texto": string,"usuario_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "creado_en"?: string,"id"?: string,"texto": string,"usuario_id"?: string
                  }
                  Update: {
                    "creado_en"?: string,"id"?: string,"texto"?: string,"usuario_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "recomendaciones_usuario_id_fkey"
      columns: ["usuario_id"]
isOneToOne: false
      referencedRelation: "perfiles"
      referencedColumns: ["id"]
    }
                  ]
                },"recordatorios": {
                  Row: {
                    "creado_en": string,"cuando": string,"enviado": boolean,"id": string,"pantalla_completa": boolean,"repetir": string | null,"repetir_cada": number,"repetir_hasta": string | null,"repetir_veces": number | null,"sonado": number,"tarea_id": string,"usuario_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "creado_en"?: string,"cuando": string,"enviado"?: boolean,"id"?: string,"pantalla_completa"?: boolean,"repetir"?: string | null,"repetir_cada"?: number,"repetir_hasta"?: string | null,"repetir_veces"?: number | null,"sonado"?: number,"tarea_id": string,"usuario_id"?: string
                  }
                  Update: {
                    "creado_en"?: string,"cuando"?: string,"enviado"?: boolean,"id"?: string,"pantalla_completa"?: boolean,"repetir"?: string | null,"repetir_cada"?: number,"repetir_hasta"?: string | null,"repetir_veces"?: number | null,"sonado"?: number,"tarea_id"?: string,"usuario_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "recordatorios_tarea_id_fkey"
      columns: ["tarea_id"]
isOneToOne: false
      referencedRelation: "mis_asignadas"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "recordatorios_tarea_id_fkey"
      columns: ["tarea_id"]
isOneToOne: false
      referencedRelation: "tareas"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "recordatorios_usuario_id_fkey"
      columns: ["usuario_id"]
isOneToOne: false
      referencedRelation: "perfiles"
      referencedColumns: ["id"]
    }
                  ]
                },"suscripciones_push": {
                  Row: {
                    "auth": string | null,"creado_en": string,"endpoint": string,"id": string,"p256dh": string | null,"plataforma": string,"usuario_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "auth"?: string | null,"creado_en"?: string,"endpoint": string,"id"?: string,"p256dh"?: string | null,"plataforma"?: string,"usuario_id": string
                  }
                  Update: {
                    "auth"?: string | null,"creado_en"?: string,"endpoint"?: string,"id"?: string,"p256dh"?: string | null,"plataforma"?: string,"usuario_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"tarea_etiquetas": {
                  Row: {
                    "etiqueta_id": string,"tarea_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "etiqueta_id": string,"tarea_id": string
                  }
                  Update: {
                    "etiqueta_id"?: string,"tarea_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tarea_etiquetas_etiqueta_id_fkey"
      columns: ["etiqueta_id"]
isOneToOne: false
      referencedRelation: "etiquetas"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tarea_etiquetas_tarea_id_fkey"
      columns: ["tarea_id"]
isOneToOne: false
      referencedRelation: "mis_asignadas"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tarea_etiquetas_tarea_id_fkey"
      columns: ["tarea_id"]
isOneToOne: false
      referencedRelation: "tareas"
      referencedColumns: ["id"]
    }
                  ]
                },"tareas": {
                  Row: {
                    "actualizado_en": string,"asignado_a": string | null,"color": Database["prodo"]['Enums']["color_app"],"completada": boolean,"completada_en": string | null,"completada_por": string | null,"creada_por_ia": boolean,"creado_en": string,"dueno_id": string,"fecha_limite": string | null,"fijada": boolean,"grupo_id": string | null,"id": string,"posicion": number,"recordatorio": string | null,"recordatorio_enviado": boolean,"repeticion_creada": boolean,"repetir": string | null,"repetir_cada": number,"titulo": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"asignado_a"?: string | null,"color"?: Database["prodo"]['Enums']["color_app"],"completada"?: boolean,"completada_en"?: string | null,"completada_por"?: string | null,"creada_por_ia"?: boolean,"creado_en"?: string,"dueno_id": string,"fecha_limite"?: string | null,"fijada"?: boolean,"grupo_id"?: string | null,"id"?: string,"posicion"?: number,"recordatorio"?: string | null,"recordatorio_enviado"?: boolean,"repeticion_creada"?: boolean,"repetir"?: string | null,"repetir_cada"?: number,"titulo": string
                  }
                  Update: {
                    "actualizado_en"?: string,"asignado_a"?: string | null,"color"?: Database["prodo"]['Enums']["color_app"],"completada"?: boolean,"completada_en"?: string | null,"completada_por"?: string | null,"creada_por_ia"?: boolean,"creado_en"?: string,"dueno_id"?: string,"fecha_limite"?: string | null,"fijada"?: boolean,"grupo_id"?: string | null,"id"?: string,"posicion"?: number,"recordatorio"?: string | null,"recordatorio_enviado"?: boolean,"repeticion_creada"?: boolean,"repetir"?: string | null,"repetir_cada"?: number,"titulo"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tareas_grupo_id_fkey"
      columns: ["grupo_id"]
isOneToOne: false
      referencedRelation: "grupos"
      referencedColumns: ["id"]
    }
                  ]
                },"vinculos": {
                  Row: {
                    "acceso_id": string,"alias": string | null,"creado_en": string,"cuenta_id": string,"id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "acceso_id": string,"alias"?: string | null,"creado_en"?: string,"cuenta_id": string,"id"?: string
                  }
                  Update: {
                    "acceso_id"?: string,"alias"?: string | null,"creado_en"?: string,"cuenta_id"?: string,"id"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            "mis_asignadas": {
                  Row: {
                    "actualizado_en": string,"asignado_a": string | null,"color": Database["prodo"]['Enums']["color_app"],"completada": boolean,"completada_en": string | null,"completada_por": string | null,"creada_por_ia": boolean,"creado_en": string,"dueno_id": string,"fecha_limite": string | null,"fijada": boolean,"grupo_id": string | null,"id": string,"posicion": number,"recordatorio": string | null,"recordatorio_enviado": boolean,"repeticion_creada": boolean,"repetir": string | null,"repetir_cada": number,"titulo": string
                  }
                  ComputedFields: never
                  Insert: {
                           "actualizado_en"?: string | null,"asignado_a"?: string | null,"color"?: Database["prodo"]['Enums']["color_app"] | null,"completada"?: boolean | null,"completada_en"?: string | null,"completada_por"?: string | null,"creada_por_ia"?: boolean | null,"creado_en"?: string | null,"dueno_id"?: string | null,"fecha_limite"?: string | null,"fijada"?: boolean | null,"grupo_id"?: string | null,"id"?: string | null,"posicion"?: number | null,"recordatorio"?: string | null,"recordatorio_enviado"?: boolean | null,"repeticion_creada"?: boolean | null,"repetir"?: string | null,"repetir_cada"?: number | null,"titulo"?: string | null
                         }
                        Update: {
                           "actualizado_en"?: string | null,"asignado_a"?: string | null,"color"?: Database["prodo"]['Enums']["color_app"] | null,"completada"?: boolean | null,"completada_en"?: string | null,"completada_por"?: string | null,"creada_por_ia"?: boolean | null,"creado_en"?: string | null,"dueno_id"?: string | null,"fecha_limite"?: string | null,"fijada"?: boolean | null,"grupo_id"?: string | null,"id"?: string | null,"posicion"?: number | null,"recordatorio"?: string | null,"recordatorio_enviado"?: boolean | null,"repeticion_creada"?: boolean | null,"repetir"?: string | null,"repetir_cada"?: number | null,"titulo"?: string | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "tareas_grupo_id_fkey"
      columns: ["grupo_id"]
isOneToOne: false
      referencedRelation: "grupos"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Functions: {
            "_alias_de":
{ Args: { "p_usuario": string }; Returns: string
                           },
"_alias_ocupado":
{ Args: { "p_alias": string,"p_quien": string,"p_sin_propia"?: boolean,"p_sin_vinculo"?: string }; Returns: boolean
                           },
"_alias_valido":
{ Args: { "p_alias": string }; Returns: string
                           },
"_asegurar_alias":
{ Args: { "p_usuario": string }; Returns: undefined
                           },
"_buscar_codigo":
{ Args: { "p_codigo": string }; Returns: string
                           },
"_exigir_sesion_propia":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"abrir_actuacion":
{ Args: { "p_alias": string,"p_herramienta": string }; Returns: string
                           },
"aceptar_codigo_vinculo":
{ Args: { "p_codigo": string }; Returns: string
                           },
"actividad_en_mi_cuenta":
{ Args: { "p_limite"?: number }; Returns: {
              "actor_nombre": string,"en": string,"herramienta": string
            }[]
                           },
"correo_para_entrar":
{ Args: { "p_contrasena": string,"p_usuario": string }; Returns: string
                           },
"crear_codigo_vinculo":
{ Args: Record<PropertyKey, never>; Returns: {
              "codigo": string,"vence_en": string
            }[]
                           },
"cuentas_mcp":
{ Args: Record<PropertyKey, never>; Returns: {
              "alias": string,"propia": boolean
            }[]
                           },
"desvincular_cuenta":
{ Args: { "p_vinculo": string }; Returns: undefined
                           },
"enviar_recordatorios":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"mi_alias":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"mis_vinculos":
{ Args: Record<PropertyKey, never>; Returns: {
              "alias": string,"avatar": string,"correo": string,"creado_en": string,"cuenta_id": string,"direccion": string,"nombre": string,"usuario": string,"vinculo_id": string
            }[]
                           },
"poner_alias":
{ Args: { "p_alias": string }; Returns: undefined
                           },
"renombrar_cuenta":
{ Args: { "p_alias": string,"p_vinculo": string }; Returns: undefined
                           },
"rol_en_grupo":
{ Args: { "p_grupo": string }; Returns: string
                           },
"rol_en_tarea":
{ Args: { "p_tarea": string }; Returns: string
                           },
"siguiente_repeticion":
{ Args: { "p_cada": number,"p_fecha": string,"p_repetir": string,"p_zona": string }; Returns: string
                           },
"uid":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"usuarios_de_tarea":
{ Args: { "p_tarea": string }; Returns: string[]
                           },
"ver_codigo_vinculo":
{ Args: { "p_codigo": string }; Returns: {
              "correo": string,"nombre": string,"usuario": string
            }[]
                           }
          }
          Enums: {
            "color_app": "ninguno"|"rojo"|"naranja"|"amarillo"|"verde"|"azul"|"morado"|"rosado"|"gris","rol_compartido": "lector"|"editor","tipo_bloque": "texto"|"checkbox"|"titulo"|"separador","tipo_grupo": "espacio"|"proyecto"|"lista"|"seccion"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "prodo">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "prodo": {
          Enums: {
            "color_app": ["ninguno", "rojo", "naranja", "amarillo", "verde", "azul", "morado", "rosado", "gris"],"rol_compartido": ["lector", "editor"],"tipo_bloque": ["texto", "checkbox", "titulo", "separador"],"tipo_grupo": ["espacio", "proyecto", "lista", "seccion"]
          }
        }
} as const
