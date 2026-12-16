/**
 * 工具函数测试：日期格式化
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { loadScripts } from './helpers/load-scripts.js';

let DateUtils;

beforeAll(() => {
  loadScripts(['js/date-utils.js']);
  DateUtils = window.DateUtils;
});

describe('日期格式化 formatSaveTime', () => {
  it('正常流程：格式化为 YYYY/MM/DD HH:mm', () => {
    const timestamp = new Date(2026, 10, 25, 21, 8).getTime();
    expect(DateUtils.formatSaveTime(timestamp)).toBe('2026/11/25 21:08');
  });

  it('边界值：个位数月份、日期、小时、分钟补零', () => {
    const timestamp = new Date(2026, 0, 1, 0, 0).getTime();
    expect(DateUtils.formatSaveTime(timestamp)).toBe('2026/01/01 00:00');
  });

  it('边界值：23:59 与闰年 2 月 29 日', () => {
    const lateNight = new Date(2024, 1, 29, 23, 59).getTime();
    expect(DateUtils.formatSaveTime(lateNight)).toBe('2024/02/29 23:59');
  });

  it('边界值：时间戳 0 与 null / 空字符串按纪元时间处理', () => {
    const epochText = DateUtils.formatSaveTime(0);
    expect(epochText).toMatch(/^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}$/);
    expect(DateUtils.formatSaveTime(null)).toBe(epochText);
    expect(DateUtils.formatSaveTime('')).toBe(epochText);
  });

  it('边界值：负数时间戳可格式化为 1969 年', () => {
    const timestamp = new Date(1969, 11, 31, 23, 30).getTime();
    expect(DateUtils.formatSaveTime(timestamp)).toBe('1969/12/31 23:30');
  });

  it('异常输入：非法时间返回「未知时间」', () => {
    expect(DateUtils.formatSaveTime(undefined)).toBe('未知时间');
    expect(DateUtils.formatSaveTime('not-a-date')).toBe('未知时间');
    expect(DateUtils.formatSaveTime(NaN)).toBe('未知时间');
    expect(DateUtils.formatSaveTime(Infinity)).toBe('未知时间');
  });
});
