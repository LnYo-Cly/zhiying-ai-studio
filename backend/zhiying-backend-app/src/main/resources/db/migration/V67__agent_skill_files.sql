-- Agent Skills gain read-only virtual sub-files and package-owned install metadata.
-- SKILL.md stays in agent_skill.content and remains the entry point.
create table agent_skill_file (
    id bigserial primary key,
    skill_id varchar(64) not null references agent_skill (id) on delete cascade,
    path varchar(256) not null,
    content text not null,
    created_at timestamptz not null,
    updated_at timestamptz not null,
    constraint agent_skill_file_path_check check (
        char_length(path) between 1 and 256
        and left(path, 1) <> '/'
        and position('..' in path) = 0
        and position(chr(92) in path) = 0
    ),
    constraint agent_skill_file_content_size_check check (octet_length(content) <= 48000),
    constraint agent_skill_file_skill_path_key unique (skill_id, path)
);

-- builtin_version: package version last installed from classpath.
-- builtin_row_version: agent_skill.version immediately after that install; equal means the
-- admin has not edited the row since (version is the existing edit counter, no hashing).
alter table agent_skill add column builtin_version int;
alter table agent_skill add column builtin_row_version int;
