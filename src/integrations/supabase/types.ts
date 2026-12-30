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
      app_settings: {
        Row: {
          allow_custom_purity: boolean
          created_at: string
          go_live_date: string | null
          id: string
          purities: string[]
          sd_tax_rate: number
          singleton: boolean
          updated_at: string
          vat_enabled: boolean
          vat_rate: number
          weight_tolerance_grams: number
        }
        ComputedFields: never
        Insert: {
          allow_custom_purity?: boolean
          created_at?: string
          go_live_date?: string | null
          id?: string
          purities?: string[]
          sd_tax_rate?: number
          singleton?: boolean
          updated_at?: string
          vat_enabled?: boolean
          vat_rate?: number
          weight_tolerance_grams?: number
        }
        Update: {
          allow_custom_purity?: boolean
          created_at?: string
          go_live_date?: string | null
          id?: string
          purities?: string[]
          sd_tax_rate?: number
          singleton?: boolean
          updated_at?: string
          vat_enabled?: boolean
          vat_rate?: number
          weight_tolerance_grams?: number
        }
        Relationships: []
      }
      audit_logs: {
        Row: {
          action: string
          actor_email: string | null
          actor_id: string | null
          created_at: string
          details: NonNullable<Json>
          id: string
          target_email: string | null
          target_user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_email?: string | null
          actor_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          target_email?: string | null
          target_user_id?: string | null
        }
        Update: {
          action?: string
          actor_email?: string | null
          actor_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          target_email?: string | null
          target_user_id?: string | null
        }
        Relationships: []
      }
      cash_book_entries: {
        Row: {
          amount: number
          category: string
          cheque_bank: string | null
          cheque_no: string | null
          created_at: string
          created_by: string | null
          created_by_email: string | null
          direction: string
          entry_date: string
          entry_no: string
          id: string
          instrument: string
          kind: string
          notes: string | null
          party_name: string | null
          purchase_id: string | null
          reference: string | null
          supplier_id: string | null
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
          voided_by_email: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          category: string
          cheque_bank?: string | null
          cheque_no?: string | null
          created_at?: string
          created_by?: string | null
          created_by_email?: string | null
          direction: string
          entry_date: string
          entry_no: string
          id?: string
          instrument: string
          kind: string
          notes?: string | null
          party_name?: string | null
          purchase_id?: string | null
          reference?: string | null
          supplier_id?: string | null
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
          voided_by_email?: string | null
        }
        Update: {
          amount?: number
          category?: string
          cheque_bank?: string | null
          cheque_no?: string | null
          created_at?: string
          created_by?: string | null
          created_by_email?: string | null
          direction?: string
          entry_date?: string
          entry_no?: string
          id?: string
          instrument?: string
          kind?: string
          notes?: string | null
          party_name?: string | null
          purchase_id?: string | null
          reference?: string | null
          supplier_id?: string | null
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
          voided_by_email?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cash_book_entries_purchase_id_fkey"
            columns: ["purchase_id"]
            isOneToOne: false
            referencedRelation: "purchases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_book_entries_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      categories: {
        Row: {
          created_at: string
          description: string | null
          id: string
          name: string
          next_sequence: number
          sku_prefix: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          name: string
          next_sequence?: number
          sku_prefix?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          next_sequence?: number
          sku_prefix?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      company_profile: {
        Row: {
          address: string
          created_at: string
          email: string
          facebook: string
          group_name: string
          id: string
          logo_url: string | null
          name_en: string
          name_np: string
          pan_no: string
          phone1: string
          phone2: string
          phone3: string
          qr_url: string | null
          reg_no: string
          singleton: boolean
          terms_np: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string
          created_at?: string
          email?: string
          facebook?: string
          group_name?: string
          id?: string
          logo_url?: string | null
          name_en?: string
          name_np?: string
          pan_no?: string
          phone1?: string
          phone2?: string
          phone3?: string
          qr_url?: string | null
          reg_no?: string
          singleton?: boolean
          terms_np?: string
          updated_at?: string
        }
        Update: {
          address?: string
          created_at?: string
          email?: string
          facebook?: string
          group_name?: string
          id?: string
          logo_url?: string | null
          name_en?: string
          name_np?: string
          pan_no?: string
          phone1?: string
          phone2?: string
          phone3?: string
          qr_url?: string | null
          reg_no?: string
          singleton?: boolean
          terms_np?: string
          updated_at?: string
        }
        Relationships: []
      }
      customer_advance_events: {
        Row: {
          actor_email: string | null
          actor_id: string | null
          amount: number
          created_at: string
          customer_id: string
          event: string
          id: string
          invoice_id: string | null
          invoice_number: string | null
          method: string | null
          new_amount: number | null
          old_amount: number | null
          paid_at: string | null
          payment_id: string | null
          reason: string | null
        }
        ComputedFields: never
        Insert: {
          actor_email?: string | null
          actor_id?: string | null
          amount?: number
          created_at?: string
          customer_id: string
          event: string
          id?: string
          invoice_id?: string | null
          invoice_number?: string | null
          method?: string | null
          new_amount?: number | null
          old_amount?: number | null
          paid_at?: string | null
          payment_id?: string | null
          reason?: string | null
        }
        Update: {
          actor_email?: string | null
          actor_id?: string | null
          amount?: number
          created_at?: string
          customer_id?: string
          event?: string
          id?: string
          invoice_id?: string | null
          invoice_number?: string | null
          method?: string | null
          new_amount?: number | null
          old_amount?: number | null
          paid_at?: string | null
          payment_id?: string | null
          reason?: string | null
        }
        Relationships: []
      }
      customers: {
        Row: {
          address: string | null
          balance: number
          city: string | null
          created_at: string
          created_by: string | null
          credit_limit: number
          email: string | null
          full_name: string
          id: string
          id_doc_image_url: string | null
          id_doc_number: string | null
          id_doc_type: Database["public"]["Enums"]["id_doc_type"] | null
          notes: string | null
          phone: string | null
          photo_url: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          balance?: number
          city?: string | null
          created_at?: string
          created_by?: string | null
          credit_limit?: number
          email?: string | null
          full_name: string
          id?: string
          id_doc_image_url?: string | null
          id_doc_number?: string | null
          id_doc_type?: Database["public"]["Enums"]["id_doc_type"] | null
          notes?: string | null
          phone?: string | null
          photo_url?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          balance?: number
          city?: string | null
          created_at?: string
          created_by?: string | null
          credit_limit?: number
          email?: string | null
          full_name?: string
          id?: string
          id_doc_image_url?: string | null
          id_doc_number?: string | null
          id_doc_type?: Database["public"]["Enums"]["id_doc_type"] | null
          notes?: string | null
          phone?: string | null
          photo_url?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      document_sequences: {
        Row: {
          last_value: number
          prefix: string
          year: number
        }
        ComputedFields: never
        Insert: {
          last_value?: number
          prefix: string
          year: number
        }
        Update: {
          last_value?: number
          prefix?: string
          year?: number
        }
        Relationships: []
      }
      fenegosida_rates: {
        Row: {
          fetched_at: string
          gold_per_10g: number | null
          gold_per_tola: number | null
          rate_date: string
          silver_per_10g: number | null
          silver_per_tola: number | null
        }
        ComputedFields: never
        Insert: {
          fetched_at?: string
          gold_per_10g?: number | null
          gold_per_tola?: number | null
          rate_date: string
          silver_per_10g?: number | null
          silver_per_tola?: number | null
        }
        Update: {
          fetched_at?: string
          gold_per_10g?: number | null
          gold_per_tola?: number | null
          rate_date?: string
          silver_per_10g?: number | null
          silver_per_tola?: number | null
        }
        Relationships: []
      }
      fiscal_years: {
        Row: {
          activated_at: string | null
          bs_year: number
          closed_at: string | null
          closing_books: Json | null
          ends_on: string
          label: string
          opening_books: Json | null
          starts_on: string
        }
        ComputedFields: never
        Insert: {
          activated_at?: string | null
          bs_year: number
          closed_at?: string | null
          closing_books?: Json | null
          ends_on: string
          label: string
          opening_books?: Json | null
          starts_on: string
        }
        Update: {
          activated_at?: string | null
          bs_year?: number
          closed_at?: string | null
          closing_books?: Json | null
          ends_on?: string
          label?: string
          opening_books?: Json | null
          starts_on?: string
        }
        Relationships: []
      }
      inventory_items: {
        Row: {
          barcode: string | null
          category_id: string | null
          created_at: string
          created_by: string | null
          description: string | null
          fine_weight: number
          gross_weight: number
          id: string
          image_urls: string[]
          legacy_code: string | null
          location_id: string | null
          making_charge: number
          making_charge_type: string
          metal: Database["public"]["Enums"]["metal_type"]
          name: string
          net_weight: number
          purity: string
          qr_code: string | null
          received_at: string | null
          received_from: string | null
          sku: string
          status: Database["public"]["Enums"]["item_status"]
          stone_value: number
          stone_weight: number
          updated_at: string
          wastage_type: Database["public"]["Enums"]["wastage_type"]
          wastage_value: number
        }
        ComputedFields: never
        Insert: {
          barcode?: string | null
          category_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          fine_weight?: number
          gross_weight?: number
          id?: string
          image_urls?: string[]
          legacy_code?: string | null
          location_id?: string | null
          making_charge?: number
          making_charge_type?: string
          metal?: Database["public"]["Enums"]["metal_type"]
          name: string
          net_weight?: number
          purity?: string
          qr_code?: string | null
          received_at?: string | null
          received_from?: string | null
          sku: string
          status?: Database["public"]["Enums"]["item_status"]
          stone_value?: number
          stone_weight?: number
          updated_at?: string
          wastage_type?: Database["public"]["Enums"]["wastage_type"]
          wastage_value?: number
        }
        Update: {
          barcode?: string | null
          category_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          fine_weight?: number
          gross_weight?: number
          id?: string
          image_urls?: string[]
          legacy_code?: string | null
          location_id?: string | null
          making_charge?: number
          making_charge_type?: string
          metal?: Database["public"]["Enums"]["metal_type"]
          name?: string
          net_weight?: number
          purity?: string
          qr_code?: string | null
          received_at?: string | null
          received_from?: string | null
          sku?: string
          status?: Database["public"]["Enums"]["item_status"]
          stone_value?: number
          stone_weight?: number
          updated_at?: string
          wastage_type?: Database["public"]["Enums"]["wastage_type"]
          wastage_value?: number
        }
        Relationships: [
          {
            foreignKeyName: "inventory_items_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_items_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_tag_prints: {
        Row: {
          copies: number
          id: string
          item_id: string
          printed_at: string
          printed_by: string
        }
        ComputedFields: never
        Insert: {
          copies?: number
          id?: string
          item_id: string
          printed_at?: string
          printed_by?: string
        }
        Update: {
          copies?: number
          id?: string
          item_id?: string
          printed_at?: string
          printed_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_tag_prints_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_weight_adjustments: {
        Row: {
          ai_reviewed_at: string | null
          ai_risk_level: string | null
          ai_summary: Json | null
          auto_applied: boolean
          id: string
          inventory_item_id: string
          new_fine_weight: number
          new_gross_weight: number
          new_net_weight: number
          new_stone_weight: number
          old_fine_weight: number
          old_gross_weight: number
          old_net_weight: number
          old_stone_weight: number
          reason: string
          reason_type: string
          requested_at: string
          requested_by: string | null
          requested_by_email: string | null
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          reviewed_by_email: string | null
          sku: string
          status: string
          tolerance_grams: number | null
          within_tolerance: boolean
        }
        ComputedFields: never
        Insert: {
          ai_reviewed_at?: string | null
          ai_risk_level?: string | null
          ai_summary?: Json | null
          auto_applied?: boolean
          id?: string
          inventory_item_id: string
          new_fine_weight: number
          new_gross_weight: number
          new_net_weight: number
          new_stone_weight: number
          old_fine_weight: number
          old_gross_weight: number
          old_net_weight: number
          old_stone_weight: number
          reason: string
          reason_type?: string
          requested_at?: string
          requested_by?: string | null
          requested_by_email?: string | null
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          reviewed_by_email?: string | null
          sku: string
          status?: string
          tolerance_grams?: number | null
          within_tolerance?: boolean
        }
        Update: {
          ai_reviewed_at?: string | null
          ai_risk_level?: string | null
          ai_summary?: Json | null
          auto_applied?: boolean
          id?: string
          inventory_item_id?: string
          new_fine_weight?: number
          new_gross_weight?: number
          new_net_weight?: number
          new_stone_weight?: number
          old_fine_weight?: number
          old_gross_weight?: number
          old_net_weight?: number
          old_stone_weight?: number
          reason?: string
          reason_type?: string
          requested_at?: string
          requested_by?: string | null
          requested_by_email?: string | null
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          reviewed_by_email?: string | null
          sku?: string
          status?: string
          tolerance_grams?: number | null
          within_tolerance?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "inventory_weight_adjustments_inventory_item_id_fkey"
            columns: ["inventory_item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_items: {
        Row: {
          created_at: string
          description: string
          gross_weight: number | null
          id: string
          inventory_item_id: string | null
          invoice_id: string
          line_total: number
          making_charge: number
          making_input: number | null
          making_type: string | null
          metal: Database["public"]["Enums"]["metal_type"] | null
          new_inventory_item_id: string | null
          purity: string | null
          quantity: number
          rate: number | null
          refund_amount: number | null
          return_disposition: string | null
          return_reason: string | null
          returned_at: string | null
          stone_value: number
          stone_weight: number | null
          wastage_amount: number
          wastage_input: number | null
          wastage_type: string | null
          weight: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description: string
          gross_weight?: number | null
          id?: string
          inventory_item_id?: string | null
          invoice_id: string
          line_total?: number
          making_charge?: number
          making_input?: number | null
          making_type?: string | null
          metal?: Database["public"]["Enums"]["metal_type"] | null
          new_inventory_item_id?: string | null
          purity?: string | null
          quantity?: number
          rate?: number | null
          refund_amount?: number | null
          return_disposition?: string | null
          return_reason?: string | null
          returned_at?: string | null
          stone_value?: number
          stone_weight?: number | null
          wastage_amount?: number
          wastage_input?: number | null
          wastage_type?: string | null
          weight?: number | null
        }
        Update: {
          created_at?: string
          description?: string
          gross_weight?: number | null
          id?: string
          inventory_item_id?: string | null
          invoice_id?: string
          line_total?: number
          making_charge?: number
          making_input?: number | null
          making_type?: string | null
          metal?: Database["public"]["Enums"]["metal_type"] | null
          new_inventory_item_id?: string | null
          purity?: string | null
          quantity?: number
          rate?: number | null
          refund_amount?: number | null
          return_disposition?: string | null
          return_reason?: string | null
          returned_at?: string | null
          stone_value?: number
          stone_weight?: number | null
          wastage_amount?: number
          wastage_input?: number | null
          wastage_type?: string | null
          weight?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "invoice_items_inventory_item_id_fkey"
            columns: ["inventory_item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_items_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_items_new_inventory_item_id_fkey"
            columns: ["new_inventory_item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items"
            referencedColumns: ["id"]
          },
        ]
      }
      invoices: {
        Row: {
          amount_paid: number
          balance_due: number
          cancel_reason: string | null
          cancelled_at: string | null
          created_at: string
          created_by: string | null
          customer_id: string
          discount: number
          id: string
          invoice_number: string
          is_imported: boolean
          issued_at: string
          legacy_number: string | null
          luxury_tax: number
          luxury_tax_rate: number
          notes: string | null
          old_gold_credit: number
          order_date: string | null
          order_id: string | null
          quotation_id: string | null
          rate_basis: string
          restocked: boolean
          round_off: number
          sd_tax: number
          sd_tax_rate: number
          status: Database["public"]["Enums"]["invoice_status"]
          stones_total: number
          subtotal: number
          total: number
          updated_at: string
          vat_amount: number
          vat_rate: number
        }
        ComputedFields: never
        Insert: {
          amount_paid?: number
          balance_due?: number
          cancel_reason?: string | null
          cancelled_at?: string | null
          created_at?: string
          created_by?: string | null
          customer_id: string
          discount?: number
          id?: string
          invoice_number: string
          is_imported?: boolean
          issued_at?: string
          legacy_number?: string | null
          luxury_tax?: number
          luxury_tax_rate?: number
          notes?: string | null
          old_gold_credit?: number
          order_date?: string | null
          order_id?: string | null
          quotation_id?: string | null
          rate_basis?: string
          restocked?: boolean
          round_off?: number
          sd_tax?: number
          sd_tax_rate?: number
          status?: Database["public"]["Enums"]["invoice_status"]
          stones_total?: number
          subtotal?: number
          total?: number
          updated_at?: string
          vat_amount?: number
          vat_rate?: number
        }
        Update: {
          amount_paid?: number
          balance_due?: number
          cancel_reason?: string | null
          cancelled_at?: string | null
          created_at?: string
          created_by?: string | null
          customer_id?: string
          discount?: number
          id?: string
          invoice_number?: string
          is_imported?: boolean
          issued_at?: string
          legacy_number?: string | null
          luxury_tax?: number
          luxury_tax_rate?: number
          notes?: string | null
          old_gold_credit?: number
          order_date?: string | null
          order_id?: string | null
          quotation_id?: string | null
          rate_basis?: string
          restocked?: boolean
          round_off?: number
          sd_tax?: number
          sd_tax_rate?: number
          status?: Database["public"]["Enums"]["invoice_status"]
          stones_total?: number
          subtotal?: number
          total?: number
          updated_at?: string
          vat_amount?: number
          vat_rate?: number
        }
        Relationships: [
          {
            foreignKeyName: "invoices_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_quotation_id_fkey"
            columns: ["quotation_id"]
            isOneToOne: false
            referencedRelation: "quotations"
            referencedColumns: ["id"]
          },
        ]
      }
      karigar_accruals: {
        Row: {
          accrued_at: string
          amount: number
          created_by: string | null
          description: string | null
          finished_net_weight: number
          id: string
          karigar_id: string
          making_rate: number | null
          making_type: string | null
          reference_no: string | null
          source_id: string | null
          source_type: string
          wastage_grams: number
        }
        ComputedFields: never
        Insert: {
          accrued_at?: string
          amount?: number
          created_by?: string | null
          description?: string | null
          finished_net_weight?: number
          id?: string
          karigar_id: string
          making_rate?: number | null
          making_type?: string | null
          reference_no?: string | null
          source_id?: string | null
          source_type: string
          wastage_grams?: number
        }
        Update: {
          accrued_at?: string
          amount?: number
          created_by?: string | null
          description?: string | null
          finished_net_weight?: number
          id?: string
          karigar_id?: string
          making_rate?: number | null
          making_type?: string | null
          reference_no?: string | null
          source_id?: string | null
          source_type?: string
          wastage_grams?: number
        }
        Relationships: [
          {
            foreignKeyName: "karigar_accruals_karigar_id_fkey"
            columns: ["karigar_id"]
            isOneToOne: false
            referencedRelation: "karigars"
            referencedColumns: ["id"]
          },
        ]
      }
      karigar_payments: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          id: string
          karigar_id: string
          method: string | null
          notes: string | null
          payment_date: string
          reference: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          id?: string
          karigar_id: string
          method?: string | null
          notes?: string | null
          payment_date?: string
          reference?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          id?: string
          karigar_id?: string
          method?: string | null
          notes?: string | null
          payment_date?: string
          reference?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "karigar_payments_karigar_id_fkey"
            columns: ["karigar_id"]
            isOneToOne: false
            referencedRelation: "karigars"
            referencedColumns: ["id"]
          },
        ]
      }
      karigars: {
        Row: {
          created_at: string
          default_wastage_type: string
          default_wastage_value: number
          id: string
          making_rate: number
          making_rate_type: string
          name: string
          notes: string | null
          payment_terms: string | null
          phone: string | null
          specialty: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          default_wastage_type?: string
          default_wastage_value?: number
          id?: string
          making_rate?: number
          making_rate_type?: string
          name: string
          notes?: string | null
          payment_terms?: string | null
          phone?: string | null
          specialty?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          default_wastage_type?: string
          default_wastage_value?: number
          id?: string
          making_rate?: number
          making_rate_type?: string
          name?: string
          notes?: string | null
          payment_terms?: string | null
          phone?: string | null
          specialty?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      locations: {
        Row: {
          created_at: string
          id: string
          name: string
          notes: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          notes?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          notes?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      market_feed: {
        Row: {
          fetched_at: string
          kind: string
          last_error: string | null
          payload: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          fetched_at?: string
          kind: string
          last_error?: string | null
          payload?: NonNullable<Json>
        }
        Update: {
          fetched_at?: string
          kind?: string
          last_error?: string | null
          payload?: NonNullable<Json>
        }
        Relationships: []
      }
      metal_rates: {
        Row: {
          created_at: string
          created_by: string | null
          effective_date: string
          id: string
          metal: Database["public"]["Enums"]["metal_type"]
          purity: string
          rate_per_gram: number
          source: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          effective_date?: string
          id?: string
          metal: Database["public"]["Enums"]["metal_type"]
          purity: string
          rate_per_gram: number
          source?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          effective_date?: string
          id?: string
          metal?: Database["public"]["Enums"]["metal_type"]
          purity?: string
          rate_per_gram?: number
          source?: string | null
        }
        Relationships: []
      }
      old_gold_purchases: {
        Row: {
          created_at: string
          created_by: string | null
          customer_id: string
          customer_name: string
          customer_phone: string | null
          customer_photo_url: string | null
          deduction: number
          fine_weight: number
          gross_weight: number
          id: string
          id_doc_image_url: string | null
          id_doc_number: string | null
          id_doc_type: Database["public"]["Enums"]["id_doc_type"] | null
          linked_invoice_id: string | null
          metal: Database["public"]["Enums"]["metal_type"]
          net_weight: number
          notes: string | null
          payment_method: Database["public"]["Enums"]["payment_method"]
          purchased_at: string
          purity: string
          rate_per_gram: number
          receipt_number: string
          stone_weight: number
          total_amount: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          customer_id: string
          customer_name: string
          customer_phone?: string | null
          customer_photo_url?: string | null
          deduction?: number
          fine_weight: number
          gross_weight: number
          id?: string
          id_doc_image_url?: string | null
          id_doc_number?: string | null
          id_doc_type?: Database["public"]["Enums"]["id_doc_type"] | null
          linked_invoice_id?: string | null
          metal?: Database["public"]["Enums"]["metal_type"]
          net_weight: number
          notes?: string | null
          payment_method?: Database["public"]["Enums"]["payment_method"]
          purchased_at?: string
          purity: string
          rate_per_gram: number
          receipt_number: string
          stone_weight?: number
          total_amount: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          customer_id?: string
          customer_name?: string
          customer_phone?: string | null
          customer_photo_url?: string | null
          deduction?: number
          fine_weight?: number
          gross_weight?: number
          id?: string
          id_doc_image_url?: string | null
          id_doc_number?: string | null
          id_doc_type?: Database["public"]["Enums"]["id_doc_type"] | null
          linked_invoice_id?: string | null
          metal?: Database["public"]["Enums"]["metal_type"]
          net_weight?: number
          notes?: string | null
          payment_method?: Database["public"]["Enums"]["payment_method"]
          purchased_at?: string
          purity?: string
          rate_per_gram?: number
          receipt_number?: string
          stone_weight?: number
          total_amount?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "old_gold_purchases_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "old_gold_purchases_linked_invoice_id_fkey"
            columns: ["linked_invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      order_item_receipts: {
        Row: {
          batch_no: number
          created_at: string
          created_by: string | null
          id: string
          inventory_item_id: string | null
          invoice_id: string | null
          issued_gross_weight: number | null
          issued_net_weight: number | null
          karigar_id: string | null
          karigar_name: string | null
          note: string | null
          order_item_id: string
          quantity: number
          received_at: string
          received_gross_weight: number
          received_net_weight: number
          received_stone_weight: number
          status: Database["public"]["Enums"]["order_item_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          batch_no?: number
          created_at?: string
          created_by?: string | null
          id?: string
          inventory_item_id?: string | null
          invoice_id?: string | null
          issued_gross_weight?: number | null
          issued_net_weight?: number | null
          karigar_id?: string | null
          karigar_name?: string | null
          note?: string | null
          order_item_id: string
          quantity?: number
          received_at?: string
          received_gross_weight?: number
          received_net_weight?: number
          received_stone_weight?: number
          status?: Database["public"]["Enums"]["order_item_status"]
          updated_at?: string
        }
        Update: {
          batch_no?: number
          created_at?: string
          created_by?: string | null
          id?: string
          inventory_item_id?: string | null
          invoice_id?: string | null
          issued_gross_weight?: number | null
          issued_net_weight?: number | null
          karigar_id?: string | null
          karigar_name?: string | null
          note?: string | null
          order_item_id?: string
          quantity?: number
          received_at?: string
          received_gross_weight?: number
          received_net_weight?: number
          received_stone_weight?: number
          status?: Database["public"]["Enums"]["order_item_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_item_receipts_inventory_item_id_fkey"
            columns: ["inventory_item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_item_receipts_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_item_receipts_karigar_id_fkey"
            columns: ["karigar_id"]
            isOneToOne: false
            referencedRelation: "karigars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_item_receipts_order_item_id_fkey"
            columns: ["order_item_id"]
            isOneToOne: false
            referencedRelation: "order_items"
            referencedColumns: ["id"]
          },
        ]
      }
      order_item_status_log: {
        Row: {
          changed_at: string
          changed_by: string | null
          gross_weight: number | null
          id: string
          karigar_id: string | null
          karigar_name: string | null
          net_weight: number | null
          note: string | null
          order_item_id: string
          status: Database["public"]["Enums"]["order_item_status"]
          stone_weight: number | null
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          changed_by?: string | null
          gross_weight?: number | null
          id?: string
          karigar_id?: string | null
          karigar_name?: string | null
          net_weight?: number | null
          note?: string | null
          order_item_id: string
          status: Database["public"]["Enums"]["order_item_status"]
          stone_weight?: number | null
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          gross_weight?: number | null
          id?: string
          karigar_id?: string | null
          karigar_name?: string | null
          net_weight?: number | null
          note?: string | null
          order_item_id?: string
          status?: Database["public"]["Enums"]["order_item_status"]
          stone_weight?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "order_item_status_log_karigar_id_fkey"
            columns: ["karigar_id"]
            isOneToOne: false
            referencedRelation: "karigars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_item_status_log_order_item_id_fkey"
            columns: ["order_item_id"]
            isOneToOne: false
            referencedRelation: "order_items"
            referencedColumns: ["id"]
          },
        ]
      }
      order_items: {
        Row: {
          billed_qty: number
          category_id: string | null
          created_at: string
          description: string
          estimated_amount: number
          expected_gross_weight: number
          expected_net_weight: number
          expected_stone_weight: number
          id: string
          inventory_item_id: string | null
          invoice_id: string | null
          issued_at: string | null
          issued_gross_weight: number | null
          issued_metal: Database["public"]["Enums"]["metal_type"] | null
          issued_net_weight: number | null
          issued_purity: string | null
          karigar_id: string | null
          karigar_making_amount: number | null
          karigar_making_rate: number | null
          karigar_making_type: string | null
          karigar_name: string | null
          karigar_wastage_grams: number | null
          karigar_wastage_type: string | null
          karigar_wastage_value: number | null
          making_input: number
          making_type: string
          metal: Database["public"]["Enums"]["metal_type"]
          notes: string | null
          order_id: string
          photos: string[]
          purity: string
          quantity: number
          rate: number
          rate_date: string | null
          received_at: string | null
          received_gross_weight: number | null
          received_net_weight: number | null
          received_qty: number
          received_stone_weight: number | null
          status: Database["public"]["Enums"]["order_item_status"]
          stocked_qty: number
          stone_value: number
          updated_at: string
          wastage_input: number
          wastage_type: Database["public"]["Enums"]["wastage_type"]
        }
        ComputedFields: never
        Insert: {
          billed_qty?: number
          category_id?: string | null
          created_at?: string
          description: string
          estimated_amount?: number
          expected_gross_weight?: number
          expected_net_weight?: number
          expected_stone_weight?: number
          id?: string
          inventory_item_id?: string | null
          invoice_id?: string | null
          issued_at?: string | null
          issued_gross_weight?: number | null
          issued_metal?: Database["public"]["Enums"]["metal_type"] | null
          issued_net_weight?: number | null
          issued_purity?: string | null
          karigar_id?: string | null
          karigar_making_amount?: number | null
          karigar_making_rate?: number | null
          karigar_making_type?: string | null
          karigar_name?: string | null
          karigar_wastage_grams?: number | null
          karigar_wastage_type?: string | null
          karigar_wastage_value?: number | null
          making_input?: number
          making_type?: string
          metal?: Database["public"]["Enums"]["metal_type"]
          notes?: string | null
          order_id: string
          photos?: string[]
          purity?: string
          quantity?: number
          rate?: number
          rate_date?: string | null
          received_at?: string | null
          received_gross_weight?: number | null
          received_net_weight?: number | null
          received_qty?: number
          received_stone_weight?: number | null
          status?: Database["public"]["Enums"]["order_item_status"]
          stocked_qty?: number
          stone_value?: number
          updated_at?: string
          wastage_input?: number
          wastage_type?: Database["public"]["Enums"]["wastage_type"]
        }
        Update: {
          billed_qty?: number
          category_id?: string | null
          created_at?: string
          description?: string
          estimated_amount?: number
          expected_gross_weight?: number
          expected_net_weight?: number
          expected_stone_weight?: number
          id?: string
          inventory_item_id?: string | null
          invoice_id?: string | null
          issued_at?: string | null
          issued_gross_weight?: number | null
          issued_metal?: Database["public"]["Enums"]["metal_type"] | null
          issued_net_weight?: number | null
          issued_purity?: string | null
          karigar_id?: string | null
          karigar_making_amount?: number | null
          karigar_making_rate?: number | null
          karigar_making_type?: string | null
          karigar_name?: string | null
          karigar_wastage_grams?: number | null
          karigar_wastage_type?: string | null
          karigar_wastage_value?: number | null
          making_input?: number
          making_type?: string
          metal?: Database["public"]["Enums"]["metal_type"]
          notes?: string | null
          order_id?: string
          photos?: string[]
          purity?: string
          quantity?: number
          rate?: number
          rate_date?: string | null
          received_at?: string | null
          received_gross_weight?: number | null
          received_net_weight?: number | null
          received_qty?: number
          received_stone_weight?: number | null
          status?: Database["public"]["Enums"]["order_item_status"]
          stocked_qty?: number
          stone_value?: number
          updated_at?: string
          wastage_input?: number
          wastage_type?: Database["public"]["Enums"]["wastage_type"]
        }
        Relationships: [
          {
            foreignKeyName: "order_items_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_inventory_item_id_fkey"
            columns: ["inventory_item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_karigar_id_fkey"
            columns: ["karigar_id"]
            isOneToOne: false
            referencedRelation: "karigars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          advance_paid: number
          cancel_reason: string | null
          cancelled_at: string | null
          created_at: string
          created_by: string | null
          customer_id: string
          estimated_total: number
          id: string
          notes: string | null
          order_date: string
          order_no: string
          promised_date: string | null
          status: Database["public"]["Enums"]["order_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          advance_paid?: number
          cancel_reason?: string | null
          cancelled_at?: string | null
          created_at?: string
          created_by?: string | null
          customer_id: string
          estimated_total?: number
          id?: string
          notes?: string | null
          order_date?: string
          order_no: string
          promised_date?: string | null
          status?: Database["public"]["Enums"]["order_status"]
          updated_at?: string
        }
        Update: {
          advance_paid?: number
          cancel_reason?: string | null
          cancelled_at?: string | null
          created_at?: string
          created_by?: string | null
          customer_id?: string
          estimated_total?: number
          id?: string
          notes?: string | null
          order_date?: string
          order_no?: string
          promised_date?: string | null
          status?: Database["public"]["Enums"]["order_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "orders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          customer_id: string | null
          id: string
          invoice_id: string | null
          method: Database["public"]["Enums"]["payment_method"]
          notes: string | null
          order_id: string | null
          paid_at: string
          reference: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          id?: string
          invoice_id?: string | null
          method?: Database["public"]["Enums"]["payment_method"]
          notes?: string | null
          order_id?: string | null
          paid_at?: string
          reference?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          id?: string
          invoice_id?: string | null
          method?: Database["public"]["Enums"]["payment_method"]
          notes?: string | null
          order_id?: string | null
          paid_at?: string
          reference?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payments_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      pos_held_bills: {
        Row: {
          created_at: string
          customer_name: string | null
          id: string
          item_count: number
          label: string
          owner_id: string
          owner_name: string
          source_id: string | null
          source_kind: string
          state: NonNullable<Json>
          total: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          customer_name?: string | null
          id?: string
          item_count?: number
          label?: string
          owner_id: string
          owner_name?: string
          source_id?: string | null
          source_kind?: string
          state?: NonNullable<Json>
          total?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          customer_name?: string | null
          id?: string
          item_count?: number
          label?: string
          owner_id?: string
          owner_name?: string
          source_id?: string | null
          source_kind?: string
          state?: NonNullable<Json>
          total?: number
          updated_at?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          full_name: string | null
          id: string
          phone: string | null
          updated_at: string
          username: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          full_name?: string | null
          id: string
          phone?: string | null
          updated_at?: string
          username?: string | null
        }
        Update: {
          created_at?: string
          full_name?: string | null
          id?: string
          phone?: string | null
          updated_at?: string
          username?: string | null
        }
        Relationships: []
      }
      purchase_items: {
        Row: {
          created_at: string
          gross_weight: number
          id: string
          item_name: string
          making_charge: number
          metal: Database["public"]["Enums"]["metal_type"]
          net_weight: number
          purchase_id: string
          purity: string | null
          quantity: number
          rate_per_gram: number
          stone_weight: number
          total_cost: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          gross_weight?: number
          id?: string
          item_name: string
          making_charge?: number
          metal?: Database["public"]["Enums"]["metal_type"]
          net_weight?: number
          purchase_id: string
          purity?: string | null
          quantity?: number
          rate_per_gram?: number
          stone_weight?: number
          total_cost?: number
        }
        Update: {
          created_at?: string
          gross_weight?: number
          id?: string
          item_name?: string
          making_charge?: number
          metal?: Database["public"]["Enums"]["metal_type"]
          net_weight?: number
          purchase_id?: string
          purity?: string | null
          quantity?: number
          rate_per_gram?: number
          stone_weight?: number
          total_cost?: number
        }
        Relationships: [
          {
            foreignKeyName: "purchase_items_purchase_id_fkey"
            columns: ["purchase_id"]
            isOneToOne: false
            referencedRelation: "purchases"
            referencedColumns: ["id"]
          },
        ]
      }
      purchases: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          invoice_no: string | null
          notes: string | null
          payment_status: string
          purchase_date: string
          purchase_no: string
          supplier_id: string | null
          total_amount: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          invoice_no?: string | null
          notes?: string | null
          payment_status?: string
          purchase_date?: string
          purchase_no: string
          supplier_id?: string | null
          total_amount?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          invoice_no?: string | null
          notes?: string | null
          payment_status?: string
          purchase_date?: string
          purchase_no?: string
          supplier_id?: string | null
          total_amount?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchases_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      quotation_items: {
        Row: {
          created_at: string
          description: string
          gross_weight: number | null
          id: string
          inventory_item_id: string | null
          line_total: number
          making_charge: number
          making_input: number | null
          making_type: string | null
          metal: Database["public"]["Enums"]["metal_type"] | null
          purity: string | null
          quantity: number
          quotation_id: string
          rate: number | null
          stone_value: number
          stone_weight: number | null
          wastage_amount: number
          wastage_input: number | null
          wastage_type: string | null
          weight: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description: string
          gross_weight?: number | null
          id?: string
          inventory_item_id?: string | null
          line_total?: number
          making_charge?: number
          making_input?: number | null
          making_type?: string | null
          metal?: Database["public"]["Enums"]["metal_type"] | null
          purity?: string | null
          quantity?: number
          quotation_id: string
          rate?: number | null
          stone_value?: number
          stone_weight?: number | null
          wastage_amount?: number
          wastage_input?: number | null
          wastage_type?: string | null
          weight?: number | null
        }
        Update: {
          created_at?: string
          description?: string
          gross_weight?: number | null
          id?: string
          inventory_item_id?: string | null
          line_total?: number
          making_charge?: number
          making_input?: number | null
          making_type?: string | null
          metal?: Database["public"]["Enums"]["metal_type"] | null
          purity?: string | null
          quantity?: number
          quotation_id?: string
          rate?: number | null
          stone_value?: number
          stone_weight?: number | null
          wastage_amount?: number
          wastage_input?: number | null
          wastage_type?: string | null
          weight?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "quotation_items_inventory_item_id_fkey"
            columns: ["inventory_item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotation_items_quotation_id_fkey"
            columns: ["quotation_id"]
            isOneToOne: false
            referencedRelation: "quotations"
            referencedColumns: ["id"]
          },
        ]
      }
      quotations: {
        Row: {
          created_at: string
          created_by: string | null
          customer_id: string
          discount: number
          id: string
          issued_at: string
          luxury_tax: number
          luxury_tax_rate: number
          notes: string | null
          old_gold_credit: number
          order_date: string | null
          quote_number: string
          sd_tax: number
          sd_tax_rate: number
          status: Database["public"]["Enums"]["quotation_status"]
          stones_total: number
          subtotal: number
          total: number
          updated_at: string
          valid_until: string | null
          vat_amount: number
          vat_rate: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          customer_id: string
          discount?: number
          id?: string
          issued_at?: string
          luxury_tax?: number
          luxury_tax_rate?: number
          notes?: string | null
          old_gold_credit?: number
          order_date?: string | null
          quote_number: string
          sd_tax?: number
          sd_tax_rate?: number
          status?: Database["public"]["Enums"]["quotation_status"]
          stones_total?: number
          subtotal?: number
          total?: number
          updated_at?: string
          valid_until?: string | null
          vat_amount?: number
          vat_rate?: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          customer_id?: string
          discount?: number
          id?: string
          issued_at?: string
          luxury_tax?: number
          luxury_tax_rate?: number
          notes?: string | null
          old_gold_credit?: number
          order_date?: string | null
          quote_number?: string
          sd_tax?: number
          sd_tax_rate?: number
          status?: Database["public"]["Enums"]["quotation_status"]
          stones_total?: number
          subtotal?: number
          total?: number
          updated_at?: string
          valid_until?: string | null
          vat_amount?: number
          vat_rate?: number
        }
        Relationships: [
          {
            foreignKeyName: "quotations_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      repair_item_status_log: {
        Row: {
          changed_at: string
          changed_by: string | null
          gross_weight_out: number | null
          id: string
          karigar_id: string | null
          karigar_name: string | null
          net_weight_out: number | null
          note: string | null
          repair_item_id: string
          status: Database["public"]["Enums"]["repair_status"]
          stone_weight_out: number | null
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          changed_by?: string | null
          gross_weight_out?: number | null
          id?: string
          karigar_id?: string | null
          karigar_name?: string | null
          net_weight_out?: number | null
          note?: string | null
          repair_item_id: string
          status: Database["public"]["Enums"]["repair_status"]
          stone_weight_out?: number | null
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          gross_weight_out?: number | null
          id?: string
          karigar_id?: string | null
          karigar_name?: string | null
          net_weight_out?: number | null
          note?: string | null
          repair_item_id?: string
          status?: Database["public"]["Enums"]["repair_status"]
          stone_weight_out?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "repair_item_status_log_karigar_id_fkey"
            columns: ["karigar_id"]
            isOneToOne: false
            referencedRelation: "karigars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "repair_item_status_log_repair_item_id_fkey"
            columns: ["repair_item_id"]
            isOneToOne: false
            referencedRelation: "repair_items"
            referencedColumns: ["id"]
          },
        ]
      }
      repair_items: {
        Row: {
          created_at: string
          estimated_cost: number
          final_cost: number | null
          gross_weight_in: number
          gross_weight_out: number | null
          id: string
          issue_description: string
          item_description: string
          karigar_id: string | null
          karigar_name: string | null
          metal: Database["public"]["Enums"]["metal_type"]
          net_weight_in: number
          net_weight_out: number | null
          photos: string[]
          purity: string | null
          repair_id: string
          status: Database["public"]["Enums"]["repair_status"]
          stone_weight_in: number
          stone_weight_out: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          estimated_cost?: number
          final_cost?: number | null
          gross_weight_in?: number
          gross_weight_out?: number | null
          id?: string
          issue_description: string
          item_description: string
          karigar_id?: string | null
          karigar_name?: string | null
          metal?: Database["public"]["Enums"]["metal_type"]
          net_weight_in?: number
          net_weight_out?: number | null
          photos?: string[]
          purity?: string | null
          repair_id: string
          status?: Database["public"]["Enums"]["repair_status"]
          stone_weight_in?: number
          stone_weight_out?: number | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          estimated_cost?: number
          final_cost?: number | null
          gross_weight_in?: number
          gross_weight_out?: number | null
          id?: string
          issue_description?: string
          item_description?: string
          karigar_id?: string | null
          karigar_name?: string | null
          metal?: Database["public"]["Enums"]["metal_type"]
          net_weight_in?: number
          net_weight_out?: number | null
          photos?: string[]
          purity?: string | null
          repair_id?: string
          status?: Database["public"]["Enums"]["repair_status"]
          stone_weight_in?: number
          stone_weight_out?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "repair_items_karigar_id_fkey"
            columns: ["karigar_id"]
            isOneToOne: false
            referencedRelation: "karigars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "repair_items_repair_id_fkey"
            columns: ["repair_id"]
            isOneToOne: false
            referencedRelation: "repairs"
            referencedColumns: ["id"]
          },
        ]
      }
      repairs: {
        Row: {
          created_at: string
          created_by: string | null
          customer_id: string
          delivered_at: string | null
          expected_delivery: string | null
          id: string
          received_at: string
          repair_no: string
          special_notes: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          customer_id: string
          delivered_at?: string | null
          expected_delivery?: string | null
          id?: string
          received_at?: string
          repair_no: string
          special_notes?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          customer_id?: string
          delivered_at?: string | null
          expected_delivery?: string | null
          id?: string
          received_at?: string
          repair_no?: string
          special_notes?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "repairs_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      role_permissions: {
        Row: {
          allowed: boolean
          created_at: string
          id: string
          permission: string
          role: Database["public"]["Enums"]["app_role"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allowed?: boolean
          created_at?: string
          id?: string
          permission: string
          role: Database["public"]["Enums"]["app_role"]
          updated_at?: string
        }
        Update: {
          allowed?: boolean
          created_at?: string
          id?: string
          permission?: string
          role?: Database["public"]["Enums"]["app_role"]
          updated_at?: string
        }
        Relationships: []
      }
      sales_return_items: {
        Row: {
          created_at: string
          description: string
          discount: number
          disposition: string
          id: string
          inventory_item_id: string | null
          invoice_item_id: string | null
          net: number
          new_inventory_item_id: string | null
          original: number
          purity: string | null
          qty: number
          return_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string
          discount?: number
          disposition?: string
          id?: string
          inventory_item_id?: string | null
          invoice_item_id?: string | null
          net?: number
          new_inventory_item_id?: string | null
          original?: number
          purity?: string | null
          qty?: number
          return_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string
          discount?: number
          disposition?: string
          id?: string
          inventory_item_id?: string | null
          invoice_item_id?: string | null
          net?: number
          new_inventory_item_id?: string | null
          original?: number
          purity?: string | null
          qty?: number
          return_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sales_return_items_inventory_item_id_fkey"
            columns: ["inventory_item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_return_items_invoice_item_id_fkey"
            columns: ["invoice_item_id"]
            isOneToOne: false
            referencedRelation: "invoice_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_return_items_new_inventory_item_id_fkey"
            columns: ["new_inventory_item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_return_items_return_id_fkey"
            columns: ["return_id"]
            isOneToOne: false
            referencedRelation: "sales_returns"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_returns: {
        Row: {
          created_at: string
          created_by: string | null
          credit_note_number: string | null
          customer_id: string | null
          discount: number
          gross: number
          id: string
          invoice_id: string
          method: string
          processed_at: string | null
          processed_by: string | null
          reason: string | null
          refund_paid: number
          status: Database["public"]["Enums"]["return_status"]
          tax_retained: number
          total: number
          updated_at: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          credit_note_number?: string | null
          customer_id?: string | null
          discount?: number
          gross?: number
          id?: string
          invoice_id: string
          method?: string
          processed_at?: string | null
          processed_by?: string | null
          reason?: string | null
          refund_paid?: number
          status?: Database["public"]["Enums"]["return_status"]
          tax_retained?: number
          total?: number
          updated_at?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          credit_note_number?: string | null
          customer_id?: string | null
          discount?: number
          gross?: number
          id?: string
          invoice_id?: string
          method?: string
          processed_at?: string | null
          processed_by?: string | null
          reason?: string | null
          refund_paid?: number
          status?: Database["public"]["Enums"]["return_status"]
          tax_retained?: number
          total?: number
          updated_at?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sales_returns_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_returns_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      suppliers: {
        Row: {
          address: string | null
          city: string | null
          contact_person: string | null
          created_at: string
          id: string
          name: string
          notes: string | null
          pan_vat_number: string | null
          phone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          city?: string | null
          contact_person?: string | null
          created_at?: string
          id?: string
          name: string
          notes?: string | null
          pan_vat_number?: string | null
          phone?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          city?: string | null
          contact_person?: string | null
          created_at?: string
          id?: string
          name?: string
          notes?: string | null
          pan_vat_number?: string | null
          phone?: string | null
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
        ComputedFields: never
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
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      adjust_customer_advance: {
        Args: { _new_amount: number; _payment_id: string; _reason: string }
        Returns: undefined
      }
      apply_advances_to_invoice: {
        Args: {
          _amount: number
          _invoice_id: string
          _old_metal?: boolean
          _order_id?: string
        }
        Returns: number
      }
      capture_fiscal_books: {
        Args: { _end: string; _start: string }
        Returns: Json
      }
      capture_fiscal_books_core: {
        Args: { _end: string; _start: string }
        Returns: Json
      }
      correct_invoice_order_date: {
        Args: { _invoice_id: string; _new_date: string; _reason: string }
        Returns: undefined
      }
      delete_order_record: {
        Args: { _order_id: string; _reason: string }
        Returns: Json
      }
      edit_order_payment: {
        Args: {
          _amount: number
          _method: string
          _paid_on: string
          _payment_id: string
          _reason: string
          _reference: string
        }
        Returns: undefined
      }
      import_past_invoice: { Args: { _bill: Json }; Returns: string }
      log_audit_event: {
        Args: {
          _action: string
          _details?: Json
          _target_email?: string
          _target_user_id?: string
        }
        Returns: string
      }
      log_order_change: {
        Args: {
          _changes: Json
          _order_id: string
          _order_item_id: string
          _reason: string
        }
        Returns: undefined
      }
      next_category_sku: { Args: { _category_id: string }; Returns: string }
      next_document_number: {
        Args: { p_pad?: number; p_prefix: string }
        Returns: string
      }
      next_fiscal_sale_number: {
        Args: { _pad?: number; _sale_date: string }
        Returns: string
      }
      order_change_log: {
        Args: { _order_id: string }
        Returns: {
          action: string
          actor_email: string
          created_at: string
          details: Json
          id: string
        }[]
      }
      read_fiscal_books: { Args: { _year: number }; Returns: Json }
      record_cash_book_entry: { Args: { _entry: Json }; Returns: string }
      record_customer_advance: {
        Args: {
          _amount: number
          _customer_id: string
          _method: Database["public"]["Enums"]["payment_method"]
          _paid_on: string
          _reference?: string
        }
        Returns: string
      }
      remove_order_payment: {
        Args: { _payment_id: string; _reason: string }
        Returns: undefined
      }
      request_inventory_weight_adjustment: {
        Args: {
          _fine: number
          _gross: number
          _item_id: string
          _reason: string
          _reason_type: string
          _stone: number
        }
        Returns: string
      }
      reset_shop_data: {
        Args: { _actor: string; _actor_email: string }
        Returns: Json
      }
      reverse_customer_advance: {
        Args: { _payment_id: string; _reason: string }
        Returns: undefined
      }
      review_inventory_weight_adjustment: {
        Args: { _approve: boolean; _id: string; _note: string }
        Returns: undefined
      }
      rollover_fiscal_books: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      set_weight_tolerance: { Args: { _grams: number }; Returns: undefined }
      user_has_permission: {
        Args: { _perm: string; _uid: string }
        Returns: boolean
      }
      verify_cron_token: {
        Args: { _name: string; _token: string }
        Returns: boolean
      }
      void_cash_book_entry: {
        Args: { _id: string; _reason: string }
        Returns: undefined
      }
    }
    Enums: {
      app_role:
        | "admin"
        | "manager"
        | "sales"
        | "karigar"
        | "accountant"
        | "viewer"
      id_doc_type:
        | "citizenship"
        | "passport"
        | "license"
        | "national_id"
        | "other"
      invoice_status:
        | "draft"
        | "issued"
        | "partial"
        | "paid"
        | "cancelled"
        | "refunded"
      item_status:
        | "in_stock"
        | "reserved"
        | "sold"
        | "returned"
        | "melted"
        | "transferred"
      metal_type: "gold" | "silver" | "platinum" | "diamond" | "other"
      order_item_status:
        | "pending"
        | "assigned"
        | "in_progress"
        | "received"
        | "in_stock"
        | "billed"
        | "cancelled"
      order_status:
        | "draft"
        | "open"
        | "in_production"
        | "ready"
        | "completed"
        | "cancelled"
      payment_method:
        | "cash"
        | "card"
        | "bank_transfer"
        | "esewa"
        | "khalti"
        | "fonepay"
        | "credit"
        | "old_gold"
        | "other"
        | "cheque"
      quotation_status:
        | "draft"
        | "sent"
        | "accepted"
        | "rejected"
        | "expired"
        | "converted"
      repair_status:
        | "received"
        | "in_progress"
        | "quality_check"
        | "ready"
        | "delivered"
      return_status: "draft" | "processed" | "voided"
      wastage_type: "percentage" | "weight" | "fixed"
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
      app_role: [
        "admin",
        "manager",
        "sales",
        "karigar",
        "accountant",
        "viewer",
      ],
      id_doc_type: [
        "citizenship",
        "passport",
        "license",
        "national_id",
        "other",
      ],
      invoice_status: [
        "draft",
        "issued",
        "partial",
        "paid",
        "cancelled",
        "refunded",
      ],
      item_status: [
        "in_stock",
        "reserved",
        "sold",
        "returned",
        "melted",
        "transferred",
      ],
      metal_type: ["gold", "silver", "platinum", "diamond", "other"],
      order_item_status: [
        "pending",
        "assigned",
        "in_progress",
        "received",
        "in_stock",
        "billed",
        "cancelled",
      ],
      order_status: [
        "draft",
        "open",
        "in_production",
        "ready",
        "completed",
        "cancelled",
      ],
      payment_method: [
        "cash",
        "card",
        "bank_transfer",
        "esewa",
        "khalti",
        "fonepay",
        "credit",
        "old_gold",
        "other",
        "cheque",
      ],
      quotation_status: [
        "draft",
        "sent",
        "accepted",
        "rejected",
        "expired",
        "converted",
      ],
      repair_status: [
        "received",
        "in_progress",
        "quality_check",
        "ready",
        "delivered",
      ],
      return_status: ["draft", "processed", "voided"],
      wastage_type: ["percentage", "weight", "fixed"],
    },
  },
} as const
