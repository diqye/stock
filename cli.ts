// ── 类型 ──────────────────────────────────────────────

type Market = "a" | "hk" | "us";
type Command = "kline" | "finance";

const DAY_INTERVALS = ["d", "w", "m"] as const;
type DayInterval = typeof DAY_INTERVALS[number];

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

// ── 腾讯财经 API: K 线 (日/周/月) ──────────────────

function toTxCode(code: string, market: Market): string {
  if (market === "hk") return `hk${code.replace(/\.HK$/i, "").padStart(5, "0")}`;
  if (market === "us") return `us${code.toUpperCase()}`;
  const pure = toPureCode(code);
  if (pure.startsWith("6") || pure.startsWith("9")) return `sh${pure}`;
  if (pure.startsWith("8") || pure.startsWith("4")) return `bj${pure}`;
  return `sz${pure}`;
}

function toTxPeriod(interval: DayInterval): string {
  return interval === "d" ? "day" : interval === "w" ? "week" : "month";
}

function toTxApiPath(market: Market): string {
  if (market === "hk") return "hkfqkline";
  if (market === "us") return "usfqkline";
  return "fqkline";
}

interface KlineRow {
  date: string; open: string; close: string; high: string; low: string; volume: string;
}

function parseTxKline(rows: string[][]): KlineRow[] {
  return rows.map((r) => ({
    date: r[0] ?? "", open: r[1] ?? "", close: r[2] ?? "", high: r[3] ?? "", low: r[4] ?? "", volume: r[5] ?? "",
  }));
}

async function fetchKline(code: string, market: Market, interval: DayInterval, options: { limit: number; startDate?: string; endDate?: string }) {
  const txCode = toTxCode(code, market);
  const period = toTxPeriod(interval);
  const apiPath = toTxApiPath(market);

  const start = options.startDate?.replace(/-/g, "") ?? "";
  const end = options.endDate?.replace(/-/g, "") ?? "";
  // param 格式: code,period,start,end,count,qfq  (必须6段)
  const url = `https://web.ifzq.gtimg.cn/appstock/app/${apiPath}/get?param=${txCode},${period},${start},${end},500,qfq`;

  const resp = await fetch(url, { signal: AbortSignal.timeout(10000) });
  const json = await resp.json() as any;

  const stockData = json.data?.[txCode];
  if (!stockData) throw new Error("无数据");

  const rows: string[][] = stockData[`qfq${period}`] ?? stockData[period] ?? [];
  if (!rows.length) throw new Error("无K线数据");

  return parseTxKline(rows).slice(-options.limit);
}

// ── K 线展示 ─────────────────────────────────────────

const PERIOD_LABELS: Record<string, string> = { d: "日线", w: "周线", m: "月线" };
const MARKET_LABELS: Record<Market, string> = { a: "A股", hk: "港股", us: "美股" };

async function showKline(code: string, market: Market, rawInterval: string, options: { limit: number; startDate?: string; endDate?: string }) {
  if (!DAY_INTERVALS.includes(rawInterval as DayInterval)) {
    console.error(`❌ 不支持级别 "${rawInterval}"，可选: ${DAY_INTERVALS.join(", ")} (日/周/月线)`);
    process.exit(1);
  }
  const interval = rawInterval as DayInterval;

  console.log(`\n📊 ${MARKET_LABELS[market]} ${code} · ${PERIOD_LABELS[interval]}K线\n`);

  const rows = await fetchKline(code, market, interval, options);

  printTable(rows.map((r) => ({
    日期: r.date, 开盘: r.open, 收盘: r.close, 最高: r.high, 最低: r.low, 成交量: r.volume,
  })));
}

// ── Python 财务数据 (via finance.py) ─────────────────

async function resolvePython() {
  const localVenv = new URL(".venv/bin/python", import.meta.url).pathname;

  const file = Bun.file(localVenv)
  if(await file.exists()) {
    return localVenv
  }
  return "python3"
}

async function callPythonFinance(market: string, code: string, limit: number) {
  const scriptPath = new URL("finance.py", import.meta.url).pathname;
  const proc = Bun.spawn([await resolvePython(), scriptPath, market, code, String(limit)], {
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

// ── 财务数据展示 ──────────────────────────────────────

async function showFinance(code: string, market: Market, limit: number) {
  const marketLabel = MARKET_LABELS[market];
  const pyCode = market === "hk" ? code.replace(/\.HK$/i, "").padStart(5, "0") : market === "a" ? toPureCode(code) : code;

  const result = await callPythonFinance(market, pyCode, limit);

  if (result.error) throw new Error(result.error);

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

function printTable(rows: Record<string, any>[]) {
  if (rows.length === 0) {
    console.log("  (无数据)");
    return;
  }

  const keys = Object.keys(rows[0]!);
  const widths = keys.map((k) => Math.max(k.length, ...rows.map((r) => String(r[k] ?? "").length)));

  const header = keys.map((k, i) => k.padEnd(widths[i]!)).join("  ");
  const sep = widths.map((w) => "─".repeat(w!)).join("──");
  console.log(`  ${header}`);
  console.log(`  ${sep}`);

  for (const row of rows) {
    const line = keys.map((k, i) => String(row[k] ?? "").padEnd(widths[i]!)).join("  ");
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
  const code = args[0] ?? "";
  let command: Command = "kline";
  let rawInterval = "d";
  let limit = DEFAULT_LIMIT;
  let startDate: string | undefined;
  let endDate: string | undefined;

  for (let i = 1; i < args.length; i++) {
    const arg = args[i];
    if (!arg) continue;
    if (arg === "-n" || arg === "--limit") {
      limit = parseInt(args[++i] ?? "", 10) || DEFAULT_LIMIT;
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
  d(日线) | w(周线) | m(月线)
  默认: d (日线)

选项:
  -n, --limit <数量>    显示最近 N 条数据 (默认 ${DEFAULT_LIMIT})
  -s, --start <日期>    开始日期 (格式: 2024-01-01)
  -e, --end <日期>      结束日期 (格式: 2024-12-31)

示例:
  bun cli.ts 000001                    # 平安银行 日线
  bun cli.ts 000001 w -n 50           # 平安银行 周线 最近50条
  bun cli.ts 0700.HK d -n 15          # 腾讯控股 日线
  bun cli.ts AAPL w -n 10             # 苹果 周线
  bun cli.ts 000001 fin               # 平安银行 财务数据
  bun cli.ts sh600519 fin -n 8        # 贵州茅台 最近8期财务数据
  bun cli.ts 0700.HK fin              # 腾讯控股 财务数据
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
      await showKline(code, market, rawInterval, { limit, startDate, endDate });
    }
  } catch (err: any) {
    console.error(`❌ 获取数据失败: ${err.message ?? err}`);
    process.exit(1);
  }
}

main();
