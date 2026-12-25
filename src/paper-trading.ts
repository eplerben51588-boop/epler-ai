import type { D1Database } from "@cloudflare/workers-types";
import { fetchPublicMarketCandles } from "./market-data";

const FEE_BPS = 10;
const SLIPPAGE_BPS = 5;
const round = (n: number) => Number(n.toFixed(10));

export async function listPaperPortfolios(db: D1Database, ownerId: string) {
  const rows = await db.prepare("SELECT portfolio_id, label, quote_asset, virtual_cash, initial_cash, version, created_at, updated_at FROM paper_portfolios WHERE owner_id = ? ORDER BY created_at DESC LIMIT 20").bind(ownerId).all();
  return rows.results || [];
}

export async function createPaperPortfolio(db: D1Database, ownerId: string, input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: false as const, error: "Provide a portfolio object." };
  const body = input as Record<string, unknown>;
  const label = typeof body.label === "string" ? body.label.trim() : "Paper portfolio";
  const cash = body.virtualCash ?? 10000;
  if (!label || label.length > 60 || typeof cash !== "number" || !Number.isFinite(cash) || cash < 100 || cash > 1_000_000_000) return { ok: false as const, error: "Portfolio label must be 1–60 characters and virtual cash must be between 100 and 1,000,000,000 USDT." };
  const portfolioId = crypto.randomUUID(), now = new Date().toISOString();
  await db.prepare("INSERT INTO paper_portfolios (portfolio_id, owner_id, label, quote_asset, virtual_cash, initial_cash, version, created_at, updated_at) VALUES (?, ?, ?, 'USDT', ?, ?, 1, ?, ?)").bind(portfolioId, ownerId, label, cash, cash, now, now).run();
  return { ok: true as const, portfolio: { portfolioId, label, quoteAsset: "USDT", virtualCash: cash, initialCash: cash, version: 1, createdAt: now } };
}

export async function getPaperPortfolio(db: D1Database, ownerId: string, portfolioId: string) {
  const portfolio = await db.prepare("SELECT portfolio_id, label, quote_asset, virtual_cash, initial_cash, version, created_at, updated_at FROM paper_portfolios WHERE portfolio_id = ? AND owner_id = ? LIMIT 1").bind(portfolioId, ownerId).first();
  if (!portfolio) return null;
  const [positions, orders] = await Promise.all([
    db.prepare("SELECT symbol, quantity, average_entry_price, updated_at FROM paper_positions WHERE portfolio_id = ? AND quantity > 0 ORDER BY symbol").bind(portfolioId).all(),
    db.prepare("SELECT order_id, symbol, side, quantity, reference_price, fill_price, fee, slippage, status, reason, created_at FROM paper_orders WHERE portfolio_id = ? AND owner_id = ? ORDER BY created_at DESC LIMIT 100").bind(portfolioId, ownerId).all()
  ]);
  return { portfolio, positions: positions.results || [], recentOrders: orders.results || [] };
}

export async function executePaperOrder(db: D1Database, ownerId: string, portfolioId: string, input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: false as const, status: 400, error: "Provide an order object." };
  const body = input as Record<string, unknown>;
  const symbol = typeof body.symbol === "string" ? body.symbol.trim().toUpperCase() : "";
  const side = body.side;
  const quantity = body.quantity;
  if (!/^[A-Z0-9]{5,20}$/.test(symbol) || (side !== "buy" && side !== "sell") ||
      typeof quantity !== "number" || !Number.isFinite(quantity) || quantity <= 0 || quantity > 1_000_000) {
    return { ok: false as const, status: 400, error: "Provide a Binance spot symbol, buy/sell side, and quantity greater than zero." };
  }
  const portfolio = await db.prepare("SELECT portfolio_id, virtual_cash, version FROM paper_portfolios WHERE portfolio_id = ? AND owner_id = ? LIMIT 1").bind(portfolioId, ownerId).first<{ portfolio_id: string; virtual_cash: number; version: number }>();
  if (!portfolio) return { ok: false as const, status: 404, error: "Paper portfolio not found." };
  let referencePrice: number;
  try {
    const feed = await fetchPublicMarketCandles("crypto", symbol, "1m", 20);
    referencePrice = feed.candles[feed.candles.length - 1].close;
    if (Date.now() - feed.candles[feed.candles.length - 1].timestamp > 180_000) return { ok: false as const, status: 503, error: "Latest public candle is stale; no simulated order was placed." };
  } catch (error) {
    return { ok: false as const, status: 422, error: error instanceof Error ? error.message : "Public market price unavailable." };
  }
  const qty = round(quantity), slipRate = SLIPPAGE_BPS / 10000, feeRate = FEE_BPS / 10000;
  const fillPrice = round(referencePrice * (side === "buy" ? 1 + slipRate : 1 - slipRate));
  const gross = qty * fillPrice, fee = round(gross * feeRate);
  const slippage = round(qty * Math.abs(fillPrice - referencePrice));
  const now = new Date().toISOString(), orderId = crypto.randomUUID();
  const position = await db.prepare("SELECT quantity, average_entry_price FROM paper_positions WHERE portfolio_id = ? AND symbol = ?").bind(portfolioId, symbol).first<{ quantity: number; average_entry_price: number }>();
  if (side === "sell" && (!position || position.quantity + 1e-10 < qty)) return { ok: false as const, status: 409, error: "Insufficient paper position quantity. No simulated order was placed." };
  if (side === "buy") {
    const total = round(gross + fee);
    const results = await db.batch([
      db.prepare("INSERT INTO paper_orders (order_id, portfolio_id, owner_id, symbol, side, quantity, reference_price, fill_price, fee, slippage, status, reason, created_at) SELECT ?, ?, ?, ?, 'buy', ?, ?, ?, ?, ?, 'filled', NULL, ? WHERE EXISTS (SELECT 1 FROM paper_portfolios WHERE portfolio_id = ? AND owner_id = ? AND version = ? AND virtual_cash >= ?)").bind(orderId, portfolioId, ownerId, symbol, qty, referencePrice, fillPrice, fee, slippage, now, portfolioId, ownerId, portfolio.version, total),
      db.prepare("UPDATE paper_portfolios SET virtual_cash = virtual_cash - ?, version = version + 1, updated_at = ? WHERE portfolio_id = ? AND owner_id = ? AND version = ? AND EXISTS (SELECT 1 FROM paper_orders WHERE order_id = ? AND status = 'filled')").bind(total, now, portfolioId, ownerId, portfolio.version, orderId),
      db.prepare("INSERT INTO paper_positions (portfolio_id, symbol, quantity, average_entry_price, updated_at) SELECT ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM paper_orders WHERE order_id = ? AND status = 'filled') ON CONFLICT(portfolio_id, symbol) DO UPDATE SET average_entry_price = ((paper_positions.quantity * paper_positions.average_entry_price) + (excluded.quantity * excluded.average_entry_price)) / (paper_positions.quantity + excluded.quantity), quantity = paper_positions.quantity + excluded.quantity, updated_at = excluded.updated_at").bind(portfolioId, symbol, qty, fillPrice, now, orderId)
    ]);
    if (!results[0]?.meta.changes) return { ok: false as const, status: 409, error: "Insufficient virtual cash or portfolio changed concurrently. Refresh and try again." };
  } else {
    const proceeds = round(gross - fee);
    const results = await db.batch([
      db.prepare("INSERT INTO paper_orders (order_id, portfolio_id, owner_id, symbol, side, quantity, reference_price, fill_price, fee, slippage, status, reason, created_at) SELECT ?, ?, ?, ?, 'sell', ?, ?, ?, ?, ?, 'filled', NULL, ? WHERE EXISTS (SELECT 1 FROM paper_portfolios WHERE portfolio_id = ? AND owner_id = ? AND version = ?) AND EXISTS (SELECT 1 FROM paper_positions WHERE portfolio_id = ? AND symbol = ? AND quantity >= ?)").bind(orderId, portfolioId, ownerId, symbol, qty, referencePrice, fillPrice, fee, slippage, now, portfolioId, ownerId, portfolio.version, portfolioId, symbol, qty),
      db.prepare("UPDATE paper_portfolios SET virtual_cash = virtual_cash + ?, version = version + 1, updated_at = ? WHERE portfolio_id = ? AND owner_id = ? AND version = ? AND EXISTS (SELECT 1 FROM paper_orders WHERE order_id = ? AND status = 'filled')").bind(proceeds, now, portfolioId, ownerId, portfolio.version, orderId),
      db.prepare("UPDATE paper_positions SET quantity = quantity - ?, updated_at = ? WHERE portfolio_id = ? AND symbol = ? AND EXISTS (SELECT 1 FROM paper_orders WHERE order_id = ? AND status = 'filled')").bind(qty, now, portfolioId, symbol, orderId),
      db.prepare("DELETE FROM paper_positions WHERE portfolio_id = ? AND symbol = ? AND quantity <= 0.0000000001").bind(portfolioId, symbol)
    ]);
    if (!results[0]?.meta.changes) return { ok: false as const, status: 409, error: "Insufficient paper position or portfolio changed concurrently. Refresh and try again." };
  }
  return { ok: true as const, order: { orderId, portfolioId, symbol, side, quantity: qty, referencePrice, fillPrice, fee, slippage, status: "filled", createdAt: now }, note: "Virtual-only simulation. No exchange account, real balance, or real order was accessed." };
}
