---
name: stock
description: "Stock data query: A-share, HK, US market K-line and financial data via bun cli.ts"
---

# Stock Data Query

## Overview

This Skill provides stock market data query capabilities for A-share (China), Hong Kong, and US markets. It supports K-line (candlestick) data and financial statements, powered by East Money APIs and AKShare.

**Version:** 1.0.0
**Requirements:** Bun runtime, Python 3 + akshare

Claude should use this Skill whenever users ask about stock prices, trends, financial statements, or company fundamentals.

## When to Apply

Use this Skill when the user requests:
- Stock price or trend data
- K-line / candlestick charts data
- Financial statements or indicators
- Company fundamentals (EPS, ROE, margins, etc.)
- Revenue, profit, or growth metrics
- Valuation metrics (PE, PB, market cap)
- Cross-market stock comparison (A-share, HK, US)

## Prerequisites

```bash
# Bun runtime
curl -fsSL https://bun.sh/install | bash

# Python dependencies
pip3 install -r requirements.txt
# Or for macOS local development:
python3 -m venv .venv && source .venv/bin/activate && pip install -r requirements.txt
```

## Command Format

```bash
bun cli.ts <股票代码> [命令] [级别] [选项]
```

### Stock Code Format

| Market | Format | Examples |
|--------|--------|----------|
| A-share | 6-digit number, optional sh/sz/bj prefix | `000001`, `sh600519` |
| HK | 4-5 digit number + .HK | `0700.HK`, `09988.HK` |
| US | Uppercase letters | `AAPL`, `TSLA` |

### Commands

| Command | Description |
|---------|-------------|
| (default) | K-line data |
| `fin` / `-f` | Financial data |

### K-line Intervals

`1m` `5m` `15m` `30m` `60m` `d`(daily) `w`(weekly) `m`(monthly), default: `d`

### Options

| Option | Description | Default |
|--------|-------------|---------|
| `-n, --limit <N>` | Show latest N rows | 30 |
| `-s, --start <date>` | Start date (2024-01-01) | - |
| `-e, --end <date>` | End date (2024-12-31) | - |

## Supported Operations

### 1. K-line Data

Get price and volume data for technical analysis.

**A-share daily:**
```bash
bun cli.ts 000001
```

**A-share weekly, 50 rows:**
```bash
bun cli.ts 000001 w -n 50
```

**A-share minute-level:**
```bash
bun cli.ts 000001 5m -n 60
```

**HK stock daily:**
```bash
bun cli.ts 0700.HK d -n 15
```

**US stock weekly:**
```bash
bun cli.ts AAPL w
```

**With date range:**
```bash
bun cli.ts 000001 d -s 2024-01-01 -e 2024-12-31
```

### 2. Financial Data

Get company financial statements and key indicators.

**A-share financial data:**
```bash
bun cli.ts 000001 fin
```

**A-share, last 8 periods:**
```bash
bun cli.ts 000001 fin -n 8
```

**HK stock financial data (overview + income statement):**
```bash
bun cli.ts 0700.HK fin
```

**US stock financial data:**
```bash
bun cli.ts AAPL fin
```

## Financial Data Fields

### A-share

| Field | Description |
|-------|-------------|
| 报告期 | Reporting period |
| EPS | Earnings per share |
| 每股净资产 | Book value per share |
| 每股现金流 | Operating cash flow per share |
| 净利率 | Net profit margin |
| 毛利率 | Gross profit margin |
| ROE | Return on equity |
| ROE(加权) | Weighted ROE |
| 负债率 | Debt-to-asset ratio |
| 营收同比 | Revenue YoY growth |
| 净利同比 | Net profit YoY growth |
| 营业利润率 | Operating profit margin |
| 流动比率 | Current ratio |

### HK Stock

**Overview section:**

| Field | Description |
|-------|-------------|
| EPS | Earnings per share |
| 每股净资产 | Book value per share |
| 每股股息TTM | Dividend per share (TTM) |
| 股息率TTM | Dividend yield (TTM) |
| 营收 | Revenue |
| 营收增长 | Revenue growth |
| 净利润 | Net profit |
| 净利增长 | Net profit growth |
| 净利率 | Net profit margin |
| ROE | Return on equity |
| ROA | Return on assets |
| PE | Price-to-earnings |
| PB | Price-to-book |
| 总市值 | Total market cap |

**Income statement section:** 日期, 营业额, 毛利, 经营盈利, 净利润, EPS

### US Stock

| Field | Description |
|-------|-------------|
| 日期 | Report date |
| 类型 | Report type (年报) |
| 营收 | Revenue |
| 营收同比 | Revenue YoY |
| 毛利 | Gross profit |
| 毛利同比 | Gross profit YoY |
| 净利润 | Net profit |
| 净利同比 | Net profit YoY |
| EPS | Earnings per share |
| 毛利率 | Gross margin |
| 净利率 | Net margin |
| ROE | Return on equity |
| ROA | Return on assets |
| 负债率 | Debt-to-asset ratio |
| 流动比率 | Current ratio |

## Guidelines for Claude

When a user asks about stocks:

1. **Identify the market** from the stock code format
2. **Determine query type:**
   - Price, trend, chart → K-line (default daily)
   - Financials, fundamentals, valuation → `fin` command
   - Growth, profitability analysis → `fin` with `-n` for multiple periods
3. **Execute the command** via Bash tool
4. **Interpret the data** in natural language, don't just paste raw output
5. **Highlight key insights:** growth trends, margin changes, valuation levels
6. **For HK stocks:** show both overview and income statement sections
7. **For comparison queries:** run multiple commands and compare side by side

## Decision Guide

| User says | Command |
|-----------|---------|
| "看看茅台走势" / "茅台行情" | `bun cli.ts 600519` |
| "腾讯最近周线" | `bun cli.ts 0700.HK w` |
| "苹果5分钟线" | `bun cli.ts AAPL 5m` |
| "平安银行财务" / "平安银行财报" | `bun cli.ts 000001 fin` |
| "茅台最近4期财务" | `bun cli.ts 600519 fin -n 4` |
| "腾讯赚钱吗" / "腾讯估值" | `bun cli.ts 0700.HK fin` |
| "小米利润增长" | `bun cli.ts 01810.HK fin` |

## Data Sources

| Data | Market | Source |
|------|--------|--------|
| K-line | A-share | stock-sdk (Tencent Finance) |
| K-line | HK/US | East Money API |
| Financial | A-share | AKShare `stock_financial_analysis_indicator` |
| Financial | HK | AKShare `stock_hk_financial_indicator_em` + `stock_financial_hk_report_em` |
| Financial | US | AKShare `stock_financial_us_analysis_indicator_em` |

## Error Handling

1. If command fails with network error, retry once
2. If stock code not found, suggest correct format
3. If data returns `-` for a field, explain the data is unavailable from the source
4. A-share minute-level data only available for recent trading days
