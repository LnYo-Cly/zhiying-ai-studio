create table portal_announcement (
    id varchar(64) primary key,
    label varchar(80) not null,
    body varchar(500) not null,
    action_type varchar(16),
    action_ref varchar(256),
    expires_at timestamptz,
    dismissible boolean not null default true,
    enabled boolean not null default true,
    sort_order int not null default 0,
    created_at timestamptz not null,
    updated_at timestamptz not null,
    constraint portal_announcement_action_check check (
        (action_type is null and action_ref is null) or
        (action_type is not null and action_ref is not null)
    )
);

create index portal_announcement_visible_idx
    on portal_announcement (enabled, expires_at, sort_order, id);

create table portal_campaign (
    id varchar(64) primary key,
    title varchar(160) not null,
    description varchar(500),
    dismissible boolean not null default true,
    expires_at timestamptz,
    enabled boolean not null default true,
    created_at timestamptz not null,
    updated_at timestamptz not null
);

create table portal_campaign_slide (
    id varchar(64) primary key,
    campaign_id varchar(64) not null references portal_campaign(id) on delete cascade,
    title varchar(160) not null,
    description varchar(500),
    image_asset_id varchar(40) references library_asset(id) on delete restrict,
    video_asset_id varchar(40) references library_asset(id) on delete restrict,
    action_type varchar(16),
    action_ref varchar(256),
    sort_order int not null default 0,
    enabled boolean not null default true,
    constraint portal_campaign_slide_media_check check (image_asset_id is not null or video_asset_id is not null),
    constraint portal_campaign_slide_action_check check (
        (action_type is null and action_ref is null) or
        (action_type is not null and action_ref is not null)
    )
);

create index portal_campaign_visible_idx
    on portal_campaign (enabled, expires_at, id);
create index portal_campaign_slide_order_idx
    on portal_campaign_slide (campaign_id, enabled, sort_order, id);

create table portal_banner (
    id varchar(64) primary key,
    title varchar(160) not null,
    image_asset_id varchar(40) not null references library_asset(id) on delete restrict,
    action_type varchar(16),
    action_ref varchar(256),
    sort_order int not null default 0,
    enabled boolean not null default true,
    created_at timestamptz not null,
    updated_at timestamptz not null,
    constraint portal_banner_action_check check (
        (action_type is null and action_ref is null) or
        (action_type is not null and action_ref is not null)
    )
);

create index portal_banner_visible_idx on portal_banner (enabled, sort_order, id);

create table portal_category (
    id varchar(64) primary key,
    label varchar(80) not null,
    sort_order int not null default 0,
    enabled boolean not null default true,
    created_at timestamptz not null,
    updated_at timestamptz not null
);

create index portal_category_visible_idx on portal_category (enabled, sort_order, id);

create table portal_publication (
    id varchar(64) primary key,
    owner_user_id varchar(40) not null references identity_user(id) on delete restrict,
    project_id varchar(40) not null references studio_project(id) on delete restrict,
    category_id varchar(64) references portal_category(id) on delete restrict,
    work_type varchar(32) not null,
    title varchar(80) not null,
    description varchar(500),
    video_asset_id varchar(40) not null references library_asset(id) on delete restrict,
    cover_asset_id varchar(40) not null references library_asset(id) on delete restrict,
    process_visibility varchar(16) not null,
    tip_minimum_credits int not null default 0,
    client_request_id varchar(160) not null,
    request_fingerprint varchar(64) not null,
    status varchar(16) not null default 'reviewing',
    work_id varchar(64),
    rejection_code varchar(64),
    rejection_message varchar(500),
    author_display_name varchar(160),
    author_avatar_asset_id varchar(40) references library_asset(id) on delete restrict,
    views bigint not null default 0,
    likes bigint not null default 0,
    process_count bigint not null default 0,
    published_at timestamptz,
    created_at timestamptz not null,
    updated_at timestamptz not null,
    constraint portal_publication_work_type_check check (work_type in ('canvas', 'short-film', 'animation', 'advertising', 'other')),
    constraint portal_publication_visibility_check check (process_visibility in ('private', 'public', 'tips')),
    constraint portal_publication_status_check check (status in ('queued', 'reviewing', 'published', 'rejected')),
    constraint portal_publication_tip_check check (tip_minimum_credits >= 0),
    unique (owner_user_id, client_request_id)
);

create index portal_publication_feed_idx
    on portal_publication (status, published_at desc, id desc)
    where status = 'published';
create index portal_publication_category_feed_idx
    on portal_publication (category_id, status, published_at desc, id desc)
    where status = 'published';
