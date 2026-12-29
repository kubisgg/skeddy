CREATE TABLE `account` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`provider_id` text NOT NULL,
	`user_id` text NOT NULL,
	`access_token` text,
	`refresh_token` text,
	`id_token` text,
	`access_token_expires_at` integer,
	`refresh_token_expires_at` integer,
	`scope` text,
	`password` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `account_user_id_idx` ON `account` (`user_id`);--> statement-breakpoint
CREATE TABLE `booking` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`employee_id` text NOT NULL,
	`service_id` integer NOT NULL,
	`date` text NOT NULL,
	`start_time` text NOT NULL,
	`end_time` text NOT NULL,
	`price` integer NOT NULL,
	`client_name` text NOT NULL,
	`client_last_name` text NOT NULL,
	`client_phone` text NOT NULL,
	`client_email` text NOT NULL,
	`attempt_id` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`employee_id`) REFERENCES `employee`(`user_id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`service_id`) REFERENCES `service`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "booking_time_check" CHECK("booking"."start_time" < "booking"."end_time"),
	CONSTRAINT "booking_price_check" CHECK("booking"."price" >= 0)
);
--> statement-breakpoint
CREATE INDEX `booking_employee_id_date_idx` ON `booking` (`employee_id`,`date`);--> statement-breakpoint
CREATE INDEX `booking_service_id_idx` ON `booking` (`service_id`);--> statement-breakpoint
CREATE TABLE `category` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `category_name_unique` ON `category` (`name`);--> statement-breakpoint
CREATE TABLE `employee` (
	`user_id` text PRIMARY KEY NOT NULL,
	`job_title` text NOT NULL,
	`rating_average` real DEFAULT 0 NOT NULL,
	`rating_count` integer DEFAULT 0 NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `employee_category` (
	`employee_id` text NOT NULL,
	`category_id` integer NOT NULL,
	PRIMARY KEY(`employee_id`, `category_id`),
	FOREIGN KEY (`employee_id`) REFERENCES `employee`(`user_id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`category_id`) REFERENCES `category`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `employee_category_category_id_idx` ON `employee_category` (`category_id`);--> statement-breakpoint
CREATE TABLE `opening_hours` (
	`weekday` integer PRIMARY KEY NOT NULL,
	`start_time` text NOT NULL,
	`end_time` text NOT NULL,
	CONSTRAINT "opening_hours_weekday_check" CHECK("opening_hours"."weekday" between 0 and 6),
	CONSTRAINT "opening_hours_time_check" CHECK("opening_hours"."start_time" < "opening_hours"."end_time")
);
--> statement-breakpoint
CREATE TABLE `salon_settings` (
	`id` integer PRIMARY KEY NOT NULL,
	`visit_break_minutes` integer NOT NULL,
	CONSTRAINT "salon_settings_id_check" CHECK("salon_settings"."id" = 1),
	CONSTRAINT "salon_settings_visit_break_check" CHECK("salon_settings"."visit_break_minutes" >= 0)
);
--> statement-breakpoint
CREATE TABLE `schedule_override` (
	`employee_id` text NOT NULL,
	`date` text NOT NULL,
	`start_time` text,
	`end_time` text,
	PRIMARY KEY(`employee_id`, `date`),
	FOREIGN KEY (`employee_id`) REFERENCES `employee`(`user_id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "schedule_override_time_check" CHECK(("schedule_override"."start_time" is null and "schedule_override"."end_time" is null) or coalesce("schedule_override"."start_time" < "schedule_override"."end_time", false))
);
--> statement-breakpoint
CREATE TABLE `service` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`category_id` integer NOT NULL,
	`price` integer NOT NULL,
	`duration_minutes` integer NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`archived_at` integer,
	FOREIGN KEY (`category_id`) REFERENCES `category`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "service_price_check" CHECK("service"."price" >= 0),
	CONSTRAINT "service_duration_check" CHECK("service"."duration_minutes" > 0),
	CONSTRAINT "service_archived_check" CHECK("service"."archived_at" is null or "service"."active" = 0)
);
--> statement-breakpoint
CREATE INDEX `service_category_id_idx` ON `service` (`category_id`);--> statement-breakpoint
CREATE TABLE `session` (
	`id` text PRIMARY KEY NOT NULL,
	`expires_at` integer NOT NULL,
	`token` text NOT NULL,
	`ip_address` text,
	`user_agent` text,
	`impersonated_by` text,
	`user_id` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `session_token_unique` ON `session` (`token`);--> statement-breakpoint
CREATE INDEX `session_user_id_idx` ON `session` (`user_id`);--> statement-breakpoint
CREATE TABLE `user` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`last_name` text NOT NULL,
	`email` text NOT NULL,
	`email_verified` integer DEFAULT false NOT NULL,
	`image` text,
	`role` text,
	`banned` integer DEFAULT false,
	`ban_reason` text,
	`ban_expires` integer,
	`must_change_password` integer DEFAULT false NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_email_unique` ON `user` (`email`);--> statement-breakpoint
CREATE TABLE `user_permission` (
	`user_id` text NOT NULL,
	`permission` text NOT NULL,
	PRIMARY KEY(`user_id`, `permission`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `verification` (
	`id` text PRIMARY KEY NOT NULL,
	`identifier` text NOT NULL,
	`value` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `verification_identifier_idx` ON `verification` (`identifier`);--> statement-breakpoint
CREATE TABLE `work_hours` (
	`employee_id` text NOT NULL,
	`weekday` integer NOT NULL,
	`start_time` text NOT NULL,
	`end_time` text NOT NULL,
	PRIMARY KEY(`employee_id`, `weekday`),
	FOREIGN KEY (`employee_id`) REFERENCES `employee`(`user_id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "work_hours_weekday_check" CHECK("work_hours"."weekday" between 0 and 6),
	CONSTRAINT "work_hours_time_check" CHECK("work_hours"."start_time" < "work_hours"."end_time")
);
