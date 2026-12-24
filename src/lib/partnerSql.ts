// ─────────────────────────────────────────────────────────────
// ZIFEK — Tables à créer chez le site partenaire
//
// Un partenaire n'a pas tous la même base : PostgreSQL, MySQL ou
// SQLite. On génère donc le MÊME schéma dans les trois langages.
// Ces tables servent uniquement à RECEVOIR ce que Zifek envoie :
// clients, commandes, réservations, visites, affichages, mots-clés.
// ─────────────────────────────────────────────────────────────

export type SqlDialect = 'postgres' | 'mysql' | 'sqlite';

export interface DialectOption {
  value: SqlDialect;
  label: string;
  hint: string;
}

export const SQL_DIALECTS: DialectOption[] = [
  { value: 'postgres', label: 'PostgreSQL', hint: 'Supabase, Neon, Railway, PgAdmin' },
  { value: 'mysql', label: 'MySQL / MariaDB', hint: 'phpMyAdmin, cPanel, OVH, Hostinger' },
  { value: 'sqlite', label: 'SQLite', hint: 'fichier .sqlite, petit site, test local' },
];

const HEADER = `-- ZIFEK — tables a creer dans VOTRE base de donnees
-- Copiez tout ce script et executez-le une seule fois.
-- Vous pouvez relancer le script sans risque : les tables deja creees
-- ne sont pas recreees et aucune donnee n'est supprimee.
`;

const DEMO = `-- Exemple : enregistrer une commande recue de Zifek
-- insert into zifek_partner_orders (zifek_order_id, client_name, total, currency, status, items)
-- values ('ZF-1042', 'Amine B.', 349.00, 'MAD', 'pending', '[]');
`;

function postgres(): string {
  return `${HEADER}
create table if not exists zifek_partner_clients (
  id            bigserial primary key,
  zifek_user_id bigint,
  full_name     text,
  email         text,
  phone         text,
  city          text,
  country       text,
  created_at    timestamptz default now()
);

create table if not exists zifek_partner_orders (
  id                     bigserial primary key,
  zifek_order_id         text unique,
  zifek_user_id          bigint,
  client_name            text,
  client_email           text,
  client_phone           text,
  items                  jsonb default '[]'::jsonb,
  total                  numeric(12,2),
  currency               text default 'MAD',
  status                 text default 'pending',
  cancellation_requested boolean default false,
  created_at             timestamptz default now(),
  updated_at             timestamptz default now()
);

create table if not exists zifek_partner_reservations (
  id                     bigserial primary key,
  zifek_reservation_id   text unique,
  zifek_user_id          bigint,
  client_name            text,
  client_phone           text,
  service_name           text,
  slot_at                timestamptz,
  guests                 int,
  status                 text default 'pending',
  cancellation_requested boolean default false,
  created_at             timestamptz default now()
);

create table if not exists zifek_partner_visits (
  id            bigserial primary key,
  zifek_user_id bigint,
  source        text,
  keyword       text,
  page          text,
  visited_at    timestamptz default now()
);

create table if not exists zifek_partner_impressions (
  id         bigserial primary key,
  query      text not null,
  item_id    bigint,
  item_title text,
  position   int,
  clicked    boolean default false,
  created_at timestamptz default now()
);

create table if not exists zifek_partner_search_keywords (
  id        bigserial primary key,
  keyword   text not null unique,
  hits      int default 0,
  last_seen timestamptz default now()
);

create table if not exists zifek_partner_events (
  id          bigserial primary key,
  event_id    bigint unique,
  event_type  text not null,
  payload     jsonb default ''::jsonb,
  received_at timestamptz default now()
);

create index if not exists zifek_partner_orders_status_idx on zifek_partner_orders (status);
create index if not exists zifek_partner_visits_date_idx on zifek_partner_visits (visited_at);
create index if not exists zifek_partner_impressions_query_idx on zifek_partner_impressions (query);

${DEMO}`;
}

function mysql(): string {
  return `${HEADER}
create table if not exists zifek_partner_clients (
  id            bigint unsigned not null auto_increment primary key,
  zifek_user_id bigint null,
  full_name     varchar(200) null,
  email         varchar(200) null,
  phone         varchar(60) null,
  city          varchar(120) null,
  country       varchar(120) null,
  created_at    datetime not null default current_timestamp
) engine=InnoDB default charset=utf8mb4;

create table if not exists zifek_partner_orders (
  id                     bigint unsigned not null auto_increment primary key,
  zifek_order_id         varchar(120) null,
  zifek_user_id          bigint null,
  client_name            varchar(200) null,
  client_email           varchar(200) null,
  client_phone           varchar(60) null,
  items                  json null,
  total                  decimal(12,2) null,
  currency               varchar(8) not null default 'MAD',
  status                 varchar(40) not null default 'pending',
  cancellation_requested tinyint(1) not null default 0,
  created_at             datetime not null default current_timestamp,
  updated_at             datetime not null default current_timestamp on update current_timestamp,
  unique key zifek_partner_orders_ref (zifek_order_id),
  key zifek_partner_orders_status (status)
) engine=InnoDB default charset=utf8mb4;

create table if not exists zifek_partner_reservations (
  id                     bigint unsigned not null auto_increment primary key,
  zifek_reservation_id   varchar(120) null,
  zifek_user_id          bigint null,
  client_name            varchar(200) null,
  client_phone           varchar(60) null,
  service_name           varchar(200) null,
  slot_at                datetime null,
  guests                 int null,
  status                 varchar(40) not null default 'pending',
  cancellation_requested tinyint(1) not null default 0,
  created_at             datetime not null default current_timestamp,
  unique key zifek_partner_reservations_ref (zifek_reservation_id)
) engine=InnoDB default charset=utf8mb4;

create table if not exists zifek_partner_visits (
  id            bigint unsigned not null auto_increment primary key,
  zifek_user_id bigint null,
  source        varchar(120) null,
  keyword       varchar(255) null,
  page          varchar(255) null,
  visited_at    datetime not null default current_timestamp,
  key zifek_partner_visits_date (visited_at)
) engine=InnoDB default charset=utf8mb4;

create table if not exists zifek_partner_impressions (
  id         bigint unsigned not null auto_increment primary key,
  query      varchar(255) not null,
  item_id    bigint null,
  item_title varchar(255) null,
  position   int null,
  clicked    tinyint(1) not null default 0,
  created_at datetime not null default current_timestamp,
  key zifek_partner_impressions_query (query)
) engine=InnoDB default charset=utf8mb4;

create table if not exists zifek_partner_search_keywords (
  id        bigint unsigned not null auto_increment primary key,
  keyword   varchar(255) not null,
  hits      int not null default 0,
  last_seen datetime not null default current_timestamp,
  unique key zifek_partner_search_keywords_word (keyword)
) engine=InnoDB default charset=utf8mb4;

create table if not exists zifek_partner_events (
  id          bigint unsigned not null auto_increment primary key,
  event_id    bigint null,
  event_type  varchar(80) not null,
  payload     json null,
  received_at datetime not null default current_timestamp,
  unique key zifek_partner_events_ref (event_id)
) engine=InnoDB default charset=utf8mb4;

${DEMO}`;
}

function sqlite(): string {
  return `${HEADER}
create table if not exists zifek_partner_clients (
  id            integer primary key autoincrement,
  zifek_user_id integer,
  full_name     text,
  email         text,
  phone         text,
  city          text,
  country       text,
  created_at    text default current_timestamp
);

create table if not exists zifek_partner_orders (
  id                     integer primary key autoincrement,
  zifek_order_id         text unique,
  zifek_user_id          integer,
  client_name            text,
  client_email           text,
  client_phone           text,
  items                  text default '[]',
  total                  real,
  currency               text default 'MAD',
  status                 text default 'pending',
  cancellation_requested integer default 0,
  created_at             text default current_timestamp,
  updated_at             text default current_timestamp
);

create table if not exists zifek_partner_reservations (
  id                     integer primary key autoincrement,
  zifek_reservation_id   text unique,
  zifek_user_id          integer,
  client_name            text,
  client_phone           text,
  service_name           text,
  slot_at                text,
  guests                 integer,
  status                 text default 'pending',
  cancellation_requested integer default 0,
  created_at             text default current_timestamp
);

create table if not exists zifek_partner_visits (
  id            integer primary key autoincrement,
  zifek_user_id integer,
  source        text,
  keyword       text,
  page          text,
  visited_at    text default current_timestamp
);

create table if not exists zifek_partner_impressions (
  id         integer primary key autoincrement,
  query      text not null,
  item_id    integer,
  item_title text,
  position   integer,
  clicked    integer default 0,
  created_at text default current_timestamp
);

create table if not exists zifek_partner_search_keywords (
  id        integer primary key autoincrement,
  keyword   text not null unique,
  hits      integer default 0,
  last_seen text default current_timestamp
);

create table if not exists zifek_partner_events (
  id          integer primary key autoincrement,
  event_id    integer unique,
  event_type  text not null,
  payload     text default '',
  received_at text default current_timestamp
);

create index if not exists zifek_partner_orders_status_idx on zifek_partner_orders (status);
create index if not exists zifek_partner_visits_date_idx on zifek_partner_visits (visited_at);

${DEMO}`;
}

export function buildPartnerSchema(dialect: SqlDialect): string {
  if (dialect === 'mysql') return mysql();
  if (dialect === 'sqlite') return sqlite();
  return postgres();
}

export function schemaFileName(dialect: SqlDialect): string {
  if (dialect === 'mysql') return 'zifek-tables-mysql.sql';
  if (dialect === 'sqlite') return 'zifek-tables-sqlite.sql';
  return 'zifek-tables-postgresql.sql';
}