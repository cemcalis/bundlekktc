CREATE TABLE `admin_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`token_hash` text NOT NULL,
	`csrf_hash` text NOT NULL,
	`created_at` text NOT NULL,
	`expires_at` text NOT NULL,
	`last_used_at` text,
	`ua_class` text,
	`revoked_at` text
);
--> statement-breakpoint
CREATE INDEX `admin_sessions_token_idx` ON `admin_sessions` (`token_hash`);--> statement-breakpoint
CREATE INDEX `admin_sessions_exp_idx` ON `admin_sessions` (`expires_at`);--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `sponsors` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`target_url` text NOT NULL,
	`placement` text NOT NULL,
	`label` text DEFAULT 'Sponsorlu' NOT NULL,
	`creative` text NOT NULL,
	`starts_at` text,
	`ends_at` text,
	`active` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `sponsors_active_idx` ON `sponsors` (`active`,`placement`);--> statement-breakpoint
CREATE TABLE `ai_outputs` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`subject_kind` text NOT NULL,
	`subject_id` text NOT NULL,
	`input_hash` text NOT NULL,
	`model` text NOT NULL,
	`prompt_version` text NOT NULL,
	`status` text NOT NULL,
	`lang` text DEFAULT 'tr' NOT NULL,
	`output_text` text,
	`output_json` text,
	`input_article_ids` text,
	`tokens_in` integer DEFAULT 0 NOT NULL,
	`tokens_out` integer DEFAULT 0 NOT NULL,
	`cache_read_tokens` integer DEFAULT 0 NOT NULL,
	`cost_usd` real DEFAULT 0 NOT NULL,
	`grounding_score` real,
	`gates` text,
	`refusal_reason` text,
	`review_state` text DEFAULT 'none' NOT NULL,
	`report_count` integer DEFAULT 0 NOT NULL,
	`latency_ms` integer,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ai_outputs_cache_idx` ON `ai_outputs` (`kind`,`subject_kind`,`subject_id`,`input_hash`,`model`,`prompt_version`);--> statement-breakpoint
CREATE INDEX `ai_outputs_subject_idx` ON `ai_outputs` (`subject_kind`,`subject_id`,`kind`);--> statement-breakpoint
CREATE INDEX `ai_outputs_review_idx` ON `ai_outputs` (`review_state`,`created_at`);--> statement-breakpoint
CREATE TABLE `ai_usage_daily` (
	`day` text NOT NULL,
	`model` text NOT NULL,
	`calls` integer DEFAULT 0 NOT NULL,
	`tokens_in` integer DEFAULT 0 NOT NULL,
	`tokens_out` integer DEFAULT 0 NOT NULL,
	`cost_usd` real DEFAULT 0 NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ai_usage_daily_idx` ON `ai_usage_daily` (`day`,`model`);--> statement-breakpoint
CREATE TABLE `digests` (
	`id` text PRIMARY KEY NOT NULL,
	`date` text NOT NULL,
	`edition` text NOT NULL,
	`state` text DEFAULT 'draft' NOT NULL,
	`title` text NOT NULL,
	`script` text DEFAULT '' NOT NULL,
	`ai_output_id` text,
	`items` text NOT NULL,
	`whatsapp_text` text DEFAULT '' NOT NULL,
	`published_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `digests_date_edition_idx` ON `digests` (`date`,`edition`);--> statement-breakpoint
CREATE TABLE `analytics_daily` (
	`day` text NOT NULL,
	`metric` text NOT NULL,
	`dim_kind` text DEFAULT 'none' NOT NULL,
	`dim_value` text DEFAULT '' NOT NULL,
	`channel` text DEFAULT 'direct' NOT NULL,
	`count` integer DEFAULT 0 NOT NULL,
	`uniques` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`day`, `metric`, `dim_kind`, `dim_value`, `channel`)
);
--> statement-breakpoint
CREATE TABLE `analytics_events_raw` (
	`id` text PRIMARY KEY NOT NULL,
	`day` text NOT NULL,
	`at` text NOT NULL,
	`actor_hash` text NOT NULL,
	`session_hash` text NOT NULL,
	`name` text NOT NULL,
	`platform` text NOT NULL,
	`app_version` text,
	`props` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `analytics_raw_day_idx` ON `analytics_events_raw` (`day`,`name`);--> statement-breakpoint
CREATE INDEX `analytics_raw_created_idx` ON `analytics_events_raw` (`created_at`);--> statement-breakpoint
CREATE TABLE `article_images` (
	`id` text PRIMARY KEY NOT NULL,
	`article_id` text NOT NULL,
	`kind` text NOT NULL,
	`original_url` text NOT NULL,
	`width` integer,
	`height` integer,
	`thumbhash` text,
	`dominant_color` text,
	`credit` text,
	`alt` text,
	`allowed` integer DEFAULT false NOT NULL,
	`is_primary` integer DEFAULT false NOT NULL,
	`fetched_at` text,
	`purged_at` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`article_id`) REFERENCES `articles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `article_images_article_idx` ON `article_images` (`article_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `article_images_url_idx` ON `article_images` (`article_id`,`original_url`);--> statement-breakpoint
CREATE TABLE `articles` (
	`id` text PRIMARY KEY NOT NULL,
	`short_id` text NOT NULL,
	`source_id` text NOT NULL,
	`feed_id` text,
	`guid` text,
	`url` text NOT NULL,
	`url_hash` text NOT NULL,
	`slug` text NOT NULL,
	`category` text NOT NULL,
	`region` text NOT NULL,
	`lang` text DEFAULT 'tr' NOT NULL,
	`title` text NOT NULL,
	`title_fold` text NOT NULL,
	`excerpt` text DEFAULT '' NOT NULL,
	`excerpt_fold` text DEFAULT '' NOT NULL,
	`author` text,
	`published_at` text NOT NULL,
	`fetched_at` text NOT NULL,
	`modified_at` text,
	`simhash` text,
	`content_hash` text,
	`story_id` text,
	`state` text DEFAULT 'visible' NOT NULL,
	`hidden_reason` text,
	`sensitive_class` text,
	`indexable` integer DEFAULT false NOT NULL,
	`election_political` integer DEFAULT false NOT NULL,
	`view_count` integer DEFAULT 0 NOT NULL,
	`expires_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`source_id`) REFERENCES `sources`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `articles_short_id_idx` ON `articles` (`short_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `articles_source_url_idx` ON `articles` (`source_id`,`url_hash`);--> statement-breakpoint
CREATE INDEX `articles_published_idx` ON `articles` (`state`,`published_at`);--> statement-breakpoint
CREATE INDEX `articles_feed_idx` ON `articles` (`state`,`region`,`category`,`published_at`);--> statement-breakpoint
CREATE INDEX `articles_story_idx` ON `articles` (`story_id`);--> statement-breakpoint
CREATE INDEX `articles_source_pub_idx` ON `articles` (`source_id`,`published_at`);--> statement-breakpoint
CREATE INDEX `articles_day_idx` ON `articles` (`state`,`published_at`,`indexable`);--> statement-breakpoint
CREATE INDEX `articles_expires_idx` ON `articles` (`expires_at`);--> statement-breakpoint
CREATE TABLE `corrections` (
	`id` text PRIMARY KEY NOT NULL,
	`subject_kind` text NOT NULL,
	`subject_id` text,
	`subject_path` text,
	`what_changed` text NOT NULL,
	`reason` text NOT NULL,
	`actor` text NOT NULL,
	`is_public` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `corrections_created_idx` ON `corrections` (`created_at`);--> statement-breakpoint
CREATE TABLE `moderation_log` (
	`id` text PRIMARY KEY NOT NULL,
	`at` text NOT NULL,
	`actor` text NOT NULL,
	`action` text NOT NULL,
	`subject_kind` text NOT NULL,
	`subject_id` text,
	`reason` text,
	`detail` text,
	`seq` integer
);
--> statement-breakpoint
CREATE INDEX `moderation_log_at_idx` ON `moderation_log` (`at`);--> statement-breakpoint
CREATE INDEX `moderation_log_subject_idx` ON `moderation_log` (`subject_kind`,`subject_id`);--> statement-breakpoint
CREATE TABLE `reports` (
	`id` text PRIMARY KEY NOT NULL,
	`target_kind` text NOT NULL,
	`target_id` text,
	`ai_kind` text,
	`reason` text NOT NULL,
	`note` text,
	`actor_hash` text NOT NULL,
	`handled` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `reports_target_idx` ON `reports` (`target_kind`,`target_id`,`ai_kind`);--> statement-breakpoint
CREATE TABLE `takedowns` (
	`id` text PRIMARY KEY NOT NULL,
	`received_at` text NOT NULL,
	`channel` text DEFAULT 'form' NOT NULL,
	`requester_name` text NOT NULL,
	`requester_email` text NOT NULL,
	`organization` text,
	`role` text,
	`source_id` text,
	`url` text,
	`scope` text NOT NULL,
	`message` text NOT NULL,
	`acknowledge_by` text NOT NULL,
	`interim_due_at` text NOT NULL,
	`status` text DEFAULT 'received' NOT NULL,
	`acknowledged_at` text,
	`interim_applied_at` text,
	`decided_at` text,
	`decision` text,
	`handled_by` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `takedowns_status_idx` ON `takedowns` (`status`,`interim_due_at`);--> statement-breakpoint
CREATE TABLE `bookmarks` (
	`device_id` text NOT NULL,
	`subject` text NOT NULL,
	`short_id` text NOT NULL,
	`snapshot` text NOT NULL,
	`saved_at` text NOT NULL,
	PRIMARY KEY(`device_id`, `subject`, `short_id`),
	FOREIGN KEY (`device_id`) REFERENCES `devices`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `bookmarks_saved_idx` ON `bookmarks` (`device_id`,`saved_at`);--> statement-breakpoint
CREATE TABLE `devices` (
	`id` text PRIMARY KEY NOT NULL,
	`token_hash` text NOT NULL,
	`platform` text NOT NULL,
	`locale` text DEFAULT 'tr' NOT NULL,
	`app_version` text,
	`prefs` text NOT NULL,
	`created_at` text NOT NULL,
	`last_seen_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `devices_token_idx` ON `devices` (`token_hash`);--> statement-breakpoint
CREATE INDEX `devices_seen_idx` ON `devices` (`last_seen_at`);--> statement-breakpoint
CREATE TABLE `follows` (
	`device_id` text NOT NULL,
	`kind` text NOT NULL,
	`ref` text NOT NULL,
	`created_at` text NOT NULL,
	PRIMARY KEY(`device_id`, `kind`, `ref`),
	FOREIGN KEY (`device_id`) REFERENCES `devices`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `follows_ref_idx` ON `follows` (`kind`,`ref`);--> statement-breakpoint
CREATE TABLE `history` (
	`device_id` text NOT NULL,
	`subject` text NOT NULL,
	`short_id` text NOT NULL,
	`read_at` text NOT NULL,
	PRIMARY KEY(`device_id`, `subject`, `short_id`),
	FOREIGN KEY (`device_id`) REFERENCES `devices`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `history_read_idx` ON `history` (`device_id`,`read_at`);--> statement-breakpoint
CREATE TABLE `mutes` (
	`device_id` text NOT NULL,
	`kind` text NOT NULL,
	`ref` text NOT NULL,
	`created_at` text NOT NULL,
	PRIMARY KEY(`device_id`, `kind`, `ref`),
	FOREIGN KEY (`device_id`) REFERENCES `devices`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `notification_log` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`story_id` text,
	`device_id` text,
	`push_token_id` text,
	`collapse_key` text,
	`local_day` text NOT NULL,
	`status` text NOT NULL,
	`error` text,
	`sent_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `notification_log_device_day_idx` ON `notification_log` (`device_id`,`local_day`,`status`);--> statement-breakpoint
CREATE INDEX `notification_log_story_idx` ON `notification_log` (`story_id`);--> statement-breakpoint
CREATE TABLE `push_tokens` (
	`id` text PRIMARY KEY NOT NULL,
	`device_id` text NOT NULL,
	`kind` text NOT NULL,
	`platform` text NOT NULL,
	`token` text NOT NULL,
	`subscription` text,
	`failures` integer DEFAULT 0 NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	`last_seen_at` text NOT NULL,
	`last_ok_at` text,
	FOREIGN KEY (`device_id`) REFERENCES `devices`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `push_tokens_token_idx` ON `push_tokens` (`token`);--> statement-breakpoint
CREATE INDEX `push_tokens_device_idx` ON `push_tokens` (`device_id`);--> statement-breakpoint
CREATE TABLE `service_snapshots` (
	`kind` text NOT NULL,
	`key` text DEFAULT 'all' NOT NULL,
	`data` text NOT NULL,
	`source` text NOT NULL,
	`fetched_at` text NOT NULL,
	`valid_until` text NOT NULL,
	`failures` integer DEFAULT 0 NOT NULL,
	`last_error` text,
	`stale` integer DEFAULT false NOT NULL,
	PRIMARY KEY(`kind`, `key`)
);
--> statement-breakpoint
CREATE INDEX `service_snapshots_valid_idx` ON `service_snapshots` (`valid_until`);--> statement-breakpoint
CREATE TABLE `link_clicks` (
	`id` text PRIMARY KEY NOT NULL,
	`short_link_id` text NOT NULL,
	`clicked_at` text NOT NULL,
	`day` text NOT NULL,
	`channel` text NOT NULL,
	`ua_class` text DEFAULT 'unknown' NOT NULL,
	`referrer_host` text,
	FOREIGN KEY (`short_link_id`) REFERENCES `short_links`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `link_clicks_link_idx` ON `link_clicks` (`short_link_id`,`day`);--> statement-breakpoint
CREATE INDEX `link_clicks_day_idx` ON `link_clicks` (`day`);--> statement-breakpoint
CREATE TABLE `short_links` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`target_path` text NOT NULL,
	`subject_kind` text,
	`subject_id` text,
	`channel` text DEFAULT 'direct' NOT NULL,
	`utm` text,
	`created_at` text NOT NULL,
	`expires_at` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `short_links_code_idx` ON `short_links` (`code`);--> statement-breakpoint
CREATE INDEX `short_links_subject_idx` ON `short_links` (`subject_kind`,`subject_id`);--> statement-breakpoint
CREATE TABLE `social_assets` (
	`id` text PRIMARY KEY NOT NULL,
	`post_id` text,
	`subject_kind` text NOT NULL,
	`subject_id` text NOT NULL,
	`kind` text NOT NULL,
	`variant` text DEFAULT 'light' NOT NULL,
	`width` integer NOT NULL,
	`height` integer NOT NULL,
	`bytes` integer,
	`input_hash` text NOT NULL,
	`path` text,
	`uses_publisher_image` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `social_assets_hash_idx` ON `social_assets` (`kind`,`variant`,`input_hash`);--> statement-breakpoint
CREATE INDEX `social_assets_subject_idx` ON `social_assets` (`subject_kind`,`subject_id`);--> statement-breakpoint
CREATE TABLE `social_posts` (
	`id` text PRIMARY KEY NOT NULL,
	`channel` text NOT NULL,
	`format` text NOT NULL,
	`subject_kind` text NOT NULL,
	`subject_id` text,
	`caption` text DEFAULT '' NOT NULL,
	`hashtags` text,
	`short_link_id` text,
	`state` text DEFAULT 'draft' NOT NULL,
	`blocked_reason` text,
	`scheduled_for` text,
	`published_at` text,
	`external_id` text,
	`error` text,
	`approved_by` text,
	`approved_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `social_posts_state_idx` ON `social_posts` (`state`,`scheduled_for`);--> statement-breakpoint
CREATE INDEX `social_posts_subject_idx` ON `social_posts` (`subject_kind`,`subject_id`);--> statement-breakpoint
CREATE TABLE `ingest_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`source_id` text NOT NULL,
	`feed_id` text,
	`started_at` text NOT NULL,
	`finished_at` text,
	`status` text NOT NULL,
	`http_status` integer,
	`items_seen` integer DEFAULT 0 NOT NULL,
	`items_new` integer DEFAULT 0 NOT NULL,
	`items_updated` integer DEFAULT 0 NOT NULL,
	`items_dropped` integer DEFAULT 0 NOT NULL,
	`duration_ms` integer,
	`error` text
);
--> statement-breakpoint
CREATE INDEX `ingest_runs_source_idx` ON `ingest_runs` (`source_id`,`started_at`);--> statement-breakpoint
CREATE TABLE `source_feeds` (
	`id` text PRIMARY KEY NOT NULL,
	`source_id` text NOT NULL,
	`url` text NOT NULL,
	`type` text NOT NULL,
	`category` text,
	`label` text DEFAULT '' NOT NULL,
	`interval_min` integer DEFAULT 30 NOT NULL,
	`enabled` integer DEFAULT true NOT NULL,
	`config` text NOT NULL,
	`etag` text,
	`last_modified` text,
	`content_hash` text,
	`next_fetch_at` text,
	`last_fetched_at` text,
	`last_success_at` text,
	`fail_count` integer DEFAULT 0 NOT NULL,
	`last_item_count` integer,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`source_id`) REFERENCES `sources`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `source_feeds_url_idx` ON `source_feeds` (`source_id`,`url`);--> statement-breakpoint
CREATE INDEX `source_feeds_due_idx` ON `source_feeds` (`enabled`,`next_fetch_at`);--> statement-breakpoint
CREATE TABLE `sources` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`short_name` text NOT NULL,
	`region` text NOT NULL,
	`country` text DEFAULT 'KKTC' NOT NULL,
	`lang` text DEFAULT 'tr' NOT NULL,
	`kind` text NOT NULL,
	`homepage` text NOT NULL,
	`logo_url` text,
	`enabled` integer DEFAULT false NOT NULL,
	`weight` real DEFAULT 0.5 NOT NULL,
	`default_category` text DEFAULT 'gundem' NOT NULL,
	`reuse` text DEFAULT 'snippet+link' NOT NULL,
	`ai_processing` text DEFAULT 'none' NOT NULL,
	`content_mode` text DEFAULT 'summary' NOT NULL,
	`image_proxy` integer DEFAULT true NOT NULL,
	`image_og_image` integer DEFAULT false NOT NULL,
	`image_social` integer DEFAULT false NOT NULL,
	`social_images` integer DEFAULT false NOT NULL,
	`robots_checked_at` text,
	`tos_reviewed_at` text,
	`status` text DEFAULT 'active' NOT NULL,
	`paused_reason` text,
	`origin` text DEFAULT 'catalog' NOT NULL,
	`config` text NOT NULL,
	`consecutive_failures` integer DEFAULT 0 NOT NULL,
	`last_success_at` text,
	`last_item_at` text,
	`last_error` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `sources_enabled_idx` ON `sources` (`enabled`,`status`);--> statement-breakpoint
CREATE INDEX `sources_region_idx` ON `sources` (`region`);--> statement-breakpoint
CREATE TABLE `article_entities` (
	`article_id` text NOT NULL,
	`entity_id` text NOT NULL,
	PRIMARY KEY(`article_id`, `entity_id`),
	FOREIGN KEY (`article_id`) REFERENCES `articles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`entity_id`) REFERENCES `entities`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `article_entities_entity_idx` ON `article_entities` (`entity_id`);--> statement-breakpoint
CREATE TABLE `article_topics` (
	`article_id` text NOT NULL,
	`topic_id` text NOT NULL,
	`score` real DEFAULT 1 NOT NULL,
	PRIMARY KEY(`article_id`, `topic_id`),
	FOREIGN KEY (`article_id`) REFERENCES `articles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`topic_id`) REFERENCES `topics`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `article_topics_topic_idx` ON `article_topics` (`topic_id`);--> statement-breakpoint
CREATE TABLE `entities` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`name` text NOT NULL,
	`name_fold` text NOT NULL,
	`topic_id` text,
	`mention_count` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `entities_kind_name_idx` ON `entities` (`kind`,`name_fold`);--> statement-breakpoint
CREATE TABLE `stories` (
	`id` text PRIMARY KEY NOT NULL,
	`short_id` text NOT NULL,
	`slug` text NOT NULL,
	`category` text NOT NULL,
	`region` text NOT NULL,
	`lead_article_id` text,
	`first_article_id` text,
	`original_title` text NOT NULL,
	`neutral_title` text,
	`title_fold` text NOT NULL,
	`body_fold` text DEFAULT '' NOT NULL,
	`article_count` integer DEFAULT 1 NOT NULL,
	`source_count` integer DEFAULT 1 NOT NULL,
	`first_published_at` text NOT NULL,
	`last_published_at` text NOT NULL,
	`heat` real DEFAULT 0 NOT NULL,
	`heat_updated_at` text,
	`popularity` real DEFAULT 0 NOT NULL,
	`view_count` integer DEFAULT 0 NOT NULL,
	`is_breaking` integer DEFAULT false NOT NULL,
	`breaking_at` text,
	`is_featured` integer DEFAULT false NOT NULL,
	`featured_rank` integer,
	`pinned_until` text,
	`sensitive_class` text,
	`election_political` integer DEFAULT false NOT NULL,
	`ai_blocked` integer DEFAULT false NOT NULL,
	`features` text,
	`districts` text,
	`state` text DEFAULT 'visible' NOT NULL,
	`merged_into` text,
	`indexable` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `stories_short_id_idx` ON `stories` (`short_id`);--> statement-breakpoint
CREATE INDEX `stories_feed_idx` ON `stories` (`state`,`region`,`category`,`last_published_at`);--> statement-breakpoint
CREATE INDEX `stories_latest_idx` ON `stories` (`state`,`last_published_at`);--> statement-breakpoint
CREATE INDEX `stories_heat_idx` ON `stories` (`state`,`region`,`heat`);--> statement-breakpoint
CREATE INDEX `stories_breaking_idx` ON `stories` (`is_breaking`,`breaking_at`);--> statement-breakpoint
CREATE INDEX `stories_featured_idx` ON `stories` (`is_featured`,`featured_rank`);--> statement-breakpoint
CREATE INDEX `stories_day_idx` ON `stories` (`state`,`first_published_at`);--> statement-breakpoint
CREATE TABLE `story_articles` (
	`story_id` text NOT NULL,
	`article_id` text NOT NULL,
	`role` text DEFAULT 'member' NOT NULL,
	`similarity` real,
	`added_at` text NOT NULL,
	PRIMARY KEY(`story_id`, `article_id`),
	FOREIGN KEY (`story_id`) REFERENCES `stories`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`article_id`) REFERENCES `articles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `story_articles_article_idx` ON `story_articles` (`article_id`);--> statement-breakpoint
CREATE TABLE `story_topics` (
	`story_id` text NOT NULL,
	`topic_id` text NOT NULL,
	`score` real DEFAULT 1 NOT NULL,
	`origin` text DEFAULT 'rule' NOT NULL,
	PRIMARY KEY(`story_id`, `topic_id`),
	FOREIGN KEY (`story_id`) REFERENCES `stories`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`topic_id`) REFERENCES `topics`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `story_topics_topic_idx` ON `story_topics` (`topic_id`,`story_id`);--> statement-breakpoint
CREATE TABLE `topics` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`kind` text NOT NULL,
	`name_tr` text NOT NULL,
	`name_en` text NOT NULL,
	`district_id` text,
	`aliases` text,
	`seeded` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `topics_slug_idx` ON `topics` (`slug`);--> statement-breakpoint
CREATE INDEX `topics_kind_idx` ON `topics` (`kind`);