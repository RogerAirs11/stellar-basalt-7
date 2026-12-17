#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sqlFile = path.resolve(__dirname, "../migrations/0129_real_iran_equestrian_news_dec2026.sql");
if (!process.env.SUPA_PW) { console.error("Set SUPA_PW to apply 0129 to Supabase PostgreSQL."); process.exit(1); }
const { default: postgres } = await import("postgres");
const sql = postgres(`postgresql://postgres.gqzglbknkodyasqfrqfv:${process.env.SUPA_PW}@aws-1-eu-west-1.pooler.supabase.com:5432/postgres?sslmode=require`, { max: 3, idle_timeout: 5 });
try {
  await sql.unsafe(fs.readFileSync(sqlFile, "utf8"));
  const [{ count: posts }] = await sql`SELECT COUNT(*)::int AS count FROM content_posts WHERE status='published'`;
  const [{ count: comments }] = await sql`SELECT COUNT(*)::int AS count FROM content_comments WHERE status='published'`;
  console.log(`Supabase news parity updated: ${posts} published posts, ${comments} published comments.`);
} finally { await sql.end(); }
