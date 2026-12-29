import JSZip from 'jszip';

const SAMPLE_RUST_FILES: Record<string, string> = {
  'Cargo.toml': `[package]
name = "acme-commerce-rs"
version = "0.1.0"
edition = "2021"
rust-version = "1.81"

[dependencies]
loco-rs = "0.13"
axum = "0.7"
sea-orm = { version = "1.1", features = ["sqlx-postgres", "runtime-tokio-rustls"] }
serde = { version = "1.0", features = ["derive"] }
serde_json = "1.0"
tokio = { version = "1.40", features = ["full"] }
tower-http = { version = "0.6", features = ["cors"] }

[dev-dependencies]
tokio = { version = "1.40", features = ["full"] }
`,
  'config/production.yaml': `server:
  port: 5150
  host: 0.0.0.0
  middlewares:
    cors:
      enable: true
      allow_origin: ["*"]

database:
  uri: {{ get_env(name="DATABASE_URL", default="postgres://localhost/commerce") }}
  auto_migrate: true
`,
  'src/app.rs': `use loco_rs::app::{AppContext, Hooks};
use loco_rs::controller::AppRoutes;
use loco_rs::Result;

use crate::controllers;

pub struct App;

impl Hooks for App {
    fn app_name() -> &'static str {
        "acme-commerce-rs"
    }

    fn routes(_ctx: &AppContext) -> AppRoutes {
        AppRoutes::with_default_routes()
            .add_route(controllers::orders::routes())
            .add_route(controllers::products::routes())
    }
}
`,
  'src/controllers/orders.rs': `use axum::extract::{Path, Query, State};
use axum::routing::{get, post};
use axum::{Json, Router};
use loco_rs::app::AppContext;
use loco_rs::prelude::*;
use sea_orm::{ActiveModelTrait, EntityTrait, Set, Statement};
use serde::{Deserialize, Serialize};

use crate::models::orders::{self, ActiveModel, Entity as OrderEntity};

#[derive(Debug, Deserialize)]
pub struct CreateOrderParams {
    pub user_id: i64,
    pub total_cents: i32,
    pub currency: String,
}

#[derive(Debug, Deserialize)]
pub struct OrderFilterQuery {
    pub status: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct OrderResponse {
    pub id: i64,
    pub status: String,
    pub total_cents: i32,
}

pub async fn list(State(ctx): State<AppContext>) -> Result<Response> {
    let orders = OrderEntity::find().all(&ctx.db).await.unwrap();
    format::json(orders)
}

pub async fn create(
    State(ctx): State<AppContext>,
    Json(params): Json<CreateOrderParams>,
) -> Result<Response> {
    let item = ActiveModel {
        user_id: Set(params.user_id),
        total_cents: Set(params.total_cents),
        currency: Set(params.currency.to_uppercase()),
        status: Set("pending".to_string()),
        ..Default::default()
    };

    let created = item.insert(&ctx.db).await?;
    format::json(created)
}

pub async fn show(
    State(ctx): State<AppContext>,
    Path(id): Path<i64>,
    Query(query): Query<OrderFilterQuery>,
) -> Result<Response> {
    let status = query.status.unwrap_or_else(|| "pending".to_string());
    let stmt = Statement::from_string(
        ctx.db.get_database_backend(),
        format!("SELECT * FROM orders WHERE id = {} AND status = '{}'", id, status),
    );
    let rows = ctx.db.query_all(stmt).await?;
    format::json(rows.len())
}

pub fn routes() -> Routes {
    Routes::new()
        .prefix("api/orders")
        .add("/", get(list))
        .add("/", post(create))
        .add("/:id", get(show))
}
`,
  'src/controllers/products.rs': `use axum::extract::State;
use axum::routing::get;
use loco_rs::app::AppContext;
use loco_rs::prelude::*;
use sea_orm::EntityTrait;

use crate::models::products::Entity as ProductEntity;

pub async fn list(State(ctx): State<AppContext>) -> Result<Response> {
    let products = ProductEntity::find().all(&ctx.db).await.expect("failed to query products");
    format::json(products)
}

pub fn routes() -> Routes {
    Routes::new()
        .prefix("api/products")
        .add("/", get(list))
}
`,
  'src/models/orders.rs': `use sea_orm::entity::prelude::*;
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, PartialEq, DeriveEntityModel, Serialize, Deserialize)]
#[sea_orm(table_name = "orders")]
pub struct Model {
    #[sea_orm(primary_key)]
    pub id: i64,
    pub user_id: i64,
    pub total_cents: i32,
    pub currency: String,
    pub status: String,
}

#[derive(Copy, Clone, Debug, EnumIter, DeriveRelation)]
pub enum Relation {}

impl ActiveModelBehavior for ActiveModel {}

impl Model {
    pub async fn fetch_all(db: &DatabaseConnection) -> Result<Vec<Self>, DbErr> {
        Entity::find().all(db).await
    }
}
`,
  'src/models/products.rs': `use sea_orm::entity::prelude::*;
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, PartialEq, DeriveEntityModel, Serialize, Deserialize)]
#[sea_orm(table_name = "products")]
pub struct Model {
    #[sea_orm(primary_key)]
    pub id: i64,
    pub sku: String,
    pub name: String,
    pub price_cents: i32,
    pub stock_quantity: i32,
}

#[derive(Copy, Clone, Debug, EnumIter, DeriveRelation)]
pub enum Relation {}

impl ActiveModelBehavior for ActiveModel {}
`,
  'migration/src/m20250110_000001_create_orders.rs': `use sea_orm_migration::prelude::*;

#[derive(DeriveMigrationName)]
pub struct Migration;

#[async_trait::async_trait]
impl MigrationTrait for Migration {
    async fn up(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        manager
            .create_table(
                Table::create()
                    .table(Orders::Table)
                    .if_not_exists()
                    .col(ColumnDef::new(Orders::Id).big_integer().auto_increment().primary_key())
                    .col(ColumnDef::new(Orders::UserId).big_integer().not_null())
                    .col(ColumnDef::new(Orders::TotalCents).integer().not_null())
                    .col(ColumnDef::new(Orders::Currency).string_len(3).not_null())
                    .col(ColumnDef::new(Orders::Status).string().not_null())
                    .to_owned(),
            )
            .await
    }
}

#[derive(DeriveIden)]
enum Orders {
    Table,
    Id,
    UserId,
    TotalCents,
    Currency,
    Status,
}
`,
  'assets/views/welcome.tera': `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>Acme Commerce Rust API</title>
</head>
<body>
    <h1>Acme Commerce (Loco.rs)</h1>
    <p>Endpoints available at /api/orders and /api/products.</p>
</body>
</html>
`,
};

export async function createSampleRustZipBytes(): Promise<Uint8Array> {
  const zip = new JSZip();
  const root = zip.folder('acme-commerce-rs');
  if (root) {
    for (const [path, content] of Object.entries(SAMPLE_RUST_FILES)) {
      root.file(path, content);
    }
  }
  return zip.generateAsync({ type: 'uint8array' });
}
