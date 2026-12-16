/**
 * date-utils.js —— 日期格式化工具
 * 供存档面板与自动化测试复用，保持原有「YYYY/MM/DD HH:mm」输出格式。
 */
window.DateUtils = (function () {
  function pad(value) {
    return String(value).padStart(2, '0');
  }

  /**
   * 将时间戳格式化为本地时间字符串（YYYY/MM/DD HH:mm）
   * @param {number|string} timestamp 毫秒时间戳
   * @returns {string} 非法时间返回「未知时间」
   */
  function formatSaveTime(timestamp) {
    const date = new Date(Number(timestamp));
    if (Number.isNaN(date.getTime())) return '未知时间';

    return (
      date.getFullYear() +
      '/' +
      pad(date.getMonth() + 1) +
      '/' +
      pad(date.getDate()) +
      ' ' +
      pad(date.getHours()) +
      ':' +
      pad(date.getMinutes())
    );
  }

  return {
    formatSaveTime
  };
})();
