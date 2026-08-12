alter table portal_banner
    add column video_asset_id varchar(40) references library_asset(id) on delete restrict;
