import "dotenv/config";
import fs from "fs";
import mysql from "mysql2/promise";
import type { Pool, PoolOptions, RowDataPacket, PoolConnection } from "mysql2/promise";
import bcrypt from "bcryptjs";

// Determine if we should connect using the Production Database URL
export const isProduction =
  process.env.NODE_ENV === "production" ||
  Boolean(process.env.DATABASE_URL) ||
  process.env.USE_PRODUCTION_DB === "true";

// Development local MySQL configurations (loaded from environment variables)
const devDbHost = process.env.DB_HOST || "localhost";
const devDbPort = process.env.DB_PORT ? parseInt(process.env.DB_PORT, 10) : 3306;
const devDbUser = process.env.DB_USER || "Hulu-market";
const devDbPassword = process.env.DB_PASSWORD !== undefined ? process.env.DB_PASSWORD : "Hulu-market";
const devDbName = process.env.DB_NAME || "Hulu_market";

/**
 * Configure Pool Options based on environment
 */
let poolConfig: PoolOptions;
export let dbTargetDescription: string;

if (isProduction) {
  // Read production connection URI exclusively from environment variables
  const rawUri =
    process.env.DATABASE_URL ||
    process.env.PRODUCTION_DATABASE_URL ||
    "";

  if (!rawUri) {
    throw new Error(
      "[Database Error] Running in production mode, but neither DATABASE_URL nor PRODUCTION_DATABASE_URL is set."
    );
  }

  // Clean URI query string (e.g. ?ssl-mode=REQUIRED) so mysql2 does not trigger configuration warnings
  const cleanUri = rawUri.replace(/\?.*$/, "");

  // Load managed database provider CA certificate if configured, and enforce strict TLS verification
  const inlineCa = process.env.DB_SSL_CA ? process.env.DB_SSL_CA.replace(/\\n/g, "\n") : undefined;
  const fileCa =
    !inlineCa && process.env.DB_SSL_CA_PATH && fs.existsSync(process.env.DB_SSL_CA_PATH)
      ? fs.readFileSync(process.env.DB_SSL_CA_PATH, "utf8")
      : undefined;
  const caCert = inlineCa || fileCa;

  poolConfig = {
    uri: cleanUri,
    ssl: {
      rejectUnauthorized: true,
      ...(caCert ? { ca: caCert } : {}),
    },
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
  };
  dbTargetDescription = `Managed MySQL Cluster (Production)`;
} else {
  poolConfig = {
    host: devDbHost,
    port: devDbPort,
    user: devDbUser,
    password: devDbPassword,
    database: devDbName,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
  };
  dbTargetDescription = `Local MySQL (Development) - ${devDbUser}@${devDbHost}:${devDbPort}/${devDbName}`;
}

export const pool: Pool = mysql.createPool(poolConfig);

/**
 * Helper to check if a column exists in a table via information_schema.
 * 100% compatible across all MySQL versions (5.7, 8.0, Aiven MySQL, MariaDB).
 */
async function checkColumnExists(
  conn: PoolConnection,
  tableName: string,
  columnName: string
): Promise<boolean> {
  const [rows] = await conn.query<RowDataPacket[]>(
    `SELECT COLUMN_NAME 
     FROM information_schema.COLUMNS 
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ? 
     LIMIT 1`,
    [tableName, columnName]
  );
  return rows.length > 0;
}

/**
 * Safely adds a column to a table if it does not already exist.
 * Avoids unsupported 'ADD COLUMN IF NOT EXISTS' syntax across MySQL variants.
 * Handles each column individually so a failure on one does not block others.
 */
async function safeAddColumn(
  conn: PoolConnection,
  tableName: string,
  columnName: string,
  columnDefinition: string
): Promise<void> {
  try {
    const exists = await checkColumnExists(conn, tableName, columnName);
    if (!exists) {
      await conn.query(`ALTER TABLE \`${tableName}\` ADD COLUMN \`${columnName}\` ${columnDefinition}`);
      console.log(`[Database Migration] Added column ${tableName}.${columnName}`);
    }
  } catch (err: unknown) {
    const error = err as Error;
    if ((error as any).code === "ER_DUP_FIELDNAME" || error.message?.includes("Duplicate column")) {
      console.debug(`[Database Migration Note] Column ${tableName}.${columnName} already present.`);
    } else {
      console.error(`[Database Migration Error] Failed to add column ${tableName}.${columnName}:`, error.message);
    }
  }
}

/**
 * Safely modifies a column definition if needed (e.g. widening an ENUM to VARCHAR).
 */
async function safeModifyColumn(
  conn: PoolConnection,
  tableName: string,
  columnName: string,
  modifyClause: string,
  conditionFn?: (colInfo: { DATA_TYPE?: string; COLUMN_TYPE?: string; IS_NULLABLE?: string }) => boolean
): Promise<void> {
  try {
    const [rows] = await conn.query<RowDataPacket[]>(
      `SELECT DATA_TYPE, COLUMN_TYPE, IS_NULLABLE 
       FROM information_schema.COLUMNS 
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ? 
       LIMIT 1`,
      [tableName, columnName]
    );

    if (rows.length > 0) {
      const colInfo = rows[0] as { DATA_TYPE?: string; COLUMN_TYPE?: string; IS_NULLABLE?: string };
      const shouldModify = conditionFn ? conditionFn(colInfo) : true;
      if (shouldModify) {
        await conn.query(`ALTER TABLE \`${tableName}\` MODIFY COLUMN \`${columnName}\` ${modifyClause}`);
        console.log(`[Database Migration] Modified column ${tableName}.${columnName} (${modifyClause})`);
      }
    }
  } catch (err: unknown) {
    console.error(`[Database Migration Error] Failed to modify column ${tableName}.${columnName}:`, (err as Error).message);
  }
}

/**
 * Safely adds a non-unique index to a table if an index with that name does not already exist.
 * Compatible across MySQL 5.7, 8.0, Aiven MySQL, and MariaDB.
 */
async function safeAddIndex(
  conn: PoolConnection,
  tableName: string,
  indexName: string,
  columnsClause: string
): Promise<void> {
  try {
    const [rows] = await conn.query<RowDataPacket[]>(
      `SELECT INDEX_NAME
       FROM information_schema.STATISTICS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?
       LIMIT 1`,
      [tableName, indexName]
    );
    if (rows.length === 0) {
      await conn.query(`ALTER TABLE \`${tableName}\` ADD INDEX \`${indexName}\` (${columnsClause})`);
      console.log(`[Database Migration] Added index ${indexName} on ${tableName} (${columnsClause})`);
    }
  } catch (err: unknown) {
    const error = err as Error;
    if ((error as any).code === "ER_DUP_KEYNAME" || error.message?.includes("Duplicate key name")) {
      console.debug(`[Database Migration Note] Index ${indexName} on ${tableName} already present.`);
    } else {
      console.error(`[Database Migration Error] Failed to add index ${indexName} on ${tableName}:`, error.message);
    }
  }
}

/**
 * Initializes the MySQL database and ensures all core tables exist.
 */
export async function initDatabase(): Promise<boolean> {
  try {
    // Only attempt CREATE DATABASE IF NOT EXISTS for local development server
    if (!isProduction) {
      try {
        const rootConn = await mysql.createConnection({
          host: devDbHost,
          port: devDbPort,
          user: devDbUser,
          password: devDbPassword,
        });
        await rootConn.query(
          `CREATE DATABASE IF NOT EXISTS \`${devDbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`
        );
        await rootConn.end();
      } catch (err: unknown) {
        console.debug(
          "Note: Automatic CREATE DATABASE skipped (permissions or managed database):",
          (err as Error).message
        );
      }
    }

    const conn = await pool.getConnection();

    // 1. Users table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS users (
        id INT AUTO_INCREMENT PRIMARY KEY,
        first_name VARCHAR(100) NOT NULL,
        last_name VARCHAR(100) NOT NULL,
        email VARCHAR(255) NOT NULL UNIQUE,
        phone VARCHAR(50) NOT NULL,
        password_hash VARCHAR(255) NOT NULL,
        balance DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
        locked_balance DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
        role ENUM('user', 'admin') NOT NULL DEFAULT 'user',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_users_email (email)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 2. Channel Listings table (Supports Social Media & Digital Products)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS channels (
        id INT AUTO_INCREMENT PRIMARY KEY,
        seller_id INT,
        name VARCHAR(255) NOT NULL,
        platform VARCHAR(100) NULL DEFAULT NULL,
        category VARCHAR(100) NOT NULL,
        listing_type VARCHAR(50) NOT NULL DEFAULT 'social-media',
        subcategory VARCHAR(100) NULL DEFAULT NULL,
        file_format VARCHAR(50) NULL DEFAULT NULL,
        page_count INT NULL DEFAULT NULL,
        language VARCHAR(50) NULL DEFAULT NULL,
        digital_metadata TEXT NULL DEFAULT NULL,
        subscribers VARCHAR(50) NOT NULL DEFAULT '0',
        views_or_likes VARCHAR(50) NOT NULL DEFAULT '0',
        price DECIMAL(15, 2) NOT NULL,
        link_url VARCHAR(500),
        screenshot_url VARCHAR(500) NULL,
        supporting_screenshots TEXT NULL,
        description TEXT NULL,
        seller_username VARCHAR(150) NULL,
        seller_phone VARCHAR(50) NULL,
        rejection_reason TEXT NULL,
        reviewed_by INT NULL DEFAULT NULL,
        reviewed_at TIMESTAMP NULL DEFAULT NULL,
        agreed_declaration BOOLEAN NOT NULL DEFAULT FALSE,
        declared_at TIMESTAMP NULL DEFAULT NULL,
        status ENUM('active', 'pending', 'sold', 'rejected') NOT NULL DEFAULT 'pending',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_channels_platform (platform),
        INDEX idx_channels_status (status),
        INDEX idx_channels_listing_type (listing_type),
        INDEX idx_channels_subcategory (subcategory)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // Migrate channels columns if table already existed (safe, repeatable & compatible)
    await safeAddColumn(conn, "channels", "screenshot_url", "VARCHAR(500) NULL");
    await safeAddColumn(conn, "channels", "supporting_screenshots", "TEXT NULL");
    await safeAddColumn(conn, "channels", "description", "TEXT NULL");
    await safeAddColumn(conn, "channels", "seller_username", "VARCHAR(150) NULL");
    await safeAddColumn(conn, "channels", "seller_phone", "VARCHAR(50) NULL");
    await safeAddColumn(conn, "channels", "rejection_reason", "TEXT NULL");
    
    // Foundational digital product columns
    await safeModifyColumn(
      conn,
      "channels",
      "platform",
      "VARCHAR(100) NULL DEFAULT NULL",
      (col) => col.DATA_TYPE?.toLowerCase() === "enum" || col.IS_NULLABLE === "NO"
    );
    await safeAddColumn(conn, "channels", "listing_type", "VARCHAR(50) NOT NULL DEFAULT 'social-media'");
    await safeAddColumn(conn, "channels", "subcategory", "VARCHAR(100) NULL DEFAULT NULL");
    await safeAddColumn(conn, "channels", "file_format", "VARCHAR(50) NULL DEFAULT NULL");
    await safeAddColumn(conn, "channels", "page_count", "INT NULL DEFAULT NULL");
    await safeAddColumn(conn, "channels", "language", "VARCHAR(50) NULL DEFAULT NULL");
    await safeAddColumn(conn, "channels", "digital_metadata", "TEXT NULL DEFAULT NULL");
    await safeAddColumn(conn, "channels", "reviewed_by", "INT NULL DEFAULT NULL");
    await safeAddColumn(conn, "channels", "reviewed_at", "TIMESTAMP NULL DEFAULT NULL");
    await safeAddColumn(conn, "channels", "agreed_declaration", "BOOLEAN NOT NULL DEFAULT FALSE");
    await safeAddColumn(conn, "channels", "declared_at", "TIMESTAMP NULL DEFAULT NULL");

    // 3. Transactions & Escrow table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS transactions (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        type ENUM('deposit', 'withdrawal', 'escrow_hold', 'escrow_release', 'purchase') NOT NULL,
        amount DECIMAL(15, 2) NOT NULL,
        payment_method VARCHAR(50) NOT NULL,
        account_number VARCHAR(100),
        account_name VARCHAR(150),
        reference_code VARCHAR(100),
        screenshot_url VARCHAR(500) NULL,
        status ENUM('pending', 'approved', 'rejected', 'completed') NOT NULL DEFAULT 'pending',
        admin_notes TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_tx_user (user_id),
        INDEX idx_tx_status (status)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // Migrate: add screenshot_url if table already existed without it
    await safeAddColumn(conn, "transactions", "screenshot_url", "VARCHAR(500) NULL");

    // 4. Escrow P2P Orders table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS escrow_orders (
        id INT AUTO_INCREMENT PRIMARY KEY,
        channel_id INT,
        channel_name VARCHAR(255) NOT NULL,
        platform VARCHAR(50) NOT NULL,
        listing_type VARCHAR(50) NOT NULL DEFAULT 'social-media',
        buyer_id INT NOT NULL,
        buyer_name VARCHAR(150),
        seller_id INT,
        seller_name VARCHAR(150),
        amount DECIMAL(15, 2) NOT NULL,
        status ENUM('processing', 'success', 'cancelled') NOT NULL DEFAULT 'processing',
        buyer_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
        seller_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
        buyer_confirmation_requested BOOLEAN NOT NULL DEFAULT FALSE,
        is_closed BOOLEAN NOT NULL DEFAULT FALSE,
        closed_at TIMESTAMP NULL,
        closed_by INT NULL DEFAULT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_escrow_buyer (buyer_id),
        INDEX idx_escrow_seller (seller_id),
        INDEX idx_escrow_status (status),
        INDEX idx_escrow_channel_buyer_status (channel_id, buyer_id, status)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // Migrate: add new columns if table already existed
    await safeAddColumn(conn, "escrow_orders", "listing_type", "VARCHAR(50) NOT NULL DEFAULT 'social-media'");
    await safeAddColumn(conn, "escrow_orders", "buyer_confirmed", "BOOLEAN NOT NULL DEFAULT FALSE");
    await safeAddColumn(conn, "escrow_orders", "seller_confirmed", "BOOLEAN NOT NULL DEFAULT FALSE");
    await safeAddColumn(conn, "escrow_orders", "buyer_confirmation_requested", "BOOLEAN NOT NULL DEFAULT FALSE");
    await safeAddColumn(conn, "escrow_orders", "is_closed", "BOOLEAN NOT NULL DEFAULT FALSE");
    await safeAddColumn(conn, "escrow_orders", "closed_at", "TIMESTAMP NULL");
    // Feature 10: record which admin performed the closure
    await safeAddColumn(conn, "escrow_orders", "closed_by", "INT NULL DEFAULT NULL");
    await safeAddIndex(conn, "escrow_orders", "idx_escrow_channel_buyer_status", "`channel_id`, `buyer_id`, `status`");
    await safeAddIndex(conn, "escrow_orders", "idx_escrow_closed", "`is_closed`, `status`");

    // 5. Escrow Chat Messages (Supervised by Admin, Seller, and Buyer)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS escrow_messages (
        id INT AUTO_INCREMENT PRIMARY KEY,
        order_id INT NOT NULL,
        sender_id INT NOT NULL,
        sender_name VARCHAR(150) NOT NULL,
        sender_role ENUM('buyer', 'seller', 'admin') NOT NULL,
        message TEXT NOT NULL,
        message_type ENUM('text', 'voice', 'image') NOT NULL DEFAULT 'text',
        attachment_url VARCHAR(500) NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_msg_order (order_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // Migrate: add new columns if table already existed
    await safeAddColumn(conn, "escrow_messages", "message_type", "ENUM('text','voice','image') NOT NULL DEFAULT 'text'");
    await safeAddColumn(conn, "escrow_messages", "attachment_url", "VARCHAR(500) NULL");

    // 6. Persistent support conversations between users and administrators
    await conn.query(`
      CREATE TABLE IF NOT EXISTS support_messages (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        sender_id INT NOT NULL,
        sender_role ENUM('user', 'admin') NOT NULL,
        message TEXT NOT NULL,
        is_read BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_support_user_message (user_id, id),
        INDEX idx_support_unread (user_id, sender_role, is_read)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 6. User Notifications table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS notifications (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        type VARCHAR(50) NOT NULL DEFAULT 'system',
        title VARCHAR(255) NOT NULL,
        message TEXT NOT NULL,
        action_url VARCHAR(255) NULL,
        action_label VARCHAR(100) NULL,
        order_id INT NULL DEFAULT NULL,
        dispute_id INT NULL DEFAULT NULL,
        event_key VARCHAR(120) NULL DEFAULT NULL,
        is_read BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_notif_user (user_id),
        INDEX idx_notif_user_read (user_id, is_read, id),
        UNIQUE KEY uq_notif_user_event (user_id, event_key)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // Migrate notifications table safely if it already existed
    await safeAddColumn(conn, "notifications", "order_id", "INT NULL DEFAULT NULL");
    await safeAddColumn(conn, "notifications", "dispute_id", "INT NULL DEFAULT NULL");
    await safeAddColumn(conn, "notifications", "event_key", "VARCHAR(120) NULL DEFAULT NULL");
    await safeAddIndex(conn, "notifications", "idx_notif_user_read", "`user_id`, `is_read`, `id`");
    try {
      const [notifIdx]: [RowDataPacket[], unknown] = await conn.query(
        "SHOW INDEX FROM notifications WHERE Key_name = 'uq_notif_user_event'"
      );
      if (notifIdx.length === 0) {
        await conn.query("ALTER TABLE notifications ADD UNIQUE KEY uq_notif_user_event (user_id, event_key)");
      }
    } catch (e: any) {
      if (e?.code !== "ER_DUP_KEYNAME") {
        console.warn("[DB Migration] Note on uq_notif_user_event:", e.message);
      }
    }

    // 7. User Favorites table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS user_favorites (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        channel_id INT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_user_fav (user_id, channel_id),
        INDEX idx_fav_user (user_id),
        INDEX idx_fav_channel (channel_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 8. Escrow message reads — tracks last-read timestamp & message ID per user per order (for unread badge)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS escrow_order_reads (
        id INT AUTO_INCREMENT PRIMARY KEY,
        order_id INT NOT NULL,
        user_id INT NOT NULL,
        last_read_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        last_read_message_id INT NOT NULL DEFAULT 0,
        UNIQUE KEY uq_order_user_read (order_id, user_id),
        INDEX idx_reads_user (user_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);
    await safeAddColumn(conn, "escrow_order_reads", "last_read_message_id", "INT NOT NULL DEFAULT 0");

    // 9. Digital Product Original Files (Secure Private Storage Metadata)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS digital_product_files (
        id INT AUTO_INCREMENT PRIMARY KEY,
        listing_id INT NOT NULL,
        seller_id INT NOT NULL,
        original_filename VARCHAR(255) NOT NULL,
        file_format VARCHAR(20) NOT NULL,
        mime_type VARCHAR(100) NOT NULL,
        file_size_bytes BIGINT NOT NULL,
        storage_key VARCHAR(255) NOT NULL,
        checksum_sha256 VARCHAR(64) NOT NULL,
        status ENUM('pending', 'uploaded', 'failed') NOT NULL DEFAULT 'uploaded',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_dpf_listing (listing_id),
        INDEX idx_dpf_listing (listing_id),
        INDEX idx_dpf_seller (seller_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // Migration: Safe addition of UNIQUE KEY uq_dpf_listing on digital_product_files if missing
    try {
      const [indexes]: [RowDataPacket[], unknown] = await conn.query(
        "SHOW INDEX FROM digital_product_files WHERE Key_name = 'uq_dpf_listing'"
      );
      if (indexes.length === 0) {
        const [dups]: [RowDataPacket[], unknown] = await conn.query(
          "SELECT listing_id, COUNT(*) as cnt FROM digital_product_files GROUP BY listing_id HAVING cnt > 1"
        );
        if (dups.length > 0) {
          const dupIds = dups.map((d: any) => d.listing_id);
          console.error(
            `[DB Migration Warning] Found ${dups.length} duplicate listing_id(s) in digital_product_files: ${dupIds.join(
              ", "
            )}. Unique constraint uq_dpf_listing deferred until duplicates are resolved manually.`
          );
        } else {
          await conn.query("ALTER TABLE digital_product_files ADD UNIQUE KEY uq_dpf_listing (listing_id)");
          console.log("[DB Migration] Successfully added UNIQUE KEY uq_dpf_listing on digital_product_files.");
        }
      }
    } catch (migErr: any) {
      console.warn("[DB Migration] Note on uq_dpf_listing:", migErr.message);
    }

    // 10. Failed Storage Cleanups (Reconciliation queue for deleted listings / orphaned files)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS failed_storage_cleanups (
        id INT AUTO_INCREMENT PRIMARY KEY,
        storage_key VARCHAR(255) NOT NULL,
        listing_id INT NULL,
        reason VARCHAR(255) NULL,
        status ENUM('pending', 'resolved', 'failed') NOT NULL DEFAULT 'pending',
        retry_count INT NOT NULL DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_fsc_status (status),
        INDEX idx_fsc_key (storage_key)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 11. Digital Order Deliveries (Feature 8: Seller file delivery per escrow order)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS digital_order_deliveries (
        id INT AUTO_INCREMENT PRIMARY KEY,
        order_id INT NOT NULL,
        listing_id INT NOT NULL,
        seller_id INT NOT NULL,
        buyer_id INT NOT NULL,
        file_count INT NOT NULL DEFAULT 0,
        delivery_note TEXT NULL,
        status ENUM('delivered', 'revoked') NOT NULL DEFAULT 'delivered',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_dod_order (order_id),
        INDEX idx_dod_seller (seller_id),
        INDEX idx_dod_buyer (buyer_id),
        INDEX idx_dod_listing (listing_id),
        CONSTRAINT fk_dod_order FOREIGN KEY (order_id) REFERENCES escrow_orders(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 12. Digital Order Delivery Files (Private storage metadata for delivered files)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS digital_order_delivery_files (
        id INT AUTO_INCREMENT PRIMARY KEY,
        delivery_id INT NOT NULL,
        order_id INT NOT NULL,
        listing_id INT NOT NULL,
        seller_id INT NOT NULL,
        original_filename VARCHAR(255) NOT NULL,
        file_format VARCHAR(32) NOT NULL,
        mime_type VARCHAR(128) NOT NULL,
        file_size_bytes BIGINT NOT NULL,
        storage_key VARCHAR(255) NOT NULL,
        checksum_sha256 VARCHAR(64) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_dodf_storage_key (storage_key),
        INDEX idx_dodf_delivery (delivery_id),
        INDEX idx_dodf_order (order_id),
        INDEX idx_dodf_seller (seller_id),
        CONSTRAINT fk_dodf_delivery FOREIGN KEY (delivery_id) REFERENCES digital_order_deliveries(id) ON DELETE CASCADE,
        CONSTRAINT fk_dodf_order FOREIGN KEY (order_id) REFERENCES escrow_orders(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 13. Digital Order File Downloads (Feature 9: Download audit & access tracking)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS digital_order_file_downloads (
        id INT AUTO_INCREMENT PRIMARY KEY,
        order_id INT NOT NULL,
        delivery_id INT NOT NULL,
        file_id INT NOT NULL,
        buyer_id INT NOT NULL,
        ip_address VARCHAR(45) NULL,
        user_agent VARCHAR(255) NULL,
        status ENUM('success', 'failed') NOT NULL DEFAULT 'success',
        downloaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_dofd_order (order_id),
        INDEX idx_dofd_file (file_id),
        INDEX idx_dofd_buyer (buyer_id),
        CONSTRAINT fk_dofd_order FOREIGN KEY (order_id) REFERENCES escrow_orders(id) ON DELETE CASCADE,
        CONSTRAINT fk_dofd_file FOREIGN KEY (file_id) REFERENCES digital_order_delivery_files(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 14. Disputes & Admin Dispute Handling (Feature 11)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS disputes (
        id INT AUTO_INCREMENT PRIMARY KEY,
        order_id INT NOT NULL,
        listing_id INT NULL,
        submitted_by INT NOT NULL,
        submitted_role ENUM('buyer', 'seller') NOT NULL,
        category VARCHAR(80) NOT NULL,
        description TEXT NOT NULL,
        status ENUM('open', 'under_review', 'awaiting_information', 'resolved', 'rejected') NOT NULL DEFAULT 'open',
        resolution_outcome ENUM('none', 'buyer_favor', 'seller_favor', 'mutual_agreement', 'dismissed') NOT NULL DEFAULT 'none',
        resolution_summary TEXT NULL,
        assigned_admin_id INT NULL,
        resolved_by INT NULL,
        resolved_at TIMESTAMP NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_disputes_order (order_id),
        INDEX idx_disputes_status (status),
        INDEX idx_disputes_submitter (submitted_by),
        CONSTRAINT fk_disputes_order FOREIGN KEY (order_id) REFERENCES escrow_orders(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 15. Dispute Audit History & Internal Admin Notes (Feature 11)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS dispute_history (
        id INT AUTO_INCREMENT PRIMARY KEY,
        dispute_id INT NOT NULL,
        actor_id INT NOT NULL,
        actor_role ENUM('buyer', 'seller', 'admin') NOT NULL,
        action_type ENUM('created', 'status_change', 'admin_note', 'info_request', 'info_submitted', 'evidence_added', 'resolved', 'rejected') NOT NULL,
        from_status VARCHAR(40) NULL,
        to_status VARCHAR(40) NULL,
        note TEXT NULL,
        is_internal BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_dh_dispute (dispute_id),
        CONSTRAINT fk_dh_dispute FOREIGN KEY (dispute_id) REFERENCES disputes(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 16. Dispute Evidence Metadata (Private Storage, Feature 11)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS dispute_evidence (
        id INT AUTO_INCREMENT PRIMARY KEY,
        dispute_id INT NOT NULL,
        order_id INT NOT NULL,
        uploaded_by INT NOT NULL,
        uploader_role ENUM('buyer', 'seller', 'admin') NOT NULL,
        original_filename VARCHAR(255) NOT NULL,
        file_format VARCHAR(32) NOT NULL,
        mime_type VARCHAR(128) NOT NULL,
        file_size_bytes BIGINT NOT NULL,
        storage_key VARCHAR(255) NOT NULL,
        checksum_sha256 VARCHAR(64) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_de_storage_key (storage_key),
        INDEX idx_de_dispute (dispute_id),
        INDEX idx_de_order (order_id),
        CONSTRAINT fk_de_dispute FOREIGN KEY (dispute_id) REFERENCES disputes(id) ON DELETE CASCADE,
        CONSTRAINT fk_de_order FOREIGN KEY (order_id) REFERENCES escrow_orders(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 17. Help Center Categories (Phase 3)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS help_categories (
        id INT AUTO_INCREMENT PRIMARY KEY,
        title VARCHAR(150) NOT NULL,
        slug VARCHAR(120) NOT NULL,
        description TEXT NOT NULL,
        icon VARCHAR(60) NOT NULL DEFAULT 'HelpCircle',
        status ENUM('published', 'inactive') NOT NULL DEFAULT 'published',
        sort_order INT NOT NULL DEFAULT 1,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_help_cat_slug (slug),
        INDEX idx_help_cat_status_order (status, sort_order)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 18. Help Center Guides (Phase 3)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS help_guides (
        id INT AUTO_INCREMENT PRIMARY KEY,
        title VARCHAR(200) NOT NULL,
        slug VARCHAR(120) NOT NULL,
        short_description TEXT NOT NULL,
        category_slug VARCHAR(120) NOT NULL,
        platform VARCHAR(60) NULL,
        overview TEXT NOT NULL,
        before_you_start_json LONGTEXT NOT NULL,
        steps_json LONGTEXT NOT NULL,
        secondary_steps_title VARCHAR(200) NULL,
        secondary_steps_json LONGTEXT NULL,
        images_json LONGTEXT NOT NULL,
        warnings_json LONGTEXT NOT NULL,
        buyer_verification_json LONGTEXT NULL,
        seller_responsibilities_json LONGTEXT NULL,
        troubleshooting_json LONGTEXT NOT NULL,
        faqs_json LONGTEXT NULL,
        official_links_json LONGTEXT NOT NULL,
        keywords_json LONGTEXT NOT NULL,
        needs_admin_review_json LONGTEXT NULL,
        popular BOOLEAN NOT NULL DEFAULT FALSE,
        status ENUM('draft', 'pending_review', 'published', 'unpublished', 'archived') NOT NULL DEFAULT 'draft',
        last_verified VARCHAR(32) NULL,
        created_by INT NULL,
        updated_by INT NULL,
        published_by INT NULL,
        published_at TIMESTAMP NULL DEFAULT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_help_guide_slug (slug),
        INDEX idx_help_guide_status (status),
        INDEX idx_help_guide_cat (category_slug),
        INDEX idx_help_guide_platform (platform)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 19. Help Center Audit Logs (Phase 3)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS help_guide_audit_logs (
        id INT AUTO_INCREMENT PRIMARY KEY,
        guide_id INT NULL,
        category_id INT NULL,
        actor_id INT NOT NULL,
        action VARCHAR(60) NOT NULL,
        from_status VARCHAR(32) NULL,
        to_status VARCHAR(32) NULL,
        note TEXT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_hgal_guide (guide_id),
        INDEX idx_hgal_cat (category_id),
        INDEX idx_hgal_created (created_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 20. Hulu Market Academy: Instructor Applications (Phase 1)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS instructor_applications (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        full_name VARCHAR(150) NOT NULL,
        headline VARCHAR(200) NOT NULL,
        biography TEXT NOT NULL,
        expertise_categories_json TEXT NOT NULL,
        portfolio_url VARCHAR(500) NULL DEFAULT NULL,
        ownership_declared BOOLEAN NOT NULL DEFAULT FALSE,
        declared_at TIMESTAMP NULL DEFAULT NULL,
        status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
        pending_lock_user_id INT GENERATED ALWAYS AS (CASE WHEN status = 'pending' THEN user_id ELSE NULL END) STORED,
        reviewed_by INT NULL DEFAULT NULL,
        reviewed_at TIMESTAMP NULL DEFAULT NULL,
        rejection_reason TEXT NULL DEFAULT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_ia_pending_user (pending_lock_user_id),
        INDEX idx_ia_user_created (user_id, created_at),
        INDEX idx_ia_status_created (status, created_at),
        CONSTRAINT fk_ia_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 21. Hulu Market Academy: Authoritative Instructor Profiles (Phase 1)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS instructor_profiles (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        application_id INT NOT NULL,
        status ENUM('approved', 'suspended') NOT NULL DEFAULT 'approved',
        approved_by INT NOT NULL,
        approved_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        suspended_by INT NULL DEFAULT NULL,
        suspended_at TIMESTAMP NULL DEFAULT NULL,
        suspension_reason TEXT NULL DEFAULT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_ip_user (user_id),
        INDEX idx_ip_status (status),
        CONSTRAINT fk_ip_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        CONSTRAINT fk_ip_application FOREIGN KEY (application_id) REFERENCES instructor_applications(id) ON DELETE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 22. Hulu Market Academy: Audit Logs (Phase 1)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS academy_audit_logs (
        id INT AUTO_INCREMENT PRIMARY KEY,
        actor_id INT NOT NULL,
        actor_role ENUM('user', 'admin') NOT NULL,
        action VARCHAR(80) NOT NULL,
        target_type VARCHAR(60) NOT NULL,
        target_id INT NOT NULL,
        target_user_id INT NOT NULL,
        note TEXT NULL DEFAULT NULL,
        metadata_json TEXT NULL DEFAULT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_aal_target (target_type, target_id),
        INDEX idx_aal_target_user (target_user_id),
        INDEX idx_aal_created (created_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 23. Hulu Market Academy: Courses (Phase 2)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS academy_courses (
        id INT AUTO_INCREMENT PRIMARY KEY,
        instructor_id INT NOT NULL,
        title VARCHAR(200) NOT NULL,
        slug VARCHAR(140) NOT NULL,
        category VARCHAR(100) NOT NULL,
        short_description VARCHAR(500) NOT NULL,
        summary TEXT NOT NULL,
        learning_objectives_json TEXT NOT NULL,
        level ENUM('Beginner', 'Intermediate', 'Advanced') NOT NULL DEFAULT 'Beginner',
        language VARCHAR(80) NOT NULL,
        duration VARCHAR(80) NOT NULL,
        artwork_variant VARCHAR(40) NOT NULL DEFAULT 'web',
        price DECIMAL(15, 2) NOT NULL,
        ownership_declared BOOLEAN NOT NULL DEFAULT FALSE,
        declared_at TIMESTAMP NULL DEFAULT NULL,
        status ENUM('draft', 'pending_review', 'active', 'inactive', 'rejected', 'withdrawn') NOT NULL DEFAULT 'draft',
        current_version INT NOT NULL DEFAULT 1,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_ac_slug (slug),
        INDEX idx_ac_instructor (instructor_id),
        INDEX idx_ac_status (status),
        INDEX idx_ac_category (category),
        CONSTRAINT fk_ac_instructor FOREIGN KEY (instructor_id) REFERENCES users(id) ON DELETE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 24. Hulu Market Academy: Course Phases (Phase 2)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS academy_phases (
        id INT AUTO_INCREMENT PRIMARY KEY,
        course_id INT NOT NULL,
        phase_number INT NOT NULL,
        title VARCHAR(200) NOT NULL,
        short_description TEXT NOT NULL,
        icon_key ENUM('globe', 'code', 'layout', 'server', 'rocket') NOT NULL DEFAULT 'code',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_ap_course_num (course_id, phase_number),
        INDEX idx_ap_course (course_id),
        CONSTRAINT fk_ap_course FOREIGN KEY (course_id) REFERENCES academy_courses(id) ON DELETE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 25. Hulu Market Academy: Phase Topics (Phase 2)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS academy_topics (
        id INT AUTO_INCREMENT PRIMARY KEY,
        course_id INT NOT NULL,
        phase_id INT NOT NULL,
        topic_number INT NOT NULL,
        title VARCHAR(200) NOT NULL,
        description TEXT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_at_phase_num (phase_id, topic_number),
        INDEX idx_at_course (course_id),
        INDEX idx_at_phase (phase_id),
        CONSTRAINT fk_at_course FOREIGN KEY (course_id) REFERENCES academy_courses(id) ON DELETE RESTRICT,
        CONSTRAINT fk_at_phase FOREIGN KEY (phase_id) REFERENCES academy_phases(id) ON DELETE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 26. Hulu Market Academy: Topic YouTube Videos (Phase 2)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS academy_videos (
        id INT AUTO_INCREMENT PRIMARY KEY,
        course_id INT NOT NULL,
        topic_id INT NOT NULL,
        video_number INT NOT NULL,
        title VARCHAR(200) NOT NULL,
        description TEXT NULL,
        youtube_url VARCHAR(500) NOT NULL,
        youtube_video_id VARCHAR(20) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_av_topic_num (topic_id, video_number),
        INDEX idx_av_course (course_id),
        INDEX idx_av_topic (topic_id),
        CONSTRAINT fk_av_course FOREIGN KEY (course_id) REFERENCES academy_courses(id) ON DELETE RESTRICT,
        CONSTRAINT fk_av_topic FOREIGN KEY (topic_id) REFERENCES academy_topics(id) ON DELETE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 27. Hulu Market Academy: Topic Learning Resources (Phase 2, Private Storage)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS academy_learning_resources (
        id INT AUTO_INCREMENT PRIMARY KEY,
        course_id INT NOT NULL,
        topic_id INT NOT NULL,
        instructor_id INT NOT NULL,
        title VARCHAR(200) NOT NULL,
        original_filename VARCHAR(255) NOT NULL,
        file_format VARCHAR(20) NOT NULL,
        mime_type VARCHAR(128) NOT NULL,
        file_size_bytes BIGINT NOT NULL,
        storage_key VARCHAR(255) NOT NULL,
        checksum_sha256 VARCHAR(64) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_alr_storage_key (storage_key),
        INDEX idx_alr_topic (topic_id),
        INDEX idx_alr_course (course_id),
        CONSTRAINT fk_alr_course FOREIGN KEY (course_id) REFERENCES academy_courses(id) ON DELETE RESTRICT,
        CONSTRAINT fk_alr_topic FOREIGN KEY (topic_id) REFERENCES academy_topics(id) ON DELETE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 28. Hulu Market Academy: Immutable Course Versions & Moderation History (Phase 3)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS academy_course_versions (
        id INT AUTO_INCREMENT PRIMARY KEY,
        course_id INT NOT NULL,
        version_number INT NOT NULL,
        update_type ENUM('initial', 'correction', 'scope_expansion') NOT NULL DEFAULT 'initial',
        change_summary TEXT NULL,
        title VARCHAR(200) NOT NULL,
        category VARCHAR(100) NOT NULL,
        short_description VARCHAR(500) NOT NULL,
        summary TEXT NOT NULL,
        learning_objectives_json TEXT NOT NULL,
        level ENUM('Beginner', 'Intermediate', 'Advanced') NOT NULL DEFAULT 'Beginner',
        language VARCHAR(80) NOT NULL,
        duration VARCHAR(80) NOT NULL,
        artwork_variant VARCHAR(40) NOT NULL DEFAULT 'web',
        price DECIMAL(15, 2) NOT NULL,
        curriculum_snapshot_json LONGTEXT NOT NULL,
        moderation_status ENUM('draft', 'pending_review', 'approved', 'rejected', 'withdrawn') NOT NULL DEFAULT 'pending_review',
        pending_lock_course_id INT GENERATED ALWAYS AS (CASE WHEN moderation_status = 'pending_review' THEN course_id ELSE NULL END) STORED,
        submitted_by INT NOT NULL,
        submitted_at TIMESTAMP NULL DEFAULT NULL,
        reviewed_by INT NULL DEFAULT NULL,
        reviewed_at TIMESTAMP NULL DEFAULT NULL,
        rejection_reason TEXT NULL DEFAULT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_acv_course_ver (course_id, version_number),
        UNIQUE KEY uq_acv_pending_course (pending_lock_course_id),
        INDEX idx_acv_course (course_id),
        INDEX idx_acv_status (moderation_status, submitted_at),
        CONSTRAINT fk_acv_course FOREIGN KEY (course_id) REFERENCES academy_courses(id) ON DELETE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await safeAddColumn(conn, "academy_courses", "approved_version_id", "INT NULL DEFAULT NULL");
    await safeAddColumn(conn, "academy_courses", "latest_rejection_reason", "TEXT NULL DEFAULT NULL");
    await safeAddColumn(conn, "academy_courses", "cover_image_url", "VARCHAR(500) NULL DEFAULT NULL");
    await safeAddColumn(conn, "academy_phases", "cover_image_url", "VARCHAR(500) NULL DEFAULT NULL");
    await safeAddColumn(conn, "academy_course_versions", "cover_image_url", "VARCHAR(500) NULL DEFAULT NULL");
    await safeAddColumn(conn, "academy_phases", "is_archived", "BOOLEAN NOT NULL DEFAULT FALSE");
    await safeAddColumn(conn, "academy_topics", "is_archived", "BOOLEAN NOT NULL DEFAULT FALSE");
    await safeAddColumn(conn, "academy_learning_resources", "resource_number", "INT NOT NULL DEFAULT 0");
    await safeAddColumn(conn, "academy_learning_resources", "is_archived", "BOOLEAN NOT NULL DEFAULT FALSE");
    await conn.query(
      "UPDATE academy_learning_resources SET resource_number = id WHERE resource_number = 0"
    );
    await conn.query(
      `UPDATE academy_course_versions v
       JOIN academy_courses c ON c.approved_version_id = v.id
       SET v.cover_image_url = c.cover_image_url
       WHERE v.cover_image_url IS NULL AND c.cover_image_url IS NOT NULL`
    );

    await conn.query(`
      CREATE TABLE IF NOT EXISTS academy_cover_image_uploads (
        id INT AUTO_INCREMENT PRIMARY KEY,
        instructor_id INT NOT NULL,
        public_url VARCHAR(500) NOT NULL,
        mime_type VARCHAR(80) NOT NULL,
        file_size_bytes INT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_aciu_public_url (public_url),
        INDEX idx_aciu_instructor (instructor_id),
        CONSTRAINT fk_aciu_instructor FOREIGN KEY (instructor_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 29. Hulu Market Academy: Course-Access Investigations (Phase 4)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS academy_access_investigations (
        id INT AUTO_INCREMENT PRIMARY KEY,
        reported_buyer_id INT NOT NULL,
        course_id INT NOT NULL,
        order_id INT NULL DEFAULT NULL,
        issue_summary TEXT NOT NULL,
        diagnosis_code VARCHAR(80) NOT NULL,
        diagnosis_details_json TEXT NOT NULL,
        status ENUM('open', 'diagnosed', 'repair_deferred_pending_entitlement_system', 'closed') NOT NULL DEFAULT 'diagnosed',
        investigated_by INT NOT NULL,
        resolution_note TEXT NULL DEFAULT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_aai_buyer_course (reported_buyer_id, course_id),
        INDEX idx_aai_status (status),
        CONSTRAINT fk_aai_buyer FOREIGN KEY (reported_buyer_id) REFERENCES users(id) ON DELETE RESTRICT,
        CONSTRAINT fk_aai_course FOREIGN KEY (course_id) REFERENCES academy_courses(id) ON DELETE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 30. Hulu Market Academy: Course Purchase & Escrow Order Bridge (Phase 5)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS academy_course_orders (
        id INT AUTO_INCREMENT PRIMARY KEY,
        escrow_order_id INT NOT NULL,
        course_id INT NOT NULL,
        approved_version_id INT NOT NULL,
        buyer_id INT NOT NULL,
        instructor_id INT NOT NULL,
        price DECIMAL(15, 2) NOT NULL,
        course_title_snapshot VARCHAR(200) NOT NULL,
        course_slug_snapshot VARCHAR(200) NOT NULL,
        funding_state ENUM('pending_funding', 'escrow_funded', 'released', 'refunded') NOT NULL DEFAULT 'escrow_funded',
        entitlement_sync_state ENUM('pending_phase6', 'granted', 'revoked') NOT NULL DEFAULT 'pending_phase6',
        active_purchase_key VARCHAR(100) GENERATED ALWAYS AS (
          CASE WHEN funding_state IN ('pending_funding', 'escrow_funded', 'released')
            THEN CONCAT(buyer_id, ':', course_id)
            ELSE NULL
          END
        ) STORED,
        idempotency_key VARCHAR(120) NULL DEFAULT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_aco_escrow_order (escrow_order_id),
        UNIQUE KEY uq_aco_active_purchase (active_purchase_key),
        UNIQUE KEY uq_aco_idempotency (buyer_id, idempotency_key),
        INDEX idx_aco_buyer (buyer_id, created_at),
        INDEX idx_aco_course (course_id),
        INDEX idx_aco_instructor (instructor_id),
        CONSTRAINT fk_aco_escrow_order FOREIGN KEY (escrow_order_id) REFERENCES escrow_orders(id) ON DELETE RESTRICT,
        CONSTRAINT fk_aco_course FOREIGN KEY (course_id) REFERENCES academy_courses(id) ON DELETE RESTRICT,
        CONSTRAINT fk_aco_version FOREIGN KEY (approved_version_id) REFERENCES academy_course_versions(id) ON DELETE RESTRICT,
        CONSTRAINT fk_aco_buyer FOREIGN KEY (buyer_id) REFERENCES users(id) ON DELETE RESTRICT,
        CONSTRAINT fk_aco_instructor FOREIGN KEY (instructor_id) REFERENCES users(id) ON DELETE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 31. Hulu Market Academy: Authoritative Course Entitlements (Phase 6)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS academy_course_entitlements (
        id INT AUTO_INCREMENT PRIMARY KEY,
        buyer_id INT NOT NULL,
        course_id INT NOT NULL,
        academy_course_order_id INT NOT NULL,
        escrow_order_id INT NOT NULL,
        purchased_version_id INT NOT NULL,
        status ENUM('active', 'revoked_refund', 'suspended') NOT NULL DEFAULT 'active',
        active_entitlement_key VARCHAR(100) GENERATED ALWAYS AS (
          CASE WHEN status = 'active' THEN CONCAT(buyer_id, ':', course_id) ELSE NULL END
        ) STORED,
        funding_event_ref VARCHAR(120) NOT NULL,
        revoked_by INT NULL DEFAULT NULL,
        revoked_at TIMESTAMP NULL DEFAULT NULL,
        revocation_reason TEXT NULL DEFAULT NULL,
        suspended_by INT NULL DEFAULT NULL,
        suspended_at TIMESTAMP NULL DEFAULT NULL,
        suspension_reason TEXT NULL DEFAULT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_ace_aco (academy_course_order_id),
        UNIQUE KEY uq_ace_eo (escrow_order_id),
        UNIQUE KEY uq_ace_active_buyer_course (active_entitlement_key),
        INDEX idx_ace_buyer_status (buyer_id, status),
        INDEX idx_ace_course_status (course_id, status),
        CONSTRAINT fk_ace_buyer FOREIGN KEY (buyer_id) REFERENCES users(id) ON DELETE RESTRICT,
        CONSTRAINT fk_ace_course FOREIGN KEY (course_id) REFERENCES academy_courses(id) ON DELETE RESTRICT,
        CONSTRAINT fk_ace_aco FOREIGN KEY (academy_course_order_id) REFERENCES academy_course_orders(id) ON DELETE RESTRICT,
        CONSTRAINT fk_ace_eo FOREIGN KEY (escrow_order_id) REFERENCES escrow_orders(id) ON DELETE RESTRICT,
        CONSTRAINT fk_ace_version FOREIGN KEY (purchased_version_id) REFERENCES academy_course_versions(id) ON DELETE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 32. Hulu Market Academy: Transactional Entitlement Outbox (Phase 6)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS academy_entitlement_outbox (
        id INT AUTO_INCREMENT PRIMARY KEY,
        event_key VARCHAR(120) NOT NULL,
        event_type ENUM('funding_confirmed', 'refund_confirmed') NOT NULL,
        academy_course_order_id INT NOT NULL,
        escrow_order_id INT NOT NULL,
        payload_json TEXT NOT NULL,
        status ENUM('pending', 'processed', 'failed') NOT NULL DEFAULT 'pending',
        attempts INT NOT NULL DEFAULT 0,
        last_error VARCHAR(500) NULL DEFAULT NULL,
        processed_at TIMESTAMP NULL DEFAULT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_aeo_event_key (event_key),
        INDEX idx_aeo_status (status, created_at),
        INDEX idx_aeo_aco (academy_course_order_id),
        CONSTRAINT fk_aeo_aco FOREIGN KEY (academy_course_order_id) REFERENCES academy_course_orders(id) ON DELETE RESTRICT,
        CONSTRAINT fk_aeo_eo FOREIGN KEY (escrow_order_id) REFERENCES escrow_orders(id) ON DELETE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 33. Hulu Market Academy: Persistent Student Video Progress (Phase 8)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS academy_video_progress (
        id INT AUTO_INCREMENT PRIMARY KEY,
        student_id INT NOT NULL,
        course_id INT NOT NULL,
        course_version_id INT NOT NULL,
        video_id INT NOT NULL,
        youtube_video_id VARCHAR(32) NOT NULL,
        duration_seconds DECIMAL(10, 2) NOT NULL DEFAULT 0,
        last_position_seconds DECIMAL(10, 2) NOT NULL DEFAULT 0,
        watched_seconds DECIMAL(10, 2) NOT NULL DEFAULT 0,
        watched_intervals_json LONGTEXT NOT NULL,
        completion_percent DECIMAL(5, 2) NOT NULL DEFAULT 0,
        is_watched BOOLEAN NOT NULL DEFAULT FALSE,
        completed_at TIMESTAMP NULL DEFAULT NULL,
        client_updated_at_ms BIGINT NOT NULL DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_avp_student_course_video (student_id, course_id, video_id),
        INDEX idx_avp_student_course (student_id, course_id),
        INDEX idx_avp_course_watched (course_id, is_watched),
        CONSTRAINT fk_avp_student FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE RESTRICT,
        CONSTRAINT fk_avp_course FOREIGN KEY (course_id) REFERENCES academy_courses(id) ON DELETE RESTRICT,
        CONSTRAINT fk_avp_version FOREIGN KEY (course_version_id) REFERENCES academy_course_versions(id) ON DELETE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // Migrate: add last_seen to users for online/offline indicator
    await safeAddColumn(conn, "users", "last_seen", "TIMESTAMP NULL DEFAULT NULL");

    // Migrate: add profile photo storage metadata columns to users
    await safeAddColumn(conn, "users", "profile_image_key", "VARCHAR(255) NULL DEFAULT NULL");
    await safeAddColumn(conn, "users", "profile_image_mime", "VARCHAR(64) NULL DEFAULT NULL");
    await safeAddColumn(conn, "users", "profile_image_checksum", "VARCHAR(64) NULL DEFAULT NULL");
    await safeAddColumn(conn, "users", "profile_image_updated_at", "TIMESTAMP NULL DEFAULT NULL");

    // Seed default admin account if not already present
    const [existingAdmins]: [any[], any] = await conn.query(
      "SELECT id FROM users WHERE role = 'admin' LIMIT 1"
    );

    if (existingAdmins.length === 0) {
      const initialAdminPassword = process.env.ADMIN_INITIAL_PASSWORD || "Admin@Hulu2026!";
      const adminPass = await bcrypt.hash(initialAdminPassword, 10);
      await conn.query(
        `
        INSERT INTO users (first_name, last_name, email, phone, password_hash, balance, role)
        VALUES ('System', 'Admin', 'admin@hulumarket.com', '+251900000000', ?, 0.00, 'admin')
        ON DUPLICATE KEY UPDATE role = 'admin'
      `,
        [adminPass]
      );
      console.log(`[Database] Initial admin user initialized: admin@hulumarket.com`);
    }

    conn.release();
    console.log(`[Database] MySQL connected & all tables ready on ${dbTargetDescription}`);
    return true;
  } catch (err: unknown) {
    const error = err as Error;
    console.warn(`[Database Warning] Could not connect to MySQL (${error.message}). Target: ${dbTargetDescription}`);
    return false;
  }
}
