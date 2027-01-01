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
    PostgrestVersion: "14.4"
  }
  public: {
    Tables: {
      account_feedback_guidelines: {
        Row: {
          guidelines: NonNullable<Json>
          social_account_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          guidelines?: NonNullable<Json>
          social_account_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          guidelines?: NonNullable<Json>
          social_account_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "account_feedback_guidelines_social_account_id_fkey"
            columns: ["social_account_id"]
            isOneToOne: true
            referencedRelation: "social_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "account_feedback_guidelines_social_account_id_fkey"
            columns: ["social_account_id"]
            isOneToOne: true
            referencedRelation: "v_campaign_matrix"
            referencedColumns: ["account_id"]
          },
        ]
      }
      advisor_partner_contacts: {
        Row: {
          advisor_partner_id: string
          contact_id: string
          created_at: string
          id: string
          role: string | null
        }
        ComputedFields: never
        Insert: {
          advisor_partner_id: string
          contact_id: string
          created_at?: string
          id?: string
          role?: string | null
        }
        Update: {
          advisor_partner_id?: string
          contact_id?: string
          created_at?: string
          id?: string
          role?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "advisor_partner_contacts_advisor_partner_id_fkey"
            columns: ["advisor_partner_id"]
            isOneToOne: false
            referencedRelation: "advisors_partners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "advisor_partner_contacts_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "advisor_partner_contacts_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "v_contacts_overview"
            referencedColumns: ["id"]
          },
        ]
      }
      advisors_partners: {
        Row: {
          active: boolean
          bio: string | null
          company_id: string | null
          created_at: string
          created_by: string | null
          engagement_model: string | null
          id: string
          key_relationship_id: string | null
          linkedin_url: string | null
          logo_url: string | null
          name: string
          rate_notes: string | null
          slug: string
          specialization: string | null
          type: string
          updated_at: string
          website: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          bio?: string | null
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          engagement_model?: string | null
          id?: string
          key_relationship_id?: string | null
          linkedin_url?: string | null
          logo_url?: string | null
          name: string
          rate_notes?: string | null
          slug?: string
          specialization?: string | null
          type: string
          updated_at?: string
          website?: string | null
        }
        Update: {
          active?: boolean
          bio?: string | null
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          engagement_model?: string | null
          id?: string
          key_relationship_id?: string | null
          linkedin_url?: string | null
          logo_url?: string | null
          name?: string
          rate_notes?: string | null
          slug?: string
          specialization?: string | null
          type?: string
          updated_at?: string
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "advisors_partners_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "advisors_partners_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "advisors_partners_key_relationship_id_fkey"
            columns: ["key_relationship_id"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_activity: {
        Row: {
          action: string
          agent_name: string
          approved_actions: Json | null
          approved_at: string | null
          approved_by: string | null
          clarifications: Json | null
          created_at: string
          entity_id: string | null
          entity_type: string | null
          id: string
          notes: string | null
          parent_activity_id: string | null
          proposed_actions: Json | null
          status: string
          trigger_ref: string | null
          trigger_type: string | null
          updated_at: string
          workflow_run_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          agent_name: string
          approved_actions?: Json | null
          approved_at?: string | null
          approved_by?: string | null
          clarifications?: Json | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          notes?: string | null
          parent_activity_id?: string | null
          proposed_actions?: Json | null
          status?: string
          trigger_ref?: string | null
          trigger_type?: string | null
          updated_at?: string
          workflow_run_id?: string | null
        }
        Update: {
          action?: string
          agent_name?: string
          approved_actions?: Json | null
          approved_at?: string | null
          approved_by?: string | null
          clarifications?: Json | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          notes?: string | null
          parent_activity_id?: string | null
          proposed_actions?: Json | null
          status?: string
          trigger_ref?: string | null
          trigger_type?: string | null
          updated_at?: string
          workflow_run_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "agent_activity_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_activity_parent_activity_id_fkey"
            columns: ["parent_activity_id"]
            isOneToOne: false
            referencedRelation: "agent_activity"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_conversations: {
        Row: {
          created_at: string
          id: string
          is_processing: boolean
          last_message_at: string | null
          messages: Json | null
          participant_ids: string[] | null
          signal_chat_id: string
          thread_type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_processing?: boolean
          last_message_at?: string | null
          messages?: Json | null
          participant_ids?: string[] | null
          signal_chat_id: string
          thread_type: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_processing?: boolean
          last_message_at?: string | null
          messages?: Json | null
          participant_ids?: string[] | null
          signal_chat_id?: string
          thread_type?: string
          updated_at?: string
        }
        Relationships: []
      }
      assets: {
        Row: {
          alt_text: string | null
          bucket: string
          byte_size: number | null
          created_at: string
          filename: string
          height: number | null
          id: string
          mime_type: string
          org_id: string
          path: string
          uploaded_by: string | null
          width: number | null
        }
        ComputedFields: never
        Insert: {
          alt_text?: string | null
          bucket: string
          byte_size?: number | null
          created_at?: string
          filename: string
          height?: number | null
          id?: string
          mime_type: string
          org_id: string
          path: string
          uploaded_by?: string | null
          width?: number | null
        }
        Update: {
          alt_text?: string | null
          bucket?: string
          byte_size?: number | null
          created_at?: string
          filename?: string
          height?: number | null
          id?: string
          mime_type?: string
          org_id?: string
          path?: string
          uploaded_by?: string | null
          width?: number | null
        }
        Relationships: []
      }
      brand_assets: {
        Row: {
          content: string | null
          created_at: string
          created_by: string | null
          description: string | null
          file_url: string | null
          id: string
          is_active: boolean | null
          name: string
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          content?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          file_url?: string | null
          id?: string
          is_active?: boolean | null
          name: string
          type: string
          updated_at?: string
        }
        Update: {
          content?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          file_url?: string | null
          id?: string
          is_active?: boolean | null
          name?: string
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "brand_assets_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      brand_visual: {
        Row: {
          brand_mark: NonNullable<Json>
          card: NonNullable<Json>
          composition_block: string
          created_at: string
          default_aspect_ratio: string
          headline_composition_block: string
          id: string
          is_active: boolean
          layouts: NonNullable<Json>
          motifs: NonNullable<Json>
          notes: string | null
          palette: NonNullable<Json>
          prohibited_block: string
          prohibited_terms: string[]
          style_anchor_paths: string[]
          style_block: string
          updated_at: string
          updated_by: string | null
          version: string
        }
        ComputedFields: never
        Insert: {
          brand_mark?: NonNullable<Json>
          card?: NonNullable<Json>
          composition_block: string
          created_at?: string
          default_aspect_ratio?: string
          headline_composition_block?: string
          id?: string
          is_active?: boolean
          layouts?: NonNullable<Json>
          motifs?: NonNullable<Json>
          notes?: string | null
          palette?: NonNullable<Json>
          prohibited_block: string
          prohibited_terms?: string[]
          style_anchor_paths?: string[]
          style_block: string
          updated_at?: string
          updated_by?: string | null
          version?: string
        }
        Update: {
          brand_mark?: NonNullable<Json>
          card?: NonNullable<Json>
          composition_block?: string
          created_at?: string
          default_aspect_ratio?: string
          headline_composition_block?: string
          id?: string
          is_active?: boolean
          layouts?: NonNullable<Json>
          motifs?: NonNullable<Json>
          notes?: string | null
          palette?: NonNullable<Json>
          prohibited_block?: string
          prohibited_terms?: string[]
          style_anchor_paths?: string[]
          style_block?: string
          updated_at?: string
          updated_by?: string | null
          version?: string
        }
        Relationships: [
          {
            foreignKeyName: "brand_visual_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      brand_voice: {
        Row: {
          bitcoin_capitalisation_rule: string | null
          content_policy: NonNullable<Json>
          created_at: string
          id: string
          is_active: boolean
          mission_summary: string | null
          profile: NonNullable<Json>
          updated_at: string
          updated_by: string | null
          version: string
        }
        ComputedFields: never
        Insert: {
          bitcoin_capitalisation_rule?: string | null
          content_policy?: NonNullable<Json>
          created_at?: string
          id?: string
          is_active?: boolean
          mission_summary?: string | null
          profile?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
          version?: string
        }
        Update: {
          bitcoin_capitalisation_rule?: string | null
          content_policy?: NonNullable<Json>
          created_at?: string
          id?: string
          is_active?: boolean
          mission_summary?: string | null
          profile?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
          version?: string
        }
        Relationships: [
          {
            foreignKeyName: "brand_voice_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      brief_headline_editions: {
        Row: {
          created_at: string
          edition_date: string
          id: string
          published_at: string | null
          status: string
          updated_at: string
          window_end: string
          window_start: string
          workflow_run_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          edition_date: string
          id?: string
          published_at?: string | null
          status?: string
          updated_at?: string
          window_end: string
          window_start: string
          workflow_run_id?: string | null
        }
        Update: {
          created_at?: string
          edition_date?: string
          id?: string
          published_at?: string | null
          status?: string
          updated_at?: string
          window_end?: string
          window_start?: string
          workflow_run_id?: string | null
        }
        Relationships: []
      }
      brief_headline_rerun_requests: {
        Row: {
          completed_at: string | null
          created_at: string
          edition_id: string
          error: string | null
          id: string
          requested_by: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          edition_id: string
          error?: string | null
          id?: string
          requested_by?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          edition_id?: string
          error?: string | null
          id?: string
          requested_by?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "brief_headline_rerun_requests_edition_id_fkey"
            columns: ["edition_id"]
            isOneToOne: false
            referencedRelation: "brief_headline_editions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "brief_headline_rerun_requests_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      brief_headline_reviews: {
        Row: {
          compliance_class: string | null
          compliance_notes: string | null
          created_at: string
          decided_at: string | null
          decided_by: string | null
          edition_id: string
          editor_position: number | null
          eligibility: string
          episode_id: string | null
          id: string
          news_item_id: string | null
          origin: string
          site_host: string | null
          site_name: string | null
          site_reason: string | null
          site_suggestion: string | null
          story_vetted_at: string | null
          story_vetted_by: string | null
          title: string | null
          verdict: string
        }
        ComputedFields: never
        Insert: {
          compliance_class?: string | null
          compliance_notes?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          edition_id: string
          editor_position?: number | null
          eligibility: string
          episode_id?: string | null
          id?: string
          news_item_id?: string | null
          origin: string
          site_host?: string | null
          site_name?: string | null
          site_reason?: string | null
          site_suggestion?: string | null
          story_vetted_at?: string | null
          story_vetted_by?: string | null
          title?: string | null
          verdict?: string
        }
        Update: {
          compliance_class?: string | null
          compliance_notes?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          edition_id?: string
          editor_position?: number | null
          eligibility?: string
          episode_id?: string | null
          id?: string
          news_item_id?: string | null
          origin?: string
          site_host?: string | null
          site_name?: string | null
          site_reason?: string | null
          site_suggestion?: string | null
          story_vetted_at?: string | null
          story_vetted_by?: string | null
          title?: string | null
          verdict?: string
        }
        Relationships: [
          {
            foreignKeyName: "brief_headline_reviews_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "brief_headline_reviews_edition_id_fkey"
            columns: ["edition_id"]
            isOneToOne: false
            referencedRelation: "brief_headline_editions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "brief_headline_reviews_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "podcast_episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "brief_headline_reviews_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "v_episode_library"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "brief_headline_reviews_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "v_episodes_awaiting_action"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "brief_headline_reviews_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "v_podcast_ingestion_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "brief_headline_reviews_news_item_id_fkey"
            columns: ["news_item_id"]
            isOneToOne: false
            referencedRelation: "news_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "brief_headline_reviews_story_vetted_by_fkey"
            columns: ["story_vetted_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      brief_headlines: {
        Row: {
          category: string
          created_at: string
          edition_id: string
          id: string
          news_item_id: string | null
          paywalled: boolean
          published_at: string | null
          source_name: string
          source_url: string
          title: string
          withdrawn_at: string | null
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string
          edition_id: string
          id?: string
          news_item_id?: string | null
          paywalled?: boolean
          published_at?: string | null
          source_name: string
          source_url: string
          title: string
          withdrawn_at?: string | null
        }
        Update: {
          category?: string
          created_at?: string
          edition_id?: string
          id?: string
          news_item_id?: string | null
          paywalled?: boolean
          published_at?: string | null
          source_name?: string
          source_url?: string
          title?: string
          withdrawn_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "brief_headlines_edition_id_fkey"
            columns: ["edition_id"]
            isOneToOne: false
            referencedRelation: "brief_headline_editions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "brief_headlines_news_item_id_fkey"
            columns: ["news_item_id"]
            isOneToOne: false
            referencedRelation: "news_items"
            referencedColumns: ["id"]
          },
        ]
      }
      brief_quote_candidates: {
        Row: {
          compliance_class: string | null
          created_at: string
          decided_at: string | null
          decided_by: string | null
          edition_id: string
          id: string
          news_item_id: string | null
          notes: string | null
          quote_text: string
          speaker_name: string | null
          speaker_role: string | null
          verdict: string
        }
        ComputedFields: never
        Insert: {
          compliance_class?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          edition_id: string
          id?: string
          news_item_id?: string | null
          notes?: string | null
          quote_text: string
          speaker_name?: string | null
          speaker_role?: string | null
          verdict: string
        }
        Update: {
          compliance_class?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          edition_id?: string
          id?: string
          news_item_id?: string | null
          notes?: string | null
          quote_text?: string
          speaker_name?: string | null
          speaker_role?: string | null
          verdict?: string
        }
        Relationships: [
          {
            foreignKeyName: "brief_quote_candidates_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "brief_quote_candidates_edition_id_fkey"
            columns: ["edition_id"]
            isOneToOne: false
            referencedRelation: "brief_headline_editions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "brief_quote_candidates_news_item_id_fkey"
            columns: ["news_item_id"]
            isOneToOne: false
            referencedRelation: "news_items"
            referencedColumns: ["id"]
          },
        ]
      }
      brief_quotes: {
        Row: {
          candidate_id: string | null
          created_at: string
          edition_id: string
          headline_id: string
          id: string
          quote_text: string
          speaker_name: string
          speaker_role: string | null
          withdrawn_at: string | null
        }
        ComputedFields: never
        Insert: {
          candidate_id?: string | null
          created_at?: string
          edition_id: string
          headline_id: string
          id?: string
          quote_text: string
          speaker_name: string
          speaker_role?: string | null
          withdrawn_at?: string | null
        }
        Update: {
          candidate_id?: string | null
          created_at?: string
          edition_id?: string
          headline_id?: string
          id?: string
          quote_text?: string
          speaker_name?: string
          speaker_role?: string | null
          withdrawn_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "brief_quotes_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: false
            referencedRelation: "brief_quote_candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "brief_quotes_edition_id_fkey"
            columns: ["edition_id"]
            isOneToOne: true
            referencedRelation: "brief_headline_editions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "brief_quotes_headline_id_fkey"
            columns: ["headline_id"]
            isOneToOne: false
            referencedRelation: "brief_headlines"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_accounts: {
        Row: {
          campaign_id: string
          social_account_id: string
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          social_account_id: string
        }
        Update: {
          campaign_id?: string
          social_account_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_accounts_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_accounts_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "v_campaign_overview"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_accounts_social_account_id_fkey"
            columns: ["social_account_id"]
            isOneToOne: false
            referencedRelation: "social_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_accounts_social_account_id_fkey"
            columns: ["social_account_id"]
            isOneToOne: false
            referencedRelation: "v_campaign_matrix"
            referencedColumns: ["account_id"]
          },
        ]
      }
      campaign_beats: {
        Row: {
          campaign_id: string
          core_message: string
          created_at: string
          id: string
          prefer_thread: boolean
          rationale: string | null
          sequence: number
          status: string
          title: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          core_message: string
          created_at?: string
          id?: string
          prefer_thread?: boolean
          rationale?: string | null
          sequence: number
          status?: string
          title?: string | null
          updated_at?: string
        }
        Update: {
          campaign_id?: string
          core_message?: string
          created_at?: string
          id?: string
          prefer_thread?: boolean
          rationale?: string | null
          sequence?: number
          status?: string
          title?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_beats_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_beats_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "v_campaign_overview"
            referencedColumns: ["id"]
          },
        ]
      }
      campaigns: {
        Row: {
          audience_filter: NonNullable<Json>
          audience_persona: string | null
          created_at: string
          created_by: string | null
          duration_weeks: number | null
          gate_state: Json | null
          id: string
          name: string
          objective: string | null
          pending_decision: Json | null
          plan_approved_at: string | null
          plan_approved_by: string | null
          post_slots: NonNullable<Json>
          posts_per_week: number | null
          schedule_plan: Json | null
          slug: string
          start_date: string | null
          status: string
          strategy: NonNullable<Json>
          strategy_approved_at: string | null
          strategy_approved_by: string | null
          timezone: string
          updated_at: string
          workflow_run_id: string | null
        }
        ComputedFields: never
        Insert: {
          audience_filter?: NonNullable<Json>
          audience_persona?: string | null
          created_at?: string
          created_by?: string | null
          duration_weeks?: number | null
          gate_state?: Json | null
          id?: string
          name: string
          objective?: string | null
          pending_decision?: Json | null
          plan_approved_at?: string | null
          plan_approved_by?: string | null
          post_slots?: NonNullable<Json>
          posts_per_week?: number | null
          schedule_plan?: Json | null
          slug?: string
          start_date?: string | null
          status?: string
          strategy?: NonNullable<Json>
          strategy_approved_at?: string | null
          strategy_approved_by?: string | null
          timezone?: string
          updated_at?: string
          workflow_run_id?: string | null
        }
        Update: {
          audience_filter?: NonNullable<Json>
          audience_persona?: string | null
          created_at?: string
          created_by?: string | null
          duration_weeks?: number | null
          gate_state?: Json | null
          id?: string
          name?: string
          objective?: string | null
          pending_decision?: Json | null
          plan_approved_at?: string | null
          plan_approved_by?: string | null
          post_slots?: NonNullable<Json>
          posts_per_week?: number | null
          schedule_plan?: Json | null
          slug?: string
          start_date?: string | null
          status?: string
          strategy?: NonNullable<Json>
          strategy_approved_at?: string | null
          strategy_approved_by?: string | null
          timezone?: string
          updated_at?: string
          workflow_run_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "campaigns_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaigns_plan_approved_by_fkey"
            columns: ["plan_approved_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaigns_strategy_approved_by_fkey"
            columns: ["strategy_approved_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      capacity_gaps: {
        Row: {
          created_at: string
          details: string | null
          directive_summary: string
          director_response: string | null
          gap_type: string
          id: string
          resolved: boolean
          resolved_at: string | null
          suggested_solution: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          details?: string | null
          directive_summary: string
          director_response?: string | null
          gap_type: string
          id?: string
          resolved?: boolean
          resolved_at?: string | null
          suggested_solution?: string | null
        }
        Update: {
          created_at?: string
          details?: string | null
          directive_summary?: string
          director_response?: string | null
          gap_type?: string
          id?: string
          resolved?: boolean
          resolved_at?: string | null
          suggested_solution?: string | null
        }
        Relationships: []
      }
      champion_events: {
        Row: {
          champion_id: string
          created_at: string
          details: string | null
          event_date: string
          event_type: string
          id: string
        }
        ComputedFields: never
        Insert: {
          champion_id: string
          created_at?: string
          details?: string | null
          event_date?: string
          event_type: string
          id?: string
        }
        Update: {
          champion_id?: string
          created_at?: string
          details?: string | null
          event_date?: string
          event_type?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "champion_events_champion_id_fkey"
            columns: ["champion_id"]
            isOneToOne: false
            referencedRelation: "champions"
            referencedColumns: ["id"]
          },
        ]
      }
      champions: {
        Row: {
          champion_score: number
          company_id: string | null
          contact_id: string
          created_at: string
          id: string
          last_contacted_at: string | null
          notes: string | null
          role_type: string
          slug: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          champion_score?: number
          company_id?: string | null
          contact_id: string
          created_at?: string
          id?: string
          last_contacted_at?: string | null
          notes?: string | null
          role_type: string
          slug?: string
          status?: string
          updated_at?: string
        }
        Update: {
          champion_score?: number
          company_id?: string | null
          contact_id?: string
          created_at?: string
          id?: string
          last_contacted_at?: string | null
          notes?: string | null
          role_type?: string
          slug?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "champions_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "champions_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: true
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "champions_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: true
            referencedRelation: "v_contacts_overview"
            referencedColumns: ["id"]
          },
        ]
      }
      client_accounts: {
        Row: {
          client_type: string
          created_at: string
          created_by: string | null
          display_name: string
          id: string
          notes: string | null
          related_company_id: string | null
          subscription_renews_at: string | null
          subscription_started_at: string | null
          subscription_status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          client_type: string
          created_at?: string
          created_by?: string | null
          display_name: string
          id?: string
          notes?: string | null
          related_company_id?: string | null
          subscription_renews_at?: string | null
          subscription_started_at?: string | null
          subscription_status?: string
          updated_at?: string
        }
        Update: {
          client_type?: string
          created_at?: string
          created_by?: string | null
          display_name?: string
          id?: string
          notes?: string | null
          related_company_id?: string | null
          subscription_renews_at?: string | null
          subscription_started_at?: string | null
          subscription_status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_accounts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_accounts_related_company_id_fkey"
            columns: ["related_company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      client_disclosures: {
        Row: {
          acknowledged_at: string
          client_user_id: string
          document_id: string | null
          document_version: string
          id: string
          ip_address: string | null
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string
          client_user_id: string
          document_id?: string | null
          document_version: string
          id?: string
          ip_address?: string | null
        }
        Update: {
          acknowledged_at?: string
          client_user_id?: string
          document_id?: string | null
          document_version?: string
          id?: string
          ip_address?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "client_disclosures_client_user_id_fkey"
            columns: ["client_user_id"]
            isOneToOne: false
            referencedRelation: "client_users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_disclosures_client_user_id_fkey"
            columns: ["client_user_id"]
            isOneToOne: false
            referencedRelation: "v_client_usage"
            referencedColumns: ["client_user_id"]
          },
          {
            foreignKeyName: "client_disclosures_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "compliance_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      client_feedback: {
        Row: {
          account_id: string
          brief_id: string | null
          client_user_id: string
          created_at: string
          id: string
          kind: string
          rating: string | null
          reasons: string[]
          status: string
          status_changed_at: string | null
          topic: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          brief_id?: string | null
          client_user_id?: string
          created_at?: string
          id?: string
          kind: string
          rating?: string | null
          reasons?: string[]
          status?: string
          status_changed_at?: string | null
          topic: string
        }
        Update: {
          account_id?: string
          brief_id?: string | null
          client_user_id?: string
          created_at?: string
          id?: string
          kind?: string
          rating?: string | null
          reasons?: string[]
          status?: string
          status_changed_at?: string | null
          topic?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_feedback_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "client_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_feedback_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "v_client_subscriptions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_feedback_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "v_client_usage"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "client_feedback_client_user_id_fkey"
            columns: ["client_user_id"]
            isOneToOne: false
            referencedRelation: "client_users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_feedback_client_user_id_fkey"
            columns: ["client_user_id"]
            isOneToOne: false
            referencedRelation: "v_client_usage"
            referencedColumns: ["client_user_id"]
          },
        ]
      }
      client_glossary_entries: {
        Row: {
          aliases: string[]
          body: string
          category: string
          created_at: string
          created_by: string | null
          id: string
          last_reviewed_at: string | null
          lex_notes: string | null
          lex_reviewed_at: string | null
          lex_reviewed_by: string | null
          metric_keys: string[]
          related_slugs: string[]
          review_due_date: string | null
          slug: string
          status: string
          summary: string
          term: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          aliases?: string[]
          body?: string
          category: string
          created_at?: string
          created_by?: string | null
          id?: string
          last_reviewed_at?: string | null
          lex_notes?: string | null
          lex_reviewed_at?: string | null
          lex_reviewed_by?: string | null
          metric_keys?: string[]
          related_slugs?: string[]
          review_due_date?: string | null
          slug: string
          status?: string
          summary: string
          term: string
          updated_at?: string
        }
        Update: {
          aliases?: string[]
          body?: string
          category?: string
          created_at?: string
          created_by?: string | null
          id?: string
          last_reviewed_at?: string | null
          lex_notes?: string | null
          lex_reviewed_at?: string | null
          lex_reviewed_by?: string | null
          metric_keys?: string[]
          related_slugs?: string[]
          review_due_date?: string | null
          slug?: string
          status?: string
          summary?: string
          term?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_glossary_entries_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_glossary_entries_lex_reviewed_by_fkey"
            columns: ["lex_reviewed_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      client_glossary_links: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          checked_at: string | null
          created_at: string
          entry_id: string
          id: string
          kind: string
          length_note: string | null
          publisher_id: string | null
          sort_order: number
          source_name: string
          status: string
          title: string
          updated_at: string
          url: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          checked_at?: string | null
          created_at?: string
          entry_id: string
          id?: string
          kind: string
          length_note?: string | null
          publisher_id?: string | null
          sort_order?: number
          source_name: string
          status?: string
          title: string
          updated_at?: string
          url: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          checked_at?: string | null
          created_at?: string
          entry_id?: string
          id?: string
          kind?: string
          length_note?: string | null
          publisher_id?: string | null
          sort_order?: number
          source_name?: string
          status?: string
          title?: string
          updated_at?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_glossary_links_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_glossary_links_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "client_glossary_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_glossary_links_publisher_id_fkey"
            columns: ["publisher_id"]
            isOneToOne: false
            referencedRelation: "publishers"
            referencedColumns: ["id"]
          },
        ]
      }
      client_invites: {
        Row: {
          accepted_at: string | null
          accepted_by: string | null
          account_id: string
          created_at: string
          created_by: string | null
          email: string
          expires_at: string
          full_name: string
          id: string
          revoked_at: string | null
          role: string
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          accepted_by?: string | null
          account_id: string
          created_at?: string
          created_by?: string | null
          email: string
          expires_at: string
          full_name: string
          id?: string
          revoked_at?: string | null
          role?: string
          token_hash: string
        }
        Update: {
          accepted_at?: string | null
          accepted_by?: string | null
          account_id?: string
          created_at?: string
          created_by?: string | null
          email?: string
          expires_at?: string
          full_name?: string
          id?: string
          revoked_at?: string | null
          role?: string
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_invites_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "client_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_invites_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "v_client_subscriptions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_invites_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "v_client_usage"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "client_invites_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      client_law_entries: {
        Row: {
          aliases: string[]
          authority: string
          body: string
          citation: string
          client_type: string
          compilation: string | null
          created_at: string
          created_by: string | null
          dated_on: string | null
          history: NonNullable<Json>
          id: string
          in_force_from: string | null
          kind: string
          last_reviewed_at: string | null
          lex_notes: string | null
          lex_reviewed_at: string | null
          lex_reviewed_by: string | null
          related_slugs: string[]
          review_due_date: string | null
          slug: string
          standing: string
          standing_check_due: string | null
          standing_checked_at: string | null
          standing_note: string | null
          status: string
          still_open: string
          summary: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          aliases?: string[]
          authority: string
          body?: string
          citation: string
          client_type?: string
          compilation?: string | null
          created_at?: string
          created_by?: string | null
          dated_on?: string | null
          history?: NonNullable<Json>
          id?: string
          in_force_from?: string | null
          kind: string
          last_reviewed_at?: string | null
          lex_notes?: string | null
          lex_reviewed_at?: string | null
          lex_reviewed_by?: string | null
          related_slugs?: string[]
          review_due_date?: string | null
          slug: string
          standing: string
          standing_check_due?: string | null
          standing_checked_at?: string | null
          standing_note?: string | null
          status?: string
          still_open?: string
          summary: string
          title: string
          updated_at?: string
        }
        Update: {
          aliases?: string[]
          authority?: string
          body?: string
          citation?: string
          client_type?: string
          compilation?: string | null
          created_at?: string
          created_by?: string | null
          dated_on?: string | null
          history?: NonNullable<Json>
          id?: string
          in_force_from?: string | null
          kind?: string
          last_reviewed_at?: string | null
          lex_notes?: string | null
          lex_reviewed_at?: string | null
          lex_reviewed_by?: string | null
          related_slugs?: string[]
          review_due_date?: string | null
          slug?: string
          standing?: string
          standing_check_due?: string | null
          standing_checked_at?: string | null
          standing_note?: string | null
          status?: string
          still_open?: string
          summary?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_law_entries_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_law_entries_lex_reviewed_by_fkey"
            columns: ["lex_reviewed_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      client_law_source_hosts: {
        Row: {
          created_at: string
          host: string
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          host: string
          name: string
        }
        Update: {
          created_at?: string
          host?: string
          name?: string
        }
        Relationships: []
      }
      client_law_sources: {
        Row: {
          created_at: string
          entry_id: string
          host: string | null
          id: string
          is_primary: boolean
          sort_order: number
          source_name: string
          title: string
          updated_at: string
          url: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          entry_id: string
          host?: string | null
          id?: string
          is_primary?: boolean
          sort_order?: number
          source_name: string
          title: string
          updated_at?: string
          url: string
        }
        Update: {
          created_at?: string
          entry_id?: string
          host?: string | null
          id?: string
          is_primary?: boolean
          sort_order?: number
          source_name?: string
          title?: string
          updated_at?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_law_sources_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "client_law_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_law_sources_host_fkey"
            columns: ["host"]
            isOneToOne: false
            referencedRelation: "client_law_source_hosts"
            referencedColumns: ["host"]
          },
        ]
      }
      client_library_briefs: {
        Row: {
          completed_at: string | null
          created_at: string
          entry_id: string | null
          error: string | null
          id: string
          requested_by: string | null
          scope: string
          section_id: string
          source_urls: string[]
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          entry_id?: string | null
          error?: string | null
          id?: string
          requested_by?: string | null
          scope: string
          section_id: string
          source_urls: string[]
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          entry_id?: string | null
          error?: string | null
          id?: string
          requested_by?: string | null
          scope?: string
          section_id?: string
          source_urls?: string[]
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_library_briefs_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "client_library_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_library_briefs_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "v_client_library_reviews"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_library_briefs_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_library_briefs_section_id_fkey"
            columns: ["section_id"]
            isOneToOne: false
            referencedRelation: "client_library_sections"
            referencedColumns: ["id"]
          },
        ]
      }
      client_library_entries: {
        Row: {
          body: string
          brief_id: string | null
          copy_flags: Json | null
          created_at: string
          created_by: string | null
          draft_sources: Json | null
          id: string
          last_reviewed_at: string | null
          lex_notes: string | null
          lex_reviewed_at: string | null
          lex_reviewed_by: string | null
          lex_verdict: Json | null
          regulatory_references: string[]
          review_due_date: string | null
          section_id: string
          slug: string
          sort_order: number
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body: string
          brief_id?: string | null
          copy_flags?: Json | null
          created_at?: string
          created_by?: string | null
          draft_sources?: Json | null
          id?: string
          last_reviewed_at?: string | null
          lex_notes?: string | null
          lex_reviewed_at?: string | null
          lex_reviewed_by?: string | null
          lex_verdict?: Json | null
          regulatory_references?: string[]
          review_due_date?: string | null
          section_id: string
          slug: string
          sort_order?: number
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          body?: string
          brief_id?: string | null
          copy_flags?: Json | null
          created_at?: string
          created_by?: string | null
          draft_sources?: Json | null
          id?: string
          last_reviewed_at?: string | null
          lex_notes?: string | null
          lex_reviewed_at?: string | null
          lex_reviewed_by?: string | null
          lex_verdict?: Json | null
          regulatory_references?: string[]
          review_due_date?: string | null
          section_id?: string
          slug?: string
          sort_order?: number
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_library_entries_brief_id_fkey"
            columns: ["brief_id"]
            isOneToOne: false
            referencedRelation: "client_library_briefs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_library_entries_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_library_entries_lex_reviewed_by_fkey"
            columns: ["lex_reviewed_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_library_entries_section_id_fkey"
            columns: ["section_id"]
            isOneToOne: false
            referencedRelation: "client_library_sections"
            referencedColumns: ["id"]
          },
        ]
      }
      client_library_sections: {
        Row: {
          client_type: string
          created_at: string
          id: string
          key: string
          sort_order: number
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          client_type: string
          created_at?: string
          id?: string
          key: string
          sort_order?: number
          title: string
          updated_at?: string
        }
        Update: {
          client_type?: string
          created_at?: string
          id?: string
          key?: string
          sort_order?: number
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      client_reports: {
        Row: {
          copy_flags: Json | null
          cover_checked_at: string | null
          cover_kind: string | null
          cover_path: string | null
          cover_source_url: string | null
          created_at: string
          file_format: string
          id: string
          key_points: string[]
          last_reviewed_at: string | null
          lex_notes: string | null
          lex_reviewed_at: string | null
          lex_reviewed_by: string | null
          lex_verdict: Json | null
          page_count: number | null
          published_at: string | null
          published_on: string | null
          publisher_name: string
          report_id: string | null
          report_kind: string
          review_due_date: string | null
          slug: string
          source_url: string
          status: string
          summary: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          copy_flags?: Json | null
          cover_checked_at?: string | null
          cover_kind?: string | null
          cover_path?: string | null
          cover_source_url?: string | null
          created_at?: string
          file_format: string
          id?: string
          key_points?: string[]
          last_reviewed_at?: string | null
          lex_notes?: string | null
          lex_reviewed_at?: string | null
          lex_reviewed_by?: string | null
          lex_verdict?: Json | null
          page_count?: number | null
          published_at?: string | null
          published_on?: string | null
          publisher_name: string
          report_id?: string | null
          report_kind?: string
          review_due_date?: string | null
          slug: string
          source_url: string
          status?: string
          summary: string
          title: string
          updated_at?: string
        }
        Update: {
          copy_flags?: Json | null
          cover_checked_at?: string | null
          cover_kind?: string | null
          cover_path?: string | null
          cover_source_url?: string | null
          created_at?: string
          file_format?: string
          id?: string
          key_points?: string[]
          last_reviewed_at?: string | null
          lex_notes?: string | null
          lex_reviewed_at?: string | null
          lex_reviewed_by?: string | null
          lex_verdict?: Json | null
          page_count?: number | null
          published_at?: string | null
          published_on?: string | null
          publisher_name?: string
          report_id?: string | null
          report_kind?: string
          review_due_date?: string | null
          slug?: string
          source_url?: string
          status?: string
          summary?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_reports_lex_reviewed_by_fkey"
            columns: ["lex_reviewed_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_reports_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: true
            referencedRelation: "reports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_reports_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: true
            referencedRelation: "v_recent_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      client_section_visits: {
        Row: {
          account_id: string
          client_user_id: string
          id: string
          section: string
          visited_at: string
          visited_on: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          client_user_id?: string
          id?: string
          section: string
          visited_at?: string
          visited_on?: string
        }
        Update: {
          account_id?: string
          client_user_id?: string
          id?: string
          section?: string
          visited_at?: string
          visited_on?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_section_visits_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "client_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_section_visits_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "v_client_subscriptions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_section_visits_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "v_client_usage"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "client_section_visits_client_user_id_fkey"
            columns: ["client_user_id"]
            isOneToOne: false
            referencedRelation: "client_users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_section_visits_client_user_id_fkey"
            columns: ["client_user_id"]
            isOneToOne: false
            referencedRelation: "v_client_usage"
            referencedColumns: ["client_user_id"]
          },
        ]
      }
      client_users: {
        Row: {
          account_id: string
          created_at: string
          email: string
          full_name: string
          id: string
          last_seen_at: string | null
          role: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          created_at?: string
          email: string
          full_name: string
          id: string
          last_seen_at?: string | null
          role?: string
          status?: string
          updated_at?: string
        }
        Update: {
          account_id?: string
          created_at?: string
          email?: string
          full_name?: string
          id?: string
          last_seen_at?: string | null
          role?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_users_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "client_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_users_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "v_client_subscriptions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_users_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "v_client_usage"
            referencedColumns: ["account_id"]
          },
        ]
      }
      commercial_relationships: {
        Row: {
          approved_by: string | null
          created_at: string
          direction: string
          disclosure_text: string
          ended_at: string | null
          entity_id: string
          entity_type: string
          fee_amount: number | null
          fee_basis: string
          id: string
          is_active: boolean
          notes: string | null
          related_contract_id: string | null
          relationship_type: string
          started_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approved_by?: string | null
          created_at?: string
          direction: string
          disclosure_text: string
          ended_at?: string | null
          entity_id: string
          entity_type: string
          fee_amount?: number | null
          fee_basis?: string
          id?: string
          is_active?: boolean
          notes?: string | null
          related_contract_id?: string | null
          relationship_type: string
          started_at?: string | null
          updated_at?: string
        }
        Update: {
          approved_by?: string | null
          created_at?: string
          direction?: string
          disclosure_text?: string
          ended_at?: string | null
          entity_id?: string
          entity_type?: string
          fee_amount?: number | null
          fee_basis?: string
          id?: string
          is_active?: boolean
          notes?: string | null
          related_contract_id?: string | null
          relationship_type?: string
          started_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "commercial_relationships_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      community_watchlist: {
        Row: {
          activity_level: number | null
          created_at: string
          deleted_at: string | null
          description: string | null
          end_date: string | null
          engagement_status: string
          id: string
          industry_tags: string[]
          location: string | null
          membership_size: number | null
          name: string
          notes: string | null
          role_tags: string[]
          start_date: string | null
          timezone: string | null
          type: string
          updated_at: string
          url: string | null
        }
        ComputedFields: never
        Insert: {
          activity_level?: number | null
          created_at?: string
          deleted_at?: string | null
          description?: string | null
          end_date?: string | null
          engagement_status?: string
          id?: string
          industry_tags?: string[]
          location?: string | null
          membership_size?: number | null
          name: string
          notes?: string | null
          role_tags?: string[]
          start_date?: string | null
          timezone?: string | null
          type: string
          updated_at?: string
          url?: string | null
        }
        Update: {
          activity_level?: number | null
          created_at?: string
          deleted_at?: string | null
          description?: string | null
          end_date?: string | null
          engagement_status?: string
          id?: string
          industry_tags?: string[]
          location?: string | null
          membership_size?: number | null
          name?: string
          notes?: string | null
          role_tags?: string[]
          start_date?: string | null
          timezone?: string | null
          type?: string
          updated_at?: string
          url?: string | null
        }
        Relationships: []
      }
      companies: {
        Row: {
          country: string | null
          created_at: string
          created_by: string | null
          id: string
          industry: string | null
          linkedin_url: string | null
          name: string
          notes: string | null
          size: string | null
          slug: string
          source: string | null
          updated_at: string
          website: string | null
        }
        ComputedFields: never
        Insert: {
          country?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          industry?: string | null
          linkedin_url?: string | null
          name: string
          notes?: string | null
          size?: string | null
          slug?: string
          source?: string | null
          updated_at?: string
          website?: string | null
        }
        Update: {
          country?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          industry?: string | null
          linkedin_url?: string | null
          name?: string
          notes?: string | null
          size?: string | null
          slug?: string
          source?: string | null
          updated_at?: string
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "companies_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      company_domains: {
        Row: {
          created_at: string
          id: string
          name: string
          notes: string | null
          provider: string | null
          renewal_date: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          notes?: string | null
          provider?: string | null
          renewal_date?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          notes?: string | null
          provider?: string | null
          renewal_date?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      company_former_names: {
        Row: {
          company_id: string
          id: string
          name: string
          note: string | null
          used_from: string | null
          used_to: string | null
        }
        ComputedFields: never
        Insert: {
          company_id: string
          id?: string
          name: string
          note?: string | null
          used_from?: string | null
          used_to?: string | null
        }
        Update: {
          company_id?: string
          id?: string
          name?: string
          note?: string | null
          used_from?: string | null
          used_to?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "company_former_names_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "research_companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_former_names_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "v_company_position"
            referencedColumns: ["company_id"]
          },
          {
            foreignKeyName: "company_former_names_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "v_research_freshness"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_former_names_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "v_research_review_queue"
            referencedColumns: ["company_id"]
          },
        ]
      }
      company_identifiers: {
        Row: {
          company_id: string
          created_at: string
          id: string
          note: string | null
          scheme: string
          valid_from: string | null
          valid_to: string | null
          value: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          id?: string
          note?: string | null
          scheme: string
          valid_from?: string | null
          valid_to?: string | null
          value: string
        }
        Update: {
          company_id?: string
          created_at?: string
          id?: string
          note?: string | null
          scheme?: string
          valid_from?: string | null
          valid_to?: string | null
          value?: string
        }
        Relationships: [
          {
            foreignKeyName: "company_identifiers_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "research_companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_identifiers_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "v_company_position"
            referencedColumns: ["company_id"]
          },
          {
            foreignKeyName: "company_identifiers_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "v_research_freshness"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_identifiers_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "v_research_review_queue"
            referencedColumns: ["company_id"]
          },
        ]
      }
      company_listings: {
        Row: {
          company_id: string
          filing_entity: string | null
          id: string
          listed_from: string | null
          listed_to: string | null
          listing_type: string
          note: string | null
          security_class: string | null
          ticker: string
          venue: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          filing_entity?: string | null
          id?: string
          listed_from?: string | null
          listed_to?: string | null
          listing_type: string
          note?: string | null
          security_class?: string | null
          ticker: string
          venue: string
        }
        Update: {
          company_id?: string
          filing_entity?: string | null
          id?: string
          listed_from?: string | null
          listed_to?: string | null
          listing_type?: string
          note?: string | null
          security_class?: string | null
          ticker?: string
          venue?: string
        }
        Relationships: [
          {
            foreignKeyName: "company_listings_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "research_companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_listings_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "v_company_position"
            referencedColumns: ["company_id"]
          },
          {
            foreignKeyName: "company_listings_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "v_research_freshness"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_listings_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "v_research_review_queue"
            referencedColumns: ["company_id"]
          },
        ]
      }
      company_profile: {
        Row: {
          abn: string | null
          acn: string | null
          complaints_contact: string | null
          complaints_email: string | null
          complaints_phone: string | null
          created_at: string
          id: boolean
          legal_name: string
          privacy_policy_url: string | null
          public_email: string | null
          public_phone: string | null
          public_website: string | null
          registered_address: string | null
          registered_postcode: string | null
          registered_state: string | null
          trading_name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          abn?: string | null
          acn?: string | null
          complaints_contact?: string | null
          complaints_email?: string | null
          complaints_phone?: string | null
          created_at?: string
          id?: boolean
          legal_name: string
          privacy_policy_url?: string | null
          public_email?: string | null
          public_phone?: string | null
          public_website?: string | null
          registered_address?: string | null
          registered_postcode?: string | null
          registered_state?: string | null
          trading_name: string
          updated_at?: string
        }
        Update: {
          abn?: string | null
          acn?: string | null
          complaints_contact?: string | null
          complaints_email?: string | null
          complaints_phone?: string | null
          created_at?: string
          id?: boolean
          legal_name?: string
          privacy_policy_url?: string | null
          public_email?: string | null
          public_phone?: string | null
          public_website?: string | null
          registered_address?: string | null
          registered_postcode?: string | null
          registered_state?: string | null
          trading_name?: string
          updated_at?: string
        }
        Relationships: []
      }
      company_record_types: {
        Row: {
          category: string
          content_type: string
          created_at: string
          is_builtin: boolean
          is_singleton: boolean
          key: string
          label: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          category: string
          content_type: string
          created_at?: string
          is_builtin?: boolean
          is_singleton?: boolean
          key: string
          label: string
          sort_order?: number
        }
        Update: {
          category?: string
          content_type?: string
          created_at?: string
          is_builtin?: boolean
          is_singleton?: boolean
          key?: string
          label?: string
          sort_order?: number
        }
        Relationships: []
      }
      company_records: {
        Row: {
          created_at: string
          created_by: string | null
          display_order: number
          filename: string | null
          id: string
          is_pinned: boolean
          mime_type: string | null
          storage_path: string | null
          type_key: string
          updated_at: string
          value: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          display_order?: number
          filename?: string | null
          id?: string
          is_pinned?: boolean
          mime_type?: string | null
          storage_path?: string | null
          type_key: string
          updated_at?: string
          value?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          display_order?: number
          filename?: string | null
          id?: string
          is_pinned?: boolean
          mime_type?: string | null
          storage_path?: string | null
          type_key?: string
          updated_at?: string
          value?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "company_records_type_key_fkey"
            columns: ["type_key"]
            isOneToOne: false
            referencedRelation: "company_record_types"
            referencedColumns: ["key"]
          },
        ]
      }
      company_subscriptions: {
        Row: {
          account_email: string | null
          business: string
          created_at: string
          expiry: string | null
          id: string
          notes: string | null
          payment_type: string | null
          service_type: string | null
          updated_at: string
          website: string | null
        }
        ComputedFields: never
        Insert: {
          account_email?: string | null
          business: string
          created_at?: string
          expiry?: string | null
          id?: string
          notes?: string | null
          payment_type?: string | null
          service_type?: string | null
          updated_at?: string
          website?: string | null
        }
        Update: {
          account_email?: string | null
          business?: string
          created_at?: string
          expiry?: string | null
          id?: string
          notes?: string | null
          payment_type?: string | null
          service_type?: string | null
          updated_at?: string
          website?: string | null
        }
        Relationships: []
      }
      compliance_documents: {
        Row: {
          body: string
          created_at: string
          created_by: string | null
          doc_type: string
          effective_from: string | null
          id: string
          notes: string | null
          status: string
          title: string
          updated_at: string
          version: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          created_by?: string | null
          doc_type: string
          effective_from?: string | null
          id?: string
          notes?: string | null
          status?: string
          title: string
          updated_at?: string
          version: string
        }
        Update: {
          body?: string
          created_at?: string
          created_by?: string | null
          doc_type?: string
          effective_from?: string | null
          id?: string
          notes?: string | null
          status?: string
          title?: string
          updated_at?: string
          version?: string
        }
        Relationships: [
          {
            foreignKeyName: "compliance_documents_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      compliance_snippets: {
        Row: {
          applies_to: string[]
          body: string
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          key: string
          label: string | null
          updated_at: string
          version: string
        }
        ComputedFields: never
        Insert: {
          applies_to?: string[]
          body: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          key: string
          label?: string | null
          updated_at?: string
          version?: string
        }
        Update: {
          applies_to?: string[]
          body?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          key?: string
          label?: string | null
          updated_at?: string
          version?: string
        }
        Relationships: [
          {
            foreignKeyName: "compliance_snippets_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      contacts: {
        Row: {
          bitcoin_literacy: string | null
          company_id: string | null
          created_at: string
          created_by: string | null
          email: string | null
          first_name: string
          id: string
          job_title: string | null
          last_name: string
          linkedin_url: string | null
          notes: string | null
          owner_id: string | null
          phone: string | null
          pipeline_stage: string
          role: Database["public"]["Enums"]["stakeholder_role"] | null
          signal_uuid: string | null
          slug: string
          source: string | null
          tags: string[] | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bitcoin_literacy?: string | null
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          first_name: string
          id?: string
          job_title?: string | null
          last_name: string
          linkedin_url?: string | null
          notes?: string | null
          owner_id?: string | null
          phone?: string | null
          pipeline_stage?: string
          role?: Database["public"]["Enums"]["stakeholder_role"] | null
          signal_uuid?: string | null
          slug?: string
          source?: string | null
          tags?: string[] | null
          updated_at?: string
        }
        Update: {
          bitcoin_literacy?: string | null
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          first_name?: string
          id?: string
          job_title?: string | null
          last_name?: string
          linkedin_url?: string | null
          notes?: string | null
          owner_id?: string | null
          phone?: string | null
          pipeline_stage?: string
          role?: Database["public"]["Enums"]["stakeholder_role"] | null
          signal_uuid?: string | null
          slug?: string
          source?: string | null
          tags?: string[] | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contacts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contacts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contacts_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      content_embeddings: {
        Row: {
          chunk_index: number
          chunk_text: string
          created_at: string
          embedding: string | null
          id: string
          source_id: string
          source_table: string
        }
        ComputedFields: never
        Insert: {
          chunk_index?: number
          chunk_text: string
          created_at?: string
          embedding?: string | null
          id?: string
          source_id: string
          source_table: string
        }
        Update: {
          chunk_index?: number
          chunk_text?: string
          created_at?: string
          embedding?: string | null
          id?: string
          source_id?: string
          source_table?: string
        }
        Relationships: []
      }
      content_feedback: {
        Row: {
          content_item_id: string | null
          created_at: string
          created_by: string | null
          distilled_at: string | null
          draft_excerpt: string | null
          feedback: string
          id: string
          platform: string
          post_form: string | null
          social_account_id: string
          verdict: string | null
        }
        ComputedFields: never
        Insert: {
          content_item_id?: string | null
          created_at?: string
          created_by?: string | null
          distilled_at?: string | null
          draft_excerpt?: string | null
          feedback: string
          id?: string
          platform: string
          post_form?: string | null
          social_account_id: string
          verdict?: string | null
        }
        Update: {
          content_item_id?: string | null
          created_at?: string
          created_by?: string | null
          distilled_at?: string | null
          draft_excerpt?: string | null
          feedback?: string
          id?: string
          platform?: string
          post_form?: string | null
          social_account_id?: string
          verdict?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "content_feedback_content_item_id_fkey"
            columns: ["content_item_id"]
            isOneToOne: false
            referencedRelation: "content_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_feedback_content_item_id_fkey"
            columns: ["content_item_id"]
            isOneToOne: false
            referencedRelation: "v_campaign_matrix"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_feedback_content_item_id_fkey"
            columns: ["content_item_id"]
            isOneToOne: false
            referencedRelation: "v_ready_to_post"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_feedback_social_account_id_fkey"
            columns: ["social_account_id"]
            isOneToOne: false
            referencedRelation: "social_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_feedback_social_account_id_fkey"
            columns: ["social_account_id"]
            isOneToOne: false
            referencedRelation: "v_campaign_matrix"
            referencedColumns: ["account_id"]
          },
        ]
      }
      content_image_requests: {
        Row: {
          action: string
          brief: Json | null
          card: Json | null
          completed_at: string | null
          content_item_id: string
          created_at: string
          error: string | null
          id: string
          requested_by: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          action: string
          brief?: Json | null
          card?: Json | null
          completed_at?: string | null
          content_item_id: string
          created_at?: string
          error?: string | null
          id?: string
          requested_by?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          action?: string
          brief?: Json | null
          card?: Json | null
          completed_at?: string | null
          content_item_id?: string
          created_at?: string
          error?: string | null
          id?: string
          requested_by?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "content_image_requests_content_item_id_fkey"
            columns: ["content_item_id"]
            isOneToOne: false
            referencedRelation: "content_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_image_requests_content_item_id_fkey"
            columns: ["content_item_id"]
            isOneToOne: false
            referencedRelation: "v_campaign_matrix"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_image_requests_content_item_id_fkey"
            columns: ["content_item_id"]
            isOneToOne: false
            referencedRelation: "v_ready_to_post"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_image_requests_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      content_images: {
        Row: {
          alt_text: string | null
          alt_text_verdict: Json | null
          assembled_prompt: string | null
          brand_visual_version: string | null
          candidate_index: number | null
          candidate_set_id: string | null
          card_type: string | null
          content_item_id: string
          cost_usd: number | null
          created_at: string
          created_by: string | null
          generation_group_id: string | null
          generation_ref: string | null
          headline: string | null
          headline_verdict: Json | null
          id: string
          image_brief: Json | null
          is_selected: boolean
          is_style_anchor: boolean
          kicker: string | null
          master_path: string | null
          model_id: string | null
          platform_crop: string | null
          review_outcome: string | null
          sort_order: number
          source: string
          storage_path: string
          thread_segment_id: string | null
        }
        ComputedFields: never
        Insert: {
          alt_text?: string | null
          alt_text_verdict?: Json | null
          assembled_prompt?: string | null
          brand_visual_version?: string | null
          candidate_index?: number | null
          candidate_set_id?: string | null
          card_type?: string | null
          content_item_id: string
          cost_usd?: number | null
          created_at?: string
          created_by?: string | null
          generation_group_id?: string | null
          generation_ref?: string | null
          headline?: string | null
          headline_verdict?: Json | null
          id?: string
          image_brief?: Json | null
          is_selected?: boolean
          is_style_anchor?: boolean
          kicker?: string | null
          master_path?: string | null
          model_id?: string | null
          platform_crop?: string | null
          review_outcome?: string | null
          sort_order?: number
          source?: string
          storage_path: string
          thread_segment_id?: string | null
        }
        Update: {
          alt_text?: string | null
          alt_text_verdict?: Json | null
          assembled_prompt?: string | null
          brand_visual_version?: string | null
          candidate_index?: number | null
          candidate_set_id?: string | null
          card_type?: string | null
          content_item_id?: string
          cost_usd?: number | null
          created_at?: string
          created_by?: string | null
          generation_group_id?: string | null
          generation_ref?: string | null
          headline?: string | null
          headline_verdict?: Json | null
          id?: string
          image_brief?: Json | null
          is_selected?: boolean
          is_style_anchor?: boolean
          kicker?: string | null
          master_path?: string | null
          model_id?: string | null
          platform_crop?: string | null
          review_outcome?: string | null
          sort_order?: number
          source?: string
          storage_path?: string
          thread_segment_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "content_images_content_item_id_fkey"
            columns: ["content_item_id"]
            isOneToOne: false
            referencedRelation: "content_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_images_content_item_id_fkey"
            columns: ["content_item_id"]
            isOneToOne: false
            referencedRelation: "v_campaign_matrix"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_images_content_item_id_fkey"
            columns: ["content_item_id"]
            isOneToOne: false
            referencedRelation: "v_ready_to_post"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_images_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_images_thread_segment_id_fkey"
            columns: ["thread_segment_id"]
            isOneToOne: false
            referencedRelation: "thread_segments"
            referencedColumns: ["id"]
          },
        ]
      }
      content_items: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          assigned_to: string | null
          beat_id: string | null
          body: string | null
          campaign_id: string | null
          char_count: number | null
          compliance_checked_at: string | null
          compliance_classification: string | null
          compliance_overridden_by: string | null
          compliance_rationale: string | null
          compliance_status: string | null
          created_at: string
          created_by: string | null
          disclaimer_snippet_id: string | null
          gate_state: Json | null
          id: string
          is_thread: boolean
          needs_disclaimer: boolean
          news_item_id: string | null
          pain_point_id: string | null
          pending_decision: Json | null
          post_form: string | null
          publish_attempts: number
          publish_error: string | null
          publish_locked_at: string | null
          published_at: string | null
          published_url: string | null
          question_count: number
          research_links: NonNullable<Json>
          scheduled_for: string | null
          score: number | null
          slug: string
          social_account_id: string | null
          source: string | null
          source_interaction_id: string | null
          status: string
          title: string | null
          topic_tags: string[] | null
          type: string
          updated_at: string
          validated: boolean
          workflow_run_id: string | null
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          assigned_to?: string | null
          beat_id?: string | null
          body?: string | null
          campaign_id?: string | null
          char_count?: number | null
          compliance_checked_at?: string | null
          compliance_classification?: string | null
          compliance_overridden_by?: string | null
          compliance_rationale?: string | null
          compliance_status?: string | null
          created_at?: string
          created_by?: string | null
          disclaimer_snippet_id?: string | null
          gate_state?: Json | null
          id?: string
          is_thread?: boolean
          needs_disclaimer?: boolean
          news_item_id?: string | null
          pain_point_id?: string | null
          pending_decision?: Json | null
          post_form?: string | null
          publish_attempts?: number
          publish_error?: string | null
          publish_locked_at?: string | null
          published_at?: string | null
          published_url?: string | null
          question_count?: number
          research_links?: NonNullable<Json>
          scheduled_for?: string | null
          score?: number | null
          slug?: string
          social_account_id?: string | null
          source?: string | null
          source_interaction_id?: string | null
          status?: string
          title?: string | null
          topic_tags?: string[] | null
          type: string
          updated_at?: string
          validated?: boolean
          workflow_run_id?: string | null
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          assigned_to?: string | null
          beat_id?: string | null
          body?: string | null
          campaign_id?: string | null
          char_count?: number | null
          compliance_checked_at?: string | null
          compliance_classification?: string | null
          compliance_overridden_by?: string | null
          compliance_rationale?: string | null
          compliance_status?: string | null
          created_at?: string
          created_by?: string | null
          disclaimer_snippet_id?: string | null
          gate_state?: Json | null
          id?: string
          is_thread?: boolean
          needs_disclaimer?: boolean
          news_item_id?: string | null
          pain_point_id?: string | null
          pending_decision?: Json | null
          post_form?: string | null
          publish_attempts?: number
          publish_error?: string | null
          publish_locked_at?: string | null
          published_at?: string | null
          published_url?: string | null
          question_count?: number
          research_links?: NonNullable<Json>
          scheduled_for?: string | null
          score?: number | null
          slug?: string
          social_account_id?: string | null
          source?: string | null
          source_interaction_id?: string | null
          status?: string
          title?: string | null
          topic_tags?: string[] | null
          type?: string
          updated_at?: string
          validated?: boolean
          workflow_run_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "content_items_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_items_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_items_beat_id_fkey"
            columns: ["beat_id"]
            isOneToOne: false
            referencedRelation: "campaign_beats"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_items_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_items_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "v_campaign_overview"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_items_compliance_overridden_by_fkey"
            columns: ["compliance_overridden_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_items_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_items_disclaimer_snippet_id_fkey"
            columns: ["disclaimer_snippet_id"]
            isOneToOne: false
            referencedRelation: "compliance_snippets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_items_news_item_id_fkey"
            columns: ["news_item_id"]
            isOneToOne: false
            referencedRelation: "news_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_items_pain_point_id_fkey"
            columns: ["pain_point_id"]
            isOneToOne: false
            referencedRelation: "pain_points"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_items_social_account_id_fkey"
            columns: ["social_account_id"]
            isOneToOne: false
            referencedRelation: "social_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_items_social_account_id_fkey"
            columns: ["social_account_id"]
            isOneToOne: false
            referencedRelation: "v_campaign_matrix"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "content_items_source_interaction_id_fkey"
            columns: ["source_interaction_id"]
            isOneToOne: false
            referencedRelation: "interactions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_items_source_interaction_id_fkey"
            columns: ["source_interaction_id"]
            isOneToOne: false
            referencedRelation: "v_recent_interactions"
            referencedColumns: ["id"]
          },
        ]
      }
      corporate_lexicon: {
        Row: {
          approved_by: string | null
          category: string | null
          created_at: string
          created_by: string | null
          definition: string | null
          example_usage: string | null
          id: string
          professional_term: string
          status: string
          term: string
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          approved_by?: string | null
          category?: string | null
          created_at?: string
          created_by?: string | null
          definition?: string | null
          example_usage?: string | null
          id?: string
          professional_term: string
          status?: string
          term: string
          updated_at?: string
          version?: number
        }
        Update: {
          approved_by?: string | null
          category?: string | null
          created_at?: string
          created_by?: string | null
          definition?: string | null
          example_usage?: string | null
          id?: string
          professional_term?: string
          status?: string
          term?: string
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "corporate_lexicon_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "corporate_lexicon_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      deck_slides: {
        Row: {
          content_json: NonNullable<Json>
          created_at: string
          deck_id: string
          id: string
          notes: string | null
          order_index: number
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          content_json?: NonNullable<Json>
          created_at?: string
          deck_id: string
          id?: string
          notes?: string | null
          order_index: number
          type: string
          updated_at?: string
        }
        Update: {
          content_json?: NonNullable<Json>
          created_at?: string
          deck_id?: string
          id?: string
          notes?: string | null
          order_index?: number
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "deck_slides_deck_id_fkey"
            columns: ["deck_id"]
            isOneToOne: false
            referencedRelation: "decks"
            referencedColumns: ["id"]
          },
        ]
      }
      decks: {
        Row: {
          aspect_ratio: string
          created_at: string
          created_by: string | null
          id: string
          org_id: string
          slug: string
          status: string
          theme_id: string
          title: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          aspect_ratio?: string
          created_at?: string
          created_by?: string | null
          id?: string
          org_id: string
          slug?: string
          status?: string
          theme_id?: string
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          aspect_ratio?: string
          created_at?: string
          created_by?: string | null
          id?: string
          org_id?: string
          slug?: string
          status?: string
          theme_id?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      discovery_interviews: {
        Row: {
          channel: string | null
          company_id: string | null
          contact_id: string | null
          created_at: string
          email_thread_id: string | null
          id: string
          interview_date: string | null
          notes: string | null
          pain_points: string[] | null
          status: string
          trigger_event:
            | Database["public"]["Enums"]["trigger_event_type"]
            | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          channel?: string | null
          company_id?: string | null
          contact_id?: string | null
          created_at?: string
          email_thread_id?: string | null
          id?: string
          interview_date?: string | null
          notes?: string | null
          pain_points?: string[] | null
          status?: string
          trigger_event?:
            | Database["public"]["Enums"]["trigger_event_type"]
            | null
          updated_at?: string
        }
        Update: {
          channel?: string | null
          company_id?: string | null
          contact_id?: string | null
          created_at?: string
          email_thread_id?: string | null
          id?: string
          interview_date?: string | null
          notes?: string | null
          pain_points?: string[] | null
          status?: string
          trigger_event?:
            | Database["public"]["Enums"]["trigger_event_type"]
            | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "discovery_interviews_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "discovery_interviews_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "discovery_interviews_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "v_contacts_overview"
            referencedColumns: ["id"]
          },
        ]
      }
      document_chunks: {
        Row: {
          chunk_index: number
          content: string
          document_id: string
          embedding: string | null
          id: string
          page_from: number | null
          page_to: number | null
        }
        ComputedFields: never
        Insert: {
          chunk_index: number
          content: string
          document_id: string
          embedding?: string | null
          id?: string
          page_from?: number | null
          page_to?: number | null
        }
        Update: {
          chunk_index?: number
          content?: string
          document_id?: string
          embedding?: string | null
          id?: string
          page_from?: number | null
          page_to?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "document_chunks_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "research_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "document_chunks_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "v_company_facts"
            referencedColumns: ["source_document_id"]
          },
          {
            foreignKeyName: "document_chunks_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "v_company_position"
            referencedColumns: ["source_document_id"]
          },
          {
            foreignKeyName: "document_chunks_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "v_research_absences"
            referencedColumns: ["source_document_id"]
          },
          {
            foreignKeyName: "document_chunks_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "v_research_ledger"
            referencedColumns: ["source_document_id"]
          },
          {
            foreignKeyName: "document_chunks_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "v_research_publishable"
            referencedColumns: ["source_document_id"]
          },
        ]
      }
      document_versions: {
        Row: {
          approved_by: string | null
          content: NonNullable<Json>
          created_at: string
          created_by: string | null
          document_id: string
          id: string
          status: string
          version_number: number
        }
        ComputedFields: never
        Insert: {
          approved_by?: string | null
          content?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          document_id: string
          id?: string
          status?: string
          version_number: number
        }
        Update: {
          approved_by?: string | null
          content?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          document_id?: string
          id?: string
          status?: string
          version_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "document_versions_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
        ]
      }
      documents: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          slug: string
          tags: string[]
          title: string
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          slug?: string
          tags?: string[]
          title: string
          type: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          slug?: string
          tags?: string[]
          title?: string
          type?: string
          updated_at?: string
        }
        Relationships: []
      }
      economic_indicators: {
        Row: {
          alert_change_threshold: number | null
          alert_on_new_print: boolean
          category: string
          created_at: string
          created_by: string | null
          decimals: number
          id: string
          is_active: boolean
          name: string
          notes: string | null
          period_granularity: string
          poll_frequency: string
          provider: string
          provider_series_code: string | null
          provider_table_ref: string | null
          region: string
          short_label: string
          unit: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alert_change_threshold?: number | null
          alert_on_new_print?: boolean
          category: string
          created_at?: string
          created_by?: string | null
          decimals?: number
          id?: string
          is_active?: boolean
          name: string
          notes?: string | null
          period_granularity?: string
          poll_frequency?: string
          provider: string
          provider_series_code?: string | null
          provider_table_ref?: string | null
          region: string
          short_label: string
          unit: string
          updated_at?: string
        }
        Update: {
          alert_change_threshold?: number | null
          alert_on_new_print?: boolean
          category?: string
          created_at?: string
          created_by?: string | null
          decimals?: number
          id?: string
          is_active?: boolean
          name?: string
          notes?: string | null
          period_granularity?: string
          poll_frequency?: string
          provider?: string
          provider_series_code?: string | null
          provider_table_ref?: string | null
          region?: string
          short_label?: string
          unit?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "economic_indicators_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      ecosystem_changes: {
        Row: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          advisor_partner_id: string | null
          change_type: string
          client_note: string | null
          client_promoted_at: string | null
          client_promoted_by: string | null
          client_relevant: boolean
          compliance_class: string | null
          compliance_notes: string | null
          created_at: string
          curator_note: string | null
          dedup_key: string
          detected_at: string
          entity_name: string
          external_url: string | null
          id: string
          materiality: number | null
          narration_withheld_at: string | null
          occurred_at: string | null
          payload: NonNullable<Json>
          pinned: boolean
          product_service_id: string | null
          severity: string | null
          source: string
          status: string
          summary: string | null
          title: string
          updated_at: string
          watch_id: string
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          advisor_partner_id?: string | null
          change_type: string
          client_note?: string | null
          client_promoted_at?: string | null
          client_promoted_by?: string | null
          client_relevant?: boolean
          compliance_class?: string | null
          compliance_notes?: string | null
          created_at?: string
          curator_note?: string | null
          dedup_key: string
          detected_at?: string
          entity_name: string
          external_url?: string | null
          id?: string
          materiality?: number | null
          narration_withheld_at?: string | null
          occurred_at?: string | null
          payload?: NonNullable<Json>
          pinned?: boolean
          product_service_id?: string | null
          severity?: string | null
          source?: string
          status?: string
          summary?: string | null
          title: string
          updated_at?: string
          watch_id: string
        }
        Update: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          advisor_partner_id?: string | null
          change_type?: string
          client_note?: string | null
          client_promoted_at?: string | null
          client_promoted_by?: string | null
          client_relevant?: boolean
          compliance_class?: string | null
          compliance_notes?: string | null
          created_at?: string
          curator_note?: string | null
          dedup_key?: string
          detected_at?: string
          entity_name?: string
          external_url?: string | null
          id?: string
          materiality?: number | null
          narration_withheld_at?: string | null
          occurred_at?: string | null
          payload?: NonNullable<Json>
          pinned?: boolean
          product_service_id?: string | null
          severity?: string | null
          source?: string
          status?: string
          summary?: string | null
          title?: string
          updated_at?: string
          watch_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ecosystem_changes_acknowledged_by_fkey"
            columns: ["acknowledged_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ecosystem_changes_advisor_partner_id_fkey"
            columns: ["advisor_partner_id"]
            isOneToOne: false
            referencedRelation: "advisors_partners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ecosystem_changes_client_promoted_by_fkey"
            columns: ["client_promoted_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ecosystem_changes_product_service_id_fkey"
            columns: ["product_service_id"]
            isOneToOne: false
            referencedRelation: "products_services"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ecosystem_changes_watch_id_fkey"
            columns: ["watch_id"]
            isOneToOne: false
            referencedRelation: "ecosystem_watches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ecosystem_changes_watch_id_fkey"
            columns: ["watch_id"]
            isOneToOne: false
            referencedRelation: "v_ecosystem_watch_health"
            referencedColumns: ["id"]
          },
        ]
      }
      ecosystem_watches: {
        Row: {
          advisor_partner_id: string | null
          centrality: number
          check_frequency: string
          config: NonNullable<Json>
          consecutive_failures: number
          created_at: string
          created_by: string | null
          enabled: boolean
          health: string
          id: string
          label: string
          last_change_at: string | null
          last_checked_at: string | null
          last_state: Json | null
          notes: string | null
          owner_id: string | null
          product_service_id: string | null
          source_url: string | null
          updated_at: string
          watch_type: string
        }
        ComputedFields: never
        Insert: {
          advisor_partner_id?: string | null
          centrality?: number
          check_frequency?: string
          config?: NonNullable<Json>
          consecutive_failures?: number
          created_at?: string
          created_by?: string | null
          enabled?: boolean
          health?: string
          id?: string
          label: string
          last_change_at?: string | null
          last_checked_at?: string | null
          last_state?: Json | null
          notes?: string | null
          owner_id?: string | null
          product_service_id?: string | null
          source_url?: string | null
          updated_at?: string
          watch_type: string
        }
        Update: {
          advisor_partner_id?: string | null
          centrality?: number
          check_frequency?: string
          config?: NonNullable<Json>
          consecutive_failures?: number
          created_at?: string
          created_by?: string | null
          enabled?: boolean
          health?: string
          id?: string
          label?: string
          last_change_at?: string | null
          last_checked_at?: string | null
          last_state?: Json | null
          notes?: string | null
          owner_id?: string | null
          product_service_id?: string | null
          source_url?: string | null
          updated_at?: string
          watch_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "ecosystem_watches_advisor_partner_id_fkey"
            columns: ["advisor_partner_id"]
            isOneToOne: false
            referencedRelation: "advisors_partners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ecosystem_watches_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ecosystem_watches_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ecosystem_watches_product_service_id_fkey"
            columns: ["product_service_id"]
            isOneToOne: false
            referencedRelation: "products_services"
            referencedColumns: ["id"]
          },
        ]
      }
      fastmail_accounts: {
        Row: {
          consecutive_failures: number
          created_at: string
          display_name: string | null
          id: string
          is_active: boolean
          last_error: string | null
          last_error_at: string | null
          research_folder: string | null
          token: string
          updated_at: string
          username: string
          watched_addresses: string[]
        }
        ComputedFields: never
        Insert: {
          consecutive_failures?: number
          created_at?: string
          display_name?: string | null
          id?: string
          is_active?: boolean
          last_error?: string | null
          last_error_at?: string | null
          research_folder?: string | null
          token: string
          updated_at?: string
          username: string
          watched_addresses?: string[]
        }
        Update: {
          consecutive_failures?: number
          created_at?: string
          display_name?: string | null
          id?: string
          is_active?: boolean
          last_error?: string | null
          last_error_at?: string | null
          research_folder?: string | null
          token?: string
          updated_at?: string
          username?: string
          watched_addresses?: string[]
        }
        Relationships: []
      }
      fastmail_exclusions: {
        Row: {
          created_at: string
          id: string
          notes: string | null
          type: string
          value: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          notes?: string | null
          type: string
          value: string
        }
        Update: {
          created_at?: string
          id?: string
          notes?: string | null
          type?: string
          value?: string
        }
        Relationships: []
      }
      fastmail_sync_state: {
        Row: {
          account_id: string
          id: string
          inbox_query_state: string | null
          jmap_account_id: string | null
          last_synced_at: string | null
          research_query_state: string | null
          sent_query_state: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          id?: string
          inbox_query_state?: string | null
          jmap_account_id?: string | null
          last_synced_at?: string | null
          research_query_state?: string | null
          sent_query_state?: string | null
          updated_at?: string
        }
        Update: {
          account_id?: string
          id?: string
          inbox_query_state?: string | null
          jmap_account_id?: string | null
          last_synced_at?: string | null
          research_query_state?: string | null
          sent_query_state?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fastmail_sync_state_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: true
            referencedRelation: "fastmail_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      feedback: {
        Row: {
          category: string
          company_id: string | null
          contact_id: string | null
          created_at: string
          created_by: string | null
          date_received: string | null
          deleted_at: string | null
          description: string
          id: string
          pain_point_id: string | null
          rating: number | null
          sentiment: Json | null
          source: string
          tags: string[] | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          company_id?: string | null
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          date_received?: string | null
          deleted_at?: string | null
          description: string
          id?: string
          pain_point_id?: string | null
          rating?: number | null
          sentiment?: Json | null
          source?: string
          tags?: string[] | null
          updated_at?: string
        }
        Update: {
          category?: string
          company_id?: string | null
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          date_received?: string | null
          deleted_at?: string | null
          description?: string
          id?: string
          pain_point_id?: string | null
          rating?: number | null
          sentiment?: Json | null
          source?: string
          tags?: string[] | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "feedback_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feedback_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feedback_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "v_contacts_overview"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feedback_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feedback_pain_point_id_fkey"
            columns: ["pain_point_id"]
            isOneToOne: false
            referencedRelation: "pain_points"
            referencedColumns: ["id"]
          },
        ]
      }
      field_source_classes: {
        Row: {
          field_key: string
          source_class: string
        }
        ComputedFields: never
        Insert: {
          field_key: string
          source_class: string
        }
        Update: {
          field_key?: string
          source_class?: string
        }
        Relationships: [
          {
            foreignKeyName: "field_source_classes_field_key_fkey"
            columns: ["field_key"]
            isOneToOne: false
            referencedRelation: "field_source_minimums"
            referencedColumns: ["field_key"]
          },
          {
            foreignKeyName: "field_source_classes_source_class_fkey"
            columns: ["source_class"]
            isOneToOne: false
            referencedRelation: "source_classes"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "field_source_classes_source_class_fkey"
            columns: ["source_class"]
            isOneToOne: false
            referencedRelation: "v_company_facts"
            referencedColumns: ["source_class"]
          },
          {
            foreignKeyName: "field_source_classes_source_class_fkey"
            columns: ["source_class"]
            isOneToOne: false
            referencedRelation: "v_research_ledger"
            referencedColumns: ["source_class"]
          },
          {
            foreignKeyName: "field_source_classes_source_class_fkey"
            columns: ["source_class"]
            isOneToOne: false
            referencedRelation: "v_research_publishable"
            referencedColumns: ["source_class"]
          },
        ]
      }
      field_source_minimums: {
        Row: {
          client_fact_class: string | null
          field_key: string
          rationale: string | null
        }
        ComputedFields: never
        Insert: {
          client_fact_class?: string | null
          field_key: string
          rationale?: string | null
        }
        Update: {
          client_fact_class?: string | null
          field_key?: string
          rationale?: string | null
        }
        Relationships: []
      }
      finding_divergence_pairs: {
        Row: {
          active: boolean
          break_threshold: number
          corr_window_days: number
          expected_sign: string
          id: string
          primary_key: string
          secondary_key: string
          thesis_note: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          break_threshold?: number
          corr_window_days?: number
          expected_sign: string
          id?: string
          primary_key: string
          secondary_key: string
          thesis_note?: string | null
        }
        Update: {
          active?: boolean
          break_threshold?: number
          corr_window_days?: number
          expected_sign?: string
          id?: string
          primary_key?: string
          secondary_key?: string
          thesis_note?: string | null
        }
        Relationships: []
      }
      finding_metric_config: {
        Row: {
          allowed_vocab: string[]
          metric_group: string
          notes: string | null
          thesis_weight: number
          vol_class: string
        }
        ComputedFields: never
        Insert: {
          allowed_vocab?: string[]
          metric_group: string
          notes?: string | null
          thesis_weight?: number
          vol_class?: string
        }
        Update: {
          allowed_vocab?: string[]
          metric_group?: string
          notes?: string | null
          thesis_weight?: number
          vol_class?: string
        }
        Relationships: []
      }
      finding_thresholds: {
        Row: {
          active: boolean
          compliance_class: string
          cross_direction: string
          id: string
          level_name: string
          level_value: number
          metric_key: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          compliance_class?: string
          cross_direction: string
          id?: string
          level_name: string
          level_value: number
          metric_key: string
        }
        Update: {
          active?: boolean
          compliance_class?: string
          cross_direction?: string
          id?: string
          level_name?: string
          level_value?: number
          metric_key?: string
        }
        Relationships: []
      }
      finding_watch: {
        Row: {
          boost: number
          created_at: string
          created_by: string | null
          expires_at: string | null
          id: string
          note: string | null
          target_ref: string
          target_type: string
        }
        ComputedFields: never
        Insert: {
          boost?: number
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          note?: string | null
          target_ref: string
          target_type: string
        }
        Update: {
          boost?: number
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          note?: string | null
          target_ref?: string
          target_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "finding_watch_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      form_submissions: {
        Row: {
          contact_id: string | null
          data: NonNullable<Json>
          form_id: string
          id: string
          ip_address: string | null
          submitted_at: string
        }
        ComputedFields: never
        Insert: {
          contact_id?: string | null
          data?: NonNullable<Json>
          form_id: string
          id?: string
          ip_address?: string | null
          submitted_at?: string
        }
        Update: {
          contact_id?: string | null
          data?: NonNullable<Json>
          form_id?: string
          id?: string
          ip_address?: string | null
          submitted_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "form_submissions_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "form_submissions_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "v_contacts_overview"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "form_submissions_form_id_fkey"
            columns: ["form_id"]
            isOneToOne: false
            referencedRelation: "forms"
            referencedColumns: ["id"]
          },
        ]
      }
      forms: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          is_published: boolean | null
          name: string
          schema: NonNullable<Json>
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_published?: boolean | null
          name: string
          schema?: NonNullable<Json>
          slug: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_published?: boolean | null
          name?: string
          schema?: NonNullable<Json>
          slug?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "forms_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      fx_rates: {
        Row: {
          base_currency: string
          quote_currency: string
          rate: number
          rate_date: string
          source: string
        }
        ComputedFields: never
        Insert: {
          base_currency: string
          quote_currency?: string
          rate: number
          rate_date: string
          source: string
        }
        Update: {
          base_currency?: string
          quote_currency?: string
          rate?: number
          rate_date?: string
          source?: string
        }
        Relationships: []
      }
      holding_bases: {
        Row: {
          code: string
          comparable: boolean
          description: string
          label: string
        }
        ComputedFields: never
        Insert: {
          code: string
          comparable?: boolean
          description: string
          label: string
        }
        Update: {
          code?: string
          comparable?: boolean
          description?: string
          label?: string
        }
        Relationships: []
      }
      indicator_observations: {
        Row: {
          created_at: string
          id: string
          indicator_id: string
          is_current: boolean
          is_revision: boolean
          period_date: string
          raw: NonNullable<Json>
          released_at: string
          source: string
          superseded_value: number | null
          value: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          indicator_id: string
          is_current?: boolean
          is_revision?: boolean
          period_date: string
          raw?: NonNullable<Json>
          released_at: string
          source: string
          superseded_value?: number | null
          value: number
        }
        Update: {
          created_at?: string
          id?: string
          indicator_id?: string
          is_current?: boolean
          is_revision?: boolean
          period_date?: string
          raw?: NonNullable<Json>
          released_at?: string
          source?: string
          superseded_value?: number | null
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "indicator_observations_indicator_id_fkey"
            columns: ["indicator_id"]
            isOneToOne: false
            referencedRelation: "economic_indicators"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "indicator_observations_indicator_id_fkey"
            columns: ["indicator_id"]
            isOneToOne: false
            referencedRelation: "v_indicator_latest"
            referencedColumns: ["indicator_id"]
          },
        ]
      }
      interactions: {
        Row: {
          company_id: string | null
          contact_id: string | null
          created_at: string
          created_by: string | null
          direction: string | null
          duration_seconds: number | null
          extracted_data: Json | null
          id: string
          occurred_at: string
          participants: string[] | null
          raw_content: string | null
          source: string | null
          summary: string | null
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company_id?: string | null
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          direction?: string | null
          duration_seconds?: number | null
          extracted_data?: Json | null
          id?: string
          occurred_at?: string
          participants?: string[] | null
          raw_content?: string | null
          source?: string | null
          summary?: string | null
          type: string
          updated_at?: string
        }
        Update: {
          company_id?: string | null
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          direction?: string | null
          duration_seconds?: number | null
          extracted_data?: Json | null
          id?: string
          occurred_at?: string
          participants?: string[] | null
          raw_content?: string | null
          source?: string | null
          summary?: string | null
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "interactions_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "interactions_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "interactions_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "v_contacts_overview"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "interactions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      jurisdiction_notes: {
        Row: {
          applies_to_listing_type: string | null
          applies_to_standard: string | null
          applies_to_venue: string | null
          body: string
          created_at: string
          id: string
          is_published: boolean
          note_key: string
          primary_source_url: string | null
          rule_reference: string | null
          title: string
          topic: string
          updated_at: string
          verified_at: string | null
        }
        ComputedFields: never
        Insert: {
          applies_to_listing_type?: string | null
          applies_to_standard?: string | null
          applies_to_venue?: string | null
          body: string
          created_at?: string
          id?: string
          is_published?: boolean
          note_key: string
          primary_source_url?: string | null
          rule_reference?: string | null
          title: string
          topic: string
          updated_at?: string
          verified_at?: string | null
        }
        Update: {
          applies_to_listing_type?: string | null
          applies_to_standard?: string | null
          applies_to_venue?: string | null
          body?: string
          created_at?: string
          id?: string
          is_published?: boolean
          note_key?: string
          primary_source_url?: string | null
          rule_reference?: string | null
          title?: string
          topic?: string
          updated_at?: string
          verified_at?: string | null
        }
        Relationships: []
      }
      knowledge_connections: {
        Row: {
          confidence: number | null
          created_at: string
          created_by_agent: string
          id: string
          reasoning: string | null
          relationship: string
          source_item_id: string
          target_item_id: string
        }
        ComputedFields: never
        Insert: {
          confidence?: number | null
          created_at?: string
          created_by_agent: string
          id?: string
          reasoning?: string | null
          relationship: string
          source_item_id: string
          target_item_id: string
        }
        Update: {
          confidence?: number | null
          created_at?: string
          created_by_agent?: string
          id?: string
          reasoning?: string | null
          relationship?: string
          source_item_id?: string
          target_item_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "knowledge_connections_source_item_id_fkey"
            columns: ["source_item_id"]
            isOneToOne: false
            referencedRelation: "knowledge_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "knowledge_connections_target_item_id_fkey"
            columns: ["target_item_id"]
            isOneToOne: false
            referencedRelation: "knowledge_items"
            referencedColumns: ["id"]
          },
        ]
      }
      knowledge_items: {
        Row: {
          archived_by: string | null
          bitcoin_relevance: string | null
          created_at: string
          embedding: string | null
          fts: unknown
          id: string
          key_arguments: Json | null
          raw_content: string | null
          source_author: string | null
          source_date: string | null
          source_type: string
          source_url: string | null
          stance: string | null
          stance_reasoning: string | null
          summary: string | null
          title: string
          topic_tags: string[] | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          archived_by?: string | null
          bitcoin_relevance?: string | null
          created_at?: string
          embedding?: string | null
          fts?: never
          id?: string
          key_arguments?: Json | null
          raw_content?: string | null
          source_author?: string | null
          source_date?: string | null
          source_type: string
          source_url?: string | null
          stance?: string | null
          stance_reasoning?: string | null
          summary?: string | null
          title: string
          topic_tags?: string[] | null
          updated_at?: string
        }
        Update: {
          archived_by?: string | null
          bitcoin_relevance?: string | null
          created_at?: string
          embedding?: string | null
          fts?: never
          id?: string
          key_arguments?: Json | null
          raw_content?: string | null
          source_author?: string | null
          source_date?: string | null
          source_type?: string
          source_url?: string | null
          stance?: string | null
          stance_reasoning?: string | null
          summary?: string | null
          title?: string
          topic_tags?: string[] | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "knowledge_items_archived_by_fkey"
            columns: ["archived_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      library_questions: {
        Row: {
          answer: string | null
          answered_at: string | null
          asked_by: string | null
          citations: NonNullable<Json>
          created_at: string
          error: string | null
          id: string
          lex_verdict: Json | null
          no_answer: boolean
          question: string
          status: string
        }
        ComputedFields: never
        Insert: {
          answer?: string | null
          answered_at?: string | null
          asked_by?: string | null
          citations?: NonNullable<Json>
          created_at?: string
          error?: string | null
          id?: string
          lex_verdict?: Json | null
          no_answer?: boolean
          question: string
          status?: string
        }
        Update: {
          answer?: string | null
          answered_at?: string | null
          asked_by?: string | null
          citations?: NonNullable<Json>
          created_at?: string
          error?: string | null
          id?: string
          lex_verdict?: Json | null
          no_answer?: boolean
          question?: string
          status?: string
        }
        Relationships: []
      }
      market_report_feedback: {
        Row: {
          created_at: string
          created_by: string | null
          distilled_at: string | null
          feedback: string
          id: string
          market_report_id: string | null
          narration_excerpt: string | null
          verdict: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          distilled_at?: string | null
          feedback: string
          id?: string
          market_report_id?: string | null
          narration_excerpt?: string | null
          verdict?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          distilled_at?: string | null
          feedback?: string
          id?: string
          market_report_id?: string | null
          narration_excerpt?: string | null
          verdict?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "market_report_feedback_market_report_id_fkey"
            columns: ["market_report_id"]
            isOneToOne: false
            referencedRelation: "market_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      market_report_guidelines: {
        Row: {
          guidelines: NonNullable<Json>
          id: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          guidelines?: NonNullable<Json>
          id?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          guidelines?: NonNullable<Json>
          id?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      market_reports: {
        Row: {
          as_of: string
          created_at: string
          emailed: boolean
          findings: NonNullable<Json>
          id: string
          lex_result: Json | null
          lint_result: Json | null
          narration_markdown: string | null
          ops_findings: NonNullable<Json>
          report_mode: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          as_of: string
          created_at?: string
          emailed?: boolean
          findings?: NonNullable<Json>
          id?: string
          lex_result?: Json | null
          lint_result?: Json | null
          narration_markdown?: string | null
          ops_findings?: NonNullable<Json>
          report_mode: string
          status: string
          updated_at?: string
        }
        Update: {
          as_of?: string
          created_at?: string
          emailed?: boolean
          findings?: NonNullable<Json>
          id?: string
          lex_result?: Json | null
          lint_result?: Json | null
          narration_markdown?: string | null
          ops_findings?: NonNullable<Json>
          report_mode?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      model_configs: {
        Row: {
          created_at: string
          id: string
          model_id: string
          scope_key: string
          scope_type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          model_id: string
          scope_key: string
          scope_type: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          model_id?: string
          scope_key?: string
          scope_type?: string
          updated_at?: string
        }
        Relationships: []
      }
      mvp_template_versions: {
        Row: {
          approved_by: string | null
          content: NonNullable<Json>
          created_at: string
          created_by: string | null
          id: string
          status: string
          template_id: string
          version_number: number
        }
        ComputedFields: never
        Insert: {
          approved_by?: string | null
          content?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          id?: string
          status?: string
          template_id: string
          version_number: number
        }
        Update: {
          approved_by?: string | null
          content?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          id?: string
          status?: string
          template_id?: string
          version_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "mvp_template_versions_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mvp_template_versions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mvp_template_versions_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "mvp_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      mvp_templates: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          slug: string
          tags: string[] | null
          title: string
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          slug?: string
          tags?: string[] | null
          title: string
          type: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          slug?: string
          tags?: string[] | null
          title?: string
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "mvp_templates_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      news_item_raw: {
        Row: {
          created_at: string
          extractor_version: string
          format: string
          news_item_id: string
          raw: string
          raw_chars: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          extractor_version: string
          format: string
          news_item_id: string
          raw: string
          raw_chars: number
        }
        Update: {
          created_at?: string
          extractor_version?: string
          format?: string
          news_item_id?: string
          raw?: string
          raw_chars?: number
        }
        Relationships: [
          {
            foreignKeyName: "news_item_raw_news_item_id_fkey"
            columns: ["news_item_id"]
            isOneToOne: true
            referencedRelation: "news_items"
            referencedColumns: ["id"]
          },
        ]
      }
      news_items: {
        Row: {
          attachment_count: number
          australian_relevance: boolean
          author: string | null
          body_markdown: string | null
          body_truncated: boolean
          canonical_url: string | null
          category: Database["public"]["Enums"]["news_category"]
          created_at: string
          curator_notes: string | null
          embedding: string | null
          fetched_at: string
          fts: unknown
          has_pdf_attachment: boolean
          id: string
          image_url: string | null
          ingested_by: string
          ingestion_ref: string | null
          key_points: NonNullable<Json>
          knowledge_item_id: string | null
          paywalled: boolean | null
          published_at: string | null
          publisher_id: string | null
          relevance_reasoning: string | null
          relevance_score: number | null
          report_id: string | null
          rex_metadata: NonNullable<Json>
          routine_id: string | null
          source_id: string | null
          source_name: string
          status: string
          summary: string | null
          title: string
          topic_tags: string[]
          updated_at: string
          url: string
          url_hash: string | null
          url_host: string | null
        }
        ComputedFields: never
        Insert: {
          attachment_count?: number
          australian_relevance?: boolean
          author?: string | null
          body_markdown?: string | null
          body_truncated?: boolean
          canonical_url?: string | null
          category: Database["public"]["Enums"]["news_category"]
          created_at?: string
          curator_notes?: string | null
          embedding?: string | null
          fetched_at?: string
          fts?: never
          has_pdf_attachment?: boolean
          id?: string
          image_url?: string | null
          ingested_by?: string
          ingestion_ref?: string | null
          key_points?: NonNullable<Json>
          knowledge_item_id?: string | null
          paywalled?: boolean | null
          published_at?: string | null
          publisher_id?: string | null
          relevance_reasoning?: string | null
          relevance_score?: number | null
          report_id?: string | null
          rex_metadata?: NonNullable<Json>
          routine_id?: string | null
          source_id?: string | null
          source_name?: string
          status?: string
          summary?: string | null
          title: string
          topic_tags?: string[]
          updated_at?: string
          url: string
          url_hash?: never
          url_host?: never
        }
        Update: {
          attachment_count?: number
          australian_relevance?: boolean
          author?: string | null
          body_markdown?: string | null
          body_truncated?: boolean
          canonical_url?: string | null
          category?: Database["public"]["Enums"]["news_category"]
          created_at?: string
          curator_notes?: string | null
          embedding?: string | null
          fetched_at?: string
          fts?: never
          has_pdf_attachment?: boolean
          id?: string
          image_url?: string | null
          ingested_by?: string
          ingestion_ref?: string | null
          key_points?: NonNullable<Json>
          knowledge_item_id?: string | null
          paywalled?: boolean | null
          published_at?: string | null
          publisher_id?: string | null
          relevance_reasoning?: string | null
          relevance_score?: number | null
          report_id?: string | null
          rex_metadata?: NonNullable<Json>
          routine_id?: string | null
          source_id?: string | null
          source_name?: string
          status?: string
          summary?: string | null
          title?: string
          topic_tags?: string[]
          updated_at?: string
          url?: string
          url_hash?: never
          url_host?: never
        }
        Relationships: [
          {
            foreignKeyName: "news_items_knowledge_item_id_fkey"
            columns: ["knowledge_item_id"]
            isOneToOne: false
            referencedRelation: "knowledge_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "news_items_publisher_id_fkey"
            columns: ["publisher_id"]
            isOneToOne: false
            referencedRelation: "publishers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "news_items_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "reports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "news_items_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "v_recent_reports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "news_items_routine_id_fkey"
            columns: ["routine_id"]
            isOneToOne: false
            referencedRelation: "routines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "news_items_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "news_sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "news_items_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "v_report_watch_health"
            referencedColumns: ["source_id"]
          },
        ]
      }
      news_items_backfill_snapshot: {
        Row: {
          body_markdown: string | null
          canonical_url: string | null
          id: string
          ingestion_ref: string | null
          relevance_score: number | null
          snapshot_at: string
          status: string | null
          url: string
        }
        ComputedFields: never
        Insert: {
          body_markdown?: string | null
          canonical_url?: string | null
          id: string
          ingestion_ref?: string | null
          relevance_score?: number | null
          snapshot_at?: string
          status?: string | null
          url: string
        }
        Update: {
          body_markdown?: string | null
          canonical_url?: string | null
          id?: string
          ingestion_ref?: string | null
          relevance_score?: number | null
          snapshot_at?: string
          status?: string | null
          url?: string
        }
        Relationships: []
      }
      news_sources: {
        Row: {
          crawl_delay_seconds: number
          created_at: string
          created_by: string | null
          detection_config: NonNullable<Json>
          detection_consecutive_empty: number
          detection_last_success_at: string | null
          detection_strategies: string[]
          feed_url: string | null
          follow_links: boolean
          id: string
          image_url: string | null
          inbound_address: string | null
          is_active: boolean
          last_error: string | null
          last_scanned_at: string | null
          last_status: string | null
          licence_notes: string | null
          link_allow_patterns: string[]
          link_deny_patterns: string[]
          link_extract_config: NonNullable<Json>
          max_backfill_episodes: number
          max_candidates_per_run: number
          max_episode_age_days: number | null
          max_followed_links: number
          multi_story: boolean
          name: string
          ocr_enabled: boolean
          ocr_page_limit: number
          preferred_transcript_lang: string
          publisher_id: string | null
          redistribution_default: string
          relevance_threshold: number
          research_company_id: string | null
          sender_allowlist: string[]
          site_url: string | null
          slug: string | null
          source_type: string
          tier: string | null
          transcribe_with_deepgram: boolean
          updated_at: string
          youtube_channel_url: string | null
        }
        ComputedFields: never
        Insert: {
          crawl_delay_seconds?: number
          created_at?: string
          created_by?: string | null
          detection_config?: NonNullable<Json>
          detection_consecutive_empty?: number
          detection_last_success_at?: string | null
          detection_strategies?: string[]
          feed_url?: string | null
          follow_links?: boolean
          id?: string
          image_url?: string | null
          inbound_address?: string | null
          is_active?: boolean
          last_error?: string | null
          last_scanned_at?: string | null
          last_status?: string | null
          licence_notes?: string | null
          link_allow_patterns?: string[]
          link_deny_patterns?: string[]
          link_extract_config?: NonNullable<Json>
          max_backfill_episodes?: number
          max_candidates_per_run?: number
          max_episode_age_days?: number | null
          max_followed_links?: number
          multi_story?: boolean
          name: string
          ocr_enabled?: boolean
          ocr_page_limit?: number
          preferred_transcript_lang?: string
          publisher_id?: string | null
          redistribution_default?: string
          relevance_threshold?: number
          research_company_id?: string | null
          sender_allowlist?: string[]
          site_url?: string | null
          slug?: string | null
          source_type?: string
          tier?: string | null
          transcribe_with_deepgram?: boolean
          updated_at?: string
          youtube_channel_url?: string | null
        }
        Update: {
          crawl_delay_seconds?: number
          created_at?: string
          created_by?: string | null
          detection_config?: NonNullable<Json>
          detection_consecutive_empty?: number
          detection_last_success_at?: string | null
          detection_strategies?: string[]
          feed_url?: string | null
          follow_links?: boolean
          id?: string
          image_url?: string | null
          inbound_address?: string | null
          is_active?: boolean
          last_error?: string | null
          last_scanned_at?: string | null
          last_status?: string | null
          licence_notes?: string | null
          link_allow_patterns?: string[]
          link_deny_patterns?: string[]
          link_extract_config?: NonNullable<Json>
          max_backfill_episodes?: number
          max_candidates_per_run?: number
          max_episode_age_days?: number | null
          max_followed_links?: number
          multi_story?: boolean
          name?: string
          ocr_enabled?: boolean
          ocr_page_limit?: number
          preferred_transcript_lang?: string
          publisher_id?: string | null
          redistribution_default?: string
          relevance_threshold?: number
          research_company_id?: string | null
          sender_allowlist?: string[]
          site_url?: string | null
          slug?: string | null
          source_type?: string
          tier?: string | null
          transcribe_with_deepgram?: boolean
          updated_at?: string
          youtube_channel_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "news_sources_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "news_sources_publisher_id_fkey"
            columns: ["publisher_id"]
            isOneToOne: false
            referencedRelation: "publishers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "news_sources_research_company_id_fkey"
            columns: ["research_company_id"]
            isOneToOne: false
            referencedRelation: "research_companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "news_sources_research_company_id_fkey"
            columns: ["research_company_id"]
            isOneToOne: false
            referencedRelation: "v_company_position"
            referencedColumns: ["company_id"]
          },
          {
            foreignKeyName: "news_sources_research_company_id_fkey"
            columns: ["research_company_id"]
            isOneToOne: false
            referencedRelation: "v_research_freshness"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "news_sources_research_company_id_fkey"
            columns: ["research_company_id"]
            isOneToOne: false
            referencedRelation: "v_research_review_queue"
            referencedColumns: ["company_id"]
          },
        ]
      }
      newsletter_issue_stats: {
        Row: {
          blocked: number
          bounced: number
          clicked: number
          created_at: string
          delivered: number
          links: NonNullable<Json>
          list_id: number | null
          list_name: string | null
          mailjet_campaign_id: number | null
          opened: number
          read_at: string
          read_error: string | null
          run_id: string
          sent: number
          sent_at: string | null
          spam: number
          unsubscribed: number
        }
        ComputedFields: never
        Insert: {
          blocked?: number
          bounced?: number
          clicked?: number
          created_at?: string
          delivered?: number
          links?: NonNullable<Json>
          list_id?: number | null
          list_name?: string | null
          mailjet_campaign_id?: number | null
          opened?: number
          read_at?: string
          read_error?: string | null
          run_id: string
          sent?: number
          sent_at?: string | null
          spam?: number
          unsubscribed?: number
        }
        Update: {
          blocked?: number
          bounced?: number
          clicked?: number
          created_at?: string
          delivered?: number
          links?: NonNullable<Json>
          list_id?: number | null
          list_name?: string | null
          mailjet_campaign_id?: number | null
          opened?: number
          read_at?: string
          read_error?: string | null
          run_id?: string
          sent?: number
          sent_at?: string | null
          spam?: number
          unsubscribed?: number
        }
        Relationships: [
          {
            foreignKeyName: "newsletter_issue_stats_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: true
            referencedRelation: "newsletter_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      newsletter_runs: {
        Row: {
          approved_story_ids: string[] | null
          audience_context: string | null
          completed_at: string | null
          content_item_id: string | null
          discarded_at: string | null
          discarded_by: string | null
          editorial_scores: Json | null
          feature_image: Json | null
          feature_image_options: Json | null
          from_bts: Json | null
          gate_draft_markdown: string | null
          gate_message: string | null
          id: string
          mailjet_draft_id: string | null
          mailjet_draft_requested_at: string | null
          mailjet_handed_off_at: string | null
          mailjet_handoff: boolean
          mailjet_handoff_error: string | null
          mailjet_recipient_count: number | null
          mailjet_scheduled_for: string | null
          mailjet_sent_at: string | null
          mailjet_sent_by: string | null
          mailjet_test_recipients: string[] | null
          mailjet_test_sent_at: string | null
          notes: string | null
          pending_decision: Json | null
          publication_name: string | null
          requested_by: string | null
          requested_by_signal: string | null
          shortlist: Json | null
          started_at: string
          status: string
          story_count_target: number
          tagline: string | null
          time_range: string
          total_word_count: number | null
          trigger_source: string
          updated_at: string
          word_count_target: number
          workflow_run_id: string
        }
        ComputedFields: never
        Insert: {
          approved_story_ids?: string[] | null
          audience_context?: string | null
          completed_at?: string | null
          content_item_id?: string | null
          discarded_at?: string | null
          discarded_by?: string | null
          editorial_scores?: Json | null
          feature_image?: Json | null
          feature_image_options?: Json | null
          from_bts?: Json | null
          gate_draft_markdown?: string | null
          gate_message?: string | null
          id?: string
          mailjet_draft_id?: string | null
          mailjet_draft_requested_at?: string | null
          mailjet_handed_off_at?: string | null
          mailjet_handoff?: boolean
          mailjet_handoff_error?: string | null
          mailjet_recipient_count?: number | null
          mailjet_scheduled_for?: string | null
          mailjet_sent_at?: string | null
          mailjet_sent_by?: string | null
          mailjet_test_recipients?: string[] | null
          mailjet_test_sent_at?: string | null
          notes?: string | null
          pending_decision?: Json | null
          publication_name?: string | null
          requested_by?: string | null
          requested_by_signal?: string | null
          shortlist?: Json | null
          started_at?: string
          status?: string
          story_count_target: number
          tagline?: string | null
          time_range: string
          total_word_count?: number | null
          trigger_source: string
          updated_at?: string
          word_count_target: number
          workflow_run_id: string
        }
        Update: {
          approved_story_ids?: string[] | null
          audience_context?: string | null
          completed_at?: string | null
          content_item_id?: string | null
          discarded_at?: string | null
          discarded_by?: string | null
          editorial_scores?: Json | null
          feature_image?: Json | null
          feature_image_options?: Json | null
          from_bts?: Json | null
          gate_draft_markdown?: string | null
          gate_message?: string | null
          id?: string
          mailjet_draft_id?: string | null
          mailjet_draft_requested_at?: string | null
          mailjet_handed_off_at?: string | null
          mailjet_handoff?: boolean
          mailjet_handoff_error?: string | null
          mailjet_recipient_count?: number | null
          mailjet_scheduled_for?: string | null
          mailjet_sent_at?: string | null
          mailjet_sent_by?: string | null
          mailjet_test_recipients?: string[] | null
          mailjet_test_sent_at?: string | null
          notes?: string | null
          pending_decision?: Json | null
          publication_name?: string | null
          requested_by?: string | null
          requested_by_signal?: string | null
          shortlist?: Json | null
          started_at?: string
          status?: string
          story_count_target?: number
          tagline?: string | null
          time_range?: string
          total_word_count?: number | null
          trigger_source?: string
          updated_at?: string
          word_count_target?: number
          workflow_run_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "newsletter_runs_content_item_id_fkey"
            columns: ["content_item_id"]
            isOneToOne: false
            referencedRelation: "content_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "newsletter_runs_content_item_id_fkey"
            columns: ["content_item_id"]
            isOneToOne: false
            referencedRelation: "v_campaign_matrix"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "newsletter_runs_content_item_id_fkey"
            columns: ["content_item_id"]
            isOneToOne: false
            referencedRelation: "v_ready_to_post"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "newsletter_runs_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      newsletter_subscriber_events: {
        Row: {
          email: string
          id: string
          kind: string
          list_id: number
          list_name: string | null
          occurred_at: string
          recorded_at: string
        }
        ComputedFields: never
        Insert: {
          email: string
          id?: string
          kind: string
          list_id: number
          list_name?: string | null
          occurred_at: string
          recorded_at?: string
        }
        Update: {
          email?: string
          id?: string
          kind?: string
          list_id?: number
          list_name?: string | null
          occurred_at?: string
          recorded_at?: string
        }
        Relationships: []
      }
      oauth_states: {
        Row: {
          created_at: string
          social_account_id: string
          state: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          social_account_id: string
          state: string
        }
        Update: {
          created_at?: string
          social_account_id?: string
          state?: string
        }
        Relationships: [
          {
            foreignKeyName: "oauth_states_social_account_id_fkey"
            columns: ["social_account_id"]
            isOneToOne: false
            referencedRelation: "social_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "oauth_states_social_account_id_fkey"
            columns: ["social_account_id"]
            isOneToOne: false
            referencedRelation: "v_campaign_matrix"
            referencedColumns: ["account_id"]
          },
        ]
      }
      onchain_indicators: {
        Row: {
          alert_config: NonNullable<Json>
          created_at: string
          created_by: string | null
          decimals: number
          derivation: string
          derivation_spec: NonNullable<Json>
          id: string
          is_active: boolean
          is_displayed: boolean
          key: string
          metric_group: string
          name: string
          notes: string | null
          poll_frequency: string
          provider: string | null
          provider_metric_code: string | null
          short_label: string
          unit: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alert_config?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          decimals?: number
          derivation?: string
          derivation_spec?: NonNullable<Json>
          id?: string
          is_active?: boolean
          is_displayed?: boolean
          key: string
          metric_group: string
          name: string
          notes?: string | null
          poll_frequency?: string
          provider?: string | null
          provider_metric_code?: string | null
          short_label: string
          unit: string
          updated_at?: string
        }
        Update: {
          alert_config?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          decimals?: number
          derivation?: string
          derivation_spec?: NonNullable<Json>
          id?: string
          is_active?: boolean
          is_displayed?: boolean
          key?: string
          metric_group?: string
          name?: string
          notes?: string | null
          poll_frequency?: string
          provider?: string | null
          provider_metric_code?: string | null
          short_label?: string
          unit?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "onchain_indicators_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      onchain_observations: {
        Row: {
          created_at: string
          id: string
          indicator_id: string
          ingested_at: string
          is_current: boolean
          is_revision: boolean
          observed_at: string
          raw: NonNullable<Json>
          source: string
          superseded_value: number | null
          value: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          indicator_id: string
          ingested_at?: string
          is_current?: boolean
          is_revision?: boolean
          observed_at: string
          raw?: NonNullable<Json>
          source: string
          superseded_value?: number | null
          value: number
        }
        Update: {
          created_at?: string
          id?: string
          indicator_id?: string
          ingested_at?: string
          is_current?: boolean
          is_revision?: boolean
          observed_at?: string
          raw?: NonNullable<Json>
          source?: string
          superseded_value?: number | null
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "onchain_observations_indicator_id_fkey"
            columns: ["indicator_id"]
            isOneToOne: false
            referencedRelation: "onchain_indicators"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "onchain_observations_indicator_id_fkey"
            columns: ["indicator_id"]
            isOneToOne: false
            referencedRelation: "v_onchain_sparkline"
            referencedColumns: ["indicator_id"]
          },
        ]
      }
      pain_point_log: {
        Row: {
          change_type: string
          changed_at: string
          id: number
          interview_id: string | null
          pain_point: string
        }
        ComputedFields: never
        Insert: {
          change_type: string
          changed_at?: string
          id?: never
          interview_id?: string | null
          pain_point: string
        }
        Update: {
          change_type?: string
          changed_at?: string
          id?: never
          interview_id?: string | null
          pain_point?: string
        }
        Relationships: [
          {
            foreignKeyName: "pain_point_log_interview_id_fkey"
            columns: ["interview_id"]
            isOneToOne: false
            referencedRelation: "discovery_interviews"
            referencedColumns: ["id"]
          },
        ]
      }
      pain_points: {
        Row: {
          content: string
          created_at: string
          id: string
          interview_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          id?: string
          interview_id: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          interview_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pain_points_interview_id_fkey"
            columns: ["interview_id"]
            isOneToOne: false
            referencedRelation: "discovery_interviews"
            referencedColumns: ["id"]
          },
        ]
      }
      paper_abstracts: {
        Row: {
          abstract: string
          paper_id: string
          retrieved_at: string
          source: string
        }
        ComputedFields: never
        Insert: {
          abstract: string
          paper_id: string
          retrieved_at?: string
          source: string
        }
        Update: {
          abstract?: string
          paper_id?: string
          retrieved_at?: string
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "paper_abstracts_paper_id_fkey"
            columns: ["paper_id"]
            isOneToOne: true
            referencedRelation: "papers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "paper_abstracts_paper_id_fkey"
            columns: ["paper_id"]
            isOneToOne: true
            referencedRelation: "v_minute_papers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "paper_abstracts_paper_id_fkey"
            columns: ["paper_id"]
            isOneToOne: true
            referencedRelation: "v_paper_review_queue"
            referencedColumns: ["id"]
          },
        ]
      }
      paper_authors: {
        Row: {
          created_at: string
          display_name: string
          id: string
          openalex_author_id: string | null
          orcid: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name: string
          id?: string
          openalex_author_id?: string | null
          orcid?: string | null
        }
        Update: {
          created_at?: string
          display_name?: string
          id?: string
          openalex_author_id?: string | null
          orcid?: string | null
        }
        Relationships: []
      }
      paper_authorships: {
        Row: {
          author_id: string
          author_position: number
          is_corresponding: boolean
          paper_id: string
          raw_affiliation: string | null
        }
        ComputedFields: never
        Insert: {
          author_id: string
          author_position: number
          is_corresponding?: boolean
          paper_id: string
          raw_affiliation?: string | null
        }
        Update: {
          author_id?: string
          author_position?: number
          is_corresponding?: boolean
          paper_id?: string
          raw_affiliation?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "paper_authorships_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "paper_authors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "paper_authorships_paper_id_fkey"
            columns: ["paper_id"]
            isOneToOne: false
            referencedRelation: "papers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "paper_authorships_paper_id_fkey"
            columns: ["paper_id"]
            isOneToOne: false
            referencedRelation: "v_minute_papers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "paper_authorships_paper_id_fkey"
            columns: ["paper_id"]
            isOneToOne: false
            referencedRelation: "v_paper_review_queue"
            referencedColumns: ["id"]
          },
        ]
      }
      paper_chunks: {
        Row: {
          chunk_index: number
          chunk_kind: string
          content: string
          embedding: string | null
          id: string
          page_from: number | null
          page_to: number | null
          paper_id: string
          section: string | null
        }
        ComputedFields: never
        Insert: {
          chunk_index: number
          chunk_kind: string
          content: string
          embedding?: string | null
          id?: string
          page_from?: number | null
          page_to?: number | null
          paper_id: string
          section?: string | null
        }
        Update: {
          chunk_index?: number
          chunk_kind?: string
          content?: string
          embedding?: string | null
          id?: string
          page_from?: number | null
          page_to?: number | null
          paper_id?: string
          section?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "paper_chunks_paper_id_fkey"
            columns: ["paper_id"]
            isOneToOne: false
            referencedRelation: "papers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "paper_chunks_paper_id_fkey"
            columns: ["paper_id"]
            isOneToOne: false
            referencedRelation: "v_minute_papers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "paper_chunks_paper_id_fkey"
            columns: ["paper_id"]
            isOneToOne: false
            referencedRelation: "v_paper_review_queue"
            referencedColumns: ["id"]
          },
        ]
      }
      paper_events: {
        Row: {
          detail: Json | null
          event_type: string
          from_value: string | null
          id: string
          occurred_at: string
          paper_id: string
          source: string
          to_value: string | null
        }
        ComputedFields: never
        Insert: {
          detail?: Json | null
          event_type: string
          from_value?: string | null
          id?: string
          occurred_at?: string
          paper_id: string
          source: string
          to_value?: string | null
        }
        Update: {
          detail?: Json | null
          event_type?: string
          from_value?: string | null
          id?: string
          occurred_at?: string
          paper_id?: string
          source?: string
          to_value?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "paper_events_paper_id_fkey"
            columns: ["paper_id"]
            isOneToOne: false
            referencedRelation: "papers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "paper_events_paper_id_fkey"
            columns: ["paper_id"]
            isOneToOne: false
            referencedRelation: "v_minute_papers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "paper_events_paper_id_fkey"
            columns: ["paper_id"]
            isOneToOne: false
            referencedRelation: "v_paper_review_queue"
            referencedColumns: ["id"]
          },
        ]
      }
      paper_files: {
        Row: {
          byte_size: number | null
          content_sha256: string
          extraction_method: string | null
          full_text: string | null
          id: string
          licence: string
          location_id: string
          page_count: number | null
          paper_id: string
          retrieved_at: string
          storage_path: string
          version: string
          withdrawn_at: string | null
        }
        ComputedFields: never
        Insert: {
          byte_size?: number | null
          content_sha256: string
          extraction_method?: string | null
          full_text?: string | null
          id?: string
          licence: string
          location_id: string
          page_count?: number | null
          paper_id: string
          retrieved_at?: string
          storage_path: string
          version: string
          withdrawn_at?: string | null
        }
        Update: {
          byte_size?: number | null
          content_sha256?: string
          extraction_method?: string | null
          full_text?: string | null
          id?: string
          licence?: string
          location_id?: string
          page_count?: number | null
          paper_id?: string
          retrieved_at?: string
          storage_path?: string
          version?: string
          withdrawn_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "paper_files_licence_fkey"
            columns: ["licence"]
            isOneToOne: false
            referencedRelation: "paper_licences"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "paper_files_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "paper_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "paper_files_paper_id_fkey"
            columns: ["paper_id"]
            isOneToOne: false
            referencedRelation: "papers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "paper_files_paper_id_fkey"
            columns: ["paper_id"]
            isOneToOne: false
            referencedRelation: "v_minute_papers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "paper_files_paper_id_fkey"
            columns: ["paper_id"]
            isOneToOne: false
            referencedRelation: "v_paper_review_queue"
            referencedColumns: ["id"]
          },
        ]
      }
      paper_licences: {
        Row: {
          allows_adaptation: boolean
          code: string
          decided_at: string | null
          decided_by: string | null
          name: string
          notes: string | null
          rehost_in_paid_product: boolean
          requires_attribution: boolean
          url: string | null
        }
        ComputedFields: never
        Insert: {
          allows_adaptation?: boolean
          code: string
          decided_at?: string | null
          decided_by?: string | null
          name: string
          notes?: string | null
          rehost_in_paid_product?: boolean
          requires_attribution?: boolean
          url?: string | null
        }
        Update: {
          allows_adaptation?: boolean
          code?: string
          decided_at?: string | null
          decided_by?: string | null
          name?: string
          notes?: string | null
          rehost_in_paid_product?: boolean
          requires_attribution?: boolean
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "paper_licences_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      paper_locations: {
        Row: {
          doi: string | null
          host_type: string
          id: string
          is_oa: boolean
          landing_url: string | null
          last_checked_at: string
          licence: string | null
          oa_status: string | null
          paper_id: string
          pdf_url: string | null
          reported_by: string
          source_name: string | null
          verified_at_host: boolean
          version: string | null
        }
        ComputedFields: never
        Insert: {
          doi?: string | null
          host_type: string
          id?: string
          is_oa?: boolean
          landing_url?: string | null
          last_checked_at?: string
          licence?: string | null
          oa_status?: string | null
          paper_id: string
          pdf_url?: string | null
          reported_by: string
          source_name?: string | null
          verified_at_host?: boolean
          version?: string | null
        }
        Update: {
          doi?: string | null
          host_type?: string
          id?: string
          is_oa?: boolean
          landing_url?: string | null
          last_checked_at?: string
          licence?: string | null
          oa_status?: string | null
          paper_id?: string
          pdf_url?: string | null
          reported_by?: string
          source_name?: string | null
          verified_at_host?: boolean
          version?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "paper_locations_licence_fkey"
            columns: ["licence"]
            isOneToOne: false
            referencedRelation: "paper_licences"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "paper_locations_paper_id_fkey"
            columns: ["paper_id"]
            isOneToOne: false
            referencedRelation: "papers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "paper_locations_paper_id_fkey"
            columns: ["paper_id"]
            isOneToOne: false
            referencedRelation: "v_minute_papers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "paper_locations_paper_id_fkey"
            columns: ["paper_id"]
            isOneToOne: false
            referencedRelation: "v_paper_review_queue"
            referencedColumns: ["id"]
          },
        ]
      }
      paper_relations: {
        Row: {
          from_paper_id: string
          relation: string
          source: string
          to_paper_id: string
        }
        ComputedFields: never
        Insert: {
          from_paper_id: string
          relation: string
          source: string
          to_paper_id: string
        }
        Update: {
          from_paper_id?: string
          relation?: string
          source?: string
          to_paper_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "paper_relations_from_paper_id_fkey"
            columns: ["from_paper_id"]
            isOneToOne: false
            referencedRelation: "papers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "paper_relations_from_paper_id_fkey"
            columns: ["from_paper_id"]
            isOneToOne: false
            referencedRelation: "v_minute_papers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "paper_relations_from_paper_id_fkey"
            columns: ["from_paper_id"]
            isOneToOne: false
            referencedRelation: "v_paper_review_queue"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "paper_relations_to_paper_id_fkey"
            columns: ["to_paper_id"]
            isOneToOne: false
            referencedRelation: "papers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "paper_relations_to_paper_id_fkey"
            columns: ["to_paper_id"]
            isOneToOne: false
            referencedRelation: "v_minute_papers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "paper_relations_to_paper_id_fkey"
            columns: ["to_paper_id"]
            isOneToOne: false
            referencedRelation: "v_paper_review_queue"
            referencedColumns: ["id"]
          },
        ]
      }
      paper_venues: {
        Row: {
          created_at: string
          feed_url: string | null
          first_seen_at: string
          homepage_url: string | null
          id: string
          is_in_doaj: boolean | null
          issn_l: string | null
          issns: string[] | null
          name: string
          openalex_source_id: string | null
          publisher: string | null
          reputation: string
          reputation_notes: string | null
          updated_at: string
          venue_type: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          feed_url?: string | null
          first_seen_at?: string
          homepage_url?: string | null
          id?: string
          is_in_doaj?: boolean | null
          issn_l?: string | null
          issns?: string[] | null
          name: string
          openalex_source_id?: string | null
          publisher?: string | null
          reputation?: string
          reputation_notes?: string | null
          updated_at?: string
          venue_type: string
        }
        Update: {
          created_at?: string
          feed_url?: string | null
          first_seen_at?: string
          homepage_url?: string | null
          id?: string
          is_in_doaj?: boolean | null
          issn_l?: string | null
          issns?: string[] | null
          name?: string
          openalex_source_id?: string | null
          publisher?: string | null
          reputation?: string
          reputation_notes?: string | null
          updated_at?: string
          venue_type?: string
        }
        Relationships: []
      }
      paper_watches: {
        Row: {
          config: NonNullable<Json>
          created_at: string
          high_water: string | null
          hits_total: number
          id: string
          is_active: boolean
          last_run_at: string | null
          name: string
          promoted_total: number
          watch_type: string
        }
        ComputedFields: never
        Insert: {
          config: NonNullable<Json>
          created_at?: string
          high_water?: string | null
          hits_total?: number
          id?: string
          is_active?: boolean
          last_run_at?: string | null
          name: string
          promoted_total?: number
          watch_type: string
        }
        Update: {
          config?: NonNullable<Json>
          created_at?: string
          high_water?: string | null
          hits_total?: number
          id?: string
          is_active?: boolean
          last_run_at?: string | null
          name?: string
          promoted_total?: number
          watch_type?: string
        }
        Relationships: []
      }
      papers: {
        Row: {
          access_tier: string
          arxiv_id: string | null
          best_licence: string | null
          best_oa_url: string | null
          cited_by_count: number | null
          cited_by_count_at: string | null
          conflict_disclosure: string | null
          created_at: string
          curator_note: string | null
          discovered_via: string | null
          doi: string | null
          funders: NonNullable<Json>
          handle: string | null
          id: string
          is_retracted: boolean
          issue: string | null
          language: string | null
          lex_notes: string | null
          lex_reviewed_at: string | null
          lex_reviewed_by: string | null
          openalex_id: string | null
          pages: string | null
          peer_review_basis: string | null
          peer_review_status: string
          publication_date: string | null
          publication_year: number | null
          published_at: string | null
          relevance_basis: NonNullable<Json>
          relevance_tier: string
          slug: string | null
          source_url: string | null
          status: string
          summary: Json | null
          summary_plain: string | null
          title: string
          topics: string[]
          updated_at: string
          venue_id: string | null
          volume: string | null
          work_type: string | null
        }
        ComputedFields: never
        Insert: {
          access_tier?: string
          arxiv_id?: string | null
          best_licence?: string | null
          best_oa_url?: string | null
          cited_by_count?: number | null
          cited_by_count_at?: string | null
          conflict_disclosure?: string | null
          created_at?: string
          curator_note?: string | null
          discovered_via?: string | null
          doi?: string | null
          funders?: NonNullable<Json>
          handle?: string | null
          id?: string
          is_retracted?: boolean
          issue?: string | null
          language?: string | null
          lex_notes?: string | null
          lex_reviewed_at?: string | null
          lex_reviewed_by?: string | null
          openalex_id?: string | null
          pages?: string | null
          peer_review_basis?: string | null
          peer_review_status?: string
          publication_date?: string | null
          publication_year?: number | null
          published_at?: string | null
          relevance_basis?: NonNullable<Json>
          relevance_tier?: string
          slug?: string | null
          source_url?: string | null
          status?: string
          summary?: Json | null
          summary_plain?: string | null
          title: string
          topics?: string[]
          updated_at?: string
          venue_id?: string | null
          volume?: string | null
          work_type?: string | null
        }
        Update: {
          access_tier?: string
          arxiv_id?: string | null
          best_licence?: string | null
          best_oa_url?: string | null
          cited_by_count?: number | null
          cited_by_count_at?: string | null
          conflict_disclosure?: string | null
          created_at?: string
          curator_note?: string | null
          discovered_via?: string | null
          doi?: string | null
          funders?: NonNullable<Json>
          handle?: string | null
          id?: string
          is_retracted?: boolean
          issue?: string | null
          language?: string | null
          lex_notes?: string | null
          lex_reviewed_at?: string | null
          lex_reviewed_by?: string | null
          openalex_id?: string | null
          pages?: string | null
          peer_review_basis?: string | null
          peer_review_status?: string
          publication_date?: string | null
          publication_year?: number | null
          published_at?: string | null
          relevance_basis?: NonNullable<Json>
          relevance_tier?: string
          slug?: string | null
          source_url?: string | null
          status?: string
          summary?: Json | null
          summary_plain?: string | null
          title?: string
          topics?: string[]
          updated_at?: string
          venue_id?: string | null
          volume?: string | null
          work_type?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "papers_best_licence_fkey"
            columns: ["best_licence"]
            isOneToOne: false
            referencedRelation: "paper_licences"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "papers_discovered_via_fkey"
            columns: ["discovered_via"]
            isOneToOne: false
            referencedRelation: "paper_watches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "papers_lex_reviewed_by_fkey"
            columns: ["lex_reviewed_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "papers_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "paper_venues"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "papers_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "v_new_venues"
            referencedColumns: ["id"]
          },
        ]
      }
      paywalled_domains: {
        Row: {
          created_at: string
          created_by: string | null
          domain: string
          id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          domain: string
          id?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          domain?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "paywalled_domains_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      personas: {
        Row: {
          created_at: string
          created_by: string | null
          estimated_aum: string | null
          id: string
          market_segment: Database["public"]["Enums"]["persona_market_segment"]
          name: string
          notes: string | null
          objection_bank: string[]
          psychographic_profile: Json | null
          slug: string
          sophistication_level: Database["public"]["Enums"]["persona_sophistication_level"]
          strategic_constraints: Json | null
          success_signals: Json | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          estimated_aum?: string | null
          id?: string
          market_segment: Database["public"]["Enums"]["persona_market_segment"]
          name: string
          notes?: string | null
          objection_bank?: string[]
          psychographic_profile?: Json | null
          slug?: string
          sophistication_level?: Database["public"]["Enums"]["persona_sophistication_level"]
          strategic_constraints?: Json | null
          success_signals?: Json | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          estimated_aum?: string | null
          id?: string
          market_segment?: Database["public"]["Enums"]["persona_market_segment"]
          name?: string
          notes?: string | null
          objection_bank?: string[]
          psychographic_profile?: Json | null
          slug?: string
          sophistication_level?: Database["public"]["Enums"]["persona_sophistication_level"]
          strategic_constraints?: Json | null
          success_signals?: Json | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "personas_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_capabilities: {
        Row: {
          agent_name: string
          capability: string
          created_at: string
          id: string
          notes: string | null
          phase: string | null
          status: string
          tools_required: string[] | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agent_name: string
          capability: string
          created_at?: string
          id?: string
          notes?: string | null
          phase?: string | null
          status?: string
          tools_required?: string[] | null
          updated_at?: string
        }
        Update: {
          agent_name?: string
          capability?: string
          created_at?: string
          id?: string
          notes?: string | null
          phase?: string | null
          status?: string
          tools_required?: string[] | null
          updated_at?: string
        }
        Relationships: []
      }
      platform_files: {
        Row: {
          bucket: string
          byte_size: number | null
          created_at: string
          id: string
          is_public: boolean
          mime_type: string
          name: string
          org_id: string
          original_filename: string
          storage_path: string
          tags: string[]
          updated_at: string
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          bucket?: string
          byte_size?: number | null
          created_at?: string
          id?: string
          is_public?: boolean
          mime_type: string
          name: string
          org_id?: string
          original_filename: string
          storage_path: string
          tags?: string[]
          updated_at?: string
          uploaded_by?: string | null
        }
        Update: {
          bucket?: string
          byte_size?: number | null
          created_at?: string
          id?: string
          is_public?: boolean
          mime_type?: string
          name?: string
          org_id?: string
          original_filename?: string
          storage_path?: string
          tags?: string[]
          updated_at?: string
          uploaded_by?: string | null
        }
        Relationships: []
      }
      platform_specs: {
        Row: {
          hashtag_guidance: string | null
          id: string
          image_specs: NonNullable<Json>
          max_chars: number
          max_images_per_post: number | null
          max_thread_segments: number | null
          notes: string | null
          platform: string
          premium_max_chars: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          hashtag_guidance?: string | null
          id?: string
          image_specs?: NonNullable<Json>
          max_chars: number
          max_images_per_post?: number | null
          max_thread_segments?: number | null
          notes?: string | null
          platform: string
          premium_max_chars?: number | null
          updated_at?: string
        }
        Update: {
          hashtag_guidance?: string | null
          id?: string
          image_specs?: NonNullable<Json>
          max_chars?: number
          max_images_per_post?: number | null
          max_thread_segments?: number | null
          notes?: string | null
          platform?: string
          premium_max_chars?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      podcast_collection_items: {
        Row: {
          collection_id: string
          created_at: string
          episode_id: string
          id: string
          position: number
        }
        ComputedFields: never
        Insert: {
          collection_id: string
          created_at?: string
          episode_id: string
          id?: string
          position?: number
        }
        Update: {
          collection_id?: string
          created_at?: string
          episode_id?: string
          id?: string
          position?: number
        }
        Relationships: [
          {
            foreignKeyName: "podcast_collection_items_collection_id_fkey"
            columns: ["collection_id"]
            isOneToOne: false
            referencedRelation: "podcast_collections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "podcast_collection_items_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "podcast_episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "podcast_collection_items_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "v_episode_library"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "podcast_collection_items_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "v_episodes_awaiting_action"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "podcast_collection_items_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "v_podcast_ingestion_status"
            referencedColumns: ["id"]
          },
        ]
      }
      podcast_collections: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          intro: string | null
          slug: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          intro?: string | null
          slug?: string
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          intro?: string | null
          slug?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      podcast_episodes: {
        Row: {
          audio_mime_type: string | null
          audio_url: string | null
          category: string | null
          chapters: NonNullable<Json>
          created_at: string
          created_by: string | null
          curator_note: string | null
          deepgram_request_id: string | null
          description: string | null
          duration_seconds: number | null
          embedded_at: string | null
          episode_number: number | null
          episode_summary: string | null
          episode_url: string | null
          fts: unknown
          guid: string
          has_timestamps: boolean
          id: string
          image_url: string | null
          ingestion_origin: string
          key_takeaways: NonNullable<Json>
          mentioned_entities: NonNullable<Json>
          pending_action: string | null
          published_at: string | null
          relevance_metadata: Json | null
          relevance_score: number | null
          season: number | null
          slug: string
          source_id: string | null
          summary_approved_at: string | null
          summary_approved_by: string | null
          summary_generated_at: string | null
          summary_lex_verdict: Json | null
          summary_status: string
          title: string
          topic_tags: string[]
          transcript_error: string | null
          transcript_fetched_at: string | null
          transcript_format: string | null
          transcript_lang: string | null
          transcript_raw_url: string | null
          transcript_source: string | null
          transcript_status: string
          transcript_text: string | null
          updated_at: string
          youtube_url: string | null
        }
        ComputedFields: never
        Insert: {
          audio_mime_type?: string | null
          audio_url?: string | null
          category?: string | null
          chapters?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          curator_note?: string | null
          deepgram_request_id?: string | null
          description?: string | null
          duration_seconds?: number | null
          embedded_at?: string | null
          episode_number?: number | null
          episode_summary?: string | null
          episode_url?: string | null
          fts?: never
          guid: string
          has_timestamps?: boolean
          id?: string
          image_url?: string | null
          ingestion_origin?: string
          key_takeaways?: NonNullable<Json>
          mentioned_entities?: NonNullable<Json>
          pending_action?: string | null
          published_at?: string | null
          relevance_metadata?: Json | null
          relevance_score?: number | null
          season?: number | null
          slug?: string
          source_id?: string | null
          summary_approved_at?: string | null
          summary_approved_by?: string | null
          summary_generated_at?: string | null
          summary_lex_verdict?: Json | null
          summary_status?: string
          title: string
          topic_tags?: string[]
          transcript_error?: string | null
          transcript_fetched_at?: string | null
          transcript_format?: string | null
          transcript_lang?: string | null
          transcript_raw_url?: string | null
          transcript_source?: string | null
          transcript_status?: string
          transcript_text?: string | null
          updated_at?: string
          youtube_url?: string | null
        }
        Update: {
          audio_mime_type?: string | null
          audio_url?: string | null
          category?: string | null
          chapters?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          curator_note?: string | null
          deepgram_request_id?: string | null
          description?: string | null
          duration_seconds?: number | null
          embedded_at?: string | null
          episode_number?: number | null
          episode_summary?: string | null
          episode_url?: string | null
          fts?: never
          guid?: string
          has_timestamps?: boolean
          id?: string
          image_url?: string | null
          ingestion_origin?: string
          key_takeaways?: NonNullable<Json>
          mentioned_entities?: NonNullable<Json>
          pending_action?: string | null
          published_at?: string | null
          relevance_metadata?: Json | null
          relevance_score?: number | null
          season?: number | null
          slug?: string
          source_id?: string | null
          summary_approved_at?: string | null
          summary_approved_by?: string | null
          summary_generated_at?: string | null
          summary_lex_verdict?: Json | null
          summary_status?: string
          title?: string
          topic_tags?: string[]
          transcript_error?: string | null
          transcript_fetched_at?: string | null
          transcript_format?: string | null
          transcript_lang?: string | null
          transcript_raw_url?: string | null
          transcript_source?: string | null
          transcript_status?: string
          transcript_text?: string | null
          updated_at?: string
          youtube_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "podcast_episodes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "podcast_episodes_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "news_sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "podcast_episodes_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "v_report_watch_health"
            referencedColumns: ["source_id"]
          },
          {
            foreignKeyName: "podcast_episodes_summary_approved_by_fkey"
            columns: ["summary_approved_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      podcast_transcript_utterances: {
        Row: {
          created_at: string
          episode_id: string
          speaker_map: NonNullable<Json>
          timing: string
          updated_at: string
          utterances: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          episode_id: string
          speaker_map?: NonNullable<Json>
          timing: string
          updated_at?: string
          utterances: NonNullable<Json>
        }
        Update: {
          created_at?: string
          episode_id?: string
          speaker_map?: NonNullable<Json>
          timing?: string
          updated_at?: string
          utterances?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "podcast_transcript_utterances_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "podcast_episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "podcast_transcript_utterances_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "v_episode_library"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "podcast_transcript_utterances_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "v_episodes_awaiting_action"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "podcast_transcript_utterances_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "v_podcast_ingestion_status"
            referencedColumns: ["id"]
          },
        ]
      }
      post_metrics: {
        Row: {
          clicks: number | null
          comments: number | null
          content_item_id: string
          extra: NonNullable<Json>
          id: string
          impressions: number | null
          platform: string | null
          reactions: number | null
          recorded_at: string
          recorded_by: string | null
          reposts: number | null
        }
        ComputedFields: never
        Insert: {
          clicks?: number | null
          comments?: number | null
          content_item_id: string
          extra?: NonNullable<Json>
          id?: string
          impressions?: number | null
          platform?: string | null
          reactions?: number | null
          recorded_at?: string
          recorded_by?: string | null
          reposts?: number | null
        }
        Update: {
          clicks?: number | null
          comments?: number | null
          content_item_id?: string
          extra?: NonNullable<Json>
          id?: string
          impressions?: number | null
          platform?: string | null
          reactions?: number | null
          recorded_at?: string
          recorded_by?: string | null
          reposts?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "post_metrics_content_item_id_fkey"
            columns: ["content_item_id"]
            isOneToOne: true
            referencedRelation: "content_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_metrics_content_item_id_fkey"
            columns: ["content_item_id"]
            isOneToOne: true
            referencedRelation: "v_campaign_matrix"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_metrics_content_item_id_fkey"
            columns: ["content_item_id"]
            isOneToOne: true
            referencedRelation: "v_ready_to_post"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_metrics_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      prepare_generations: {
        Row: {
          account_id: string
          artefact_type: string
          client_user_id: string | null
          event: string
          fact_snapshot: NonNullable<Json>
          generated_at: string
          id: string
          template_id: string
          template_version: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          artefact_type: string
          client_user_id?: string | null
          event?: string
          fact_snapshot?: NonNullable<Json>
          generated_at?: string
          id?: string
          template_id: string
          template_version: string
        }
        Update: {
          account_id?: string
          artefact_type?: string
          client_user_id?: string | null
          event?: string
          fact_snapshot?: NonNullable<Json>
          generated_at?: string
          id?: string
          template_id?: string
          template_version?: string
        }
        Relationships: [
          {
            foreignKeyName: "prepare_generations_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "client_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prepare_generations_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "v_client_subscriptions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prepare_generations_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "v_client_usage"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "prepare_generations_client_user_id_fkey"
            columns: ["client_user_id"]
            isOneToOne: false
            referencedRelation: "client_users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prepare_generations_client_user_id_fkey"
            columns: ["client_user_id"]
            isOneToOne: false
            referencedRelation: "v_client_usage"
            referencedColumns: ["client_user_id"]
          },
          {
            foreignKeyName: "prepare_generations_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "prepare_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prepare_generations_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "v_prepare_template_reviews"
            referencedColumns: ["id"]
          },
        ]
      }
      prepare_templates: {
        Row: {
          artefact_type: string
          body: string
          client_type: string
          created_at: string
          created_by: string | null
          facts_required: string[]
          id: string
          lex_notes: string | null
          lex_reviewed_at: string | null
          lex_reviewed_by: string | null
          notes: string | null
          regulatory_references: string[] | null
          review_due_date: string | null
          slug: string
          status: string
          title: string
          updated_at: string
          version: string
        }
        ComputedFields: never
        Insert: {
          artefact_type: string
          body: string
          client_type: string
          created_at?: string
          created_by?: string | null
          facts_required?: string[]
          id?: string
          lex_notes?: string | null
          lex_reviewed_at?: string | null
          lex_reviewed_by?: string | null
          notes?: string | null
          regulatory_references?: string[] | null
          review_due_date?: string | null
          slug: string
          status?: string
          title: string
          updated_at?: string
          version: string
        }
        Update: {
          artefact_type?: string
          body?: string
          client_type?: string
          created_at?: string
          created_by?: string | null
          facts_required?: string[]
          id?: string
          lex_notes?: string | null
          lex_reviewed_at?: string | null
          lex_reviewed_by?: string | null
          notes?: string | null
          regulatory_references?: string[] | null
          review_due_date?: string | null
          slug?: string
          status?: string
          title?: string
          updated_at?: string
          version?: string
        }
        Relationships: [
          {
            foreignKeyName: "prepare_templates_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prepare_templates_lex_reviewed_by_fkey"
            columns: ["lex_reviewed_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      product_images: {
        Row: {
          alt_text: string | null
          byte_size: number | null
          created_at: string
          created_by: string | null
          filename: string | null
          focal_x: number
          focal_y: number
          height: number | null
          id: string
          mime_type: string | null
          product_service_id: string
          sort_order: number
          storage_path: string
          updated_at: string
          width: number | null
        }
        ComputedFields: never
        Insert: {
          alt_text?: string | null
          byte_size?: number | null
          created_at?: string
          created_by?: string | null
          filename?: string | null
          focal_x?: number
          focal_y?: number
          height?: number | null
          id?: string
          mime_type?: string | null
          product_service_id: string
          sort_order?: number
          storage_path: string
          updated_at?: string
          width?: number | null
        }
        Update: {
          alt_text?: string | null
          byte_size?: number | null
          created_at?: string
          created_by?: string | null
          filename?: string | null
          focal_x?: number
          focal_y?: number
          height?: number | null
          id?: string
          mime_type?: string | null
          product_service_id?: string
          sort_order?: number
          storage_path?: string
          updated_at?: string
          width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "product_images_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_images_product_service_id_fkey"
            columns: ["product_service_id"]
            isOneToOne: false
            referencedRelation: "products_services"
            referencedColumns: ["id"]
          },
        ]
      }
      product_key_contacts: {
        Row: {
          contact_id: string
          created_at: string
          id: string
          product_service_id: string
          role: string | null
        }
        ComputedFields: never
        Insert: {
          contact_id: string
          created_at?: string
          id?: string
          product_service_id: string
          role?: string | null
        }
        Update: {
          contact_id?: string
          created_at?: string
          id?: string
          product_service_id?: string
          role?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "product_key_contacts_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_key_contacts_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "v_contacts_overview"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_key_contacts_product_service_id_fkey"
            columns: ["product_service_id"]
            isOneToOne: false
            referencedRelation: "products_services"
            referencedColumns: ["id"]
          },
        ]
      }
      product_referral_agreements: {
        Row: {
          active: boolean
          agreement_type: string | null
          counterparty_name: string | null
          created_at: string
          fee_structure: string | null
          id: string
          notes: string | null
          percentage: number | null
          product_service_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          agreement_type?: string | null
          counterparty_name?: string | null
          created_at?: string
          fee_structure?: string | null
          id?: string
          notes?: string | null
          percentage?: number | null
          product_service_id: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          agreement_type?: string | null
          counterparty_name?: string | null
          created_at?: string
          fee_structure?: string | null
          id?: string
          notes?: string | null
          percentage?: number | null
          product_service_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_referral_agreements_product_service_id_fkey"
            columns: ["product_service_id"]
            isOneToOne: false
            referencedRelation: "products_services"
            referencedColumns: ["id"]
          },
        ]
      }
      products_services: {
        Row: {
          australian_owned: boolean
          business_name: string | null
          category: string | null
          classified_at: string | null
          classified_by: string | null
          company_id: string | null
          created_at: string
          created_by: string | null
          description: string | null
          featured_image_id: string | null
          id: string
          is_financial_product: boolean | null
          key_relationship_id: string | null
          logo_url: string | null
          name: string
          product_classification_note: string | null
          product_image_url: string | null
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          australian_owned?: boolean
          business_name?: string | null
          category?: string | null
          classified_at?: string | null
          classified_by?: string | null
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          featured_image_id?: string | null
          id?: string
          is_financial_product?: boolean | null
          key_relationship_id?: string | null
          logo_url?: string | null
          name: string
          product_classification_note?: string | null
          product_image_url?: string | null
          slug?: string
          updated_at?: string
        }
        Update: {
          australian_owned?: boolean
          business_name?: string | null
          category?: string | null
          classified_at?: string | null
          classified_by?: string | null
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          featured_image_id?: string | null
          id?: string
          is_financial_product?: boolean | null
          key_relationship_id?: string | null
          logo_url?: string | null
          name?: string
          product_classification_note?: string | null
          product_image_url?: string | null
          slug?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "products_services_classified_by_fkey"
            columns: ["classified_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_services_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_services_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_services_featured_image_fkey"
            columns: ["featured_image_id", "id"]
            isOneToOne: false
            referencedRelation: "product_images"
            referencedColumns: ["id", "product_service_id"]
          },
          {
            foreignKeyName: "products_services_key_relationship_id_fkey"
            columns: ["key_relationship_id"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      projects: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          name: string
          priority: string | null
          related_company_id: string | null
          slug: string
          status: string
          target_date: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          name: string
          priority?: string | null
          related_company_id?: string | null
          slug?: string
          status?: string
          target_date?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          name?: string
          priority?: string | null
          related_company_id?: string | null
          slug?: string
          status?: string
          target_date?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "projects_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "projects_related_company_id_fkey"
            columns: ["related_company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      publisher_domains: {
        Row: {
          created_at: string
          host: string
          publisher_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          host: string
          publisher_id: string
        }
        Update: {
          created_at?: string
          host?: string
          publisher_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "publisher_domains_publisher_id_fkey"
            columns: ["publisher_id"]
            isOneToOne: false
            referencedRelation: "publishers"
            referencedColumns: ["id"]
          },
        ]
      }
      publishers: {
        Row: {
          created_at: string
          decided_at: string
          decided_by: string | null
          id: string
          ignore_reason: string | null
          name: string
          notes: string | null
          redistribution_default: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decided_at?: string
          decided_by?: string | null
          id?: string
          ignore_reason?: string | null
          name: string
          notes?: string | null
          redistribution_default?: string
          status: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          decided_at?: string
          decided_by?: string | null
          id?: string
          ignore_reason?: string | null
          name?: string
          notes?: string | null
          redistribution_default?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "publishers_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      reminders: {
        Row: {
          assigned_to: string | null
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          related_contact_id: string | null
          related_task_id: string | null
          remind_at: string
          source: string | null
          status: string
          title: string
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          related_contact_id?: string | null
          related_task_id?: string | null
          remind_at: string
          source?: string | null
          status?: string
          title: string
        }
        Update: {
          assigned_to?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          related_contact_id?: string | null
          related_task_id?: string | null
          remind_at?: string
          source?: string | null
          status?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "reminders_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reminders_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reminders_related_contact_id_fkey"
            columns: ["related_contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reminders_related_contact_id_fkey"
            columns: ["related_contact_id"]
            isOneToOne: false
            referencedRelation: "v_contacts_overview"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reminders_related_task_id_fkey"
            columns: ["related_task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reminders_related_task_id_fkey"
            columns: ["related_task_id"]
            isOneToOne: false
            referencedRelation: "v_open_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      report_candidates: {
        Row: {
          attempts: number
          content_length: number | null
          content_type: string | null
          created_at: string
          discovery_method: string
          etag: string | null
          first_seen_at: string
          http_status: number | null
          id: string
          last_attempt_at: string | null
          last_error: string | null
          last_modified: string | null
          last_seen_at: string
          published_at_hint: string | null
          raw_url: string
          report_id: string | null
          research_document_id: string | null
          skip_reason: string | null
          source_id: string
          status: string
          title_hint: string | null
          updated_at: string
          url: string
          url_hash: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          content_length?: number | null
          content_type?: string | null
          created_at?: string
          discovery_method: string
          etag?: string | null
          first_seen_at?: string
          http_status?: number | null
          id?: string
          last_attempt_at?: string | null
          last_error?: string | null
          last_modified?: string | null
          last_seen_at?: string
          published_at_hint?: string | null
          raw_url: string
          report_id?: string | null
          research_document_id?: string | null
          skip_reason?: string | null
          source_id: string
          status?: string
          title_hint?: string | null
          updated_at?: string
          url: string
          url_hash: string
        }
        Update: {
          attempts?: number
          content_length?: number | null
          content_type?: string | null
          created_at?: string
          discovery_method?: string
          etag?: string | null
          first_seen_at?: string
          http_status?: number | null
          id?: string
          last_attempt_at?: string | null
          last_error?: string | null
          last_modified?: string | null
          last_seen_at?: string
          published_at_hint?: string | null
          raw_url?: string
          report_id?: string | null
          research_document_id?: string | null
          skip_reason?: string | null
          source_id?: string
          status?: string
          title_hint?: string | null
          updated_at?: string
          url?: string
          url_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "report_candidates_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "reports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "report_candidates_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "v_recent_reports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "report_candidates_research_document_id_fkey"
            columns: ["research_document_id"]
            isOneToOne: false
            referencedRelation: "research_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "report_candidates_research_document_id_fkey"
            columns: ["research_document_id"]
            isOneToOne: false
            referencedRelation: "v_company_facts"
            referencedColumns: ["source_document_id"]
          },
          {
            foreignKeyName: "report_candidates_research_document_id_fkey"
            columns: ["research_document_id"]
            isOneToOne: false
            referencedRelation: "v_company_position"
            referencedColumns: ["source_document_id"]
          },
          {
            foreignKeyName: "report_candidates_research_document_id_fkey"
            columns: ["research_document_id"]
            isOneToOne: false
            referencedRelation: "v_research_absences"
            referencedColumns: ["source_document_id"]
          },
          {
            foreignKeyName: "report_candidates_research_document_id_fkey"
            columns: ["research_document_id"]
            isOneToOne: false
            referencedRelation: "v_research_ledger"
            referencedColumns: ["source_document_id"]
          },
          {
            foreignKeyName: "report_candidates_research_document_id_fkey"
            columns: ["research_document_id"]
            isOneToOne: false
            referencedRelation: "v_research_publishable"
            referencedColumns: ["source_document_id"]
          },
          {
            foreignKeyName: "report_candidates_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "news_sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "report_candidates_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "v_report_watch_health"
            referencedColumns: ["source_id"]
          },
        ]
      }
      report_segments: {
        Row: {
          content: string
          created_at: string
          embedding: string | null
          heading_path: string | null
          id: string
          page_number: number | null
          report_id: string
          segment_index: number
          token_count: number | null
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          embedding?: string | null
          heading_path?: string | null
          id?: string
          page_number?: number | null
          report_id: string
          segment_index: number
          token_count?: number | null
        }
        Update: {
          content?: string
          created_at?: string
          embedding?: string | null
          heading_path?: string | null
          id?: string
          page_number?: number | null
          report_id?: string
          segment_index?: number
          token_count?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "report_segments_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "reports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "report_segments_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "v_recent_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      reports: {
        Row: {
          body: string | null
          candidate_id: string | null
          canonical_url: string | null
          content_hash: string
          created_at: string
          created_by: string | null
          curator_note: string | null
          extraction_method: string | null
          extraction_metrics: NonNullable<Json>
          extraction_quality: string | null
          file_format: string
          file_name: string | null
          file_size_bytes: number | null
          id: string
          licence_notes: string | null
          news_item_id: string | null
          ocr_used: boolean
          page_count: number | null
          published_at: string | null
          published_at_source: string | null
          publisher: string | null
          redistribution: string
          report_type: string
          revision_of_report_id: string | null
          source_id: string | null
          source_url: string
          status: string
          storage_path: string | null
          superseded_at: string | null
          tags: string[]
          title: string
          updated_at: string
          word_count: number | null
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          candidate_id?: string | null
          canonical_url?: string | null
          content_hash: string
          created_at?: string
          created_by?: string | null
          curator_note?: string | null
          extraction_method?: string | null
          extraction_metrics?: NonNullable<Json>
          extraction_quality?: string | null
          file_format: string
          file_name?: string | null
          file_size_bytes?: number | null
          id?: string
          licence_notes?: string | null
          news_item_id?: string | null
          ocr_used?: boolean
          page_count?: number | null
          published_at?: string | null
          published_at_source?: string | null
          publisher?: string | null
          redistribution?: string
          report_type?: string
          revision_of_report_id?: string | null
          source_id?: string | null
          source_url: string
          status?: string
          storage_path?: string | null
          superseded_at?: string | null
          tags?: string[]
          title: string
          updated_at?: string
          word_count?: number | null
        }
        Update: {
          body?: string | null
          candidate_id?: string | null
          canonical_url?: string | null
          content_hash?: string
          created_at?: string
          created_by?: string | null
          curator_note?: string | null
          extraction_method?: string | null
          extraction_metrics?: NonNullable<Json>
          extraction_quality?: string | null
          file_format?: string
          file_name?: string | null
          file_size_bytes?: number | null
          id?: string
          licence_notes?: string | null
          news_item_id?: string | null
          ocr_used?: boolean
          page_count?: number | null
          published_at?: string | null
          published_at_source?: string | null
          publisher?: string | null
          redistribution?: string
          report_type?: string
          revision_of_report_id?: string | null
          source_id?: string | null
          source_url?: string
          status?: string
          storage_path?: string | null
          superseded_at?: string | null
          tags?: string[]
          title?: string
          updated_at?: string
          word_count?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "reports_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: false
            referencedRelation: "report_candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reports_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reports_news_item_id_fkey"
            columns: ["news_item_id"]
            isOneToOne: false
            referencedRelation: "news_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reports_revision_of_report_id_fkey"
            columns: ["revision_of_report_id"]
            isOneToOne: false
            referencedRelation: "reports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reports_revision_of_report_id_fkey"
            columns: ["revision_of_report_id"]
            isOneToOne: false
            referencedRelation: "v_recent_reports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reports_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "news_sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reports_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "v_report_watch_health"
            referencedColumns: ["source_id"]
          },
        ]
      }
      requirements: {
        Row: {
          acceptance_criteria: Json | null
          approved_by: string | null
          assumptions: string[] | null
          clarification_rounds: Json | null
          constraints: string[] | null
          created_at: string
          created_by_agent: string
          dependencies: Json | null
          description: string | null
          id: string
          out_of_scope: string[] | null
          project_id: string | null
          status: string
          task_id: string | null
          title: string
          updated_at: string
          user_stories: Json | null
        }
        ComputedFields: never
        Insert: {
          acceptance_criteria?: Json | null
          approved_by?: string | null
          assumptions?: string[] | null
          clarification_rounds?: Json | null
          constraints?: string[] | null
          created_at?: string
          created_by_agent?: string
          dependencies?: Json | null
          description?: string | null
          id?: string
          out_of_scope?: string[] | null
          project_id?: string | null
          status?: string
          task_id?: string | null
          title: string
          updated_at?: string
          user_stories?: Json | null
        }
        Update: {
          acceptance_criteria?: Json | null
          approved_by?: string | null
          assumptions?: string[] | null
          clarification_rounds?: Json | null
          constraints?: string[] | null
          created_at?: string
          created_by_agent?: string
          dependencies?: Json | null
          description?: string | null
          id?: string
          out_of_scope?: string[] | null
          project_id?: string | null
          status?: string
          task_id?: string | null
          title?: string
          updated_at?: string
          user_stories?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "requirements_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requirements_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requirements_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requirements_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "v_open_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      research_classifications: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          classification: string
          classified_at: string
          classified_by: string
          field_key: string
          id: string
          reason: string
          subject_id: string
          subject_table: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          classification?: string
          classified_at?: string
          classified_by?: string
          field_key: string
          id?: string
          reason: string
          subject_id: string
          subject_table: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          classification?: string
          classified_at?: string
          classified_by?: string
          field_key?: string
          id?: string
          reason?: string
          subject_id?: string
          subject_table?: string
        }
        Relationships: [
          {
            foreignKeyName: "research_classifications_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      research_companies: {
        Row: {
          changed_since_review: boolean | null
          client_cleared: boolean
          client_cleared_at: string | null
          client_cleared_by: string | null
          client_summary: string | null
          content_updated_at: string | null
          cost_basis_convention: string | null
          created_at: string
          created_by: string | null
          curator_notes: string | null
          exited_on: string | null
          expected_disclosure_cadence: string
          financial_year_end: string | null
          fiscal_calendar_type: string | null
          functional_currency: string | null
          funding_source: string | null
          holding_status: string | null
          id: string
          jurisdiction: string | null
          jurisdiction_basis: string | null
          last_verified_at: string | null
          ledger_absence_reason: string | null
          legal_name: string
          market_cap_band: string | null
          operational_hq: string | null
          presentation_currency: string | null
          primary_archetype: string
          reporting_standard: string | null
          review_state: string
          reviewed_at: string | null
          reviewed_by: string | null
          self_described_archetype: string | null
          slug: string
          tier: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          changed_since_review?: never
          client_cleared?: boolean
          client_cleared_at?: string | null
          client_cleared_by?: string | null
          client_summary?: string | null
          content_updated_at?: string | null
          cost_basis_convention?: string | null
          created_at?: string
          created_by?: string | null
          curator_notes?: string | null
          exited_on?: string | null
          expected_disclosure_cadence?: string
          financial_year_end?: string | null
          fiscal_calendar_type?: string | null
          functional_currency?: string | null
          funding_source?: string | null
          holding_status?: string | null
          id?: string
          jurisdiction?: string | null
          jurisdiction_basis?: string | null
          last_verified_at?: string | null
          ledger_absence_reason?: string | null
          legal_name: string
          market_cap_band?: string | null
          operational_hq?: string | null
          presentation_currency?: string | null
          primary_archetype: string
          reporting_standard?: string | null
          review_state?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          self_described_archetype?: string | null
          slug: string
          tier?: string
          updated_at?: string
        }
        Update: {
          changed_since_review?: never
          client_cleared?: boolean
          client_cleared_at?: string | null
          client_cleared_by?: string | null
          client_summary?: string | null
          content_updated_at?: string | null
          cost_basis_convention?: string | null
          created_at?: string
          created_by?: string | null
          curator_notes?: string | null
          exited_on?: string | null
          expected_disclosure_cadence?: string
          financial_year_end?: string | null
          fiscal_calendar_type?: string | null
          functional_currency?: string | null
          funding_source?: string | null
          holding_status?: string | null
          id?: string
          jurisdiction?: string | null
          jurisdiction_basis?: string | null
          last_verified_at?: string | null
          ledger_absence_reason?: string | null
          legal_name?: string
          market_cap_band?: string | null
          operational_hq?: string | null
          presentation_currency?: string | null
          primary_archetype?: string
          reporting_standard?: string | null
          review_state?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          self_described_archetype?: string | null
          slug?: string
          tier?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "research_companies_client_cleared_by_fkey"
            columns: ["client_cleared_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "research_companies_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "research_companies_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      research_company_facts: {
        Row: {
          as_of: string | null
          changed_since_review: boolean | null
          company_id: string
          content_updated_at: string | null
          created_at: string
          field_key: string
          id: string
          is_superseded: boolean
          label: string
          natural_key: string
          review_state: string
          reviewed_at: string | null
          reviewed_by: string | null
          source_document_id: string
          source_section_id: string | null
          superseded_by: string | null
          updated_at: string
          value: string
        }
        ComputedFields: never
        Insert: {
          as_of?: string | null
          changed_since_review?: never
          company_id: string
          content_updated_at?: string | null
          created_at?: string
          field_key: string
          id?: string
          is_superseded?: boolean
          label: string
          natural_key: string
          review_state?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          source_document_id: string
          source_section_id?: string | null
          superseded_by?: string | null
          updated_at?: string
          value: string
        }
        Update: {
          as_of?: string | null
          changed_since_review?: never
          company_id?: string
          content_updated_at?: string | null
          created_at?: string
          field_key?: string
          id?: string
          is_superseded?: boolean
          label?: string
          natural_key?: string
          review_state?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          source_document_id?: string
          source_section_id?: string | null
          superseded_by?: string | null
          updated_at?: string
          value?: string
        }
        Relationships: [
          {
            foreignKeyName: "research_company_facts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "research_companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "research_company_facts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "v_company_position"
            referencedColumns: ["company_id"]
          },
          {
            foreignKeyName: "research_company_facts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "v_research_freshness"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "research_company_facts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "v_research_review_queue"
            referencedColumns: ["company_id"]
          },
          {
            foreignKeyName: "research_company_facts_field_key_fkey"
            columns: ["field_key"]
            isOneToOne: false
            referencedRelation: "field_source_minimums"
            referencedColumns: ["field_key"]
          },
          {
            foreignKeyName: "research_company_facts_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "research_company_facts_source_document_id_fkey"
            columns: ["source_document_id"]
            isOneToOne: false
            referencedRelation: "research_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "research_company_facts_source_document_id_fkey"
            columns: ["source_document_id"]
            isOneToOne: false
            referencedRelation: "v_company_facts"
            referencedColumns: ["source_document_id"]
          },
          {
            foreignKeyName: "research_company_facts_source_document_id_fkey"
            columns: ["source_document_id"]
            isOneToOne: false
            referencedRelation: "v_company_position"
            referencedColumns: ["source_document_id"]
          },
          {
            foreignKeyName: "research_company_facts_source_document_id_fkey"
            columns: ["source_document_id"]
            isOneToOne: false
            referencedRelation: "v_research_absences"
            referencedColumns: ["source_document_id"]
          },
          {
            foreignKeyName: "research_company_facts_source_document_id_fkey"
            columns: ["source_document_id"]
            isOneToOne: false
            referencedRelation: "v_research_ledger"
            referencedColumns: ["source_document_id"]
          },
          {
            foreignKeyName: "research_company_facts_source_document_id_fkey"
            columns: ["source_document_id"]
            isOneToOne: false
            referencedRelation: "v_research_publishable"
            referencedColumns: ["source_document_id"]
          },
          {
            foreignKeyName: "research_company_facts_source_section_id_fkey"
            columns: ["source_section_id"]
            isOneToOne: false
            referencedRelation: "research_document_sections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "research_company_facts_superseded_by_fkey"
            columns: ["superseded_by"]
            isOneToOne: false
            referencedRelation: "research_company_facts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "research_company_facts_superseded_by_fkey"
            columns: ["superseded_by"]
            isOneToOne: false
            referencedRelation: "v_company_facts"
            referencedColumns: ["id"]
          },
        ]
      }
      research_document_sections: {
        Row: {
          created_at: string
          document_id: string
          filing_item: string
          id: string
          is_filed: boolean | null
          notes: string | null
          source_class: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          document_id: string
          filing_item: string
          id?: string
          is_filed?: boolean | null
          notes?: string | null
          source_class: string
        }
        Update: {
          created_at?: string
          document_id?: string
          filing_item?: string
          id?: string
          is_filed?: boolean | null
          notes?: string | null
          source_class?: string
        }
        Relationships: [
          {
            foreignKeyName: "research_document_sections_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "research_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "research_document_sections_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "v_company_facts"
            referencedColumns: ["source_document_id"]
          },
          {
            foreignKeyName: "research_document_sections_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "v_company_position"
            referencedColumns: ["source_document_id"]
          },
          {
            foreignKeyName: "research_document_sections_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "v_research_absences"
            referencedColumns: ["source_document_id"]
          },
          {
            foreignKeyName: "research_document_sections_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "v_research_ledger"
            referencedColumns: ["source_document_id"]
          },
          {
            foreignKeyName: "research_document_sections_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "v_research_publishable"
            referencedColumns: ["source_document_id"]
          },
          {
            foreignKeyName: "research_document_sections_source_class_fkey"
            columns: ["source_class"]
            isOneToOne: false
            referencedRelation: "source_classes"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "research_document_sections_source_class_fkey"
            columns: ["source_class"]
            isOneToOne: false
            referencedRelation: "v_company_facts"
            referencedColumns: ["source_class"]
          },
          {
            foreignKeyName: "research_document_sections_source_class_fkey"
            columns: ["source_class"]
            isOneToOne: false
            referencedRelation: "v_research_ledger"
            referencedColumns: ["source_class"]
          },
          {
            foreignKeyName: "research_document_sections_source_class_fkey"
            columns: ["source_class"]
            isOneToOne: false
            referencedRelation: "v_research_publishable"
            referencedColumns: ["source_class"]
          },
        ]
      }
      research_documents: {
        Row: {
          announcement_id: string | null
          company_id: string
          content_sha256: string | null
          created_at: string
          document_type: string
          filing_entity: string | null
          full_text: string | null
          id: string
          is_audited: boolean
          page_count: number | null
          pdf_url: string | null
          published_at: string | null
          resolution_status: string | null
          retrieval_error: string | null
          retrieved_at: string | null
          source_class: string
          title: string
          venue: string | null
        }
        ComputedFields: never
        Insert: {
          announcement_id?: string | null
          company_id: string
          content_sha256?: string | null
          created_at?: string
          document_type: string
          filing_entity?: string | null
          full_text?: string | null
          id?: string
          is_audited?: boolean
          page_count?: number | null
          pdf_url?: string | null
          published_at?: string | null
          resolution_status?: string | null
          retrieval_error?: string | null
          retrieved_at?: string | null
          source_class: string
          title: string
          venue?: string | null
        }
        Update: {
          announcement_id?: string | null
          company_id?: string
          content_sha256?: string | null
          created_at?: string
          document_type?: string
          filing_entity?: string | null
          full_text?: string | null
          id?: string
          is_audited?: boolean
          page_count?: number | null
          pdf_url?: string | null
          published_at?: string | null
          resolution_status?: string | null
          retrieval_error?: string | null
          retrieved_at?: string | null
          source_class?: string
          title?: string
          venue?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "research_documents_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "research_companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "research_documents_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "v_company_position"
            referencedColumns: ["company_id"]
          },
          {
            foreignKeyName: "research_documents_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "v_research_freshness"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "research_documents_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "v_research_review_queue"
            referencedColumns: ["company_id"]
          },
          {
            foreignKeyName: "research_documents_source_class_fkey"
            columns: ["source_class"]
            isOneToOne: false
            referencedRelation: "source_classes"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "research_documents_source_class_fkey"
            columns: ["source_class"]
            isOneToOne: false
            referencedRelation: "v_company_facts"
            referencedColumns: ["source_class"]
          },
          {
            foreignKeyName: "research_documents_source_class_fkey"
            columns: ["source_class"]
            isOneToOne: false
            referencedRelation: "v_research_ledger"
            referencedColumns: ["source_class"]
          },
          {
            foreignKeyName: "research_documents_source_class_fkey"
            columns: ["source_class"]
            isOneToOne: false
            referencedRelation: "v_research_publishable"
            referencedColumns: ["source_class"]
          },
        ]
      }
      research_findings: {
        Row: {
          changed_since_review: boolean | null
          company_id: string
          content_updated_at: string | null
          created_at: string
          detail: string | null
          event_id: string | null
          finding_type: string
          headline: string
          id: string
          ingest_run_id: string | null
          is_absence: boolean
          is_suppressed: boolean
          materiality: number | null
          natural_key: string
          occurred_on: string | null
          review_state: string
          reviewed_at: string | null
          reviewed_by: string | null
          source_document_id: string | null
          subject: string | null
          suppressed_reason: string | null
        }
        ComputedFields: never
        Insert: {
          changed_since_review?: never
          company_id: string
          content_updated_at?: string | null
          created_at?: string
          detail?: string | null
          event_id?: string | null
          finding_type: string
          headline: string
          id?: string
          ingest_run_id?: string | null
          is_absence?: boolean
          is_suppressed?: boolean
          materiality?: number | null
          natural_key: string
          occurred_on?: string | null
          review_state?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          source_document_id?: string | null
          subject?: string | null
          suppressed_reason?: string | null
        }
        Update: {
          changed_since_review?: never
          company_id?: string
          content_updated_at?: string | null
          created_at?: string
          detail?: string | null
          event_id?: string | null
          finding_type?: string
          headline?: string
          id?: string
          ingest_run_id?: string | null
          is_absence?: boolean
          is_suppressed?: boolean
          materiality?: number | null
          natural_key?: string
          occurred_on?: string | null
          review_state?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          source_document_id?: string | null
          subject?: string | null
          suppressed_reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "research_findings_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "research_companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "research_findings_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "v_company_position"
            referencedColumns: ["company_id"]
          },
          {
            foreignKeyName: "research_findings_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "v_research_freshness"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "research_findings_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "v_research_review_queue"
            referencedColumns: ["company_id"]
          },
          {
            foreignKeyName: "research_findings_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "treasury_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "research_findings_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "v_research_ledger"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "research_findings_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "v_research_publishable"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "research_findings_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "research_findings_source_document_id_fkey"
            columns: ["source_document_id"]
            isOneToOne: false
            referencedRelation: "research_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "research_findings_source_document_id_fkey"
            columns: ["source_document_id"]
            isOneToOne: false
            referencedRelation: "v_company_facts"
            referencedColumns: ["source_document_id"]
          },
          {
            foreignKeyName: "research_findings_source_document_id_fkey"
            columns: ["source_document_id"]
            isOneToOne: false
            referencedRelation: "v_company_position"
            referencedColumns: ["source_document_id"]
          },
          {
            foreignKeyName: "research_findings_source_document_id_fkey"
            columns: ["source_document_id"]
            isOneToOne: false
            referencedRelation: "v_research_absences"
            referencedColumns: ["source_document_id"]
          },
          {
            foreignKeyName: "research_findings_source_document_id_fkey"
            columns: ["source_document_id"]
            isOneToOne: false
            referencedRelation: "v_research_ledger"
            referencedColumns: ["source_document_id"]
          },
          {
            foreignKeyName: "research_findings_source_document_id_fkey"
            columns: ["source_document_id"]
            isOneToOne: false
            referencedRelation: "v_research_publishable"
            referencedColumns: ["source_document_id"]
          },
        ]
      }
      research_summary_drafts: {
        Row: {
          body: string
          company_id: string
          drafted_at: string
          facts_as_of: string | null
          ingest_run_id: string | null
        }
        ComputedFields: never
        Insert: {
          body: string
          company_id: string
          drafted_at?: string
          facts_as_of?: string | null
          ingest_run_id?: string | null
        }
        Update: {
          body?: string
          company_id?: string
          drafted_at?: string
          facts_as_of?: string | null
          ingest_run_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "research_summary_drafts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: true
            referencedRelation: "research_companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "research_summary_drafts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: true
            referencedRelation: "v_company_position"
            referencedColumns: ["company_id"]
          },
          {
            foreignKeyName: "research_summary_drafts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: true
            referencedRelation: "v_research_freshness"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "research_summary_drafts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: true
            referencedRelation: "v_research_review_queue"
            referencedColumns: ["company_id"]
          },
        ]
      }
      restricted_metrics: {
        Row: {
          aliases: string[]
          code: string
          label: string
          reason: string
        }
        ComputedFields: never
        Insert: {
          aliases?: string[]
          code: string
          label: string
          reason: string
        }
        Update: {
          aliases?: string[]
          code?: string
          label?: string
          reason?: string
        }
        Relationships: []
      }
      risk_register: {
        Row: {
          created_at: string
          description: string | null
          id: string
          identified_by: string
          likelihood: string
          mitigation: string | null
          project_id: string | null
          resolved_at: string | null
          severity: string
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          identified_by: string
          likelihood: string
          mitigation?: string | null
          project_id?: string | null
          resolved_at?: string | null
          severity: string
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          identified_by?: string
          likelihood?: string
          mitigation?: string | null
          project_id?: string | null
          resolved_at?: string | null
          severity?: string
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "risk_register_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      routines: {
        Row: {
          action_config: NonNullable<Json>
          action_type: string
          agent_name: string
          created_at: string
          created_by: string | null
          dashboard_title: string | null
          description: string | null
          frequency: string
          id: string
          is_active: boolean
          last_error: string | null
          last_result: Json | null
          last_run_at: string | null
          last_status: string | null
          name: string
          next_run_at: string
          run_requested_at: string | null
          show_on_dashboard: boolean
          time_of_day: string
          timezone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          action_config?: NonNullable<Json>
          action_type: string
          agent_name: string
          created_at?: string
          created_by?: string | null
          dashboard_title?: string | null
          description?: string | null
          frequency: string
          id?: string
          is_active?: boolean
          last_error?: string | null
          last_result?: Json | null
          last_run_at?: string | null
          last_status?: string | null
          name: string
          next_run_at: string
          run_requested_at?: string | null
          show_on_dashboard?: boolean
          time_of_day?: string
          timezone?: string
          updated_at?: string
        }
        Update: {
          action_config?: NonNullable<Json>
          action_type?: string
          agent_name?: string
          created_at?: string
          created_by?: string | null
          dashboard_title?: string | null
          description?: string | null
          frequency?: string
          id?: string
          is_active?: boolean
          last_error?: string | null
          last_result?: Json | null
          last_run_at?: string | null
          last_status?: string | null
          name?: string
          next_run_at?: string
          run_requested_at?: string | null
          show_on_dashboard?: boolean
          time_of_day?: string
          timezone?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "routines_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      secondary_claims: {
        Row: {
          claimed_as_of: string | null
          claimed_quantity: number | null
          company_id: string
          created_at: string
          id: string
          note: string | null
          observed_at: string
          source_name: string
          source_url: string | null
        }
        ComputedFields: never
        Insert: {
          claimed_as_of?: string | null
          claimed_quantity?: number | null
          company_id: string
          created_at?: string
          id?: string
          note?: string | null
          observed_at: string
          source_name: string
          source_url?: string | null
        }
        Update: {
          claimed_as_of?: string | null
          claimed_quantity?: number | null
          company_id?: string
          created_at?: string
          id?: string
          note?: string | null
          observed_at?: string
          source_name?: string
          source_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "secondary_claims_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "research_companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "secondary_claims_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "v_company_position"
            referencedColumns: ["company_id"]
          },
          {
            foreignKeyName: "secondary_claims_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "v_research_freshness"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "secondary_claims_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "v_research_review_queue"
            referencedColumns: ["company_id"]
          },
        ]
      }
      segment_scorecards: {
        Row: {
          access_score: number | null
          created_at: string
          id: string
          need_score: number | null
          notes: string | null
          planned_interviews: number
          segment_name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          access_score?: number | null
          created_at?: string
          id?: string
          need_score?: number | null
          notes?: string | null
          planned_interviews?: number
          segment_name: string
          updated_at?: string
        }
        Update: {
          access_score?: number | null
          created_at?: string
          id?: string
          need_score?: number | null
          notes?: string | null
          planned_interviews?: number
          segment_name?: string
          updated_at?: string
        }
        Relationships: []
      }
      social_accounts: {
        Row: {
          account_type: string
          api_credentials_ref: string | null
          created_at: string
          created_by: string | null
          display_name: string
          handle: string | null
          id: string
          is_active: boolean
          platform: string
          profile_url: string | null
          team_member_id: string | null
          updated_at: string
          voice_profile: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          account_type: string
          api_credentials_ref?: string | null
          created_at?: string
          created_by?: string | null
          display_name: string
          handle?: string | null
          id?: string
          is_active?: boolean
          platform: string
          profile_url?: string | null
          team_member_id?: string | null
          updated_at?: string
          voice_profile?: NonNullable<Json>
        }
        Update: {
          account_type?: string
          api_credentials_ref?: string | null
          created_at?: string
          created_by?: string | null
          display_name?: string
          handle?: string | null
          id?: string
          is_active?: boolean
          platform?: string
          profile_url?: string | null
          team_member_id?: string | null
          updated_at?: string
          voice_profile?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "social_accounts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_accounts_team_member_id_fkey"
            columns: ["team_member_id"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      social_credentials: {
        Row: {
          access_token_id: string
          author_urn: string
          connected_by: string | null
          consecutive_failures: number
          created_at: string
          expires_at: string
          id: string
          last_error: string | null
          last_error_at: string | null
          provider: string
          scopes: string[] | null
          social_account_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          access_token_id: string
          author_urn: string
          connected_by?: string | null
          consecutive_failures?: number
          created_at?: string
          expires_at: string
          id?: string
          last_error?: string | null
          last_error_at?: string | null
          provider?: string
          scopes?: string[] | null
          social_account_id: string
          updated_at?: string
        }
        Update: {
          access_token_id?: string
          author_urn?: string
          connected_by?: string | null
          consecutive_failures?: number
          created_at?: string
          expires_at?: string
          id?: string
          last_error?: string | null
          last_error_at?: string | null
          provider?: string
          scopes?: string[] | null
          social_account_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "social_credentials_connected_by_fkey"
            columns: ["connected_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_credentials_social_account_id_fkey"
            columns: ["social_account_id"]
            isOneToOne: true
            referencedRelation: "social_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_credentials_social_account_id_fkey"
            columns: ["social_account_id"]
            isOneToOne: true
            referencedRelation: "v_campaign_matrix"
            referencedColumns: ["account_id"]
          },
        ]
      }
      source_classes: {
        Row: {
          code: string
          is_audited: boolean
          label: string
          rank: number
        }
        ComputedFields: never
        Insert: {
          code: string
          is_audited?: boolean
          label: string
          rank: number
        }
        Update: {
          code?: string
          is_audited?: boolean
          label?: string
          rank?: number
        }
        Relationships: []
      }
      tasks: {
        Row: {
          assigned_to: string | null
          completed_at: string | null
          created_at: string
          created_by: string | null
          description: string | null
          due_date: string | null
          id: string
          parent_task_id: string | null
          priority: string
          project_id: string | null
          related_contact_id: string | null
          reminder_at: string | null
          slug: string
          source: string | null
          source_activity_id: string | null
          source_interaction_id: string | null
          status: string
          tags: string[] | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          parent_task_id?: string | null
          priority?: string
          project_id?: string | null
          related_contact_id?: string | null
          reminder_at?: string | null
          slug?: string
          source?: string | null
          source_activity_id?: string | null
          source_interaction_id?: string | null
          status?: string
          tags?: string[] | null
          title: string
          updated_at?: string
        }
        Update: {
          assigned_to?: string | null
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          parent_task_id?: string | null
          priority?: string
          project_id?: string | null
          related_contact_id?: string | null
          reminder_at?: string | null
          slug?: string
          source?: string | null
          source_activity_id?: string | null
          source_interaction_id?: string | null
          status?: string
          tags?: string[] | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_parent_task_id_fkey"
            columns: ["parent_task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_parent_task_id_fkey"
            columns: ["parent_task_id"]
            isOneToOne: false
            referencedRelation: "v_open_tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_related_contact_id_fkey"
            columns: ["related_contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_related_contact_id_fkey"
            columns: ["related_contact_id"]
            isOneToOne: false
            referencedRelation: "v_contacts_overview"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_source_activity_id_fkey"
            columns: ["source_activity_id"]
            isOneToOne: false
            referencedRelation: "agent_activity"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_source_interaction_id_fkey"
            columns: ["source_interaction_id"]
            isOneToOne: false
            referencedRelation: "interactions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_source_interaction_id_fkey"
            columns: ["source_interaction_id"]
            isOneToOne: false
            referencedRelation: "v_recent_interactions"
            referencedColumns: ["id"]
          },
        ]
      }
      team_members: {
        Row: {
          created_at: string
          full_name: string
          id: string
          role: string
          signal_number: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          full_name: string
          id: string
          role?: string
          signal_number?: string | null
        }
        Update: {
          created_at?: string
          full_name?: string
          id?: string
          role?: string
          signal_number?: string | null
        }
        Relationships: []
      }
      thread_segments: {
        Row: {
          body: string
          char_count: number | null
          content_item_id: string
          created_at: string
          id: string
          sequence: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body: string
          char_count?: number | null
          content_item_id: string
          created_at?: string
          id?: string
          sequence: number
          updated_at?: string
        }
        Update: {
          body?: string
          char_count?: number | null
          content_item_id?: string
          created_at?: string
          id?: string
          sequence?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "thread_segments_content_item_id_fkey"
            columns: ["content_item_id"]
            isOneToOne: false
            referencedRelation: "content_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "thread_segments_content_item_id_fkey"
            columns: ["content_item_id"]
            isOneToOne: false
            referencedRelation: "v_campaign_matrix"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "thread_segments_content_item_id_fkey"
            columns: ["content_item_id"]
            isOneToOne: false
            referencedRelation: "v_ready_to_post"
            referencedColumns: ["id"]
          },
        ]
      }
      transcript_segments: {
        Row: {
          content: string
          created_at: string
          embedding: string | null
          end_seconds: number | null
          episode_id: string
          id: string
          segment_index: number
          speaker: string | null
          speakers: string[]
          start_seconds: number | null
          token_count: number | null
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          embedding?: string | null
          end_seconds?: number | null
          episode_id: string
          id?: string
          segment_index: number
          speaker?: string | null
          speakers?: string[]
          start_seconds?: number | null
          token_count?: number | null
        }
        Update: {
          content?: string
          created_at?: string
          embedding?: string | null
          end_seconds?: number | null
          episode_id?: string
          id?: string
          segment_index?: number
          speaker?: string | null
          speakers?: string[]
          start_seconds?: number | null
          token_count?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "transcript_segments_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "podcast_episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transcript_segments_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "v_episode_library"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transcript_segments_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "v_episodes_awaiting_action"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transcript_segments_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "v_podcast_ingestion_status"
            referencedColumns: ["id"]
          },
        ]
      }
      treasury_events: {
        Row: {
          asset_class: string
          basis: string | null
          changed_since_review: boolean | null
          company_id: string
          consideration_native: number | null
          content_updated_at: string | null
          created_at: string
          detail: string | null
          disclosure_venue: string | null
          event_date: string
          event_type: string
          fees_included: boolean | null
          filing_entity: string | null
          headline: string
          id: string
          ingest_run_id: string | null
          native_currency: string | null
          natural_key: string
          quantity: number | null
          review_state: string
          reviewed_at: string | null
          reviewed_by: string | null
          source_document_id: string
          source_section_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          asset_class?: string
          basis?: string | null
          changed_since_review?: never
          company_id: string
          consideration_native?: number | null
          content_updated_at?: string | null
          created_at?: string
          detail?: string | null
          disclosure_venue?: string | null
          event_date: string
          event_type: string
          fees_included?: boolean | null
          filing_entity?: string | null
          headline: string
          id?: string
          ingest_run_id?: string | null
          native_currency?: string | null
          natural_key: string
          quantity?: number | null
          review_state?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          source_document_id: string
          source_section_id?: string | null
          updated_at?: string
        }
        Update: {
          asset_class?: string
          basis?: string | null
          changed_since_review?: never
          company_id?: string
          consideration_native?: number | null
          content_updated_at?: string | null
          created_at?: string
          detail?: string | null
          disclosure_venue?: string | null
          event_date?: string
          event_type?: string
          fees_included?: boolean | null
          filing_entity?: string | null
          headline?: string
          id?: string
          ingest_run_id?: string | null
          native_currency?: string | null
          natural_key?: string
          quantity?: number | null
          review_state?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          source_document_id?: string
          source_section_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "treasury_events_basis_fkey"
            columns: ["basis"]
            isOneToOne: false
            referencedRelation: "holding_bases"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "treasury_events_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "research_companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "treasury_events_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "v_company_position"
            referencedColumns: ["company_id"]
          },
          {
            foreignKeyName: "treasury_events_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "v_research_freshness"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "treasury_events_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "v_research_review_queue"
            referencedColumns: ["company_id"]
          },
          {
            foreignKeyName: "treasury_events_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "treasury_events_source_document_id_fkey"
            columns: ["source_document_id"]
            isOneToOne: false
            referencedRelation: "research_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "treasury_events_source_document_id_fkey"
            columns: ["source_document_id"]
            isOneToOne: false
            referencedRelation: "v_company_facts"
            referencedColumns: ["source_document_id"]
          },
          {
            foreignKeyName: "treasury_events_source_document_id_fkey"
            columns: ["source_document_id"]
            isOneToOne: false
            referencedRelation: "v_company_position"
            referencedColumns: ["source_document_id"]
          },
          {
            foreignKeyName: "treasury_events_source_document_id_fkey"
            columns: ["source_document_id"]
            isOneToOne: false
            referencedRelation: "v_research_absences"
            referencedColumns: ["source_document_id"]
          },
          {
            foreignKeyName: "treasury_events_source_document_id_fkey"
            columns: ["source_document_id"]
            isOneToOne: false
            referencedRelation: "v_research_ledger"
            referencedColumns: ["source_document_id"]
          },
          {
            foreignKeyName: "treasury_events_source_document_id_fkey"
            columns: ["source_document_id"]
            isOneToOne: false
            referencedRelation: "v_research_publishable"
            referencedColumns: ["source_document_id"]
          },
          {
            foreignKeyName: "treasury_events_source_section_id_fkey"
            columns: ["source_section_id"]
            isOneToOne: false
            referencedRelation: "research_document_sections"
            referencedColumns: ["id"]
          },
        ]
      }
      treasury_holdings_snapshots: {
        Row: {
          as_of_date: string
          asset: string
          basis: string
          company_id: string
          created_at: string
          encumbered_quantity: number | null
          encumbrance_counterparty: string | null
          encumbrance_obligation: string | null
          id: string
          includes_customer_assets: boolean
          instrument_type: string
          is_related_party_vehicle: boolean
          look_through_btc_equivalent: number | null
          native_currency: string | null
          natural_key: string
          quantity: number
          source_document_id: string
          source_section_id: string | null
          value_native: number | null
        }
        ComputedFields: never
        Insert: {
          as_of_date: string
          asset?: string
          basis: string
          company_id: string
          created_at?: string
          encumbered_quantity?: number | null
          encumbrance_counterparty?: string | null
          encumbrance_obligation?: string | null
          id?: string
          includes_customer_assets?: boolean
          instrument_type?: string
          is_related_party_vehicle?: boolean
          look_through_btc_equivalent?: number | null
          native_currency?: string | null
          natural_key: string
          quantity: number
          source_document_id: string
          source_section_id?: string | null
          value_native?: number | null
        }
        Update: {
          as_of_date?: string
          asset?: string
          basis?: string
          company_id?: string
          created_at?: string
          encumbered_quantity?: number | null
          encumbrance_counterparty?: string | null
          encumbrance_obligation?: string | null
          id?: string
          includes_customer_assets?: boolean
          instrument_type?: string
          is_related_party_vehicle?: boolean
          look_through_btc_equivalent?: number | null
          native_currency?: string | null
          natural_key?: string
          quantity?: number
          source_document_id?: string
          source_section_id?: string | null
          value_native?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "treasury_holdings_snapshots_basis_fkey"
            columns: ["basis"]
            isOneToOne: false
            referencedRelation: "holding_bases"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "treasury_holdings_snapshots_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "research_companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "treasury_holdings_snapshots_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "v_company_position"
            referencedColumns: ["company_id"]
          },
          {
            foreignKeyName: "treasury_holdings_snapshots_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "v_research_freshness"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "treasury_holdings_snapshots_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "v_research_review_queue"
            referencedColumns: ["company_id"]
          },
          {
            foreignKeyName: "treasury_holdings_snapshots_source_document_id_fkey"
            columns: ["source_document_id"]
            isOneToOne: false
            referencedRelation: "research_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "treasury_holdings_snapshots_source_document_id_fkey"
            columns: ["source_document_id"]
            isOneToOne: false
            referencedRelation: "v_company_facts"
            referencedColumns: ["source_document_id"]
          },
          {
            foreignKeyName: "treasury_holdings_snapshots_source_document_id_fkey"
            columns: ["source_document_id"]
            isOneToOne: false
            referencedRelation: "v_company_position"
            referencedColumns: ["source_document_id"]
          },
          {
            foreignKeyName: "treasury_holdings_snapshots_source_document_id_fkey"
            columns: ["source_document_id"]
            isOneToOne: false
            referencedRelation: "v_research_absences"
            referencedColumns: ["source_document_id"]
          },
          {
            foreignKeyName: "treasury_holdings_snapshots_source_document_id_fkey"
            columns: ["source_document_id"]
            isOneToOne: false
            referencedRelation: "v_research_ledger"
            referencedColumns: ["source_document_id"]
          },
          {
            foreignKeyName: "treasury_holdings_snapshots_source_document_id_fkey"
            columns: ["source_document_id"]
            isOneToOne: false
            referencedRelation: "v_research_publishable"
            referencedColumns: ["source_document_id"]
          },
          {
            foreignKeyName: "treasury_holdings_snapshots_source_section_id_fkey"
            columns: ["source_section_id"]
            isOneToOne: false
            referencedRelation: "research_document_sections"
            referencedColumns: ["id"]
          },
        ]
      }
      voice_snippets: {
        Row: {
          body: string
          created_at: string
          created_by: string | null
          curator_note: string | null
          embedding: string | null
          id: string
          is_starred: boolean
          platform: string | null
          snippet_type: string
          social_account_id: string | null
          source: string
          source_content_item_id: string | null
          topic_tags: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          created_by?: string | null
          curator_note?: string | null
          embedding?: string | null
          id?: string
          is_starred?: boolean
          platform?: string | null
          snippet_type: string
          social_account_id?: string | null
          source?: string
          source_content_item_id?: string | null
          topic_tags?: string[]
          updated_at?: string
        }
        Update: {
          body?: string
          created_at?: string
          created_by?: string | null
          curator_note?: string | null
          embedding?: string | null
          id?: string
          is_starred?: boolean
          platform?: string | null
          snippet_type?: string
          social_account_id?: string | null
          source?: string
          source_content_item_id?: string | null
          topic_tags?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "voice_snippets_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "voice_snippets_social_account_id_fkey"
            columns: ["social_account_id"]
            isOneToOne: false
            referencedRelation: "social_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "voice_snippets_social_account_id_fkey"
            columns: ["social_account_id"]
            isOneToOne: false
            referencedRelation: "v_campaign_matrix"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "voice_snippets_source_content_item_id_fkey"
            columns: ["source_content_item_id"]
            isOneToOne: false
            referencedRelation: "content_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "voice_snippets_source_content_item_id_fkey"
            columns: ["source_content_item_id"]
            isOneToOne: false
            referencedRelation: "v_campaign_matrix"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "voice_snippets_source_content_item_id_fkey"
            columns: ["source_content_item_id"]
            isOneToOne: false
            referencedRelation: "v_ready_to_post"
            referencedColumns: ["id"]
          },
        ]
      }
      workflow_progress: {
        Row: {
          step_id: string
          step_label: string
          updated_at: string
          workflow_run_id: string
        }
        ComputedFields: never
        Insert: {
          step_id: string
          step_label: string
          updated_at?: string
          workflow_run_id: string
        }
        Update: {
          step_id?: string
          step_label?: string
          updated_at?: string
          workflow_run_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      v_active_capabilities: {
        Row: {
          agent_name: string | null
          capability: string | null
          phase: string | null
          status: string | null
          tools_required: string[] | null
        }
        ComputedFields: never
        Insert: {
          agent_name?: string | null
          capability?: string | null
          phase?: string | null
          status?: string | null
          tools_required?: string[] | null
        }
        Update: {
          agent_name?: string | null
          capability?: string | null
          phase?: string | null
          status?: string | null
          tools_required?: string[] | null
        }
        Relationships: []
      }
      v_btc_mvrv: {
        Row: {
          mvrv: number | null
          observed_at: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_btc_trend: {
        Row: {
          above_200d: number | null
          close: number | null
          drawdown_pct: number | null
          ma_200d: number | null
          ma_200w: number | null
          ma_50d: number | null
          ma_cross_spread_pct: number | null
          mayer_multiple: number | null
          observed_at: string | null
          realized_vol_30d: number | null
          realized_vol_90d: number | null
          rsi_14: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_btc_trend_metrics: {
        Row: {
          change_since_prior: number | null
          days_since_observed: number | null
          decimals: number | null
          key: string | null
          metric_group: string | null
          name: string | null
          observed_at: string | null
          pct_change_since_prior: number | null
          short_label: string | null
          signal: string | null
          unit: string | null
          value: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_campaign_matrix: {
        Row: {
          account_id: string | null
          account_name: string | null
          beat_id: string | null
          beat_sequence: number | null
          beat_title: string | null
          campaign_id: string | null
          char_count: number | null
          compliance_classification: string | null
          compliance_status: string | null
          id: string | null
          is_thread: boolean | null
          needs_disclaimer: boolean | null
          platform: string | null
          scheduled_for: string | null
          slug: string | null
          status: string | null
          type: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "content_items_beat_id_fkey"
            columns: ["beat_id"]
            isOneToOne: false
            referencedRelation: "campaign_beats"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_items_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_items_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "v_campaign_overview"
            referencedColumns: ["id"]
          },
        ]
      }
      v_campaign_overview: {
        Row: {
          days_remaining: number | null
          duration_weeks: number | null
          end_date: string | null
          flagged_count: number | null
          id: string | null
          name: string | null
          objective: string | null
          pending_count: number | null
          published_count: number | null
          scheduled_count: number | null
          slug: string | null
          start_date: string | null
          status: string | null
          total_variants: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_client_brief_weekly: {
        Row: {
          active_seats: number | null
          brief_share: number | null
          client_type: string | null
          seats_opened_brief: number | null
          week: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_client_indicator_latest: {
        Row: {
          change: number | null
          decimals: number | null
          latest_at: string | null
          latest_value: number | null
          name: string | null
          period_granularity: string | null
          previous_at: string | null
          previous_value: number | null
          provider: string | null
          short_label: string | null
          unit: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_client_library_reviews: {
        Row: {
          client_type: string | null
          days_until_review: number | null
          id: string | null
          last_reviewed_at: string | null
          regulatory_references: string[] | null
          review_due_date: string | null
          section_key: string | null
          slug: string | null
          status: string | null
          title: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_client_onchain_latest: {
        Row: {
          change: number | null
          decimals: number | null
          key: string | null
          latest_at: string | null
          latest_value: number | null
          name: string | null
          poll_frequency: string | null
          previous_at: string | null
          previous_value: number | null
          provider: string | null
          short_label: string | null
          unit: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_client_subscriptions: {
        Row: {
          active_seats: number | null
          client_type: string | null
          days_until_renewal: number | null
          display_name: string | null
          id: string | null
          last_seen_at: string | null
          subscription_renews_at: string | null
          subscription_status: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_client_usage: {
        Row: {
          account_days_28d: number | null
          account_id: string | null
          account_name: string | null
          active_days_28d: number | null
          brief_days_28d: number | null
          client_type: string | null
          client_user_id: string | null
          full_name: string | null
          last_seen_at: string | null
          packs_exported_28d: number | null
          packs_exported_total: number | null
          prepare_days_28d: number | null
          reference_days_28d: number | null
          seat_status: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_company_facts: {
        Row: {
          as_of: string | null
          changed_since_review: boolean | null
          company_id: string | null
          conflicting_source_class: string | null
          conflicting_source_title: string | null
          conflicting_source_url: string | null
          conflicting_value: string | null
          field_key: string | null
          id: string | null
          label: string | null
          review_state: string | null
          slug: string | null
          source_class: string | null
          source_document_id: string | null
          source_filing_item: string | null
          source_is_audited: boolean | null
          source_published_at: string | null
          source_rank: number | null
          source_title: string | null
          source_url: string | null
          value: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "research_company_facts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "research_companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "research_company_facts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "v_company_position"
            referencedColumns: ["company_id"]
          },
          {
            foreignKeyName: "research_company_facts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "v_research_freshness"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "research_company_facts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "v_research_review_queue"
            referencedColumns: ["company_id"]
          },
          {
            foreignKeyName: "research_company_facts_field_key_fkey"
            columns: ["field_key"]
            isOneToOne: false
            referencedRelation: "field_source_minimums"
            referencedColumns: ["field_key"]
          },
        ]
      }
      v_company_position: {
        Row: {
          as_of_date: string | null
          asset: string | null
          basis: string | null
          basis_comparable: boolean | null
          company_id: string | null
          encumbered_quantity: number | null
          encumbrance_counterparty: string | null
          encumbrance_obligation: string | null
          includes_customer_assets: boolean | null
          instrument_type: string | null
          is_related_party_vehicle: boolean | null
          legal_name: string | null
          look_through_btc_equivalent: number | null
          primary_archetype: string | null
          quantity: number | null
          slug: string | null
          snapshot_id: string | null
          source_class: string | null
          source_document_id: string | null
          source_filing_item: string | null
          source_published_at: string | null
          source_title: string | null
          source_url: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "treasury_holdings_snapshots_basis_fkey"
            columns: ["basis"]
            isOneToOne: false
            referencedRelation: "holding_bases"
            referencedColumns: ["code"]
          },
        ]
      }
      v_contacts_overview: {
        Row: {
          bitcoin_literacy: string | null
          company_name: string | null
          full_name: string | null
          id: string | null
          industry: string | null
          job_title: string | null
          open_tasks: number | null
          owner_name: string | null
          pipeline_stage: string | null
          tags: string[] | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_ecosystem_feed: {
        Row: {
          advisor_partner_id: string | null
          advisor_slug: string | null
          advisor_type: string | null
          change_type: string | null
          client_relevant: boolean | null
          compliance_class: string | null
          curator_note: string | null
          detected_at: string | null
          entity_name: string | null
          external_url: string | null
          id: string | null
          materiality: number | null
          occurred_at: string | null
          owner_name: string | null
          pinned: boolean | null
          product_category: string | null
          product_service_id: string | null
          product_slug: string | null
          severity: string | null
          status: string | null
          summary: string | null
          title: string | null
          watch_label: string | null
          watch_type: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "ecosystem_changes_advisor_partner_id_fkey"
            columns: ["advisor_partner_id"]
            isOneToOne: false
            referencedRelation: "advisors_partners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ecosystem_changes_product_service_id_fkey"
            columns: ["product_service_id"]
            isOneToOne: false
            referencedRelation: "products_services"
            referencedColumns: ["id"]
          },
        ]
      }
      v_ecosystem_watch_health: {
        Row: {
          check_frequency: string | null
          consecutive_failures: number | null
          days_since_check: number | null
          enabled: boolean | null
          entity_name: string | null
          health: string | null
          id: string | null
          label: string | null
          last_change_at: string | null
          last_checked_at: string | null
          owner_name: string | null
          watch_type: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_episode_library: {
        Row: {
          audio_url: string | null
          category: string | null
          chapters: Json | null
          duration_seconds: number | null
          episode_summary: string | null
          id: string | null
          image_url: string | null
          key_takeaways: Json | null
          published_at: string | null
          relevance_score: number | null
          slug: string | null
          source_name: string | null
          title: string | null
          topic_tags: string[] | null
          youtube_url: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_episodes_awaiting_action: {
        Row: {
          deepgram_request_id: string | null
          id: string | null
          source_name: string | null
          title: string | null
          transcribe_with_deepgram: boolean | null
          transcript_error: string | null
          transcript_status: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_etf_flow_streak: {
        Row: {
          direction: string | null
          observed_at: string | null
          streak_sessions: number | null
          streak_total: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_hash_ribbons: {
        Row: {
          hash_rate_eh_s: number | null
          ma30: number | null
          ma60: number | null
          observed_at: string | null
          signal: string | null
          spread_pct: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_image_pick_agreement: {
        Row: {
          agreed: boolean | null
          candidate_set_id: string | null
          created_at: string | null
          picked_group: string | null
          picked_layout: string | null
          picked_on_hook: number | null
          picked_rank: number | null
          picked_recognisable: number | null
          picked_symbol: string | null
          picked_twist_visible: number | null
          top_group: string | null
          top_on_hook: number | null
          top_recognisable: number | null
          top_symbol: string | null
          top_twist_visible: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_indicator_latest: {
        Row: {
          category: string | null
          change_since_prior: number | null
          current_value: number | null
          days_since_release: number | null
          decimals: number | null
          expected_next_release: string | null
          indicator_id: string | null
          is_revision: boolean | null
          name: string | null
          pct_change_since_prior: number | null
          period_date: string | null
          period_granularity: string | null
          prior_value: number | null
          region: string | null
          released_at: string | null
          short_label: string | null
          superseded_value: number | null
          typical_release_gap_days: number | null
          unit: string | null
          year_ago_period: string | null
          year_ago_value: number | null
          yoy_change: number | null
          yoy_pct_change: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_indicator_series: {
        Row: {
          indicator_id: string | null
          period_date: string | null
          released_at: string | null
          short_label: string | null
          value: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "indicator_observations_indicator_id_fkey"
            columns: ["indicator_id"]
            isOneToOne: false
            referencedRelation: "economic_indicators"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "indicator_observations_indicator_id_fkey"
            columns: ["indicator_id"]
            isOneToOne: false
            referencedRelation: "v_indicator_latest"
            referencedColumns: ["indicator_id"]
          },
        ]
      }
      v_indicator_sparkline: {
        Row: {
          indicator_id: string | null
          period_date: string[] | null
          released_at: string[] | null
          short_label: string | null
          value: number[] | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "indicator_observations_indicator_id_fkey"
            columns: ["indicator_id"]
            isOneToOne: false
            referencedRelation: "economic_indicators"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "indicator_observations_indicator_id_fkey"
            columns: ["indicator_id"]
            isOneToOne: false
            referencedRelation: "v_indicator_latest"
            referencedColumns: ["indicator_id"]
          },
        ]
      }
      v_licence_audit: {
        Row: {
          file_id: string | null
          issue: string | null
          licence: string | null
          paper_id: string | null
          storage_path: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_minute_paper_chunks: {
        Row: {
          chunk_index: number | null
          chunk_kind: string | null
          content: string | null
          embedding: string | null
          id: string | null
          page_from: number | null
          page_to: number | null
          paper_id: string | null
          section: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "paper_chunks_paper_id_fkey"
            columns: ["paper_id"]
            isOneToOne: false
            referencedRelation: "papers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "paper_chunks_paper_id_fkey"
            columns: ["paper_id"]
            isOneToOne: false
            referencedRelation: "v_minute_papers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "paper_chunks_paper_id_fkey"
            columns: ["paper_id"]
            isOneToOne: false
            referencedRelation: "v_paper_review_queue"
            referencedColumns: ["id"]
          },
        ]
      }
      v_minute_papers: {
        Row: {
          abstract: string | null
          abstract_source: string | null
          access_tier: string | null
          arxiv_id: string | null
          best_licence: string | null
          best_oa_url: string | null
          cited_by_count: number | null
          cited_by_count_at: string | null
          conflict_disclosure: string | null
          curator_note: string | null
          doi: string | null
          funders: Json | null
          id: string | null
          is_retracted: boolean | null
          issue: string | null
          language: string | null
          licence_name: string | null
          licence_url: string | null
          openalex_id: string | null
          pages: string | null
          peer_review_basis: string | null
          publication_date: string | null
          publication_year: number | null
          published_at: string | null
          publisher: string | null
          relevance_tier: string | null
          slug: string | null
          summary: Json | null
          summary_plain: string | null
          title: string | null
          topics: string[] | null
          updated_at: string | null
          venue_name: string | null
          venue_type: string | null
          volume: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "papers_best_licence_fkey"
            columns: ["best_licence"]
            isOneToOne: false
            referencedRelation: "paper_licences"
            referencedColumns: ["code"]
          },
        ]
      }
      v_new_venues: {
        Row: {
          core_papers: number | null
          first_seen_at: string | null
          id: string | null
          is_in_doaj: boolean | null
          name: string | null
          publisher: string | null
          reputation: string | null
          venue_type: string | null
        }
        ComputedFields: never
        Insert: {
          core_papers?: never
          first_seen_at?: string | null
          id?: string | null
          is_in_doaj?: boolean | null
          name?: string | null
          publisher?: string | null
          reputation?: string | null
          venue_type?: string | null
        }
        Update: {
          core_papers?: never
          first_seen_at?: string | null
          id?: string | null
          is_in_doaj?: boolean | null
          name?: string | null
          publisher?: string | null
          reputation?: string | null
          venue_type?: string | null
        }
        Relationships: []
      }
      v_onchain_dashboard: {
        Row: {
          change_since_prior: number | null
          days_since_observed: number | null
          decimals: number | null
          key: string | null
          metric_group: string | null
          name: string | null
          observed_at: string | null
          pct_change_since_prior: number | null
          short_label: string | null
          signal: string | null
          unit: string | null
          value: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_onchain_series: {
        Row: {
          indicator_id: string | null
          key: string | null
          observed_at: string | null
          short_label: string | null
          value: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "onchain_observations_indicator_id_fkey"
            columns: ["indicator_id"]
            isOneToOne: false
            referencedRelation: "onchain_indicators"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "onchain_observations_indicator_id_fkey"
            columns: ["indicator_id"]
            isOneToOne: false
            referencedRelation: "v_onchain_sparkline"
            referencedColumns: ["indicator_id"]
          },
        ]
      }
      v_onchain_sparkline: {
        Row: {
          indicator_id: string | null
          key: string | null
          observed_at: string[] | null
          short_label: string | null
          value: number[] | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_open_tasks: {
        Row: {
          assigned_to_name: string | null
          description: string | null
          due_date: string | null
          id: string | null
          parent_task_id: string | null
          priority: string | null
          project_name: string | null
          related_contact_name: string | null
          reminder_at: string | null
          source: string | null
          status: string | null
          title: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "tasks_parent_task_id_fkey"
            columns: ["parent_task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_parent_task_id_fkey"
            columns: ["parent_task_id"]
            isOneToOne: false
            referencedRelation: "v_open_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      v_paper_review_queue: {
        Row: {
          access_tier: string | null
          citations_per_year: number | null
          cited_by_count: number | null
          created_at: string | null
          id: string | null
          publication_date: string | null
          relevance_tier: string | null
          status: string | null
          summary_basis: string | null
          title: string | null
          venue_name: string | null
          venue_reputation: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_podcast_ingestion_status: {
        Row: {
          audio_url: string | null
          embedded_at: string | null
          has_timestamps: boolean | null
          id: string | null
          published_at: string | null
          slug: string | null
          source_name: string | null
          title: string | null
          transcribe_with_deepgram: boolean | null
          transcript_error: string | null
          transcript_source: string | null
          transcript_status: string | null
          youtube_url: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_prepare_template_reviews: {
        Row: {
          artefact_type: string | null
          client_type: string | null
          days_until_review: number | null
          id: string | null
          lex_reviewed_at: string | null
          lex_reviewed_by_name: string | null
          packs_generated: number | null
          regulatory_references: string[] | null
          review_due_date: string | null
          slug: string | null
          status: string | null
          title: string | null
          version: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_publisher_queue: {
        Row: {
          brief_drops: number | null
          categories: string[] | null
          host: string | null
          items_30d: number | null
          last_seen: string | null
          sample_item_ids: string[] | null
          strong_30d: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_ready_to_post: {
        Row: {
          account_name: string | null
          body: string | null
          campaign_id: string | null
          disclaimer_text: string | null
          id: string | null
          is_thread: boolean | null
          platform: string | null
          profile_url: string | null
          scheduled_for: string | null
          title: string | null
          type: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "content_items_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_items_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "v_campaign_overview"
            referencedColumns: ["id"]
          },
        ]
      }
      v_recent_interactions: {
        Row: {
          company_name: string | null
          contact_name: string | null
          direction: string | null
          duration_seconds: number | null
          extracted_data: Json | null
          id: string | null
          occurred_at: string | null
          participants: string[] | null
          pipeline_stage: string | null
          source: string | null
          summary: string | null
          type: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_recent_reports: {
        Row: {
          curator_note: string | null
          days_since_published: number | null
          extraction_quality: string | null
          file_format: string | null
          id: string | null
          news_item_id: string | null
          news_item_status: string | null
          ocr_used: boolean | null
          page_count: number | null
          published_at: string | null
          publisher: string | null
          redistribution: string | null
          relevance_score: number | null
          report_type: string | null
          source_name: string | null
          source_url: string | null
          status: string | null
          title: string | null
          word_count: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "reports_news_item_id_fkey"
            columns: ["news_item_id"]
            isOneToOne: false
            referencedRelation: "news_items"
            referencedColumns: ["id"]
          },
        ]
      }
      v_report_watch_health: {
        Row: {
          acquired_30d: number | null
          candidates_30d: number | null
          days_since_candidate: number | null
          detection_consecutive_empty: number | null
          detection_last_success_at: string | null
          detection_strategies: string[] | null
          failed_total: number | null
          is_active: boolean | null
          latest_report_published_at: string | null
          name: string | null
          source_id: string | null
        }
        ComputedFields: never
        Insert: {
          acquired_30d?: never
          candidates_30d?: never
          days_since_candidate?: never
          detection_consecutive_empty?: number | null
          detection_last_success_at?: string | null
          detection_strategies?: string[] | null
          failed_total?: never
          is_active?: boolean | null
          latest_report_published_at?: never
          name?: string | null
          source_id?: string | null
        }
        Update: {
          acquired_30d?: never
          candidates_30d?: never
          days_since_candidate?: never
          detection_consecutive_empty?: number | null
          detection_last_success_at?: string | null
          detection_strategies?: string[] | null
          failed_total?: never
          is_active?: boolean | null
          latest_report_published_at?: never
          name?: string | null
          source_id?: string | null
        }
        Relationships: []
      }
      v_research_absences: {
        Row: {
          changed_since_review: boolean | null
          company_id: string | null
          detail: string | null
          headline: string | null
          id: string | null
          ingest_run_id: string | null
          occurred_on: string | null
          review_state: string | null
          slug: string | null
          source_class: string | null
          source_document_id: string | null
          source_is_audited: boolean | null
          source_published_at: string | null
          source_title: string | null
          source_url: string | null
          subject: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "research_documents_source_class_fkey"
            columns: ["source_class"]
            isOneToOne: false
            referencedRelation: "source_classes"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "research_documents_source_class_fkey"
            columns: ["source_class"]
            isOneToOne: false
            referencedRelation: "v_company_facts"
            referencedColumns: ["source_class"]
          },
          {
            foreignKeyName: "research_documents_source_class_fkey"
            columns: ["source_class"]
            isOneToOne: false
            referencedRelation: "v_research_ledger"
            referencedColumns: ["source_class"]
          },
          {
            foreignKeyName: "research_documents_source_class_fkey"
            columns: ["source_class"]
            isOneToOne: false
            referencedRelation: "v_research_publishable"
            referencedColumns: ["source_class"]
          },
          {
            foreignKeyName: "research_findings_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "research_companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "research_findings_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "v_company_position"
            referencedColumns: ["company_id"]
          },
          {
            foreignKeyName: "research_findings_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "v_research_freshness"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "research_findings_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "v_research_review_queue"
            referencedColumns: ["company_id"]
          },
        ]
      }
      v_research_freshness: {
        Row: {
          days_since_document: number | null
          expected_disclosure_cadence: string | null
          id: string | null
          is_stale: boolean | null
          last_verified_at: string | null
          latest_document_at: string | null
          legal_name: string | null
          slug: string | null
          stale_after_days: number | null
          tier: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_research_ledger: {
        Row: {
          asset_class: string | null
          basis: string | null
          basis_comparable: boolean | null
          changed_since_review: boolean | null
          classification: string | null
          company_id: string | null
          consideration_aud: number | null
          consideration_native: number | null
          detail: string | null
          disclosure_venue: string | null
          event_date: string | null
          event_type: string | null
          fees_included: boolean | null
          filing_entity: string | null
          fx_rate_date: string | null
          fx_rate_used: number | null
          headline: string | null
          id: string | null
          ingest_run_id: string | null
          legal_name: string | null
          native_currency: string | null
          quantity: number | null
          review_state: string | null
          slug: string | null
          source_class: string | null
          source_document_id: string | null
          source_filing_item: string | null
          source_is_audited: boolean | null
          source_published_at: string | null
          source_rank: number | null
          source_title: string | null
          source_url: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "treasury_events_basis_fkey"
            columns: ["basis"]
            isOneToOne: false
            referencedRelation: "holding_bases"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "treasury_events_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "research_companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "treasury_events_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "v_company_position"
            referencedColumns: ["company_id"]
          },
          {
            foreignKeyName: "treasury_events_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "v_research_freshness"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "treasury_events_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "v_research_review_queue"
            referencedColumns: ["company_id"]
          },
        ]
      }
      v_research_publishable: {
        Row: {
          asset_class: string | null
          basis: string | null
          basis_comparable: boolean | null
          changed_since_review: boolean | null
          classification: string | null
          company_id: string | null
          consideration_aud: number | null
          consideration_native: number | null
          detail: string | null
          disclosure_venue: string | null
          event_date: string | null
          event_type: string | null
          fees_included: boolean | null
          filing_entity: string | null
          fx_rate_date: string | null
          fx_rate_used: number | null
          headline: string | null
          id: string | null
          ingest_run_id: string | null
          legal_name: string | null
          native_currency: string | null
          quantity: number | null
          review_state: string | null
          slug: string | null
          source_class: string | null
          source_document_id: string | null
          source_filing_item: string | null
          source_is_audited: boolean | null
          source_published_at: string | null
          source_rank: number | null
          source_title: string | null
          source_url: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "treasury_events_basis_fkey"
            columns: ["basis"]
            isOneToOne: false
            referencedRelation: "holding_bases"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "treasury_events_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "research_companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "treasury_events_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "v_company_position"
            referencedColumns: ["company_id"]
          },
          {
            foreignKeyName: "treasury_events_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "v_research_freshness"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "treasury_events_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "v_research_review_queue"
            referencedColumns: ["company_id"]
          },
        ]
      }
      v_research_review_queue: {
        Row: {
          changed_events: number | null
          changed_facts: number | null
          changed_findings: number | null
          company_changed_since_review: boolean | null
          company_id: string | null
          company_review_state: string | null
          draft_events: number | null
          draft_facts: number | null
          draft_findings: number | null
          legal_name: string | null
          slug: string | null
          tier: string | null
        }
        ComputedFields: never
        Insert: {
          changed_events?: never
          changed_facts?: never
          changed_findings?: never
          company_changed_since_review?: boolean | null
          company_id?: string | null
          company_review_state?: string | null
          draft_events?: never
          draft_facts?: never
          draft_findings?: never
          legal_name?: string | null
          slug?: string | null
          tier?: string | null
        }
        Update: {
          changed_events?: never
          changed_facts?: never
          changed_findings?: never
          company_changed_since_review?: boolean | null
          company_id?: string | null
          company_review_state?: string | null
          draft_events?: never
          draft_facts?: never
          draft_findings?: never
          legal_name?: string | null
          slug?: string | null
          tier?: string | null
        }
        Relationships: []
      }
      v_unresolved_capacity_gaps: {
        Row: {
          created_at: string | null
          details: string | null
          directive_summary: string | null
          gap_type: string | null
          id: string | null
          suggested_solution: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          details?: string | null
          directive_summary?: string | null
          gap_type?: string | null
          id?: string | null
          suggested_solution?: string | null
        }
        Update: {
          created_at?: string | null
          details?: string | null
          directive_summary?: string | null
          gap_type?: string | null
          id?: string | null
          suggested_solution?: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      activate_compliance_document: {
        Args: { p_id: string }
        Returns: undefined
      }
      approve_publisher_host: {
        Args: { p_host: string; p_name: string; p_redistribution?: string }
        Returns: {
          attributed: number
          publisher_id: string
        }[]
      }
      assert_host_unclaimed: { Args: { p_host: string }; Returns: undefined }
      assert_source_accepted: {
        Args: { doc_id: string; section_id: string; target_field: string }
        Returns: undefined
      }
      audit_permissive_policies: {
        Args: Record<PropertyKey, never>
        Returns: {
          cmd: string
          policyname: string
          reason: string
          tablename: string
        }[]
      }
      backfill_host_publisher: {
        Args: { p_host: string; p_limit?: number }
        Returns: number
      }
      brief_headline_glossary_slugs: {
        Args: { p_edition_id: string }
        Returns: {
          headline_id: string
          slug: string
        }[]
      }
      brief_headline_source_name: {
        Args: { p_item_id: string }
        Returns: string
      }
      client_gate_state: {
        Args: Record<PropertyKey, never>
        Returns: {
          account_id: string
          client_type: string
          disclosure_current: boolean
          status: string
        }[]
      }
      client_invite_details: {
        Args: { invite_token: string }
        Returns: {
          account_name: string
          email: string
          full_name: string
        }[]
      }
      client_law_source_host: { Args: { p_url: string }; Returns: string }
      client_library_briefs_urls_are_https: {
        Args: { urls: string[] }
        Returns: boolean
      }
      commit_paper_resolve: { Args: { payload: Json }; Returns: string }
      commit_research_ingest: { Args: { payload: Json }; Returns: Json }
      compute_pipeline_validation: {
        Args: { pain_point_uuid: string }
        Returns: {
          question_count: number
          validated: boolean
        }[]
      }
      compute_unique_slug: {
        Args: { p_base: string; p_id: string; p_table: string }
        Returns: string
      }
      content_status_counts: {
        Args: Record<PropertyKey, never>
        Returns: {
          count: number
          status: string
        }[]
      }
      current_client_account_id: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      current_client_type: { Args: Record<PropertyKey, never>; Returns: string }
      delete_social_credential: {
        Args: { p_social_account_id: string }
        Returns: undefined
      }
      drop_brief_quote: { Args: { p_edition_id: string }; Returns: number }
      ignore_publisher_host: {
        Args: { p_host: string; p_name: string; p_reason: string }
        Returns: {
          attributed: number
          publisher_id: string
        }[]
      }
      insert_brief_headline: { Args: { p_review_id: string }; Returns: number }
      insert_brief_quote: { Args: { p_edition_id: string }; Returns: number }
      is_team_member: { Args: Record<PropertyKey, never>; Returns: boolean }
      keep_brief_story: { Args: { p_review_id: string }; Returns: string }
      map_host_to_publisher: {
        Args: { p_host: string; p_publisher_id: string }
        Returns: {
          attributed: number
          publisher_id: string
        }[]
      }
      match_voice_snippets: {
        Args: {
          match_count?: number
          match_threshold?: number
          p_account_id?: string
          p_platform?: string
          p_snippet_types?: string[]
          query_embedding: string
          star_boost?: number
        }
        Returns: {
          body: string
          curator_note: string
          id: string
          is_starred: boolean
          platform: string
          score: number
          similarity: number
          snippet_type: string
          social_account_id: string
          topic_tags: string[]
        }[]
      }
      minute_usage_summary: {
        Args: Record<PropertyKey, never>
        Returns: {
          accounts_active: number
          accounts_invited: number
          accounts_total: number
          active_seats: number
          invites_pending: number
          latest_sign_in_at: string
          prepared_30d: number
          signed_in_30d: number
          signed_in_7d: number
        }[]
      }
      news_item_publisher: {
        Args: { p_canonical_url: string; p_source_id: string; p_url: string }
        Returns: string
      }
      publish_brief_headline_edition: {
        Args: { p_edition_id: string }
        Returns: {
          headlines: number
          status: string
        }[]
      }
      publish_template_version: {
        Args: { p_id: string; p_notes: string; p_review_due: string }
        Returns: undefined
      }
      publisher_for_host: { Args: { p_host: string }; Returns: string }
      redeem_client_invite: { Args: { invite_token: string }; Returns: string }
      refresh_paper_access: {
        Args: { p_paper_id: string; p_source?: string }
        Returns: string
      }
      reinstate_brief_headline: {
        Args: { p_review_id: string }
        Returns: string
      }
      search_segments: {
        Args: {
          match_count?: number
          query_embedding: string
          source_types?: string[]
        }
        Returns: {
          content: string
          locator: string
          parent_id: string
          parent_title: string
          redistribution: string
          segment_id: string
          similarity: number
          source_type: string
        }[]
      }
      slugify: { Args: { txt: string }; Returns: string }
      social_credential_token: {
        Args: { p_social_account_id: string }
        Returns: string
      }
      store_social_credential: {
        Args: {
          p_author_urn: string
          p_connected_by?: string
          p_expires_at: string
          p_provider?: string
          p_scopes?: string[]
          p_social_account_id: string
          p_token: string
        }
        Returns: undefined
      }
      url_host: { Args: { p_url: string }; Returns: string }
      vector_search_content: {
        Args: {
          filter_days?: number
          filter_source?: string
          match_count?: number
          match_threshold?: number
          query_embedding: string
        }
        Returns: {
          body_excerpt: string
          created_at: string
          similarity: number
          source_id: string
          source_table: string
          summary: string
          title: string
        }[]
      }
      vector_search_news: {
        Args: {
          filter_category?: string
          filter_days?: number
          match_count?: number
          match_threshold?: number
          query_embedding: string
        }
        Returns: {
          category: Database["public"]["Enums"]["news_category"]
          id: string
          published_at: string
          similarity: number
          summary: string
          title: string
          url: string
        }[]
      }
      vector_search_transcripts: {
        Args: {
          filter_days?: number
          match_count?: number
          match_threshold?: number
          query_embedding: string
        }
        Returns: {
          audio_url: string
          content: string
          curator_note: string
          end_seconds: number
          episode_id: string
          episode_title: string
          published_at: string
          segment_id: string
          similarity: number
          source_name: string
          speaker: string
          start_seconds: number
          youtube_url: string
        }[]
      }
    }
    Enums: {
      news_category: "regulatory" | "corporate" | "macro" | "international"
      persona_decision_style:
        | "data_driven"
        | "consensus_seeking"
        | "risk_averse"
        | "opportunistic"
        | "process_oriented"
      persona_market_segment:
        | "sme"
        | "public_company"
        | "family_office"
        | "hnw"
        | "startup"
        | "superannuation"
      persona_sophistication_level: "novice" | "intermediate" | "expert"
      stakeholder_role:
        | "CFO"
        | "CEO"
        | "HR"
        | "Treasury"
        | "PeopleOps"
        | "Other"
      trigger_event_type:
        | "FASB_CHANGE"
        | "EMPLOYEE_BTC_REQUEST"
        | "REGULATORY_UPDATE"
        | "OTHER"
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
      news_category: ["regulatory", "corporate", "macro", "international"],
      persona_decision_style: [
        "data_driven",
        "consensus_seeking",
        "risk_averse",
        "opportunistic",
        "process_oriented",
      ],
      persona_market_segment: [
        "sme",
        "public_company",
        "family_office",
        "hnw",
        "startup",
        "superannuation",
      ],
      persona_sophistication_level: ["novice", "intermediate", "expert"],
      stakeholder_role: ["CFO", "CEO", "HR", "Treasury", "PeopleOps", "Other"],
      trigger_event_type: [
        "FASB_CHANGE",
        "EMPLOYEE_BTC_REQUEST",
        "REGULATORY_UPDATE",
        "OTHER",
      ],
    },
  },
} as const
