import { StockSDK } from "stock-sdk";

const sdk = new StockSDK();

// ── 类型 ──────────────────────────────────────────────

type Market = "a" | "hk" | "us";
type AInterval = "daily" | "weekly" | "monthly" | "1m" | "5m" | "15m" | "30m" | "60m";
type Command = "kline" | "finance";

const A_INTERVALS: Record<string, AInterval> = {
  "1m": "1m", "5m": "5m", "15m": "15m", "30m": "30m", "60m": "60m",
  d: "daily", w: "weekly", m: "monthly",
};

const EM_KLT: Record<string, string> = {
  "1m": "1", "5m": "5", "15m": "15", "30m": "30", "60m": "60",
  d: "101", w: "102", m: "103",
};

const DEFAULT_LIMIT = 30;

// ── 市场识别 ──────────────────────────────────────────

function detectMarket(code: string): Market {
  if (/^\d{4,5}\.HK$/i.test(code)) return "hk";
  if (/^[A-Z]+$/.test(code)) return "us";
  return "a";
}

function toPureCode(code: string): string {
  return code.replace(/^(sh|sz|bj)/i, "").padStart(6, "0");
}

// ── 东方财富 API: K 线 ───────────────────────────────

interface EmKlineRow {
  date: string; open: string; close: string; high: string; low: string;
  volume: string; amount: string; amplitude: string;
  changePercent: string; change: string; turnoverRate: string;
}

function parseEmKline(raw: string): EmKlineRow {
  const [date, open, close, high, low, volume, amount, amplitude, changePercent, change, turnoverRate] = raw.split(",");
  return { date, open, close, high, low, volume, amount, amplitude, changePercent, change, turnoverRate };
}

async function fetchEmKline(secid: string, klt: string, options: { limit: number; startDate?: string; endDate?: string }) {
  const url = new URL("https://push2his.eastmoney.com/api/qt/stock/kline/get");
  url.searchParams.set("secid", secid);
  url.searchParams.set("fields1", "f1,f2,f3,f4,f5,f6");
  url.searchParams.set("fields2", "f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61");
  url.searchParams.set("klt", klt);
  url.searchParams.set("fqt", "0");
  url.searchParams.set("beg", options.startDate?.replace(/-/g, "") ?? "0");
  url.searchParams.set("end", options.endDate?.replace(/-/g, "") ?? "20500101");
  url.searchParams.set("lmt", "0");

  const resp = await fetch(url.toString());
  const json = await resp.json() as any;

  if (json.rc !== 0 || !json.data?.klines) {
    throw new Error(`无数据 (rc=${json.rc})`);
  }

  return {
    name: json.data.name as string,
    code: json.data.code as string,
    klines: (json.data.klines as string[]).map(parseEmKline),
  };
}

function toEmSecid(code: string, market: Market): string {
  if (market === "hk") return `116.${code.replace(/\.HK$/i, "").padStart(5, "0")}`;
  return `105.${code}`;
}

// ── Python 财务数据 (via finance.py) ─────────────────

function resolvePython(): string {
  const localVenv = new URL(".venv/bin/python", import.meta.url).pathname;
  try { Bun.file(localVenv).size; return localVenv; } catch {}
  return "python3";
}

async function callPythonFinance(market: string, code: string, limit: number) {
  const scriptPath = new URL("finance.py", import.meta.url).pathname;
  const proc = Bun.spawn([resolvePython(), scriptPath, market, code, String(limit)], {
    stdout: "pipe",
    stderr: "pipe",
  });
  const exitCode = await proc.exited;
  const stdout = await new Response(proc.stdout).text();
  const stderr = await new Response(proc.stderr).text();

  if (exitCode !== 0) {
    const errMsg = stderr.trim() || stdout.trim() || `进程退出码 ${exitCode}`;
    throw new Error(errMsg);
  }

  return JSON.parse(stdout);
}

// ── A 股 K 线 ─────────────────────────────────────────

async function fetchAShare(code: string, interval: AInterval, options: { limit: number; startDate?: string; endDate?: string }) {
  const isMinute = ["1m", "5m", "15m", "30m", "60m"].includes(interval);
  const periodLabel = isMinute
    ? `${interval}分钟`
    : interval === "daily" ? "日线" : interval === "weekly" ? "周线" : "月线";

  console.log(`\n📊 A股 ${code} · ${periodLabel}K线\n`);

  if (isMinute) {
    const rows = await sdk.getMinuteKline(code, {
      period: interval as "1m" | "5m" | "15m" | "30m" | "60m",
      startDate: options.startDate ? `${options.startDate} 09:30:00` : undefined,
      endDate: options.endDate ? `${options.endDate} 15:00:00` : undefined,
    });
    const list = (Array.isArray(rows) ? rows : []) as any[];
    const sliced = list.slice(-options.limit);
    printTable(
      sliced.map((r: any) => ({
        时间: r.time ?? r.date ?? "",
        开盘: fmt(r.open),
        收盘: fmt(r.close),
        最高: fmt(r.high),
        最低: fmt(r.low),
        成交量: r.volume,
        涨跌幅: r.changePercent != null ? `${r.changePercent}%` : "",
      })),
    );
  } else {
    const rows = await sdk.getHistoryKline(code, {
      period: interval as "daily" | "weekly" | "monthly",
      adjust: "qfq",
      startDate: options.startDate?.replace(/-/g, ""),
      endDate: options.endDate?.replace(/-/g, ""),
    });
    const sliced = rows.slice(-options.limit);
    printTable(
      sliced.map((r) => ({
        日期: r.date,
        开盘: fmt(r.open),
        收盘: fmt(r.close),
        最高: fmt(r.high),
        最低: fmt(r.low),
        成交量: r.volume,
        涨跌幅: r.changePercent != null ? `${r.changePercent}%` : "",
      })),
    );
  }
}

// ── 港股 / 美股 K 线 ────────────────────────────────

async function fetchEm(code: string, market: Market, rawInterval: string, options: { limit: number; startDate?: string; endDate?: string }) {
  const klt = EM_KLT[rawInterval];
  if (!klt) {
    console.error(`❌ 港股/美股不支持级别 "${rawInterval}"，可选: ${Object.keys(EM_KLT).join(", ")}`);
    process.exit(1);
  }

  const isMinute = ["1m", "5m", "15m", "30m", "60m"].includes(rawInterval);
  const periodLabel = isMinute
    ? `${rawInterval}分钟`
    : rawInterval === "d" ? "日线" : rawInterval === "w" ? "周线" : "月线";

  const marketLabel = market === "hk" ? "港股" : "美股";
  const secid = toEmSecid(code, market);

  console.log(`\n📊 ${marketLabel} ${code} · ${periodLabel}K线\n`);

  const { name, klines } = await fetchEmKline(secid, klt, options);
  const sliced = klines.slice(-options.limit);
  console.log(`  ${name}\n`);

  printTable(
    sliced.map((k) => ({
      日期: k.date,
      开盘: k.open,
      收盘: k.close,
      最高: k.high,
      最低: k.low,
      成交量: k.volume,
      涨跌幅: `${k.changePercent}%`,
    })),
  );
}

// ── 财务数据展示 (统一调用 Python) ──────────────────

async function showFinance(code: string, market: Market, limit: number) {
  const marketLabel = market === "a" ? "A股" : market === "hk" ? "港股" : "美股";
  const pyCode = market === "hk" ? code.replace(/\.HK$/i, "").padStart(5, "0") : market === "a" ? toPureCode(code) : code;

  const result = await callPythonFinance(market, pyCode, limit);

  if (result.error) {
    throw new Error(result.error);
  }

  console.log(`\n💰 ${marketLabel} ${code} · 财务数据\n`);

  if (result.market === "a") {
    printTable(result.data);
  } else if (result.market === "hk") {
    console.log("  ── 概览 ──\n");
    printTable([result.overview]);
    if (result.income?.length) {
      console.log("  ── 多期利润表 ──\n");
      printTable(result.income);
    }
  } else if (result.market === "us") {
    printTable(result.data);
  }
}

// ── 工具函数 ──────────────────────────────────────────

function fmt(n: number | null | undefined): string {
  if (n == null) return "-";
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

function printTable(rows: Record<string, any>[]) {
  if (rows.length === 0) {
    console.log("  (无数据)");
    return;
  }

  const keys = Object.keys(rows[0]);
  const widths = keys.map((k) => Math.max(k.length, ...rows.map((r) => String(r[k] ?? "").length)));

  const header = keys.map((k, i) => k.padEnd(widths[i])).join("  ");
  const sep = widths.map((w) => "─".repeat(w)).join("──");
  console.log(`  ${header}`);
  console.log(`  ${sep}`);

  for (const row of rows) {
    const line = keys.map((k, i) => String(row[k] ?? "").padEnd(widths[i])).join("  ");
    console.log(`  ${line}`);
  }
  console.log(`\n  共 ${rows.length} 条数据\n`);
}

// ── CLI 解析 ──────────────────────────────────────────

interface CliOptions {
  code: string;
  command: Command;
  rawInterval: string;
  limit: number;
  startDate?: string;
  endDate?: string;
}

function parseArgs(args: string[]): CliOptions {
  const code = args[0];
  let command: Command = "kline";
  let rawInterval = "d";
  let limit = DEFAULT_LIMIT;
  let startDate: string | undefined;
  let endDate: string | undefined;

  for (let i = 1; i < args.length; i++) {
    const arg = args[i];
    if (arg === "-n" || arg === "--limit") {
      limit = parseInt(args[++i], 10) || DEFAULT_LIMIT;
    } else if (arg === "-s" || arg === "--start") {
      startDate = args[++i];
    } else if (arg === "-e" || arg === "--end") {
      endDate = args[++i];
    } else if (arg === "fin" || arg === "finance" || arg === "-f" || arg === "--finance") {
      command = "finance";
    } else if (!arg.startsWith("-")) {
      rawInterval = arg;
    }
  }

  return { code, command, rawInterval, limit, startDate, endDate };
}

function printHelp() {
  console.log(`
用法: bun cli.ts <股票代码> [命令] [级别] [选项]

命令:
  (默认)        K线数据
  fin / -f      财务数据

股票代码:
  A股:  000001, sh600519, sz000858
  港股: 0700.HK, 9988.HK
  美股: AAPL, TSLA

级别 (仅K线):
  A股:  1m | 5m | 15m | 30m | 60m | d(日线) | w(周线) | m(月线)
  港股/美股: 1m | 5m | 15m | 30m | 60m | d(日线) | w(周线) | m(月线)
  默认: d (日线)

选项:
  -n, --limit <数量>    显示最近 N 条数据 (默认 ${DEFAULT_LIMIT})
  -s, --start <日期>    开始日期 (格式: 2024-01-01)
  -e, --end <日期>      结束日期 (格式: 2024-12-31)

示例:
  bun cli.ts 000001                    # 平安银行 日线 最近30条
  bun cli.ts 000001 w -n 50           # 平安银行 周线 最近50条
  bun cli.ts 0700.HK d -n 15          # 腾讯控股 日线
  bun cli.ts AAPL w -n 10             # 苹果 周线
  bun cli.ts 000001 fin               # 平安银行 财务数据
  bun cli.ts sh600519 fin -n 8        # 贵州茅台 最近8期财务数据
  bun cli.ts 0700.HK fin              # 腾讯控股 财务数据(概览+利润表)
  bun cli.ts AAPL fin                 # 苹果 财务数据
`);
}

// ── 主入口 ────────────────────────────────────────────

async function main() {
  const args = process.argv.slice(2);

  if (args.length === 0 || args[0] === "-h" || args[0] === "--help") {
    printHelp();
    return;
  }

  const { code, command, rawInterval, limit, startDate, endDate } = parseArgs(args);
  const market = detectMarket(code);

  try {
    if (command === "finance") {
      await showFinance(code, market, limit);
    } else {
      if (market === "a") {
        const interval = A_INTERVALS[rawInterval];
        if (!interval) {
          console.error(`❌ A股不支持级别 "${rawInterval}"，可选: ${Object.keys(A_INTERVALS).join(", ")}`);
          process.exit(1);
        }
        await fetchAShare(code, interval, { limit, startDate, endDate });
      } else {
        await fetchEm(code, market, rawInterval, { limit, startDate, endDate });
      }
    }
  } catch (err: any) {
    console.error(`❌ 获取数据失败: ${err.message ?? err}`);
    process.exit(1);
  }
}

main();
