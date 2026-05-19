"""股票财务数据查询 - 供 CLI 调用"""

import sys
import json
import akshare as ak


def fmt_yi(val) -> str:
    """格式化亿元"""
    if val is None or (isinstance(val, float) and val != val):
        return "-"
    try:
        n = float(val)
        if abs(n) >= 1e12:
            return f"{n/1e12:.1f}万亿"
        if abs(n) >= 1e8:
            return f"{n/1e8:.1f}亿"
        if abs(n) >= 1e4:
            return f"{n/1e4:.1f}万"
        return f"{n:.2f}"
    except (ValueError, TypeError):
        return "-"


def fmt_pct(val) -> str:
    """格式化百分比"""
    if val is None or (isinstance(val, float) and val != val):
        return "-"
    try:
        return f"{float(val):.1f}%"
    except (ValueError, TypeError):
        return "-"


def fmt_num(val) -> str:
    """格式化数字"""
    if val is None or (isinstance(val, float) and val != val):
        return "-"
    try:
        n = float(val)
        if abs(n) >= 100:
            return f"{n:.0f}"
        return f"{n:.2f}"
    except (ValueError, TypeError):
        return "-"


# ── A 股财务指标 ────────────────────────────────────

def a_share_finance(code: str, limit: int):
    pure = code.lstrip("shszbj").zfill(6)
    df = ak.stock_financial_analysis_indicator(symbol=pure, start_year="2018")

    cols_map = {
        "日期": "报告期",
        "加权每股收益(元)": "EPS",
        "每股净资产_调整前(元)": "每股净资产",
        "每股经营性现金流(元)": "每股现金流",
        "销售净利率(%)": "净利率",
        "销售毛利率(%)": "毛利率",
        "净资产收益率(%)": "ROE",
        "加权净资产收益率(%)": "ROE(加权)",
        "资产负债率(%)": "负债率",
        "主营业务收入增长率(%)": "营收同比",
        "净利润增长率(%)": "净利同比",
        "营业利润率(%)": "营业利润率",
        "流动比率": "流动比率",
    }

    available = {k: v for k, v in cols_map.items() if k in df.columns}
    result = []
    for _, row in df.tail(limit).iterrows():
        item = {}
        for ak_col, label in available.items():
            val = row.get(ak_col)
            if label in ("EPS", "每股净资产", "每股现金流", "流动比率"):
                item[label] = fmt_num(val)
            elif label in ("净利率", "毛利率", "ROE", "ROE(加权)", "负债率", "营业利润率", "营收同比", "净利同比"):
                item[label] = fmt_pct(val)
            else:
                item[label] = str(val) if val is not None else "-"
        result.append(item)

    return {"market": "a", "data": result}


# ── 港股财务数据 ────────────────────────────────────

def hk_finance(code: str, limit: int):
    num = code.replace(".HK", "").replace(".hk", "").zfill(5)

    # 1) 概览指标
    indicator = ak.stock_hk_financial_indicator_em(symbol=num)
    row = indicator.iloc[0] if len(indicator) > 0 else {}

    overview = {
        "EPS": fmt_num(row.get("基本每股收益(元)")),
        "每股净资产": fmt_num(row.get("每股净资产(元)")),
        "每股股息TTM": fmt_num(row.get("每股股息TTM(港元)")),
        "股息率TTM": fmt_pct(row.get("股息率TTM(%)")),
        "营收": fmt_yi(row.get("营业总收入")),
        "营收增长": fmt_pct(row.get("营业总收入滚动环比增长(%)")),
        "净利润": fmt_yi(row.get("净利润")),
        "净利增长": fmt_pct(row.get("净利润滚动环比增长(%)")),
        "净利率": fmt_pct(row.get("销售净利率(%)")),
        "ROE": fmt_pct(row.get("股东权益回报率(%)")),
        "ROA": fmt_pct(row.get("总资产回报率(%)")),
        "PE": fmt_num(row.get("市盈率")),
        "PB": fmt_num(row.get("市净率")),
        "总市值": fmt_yi(row.get("总市值(港元)")),
    }

    # 2) 多期利润表
    report_rows = []
    try:
        df = ak.stock_financial_hk_report_em(stock=num, symbol="利润表")
        # 按报告期透视
        dates = df["REPORT_DATE"].unique()[:limit]
        for d in dates:
            sub = df[df["REPORT_DATE"] == d]
            vals = dict(zip(sub["STD_ITEM_NAME"], sub["AMOUNT"]))
            report_rows.append({
                "日期": str(d)[:10],
                "营业额": fmt_yi(vals.get("营业额")),
                "毛利": fmt_yi(vals.get("毛利")),
                "经营盈利": fmt_yi(vals.get("经营溢利") or vals.get("经营盈利")),
                "净利润": fmt_yi(vals.get("股东应占溢利") or vals.get("年度盈利")),
                "EPS": fmt_num(vals.get("每股基本盈利") or vals.get("每股盈利")),
            })
    except Exception:
        pass

    return {"market": "hk", "overview": overview, "income": report_rows}


# ── 美股财务数据 ────────────────────────────────────

def us_finance(code: str, limit: int):
    df = ak.stock_financial_us_analysis_indicator_em(symbol=code)
    df = df.head(limit)

    rows = []
    for _, row in df.iterrows():
        date_type = row.get("DATE_TYPE", "")
        report_date = str(row.get("REPORT_DATE", ""))[:10]
        rows.append({
            "日期": report_date,
            "类型": str(date_type),
            "营收": fmt_yi(row.get("OPERATE_INCOME")),
            "营收同比": fmt_pct(row.get("OPERATE_INCOME_YOY")),
            "毛利": fmt_yi(row.get("GROSS_PROFIT")),
            "毛利同比": fmt_pct(row.get("GROSS_PROFIT_YOY")),
            "净利润": fmt_yi(row.get("PARENT_HOLDER_NETPROFIT")),
            "净利同比": fmt_pct(row.get("PARENT_HOLDER_NETPROFIT_YOY")),
            "EPS": fmt_num(row.get("BASIC_EPS")),
            "毛利率": fmt_pct(row.get("GROSS_PROFIT_RATIO")),
            "净利率": fmt_pct(row.get("NET_PROFIT_RATIO")),
            "ROE": fmt_pct(row.get("ROE_AVG")),
            "ROA": fmt_pct(row.get("ROA")),
            "负债率": fmt_pct(row.get("DEBT_ASSET_RATIO")),
            "流动比率": fmt_num(row.get("CURRENT_RATIO")),
        })

    return {"market": "us", "data": rows}


# ── 入口 ────────────────────────────────────────────

def main():
    if len(sys.argv) < 3:
        print("用法: python finance.py <market: a|hk|us> <code> [limit]", file=sys.stderr)
        sys.exit(1)

    market = sys.argv[1]
    code = sys.argv[2]
    limit = int(sys.argv[3]) if len(sys.argv) > 3 else 8

    try:
        if market == "a":
            result = a_share_finance(code, limit)
        elif market == "hk":
            result = hk_finance(code, limit)
        elif market == "us":
            result = us_finance(code, limit)
        else:
            print(f"不支持的市场: {market}", file=sys.stderr)
            sys.exit(1)

        print(json.dumps(result, ensure_ascii=False))
    except Exception as e:
        print(json.dumps({"error": str(e)}, ensure_ascii=False))
        sys.exit(1)


if __name__ == "__main__":
    main()
