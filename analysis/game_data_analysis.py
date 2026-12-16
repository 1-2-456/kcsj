# -*- coding: utf-8 -*-
"""
实验5：数据清洗与统计分析
——《偏爱心动轨迹》游戏导出数据分析脚本

功能：
    1. 读取游戏「设置 → 导出游戏数据」生成的 CSV 文件（UTF-8 带 BOM）
    2. 完成数据清洗：去除 BOM/空行/重复记录、类型转换、缺失值与异常值处理
    3. 统计分析：玩家基本信息汇总、各角色好感度对比、结局达成率、选择分支分布
    4. 输出文本报告（分析报告.txt）与 3 张 PNG 图表

用法：
    python game_data_analysis.py                        # 自动查找最新的导出 CSV
    python game_data_analysis.py 偏爱心动轨迹_xxx.csv    # 指定数据文件
    python game_data_analysis.py xxx.csv -o 输出目录     # 指定输出目录

依赖：
    pip install pandas matplotlib
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import re
import unicodedata
from dataclasses import dataclass, field
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import matplotlib

matplotlib.use("Agg")  # 无界面环境下也能生成图片
import matplotlib.pyplot as plt
from matplotlib import font_manager
from matplotlib.ticker import MaxNLocator
import pandas as pd

# ============================================================================
# 一、全局配置
# ============================================================================

# 游戏内结局总数：8 位角色 ×（HE、BE、PERFECT）= 24
TOTAL_ENDINGS = 24
ENDING_TYPES = ("HE", "BE", "PERFECT")

# CSV 中的小节标题（与 js/data-export.js 的输出保持一致）
SECTION_BASIC = "玩家基本信息"
SECTION_FAVOR = "角色好感度记录"
SECTION_ENDINGS = "已解锁结局"
SECTION_CHOICES = "剧情选择历史"
SECTION_STATS = "游戏统计"

# 导出文件名前缀，用于自动查找数据文件
CSV_PREFIX = "偏爱心动轨迹_"

# 图表配色（与游戏界面保持一致的粉调）
COLORS = {
    "primary": "#c44b71",
    "secondary": "#8e7080",
    "positive": "#e58aa4",
    "negative": "#9aa0a6",
    "light": "#f3dde5",
    "grid": "#eadfe4",
    "text": "#5a3a46",
}


@dataclass
class GameExportData:
    """保存清洗后的全部数据，供统计与绘图复用。"""

    source: Path
    meta: Dict[str, str]                    # 导出时间等文件级信息
    basic: Dict[str, str]                   # 玩家基本信息
    stats: Dict[str, str]                   # 游戏统计（时长、通关次数）
    play_seconds: int                       # 解析后的游戏时长（秒）
    favor: pd.DataFrame                     # 角色好感度
    endings: pd.DataFrame                   # 已解锁结局
    choices: pd.DataFrame                   # 剧情选择历史
    cleaning_notes: List[str] = field(default_factory=list)


# ============================================================================
# 二、数据读取与清洗
# ============================================================================

def split_sections(raw_text: str) -> Dict[str, List[List[str]]]:
    """
    按【小节标题】把导出的 CSV 拆成 5 个逻辑区块。

    导出的 CSV 不是标准二维表，而是“标题 + 分段表格”的结构，
    因此先用 csv.reader 解析（正确处理带逗号、引号的字段），再按小节归类。
    """
    sections: Dict[str, List[List[str]]] = {"__meta__": []}
    current = "__meta__"

    reader = csv.reader(io.StringIO(raw_text))
    for row in reader:
        # 跳过空行
        if not row or all(not str(cell).strip() for cell in row):
            continue

        cells = [str(cell).strip() for cell in row]
        first = cells[0]

        # 【小节标题】独占一行
        if len(cells) == 1 and first.startswith("【") and first.endswith("】"):
            current = first[1:-1]
            sections.setdefault(current, [])
            continue

        sections.setdefault(current, []).append(cells)

    return sections


def rows_to_dict(rows: List[List[str]]) -> Dict[str, str]:
    """把“名称,值”形式的行转换为字典（用于基本信息与游戏统计）。"""
    result: Dict[str, str] = {}
    for row in rows:
        if row and row[0]:
            result[row[0]] = row[1] if len(row) > 1 else ""
    return result


def display_width(text: str) -> int:
    """计算显示宽度：中文等全角字符按 2 列宽计算，用于文本报告对齐。"""
    return sum(2 if unicodedata.east_asian_width(char) in ("F", "W") else 1 for char in str(text))


def pad_display(text: str, width: int) -> str:
    """按显示宽度右侧补空格，使中英文混排的表格保持对齐。"""
    return str(text) + " " * max(0, width - display_width(text))


def section_to_frame(
    rows: List[List[str]],
    columns: List[str],
    section_name: str,
    empty_marker: str,
    notes: List[str],
) -> pd.DataFrame:
    """
    将某一小节的二维行转换为 DataFrame：
      - 小节缺失或只有“暂无数据”标记时，返回空表
      - 表头缺失/错位时按固定列顺序兜底，保证脚本不中断
    """
    if not rows:
        notes.append(f"{section_name}：小节缺失，按空数据处理")
        return pd.DataFrame(columns=columns)

    if len(rows) == 1 and rows[0][0] == empty_marker:
        notes.append(f"{section_name}：数据为空（{empty_marker}）")
        return pd.DataFrame(columns=columns)

    header = rows[0][: len(columns)]
    data_rows = rows[1:]
    if header != columns:
        notes.append(f"{section_name}：表头与预期不一致，已按固定列顺序解析")
        data_rows = rows

    normalized = [(row + [""] * len(columns))[: len(columns)] for row in data_rows]
    return pd.DataFrame(normalized, columns=columns)


def clean_favor(rows: List[List[str]], notes: List[str]) -> pd.DataFrame:
    """清洗角色好感度：去空、类型转换、异常值置 0、按角色去重、排序。"""
    columns = ["角色ID", "角色名", "性别", "好感度"]
    df = section_to_frame(rows, columns, SECTION_FAVOR, "暂无角色数据", notes)
    if df.empty:
        return pd.DataFrame(columns=columns)

    raw_count = len(df)

    # 去除角色 ID 为空的无效行
    df = df[df["角色ID"].astype(str).str.strip() != ""].copy()
    df["角色ID"] = df["角色ID"].str.strip()
    df["角色名"] = df["角色名"].replace("", "未知角色")
    df["性别"] = df["性别"].where(df["性别"].isin(["男", "女"]), "未知")

    # 好感度转换为整数；非数值视为异常并置 0
    numeric = pd.to_numeric(df["好感度"], errors="coerce")
    invalid_values = int(numeric.isna().sum())
    df["好感度"] = numeric.fillna(0).astype(int)

    # 同一角色重复出现时保留最后一条
    before_dedupe = len(df)
    df = df.drop_duplicates(subset=["角色ID"], keep="last")
    duplicates = before_dedupe - len(df)

    # 记录原始顺序：{targetN} 占位符按角色表顺序编号，不能受好感度排序影响
    df["原始顺序"] = range(len(df))
    df = df.sort_values("好感度", ascending=False).reset_index(drop=True)

    notes.append(
        f"好感度记录：读取 {raw_count} 行，清除空记录 {raw_count - before_dedupe} 行，"
        f"数值异常（置 0）{invalid_values} 条，重复角色去重 {duplicates} 条"
    )
    return df


def clean_endings(
    rows: List[List[str]],
    favor_df: pd.DataFrame,
    notes: List[str],
) -> pd.DataFrame:
    """
    清洗结局记录：
      - 结局 ID 为空的行剔除
      - 类型统一大写并校验
      - 角色 ID 为空时从结局 ID 前缀补全，角色名再按好感度表补全
    """
    columns = ["结局ID", "角色ID", "角色名", "类型", "标题", "简介"]
    df = section_to_frame(rows, columns, SECTION_ENDINGS, "暂无已解锁结局", notes)
    if df.empty:
        return pd.DataFrame(columns=columns)

    df = df[df["结局ID"].astype(str).str.strip() != ""].copy()
    df["结局ID"] = df["结局ID"].str.strip()
    df["类型"] = df["类型"].str.upper()

    invalid_types = int((~df["类型"].isin(ENDING_TYPES)).sum())
    df.loc[~df["类型"].isin(ENDING_TYPES), "类型"] = "UNKNOWN"

    # 导出的结局可能缺少角色ID：从结局ID前缀推断（如 zhangbiao_he → zhangbiao）
    missing_char = df["角色ID"].str.strip() == ""
    derived_ids = df.loc[missing_char, "结局ID"].str.rsplit("_", n=1).str[0]
    df.loc[missing_char, "角色ID"] = derived_ids

    # 用好感度表补全角色名
    name_map = dict(zip(favor_df["角色ID"], favor_df["角色名"])) if not favor_df.empty else {}
    missing_name = df["角色名"].str.strip() == ""
    df.loc[missing_name, "角色名"] = df.loc[missing_name, "角色ID"].map(name_map).fillna("未知角色")

    before_dedupe = len(df)
    df = df.drop_duplicates(subset=["结局ID"], keep="first").reset_index(drop=True)
    duplicates = before_dedupe - len(df)

    notes.append(
        f"结局记录：读取 {before_dedupe} 条，补全角色ID {int(missing_char.sum())} 条，"
        f"补全角色名 {int(missing_name.sum())} 条，重复结局去重 {duplicates} 条，"
        f"类型异常 {invalid_types} 条"
    )
    return df


def build_target_lookup(favor_df: pd.DataFrame, player_gender: str) -> Dict[str, str]:
    """
    构造 {target1}-{target4} → 真实角色ID 的映射。

    游戏导出时，普通选项的好感变化键可能是占位符 {targetN}。
    占位符按“当前视角下可攻略角色”顺序编号；在 CSV 中这些角色与玩家性别相反，
    顺序沿用角色表的原始顺序，因此可以直接按性别筛选后依次编号。
    """
    if favor_df.empty or player_gender not in ("男", "女"):
        return {}

    target_gender = "男" if player_gender == "女" else "女"
    candidates = favor_df.loc[favor_df["性别"] == target_gender, ["角色ID", "原始顺序"]]
    # 按角色表原始顺序编号，与游戏内 currentTargetList 保持一致
    candidates = candidates.sort_values("原始顺序")
    targets = candidates["角色ID"].tolist()
    return {f"{{target{index}}}": role_id for index, role_id in enumerate(targets, start=1)}


def parse_favor_change(
    text: str,
    target_lookup: Dict[str, str],
    counters: Dict[str, int],
) -> Dict[str, int | float]:
    """
    解析选择记录中的好感变化 JSON 字符串。

    - JSON 非法时返回空字典，并累计异常次数
    - {targetN} 占位符替换为真实角色 ID
    - 数值统一转为 int/float，非数值项丢弃
    """
    if not text or not str(text).strip():
        return {}

    try:
        raw = json.loads(text)
        if not isinstance(raw, dict):
            counters["json_error"] += 1
            return {}
    except json.JSONDecodeError:
        counters["json_error"] += 1
        return {}

    resolved: Dict[str, int | float] = {}
    for key, value in raw.items():
        clean_key = str(key).strip()
        mapped_key = target_lookup.get(clean_key, clean_key)
        if mapped_key != clean_key:
            counters["placeholder"] += 1

        try:
            number = float(value)
        except (TypeError, ValueError):
            continue

        resolved[mapped_key] = int(number) if number.is_integer() else round(number, 2)
    return resolved


def clean_choices(
    rows: List[List[str]],
    favor_df: pd.DataFrame,
    player_gender: str,
    notes: List[str],
) -> pd.DataFrame:
    """
    清洗剧情选择历史：
      - 删除节点 ID 为空的记录
      - 时间字符串转 datetime，无法解析的剔除
      - 选项序号转整数
      - 剔除完全重复的记录
      - 好感变化 JSON 解析并替换 {targetN} 占位符
    """
    columns = ["时间", "节点ID", "选项序号", "选项内容", "好感变化", "下一节点"]
    df = section_to_frame(rows, columns, SECTION_CHOICES, "暂无剧情选择记录", notes)
    if df.empty:
        return pd.DataFrame(columns=columns + ["好感变化字典", "好感变化合计"])

    raw_count = len(df)
    df = df[df["节点ID"].astype(str).str.strip() != ""].copy()
    df["节点ID"] = df["节点ID"].str.strip()

    # 时间转换
    df["时间"] = pd.to_datetime(df["时间"], errors="coerce", format="%Y-%m-%d %H:%M:%S")
    invalid_time = int(df["时间"].isna().sum())
    df = df[df["时间"].notna()].copy()

    # 选项序号转换
    option_number = pd.to_numeric(df["选项序号"], errors="coerce")
    invalid_option = int(option_number.isna().sum())
    df["选项序号"] = option_number.fillna(0).astype(int)

    # 完全重复的记录去重（同一时间、节点、选项、内容）
    before_dedupe = len(df)
    df = df.drop_duplicates(subset=["时间", "节点ID", "选项序号", "选项内容"], keep="first")
    duplicates = before_dedupe - len(df)

    # 解析好感变化 JSON
    target_lookup = build_target_lookup(favor_df, player_gender)
    counters = {"json_error": 0, "placeholder": 0}
    df["好感变化字典"] = df["好感变化"].apply(
        lambda text: parse_favor_change(text, target_lookup, counters)
    )
    df["好感变化合计"] = df["好感变化字典"].apply(lambda item: sum(item.values()))

    df = df.reset_index(drop=True)

    notes.append(
        f"剧情选择：读取 {raw_count} 条，时间无效剔除 {invalid_time} 条，"
        f"重复记录去重 {duplicates} 条，选项序号异常（按 0 处理）{invalid_option} 条，"
        f"好感变化 JSON 异常 {counters['json_error']} 条，"
        f"{{targetN}} 占位符解析 {counters['placeholder']} 处"
    )
    return df


def parse_duration(text: str) -> Optional[int]:
    """把 HH:MM:SS 格式的游戏时长转换为秒。"""
    match = re.fullmatch(r"(\d{1,3}):(\d{2}):(\d{2})", str(text).strip())
    if not match:
        return None
    hours, minutes, seconds = (int(part) for part in match.groups())
    return hours * 3600 + minutes * 60 + seconds


def format_duration(seconds: int) -> str:
    """把秒数格式化为「X 小时 X 分 X 秒」。"""
    hours, remainder = divmod(max(0, int(seconds)), 3600)
    minutes, secs = divmod(remainder, 60)
    parts = []
    if hours:
        parts.append(f"{hours} 小时")
    if hours or minutes:
        parts.append(f"{minutes} 分")
    parts.append(f"{secs} 秒")
    return " ".join(parts)


def load_and_clean(csv_path: Path) -> GameExportData:
    """读取导出 CSV 并完成全部清洗步骤。"""
    # utf-8-sig：读取时自动去除 BOM，避免首列出现 \ufeff
    raw_text = csv_path.read_text(encoding="utf-8-sig")
    sections = split_sections(raw_text)

    notes: List[str] = []

    # 元信息（首行标题、导出时间）
    meta_rows = [row for row in sections.get("__meta__", []) if row]
    meta: Dict[str, str] = {}
    for row in meta_rows:
        if len(row) >= 2:
            meta[row[0]] = row[1]
    if "导出时间" not in meta:
        notes.append("元信息：未找到导出时间字段")

    basic = rows_to_dict(sections.get(SECTION_BASIC, []))
    missing_basic = [key for key in ("用户ID", "用户名", "角色名", "性别") if key not in basic]
    if missing_basic:
        notes.append("玩家基本信息：缺少字段 " + "、".join(missing_basic))

    stats = rows_to_dict(sections.get(SECTION_STATS, []))
    play_seconds = parse_duration(stats.get("游戏时长", ""))
    if play_seconds is None:
        notes.append("游戏统计：时长格式无法识别，按 0 秒处理")
        play_seconds = 0

    favor_df = clean_favor(sections.get(SECTION_FAVOR, []), notes)
    endings_df = clean_endings(sections.get(SECTION_ENDINGS, []), favor_df, notes)
    choices_df = clean_choices(
        sections.get(SECTION_CHOICES, []),
        favor_df,
        basic.get("性别", ""),
        notes,
    )

    # 交叉校验：导出的通关次数应与已解锁结局数一致
    recorded_clears = stats.get("通关次数", "")
    if str(recorded_clears).strip().isdigit():
        computed_clears = len(endings_df)
        if int(recorded_clears) != computed_clears:
            notes.append(
                f"一致性校验：导出通关次数 {recorded_clears} 与已解锁结局数 "
                f"{computed_clears} 不一致，统计以结局记录为准"
            )

    return GameExportData(
        source=csv_path,
        meta=meta,
        basic=basic,
        stats=stats,
        play_seconds=play_seconds,
        favor=favor_df,
        endings=endings_df,
        choices=choices_df,
        cleaning_notes=notes,
    )


# ============================================================================
# 三、统计分析
# ============================================================================

def analyze_basic(data: GameExportData) -> List[str]:
    """玩家基本信息汇总。"""
    basic = data.basic
    ending_count = len(data.endings)
    minutes = data.play_seconds / 60

    lines = [
        f"  用户ID：{basic.get('用户ID', '未知')}",
        f"  用户名：{basic.get('用户名', '未知')}",
        f"  角色名：{basic.get('角色名', '未知')}",
        f"  性别：{basic.get('性别', '未知')}",
        f"  当前形象：{basic.get('当前形象', '未设置')}",
        f"  游戏时长：{data.stats.get('游戏时长', '00:00:00')}（约 {minutes:.1f} 分钟）",
        f"  通关次数：{data.stats.get('通关次数', str(ending_count))}",
    ]
    return lines


def analyze_favor(data: GameExportData) -> Tuple[List[str], Optional[str]]:
    """角色好感度对比，返回报告行与好感度最高的角色名。"""
    df = data.favor
    if df.empty:
        return ["  暂无角色好感度数据"], None

    lines = [f"  排名  {pad_display('角色', 10)}{pad_display('性别', 6)}好感度"]
    for rank, row in enumerate(df.itertuples(index=False), start=1):
        lines.append(
            f"  {str(rank):<4}{pad_display(row.角色名, 10)}{pad_display(row.性别, 6)}{row.好感度:>5}"
        )

    top = df.iloc[0]
    bottom = df.iloc[-1]
    mean_value = df["好感度"].mean()
    positive = int((df["好感度"] > 0).sum())
    negative = int((df["好感度"] < 0).sum())
    zero = int((df["好感度"] == 0).sum())

    lines.append("")
    lines.append(f"  平均好感度：{mean_value:.2f}")
    lines.append(f"  最高：{top['角色名']}（{top['好感度']}）；最低：{bottom['角色名']}（{bottom['好感度']}）")
    lines.append(f"  好感度分布：正向 {positive} 位，零值 {zero} 位，负向 {negative} 位")

    return lines, str(top["角色名"])


def analyze_endings(data: GameExportData) -> Tuple[List[str], float]:
    """结局达成率统计，返回报告行与达成率百分比。"""
    df = data.endings
    unlocked = len(df)
    locked = max(TOTAL_ENDINGS - unlocked, 0)
    rate = unlocked / TOTAL_ENDINGS * 100 if TOTAL_ENDINGS else 0.0

    type_counts = {ending_type: 0 for ending_type in ENDING_TYPES}
    for ending_type, count in df["类型"].value_counts().items() if not df.empty else []:
        type_counts[str(ending_type)] = int(count)

    lines = [
        f"  已解锁结局：{unlocked} / {TOTAL_ENDINGS}（达成率 {rate:.1f}%）",
        f"  未解锁结局：{locked} 个",
        "  类型分布："
        + "；".join(f"{ending_type} {type_counts.get(ending_type, 0)} 个" for ending_type in ENDING_TYPES),
    ]

    if df.empty:
        lines.append("  已解锁清单：暂无")
    else:
        lines.append("  已解锁清单：")
        for row in df.itertuples(index=False):
            character = row.角色名 if row.角色名 else "未知角色"
            lines.append(f"    - {row.结局ID}（{character} · {row.类型}）{row.标题}")

    lines.append("")
    lines.append("  说明：结局总数按 8 位角色 ×（HE / BE / PERFECT）计算，共 24 个。")
    return lines, rate


def analyze_choices(data: GameExportData) -> List[str]:
    """剧情选择分支分布统计。"""
    df = data.choices
    if df.empty:
        return [
            "  暂无剧情选择记录",
            "  提示：在游戏中做出剧情选项后，记录会自动写入导出数据。",
        ]

    total = len(df)
    node_counts = df["节点ID"].value_counts()
    option_counts = df["选项序号"].value_counts().sort_index()

    lines = [
        f"  选择记录：{total} 条，涉及 {df['节点ID'].nunique()} 个剧情节点",
        f"  平均每个节点选择：{total / df['节点ID'].nunique():.2f} 次",
        "",
        "  节点分布（按次数降序）：",
    ]

    # 节点较多时只展示前 10 个，避免报告过长
    for node_id, count in node_counts.head(10).items():
        lines.append(f"    - {node_id}：{count} 次")
    if len(node_counts) > 10:
        lines.append(f"    …… 其余 {len(node_counts) - 10} 个节点略")

    lines.append("")
    lines.append("  选项分布：")
    for option_index, count in option_counts.items():
        label = f"选项{int(option_index)}" if option_index > 0 else "未知选项"
        lines.append(f"    - {label}：{count} 次")

    lines.append("")
    lines.append("  各节点分支明细（前 10 个节点）：")
    for node_id in node_counts.head(10).index:
        group = df[df["节点ID"] == node_id]
        parts = []
        for option_index, sub_group in group.groupby("选项序号"):
            label = f"选项{int(option_index)}" if option_index > 0 else "未知选项"
            next_nodes = "、".join(sorted({str(value) for value in sub_group["下一节点"] if str(value)}))
            suffix = f"→ {next_nodes}" if next_nodes else ""
            parts.append(f"{label} ×{len(sub_group)} {suffix}".strip())
        lines.append(f"    - {node_id}：" + "；".join(parts))

    # 好感变化合计为正/负的选择次数
    if "好感变化合计" in df.columns:
        positive = int((df["好感变化合计"] > 0).sum())
        negative = int((df["好感变化合计"] < 0).sum())
        neutral = total - positive - negative
        lines.append("")
        lines.append(f"  好感收益：正向选择 {positive} 次，负向选择 {negative} 次，中性 {neutral} 次")

    return lines


def build_report(data: GameExportData, output_dir: Path) -> Tuple[str, Dict[str, object]]:
    """拼装完整文本报告，并返回供结论使用的统计指标。"""
    basic_lines = analyze_basic(data)
    favor_lines, top_character = analyze_favor(data)
    ending_lines, ending_rate = analyze_endings(data)
    choice_lines = analyze_choices(data)

    generated_at = pd.Timestamp.now().strftime("%Y-%m-%d %H:%M:%S")

    lines = [
        "=" * 78,
        "《偏爱心动轨迹》游戏数据分析报告",
        "实验5 · 数据清洗与统计分析",
        "=" * 78,
        f"生成时间：{generated_at}",
        f"数据文件：{data.source}",
        f"导出时间：{data.meta.get('导出时间', '未知')}",
        "",
        "一、数据清洗摘要",
    ]
    steps = [
        "读取编码：UTF-8 带 BOM（utf-8-sig），自动去除文件头 BOM",
        "结构解析：按【小节标题】拆分玩家信息、好感度、结局、选择历史、游戏统计 5 个区块",
        "类型转换：好感度 → 整数；选择时间 → datetime；选项序号 → 整数；游戏时长 → 秒",
        "缺失与异常：角色 ID/结局 ID 为空的记录剔除；非数值好感度置 0；无法解析的时间剔除",
        "去重处理：重复角色、重复结局、完全重复的选择记录按主键去重",
    ]
    lines.extend(f"  {index}. {step}" for index, step in enumerate(steps, start=1))
    lines.append("")
    lines.append("  清洗明细：")
    if data.cleaning_notes:
        lines.extend(f"    · {note}" for note in data.cleaning_notes)
    else:
        lines.append("    · 数据完整，未发现需要修正的异常")

    lines.extend(["", "二、玩家基本信息汇总"])
    lines.extend(basic_lines)

    lines.extend(["", "三、各角色好感度对比"])
    lines.extend(favor_lines)

    lines.extend(["", "四、结局达成率统计"])
    lines.extend(ending_lines)

    lines.extend(["", "五、选择分支分布统计"])
    lines.extend(choice_lines)

    # 动态结论
    lines.extend(["", "六、分析结论"])
    conclusions = []
    if top_character and data.favor.iloc[0]["好感度"] > 0:
        conclusions.append(
            f"当前好感度最高的角色是「{top_character}」（{data.favor.iloc[0]['好感度']}），"
            "是玩家最偏爱的攻略对象。"
        )
    elif top_character:
        conclusions.append("所有角色好感度均未转正，当前选择尚未形成明显的偏爱倾向。")

    conclusions.append(
        f"已解锁 {len(data.endings)} 个结局，结局达成率 {ending_rate:.1f}%，"
        f"仍有 {max(TOTAL_ENDINGS - len(data.endings), 0)} 个结局等待探索。"
    )

    if data.choices.empty:
        conclusions.append("暂无剧情选择记录，建议在游戏中完成至少一次选项选择后重新导出。")
    else:
        top_option = data.choices["选项序号"].value_counts().idxmax()
        top_option_label = f"选项{int(top_option)}" if top_option > 0 else "未知选项"
        conclusions.append(
            f"共记录 {len(data.choices)} 次剧情选择，覆盖 {data.choices['节点ID'].nunique()} 个节点，"
            f"其中「{top_option_label}」被选择次数最多。"
        )

    lines.extend(f"  {index}. {text}" for index, text in enumerate(conclusions, start=1))

    lines.extend(
        [
            "",
            "七、输出文件",
            f"  文本报告：{output_dir / '分析报告.txt'}",
            f"  图表 1：{output_dir / '01_角色好感度对比.png'}",
            f"  图表 2：{output_dir / '02_结局达成率.png'}",
            f"  图表 3：{output_dir / '03_选择分支分布.png'}",
            "",
        ]
    )

    report = "\n".join(lines)
    metrics = {
        "top_character": top_character,
        "ending_rate": ending_rate,
        "choice_total": len(data.choices),
    }
    return report, metrics


# ============================================================================
# 四、可视化
# ============================================================================

def setup_chinese_font() -> None:
    """优先选择系统中可用的中文字体，避免图表出现方框乱码。"""
    candidates = [
        "Microsoft YaHei",
        "SimHei",
        "PingFang SC",
        "Noto Sans CJK SC",
        "Source Han Sans SC",
        "Arial Unicode MS",
    ]
    installed = {font.name for font in font_manager.fontManager.ttflist}
    for name in candidates:
        if name in installed:
            plt.rcParams["font.sans-serif"] = [name] + plt.rcParams["font.sans-serif"]
            break
    plt.rcParams["axes.unicode_minus"] = False   # 正常显示负号
    plt.rcParams["figure.facecolor"] = "white"
    plt.rcParams["savefig.facecolor"] = "white"


def show_empty(ax: plt.Axes, message: str) -> None:
    """无数据时在图表中央显示提示文字。"""
    ax.axis("off")
    ax.text(0.5, 0.5, message, ha="center", va="center", fontsize=13, color=COLORS["secondary"])


def save_figure(fig: plt.Figure, path: Path) -> None:
    fig.savefig(path, dpi=150, bbox_inches="tight")
    plt.close(fig)


def plot_favor(data: GameExportData, path: Path) -> None:
    """图 1：各角色好感度水平条形图（按好感度升序排列）。"""
    fig, ax = plt.subplots(figsize=(9, 5.2))
    df = data.favor

    if df.empty:
        show_empty(ax, "暂无角色好感度数据")
        save_figure(fig, path)
        return

    ordered = df.sort_values("好感度", ascending=True)
    values = ordered["好感度"].tolist()
    names = ordered["角色名"].tolist()
    bar_colors = [COLORS["positive"] if value >= 0 else COLORS["negative"] for value in values]

    bars = ax.barh(names, values, color=bar_colors, height=0.6, edgecolor="white")
    ax.axvline(0, color=COLORS["secondary"], linewidth=1, alpha=0.6)

    span = max(1, max(abs(value) for value in values))
    for bar, value in zip(bars, values):
        offset = span * 0.02
        x = value + offset if value >= 0 else value - offset
        align = "left" if value >= 0 else "right"
        label = f"{value:+d}" if value != 0 else "0"
        ax.text(
            x,
            bar.get_y() + bar.get_height() / 2,
            label,
            va="center",
            ha=align,
            fontsize=10,
            color=COLORS["text"],
        )

    ax.set_xlim(-span * 1.2 - 1, span * 1.2 + 1)
    ax.set_xlabel("好感度")
    ax.set_title("各角色好感度对比", fontsize=15, pad=14, color=COLORS["text"])
    ax.grid(axis="x", linestyle="--", alpha=0.35, color=COLORS["grid"])
    ax.set_axisbelow(True)
    for spine in ("top", "right"):
        ax.spines[spine].set_visible(False)

    save_figure(fig, path)


def plot_endings(data: GameExportData, path: Path) -> None:
    """图 2：结局达成率环形图 + 类型分布信息。"""
    fig, ax = plt.subplots(figsize=(7.6, 5.6))

    unlocked = len(data.endings)
    locked = max(TOTAL_ENDINGS - unlocked, 0)
    rate = unlocked / TOTAL_ENDINGS * 100 if TOTAL_ENDINGS else 0
    type_counts = {ending_type: 0 for ending_type in ENDING_TYPES}
    if not data.endings.empty:
        for ending_type, count in data.endings["类型"].value_counts().items():
            type_counts[str(ending_type)] = int(count)

    sizes = [unlocked, locked]
    labels = [f"已解锁 {unlocked} 个", f"未解锁 {locked} 个"]
    wedges, _ = ax.pie(
        sizes,
        colors=[COLORS["primary"], COLORS["light"]],
        startangle=90,
        counterclock=False,
        wedgeprops={"width": 0.38, "edgecolor": "white"},
    )

    ax.text(0, 0.08, f"{rate:.1f}%", ha="center", va="center", fontsize=23, color=COLORS["primary"])
    ax.text(0, -0.16, "结局达成率", ha="center", va="center", fontsize=11, color=COLORS["secondary"])

    ax.legend(wedges, labels, loc="lower center", bbox_to_anchor=(0.5, -0.1), ncol=2, frameon=False)

    subtitle = " · ".join(f"{ending_type} {type_counts.get(ending_type, 0)}" for ending_type in ENDING_TYPES)
    ax.set_title(
        f"结局达成率（共 {TOTAL_ENDINGS} 个结局）\n{subtitle}",
        fontsize=14,
        pad=14,
        color=COLORS["text"],
    )

    save_figure(fig, path)


def plot_choices(data: GameExportData, path: Path) -> None:
    """图 3：选择分支分布（左：节点次数 Top 10；右：选项序号分布）。"""
    fig, axes = plt.subplots(1, 2, figsize=(12.5, 5.0))
    df = data.choices

    if df.empty:
        show_empty(axes[0], "暂无剧情选择记录")
        show_empty(axes[1], "完成剧情选项后即可生成分支图表")
        save_figure(fig, path)
        return

    node_counts = df["节点ID"].value_counts().head(10)
    node_width = 0.45 if len(node_counts) <= 1 else 0.6
    axes[0].bar(node_counts.index.astype(str), node_counts.values, color=COLORS["primary"], width=node_width)
    axes[0].set_xlim(-0.8, max(len(node_counts) - 0.2, 0.8))
    axes[0].yaxis.set_major_locator(MaxNLocator(integer=True))
    axes[0].set_title("各剧情节点选择次数（Top 10）", fontsize=13, color=COLORS["text"])
    axes[0].set_ylabel("选择次数")
    axes[0].tick_params(axis="x", rotation=30)
    axes[0].grid(axis="y", linestyle="--", alpha=0.35, color=COLORS["grid"])
    axes[0].set_axisbelow(True)
    for spine in ("top", "right"):
        axes[0].spines[spine].set_visible(False)
    for index, value in enumerate(node_counts.values):
        axes[0].text(index, value + max(node_counts.values) * 0.02, str(value), ha="center", fontsize=9)

    option_counts = df["选项序号"].value_counts().sort_index()
    option_labels = [f"选项{int(index)}" if index > 0 else "未知" for index in option_counts.index]
    option_width = 0.45 if len(option_counts) <= 1 else 0.55
    axes[1].bar(option_labels, option_counts.values, color=COLORS["secondary"], width=option_width)
    axes[1].set_xlim(-0.8, max(len(option_counts) - 0.2, 0.8))
    axes[1].yaxis.set_major_locator(MaxNLocator(integer=True))
    axes[1].set_title("选项序号分布", fontsize=13, color=COLORS["text"])
    axes[1].set_ylabel("选择次数")
    axes[1].grid(axis="y", linestyle="--", alpha=0.35, color=COLORS["grid"])
    axes[1].set_axisbelow(True)
    for spine in ("top", "right"):
        axes[1].spines[spine].set_visible(False)
    for index, value in enumerate(option_counts.values):
        axes[1].text(index, value + max(option_counts.values) * 0.02, str(value), ha="center", fontsize=9)

    fig.suptitle("剧情选择分支分布", fontsize=15, color=COLORS["text"])
    fig.tight_layout()

    save_figure(fig, path)


# ============================================================================
# 五、文件查找与程序入口
# ============================================================================

def find_latest_csv(script_dir: Path) -> Optional[Path]:
    """
    自动查找最新的导出 CSV：
      1. 项目根目录、脚本目录、系统下载目录、桌面
      2. 若都没有，再使用 analysis/sample 下的示例数据
    同目录下按修改时间取最新，符合“最近一次导出”的直觉。
    """
    search_dirs = [
        script_dir.parent,          # 项目根目录
        script_dir,                 # analysis/
        Path.home() / "Downloads",  # 下载目录
        Path.home() / "Desktop",    # 桌面
    ]

    candidates: List[Path] = []
    for directory in search_dirs:
        if directory.is_dir():
            candidates.extend(path for path in directory.glob(f"{CSV_PREFIX}*.csv") if path.is_file())

    if not candidates:
        sample_dir = script_dir / "sample"
        if sample_dir.is_dir():
            candidates.extend(path for path in sample_dir.glob("*.csv") if path.is_file())

    if not candidates:
        return None

    return max(candidates, key=lambda path: path.stat().st_mtime)


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="《偏爱心动轨迹》游戏数据清洗与统计分析")
    parser.add_argument("csv", nargs="?", help="游戏导出的 CSV 路径；省略时自动查找最新文件")
    parser.add_argument("-o", "--output", help="输出目录，默认为 analysis/output")
    args = parser.parse_args(argv)

    script_dir = Path(__file__).resolve().parent
    csv_path = Path(args.csv).expanduser() if args.csv else find_latest_csv(script_dir)

    if csv_path is None or not csv_path.is_file():
        print("未找到游戏导出数据，请先在游戏「设置 → 导出游戏数据」中导出 CSV，")
        print("或通过命令行指定文件：python game_data_analysis.py <CSV路径>")
        return 1

    output_dir = Path(args.output).expanduser() if args.output else script_dir / "output"
    output_dir.mkdir(parents=True, exist_ok=True)

    setup_chinese_font()
    data = load_and_clean(csv_path)
    report, _ = build_report(data, output_dir)

    # 1. 输出文本报告（utf-8-sig 便于 Windows 记事本直接打开）
    report_path = output_dir / "分析报告.txt"
    report_path.write_text(report, encoding="utf-8-sig")
    print(report)

    # 2. 输出可视化图表
    chart_paths = [
        output_dir / "01_角色好感度对比.png",
        output_dir / "02_结局达成率.png",
        output_dir / "03_选择分支分布.png",
    ]
    plot_favor(data, chart_paths[0])
    plot_endings(data, chart_paths[1])
    plot_choices(data, chart_paths[2])

    print("处理完成：")
    print(f"  数据文件：{csv_path}")
    print(f"  文本报告：{report_path}")
    for chart_path in chart_paths:
        print(f"  图表：{chart_path}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
