# Stock CLI

股票数据查询工具，供 AI 调用，支持 A 股、港股、美股的 K 线和财务数据。

## 依赖

- [Bun](https://bun.sh/) 运行时
- Python 3 + [AKShare](https://github.com/akfamily/akshare)（财务数据）

```bash
bun install
pip3 install -r requirements.txt   # 服务器全局安装
# 或本地开发
python3 -m venv .venv && source .venv/bin/activate && pip install -r requirements.txt
```

## 用法

```
bun cli.ts <股票代码> [命令] [级别] [选项]
```

### 命令

| 命令 | 说明 |
|------|------|
| （默认） | K 线数据 |
| `fin` / `-f` | 财务数据 |

### 股票代码格式

| 市场 | 格式 | 示例 |
|------|------|------|
| A 股 | 6 位数字，可带 sh/sz/bj 前缀 | `000001`, `sh600519` |
| 港股 | 4-5 位数字 + .HK | `0700.HK`, `09988.HK` |
| 美股 | 英文大写 | `AAPL`, `TSLA` |

### K 线级别

`1m` `5m` `15m` `30m` `60m` `d`(日线) `w`(周线) `m`(月线)，默认 `d`

### 选项

| 选项 | 说明 | 默认 |
|------|------|------|
| `-n, --limit <N>` | 显示最近 N 条 | 30 |
| `-s, --start <日期>` | 开始日期 | - |
| `-e, --end <日期>` | 结束日期 | - |

### 示例

```bash
bun cli.ts 000001                  # A股 日线
bun cli.ts 000001 w -n 50          # A股 周线 最近50条
bun cli.ts 0700.HK d -n 15         # 港股 日线
bun cli.ts AAPL w                  # 美股 周线
bun cli.ts 000001 fin              # A股 财务数据
bun cli.ts sh600519 fin -n 8       # A股 最近8期财务
bun cli.ts 0700.HK fin             # 港股 财务(概览+利润表)
bun cli.ts AAPL fin                # 美股 财务数据
```

## 数据来源

| 数据 | 市场 | 来源 |
|------|------|------|
| K 线 | A 股 | stock-sdk (腾讯财经) |
| K 线 | 港股/美股 | 东方财富 API |
| 财务 | A 股 | AKShare `stock_financial_analysis_indicator` |
| 财务 | 港股 | AKShare `stock_hk_financial_indicator_em` + `stock_financial_hk_report_em` |
| 财务 | 美股 | AKShare `stock_financial_us_analysis_indicator_em` |

## 财务数据字段说明

### A 股

报告期、EPS、每股净资产、每股现金流、净利率、毛利率、ROE、ROE(加权)、负债率、营收同比、净利同比、营业利润率、流动比率

### 港股

概览：EPS、每股净资产、每股股息TTM、股息率TTM、营收、营收增长、净利润、净利增长、净利率、ROE、ROA、PE、PB、总市值

利润表：日期、营业额、毛利、经营盈利、净利润、EPS

### 美股

日期、类型、营收、营收同比、毛利、毛利同比、净利润、净利同比、EPS、毛利率、净利率、ROE、ROA、负债率、流动比率

## AI Skill

项目内置了 Claude Code Skill，AI 可直接调用 `/stock` 查询股票数据。

### 安装

将项目根目录的 `SKILL.md` 复制到你自己的 Claude Code skills 目录：

```bash
mkdir -p ~/.claude/skills/stock
cp SKILL.md ~/.claude/skills/stock/
```

### 使用

在 Claude Code 中输入 `/stock` 加上查询内容：

```
/stock 茅台走势
/stock 0700.HK fin
/stock AAPL 周线
```

AI 会自动识别市场、选择 K 线或财务命令，执行后用自然语言解读数据。
