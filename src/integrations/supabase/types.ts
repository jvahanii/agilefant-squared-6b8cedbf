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
      application_lists: {
        Row: {
          applicant: string | null
          backlog_id: string
          created_at: string
          tree_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          applicant?: string | null
          backlog_id: string
          created_at?: string
          tree_id: string
          user_id: string
        }
        Update: {
          applicant?: string | null
          backlog_id?: string
          created_at?: string
          tree_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "application_lists_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      application_runs: {
        Row: {
          applicant: string | null
          attempts: number
          backlog_id: string
          created_at: string
          finished_at: string | null
          id: string
          note: string | null
          organization_id: string
          ready_to_send_at: string | null
          requested_by: string
          started_at: string | null
          status: string
          title: string
          tree_id: string
          url: string
          work_item_id: string
        }
        ComputedFields: never
        Insert: {
          applicant?: string | null
          attempts?: number
          backlog_id: string
          created_at?: string
          finished_at?: string | null
          id?: string
          note?: string | null
          organization_id: string
          ready_to_send_at?: string | null
          requested_by?: string
          started_at?: string | null
          status?: string
          title: string
          tree_id: string
          url: string
          work_item_id: string
        }
        Update: {
          applicant?: string | null
          attempts?: number
          backlog_id?: string
          created_at?: string
          finished_at?: string | null
          id?: string
          note?: string | null
          organization_id?: string
          ready_to_send_at?: string | null
          requested_by?: string
          started_at?: string | null
          status?: string
          title?: string
          tree_id?: string
          url?: string
          work_item_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "application_runs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "application_runs_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      backlog_scrambles: {
        Row: {
          backlog_id: string
          created_at: string
          organization_id: string
          original_name: string
          scrambled_by: string | null
          with_backlog_id: string | null
        }
        ComputedFields: never
        Insert: {
          backlog_id: string
          created_at?: string
          organization_id: string
          original_name: string
          scrambled_by?: string | null
          with_backlog_id?: string | null
        }
        Update: {
          backlog_id?: string
          created_at?: string
          organization_id?: string
          original_name?: string
          scrambled_by?: string | null
          with_backlog_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "backlog_scrambles_backlog_id_fkey"
            columns: ["backlog_id"]
            isOneToOne: true
            referencedRelation: "backlogs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlog_scrambles_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlog_scrambles_scrambled_by_fkey"
            columns: ["scrambled_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlog_scrambles_with_backlog_id_fkey"
            columns: ["with_backlog_id"]
            isOneToOne: false
            referencedRelation: "backlogs"
            referencedColumns: ["id"]
          },
        ]
      }
      backlog_statuses: {
        Row: {
          backlog_id: string
          color: string
          created_at: string
          id: string
          key: string
          label: string
          rank: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          backlog_id: string
          color?: string
          created_at?: string
          id?: string
          key: string
          label: string
          rank?: number
          updated_at?: string
        }
        Update: {
          backlog_id?: string
          color?: string
          created_at?: string
          id?: string
          key?: string
          label?: string
          rank?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "backlog_statuses_backlog_id_fkey"
            columns: ["backlog_id"]
            isOneToOne: false
            referencedRelation: "backlogs"
            referencedColumns: ["id"]
          },
        ]
      }
      backlog_tree_shares: {
        Row: {
          created_at: string | null
          id: string
          organization_id: string
          tree_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          organization_id: string
          tree_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          organization_id?: string
          tree_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "backlog_tree_shares_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      backlog_trees: {
        Row: {
          id: string
          name: string
          organization_id: string | null
          points_enabled: boolean | null
          rank: number
        }
        ComputedFields: never
        Insert: {
          id: string
          name: string
          organization_id?: string | null
          points_enabled?: boolean | null
          rank?: number
        }
        Update: {
          id?: string
          name?: string
          organization_id?: string | null
          points_enabled?: boolean | null
          rank?: number
        }
        Relationships: [
          {
            foreignKeyName: "backlog_trees_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      backlogs: {
        Row: {
          created_dates_enabled: boolean
          id: string
          name: string
          organization_id: string | null
          parent_id: string | null
          points: number | null
          rank: number
          ratings_enabled: boolean
          start_end_dates_enabled: boolean
          tree_id: string
          view_mode: string
        }
        ComputedFields: never
        Insert: {
          created_dates_enabled?: boolean
          id: string
          name: string
          organization_id?: string | null
          parent_id?: string | null
          points?: number | null
          rank?: number
          ratings_enabled?: boolean
          start_end_dates_enabled?: boolean
          tree_id: string
          view_mode?: string
        }
        Update: {
          created_dates_enabled?: boolean
          id?: string
          name?: string
          organization_id?: string | null
          parent_id?: string | null
          points?: number | null
          rank?: number
          ratings_enabled?: boolean
          start_end_dates_enabled?: boolean
          tree_id?: string
          view_mode?: string
        }
        Relationships: [
          {
            foreignKeyName: "backlogs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlogs_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "backlogs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "backlogs_tree_id_fkey"
            columns: ["tree_id"]
            isOneToOne: false
            referencedRelation: "backlog_trees"
            referencedColumns: ["id"]
          },
        ]
      }
      career_page_seen_postings: {
        Row: {
          organization_id: string
          query_id: string
          seen_at: string
          url: string
        }
        ComputedFields: never
        Insert: {
          organization_id: string
          query_id: string
          seen_at?: string
          url: string
        }
        Update: {
          organization_id?: string
          query_id?: string
          seen_at?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "career_page_seen_postings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "career_page_seen_postings_query_id_fkey"
            columns: ["query_id"]
            isOneToOne: false
            referencedRelation: "gmail_import_queries"
            referencedColumns: ["id"]
          },
        ]
      }
      change_log: {
        Row: {
          action: string
          created_at: string
          details: string | null
          entity_id: string | null
          entity_name: string | null
          entity_type: string
          id: string
          organization_id: string
          user_email: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          details?: string | null
          entity_id?: string | null
          entity_name?: string | null
          entity_type: string
          id?: string
          organization_id: string
          user_email?: string | null
          user_id: string
        }
        Update: {
          action?: string
          created_at?: string
          details?: string | null
          entity_id?: string | null
          entity_name?: string | null
          entity_type?: string
          id?: string
          organization_id?: string
          user_email?: string | null
          user_id?: string
        }
        Relationships: []
      }
      db_io_snapshots: {
        Row: {
          archived_count: number | null
          blks_read: number
          taken_at: string
          temp_bytes: number
          temp_files: number
          wal_bytes: number
        }
        ComputedFields: never
        Insert: {
          archived_count?: number | null
          blks_read: number
          taken_at?: string
          temp_bytes: number
          temp_files: number
          wal_bytes: number
        }
        Update: {
          archived_count?: number | null
          blks_read?: number
          taken_at?: string
          temp_bytes?: number
          temp_files?: number
          wal_bytes?: number
        }
        Relationships: []
      }
      deleted_work_items: {
        Row: {
          children: NonNullable<Json>
          deleted_at: string
          deleted_by: string | null
          id: number
          item: NonNullable<Json>
          organization_id: string
          work_item_id: string
        }
        ComputedFields: never
        Insert: {
          children: NonNullable<Json>
          deleted_at?: string
          deleted_by?: string | null
          id?: never
          item: NonNullable<Json>
          organization_id: string
          work_item_id: string
        }
        Update: {
          children?: NonNullable<Json>
          deleted_at?: string
          deleted_by?: string | null
          id?: never
          item?: NonNullable<Json>
          organization_id?: string
          work_item_id?: string
        }
        Relationships: []
      }
      github_repo_integrations: {
        Row: {
          created_at: string
          enabled: boolean
          id: string
          organization_id: string
          repo_full_name: string
          updated_at: string
          webhook_secret: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          enabled?: boolean
          id?: string
          organization_id: string
          repo_full_name: string
          updated_at?: string
          webhook_secret: string
        }
        Update: {
          created_at?: string
          enabled?: boolean
          id?: string
          organization_id?: string
          repo_full_name?: string
          updated_at?: string
          webhook_secret?: string
        }
        Relationships: []
      }
      github_repo_targets: {
        Row: {
          backlog_id: string
          created_at: string
          id: string
          integration_id: string
          organization_id: string
          tree_id: string
        }
        ComputedFields: never
        Insert: {
          backlog_id: string
          created_at?: string
          id?: string
          integration_id: string
          organization_id: string
          tree_id: string
        }
        Update: {
          backlog_id?: string
          created_at?: string
          id?: string
          integration_id?: string
          organization_id?: string
          tree_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "github_repo_targets_integration_id_fkey"
            columns: ["integration_id"]
            isOneToOne: false
            referencedRelation: "github_repo_integrations"
            referencedColumns: ["id"]
          },
        ]
      }
      gmail_connections: {
        Row: {
          connected_email: string | null
          connection_key_encrypted: string
          created_at: string
          id: string
          organization_id: string | null
          provider: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          connected_email?: string | null
          connection_key_encrypted: string
          created_at?: string
          id?: string
          organization_id?: string | null
          provider?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          connected_email?: string | null
          connection_key_encrypted?: string
          created_at?: string
          id?: string
          organization_id?: string | null
          provider?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "gmail_connections_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gmail_connections_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      gmail_import_queries: {
        Row: {
          auto_place_backlog_id: string | null
          auto_place_dated_backlog_id: string | null
          auto_place_mirror_backlog_id: string | null
          auto_place_second_mirror_backlog_id: string | null
          auto_place_undated_backlog_id: string | null
          backlog_id: string
          career_pages: string[]
          created_at: string
          frequency: string
          id: string
          import_mode: string
          last_run_at: string | null
          last_run_status: string | null
          name: string | null
          organization_id: string
          query: string
          run_at_hour: number | null
          run_at_timezone: string | null
          schedule_enabled: boolean
          tree_id: string
          updated_at: string
          user_id: string
          write_applications: boolean
        }
        ComputedFields: never
        Insert: {
          auto_place_backlog_id?: string | null
          auto_place_dated_backlog_id?: string | null
          auto_place_mirror_backlog_id?: string | null
          auto_place_second_mirror_backlog_id?: string | null
          auto_place_undated_backlog_id?: string | null
          backlog_id: string
          career_pages?: string[]
          created_at?: string
          frequency?: string
          id?: string
          import_mode?: string
          last_run_at?: string | null
          last_run_status?: string | null
          name?: string | null
          organization_id: string
          query: string
          run_at_hour?: number | null
          run_at_timezone?: string | null
          schedule_enabled?: boolean
          tree_id: string
          updated_at?: string
          user_id: string
          write_applications?: boolean
        }
        Update: {
          auto_place_backlog_id?: string | null
          auto_place_dated_backlog_id?: string | null
          auto_place_mirror_backlog_id?: string | null
          auto_place_second_mirror_backlog_id?: string | null
          auto_place_undated_backlog_id?: string | null
          backlog_id?: string
          career_pages?: string[]
          created_at?: string
          frequency?: string
          id?: string
          import_mode?: string
          last_run_at?: string | null
          last_run_status?: string | null
          name?: string | null
          organization_id?: string
          query?: string
          run_at_hour?: number | null
          run_at_timezone?: string | null
          schedule_enabled?: boolean
          tree_id?: string
          updated_at?: string
          user_id?: string
          write_applications?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "gmail_import_queries_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gmail_import_queries_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      gmail_imported_links: {
        Row: {
          created_at: string
          gmail_message_id: string
          id: string
          normalized_url: string
          organization_id: string
          query_id: string | null
          work_item_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          gmail_message_id: string
          id?: string
          normalized_url: string
          organization_id: string
          query_id?: string | null
          work_item_id?: string | null
        }
        Update: {
          created_at?: string
          gmail_message_id?: string
          id?: string
          normalized_url?: string
          organization_id?: string
          query_id?: string | null
          work_item_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "gmail_imported_links_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gmail_imported_links_query_id_fkey"
            columns: ["query_id"]
            isOneToOne: false
            referencedRelation: "gmail_import_queries"
            referencedColumns: ["id"]
          },
        ]
      }
      gmail_shared_connector_organizations: {
        Row: {
          created_at: string
          organization_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          organization_id: string
        }
        Update: {
          created_at?: string
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "gmail_shared_connector_organizations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      jira_connections: {
        Row: {
          backlog_id: string
          base_url: string
          created_at: string
          created_by: string | null
          drain_until: string | null
          email: string
          enabled: boolean
          function_url: string | null
          id: string
          issue_types: Json | null
          last_error: string | null
          last_synced_at: string | null
          organization_id: string
          points_field: string | null
          project_id: string | null
          project_key: string
          project_name: string | null
          tree_id: string
          updated_at: string
          webhook_secret: string
          webhook_url: string | null
        }
        ComputedFields: never
        Insert: {
          backlog_id: string
          base_url: string
          created_at?: string
          created_by?: string | null
          drain_until?: string | null
          email: string
          enabled?: boolean
          function_url?: string | null
          id?: string
          issue_types?: Json | null
          last_error?: string | null
          last_synced_at?: string | null
          organization_id: string
          points_field?: string | null
          project_id?: string | null
          project_key: string
          project_name?: string | null
          tree_id: string
          updated_at?: string
          webhook_secret?: string
          webhook_url?: string | null
        }
        Update: {
          backlog_id?: string
          base_url?: string
          created_at?: string
          created_by?: string | null
          drain_until?: string | null
          email?: string
          enabled?: boolean
          function_url?: string | null
          id?: string
          issue_types?: Json | null
          last_error?: string | null
          last_synced_at?: string | null
          organization_id?: string
          points_field?: string | null
          project_id?: string | null
          project_key?: string
          project_name?: string | null
          tree_id?: string
          updated_at?: string
          webhook_secret?: string
          webhook_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "jira_connections_backlog_id_fkey"
            columns: ["backlog_id"]
            isOneToOne: true
            referencedRelation: "backlogs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "jira_connections_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "jira_connections_tree_id_fkey"
            columns: ["tree_id"]
            isOneToOne: false
            referencedRelation: "backlog_trees"
            referencedColumns: ["id"]
          },
        ]
      }
      jira_issue_links: {
        Row: {
          agreed: Json | null
          connection_id: string
          jira_issue_id: string
          jira_key: string
          jira_type: string
          last_error: string | null
          organization_id: string
          stopped: boolean
          synced_at: string
          work_item_id: string
        }
        ComputedFields: never
        Insert: {
          agreed?: Json | null
          connection_id: string
          jira_issue_id: string
          jira_key: string
          jira_type: string
          last_error?: string | null
          organization_id: string
          stopped?: boolean
          synced_at?: string
          work_item_id: string
        }
        Update: {
          agreed?: Json | null
          connection_id?: string
          jira_issue_id?: string
          jira_key?: string
          jira_type?: string
          last_error?: string | null
          organization_id?: string
          stopped?: boolean
          synced_at?: string
          work_item_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "jira_issue_links_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "jira_connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "jira_issue_links_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      jira_sync_queue: {
        Row: {
          attempts: number
          connection_id: string | null
          done_at: string | null
          error: string | null
          id: number
          kind: string
          organization_id: string
          queued_at: string
          ref: string | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          connection_id?: string | null
          done_at?: string | null
          error?: string | null
          id?: number
          kind: string
          organization_id: string
          queued_at?: string
          ref?: string | null
        }
        Update: {
          attempts?: number
          connection_id?: string | null
          done_at?: string | null
          error?: string | null
          id?: number
          kind?: string
          organization_id?: string
          queued_at?: string
          ref?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "jira_sync_queue_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "jira_connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "jira_sync_queue_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      label_assignments: {
        Row: {
          created_at: string
          entity_id: string
          entity_type: string
          id: string
          label_id: string
          organization_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          entity_id: string
          entity_type: string
          id?: string
          label_id: string
          organization_id: string
        }
        Update: {
          created_at?: string
          entity_id?: string
          entity_type?: string
          id?: string
          label_id?: string
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "label_assignments_label_id_fkey"
            columns: ["label_id"]
            isOneToOne: false
            referencedRelation: "labels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "label_assignments_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      labels: {
        Row: {
          color: string
          created_at: string
          id: string
          name: string
          organization_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          color?: string
          created_at?: string
          id?: string
          name: string
          organization_id: string
          updated_at?: string
        }
        Update: {
          color?: string
          created_at?: string
          id?: string
          name?: string
          organization_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "labels_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      memberships: {
        Row: {
          created_at: string
          id: string
          organization_id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          organization_id: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          organization_id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "memberships_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "memberships_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      onboarding_emails: {
        Row: {
          claimed_at: string
          error: string | null
          had_items: boolean | null
          sent_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          claimed_at?: string
          error?: string | null
          had_items?: boolean | null
          sent_at?: string | null
          user_id: string
        }
        Update: {
          claimed_at?: string
          error?: string | null
          had_items?: boolean | null
          sent_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "onboarding_emails_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      onboarding_feedback: {
        Row: {
          answer: string
          created_at: string
          id: string
          organization_id: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          answer: string
          created_at?: string
          id?: string
          organization_id?: string | null
          user_id?: string | null
        }
        Update: {
          answer?: string
          created_at?: string
          id?: string
          organization_id?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "onboarding_feedback_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "onboarding_feedback_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      onboarding_steps: {
        Row: {
          created_at: string
          day: string
          id: number
          step: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          day?: string
          id?: never
          step: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          day?: string
          id?: never
          step?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "onboarding_steps_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_backup_parts: {
        Row: {
          backup_id: string
          data: NonNullable<Json>
          part: string
          row_count: number
          seq: number
        }
        ComputedFields: never
        Insert: {
          backup_id: string
          data: NonNullable<Json>
          part: string
          row_count: number
          seq: number
        }
        Update: {
          backup_id?: string
          data?: NonNullable<Json>
          part?: string
          row_count?: number
          seq?: number
        }
        Relationships: [
          {
            foreignKeyName: "organization_backup_parts_backup_id_fkey"
            columns: ["backup_id"]
            isOneToOne: false
            referencedRelation: "organization_backups"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_backups: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          kind: string
          note: string | null
          organization_id: string
          size_bytes: number
          snapshot: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          note?: string | null
          organization_id: string
          size_bytes?: number
          snapshot: NonNullable<Json>
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          note?: string | null
          organization_id?: string
          size_bytes?: number
          snapshot?: NonNullable<Json>
        }
        Relationships: []
      }
      organization_google_oauth_clients: {
        Row: {
          client_id: string
          client_secret_encrypted: string
          created_at: string
          organization_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          client_id: string
          client_secret_encrypted: string
          created_at?: string
          organization_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          client_id?: string
          client_secret_encrypted?: string
          created_at?: string
          organization_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "organization_google_oauth_clients_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_google_oauth_clients_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_invites: {
        Row: {
          created_at: string
          created_by: string
          expires_at: string | null
          id: string
          max_uses: number | null
          organization_id: string
          role: Database["public"]["Enums"]["app_role"]
          token: string
          use_count: number
          invite_works: boolean | null
        }
        ComputedFields: "invite_works"
        Insert: {
          created_at?: string
          created_by: string
          expires_at?: string | null
          id?: string
          max_uses?: number | null
          organization_id: string
          role?: Database["public"]["Enums"]["app_role"]
          token?: string
          use_count?: number
        }
        Update: {
          created_at?: string
          created_by?: string
          expires_at?: string | null
          id?: string
          max_uses?: number | null
          organization_id?: string
          role?: Database["public"]["Enums"]["app_role"]
          token?: string
          use_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "organization_invites_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_settings: {
        Row: {
          boards_enabled: boolean
          burnups_enabled: boolean
          created_at: string
          created_dates_enabled: boolean
          custom_statuses_enabled: boolean
          deadlines_enabled: boolean
          id: string
          labels_enabled: boolean
          organization_id: string
          persist_notifications_enabled: boolean
          points_enabled: boolean
          public_links_enabled: boolean
          ratings_enabled: boolean
          savings_income_enabled: boolean
          scrambling_enabled: boolean
          start_end_dates_enabled: boolean
          time_logging_enabled: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          boards_enabled?: boolean
          burnups_enabled?: boolean
          created_at?: string
          created_dates_enabled?: boolean
          custom_statuses_enabled?: boolean
          deadlines_enabled?: boolean
          id?: string
          labels_enabled?: boolean
          organization_id: string
          persist_notifications_enabled?: boolean
          points_enabled?: boolean
          public_links_enabled?: boolean
          ratings_enabled?: boolean
          savings_income_enabled?: boolean
          scrambling_enabled?: boolean
          start_end_dates_enabled?: boolean
          time_logging_enabled?: boolean
          updated_at?: string
        }
        Update: {
          boards_enabled?: boolean
          burnups_enabled?: boolean
          created_at?: string
          created_dates_enabled?: boolean
          custom_statuses_enabled?: boolean
          deadlines_enabled?: boolean
          id?: string
          labels_enabled?: boolean
          organization_id?: string
          persist_notifications_enabled?: boolean
          points_enabled?: boolean
          public_links_enabled?: boolean
          ratings_enabled?: boolean
          savings_income_enabled?: boolean
          scrambling_enabled?: boolean
          start_end_dates_enabled?: boolean
          time_logging_enabled?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      organization_use: {
        Row: {
          opened_at: string
          organization_id: string
        }
        ComputedFields: never
        Insert: {
          opened_at?: string
          organization_id: string
        }
        Update: {
          opened_at?: string
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_use_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          created_at: string
          id: string
          name: string
          slug: string
          stripe_customer_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          slug: string
          stripe_customer_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          slug?: string
          stripe_customer_id?: string | null
        }
        Relationships: []
      }
      posting_checks: {
        Row: {
          checked_at: string
          closed: boolean
          deadline: string | null
          target: string
          target_hash: string
        }
        ComputedFields: never
        Insert: {
          checked_at?: string
          closed: boolean
          deadline?: string | null
          target: string
          target_hash: string
        }
        Update: {
          checked_at?: string
          closed?: boolean
          deadline?: string | null
          target?: string
          target_hash?: string
        }
        Relationships: []
      }
      posting_language: {
        Row: {
          basis: string | null
          evidence: string | null
          finnish: string | null
          read_at: string
          url_hash: string
        }
        ComputedFields: never
        Insert: {
          basis?: string | null
          evidence?: string | null
          finnish?: string | null
          read_at?: string
          url_hash: string
        }
        Update: {
          basis?: string | null
          evidence?: string | null
          finnish?: string | null
          read_at?: string
          url_hash?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          clerk_id: string | null
          created_at: string
          email: string | null
          full_name: string | null
          id: string
          is_superuser: boolean
          product_emails_off: boolean
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          clerk_id?: string | null
          created_at?: string
          email?: string | null
          full_name?: string | null
          id: string
          is_superuser?: boolean
          product_emails_off?: boolean
        }
        Update: {
          avatar_url?: string | null
          clerk_id?: string | null
          created_at?: string
          email?: string | null
          full_name?: string | null
          id?: string
          is_superuser?: boolean
          product_emails_off?: boolean
        }
        Relationships: []
      }
      published_backlog_cache: {
        Row: {
          built_at: string
          fingerprint: string
          payload: NonNullable<Json>
          token: string
        }
        ComputedFields: never
        Insert: {
          built_at?: string
          fingerprint: string
          payload: NonNullable<Json>
          token: string
        }
        Update: {
          built_at?: string
          fingerprint?: string
          payload?: NonNullable<Json>
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "published_backlog_cache_token_fkey"
            columns: ["token"]
            isOneToOne: true
            referencedRelation: "published_links"
            referencedColumns: ["token"]
          },
        ]
      }
      published_link_settings: {
        Row: {
          backlog_id: string | null
          hidden_attributes: string[]
          id: string
          job_filters: boolean
          tree_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          backlog_id?: string | null
          hidden_attributes?: string[]
          id?: string
          job_filters?: boolean
          tree_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          backlog_id?: string | null
          hidden_attributes?: string[]
          id?: string
          job_filters?: boolean
          tree_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "published_link_settings_backlog_id_fkey"
            columns: ["backlog_id"]
            isOneToOne: false
            referencedRelation: "backlogs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "published_link_settings_tree_id_fkey"
            columns: ["tree_id"]
            isOneToOne: false
            referencedRelation: "backlog_trees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "published_link_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      published_links: {
        Row: {
          backlog_id: string | null
          created_at: string
          created_by: string | null
          organization_id: string
          token: string
          tree_id: string
        }
        ComputedFields: never
        Insert: {
          backlog_id?: string | null
          created_at?: string
          created_by?: string | null
          organization_id: string
          token: string
          tree_id: string
        }
        Update: {
          backlog_id?: string | null
          created_at?: string
          created_by?: string | null
          organization_id?: string
          token?: string
          tree_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "published_links_backlog_id_fkey"
            columns: ["backlog_id"]
            isOneToOne: false
            referencedRelation: "backlogs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "published_links_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "published_links_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "published_links_tree_id_fkey"
            columns: ["tree_id"]
            isOneToOne: false
            referencedRelation: "backlog_trees"
            referencedColumns: ["id"]
          },
        ]
      }
      published_list_copies: {
        Row: {
          backlog_id: string
          created_at: string
          created_by: string | null
          expired_backlog_id: string | null
          filled_at: string | null
          id: string
          organization_id: string
          token: string
        }
        ComputedFields: never
        Insert: {
          backlog_id: string
          created_at?: string
          created_by?: string | null
          expired_backlog_id?: string | null
          filled_at?: string | null
          id?: string
          organization_id: string
          token: string
        }
        Update: {
          backlog_id?: string
          created_at?: string
          created_by?: string | null
          expired_backlog_id?: string | null
          filled_at?: string | null
          id?: string
          organization_id?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "published_list_copies_backlog_id_fkey"
            columns: ["backlog_id"]
            isOneToOne: false
            referencedRelation: "backlogs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "published_list_copies_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      published_list_copy_expired: {
        Row: {
          copy_id: string
          moved_at: string
          work_item_id: string
        }
        ComputedFields: never
        Insert: {
          copy_id: string
          moved_at?: string
          work_item_id: string
        }
        Update: {
          copy_id?: string
          moved_at?: string
          work_item_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "published_list_copy_expired_copy_id_fkey"
            columns: ["copy_id"]
            isOneToOne: false
            referencedRelation: "published_list_copies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "published_list_copy_expired_work_item_id_fkey"
            columns: ["work_item_id"]
            isOneToOne: false
            referencedRelation: "work_items"
            referencedColumns: ["id"]
          },
        ]
      }
      published_list_copy_items: {
        Row: {
          copy_id: string
          received_at: string
          source_item_id: string
          work_item_id: string | null
        }
        ComputedFields: never
        Insert: {
          copy_id: string
          received_at?: string
          source_item_id: string
          work_item_id?: string | null
        }
        Update: {
          copy_id?: string
          received_at?: string
          source_item_id?: string
          work_item_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "published_list_copy_items_copy_id_fkey"
            columns: ["copy_id"]
            isOneToOne: false
            referencedRelation: "published_list_copies"
            referencedColumns: ["id"]
          },
        ]
      }
      row_deletions: {
        Row: {
          deleted_at: string
          kind: string
          organization_id: string
          row_key: string
        }
        ComputedFields: never
        Insert: {
          deleted_at?: string
          kind: string
          organization_id: string
          row_key: string
        }
        Update: {
          deleted_at?: string
          kind?: string
          organization_id?: string
          row_key?: string
        }
        Relationships: []
      }
      scramble_pins: {
        Row: {
          created_at: string
          organization_id: string
          pin_hash: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          organization_id: string
          pin_hash: string
          user_id: string
        }
        Update: {
          created_at?: string
          organization_id?: string
          pin_hash?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "scramble_pins_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "scramble_pins_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      team_members: {
        Row: {
          created_at: string
          id: string
          team_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          team_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          team_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_members_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      teams: {
        Row: {
          created_at: string
          id: string
          name: string
          organization_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          organization_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "teams_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      time_entries: {
        Row: {
          backlog_id: string | null
          created_at: string
          duration_minutes: number
          id: string
          note: string | null
          organization_id: string
          spent_date: string
          tree_id: string | null
          user_id: string
          work_item_id: string | null
        }
        ComputedFields: never
        Insert: {
          backlog_id?: string | null
          created_at?: string
          duration_minutes: number
          id?: string
          note?: string | null
          organization_id: string
          spent_date?: string
          tree_id?: string | null
          user_id: string
          work_item_id?: string | null
        }
        Update: {
          backlog_id?: string | null
          created_at?: string
          duration_minutes?: number
          id?: string
          note?: string | null
          organization_id?: string
          spent_date?: string
          tree_id?: string | null
          user_id?: string
          work_item_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "time_entries_tree_id_fkey"
            columns: ["tree_id"]
            isOneToOne: false
            referencedRelation: "backlog_trees"
            referencedColumns: ["id"]
          },
        ]
      }
      tree_financial_targets: {
        Row: {
          amount: number
          created_at: string
          currency: string
          id: string
          metric: string
          organization_id: string
          tree_id: string
          updated_at: string
          year: number
        }
        ComputedFields: never
        Insert: {
          amount?: number
          created_at?: string
          currency?: string
          id?: string
          metric?: string
          organization_id: string
          tree_id: string
          updated_at?: string
          year: number
        }
        Update: {
          amount?: number
          created_at?: string
          currency?: string
          id?: string
          metric?: string
          organization_id?: string
          tree_id?: string
          updated_at?: string
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "tree_financial_targets_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tree_financial_targets_tree_id_fkey"
            columns: ["tree_id"]
            isOneToOne: false
            referencedRelation: "backlog_trees"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_integrations: {
        Row: {
          backlog_id: string
          chat_id: string | null
          created_at: string
          enabled: boolean
          id: string
          label: string
          last_received_at: string | null
          min_fragment_length: number
          organization_id: string
          split_delimiters: string
          split_on_newline: boolean
          split_on_space: boolean
          tree_id: string
          updated_at: string
          webhook_secret: string
        }
        ComputedFields: never
        Insert: {
          backlog_id: string
          chat_id?: string | null
          created_at?: string
          enabled?: boolean
          id?: string
          label?: string
          last_received_at?: string | null
          min_fragment_length?: number
          organization_id: string
          split_delimiters?: string
          split_on_newline?: boolean
          split_on_space?: boolean
          tree_id: string
          updated_at?: string
          webhook_secret: string
        }
        Update: {
          backlog_id?: string
          chat_id?: string | null
          created_at?: string
          enabled?: boolean
          id?: string
          label?: string
          last_received_at?: string | null
          min_fragment_length?: number
          organization_id?: string
          split_delimiters?: string
          split_on_newline?: boolean
          split_on_space?: boolean
          tree_id?: string
          updated_at?: string
          webhook_secret?: string
        }
        Relationships: []
      }
      work_item_backlog_ranks: {
        Row: {
          backlog_id: string
          changed_at: string
          created_at: string
          id: string
          organization_id: string
          rank: number
          work_item_id: string
        }
        ComputedFields: never
        Insert: {
          backlog_id: string
          changed_at?: string
          created_at?: string
          id?: string
          organization_id: string
          rank?: number
          work_item_id: string
        }
        Update: {
          backlog_id?: string
          changed_at?: string
          created_at?: string
          id?: string
          organization_id?: string
          rank?: number
          work_item_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_item_backlog_ranks_work_item_id_fkey"
            columns: ["work_item_id"]
            isOneToOne: false
            referencedRelation: "work_items"
            referencedColumns: ["id"]
          },
        ]
      }
      work_item_board_ranks: {
        Row: {
          backlog_id: string
          changed_at: string
          created_at: string
          id: string
          organization_id: string
          rank: number
          work_item_id: string
        }
        ComputedFields: never
        Insert: {
          backlog_id: string
          changed_at?: string
          created_at?: string
          id?: string
          organization_id: string
          rank?: number
          work_item_id: string
        }
        Update: {
          backlog_id?: string
          changed_at?: string
          created_at?: string
          id?: string
          organization_id?: string
          rank?: number
          work_item_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_item_board_ranks_work_item_id_fkey"
            columns: ["work_item_id"]
            isOneToOne: false
            referencedRelation: "work_items"
            referencedColumns: ["id"]
          },
        ]
      }
      work_item_chart_prefs: {
        Row: {
          created_at: string
          id: string
          metric: string
          organization_id: string
          scope_id: string
          scope_kind: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          metric: string
          organization_id: string
          scope_id: string
          scope_kind: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          metric?: string
          organization_id?: string
          scope_id?: string
          scope_kind?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_item_chart_prefs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      work_item_financials: {
        Row: {
          actual_income_by_month: NonNullable<Json>
          actual_savings_by_month: NonNullable<Json>
          created_at: string
          currency: string
          id: string
          income_by_month: NonNullable<Json>
          monthly_income: number
          monthly_savings: number
          organization_id: string
          savings_by_month: NonNullable<Json>
          updated_at: string
          work_item_id: string
        }
        ComputedFields: never
        Insert: {
          actual_income_by_month?: NonNullable<Json>
          actual_savings_by_month?: NonNullable<Json>
          created_at?: string
          currency?: string
          id?: string
          income_by_month?: NonNullable<Json>
          monthly_income?: number
          monthly_savings?: number
          organization_id: string
          savings_by_month?: NonNullable<Json>
          updated_at?: string
          work_item_id: string
        }
        Update: {
          actual_income_by_month?: NonNullable<Json>
          actual_savings_by_month?: NonNullable<Json>
          created_at?: string
          currency?: string
          id?: string
          income_by_month?: NonNullable<Json>
          monthly_income?: number
          monthly_savings?: number
          organization_id?: string
          savings_by_month?: NonNullable<Json>
          updated_at?: string
          work_item_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_item_financials_work_item_id_fkey"
            columns: ["work_item_id"]
            isOneToOne: true
            referencedRelation: "work_items"
            referencedColumns: ["id"]
          },
        ]
      }
      work_item_history: {
        Row: {
          backlog_assignments: NonNullable<Json>
          event: string
          existed: boolean
          id: string
          organization_id: string
          parent_id: string | null
          points: number | null
          snapshot_at: string
          status: string | null
          title: string | null
          work_item_id: string
        }
        ComputedFields: never
        Insert: {
          backlog_assignments?: NonNullable<Json>
          event: string
          existed: boolean
          id?: string
          organization_id: string
          parent_id?: string | null
          points?: number | null
          snapshot_at?: string
          status?: string | null
          title?: string | null
          work_item_id: string
        }
        Update: {
          backlog_assignments?: NonNullable<Json>
          event?: string
          existed?: boolean
          id?: string
          organization_id?: string
          parent_id?: string | null
          points?: number | null
          snapshot_at?: string
          status?: string | null
          title?: string | null
          work_item_id?: string
        }
        Relationships: []
      }
      work_item_hyperlinks: {
        Row: {
          alt_text: string
          changed_at: string
          created_at: string
          id: string
          jira_issue_link: string | null
          organization_id: string
          rank: number
          url: string
          work_item_id: string
        }
        ComputedFields: never
        Insert: {
          alt_text?: string
          changed_at?: string
          created_at?: string
          id?: string
          jira_issue_link?: string | null
          organization_id: string
          rank?: number
          url: string
          work_item_id: string
        }
        Update: {
          alt_text?: string
          changed_at?: string
          created_at?: string
          id?: string
          jira_issue_link?: string | null
          organization_id?: string
          rank?: number
          url?: string
          work_item_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_item_hyperlinks_work_item_id_fkey"
            columns: ["work_item_id"]
            isOneToOne: false
            referencedRelation: "work_items"
            referencedColumns: ["id"]
          },
        ]
      }
      work_item_scrambles: {
        Row: {
          created_at: string
          organization_id: string
          original_title: string
          scrambled_by: string | null
          with_backlog_id: string | null
          work_item_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          organization_id: string
          original_title: string
          scrambled_by?: string | null
          with_backlog_id?: string | null
          work_item_id: string
        }
        Update: {
          created_at?: string
          organization_id?: string
          original_title?: string
          scrambled_by?: string | null
          with_backlog_id?: string | null
          work_item_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_item_scrambles_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_item_scrambles_scrambled_by_fkey"
            columns: ["scrambled_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_item_scrambles_with_backlog_id_fkey"
            columns: ["with_backlog_id"]
            isOneToOne: false
            referencedRelation: "backlogs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_item_scrambles_work_item_id_fkey"
            columns: ["work_item_id"]
            isOneToOne: true
            referencedRelation: "work_items"
            referencedColumns: ["id"]
          },
        ]
      }
      work_item_snoozes: {
        Row: {
          created_at: string
          id: string
          note: string | null
          organization_id: string
          snoozed_until: string
          updated_at: string
          user_id: string
          work_item_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          note?: string | null
          organization_id: string
          snoozed_until: string
          updated_at?: string
          user_id: string
          work_item_id: string
        }
        Update: {
          created_at?: string
          id?: string
          note?: string | null
          organization_id?: string
          snoozed_until?: string
          updated_at?: string
          user_id?: string
          work_item_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_item_snoozes_work_item_id_fkey"
            columns: ["work_item_id"]
            isOneToOne: false
            referencedRelation: "work_items"
            referencedColumns: ["id"]
          },
        ]
      }
      work_item_team_assignments: {
        Row: {
          created_at: string
          id: string
          organization_id: string
          team_id: string
          work_item_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          organization_id: string
          team_id: string
          work_item_id: string
        }
        Update: {
          created_at?: string
          id?: string
          organization_id?: string
          team_id?: string
          work_item_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_item_team_assignments_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_item_team_assignments_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_item_team_assignments_work_item_id_fkey"
            columns: ["work_item_id"]
            isOneToOne: false
            referencedRelation: "work_items"
            referencedColumns: ["id"]
          },
        ]
      }
      work_items: {
        Row: {
          backlog_assignments: NonNullable<Json>
          changed_at: string
          created_on: string | null
          deadline: string | null
          description: string | null
          ended_on: string | null
          id: string
          organization_id: string | null
          parent_id: string | null
          parent_id_overrides: NonNullable<Json>
          points: number | null
          rank: number
          rating: number | null
          respawn_enabled: boolean
          respawn_hour: number | null
          respawn_interval_days: number | null
          respawn_last_triggered_at: string | null
          respawn_minute: number | null
          started_on: string | null
          status: string
          title: string
        }
        ComputedFields: never
        Insert: {
          backlog_assignments?: NonNullable<Json>
          changed_at?: string
          created_on?: string | null
          deadline?: string | null
          description?: string | null
          ended_on?: string | null
          id: string
          organization_id?: string | null
          parent_id?: string | null
          parent_id_overrides?: NonNullable<Json>
          points?: number | null
          rank?: number
          rating?: number | null
          respawn_enabled?: boolean
          respawn_hour?: number | null
          respawn_interval_days?: number | null
          respawn_last_triggered_at?: string | null
          respawn_minute?: number | null
          started_on?: string | null
          status?: string
          title: string
        }
        Update: {
          backlog_assignments?: NonNullable<Json>
          changed_at?: string
          created_on?: string | null
          deadline?: string | null
          description?: string | null
          ended_on?: string | null
          id?: string
          organization_id?: string | null
          parent_id?: string | null
          parent_id_overrides?: NonNullable<Json>
          points?: number | null
          rank?: number
          rating?: number | null
          respawn_enabled?: boolean
          respawn_hour?: number | null
          respawn_interval_days?: number | null
          respawn_last_triggered_at?: string | null
          respawn_minute?: number | null
          started_on?: string | null
          status?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_items_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      accept_invite: { Args: { _token: string }; Returns: Json }
      add_new_published_items: {
        Args: { _copy_id: string; _limit?: number; _payload: Json }
        Returns: number
      }
      add_new_published_items_loudly: {
        Args: { _copy_id: string; _limit?: number; _payload: Json }
        Returns: number
      }
      apply_retention: { Args: Record<PropertyKey, never>; Returns: Json }
      bulk_delete_work_items: { Args: { _ids: string[] }; Returns: number }
      can_manage_invites: {
        Args: { _organization_id: string }
        Returns: boolean
      }
      can_view_org_labels: {
        Args: { _org_id: string; _user_id: string }
        Returns: boolean
      }
      check_or_set_scramble_pin: {
        Args: { _organization_id: string; _pin: string; _user_id: string }
        Returns: undefined
      }
      claim_onboarding_reminders: {
        Args: { _limit?: number }
        Returns: {
          email: string
          full_name: string
          items_added: number
          user_id: string
        }[]
      }
      cleanup_orphaned_users: {
        Args: { p_user_ids: string[] }
        Returns: undefined
      }
      copy_published_list: {
        Args: { _organization_id: string; _token: string }
        Returns: Json
      }
      count_onboarding_step: { Args: { _step: string }; Returns: undefined }
      create_invite_link: {
        Args: { _organization_id: string }
        Returns: string
      }
      create_organization_backup: {
        Args: { _kind?: string; _note?: string; _org_id: string }
        Returns: string
      }
      create_organization_backup_if_changed: {
        Args: { _org_id: string }
        Returns: string
      }
      create_organization_with_owner: {
        Args: { _name: string; _slug: string; _user_id: string }
        Returns: string
      }
      current_user_id: { Args: Record<PropertyKey, never>; Returns: string }
      db_io_report: { Args: { _hours?: number }; Returns: Json }
      delete_my_account: { Args: Record<PropertyKey, never>; Returns: Json }
      delete_organization_leftovers: {
        Args: { _org_id?: string }
        Returns: number
      }
      get_invite: { Args: { _token: string }; Returns: Json }
      get_invite_link: { Args: { _organization_id: string }; Returns: string }
      get_load_extras: { Args: { _org_id: string }; Returns: Json }
      get_org_changes: {
        Args: { _org_id: string; _since: string }
        Returns: Json
      }
      get_published_backlog: { Args: { _token: string }; Returns: Json }
      get_published_backlog_last: { Args: { _token: string }; Returns: Json }
      get_published_backlog_unchecked: {
        Args: { _token: string }
        Returns: Json
      }
      get_published_link_features: { Args: { _token: string }; Returns: Json }
      get_published_link_options: {
        Args: { _backlog_id: string; _tree_id: string }
        Returns: Json
      }
      get_tree_shares: {
        Args: { _tree_id: string }
        Returns: {
          org_id: string
          org_name: string
          share_id: string
        }[]
      }
      get_tree_sharing_info: {
        Args: { _exclude_org_id: string; _tree_id: string }
        Returns: {
          is_owner: boolean
          org_id: string
          org_name: string
        }[]
      }
      get_trees_sharing_info: {
        Args: { _exclude_org_id: string; _tree_ids: string[] }
        Returns: {
          is_owner: boolean
          org_id: string
          org_name: string
          tree_id: string
        }[]
      }
      get_user_memberships: {
        Args: { _user_id: string }
        Returns: {
          organization_id: string
          organization_name: string
          organization_slug: string
          role: Database["public"]["Enums"]["app_role"]
        }[]
      }
      get_work_item_ranks: { Args: { _org_ids: string[] }; Returns: Json }
      has_accessible_tree_assignment: {
        Args: { _assignments: Json; _user_id: string }
        Returns: boolean
      }
      has_org_role: {
        Args: {
          _org_id: string
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      has_scramble_pin: { Args: { _organization_id: string }; Returns: boolean }
      has_shared_tree_with_org: {
        Args: { _org_id: string; _user_id: string }
        Returns: boolean
      }
      invite_works: {
        Args: {
          _invite: Omit<
            Database["public"]["Tables"]["organization_invites"]["Row"],
            Database["public"]["Tables"]["organization_invites"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      is_backlog_accessible: {
        Args: { _backlog_id: string; _user_id: string }
        Returns: boolean
      }
      is_label_entity_accessible: {
        Args: { _entity_id: string; _entity_type: string; _user_id: string }
        Returns: boolean
      }
      is_member_of: {
        Args: { _org_id: string; _user_id: string }
        Returns: boolean
      }
      is_superuser: { Args: { _user_id: string }; Returns: boolean }
      is_tree_accessible: {
        Args: { _tree_id: string; _user_id: string }
        Returns: boolean
      }
      is_tree_admin: {
        Args: { _tree_id: string; _user_id: string }
        Returns: boolean
      }
      is_tree_owner_member: {
        Args: { _tree_id: string; _user_id: string }
        Returns: boolean
      }
      is_tree_shared_with_user: {
        Args: { _tree_id: string; _user_id: string }
        Returns: boolean
      }
      is_work_item_accessible: {
        Args: { _user_id: string; _work_item_id: string }
        Returns: boolean
      }
      jira_kick: { Args: Record<PropertyKey, never>; Returns: undefined }
      jira_list_items: {
        Args: { _org: string }
        Returns: {
          description: string
          id: string
          parent_id: string
          points: number
          status: string
          title: string
        }[]
      }
      jira_list_items_for: {
        Args: { _connection: string }
        Returns: {
          description: string
          id: string
          in_list: boolean
          parent_id: string
          points: number
          status: string
          title: string
        }[]
      }
      jira_queue_levels_check: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      jira_queue_links_check: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      jira_synced_ancestor: {
        Args: { _connection: string; _parent: string; _tree: string }
        Returns: boolean
      }
      jira_try_lock: {
        Args: { _org: string; _seconds?: number }
        Returns: boolean
      }
      jira_try_lock_connection: {
        Args: { _connection: string; _seconds?: number }
        Returns: boolean
      }
      jira_unlock: { Args: { _org: string }; Returns: undefined }
      jira_unlock_connection: {
        Args: { _connection: string }
        Returns: undefined
      }
      link_clerk_identity: { Args: Record<PropertyKey, never>; Returns: string }
      list_copies_in_organization: {
        Args: { _organization_id: string }
        Returns: {
          copied_list_id: string
          last_received_at: string
          public_token: string
        }[]
      }
      lookup_org_by_slug: {
        Args: { _slug: string }
        Returns: {
          id: string
          name: string
        }[]
      }
      may_hear_topic: { Args: { _topic: string }; Returns: boolean }
      move_expired_copied_ads: { Args: { _copy_id: string }; Returns: number }
      move_time_entries: {
        Args: { _entry_ids: string[]; _target_id: string; _target_kind: string }
        Returns: number
      }
      my_superuser_status: { Args: Record<PropertyKey, never>; Returns: Json }
      organization_backup_has: {
        Args: { _backup_id: string; _part: string }
        Returns: boolean
      }
      organization_backup_rows: {
        Args: { _backup_id: string; _part: string }
        Returns: {
          value: Json
        }[]
      }
      organization_changed_since: {
        Args: { _org_id: string; _since: string }
        Returns: boolean
      }
      organization_in_use: { Args: { _org_id: string }; Returns: boolean }
      public_links_enabled_for_tree: {
        Args: { _tree_id: string }
        Returns: boolean
      }
      publish_backlog_link: {
        Args: { _backlog_id?: string; _tree_id: string }
        Returns: string
      }
      publish_backlog_link_unchecked: {
        Args: { _backlog_id?: string; _tree_id: string }
        Returns: string
      }
      published_backlog_fingerprint: {
        Args: { _token: string }
        Returns: string
      }
      realtime_item_trees: {
        Args: { _work_item_id: string }
        Returns: string[]
      }
      realtime_partner_orgs: { Args: { _org: string }; Returns: string[] }
      realtime_tree_orgs: { Args: { _tree_ids: string[] }; Returns: string[] }
      redeem_invite: { Args: { _token: string }; Returns: Json }
      remove_tree_share_with_copy: {
        Args: { _share_id: string }
        Returns: undefined
      }
      rename_work_items_org_prefix: {
        Args: { _item_ids: string[]; _new_org_id: string }
        Returns: Json
      }
      restore_deleted_work_items: {
        Args: { _ids: string[] }
        Returns: string[]
      }
      restore_organization_backup: {
        Args: { _backup_id: string; _mode?: string; _scope?: Json }
        Returns: Json
      }
      reveal_scrambled_backlog_name: {
        Args: { _backlog_id: string; _pin: string }
        Returns: string
      }
      reveal_scrambled_title: {
        Args: { _pin: string; _work_item_id: string }
        Returns: string
      }
      revoke_invite_link: {
        Args: { _organization_id: string }
        Returns: undefined
      }
      scramble_name: { Args: { _name: string }; Returns: string }
      scramble_names: {
        Args: { _items: Json; _lists: Json; _pin?: string; _with_list?: string }
        Returns: Json
      }
      scramble_pin_matches: {
        Args: { _organization_id: string; _pin: string; _user_id: string }
        Returns: boolean
      }
      scramble_work_item: {
        Args: { _pin?: string; _scrambled_title: string; _work_item_id: string }
        Returns: undefined
      }
      scrambled_list_among: {
        Args: { _assignments: Json; _before?: Json }
        Returns: {
          backlog_id: string
          created_at: string
          organization_id: string
          original_name: string
          scrambled_by: string | null
          with_backlog_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "backlog_scrambles"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      send_onboarding_feedback: {
        Args: { _answer: string; _organization_id: string }
        Returns: undefined
      }
      set_published_link_hidden_attributes: {
        Args: { _backlog_id: string; _hidden: string[]; _tree_id: string }
        Returns: string[]
      }
      set_published_link_job_filters: {
        Args: { _backlog_id: string; _on: boolean; _tree_id: string }
        Returns: boolean
      }
      share_tree_with_organization: {
        Args: { _organization_slug: string; _tree_id: string }
        Returns: {
          org_id: string
          org_name: string
          share_id: string
        }[]
      }
      shared_work_item_ranks: {
        Args: { _org_id: string }
        Returns: {
          backlog_id: string
          board: boolean
          rank: number
          work_item_id: string
        }[]
      }
      shared_work_items: {
        Args: { _org_id: string }
        Returns: {
          backlog_assignments: NonNullable<Json>
          changed_at: string
          created_on: string | null
          deadline: string | null
          description: string | null
          ended_on: string | null
          id: string
          organization_id: string | null
          parent_id: string | null
          parent_id_overrides: NonNullable<Json>
          points: number | null
          rank: number
          rating: number | null
          respawn_enabled: boolean
          respawn_hour: number | null
          respawn_interval_days: number | null
          respawn_last_triggered_at: string | null
          respawn_minute: number | null
          started_on: string | null
          status: string
          title: string
        }[]
        SetofOptions: {
          from: "*"
          to: "work_items"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      superuser_org_overview: {
        Args: Record<PropertyKey, never>
        Returns: {
          action_count: number
          created_at: string
          id: string
          member_count: number
          name: string
          slug: string
        }[]
      }
      superuser_user_overview: {
        Args: Record<PropertyKey, never>
        Returns: {
          clerk_linked: boolean
          created_at: string
          email: string
          full_name: string
          id: string
          is_superuser: boolean
          last_activity: string
          organizations: number
          time_entries: number
        }[]
      }
      sync_all_published_list_copies: {
        Args: { _batch?: number; _budget?: string }
        Returns: number
      }
      sync_published_list_copies: {
        Args: { _limit?: number; _organization_id: string }
        Returns: number
      }
      take_db_io_snapshot: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      unpublish_backlog_link: {
        Args: { _backlog_id?: string; _tree_id: string }
        Returns: undefined
      }
      unscramble_names: {
        Args: { _item_ids: string[]; _list_ids: string[]; _pin: string }
        Returns: Json
      }
      unscramble_work_item: {
        Args: { _pin: string; _work_item_id: string }
        Returns: string
      }
      write_organization_backup_parts: {
        Args: { _backup_id: string; _org_id: string }
        Returns: number
      }
    }
    Enums: {
      app_role: "owner" | "admin" | "member"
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
      app_role: ["owner", "admin", "member"],
    },
  },
} as const
